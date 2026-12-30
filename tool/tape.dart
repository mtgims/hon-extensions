// Records what extensions fetch during a checkup, and answers the same requests later without
// the network. A local proxy ends TLS with certificates from a throwaway CA (made with openssl)
// that the extensions are told to trust, so their requests go out exactly as in Hon.
import 'dart:async';
import 'dart:convert';
import 'dart:io';
import 'dart:typed_data';

class Take {
  final String method, url;
  final String? sent; // request body, base64
  final int status;
  final List<List<String>> headers;
  final Uint8List body;
  Take(this.method, this.url, this.sent, this.status, this.headers, this.body);

  Uri get uri => Uri.parse(url);

  Map<String, Object?> toJson() =>
      {'method': method, 'url': url, if (sent != null) 'sent': sent, 'status': status, 'headers': headers, 'body': base64.encode(body)};

  factory Take.fromJson(Map<String, Object?> j) => Take(
        j['method']! as String,
        j['url']! as String,
        j['sent'] as String?,
        j['status']! as int,
        [for (final h in j['headers']! as List) [for (final v in h as List) v as String]],
        base64.decode(j['body']! as String),
      );
}

/// One extension's recorded answers: fixtures/<extension id>.tape, gzipped JSON. [events] are
/// what a browser did for it, told by Hon (recorded on a device): passed checks
/// `{kind: check, host, cookies, userAgent}` and hidden pages `{kind: run, url, expression, result}`.
/// [seed] picked the checkup's random chapters; a replay picks them with it again (tapes from
/// before it have none, and skip that step).
class Tape {
  final String version, recorded;
  final List<Take> takes;
  final List<Map<String, Object?>> events;
  final int? seed;
  Tape(this.version, this.recorded, this.takes, [this.events = const [], this.seed]);

  static File fileFor(Directory dir, String id) => File('${dir.path}/$id.tape');

  static Tape? read(File f) {
    if (!f.existsSync()) return null;
    final j = jsonDecode(utf8.decode(gzip.decode(f.readAsBytesSync()))) as Map<String, Object?>;
    return Tape(j['version']! as String, j['recorded']! as String,
        [for (final t in j['takes']! as List) Take.fromJson(t as Map<String, Object?>)],
        [for (final e in (j['events'] as List?) ?? const []) (e as Map).cast<String, Object?>()], j['seed'] as int?);
  }

  void write(File f) {
    f.parent.createSync(recursive: true);
    final tmp = File('${f.path}.part')
      ..writeAsBytesSync(gzip.encode(utf8.encode(jsonEncode({
        'version': version,
        'recorded': recorded,
        'takes': [for (final t in takes) t.toJson()],
        if (events.isNotEmpty) 'events': events,
        if (seed != null) 'seed': seed,
      }))));
    tmp.renameSync(f.path);
  }

  /// The pass recorded for [host], as Hon's browser check returns it.
  ({List<Map<String, Object?>> cookies, String userAgent})? checkFor(String host) {
    for (final e in events) {
      if (e['kind'] == 'check' && e['host'] == host) {
        return (cookies: [for (final c in e['cookies']! as List) (c as Map).cast<String, Object?>()], userAgent: e['userAgent']! as String);
      }
    }
    return null;
  }

  /// What a hidden page gave for [expression] on [url]: the same page first, else the same path.
  ({String? result})? runFor(Uri url, String expression) {
    final runs = [for (final e in events) if (e['kind'] == 'run' && e['expression'] == expression) e];
    for (final same in [(Uri u) => u == url, (Uri u) => u.host == url.host && u.path == url.path]) {
      for (final e in runs) {
        if (same(Uri.parse(e['url']! as String))) return (result: e['result'] as String?);
      }
    }
    return null;
  }
}

class TapeProxy {
  final bool recording;
  final Directory _certs;
  final List<int> ca;
  final ServerSocket _front;
  final _secure = <String, Future<HttpServer>>{};
  Future<HttpServer>? _plain;
  final _upstream = HttpClient()
    ..autoUncompress = true
    ..userAgent = null
    ..findProxy = ((_) => 'DIRECT');
  var _serial = 1;

  /// What was fetched since [start]; when replaying, what is answered from.
  var takes = <Take>[];

  /// Browser events Hon told the proxy about (see [Tape.events]).
  var events = <Map<String, Object?>>[];

  /// Recording a device: tapes of the extensions done so far, by id. Hon names each one before
  /// checking it (`start`).
  final done = <String, Tape>{};
  String? _current, _version;
  int? _seed;

  /// Requests that had no recorded answer.
  final misses = <String>[];
  final _used = <Take>{};

  TapeProxy._(this.recording, this._certs, this.ca, this._front) {
    _front.listen(_accept);
  }

  /// Null when openssl isn't there.
  static Future<TapeProxy?> start({required bool recording}) async {
    final d = await Directory.systemTemp.createTemp('hon-tape');
    final ok = await _dated(d, ['req', '-x509', ..._ec, '-extensions', 'ca', '-subj', '/CN=Hon tape CA', '-keyout', 'ca.key', '-out', 'ca.pem'],
        config: true);
    if (!ok) {
      await d.delete(recursive: true);
      return null;
    }
    final front = await ServerSocket.bind(InternetAddress.loopbackIPv4, 0);
    return TapeProxy._(recording, d, await File('${d.path}/ca.pem').readAsBytes(), front);
  }

  String get address => '127.0.0.1:${_front.port}';

  /// Starts a new tape (recording) or answers from [tape] (replaying).
  void load([Tape? tape]) {
    takes = [...?tape?.takes];
    events = [...?tape?.events];
    _used.clear();
    misses.clear();
  }

  /// An HttpClient that goes through this proxy, for covers and pages.
  HttpClient client() => HttpClient(context: SecurityContext(withTrustedRoots: true)..setTrustedCertificatesBytes(ca))
    ..findProxy = ((_) => 'PROXY $address');

  Future<void> close() async {
    await _front.close();
    for (final s in [..._secure.values, ?_plain]) {
      (await s).close(force: true);
    }
    _upstream.close(force: true);
    await _certs.delete(recursive: true);
  }

  // Reads the proxy request's head, then joins the connection to the internal server for that
  // host: TLS after CONNECT, plain HTTP otherwise.
  void _accept(Socket client) {
    // A write to a side that hung up fails here, apart from the reading, which closes both.
    client.done.ignore();
    final head = BytesBuilder();
    late StreamSubscription<Uint8List> sub;
    sub = client.listen((data) async {
      head.add(data);
      final bytes = head.toBytes();
      final end = _headEnd(bytes);
      if (end < 0) return;
      sub.pause();
      final line = latin1.decode(bytes.sublist(0, bytes.indexOf(13)));
      final connect = line.startsWith('CONNECT ');
      try {
        final HttpServer server;
        if (connect) {
          final target = line.split(' ')[1], colon = target.lastIndexOf(':');
          final authority = target.endsWith(':443') ? target.substring(0, colon) : target;
          server = await _secure.putIfAbsent(authority, () => _serve(authority, 'https', certFor: target.substring(0, colon)));
          client.add(latin1.encode('HTTP/1.1 200 Connection Established\r\n\r\n'));
        } else {
          server = await (_plain ??= _serve(null, null));
        }
        final up = await Socket.connect(InternetAddress.loopbackIPv4, server.port);
        up.done.ignore();
        up.add(connect ? bytes.sublist(end) : bytes);
        up.listen(client.add, onDone: client.destroy, onError: (_) => client.destroy());
        sub
          ..onData(up.add)
          ..onDone(up.destroy)
          ..onError((_) => up.destroy())
          ..resume();
      } catch (_) {
        client.destroy();
      }
    }, onError: (_) => client.destroy());
  }

  static int _headEnd(Uint8List b) {
    for (var i = 3; i < b.length; i++) {
      if (b[i - 3] == 13 && b[i - 2] == 10 && b[i - 1] == 13 && b[i] == 10) return i + 1;
    }
    return -1;
  }

  /// [host] is the authority URLs get (with a port other than 443), [certFor] the name alone.
  Future<HttpServer> _serve(String? host, String? scheme, {String? certFor}) async {
    final HttpServer s;
    if (host == null) {
      s = await HttpServer.bind(InternetAddress.loopbackIPv4, 0);
    } else {
      final name = 'h${_serial++}', cn = certFor ?? host;
      final ip = InternetAddress.tryParse(cn) != null;
      final ok = await _openssl(_certs, ['req', '-new', ..._ec, '-subj', '/CN=$cn', '-keyout', '$name.key', '-out', '$name.csr']) &&
          await File('${_certs.path}/$name.ext').writeAsString(
              'basicConstraints = critical,CA:FALSE\nkeyUsage = critical,digitalSignature\nextendedKeyUsage = serverAuth\n'
              'subjectAltName = ${ip ? 'IP' : 'DNS'}:$cn\n').then((_) => true) &&
          await _dated(_certs, ['x509', '-req', '-in', '$name.csr', '-CA', 'ca.pem', '-CAkey', 'ca.key', '-set_serial', '$_serial',
            '-extfile', '$name.ext', '-out', '$name.pem']);
      if (!ok) throw StateError('openssl could not make a certificate for $cn');
      s = await HttpServer.bindSecure(InternetAddress.loopbackIPv4, 0, SecurityContext()
        ..useCertificateChain('${_certs.path}/$name.pem')
        ..usePrivateKey('${_certs.path}/$name.key'));
    }
    s.defaultResponseHeaders.clear();
    s.listen((r) => _answer(r, host, scheme).catchError((Object e) {
          try {
            r.response.statusCode = 599;
            r.response.headers.set('x-hon-tape', 'error');
            r.response.close();
          } catch (_) {}
        }));
    return s;
  }

  static const _notForwarded = {'host', 'connection', 'proxy-connection', 'keep-alive', 'content-length', 'transfer-encoding', 'accept-encoding'};
  static const _notReplayed = {'transfer-encoding', 'content-encoding', 'content-length', 'connection', 'keep-alive'};

  /// Ends the device recording: every extension Hon named, with what it fetched.
  Map<String, Tape> finish() {
    _stash();
    return done;
  }

  void _stash() {
    final id = _current;
    if (id != null) done[id] = Tape(_version ?? '', DateTime.now().toUtc().toIso8601String(), takes, events, _seed);
    takes = [];
    events = [];
  }

  static const control = 'hon-tape.invalid';

  // What Hon tells the proxy while a device records (see Hon's lib/extensions/checkup_run.dart, _Recording).
  Future<void> _told(HttpRequest r, Uri url, Uint8List sent) async {
    final what = url.path.replaceFirst('/', '');
    final data = (jsonDecode(utf8.decode(sent)) as Map).cast<String, Object?>();
    if (what == 'start') {
      _stash();
      _current = data['id'] as String?;
      _version = data['version'] as String?;
      _seed = data['seed'] as int?;
    } else if (what == 'check' || what == 'run') {
      events.add({'kind': what, ...data});
    }
    r.response.statusCode = 204;
    await r.response.close();
  }

  Future<void> _answer(HttpRequest r, String? host, String? scheme) async {
    final sentBytes = await r.fold<BytesBuilder>(BytesBuilder(), (b, d) => b..add(d)).then((b) => b.takeBytes());
    final url = host == null
        ? (r.uri.hasScheme ? r.uri : Uri.parse('http://${r.headers.host}${r.uri}'))
        : Uri.parse('$scheme://$host${r.uri}');
    if (host == null && url.host == control) return _told(r, url, sentBytes);
    final sent = sentBytes.isEmpty ? null : base64.encode(sentBytes);
    final Take? take;
    if (recording) {
      take = await _fetch(r, url, sentBytes, sent);
      takes.add(take);
    } else {
      take = _find(r.method, url, sent);
    }
    final res = r.response;
    if (take == null) {
      misses.add('${r.method} $url');
      res.statusCode = 599;
      res.headers.set('x-hon-tape', 'not recorded');
      await res.close();
      return;
    }
    res.statusCode = take.status;
    res.headers.removeAll(HttpHeaders.contentTypeHeader);
    for (final h in take.headers) {
      res.headers.add(h[0], h[1], preserveHeaderCase: true);
    }
    res.contentLength = take.body.length;
    res.add(take.body);
    await res.close();
  }

  Future<Take> _fetch(HttpRequest r, Uri url, Uint8List sentBytes, String? sent) async {
    final req = await _upstream.openUrl(r.method, url);
    req.followRedirects = false;
    r.headers.forEach((n, vs) {
      if (_notForwarded.contains(n)) return;
      for (final v in vs) {
        req.headers.add(n, v);
      }
    });
    if (sentBytes.isNotEmpty) {
      req.contentLength = sentBytes.length;
      req.add(sentBytes);
    }
    final res = await req.close();
    final body = await res.fold<BytesBuilder>(BytesBuilder(), (b, d) => b..add(d)).then((b) => b.takeBytes());
    final headers = <List<String>>[];
    res.headers.forEach((n, vs) {
      if (_notReplayed.contains(n)) return;
      for (final v in vs) {
        headers.add([n, v]);
      }
    });
    return Take(r.method, '$url', sent, res.statusCode, headers, body);
  }

  // The same request, or else the next unused one to the same path: query values that change
  // each time (timestamps, signatures) don't make a recording useless.
  Take? _find(String method, Uri url, String? sent) {
    final exact = takes.where((t) => t.method == method && t.url == '$url' && t.sent == sent);
    if (exact.isNotEmpty) return _use(exact.firstWhere((t) => !_used.contains(t), orElse: () => exact.last));
    final near = takes.where((t) => t.method == method && t.uri.host == url.host && t.uri.path == url.path).toList();
    if (near.isEmpty) return null;
    return _use(near.firstWhere((t) => !_used.contains(t), orElse: () => near.last));
  }

  Take _use(Take t) {
    _used.add(t);
    return t;
  }

  static const _ec = ['-newkey', 'ec', '-pkeyopt', 'ec_paramgen_curve:prime256v1', '-nodes'];

  // The CA's extensions come from a config of our own, so no openssl version adds its defaults.
  // Valid from a day back: a certificate that starts at this PC's "now" is refused as not yet
  // valid by a phone whose clock runs even a little behind. OpenSSL before 3.4 has no
  // -not_before, and gets the plain two days.
  static Future<bool> _dated(Directory d, List<String> args, {bool config = false}) async {
    final now = DateTime.now().toUtc();
    String at(DateTime t) => '${t.toIso8601String().replaceAll(RegExp(r'[-:T]|\..*'), '')}Z';
    return await _openssl(d, [...args, '-not_before', at(now.subtract(const Duration(days: 1))), '-not_after', at(now.add(const Duration(days: 2)))],
            config: config) ||
        await _openssl(d, [...args, '-days', '2'], config: config);
  }

  static Future<bool> _openssl(Directory d, List<String> args, {bool config = false}) async {
    if (config) {
      await File('${d.path}/ca.cnf').writeAsString('[req]\ndistinguished_name = dn\n[dn]\n[ca]\n'
          'basicConstraints = critical,CA:TRUE\nkeyUsage = critical,keyCertSign\n');
    }
    final a = args[0] == 'req' ? ['req', '-config', 'ca.cnf', ...args.skip(1)] : args;
    try {
      return (await Process.run('openssl', a, workingDirectory: d.path)).exitCode == 0;
    } on ProcessException {
      return false;
    }
  }
}

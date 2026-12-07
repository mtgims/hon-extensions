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

/// One extension's recorded answers: fixtures/<file name>.tape, gzipped JSON.
class Tape {
  final String version, recorded;
  final List<Take> takes;
  Tape(this.version, this.recorded, this.takes);

  static File fileFor(Directory dir, String stem) => File('${dir.path}/$stem.tape');

  static Tape? read(File f) {
    if (!f.existsSync()) return null;
    final j = jsonDecode(utf8.decode(gzip.decode(f.readAsBytesSync()))) as Map<String, Object?>;
    return Tape(j['version']! as String, j['recorded']! as String,
        [for (final t in j['takes']! as List) Take.fromJson(t as Map<String, Object?>)]);
  }

  void write(File f) {
    f.parent.createSync(recursive: true);
    final tmp = File('${f.path}.part')
      ..writeAsBytesSync(gzip.encode(utf8.encode(jsonEncode(
          {'version': version, 'recorded': recorded, 'takes': [for (final t in takes) t.toJson()]}))));
    tmp.renameSync(f.path);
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

  /// Requests that had no recorded answer.
  final misses = <String>[];
  final _used = <Take>{};

  TapeProxy._(this.recording, this._certs, this.ca, this._front) {
    _front.listen(_accept);
  }

  /// Null when openssl isn't there.
  static Future<TapeProxy?> start({required bool recording}) async {
    final d = await Directory.systemTemp.createTemp('hon-tape');
    final ok = await _openssl(d, ['req', '-x509', ..._ec, '-extensions', 'ca', '-days', '2', '-subj', '/CN=Hon tape CA', '-keyout', 'ca.key', '-out', 'ca.pem'],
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
          await _openssl(_certs, ['x509', '-req', '-in', '$name.csr', '-CA', 'ca.pem', '-CAkey', 'ca.key', '-set_serial', '$_serial',
            '-days', '2', '-extfile', '$name.ext', '-out', '$name.pem']);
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

  Future<void> _answer(HttpRequest r, String? host, String? scheme) async {
    final sentBytes = await r.fold<BytesBuilder>(BytesBuilder(), (b, d) => b..add(d)).then((b) => b.takeBytes());
    final url = host == null
        ? (r.uri.hasScheme ? r.uri : Uri.parse('http://${r.headers.host}${r.uri}'))
        : Uri.parse('$scheme://$host${r.uri}');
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

// Runs Hon's checkup over the built extensions (site/*.js) and writes the report:
// build/checkup/<name>.json and .txt.
import 'dart:convert';
import 'dart:io';
import 'dart:typed_data';

import 'package:extension_engine/extension_engine.dart';
import 'package:hon/core/app.dart';
import 'package:hon/core/secrets.dart';
import 'package:hon/extensions/checkup.dart';
import 'package:hon/extensions/checkup_run.dart' show netFetch;
import 'package:hon/extensions/extension_source.dart';

import '../tool/tape.dart';

/// Recordings live here, outside git: they hold the sites' pages and images.
Directory fixtures() => Directory(Platform.environment['HON_FIXTURES'] ?? 'fixtures');

/// Left out of a run over all the [live] sites.
Set<String> recordedOnly() => {for (final l in File('tool/recorded_only.txt').readAsLinesSync()) if (l.isNotEmpty && !l.startsWith('#')) l};

/// `site/*.js`, or only those named in HON_ONLY (comma-separated file names without .js). Without
/// names, a [live] run leaves [recordedOnly] out.
List<File> extensionFiles({bool live = false, String? named}) {
  final only = (named ?? Platform.environment['HON_ONLY'])?.split(',').map((s) => s.trim()).where((s) => s.isNotEmpty).toSet(), skipped = recordedOnly();
  return [
    for (final f in Directory('site').listSync().whereType<File>())
      if (f.path.endsWith('.js') && (only == null || only.isEmpty ? !live || !skipped.contains(stem(f)) : only.contains(stem(f)))) f,
  ]..sort((a, b) => a.path.compareTo(b.path));
}

String stem(File f) => f.uri.pathSegments.last.replaceAll('.js', '');

/// Workers from HON_JOBS, else [fallback].
int jobs(int fallback) => int.tryParse(Platform.environment['HON_JOBS'] ?? '') ?? fallback;

/// [jobs] workers check extensions side by side, never two that share a host, each with its own
/// Hon and, when [proxies] is given, its own proxy from it (null: straight to the sites).
/// Recording: each extension that doesn't fail gets its tape saved. Replaying: extensions
/// without a tape are left out. [report] is written again after each extension, so a run that
/// is cut off still leaves what it checked.
Future<List<Checkup>> runCheckups(List<File> files,
    {Future<TapeProxy> Function()? proxies, int jobs = 1, String? report, String? platform}) async {
  // The binding answers HttpClient requests with 400; covers and pages need the real network.
  HttpOverrides.global = null;
  final codes = [for (final f in files) await f.readAsString()];
  final hosts = [for (final c in codes) checkupHosts(await Extension.readManifest(c))];
  final results = List<Checkup?>.filled(files.length, null);
  final workers = <int, Future<_Worker>>{};
  try {
    await checkApart([for (var i = 0; i < files.length; i++) i], jobs: jobs.clamp(1, 64), hosts: (i) => hosts[i], check: (i, w) async {
      final c = await (await (workers[w] ??= _Worker.start(proxies))).check(codes[i]);
      if (c == null) return;
      results[i] = c;
      if (report != null) writeReport(report, results.nonNulls.toList(), platform: platform);
    });
  } finally {
    for (final w in workers.values) {
      await (await w).close();
    }
  }
  return results.nonNulls.toList();
}

/// [code] with the same random values every time. A site may lock its answers for a key the
/// extension made, and a recorded answer only opens with that key.
String withSteadyRandom(String code) => '''$code
{
  let state = 1;
  host.crypto.random = (length, output) => {
    let hex = '';
    for (let i = 0; i < length; i++) {
      state = (Math.imul(state, 1103515245) + 12345) >>> 0;
      hex += (state >>> 24).toString(16).padStart(2, '0');
    }
    return host.crypto.encode({ hex }, output || 'hex');
  };
}
''';

class _Worker {
  final App hon;
  final Directory dir;
  final TapeProxy? proxy;
  final HttpClient? images;
  _Worker(this.hon, this.dir, this.proxy) : images = proxy?.client();

  static Future<_Worker> start(Future<TapeProxy> Function()? proxies) async {
    final proxy = await proxies?.call();
    final d = await Directory.systemTemp.createTemp('hon-checkup');
    final hon = await App.create(dataDir: d.path, libraryDir: '${d.path}/lib', secrets: Secrets(null), persist: false);
    if (proxy != null) {
      // A replay reaches no site, so the sites' rate limits only make it wait.
      if (!proxy.recording) hon.extensions.rateLimited = false;
      hon.extensions.trustedCertificates = proxy.ca;
      hon.settings.set('net.proxy', proxy.address);
    }
    return _Worker(hon, d, proxy);
  }

  Future<void> close() async {
    images?.close(force: true);
    await proxy?.close();
    await dir.delete(recursive: true).catchError((_) => dir);
  }

  /// Null when replaying an extension that has no recording.
  Future<Checkup?> check(String code) async {
    final hon = this.hon, proxy = this.proxy, images = this.images;
    final id = await hon.extensions.installCode(proxy == null ? code : withSteadyRandom(code));
    final s = hon.sources[id]! as ExtensionSource;
    Tape? tape;
    if (proxy != null && !proxy.recording) {
      tape = Tape.read(Tape.fileFor(fixtures(), id));
      if (tape == null) return null;
      // What the device's browser did, as it did it then.
      final t = tape;
      hon.extensions.browserCheck = (name, url, cookies, {required show, required person, required plain, Object? onScreen}) async => t.checkFor(url.host);
      hon.extensions.browserRun = (r, {required cookie, required owner, required plain}) async {
        final got = t.runFor(r.url, r.expression);
        if (got == null) throw StateError('No hidden page recorded for ${r.url}');
        return got.result;
      };
    }
    proxy?.load(tape);
    final c = await checkSource(s, seed: tape?.seed, samples: tape != null && tape.seed == null ? 0 : 4, fetch: (u) async {
      if (images == null) return netFetch(hon.net)(s, u);
      final req = await images.getUrl(u);
      if (hon.net.userAgent.isNotEmpty) req.headers.set(HttpHeaders.userAgentHeader, hon.net.userAgent);
      // As Hon's own client does: an extension's image headers (a Referer, say).
      hon.net.authHeaders(u).forEach(req.headers.set);
      final res = await req.close();
      final bytes = await res.fold<BytesBuilder>(BytesBuilder(), (b, x) => b..add(x)).then((b) => b.takeBytes());
      return s.fixPage(u, imageOf(res.statusCode, bytes, u));
    });
    var line = '${c.name}: ${c.status.name} (${c.took.inSeconds} s)';
    if (proxy != null && proxy.recording && (c.status == CheckStatus.pass || c.status == CheckStatus.warn)) {
      Tape(c.version, DateTime.now().toUtc().toIso8601String(), proxy.takes, const [], c.seed).write(Tape.fileFor(fixtures(), id));
      line += ', recorded';
    }
    if (tape != null) {
      line += ', recorded ${tape.recorded.substring(0, 10)} with ${tape.version}';
      if (proxy!.misses.isNotEmpty) line += '\n  not recorded: ${proxy.misses.take(5).join('\n  not recorded: ')}';
    }
    stdout.writeln(line);
    return c;
  }
}

/// Writes build/checkup/<name>.txt, then .json, each renamed into place once written (it is
/// rewritten while a run goes on, and the nightly reads it), and returns the text.
String writeReport(String name, List<Checkup> runs, {String? platform}) {
  final out = Directory('build/checkup')..createSync(recursive: true);
  final p = platform ?? name;
  final text = checkupText(runs, hon: 'test', platform: p);
  final json = const JsonEncoder.withIndent(' ').convert({
    'hon': 'test',
    'platform': p,
    'checkups': [for (final c in runs) c.toJson()],
  });
  for (final (ext, content) in [('txt', text), ('json', json)]) {
    final tmp = File('${out.path}/$name.$ext.part')..writeAsStringSync(content, flush: true);
    tmp.renameSync('${out.path}/$name.$ext');
  }
  return text;
}

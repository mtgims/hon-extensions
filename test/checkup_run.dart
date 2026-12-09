// Runs Hon's checkup over the built extensions (site/*.js) and writes the report:
// build/checkup/<name>.json and .txt.
import 'dart:convert';
import 'dart:io';
import 'dart:typed_data';

import 'package:hon/core/app.dart';
import 'package:hon/core/secrets.dart';
import 'package:hon/extensions/checkup.dart';
import 'package:hon/extensions/extension_source.dart';

import '../tool/tape.dart';

/// Recordings live here, outside git: they hold the sites' pages and images.
Directory fixtures() => Directory(Platform.environment['HON_FIXTURES'] ?? 'fixtures');

/// `site/*.js`, or only those named in HON_ONLY (comma-separated file names without .js).
List<File> extensionFiles() {
  final only = Platform.environment['HON_ONLY']?.split(',').map((s) => s.trim()).where((s) => s.isNotEmpty).toSet();
  return [
    for (final f in Directory('site').listSync().whereType<File>())
      if (f.path.endsWith('.js') && (only == null || only.isEmpty || only.contains(stem(f)))) f,
  ]..sort((a, b) => a.path.compareTo(b.path));
}

String stem(File f) => f.uri.pathSegments.last.replaceAll('.js', '');

/// Workers from HON_JOBS, else [fallback].
int jobs(int fallback) => int.tryParse(Platform.environment['HON_JOBS'] ?? '') ?? fallback;

/// [proxies] null: straight to the sites. Otherwise each of the [jobs] workers, which check
/// extensions side by side, gets its own proxy from it. Recording: each extension that doesn't
/// fail gets its tape saved. Replaying: extensions without a tape are left out.
Future<List<Checkup>> runCheckups(List<File> files, {Future<TapeProxy> Function()? proxies, int jobs = 1}) async {
  // The binding answers HttpClient requests with 400; covers and pages need the real network.
  HttpOverrides.global = null;
  final results = List<Checkup?>.filled(files.length, null);
  var next = 0;
  int? take() => next < files.length ? next++ : null;
  await Future.wait([
    for (var w = 0; w < jobs.clamp(1, files.length.clamp(1, 64)); w++)
      () async {
        final proxy = await proxies?.call();
        try {
          await _work(files, results, take, proxy);
        } finally {
          await proxy?.close();
        }
      }(),
  ]);
  return results.nonNulls.toList();
}

Future<void> _work(List<File> files, List<Checkup?> results, int? Function() take, TapeProxy? proxy) async {
  final d = await Directory.systemTemp.createTemp('hon-checkup');
  final hon = await App.create(dataDir: d.path, libraryDir: '${d.path}/lib', secrets: Secrets(null), persist: false);
  final images = proxy?.client();
  if (proxy != null) {
    // A replay reaches no site, so the sites' rate limits only make it wait.
    if (!proxy.recording) hon.extensions.rateLimited = false;
    hon.extensions.trustedCertificates = proxy.ca;
    hon.settings.set('net.proxy', proxy.address);
  }
  try {
    for (int? i; (i = take()) != null;) {
      final f = files[i!];
      final id = await hon.extensions.installCode(await f.readAsString());
      final s = hon.sources[id]! as ExtensionSource;
      Tape? tape;
      if (proxy != null && !proxy.recording) {
        tape = Tape.read(Tape.fileFor(fixtures(), id));
        if (tape == null) continue;
        // What the device's browser did, as it did it then.
        final t = tape;
        hon.extensions.browserCheck = (name, url, cookies, {required show}) async => t.checkFor(url.host);
        hon.extensions.browserRun = (r, cookie) async {
          final got = t.runFor(r.url, r.expression);
          if (got == null) throw StateError('No hidden page recorded for ${r.url}');
          return got.result;
        };
      }
      proxy?.load(tape);
      final c = await checkSource(s, seed: tape?.seed, samples: tape != null && tape.seed == null ? 0 : 4, fetch: (u) async {
        if (images == null) {
          final r = await hon.net.get(u);
          if (r.status >= 400 || r.bytes.isEmpty) throw Exception('HTTP ${r.status} for $u');
          return s.fixPage(u, r.bytes);
        }
        final req = await images.getUrl(u);
        if (hon.net.userAgent.isNotEmpty) req.headers.set(HttpHeaders.userAgentHeader, hon.net.userAgent);
        // As Hon's own client does: an extension's image headers (a Referer, say).
        hon.net.authHeaders(u).forEach(req.headers.set);
        final res = await req.close();
        final bytes = await res.fold<BytesBuilder>(BytesBuilder(), (b, x) => b..add(x)).then((b) => b.takeBytes());
        if (res.statusCode >= 400 || bytes.isEmpty) throw Exception('HTTP ${res.statusCode} for $u');
        return s.fixPage(u, bytes);
      });
      results[i] = c;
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
    }
  } finally {
    images?.close(force: true);
    await d.delete(recursive: true).catchError((_) => d);
  }
}

/// Writes build/checkup/<name>.json and .txt and returns the text.
String writeReport(String name, List<Checkup> runs, {String? platform}) {
  final out = Directory('build/checkup')..createSync(recursive: true);
  final p = platform ?? name;
  File('${out.path}/$name.json').writeAsStringSync(const JsonEncoder.withIndent(' ').convert({
    'hon': 'test',
    'platform': p,
    'checkups': [for (final c in runs) c.toJson()],
  }));
  final text = checkupText(runs, hon: 'test', platform: p);
  File('${out.path}/$name.txt').writeAsStringSync(text);
  return text;
}

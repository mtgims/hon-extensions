// Hon's checkup of every built extension against the live sites, on this machine:
//   HON_LIVE=1 flutter test test/checkup_test.dart
// Writes build/checkup/<platform>.json and .txt (the same report a device run writes), and
// fails when an extension fails. HON_ONLY=comix,mangadex checks only those files.
@Tags(['live'])
library;

import 'dart:convert';
import 'dart:io';

import 'package:flutter_test/flutter_test.dart';
import 'package:hon/core/app.dart';
import 'package:hon/core/secrets.dart';
import 'package:hon/extensions/checkup.dart';
import 'package:hon/extensions/extension_source.dart';

void main() {
  final live = Platform.environment['HON_LIVE'] == '1';
  final only = Platform.environment['HON_ONLY']?.split(',').map((s) => s.trim()).toSet();

  test('every extension passes its checkup', () async {
    // The binding answers HttpClient requests with 400; covers and pages need the real network.
    HttpOverrides.global = null;
    final d = await Directory.systemTemp.createTemp('hon-checkup');
    addTearDown(() => d.delete(recursive: true));
    final hon = await App.create(dataDir: d.path, libraryDir: '${d.path}/lib', secrets: Secrets(null), persist: false);

    final files = [
      for (final f in Directory('site').listSync().whereType<File>())
        if (f.path.endsWith('.js') && (only == null || only.contains(f.uri.pathSegments.last.replaceAll('.js', '')))) f,
    ]..sort((a, b) => a.path.compareTo(b.path));
    final runs = <Checkup>[];
    for (final f in files) {
      final id = await hon.extensions.installCode(await f.readAsString());
      final s = hon.sources[id]! as ExtensionSource;
      runs.add(await checkSource(s, fetch: (u) async {
        final r = await hon.net.get(u);
        if (r.status >= 400 || r.bytes.isEmpty) throw Exception('HTTP ${r.status} for $u');
        return s.fixPage(u, r.bytes);
      }));
      stdout.writeln('${runs.last.name}: ${runs.last.status.name} (${runs.last.took.inSeconds} s)');
    }

    final platform = Platform.operatingSystem;
    final out = Directory('build/checkup')..createSync(recursive: true);
    File('${out.path}/$platform.json').writeAsStringSync(const JsonEncoder.withIndent(' ').convert({
      'hon': 'test',
      'platform': platform,
      'checkups': [for (final c in runs) c.toJson()],
    }));
    final text = checkupText(runs, hon: 'test', platform: platform);
    File('${out.path}/$platform.txt').writeAsStringSync(text);
    stdout.write(text);
    expect([for (final c in runs) if (c.status == CheckStatus.fail) c.name], isEmpty, reason: text);
  }, skip: !live, timeout: const Timeout(Duration(minutes: 30)));
}

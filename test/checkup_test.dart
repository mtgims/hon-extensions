// Hon's checkup of every built extension against the live sites:
//   HON_LIVE=1 flutter test test/checkup_test.dart
// Writes build/checkup/<platform>.json and .txt (the same report a device run writes), and
// fails when an extension fails. HON_ONLY=comix,mangadex checks only those files; HON_JOBS=n
// checks n side by side.
// HON_RECORD=1 also records each extension that doesn't fail into fixtures/ for
// test/replay_test.dart (needs openssl).
@Tags(['live'])
library;

import 'dart:io';

import 'package:flutter_test/flutter_test.dart';
import 'package:hon/extensions/checkup.dart';

import 'checkup_run.dart';
import '../tool/tape.dart';

void main() {
  final live = Platform.environment['HON_LIVE'] == '1';
  final record = Platform.environment['HON_RECORD'] == '1';

  test('every extension passes its checkup', () async {
    TapeProxy? first = record ? await TapeProxy.start(recording: true) : null;
    if (record && first == null) stdout.writeln('No openssl: checking without recording');
    // One at a time unless asked: extensions can share a site's servers (BaeToon and Manga Ball).
    final runs = await runCheckups(extensionFiles(), jobs: jobs(1), proxies: first == null ? null : () async {
      final p = first ?? (await TapeProxy.start(recording: true))!;
      first = null;
      return p;
    });
    final text = writeReport(Platform.operatingSystem, runs);
    stdout.write(text);
    expect([for (final c in runs) if (c.status == CheckStatus.fail) c.name], isEmpty, reason: text);
  }, skip: !live, timeout: const Timeout(Duration(minutes: 30)));
}

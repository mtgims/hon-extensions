// Hon's checkup of every built extension against answers recorded from the sites
// (HON_RECORD=1 test/checkup_test.dart, the nightly run does it), offline. Fails when an
// extension fails: Hon or the extension changed, since the site's answers didn't.
//   flutter test test/replay_test.dart        HON_ONLY=comix,mangadex for some, HON_JOBS=n workers
// Report: build/checkup/replay.json and .txt. Skipped when nothing is recorded or no openssl.
import 'dart:io';

import 'package:flutter_test/flutter_test.dart';
import 'package:hon/extensions/checkup.dart';

import 'checkup_run.dart';
import '../tool/tape.dart';

void main() {
  final recorded = fixtures().existsSync() && fixtures().listSync().any((f) => f.path.endsWith('.tape'));

  test('every recorded extension passes its checkup on its recorded answers', () async {
    TapeProxy? first = await TapeProxy.start(recording: false);
    if (first == null) return markTestSkipped('needs openssl to make certificates');
    // Offline, so nothing holds the workers back but this machine.
    final runs = await runCheckups(extensionFiles(), jobs: jobs(Platform.numberOfProcessors.clamp(1, 8)), proxies: () async {
      final p = first ?? (await TapeProxy.start(recording: false))!;
      first = null;
      return p;
    });
    final text = writeReport('replay', runs, platform: 'replay');
    // Recorded on a device that decodes a format this one can't (AVIF on Linux): not a change.
    bool undecodable(Checkup c) =>
        c.steps.where((s) => s.status == CheckStatus.fail).every((s) => s.detail.contains("doesn't decode on this device"));
    for (final c in runs) {
      if (c.status == CheckStatus.fail && undecodable(c)) print('${c.name}: images in a format this device can\'t decode; not counted');
    }
    expect([for (final c in runs) if (c.status == CheckStatus.fail && !undecodable(c)) c.name], isEmpty, reason: text);
  }, skip: recorded ? false : 'nothing recorded in fixtures/', timeout: const Timeout(Duration(minutes: 20)));
}

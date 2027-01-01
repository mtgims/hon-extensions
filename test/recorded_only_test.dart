// Sites that block whoever they take for a bot aren't visited by a run over every extension.
import 'dart:io';

import 'package:flutter_test/flutter_test.dart';

import 'checkup_run.dart';

void main() {
  List<String> names({bool live = false, String named = ''}) => [for (final f in extensionFiles(live: live, named: named)) stem(f)];

  test('a live run over all leaves them out; one that names them, and the replay, do not', () {
    expect(names(live: true), isNot(contains('kumanga')));
    expect(names(live: true), contains('mangadex'));
    expect(names(live: true, named: 'kumanga'), ['kumanga']);
    expect(names(), contains('kumanga'));
  });

  test('phones and GitHub take the same ones', () async {
    final r = await Process.run('tool/live_names.sh', const []);
    expect(r.exitCode, 0, reason: '${r.stderr}');
    expect('${r.stdout}'.trim().split('\n')..sort(), names(live: true)..sort());
  });

  test('each is an extension here', () => expect(names(), containsAll(recordedOnly())));
}

// Offline: how BaeToon's title data becomes Hon's tags.
import 'dart:io';

import 'package:extension_engine/extension_engine.dart';
import 'package:flutter_test/flutter_test.dart';

void main() {
  late Extension e;
  setUpAll(() async {
    final code = '${await File('site/baetoon.js').readAsString()}\n'
        'extension.internal = function (name, args) { return baetoonInternals[name].apply(null, args); };';
    e = Extension(code: code, manifest: await Extension.readManifest(code), cache: ExtensionCache());
  });
  tearDownAll(() => e.dispose());
  Future<Object?> run(String name, List<Object?> args) => e.call('internal', [name, args]);

  // Pick Me Up's author and artist fields, as the site sends them.
  const pickMeUp = 'Hermod (헤르모드), U-Ne Cho (조우네), REDICE Studio (레드아이스 스튜디오), Wasakbasak (REDICE STUDIO)';

  test('several people in one author or artist field are a tag each', () async {
    final item = await run('toItem', [
      {'id': 'x', 'title': 'Pick Me Up', 'author': pickMeUp, 'artist': pickMeUp},
    ]) as Map;
    final tags = (item['tags'] as List).cast<String>();
    expect(tags.where((t) => t.startsWith('artist:')), [
      'artist:hermod (헤르모드)', 'artist:u-ne cho (조우네)', 'artist:redice studio (레드아이스 스튜디오)', 'artist:wasakbasak (redice studio)',
    ]);
    expect(tags.where((t) => t.startsWith('author:')), hasLength(4));
  });

  test('commas in brackets stay in the name; repeats and placeholders are left out', () async {
    expect(await run('people', ['Studio (A, B), Kim']), ['Studio (A, B)', 'Kim']);
    expect(await run('people', ['Kim, Kim , Korean Creator,']), ['Kim']);
    expect(await run('people', [null]), isEmpty);
  });
}

// Offline: every built extension loads, passes Hon's checks and opens its own links.
import 'dart:io';

import 'package:extension_engine/extension_engine.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:hon/extensions/protocol.dart';

void main() {
  final files = {for (final f in Directory('site').listSync().whereType<File>()) if (f.path.endsWith('.js')) f.uri.pathSegments.last: f};

  test('the site folder is built', () {
    expect(files.keys, containsAll(['nhentai.js', 'ehentai.js', 'exhentai.js']));
  });

  for (final (file, id, name, link, expected) in [
    ('nhentai.js', 'net.nhentai', 'nHentai', 'https://nhentai.net/g/177013/', '177013'),
    ('ehentai.js', 'org.e-hentai', 'E-Hentai', 'https://e-hentai.org/g/4375930/045c69beff/', '4375930/045c69beff'),
    ('exhentai.js', 'org.exhentai', 'ExHentai', 'https://exhentai.org/g/4375930/045c69beff/', '4375930/045c69beff'),
  ]) {
    test(file, () async {
      final m = checkHonManifest(await Extension.readManifest(await files[file]!.readAsString()));
      expect(m['id'], id);
      expect(m['name'], name);
      expect(LinkPatterns(m).idFor(link), expected);
    });
  }

  test("E-Hentai and ExHentai don't open each other's links", () async {
    final eh = LinkPatterns(await Extension.readManifest(await files['ehentai.js']!.readAsString()));
    final ex = LinkPatterns(await Extension.readManifest(await files['exhentai.js']!.readAsString()));
    expect(eh.idFor('https://exhentai.org/g/1/0123456789/'), isNull);
    expect(ex.idFor('https://e-hentai.org/g/1/0123456789/'), isNull);
  });
}

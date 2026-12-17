// Offline: the Spanish sites' own decoding.
import 'dart:io';

import 'package:extension_engine/extension_engine.dart';
import 'package:flutter_test/flutter_test.dart';

Future<Extension> _load(String file, String internals) async {
  final code = '${await File('site/$file').readAsString()}\n'
      'extension.internal = function (name, args) { return $internals[name].apply(null, args); };';
  return Extension(code: code, manifest: await Extension.readManifest(code), cache: ExtensionCache());
}

void main() {
  test('MangaTV: P.A.C.K.E.R. comes undone without running it', () async {
    final e = await _load('mangatv.js', 'mangatvInternals');
    addTearDown(e.dispose);
    // Packed with base 62: word 0 is "0", 10 is "a", 36 is "A"; empty words stay as they are.
    final words = List.filled(37, '')..setAll(0, ['ReaderBlob', 'start', 'x']);
    words[10] = 'ten';
    words[36] = 'thirtysix';
    final packed = "eval(function(p,a,c,k,e,d){return p}('0 1(\\'2\\') A a',62,37,'${words.join('|')}'.split('|'),0,{}))";
    expect(await e.call('internal', ['unpack', [packed]]), "ReaderBlob start('x') thirtysix ten");
    expect(await e.call('internal', ['unpack', ['no packer here']]), isNull);
  });

  test('Olympus: covers sent as paths on the site get its address', () async {
    final e = await _load('olympus.js', 'olympusInternals');
    addTearDown(e.dispose);
    expect(await e.call('internal', ['cover', ['/img/240/oW9vqYZM.webp']]), 'https://olympusxyz.com/img/240/oW9vqYZM.webp');
    expect(await e.call('internal', ['cover', ['https://img.example.com/a.webp']]), 'https://img.example.com/a.webp');
    expect(await e.call('internal', ['cover', ['']]), isNull);
  });

  test('ManhwaShot: a page\'s data from the JSON its app reads', () async {
    final e = await _load('manhwashot.js', 'manhwashotInternals');
    addTearDown(e.dispose);
    const html = '<body><div id="app-root"></div><script type="application/json" id="initial-data">'
        r'{"page":"series","chapters":[2.5,1],"chDates":{"1":1796688034,"2.5":1796688043},"note":"a <\/b>"}'
        '</script><script>x()</script></body>';
    expect(await e.call('internal', ['initialData', [html]]), {
      'page': 'series',
      'chapters': [2.5, 1],
      'chDates': {'1': 1796688034, '2.5': 1796688043},
      'note': 'a </b>',
    });
    expect(await e.call('internal', ['initialData', ['<html><body>old page</body></html>']]), null);
    expect(await e.call('internal', ['initialData', ['<script id="initial-data">{broken</script>']]), null);
    expect(await e.call('internal', ['cover', ['https://img.manhwashot.lat/a.jpg?v=2&amp;w=360&amp;f=webp']]), 'https://img.manhwashot.lat/a.jpg?v=2&f=webp');
  });

  test('TmoManhwa: genre names become the site\'s page names', () async {
    final e = await _load('tmomanhwa.js', 'tmomanhwaInternals');
    addTearDown(e.dispose);
    expect(await e.call('internal', ['slugify', ['Ciencia Ficción']]), 'ciencia-ficcion');
    expect(await e.call('internal', ['slugify', ['  Vida  Escolar ']]), 'vida-escolar');
  });
}

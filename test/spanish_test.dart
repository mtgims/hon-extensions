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

  test('ManhwaShot: chapter dates from the page\'s Next.js data', () async {
    final e = await _load('manhwashot.js', 'manhwashotInternals');
    addTearDown(e.dispose);
    const html = r'self.__next_f.push([1,"x:{\"slug\":\"a\",\"dates\":{\"1\":1796688034,\"2.5\":1796688043},\"levels\":{\"2.5\":\"vip\"}}"])';
    expect(await e.call('internal', ['nextData', [html, 'dates']]), {'1': 1796688034, '2.5': 1796688043});
    expect(await e.call('internal', ['nextData', [html, 'levels']]), {'2.5': 'vip'});
    expect(await e.call('internal', ['nextData', [html, 'missing']]), <String, Object?>{});
    expect(await e.call('internal', ['cover', ['https://img.manhwashot.lat/a.jpg?v=2&amp;w=360&amp;f=webp']]), 'https://img.manhwashot.lat/a.jpg?v=2&f=webp');
  });

  test('TmoManhwa: genre names become the site\'s page names', () async {
    final e = await _load('tmomanhwa.js', 'tmomanhwaInternals');
    addTearDown(e.dispose);
    expect(await e.call('internal', ['slugify', ['Ciencia Ficción']]), 'ciencia-ficcion');
    expect(await e.call('internal', ['slugify', ['  Vida  Escolar ']]), 'vida-escolar');
  });
}

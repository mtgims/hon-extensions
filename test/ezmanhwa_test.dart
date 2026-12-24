// Offline: a chapter's pages on EZManhwa sites, as api.magustoon.org lists them.
import 'dart:convert';
import 'dart:io';

import 'package:extension_engine/extension_engine.dart';
import 'package:flutter_test/flutter_test.dart';

/// Lists each chapter's files with `order` counting up, whatever the files are numbered.
const _chapters = {
  'mixed': ['004.jpg', '003.jpg', '001.jpg', '002.jpg'],
  'long': ['10.webp', '2.webp', '1.webp', '3.webp', '4.webp', '5.webp', '6.webp', '7.webp', '8.webp', '9.webp', '0.webp'],
  'gap': ['005.jpg', '003.jpg', '001.jpg'],
  'twice': ['002.jpg', '001.jpg', '002.png'],
  'named': ['b1.jpg', 'cover.jpg', 'a2.jpg'],
};

class _Api implements Transport {
  @override
  Future<TransportResponse> send(String method, Uri uri, Map<String, String> headers, List<int>? body, Duration timeout) async {
    final files = _chapters[uri.pathSegments.last]!;
    final json = {
      'images': [for (final (i, f) in files.indexed) {'url': 'https://media.magustoon.org/upload/series/s/X/$f', 'order': i, 'width': null, 'height': null}],
    };
    return TransportResponse(200, {'content-type': ['application/json']}, Stream.value(utf8.encode(jsonEncode(json))));
  }

  @override
  void close() {}
}

void main() {
  late Extension e;
  setUp(() async {
    final code = await File('site/magusmanga.js').readAsString();
    e = Extension(code: code, manifest: await Extension.readManifest(code), cache: ExtensionCache(), net: const NetConfig(platform: _Api.new));
  });
  tearDown(() => e.dispose());

  Future<List<String>> pages(String chapter) async => [
        for (final p in await e.call('pages', [{'id': 's', 'chapter': chapter}]) as List) Uri.parse('${(p as Map)['url']}').pathSegments.last,
      ];

  test('pages listed out of order are read by their numbers', () async {
    expect(await pages('mixed'), ['001.jpg', '002.jpg', '003.jpg', '004.jpg']);
    expect(await pages('long'), ['0.webp', '1.webp', '2.webp', '3.webp', '4.webp', '5.webp', '6.webp', '7.webp', '8.webp', '9.webp', '10.webp']);
  });

  test("files that aren't numbered one by one stay as the site lists them", () async {
    for (final c in ['gap', 'twice', 'named']) {
      expect(await pages(c), _chapters[c]);
    }
  });
}

// Offline: a chapter's pages, as atsu.moe's API answers for them.
import 'dart:convert';
import 'dart:io';

import 'package:extension_engine/extension_engine.dart';
import 'package:flutter_test/flutter_test.dart';

/// Answers as the site does: in order to its own pages, mixed up to anything else, with `number`
/// counting up either way.
class _Site implements Transport {
  @override
  Future<TransportResponse> send(String method, Uri uri, Map<String, String> headers, List<int>? body, Duration timeout) async {
    final own = headers.entries.any((h) => h.key.toLowerCase() == 'sec-fetch-site' && h.value == 'same-origin');
    final files = own ? const ['0', '1', '2', '3'] : const ['2', '0', '3', '1'];
    final json = uri.path == '/api/read/chapter'
        ? {
            'readChapter': {
              'id': 'c1',
              'pages': [for (final (i, f) in files.indexed) {'id': 'c1-$i', 'image': '/static/pages/m1/c1/$f.webp', 'number': i}],
            },
          }
        : null;
    return TransportResponse(json == null ? 404 : 200, {'content-type': ['application/json']}, Stream.value(utf8.encode(jsonEncode(json))));
  }

  @override
  void close() {}
}

void main() {
  test("a chapter's pages come in the order they're read", () async {
    final code = await File('site/atsumaru.js').readAsString();
    final e = Extension(
      code: code,
      manifest: await Extension.readManifest(code),
      cache: ExtensionCache(),
      net: const NetConfig(platform: _Site.new),
    );
    addTearDown(e.dispose);
    expect(await e.call('pages', [{'id': 'm1', 'chapter': 'c1'}]),
        [for (var i = 0; i < 4; i++) 'https://cdn.atsu.moe/static/pages/m1/c1/$i.webp']);
  });
}

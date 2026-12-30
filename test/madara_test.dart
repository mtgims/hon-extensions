// Offline: what Madara sites answer when they give no chapter list.
import 'dart:convert';
import 'dart:io';

import 'package:extension_engine/extension_engine.dart';
import 'package:flutter_test/flutter_test.dart';

/// The page of the IP2Location Country Blocker plugin, without its picture.
const _refused = '<html><head><meta http-equiv="content-type" content="text/html;charset=utf-8"><title>Error 403: Access Denied</title></head><body></body></html>';

class _Site implements Transport {
  @override
  Future<TransportResponse> send(String method, Uri uri, Map<String, String> headers, List<int>? body, Duration timeout) async {
    final (status, html) = switch (uri.path) {
      '/manga/refused/' || '/manga/empty/' => (200, '<body><div class="post-title"><h1>Paper Lighthouse</h1></div><div id="manga-chapters-holder" data-id="7"></div></body>'),
      '/manga/refused/ajax/chapters/' => (403, _refused),
      '/manga/empty/ajax/chapters/' => (200, ''),
      _ => (400, '0'),
    };
    return TransportResponse(status, {'content-type': ['text/html; charset=UTF-8']}, Stream.value(utf8.encode(html)));
  }

  @override
  void close() {}
}

void main() {
  late Extension e;
  setUp(() async {
    final code = await File('site/yurionline.js').readAsString();
    e = Extension(code: code, manifest: await Extension.readManifest(code), cache: ExtensionCache(), net: const NetConfig(platform: _Site.new));
  });
  tearDown(() => e.dispose());

  test('a site that refuses this country its chapter list says so, instead of a series without chapters', () async {
    await expectLater(e.call('item', ['refused']), throwsA(isA<ExtensionException>().having((x) => x.code, 'code', 'blocked')));
  });

  test('a series with no chapters yet still opens', () async {
    expect((await e.call('item', ['empty']) as Map)['chapters'], isEmpty);
  });
}

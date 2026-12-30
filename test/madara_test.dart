// Offline: what Madara sites answer when they give no chapter list.
import 'dart:convert';
import 'dart:io';

import 'package:extension_engine/extension_engine.dart';
import 'package:flutter_test/flutter_test.dart';

/// The page of the IP2Location Country Blocker plugin, without its picture.
const _refused = '<html><head><meta http-equiv="content-type" content="text/html;charset=utf-8"><title>Error 403: Access Denied</title></head><body></body></html>';

String _card(String id) => '<div class="page-item-detail"><img src="https://yuri-online.com/$id.jpg"><h3 class="post-title"><a href="https://yuri-online.com/manga/$id/">$id</a></h3></div>';

const _chapter = '<ul><li class="wp-manga-chapter"><a href="https://yuri-online.com/manga/open/capitulo-1/">Capítulo 1</a></li></ul>';

class _Site implements Transport {
  @override
  Future<TransportResponse> send(String method, Uri uri, Map<String, String> headers, List<int>? body, Duration timeout) async {
    final (status, html) = switch (uri.path) {
      '/manga/refused/' || '/manga/empty/' => (200, '<body><div class="post-title"><h1>Paper Lighthouse</h1></div><div id="manga-chapters-holder" data-id="7"></div></body>'),
      '/manga/refused/ajax/chapters/' => (403, _refused),
      '/manga/empty/ajax/chapters/' => (200, ''),
      // The list still has a title its site took out.
      '/wp-admin/admin-ajax.php' => (200, [for (final id in ['removed', 'open', 'c', 'd', 'e']) _card(id)].join()),
      '/manga/removed/' => (404, ''),
      '/manga/open/' => (200, '<body><div class="post-title"><h1>Open</h1></div></body>'),
      '/manga/open/ajax/chapters/' => (200, _chapter),
      '/manga/open/capitulo-1/' => (200, '<div class="reading-content"><img src="https://yuri-online.com/1.jpg"></div>'),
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

  test('the self-test goes on past a title the site lists but took out', () async {
    expect([for (final t in await e.selfTest()) if (!t.passed) '${t.name}: ${t.error}'], isEmpty);
  });
}

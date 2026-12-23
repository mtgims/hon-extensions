// Offline: KuManga's series and chapter pages, cut down to the markup the site sends.
import 'dart:convert';
import 'dart:io';

import 'package:extension_engine/extension_engine.dart';
import 'package:flutter_test/flutter_test.dart';

String _row(String n) => '<div class="media-chapter"><a href="/manga/341/capitulo/$n" class="link-default media-chapter__elink">'
    '<div class="media-chapter__name text-truncate"><font><strong>Capítulo $n</strong></font></div></a></div>';

String _listed(String n, [String? title]) =>
    '{"@type":"Chapter","name":${jsonEncode(title)},"url":"https://www.kumanga.com/manga/341/capitulo/$n"}';

final _series = '<html><head><script type="application/ld+json">{"@context":"https://schema.org","@type":"WebSite"}</script>'
    '<script type="application/ld+json">{"@context":"https://schema.org","@type":"Book","name":"Komi-san","workExample":['
    '${_listed('501')},${_listed('500.1')},${_listed('413', 'Maquillaje')},${_listed('0')}]}</script></head>'
    '<body><h1 class="media-name__main">Komi-san <small>Manga</small></h1>${_row('501')}${_row('500.1')}'
    '<script>window.JAJ = [{"v":2,"NumCap":"413","title":"Maquillaje"},{"v":2,"NumCap":"0","title":null}];'
    'window.EXTRA_CHAPTERS = window.JAJ;</script></body></html>';

String _upload(int id) => '<div class="cbutton"><a class="btn btn-danger btn-block readButton" href="/manga/c/$id">LEER</a></div>';

class _Site implements Transport {
  @override
  Future<TransportResponse> send(String method, Uri uri, Map<String, String> headers, List<int>? body, Duration timeout) async {
    final (status, html, location) = switch (uri.path) {
      '/manga/341' => (200, _series, null),
      '/manga/341/capitulo/501' => (200, '<body>${_upload(715415)}${_upload(715252)}</body>', null),
      '/manga/341/capitulo/500.1' => (302, '', '/manga/c/532191'),
      '/manga/341/capitulo/0' => (200, '<body><h1>¡Oops! ¡Error nuestro!</h1></body>', null),
      _ => (404, '', null),
    };
    return TransportResponse(status, {'content-type': ['text/html; charset=UTF-8'], if (location != null) 'location': [location]}, Stream.value(utf8.encode(html)));
  }

  @override
  void close() {}
}

void main() {
  late Extension e;
  final read = <String>[];
  setUp(() async {
    read.clear();
    final code = await File('site/kumanga.js').readAsString();
    e = Extension(
      code: code,
      manifest: await Extension.readManifest(code),
      cache: ExtensionCache(),
      net: const NetConfig(platform: _Site.new),
      onBrowserRun: (run) async {
        read.add('${run.url}');
        return '["https://img.example.com/1.jpg"]';
      },
    );
  });
  tearDown(() => e.dispose());

  test('a long series has every chapter, not only the newest the page links', () async {
    final item = await e.call('item', ['341']) as Map;
    expect([for (final c in item['chapters'] as List) ((c as Map)['id'], c['number'], c['title'])], [
      ('0', 0, ''),
      ('413', 413, 'Maquillaje'),
      ('500.1', 500.1, ''),
      ('501', 501, ''),
    ]);
  });

  test('a chapter several groups uploaded opens the first upload; one with none says so', () async {
    Future<Object?> pages(String chapter) => e.call('pages', [{'id': '341', 'chapter': chapter}]);
    await pages('501');
    await pages('500.1');
    expect(read, ['https://www.kumanga.com/manga/leer/715415', 'https://www.kumanga.com/manga/leer/532191']);
    await expectLater(pages('0'), throwsA(predicate((e) => '$e'.contains('no upload of this chapter'))));
  });
}

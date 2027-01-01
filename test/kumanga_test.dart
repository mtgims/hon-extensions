// Offline: KuManga's series and chapter pages, cut down to the markup the site sends.
import 'dart:convert';
import 'dart:io';

import 'package:extension_engine/extension_engine.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:hon/extensions/extension_source.dart';

String _row(String n) => '<div class="media-chapter"><a href="/manga/341/capitulo/$n" class="link-default kx-chapter-link">'
    '<div class="media-chapter__name text-truncate"><font><span class="kx-chap-name">Capítulo $n</span></font></div></a></div>';

String _page(String older) => '<html><head><script type="application/ld+json">{"@context":"https://schema.org","@type":"Book","name":"Komi-san"}</script></head>'
    '<body><h1 class="media-name__main">Komi-san <small>Manga</small></h1>${_row('501')}${_row('500.1')}'
    '<script>\nwindow.JAJ = $older;\nwindow.EXTRA_CHAPTERS = window.JAJ;</script></body></html>';

final _series = _page('[{"kxN":"413","kxT":"Maquillaje"},{"kxN":"0","kxT":null}]');

/// The same list under the names it had before.
final _renamed = _page('[{"v":2,"NumCap":"413","title":"Maquillaje"},{"v":2,"NumCap":"0","title":null}]');

/// The same list as pairs, which the page names itself.
final _pairs = _page('[["413","Maquillaje"],["0",null]].map(function (p) { return { kxN: p[0], kxT: p[1] }; })');

const _list = '<body><ul><li class="kk_s_eli"><a href="https://www.kumanga.com/manga/341/komi-san"><img data-src="https://static.kumanga.com/manga/1/341.jpg" '
    'src="/assets/img/cover_default.jpg" alt="Komi-san"><h3>Komi-san</h3></a></li></ul></body>';

const _found = '<body><ul><li class="kk_s_eli"><a href="https://www.kumanga.com/manga/523/naruto"><img data-src="https://static.kumanga.com/manga/1/523.jpg" '
    'src="/assets/img/cover_default.jpg" alt="Naruto"><h3>Naruto</h3></a></li></ul></body>';

String _upload(int id) => '<div class="cbutton"><a class="btn btn-danger btn-block readButton" href="/manga/c/$id">LEER</a></div>';

/// Its reader, which only opens from the page of the upload: to anyone else it's a trap.
String _reader(int id) => '<!DOCTYPE html> <html><link rel="prefetch" href="https://ads.example/"><head><base href="https://www.kumanga.com/"></head>'
    '<body><script src="https://ads.example/check.js"></script><div id="rkx" data-upload="$id"></div></body></html>';

class _Site implements Transport {
  @override
  Future<TransportResponse> send(String method, Uri uri, Map<String, String> headers, List<int>? body, Duration timeout) async {
    final from = '${headers['referer'] ?? headers['Referer']}'.replaceFirst('https://www.kumanga.com', '');
    final upload = RegExp(r'^/manga/(c|leer)/(\d+)$').firstMatch(uri.path);
    if (upload != null) {
      final id = int.parse(upload[2]!), known = {715415: '/manga/341/capitulo/501', 532191: '/manga/341'}[id];
      final ok = upload[1] == 'c' ? from == known : from == '/manga/c/$id';
      return TransportResponse(ok ? 200 : 403, {'content-type': ['text/html; charset=UTF-8']}, Stream.value(utf8.encode(upload[1] == 'c' ? '<body>${_upload(id)}</body>' : _reader(id))));
    }
    final (status, html, location) = switch (uri.path) {
      // Sent on to the whole list, without the words, unless the request comes from the site.
      '/mangalist' when uri.queryParameters.containsKey('keywords') =>
        '${headers['referer'] ?? headers['Referer']}'.startsWith('https://www.kumanga.com/') ? (200, _found, null) : (302, '', '/mangalist?&page=1'),
      '/mangalist' when uri.queryParameters['page'] == '2' => from == '/mangalist?types=1&page=1' ? (200, _list, null) : (302, '', '/mangalist?page=1'),
      '/mangalist' => (200, _list, null),
      '/manga/341' => (200, _series, null),
      '/manga/342' => (200, _renamed, null),
      '/manga/343' => (200, _pairs, null),
      '/manga/341/capitulo/501' when from == '/manga/341' => (200, '<body>${_upload(715415)}${_upload(715252)}</body>', null),
      '/manga/341/capitulo/500.1' when from == '/manga/341' => (302, '', '/manga/c/532191'),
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
  final read = <String>[], html = <String>[];
  // The reader's own addresses, as it gives them: the picture's real one in hex.
  String through(String url) => '/image.php?src=${[for (final b in utf8.encode(url)) b.toRadixString(16).padLeft(2, '0')].join().toUpperCase()}';
  var shown = <String>[];
  setUp(() async {
    read.clear();
    html.clear();
    shown = ['https://img.example.com/1.jpg'];
    final code = await File('site/kumanga.js').readAsString();
    e = Extension(
      code: code,
      manifest: await Extension.readManifest(code),
      cache: ExtensionCache(),
      net: const NetConfig(platform: _Site.new),
      onBrowserRun: (run) async {
        read.add('${run.url}');
        html.add('${run.html}');
        return jsonEncode(shown);
      },
    );
  });
  tearDown(() => e.dispose());

  test('a long series has every chapter, not only the newest the page links', () async {
    for (final id in ['341', '342', '343']) {
      final item = await e.call('item', [id]) as Map;
      expect([for (final c in item['chapters'] as List) ((c as Map)['id'], c['number'], c['title'])], [
        ('0', 0, ''),
        ('413', 413, 'Maquillaje'),
        ('500.1', 500.1, ''),
        ('501', 501, ''),
      ]);
    }
  });

  test('the list gives the lazy-loaded cover, not its placeholder', () async {
    final r = await e.call('search', [{'text': '', 'include': [], 'exclude': [], 'sort': '', 'feed': '', 'minPages': 0, 'maxPages': 0, 'filters': {}}, null]) as Map;
    expect([for (final i in r['items'] as List) (i as Map)['thumb']], ['https://static.kumanga.com/manga/1/341.jpg']);
  });

  test('a search gives what was typed, not the whole list the site sends strangers to', () async {
    final r = await e.call('search', [{'text': 'naruto', 'include': [], 'exclude': [], 'sort': '', 'feed': '', 'minPages': 0, 'maxPages': 0, 'filters': {}}, null]) as Map;
    expect([for (final i in r['items'] as List) (i as Map)['title']], ['Naruto']);
  });

  test('a chapter several groups uploaded opens the first upload; one with none says so', () async {
    Future<Object?> pages(String chapter) => e.call('pages', [{'id': '341', 'chapter': chapter}]);
    await pages('501');
    await pages('500.1');
    expect(read, ['https://www.kumanga.com/manga/leer/715415', 'https://www.kumanga.com/manga/leer/532191']);
    await expectLater(pages('0'), throwsA(predicate((e) => '$e'.contains('no upload of this chapter'))));
  });

  test("pages come straight from the picture servers, asked for as from the site", () async {
    const real = ['https://s99.kmcdn.top/manga/958/240346/1.jpg', 'https://eve.manga.tel/manga/15022/787370/1.jpg'];
    shown = [through(real.first), real.last];
    expect(await e.call('pages', [{'id': '341', 'chapter': '501'}]), [
      for (final u in real) {'url': '$u?r=1', 'headers': {'Referer': 'https://www.kumanga.com/'}},
    ]);
    final source = ExtensionSource(e);
    for (final u in [...real, 'https://static.kumanga.com/manga/1/341.jpg']) {
      expect(source.headersFor(Uri.parse(u))['referer'], 'https://www.kumanga.com/', reason: u);
    }
  });

  test("the reader is opened from its upload's page, and runs no one else's scripts", () async {
    await e.call('pages', [{'id': '341', 'chapter': '501'}]);
    final page = html.single;
    expect(page, contains('data-upload="715415"'));
    expect(page, isNot(contains('<link')));
    final policy = RegExp(r'<html><meta http-equiv="Content-Security-Policy" content="([^"]+)">').firstMatch(page)![1]!;
    expect(policy, startsWith("default-src 'none';"));
    expect({for (final m in RegExp(r'https://[^ ;]+').allMatches(policy)) m[0]}, {'https://www.kumanga.com', 'https://cdn.jsdelivr.net'});
  });

  test('the next page of a list is opened from the one before it', () async {
    final r = await e.call('search', [{'text': '', 'include': ['type:manga'], 'exclude': [], 'sort': '', 'feed': '', 'minPages': 0, 'maxPages': 0, 'filters': {}}, 2]) as Map;
    expect([for (final i in r['items'] as List) (i as Map)['title']], ['Komi-san']);
  });
}

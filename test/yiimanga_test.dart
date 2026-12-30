import 'package:flutter_test/flutter_test.dart';

import 'support/made_up_site.dart';

String card(String id, String name) => '<div class="latest-item"><div class="latest-left"><a href="/manhwa/$id/"><img data-src="https://leermanhwas.com/thumbnails/$id.jpg" src="/images/loading.gif"></a></div>'
    '<div class="latest-right"><a href="/site/detail/?slug=$id"><h3 class="title-smaller"> $name </h3></a></div></div>';

const next = '<ul class="pagination"><li class="next"><a href="#">»</a></li></ul>';

void main() {
  test('A title opens with its other names, facts and chapters, oldest first, and its pages', () async {
    final e = await onSite('leermanhwas', {
      'leermanhwas.com/manhwa/luna/': '<img class="img-cover" src="/thumbnails/luna.jpg"><h1 class="main-info-title"> Luna </h1><ul class="main-info-list">'
          '<li><h4>Moon/ 달</h4></li><li><h5>Autores</h5><div><a href="https://leermanhwas.com/autor/ana-paz/">Ana Paz</a></div></li>'
          '<li><h5>Géneros</h5><div><a href="https://leermanhwas.com/genero/drama/">Drama</a></div></li><li><h5>Estado</h5><span>Ongoing</span></li></ul>'
          '<div class="short-desc-content"><p>Una historia.</p></div><ul class="chapter-list">'
          '<li><a href="/manhwa/luna/capitulo-2/"><span class="chapter-name">Capítulo 2</span><span class="ct-update">23 Dec 2026</span></a></li>'
          '<li><a href="/manhwa/luna/capitulo-1/"><span class="chapter-name">Capítulo 1</span><span class="ct-update">1 Dec 2026</span></a></li></ul>',
      'leermanhwas.com/manhwa/luna/capitulo-1/': '<img src="/logo.png"><p><img alt="Luna - Page 1" data-src="https://cdn01.leermanhwas.com/1.jpg" src="/x.gif"></p><p><img alt="Luna - Page 2" src="https://cdn01.leermanhwas.com/2.jpg"></p>',
    });
    final item = (await e.call('item', ['luna']))! as Map;
    expect(item['title'], 'Luna');
    expect(item['altTitles'], ['Moon', '달']);
    expect(item['tags'], unorderedEquals(['author:ana paz', 'genre:drama', 'status:ongoing']));
    expect(item['description'], 'Una historia.');
    expect(chaptersOf(item, 'id'), ['capitulo-1', 'capitulo-2']);
    expect(chaptersOf(item, 'posted'), ['2026-12-01', '2026-12-23']);
    expect(urlsOf(await e.call('pages', [{'id': 'luna', 'chapter': 'capitulo-1'}])), ['https://cdn01.leermanhwas.com/1.jpg', 'https://cdn01.leermanhwas.com/2.jpg']);
  });

  test('Lists, a search and a genre go on to their next page', () async {
    final e = await onSite('leermanhwas', {
      'leermanhwas.com/': card('luna', 'Luna') + next,
      'leermanhwas.com/page/2/': card('sol', 'Sol'),
      'leermanhwas.com/search/?s=mar': card('mar', 'Mar') + next,
      'leermanhwas.com/search/?s=mar&page=2': card('mar-2', 'Mar 2'),
      'leermanhwas.com/genero/ciencia-ficcion/?order=views': card('marte', 'Marte'),
    });
    Future<Map> search(Map<String, Object?> q, [Object? cursor]) async => (await e.call('search', [
          {'text': '', 'include': <String>[], 'exclude': <String>[], 'sort': '', 'feed': '', 'filters': <String, Object?>{}, ...q},
          cursor,
        ]))! as Map;
    List<Object?> ids(Map r) => [for (final i in r['items'] as List) (i as Map)['id']];
    final first = await search({});
    expect([ids(first), first['next']], [['luna'], 2]);
    expect(((first['items'] as List).single as Map)['title'], 'Luna');
    final second = await search({}, 2);
    expect([ids(second), second['next']], [['sol'], null]);
    expect(ids(await search({'text': 'mar'}, 2)), ['mar-2']);
    expect(ids(await search({'include': ['genre:ciencia ficción'], 'sort': 'views'})), ['marte']);
  });
}

import 'dart:convert';

import 'package:flutter_test/flutter_test.dart';

import 'support/made_up_site.dart';

Future<Map> search(Object e, Map<String, Object?> q, [Object? cursor]) async => (await (e as dynamic).call('search', [
      {'text': '', 'include': <String>[], 'exclude': <String>[], 'sort': '', 'feed': '', 'filters': <String, Object?>{}, ...q},
      cursor,
    ])) as Map;

List<Object?> ids(Map r) => [for (final i in r['items'] as List) (i as Map)['id']];

void main() {
  test('Zonatmo.org lists an upload under its series, whose number is in the cover', () async {
    final e = await onSite('zonatmoorg', {
      'zonatmo.org/ultimas-subidas': '<div class="upload-file-row" data-zt-type="manga"><a href="https://zonatmo.org/view_uploads/9"><img class="upc__img" src="https://zonatmo.org/tc/77-ab.webp"><span class="upc__title">Luna</span></a></div>'
          '<div class="upload-file-row" data-zt-type="manga"><a href="https://zonatmo.org/view_uploads/8"><img class="upc__img" src="https://zonatmo.org/tc/77-ab.webp"><span class="upc__title">Luna</span></a></div>'
          '<a href="https://zonatmo.org/ultimas-subidas?page=2">2</a>',
      'zonatmo.org/library/manga/77/x': '<h1 class="zt-hd__title">Luna</h1><p class="zt-hd__alt">Luna; Moon; Moon</p>'
          '<li class="upload-link" data-chapter-number="2"><span class="chapter-number">Capítulo 2</span><div class="chapter-detail"><a href="https://zonatmo.org/view_uploads/9">Leer</a> 04/05/2026 <a href="https://zonatmo.org/view_uploads/10">Leer</a> 06/05/2026</div></li>'
          '<li class="upload-link" data-chapter-number="1"><span class="chapter-number">Capítulo 1</span><div class="chapter-detail"><a href="https://zonatmo.org/view_uploads/8">Leer</a> 03/05/2026</div></li>',
    });
    final latest = await search(e, {'feed': 'latest'});
    expect([ids(latest), latest['next']], [['manga/77'], 2]);
    final item = (await e.call('item', ['manga/77']))! as Map;
    expect(item['altTitles'], ['Moon']);
    expect(chaptersOf(item, 'id'), ['8', '10', '9']);
    expect(chaptersOf(item, 'number'), [1, 2, 2]);
    expect(chaptersOf(item, 'posted').first, '2026-05-03');
  });

  test('Zonatmo.org asks for genres by their numbers, wanted and left out', () async {
    final e = await onSite('zonatmoorg', {
      'zonatmo.org/biblioteca': '<div id="books-genders"><label for="gender_27">+18</label><label for="gender_52">Yuri</label></div>',
      'zonatmo.org/biblioteca?_pg=1&order_item=likes_count&order_dir=desc&genders%5B%5D=52&exclude_genders%5B%5D=27':
          '<div class="element"><a href="https://zonatmo.org/library/manhwa/5/sol"><h4 title="Sol"></h4><img class="cover-bg-img" src="https://zonatmo.org/tc/5-a.webp"></a></div>',
    });
    expect(ids(await search(e, {'include': ['genre:yuri'], 'exclude': ['genre:+18']})), ['manhwa/5']);
  });

  test('MangaOni unpacks its pages and keeps a title’s facts apart', () async {
    final packed = base64.encode(utf8.encode('https://oni.ntr-files.online/m/luna/9/||["001.webp?up=1","002.webp?up=1"]||'));
    final e = await onSite('mangaoni', {
      'manga-oni.com/manga/luna/': '<h1 class="post-title"><a>Luna</a></h1><div id="categ"><a>Drama</a></div><div id="info-i"><strong>Alterno:</strong> Moon, Lune<br><strong>Ranking:</strong> #1<br><strong>Autor:</strong> Ana Paz <br><strong>Estado:</strong> <span>Completo</span><br></div>'
          '<div id="sinopsis"><h3>Sinopsis</h3> Una historia.</div><div id="c_list"><a href="https://manga-oni.com/lector/luna/9/cascada/"><span class="timeago" data-num="1.5" datetime="2026-12-30 16:11:37"></span><h3>Capítulo 1.5 </h3></a></div>',
      'manga-oni.com/lector/luna/9/cascada/': "<script>var unicap = '$packed';</script>",
    });
    final item = (await e.call('item', ['manga/luna']))! as Map;
    expect(item['altTitles'], ['Moon', 'Lune']);
    expect(item['tags'], unorderedEquals(['genre:drama', 'author:ana paz', 'status:completo']));
    expect(item['description'], 'Una historia.');
    expect([...chaptersOf(item, 'number'), ...chaptersOf(item, 'posted')], [1.5, '2026-12-30']);
    expect(urlsOf(await e.call('pages', [{'id': 'manga/luna', 'chapter': '9'}])), ['https://oni.ntr-files.online/m/luna/9/001.webp?up=1', 'https://oni.ntr-files.online/m/luna/9/002.webp?up=1']);
  });

  test('SubManhwa finds titles, and opens a chapter from its script', () async {
    final e = await onSite('submanhwa', {
      'submanhwa.com/api/series-search?q=lu': {'items': [{'name': 'Luna', 'url': 'https://submanhwa.com/serie/luna', 'cover': 'https://media.submanhwa.com/luna.jpg'}]},
      'submanhwa.com/serie/luna/2': r'<script>var title = document.title; var pages = [{"page_image":"https:\/\/media1.submanhwa.net\/a.webp","page_slug":1}]; var x = [1];</script>',
    });
    expect(ids(await search(e, {'text': 'lu'})), ['luna']);
    expect(urlsOf(await e.call('pages', [{'id': 'luna', 'chapter': '2'}])), ['https://media1.submanhwa.net/a.webp']);
  });

  test('SubManhwa reads a long chapter list to its end', () async {
    String row(int n) => '<div class="lc-row" id="c$n" data-num="$n"><a class="lc-n" href="https://submanhwa.com/serie/luna/$n">$n</a><div class="lc-info"><a class="lc-t" href="https://submanhwa.com/serie/luna/$n">Capítulo $n</a><span class="lc-d">🕒 0$n Dec. 2026</span></div></div>';
    final e = await onSite('submanhwa', {
      'submanhwa.com/serie/luna': '<div class="sr-info"><h1>Luna</h1></div>${row(3)}<script>var C = {"url":"https://submanhwa.com/lista-capitulos/serie/7","offset":1,"total":3};</script>',
      'submanhwa.com/lista-capitulos/serie/7?orden=desc&offset=0&limit=200&vol=0&dl=0&up=0': {'html': '${row(3)}${row(2)}', 'mas': true},
      'submanhwa.com/lista-capitulos/serie/7?orden=desc&offset=2&limit=200&vol=0&dl=0&up=0': {'html': row(1).replaceFirst('lc-row', 'lc-row nuevo'), 'mas': false},
    });
    final item = (await e.call('item', ['luna']))! as Map;
    expect(chaptersOf(item, 'id'), ['1', '2', '3']);
    expect(chaptersOf(item, 'posted'), ['2026-12-01', '2026-12-02', '2026-12-03']);
  });

  test('LectorJPG unpacks SvelteKit’s flat lists', () async {
    // {"cursor":"abc"} as the site's own page sends it, in base64url.
    final e = await onSite('lectorjpg', {
      'visorjpg.lat/_app/remote/ltwph1/getLastestUpdatedSeries?payload=W3siY3Vyc29yIjoxfSwiYWJjIl0': {
        'type': 'result',
        'result': '[{"data":1,"next_cursor":5},[2],{"name":3,"slug":4,"cover_url":-1},"Luna","luna","def"]',
      },
      'visorjpg.lat/read/luna/9/__data.json': {
        'nodes': [
          {'type': 'data', 'data': [{'x': 1}, 'no']},
          {'type': 'data', 'data': [{'currentChapter': 1}, {'images': 2}, [3, 4], 'https://media.lectorjpg.com/1.webp', 'https://media.lectorjpg.com/2.webp']},
        ],
      },
    });
    final r = await search(e, {'feed': 'latest'}, 'abc');
    expect([ids(r), r['next']], [['luna'], 'def']);
    expect(urlsOf(await e.call('pages', [{'id': 'luna', 'chapter': '9'}])), ['https://media.lectorjpg.com/1.webp', 'https://media.lectorjpg.com/2.webp']);
  });

  test('Ikigai and AnimeBBG go through every page of a title’s chapters', () async {
    String ikigai(int n) => '<ul><li><a href="/capitulo/90$n/"><h3>Capítulo $n</h3><time datetime="Wed Dec 0$n 2026 18:13:31 GMT+0000"></time></a></li></ul>';
    String bbg(int n) => '<li class="abbgChRow"><a class="abbgChRow-link" href="/obras/luna.5/leer/90$n/"><span class="abbgChRow-num"> Cap. $n </span><time datetime="2026-12-0${n}T08:56:11-06:00"></time></a></li>';
    const site = 'visualikigai.cmpunjabrashancard.pk';
    final a = await onSite('ikigai', {
      '$site/series/luna/': '<h1>Luna</h1><p>Una historia.</p>${ikigai(3)}${ikigai(2)}<a href="https://$site/series/luna/?pagina=2">2</a>',
      '$site/series/luna/?pagina=2': '<h1>Luna</h1>${ikigai(1)}',
    });
    final b = await onSite('animebbg', {
      'animebbg.net/obras/luna.5/': '<h1 class="abbgFicha-title">Luna</h1>${bbg(3)}${bbg(2)}<a href="/obras/luna.5/?page=2">2</a>',
      'animebbg.net/obras/luna.5/?page=2': '<h1 class="abbgFicha-title">Luna</h1>${bbg(1)}',
    });
    for (final item in [(await a.call('item', ['luna']))! as Map, (await b.call('item', ['luna.5']))! as Map]) {
      expect(chaptersOf(item, 'id'), ['901', '902', '903']);
      expect(chaptersOf(item, 'number'), [1, 2, 3]);
      expect(chaptersOf(item, 'posted'), ['2026-12-01', '2026-12-02', '2026-12-03']);
    }
  });

  test('MangaLect asks its API for genres by number, and keeps only a chapter’s pages', () async {
    final e = await onSite('mangalect', {
      'mangalect.org/api/generos/': [{'id': 1, 'nombre': 'Acción'}, {'id': 2, 'nombre': 'Drama'}],
      'mangalect.org/api/buscar_mangas/?page=1&page_size=20&generos=2%2C1': {'resultados': [{'slug': 'luna', 'titulo': 'Luna', 'portada': 'portadas/luna.webp', 'generos': ['Drama', 'drama']}], 'total_pages': 2},
      'mangalect.org/lectura/luna/1.00/': '<img src="https://images.mangalect.org/file/leermangaesp/portadas/luna.webp"><img src="https://images.mangalect.org/file/leermangaesp/mangas/7/capitulo_1.00/pagina_001.webp">',
    });
    final r = await search(e, {'include': ['genre:drama', 'genre:acción']});
    final item = (r['items'] as List).single as Map;
    expect([item['id'], item['tags'], (item['thumb'] as Map)['url'], r['next']], ['luna', ['genre:drama'], 'https://images.mangalect.org/file/leermangaesp/portadas/luna.webp', 2]);
    expect(urlsOf(await e.call('pages', [{'id': 'luna', 'chapter': '1.00'}])), ['https://images.mangalect.org/file/leermangaesp/mangas/7/capitulo_1.00/pagina_001.webp']);
  });

  test('Dragon Translation’s cards are found by their links, whatever their class', () async {
    const card = '<a class="x9f2" href="https://dragontranslation.org/manga/luna/" title="Luna"><img src="https://dragontranslation.org/luna.webp"></a>';
    final e = await onSite('dragontranslation', {
      'dragontranslation.org/manga/page/2/?m_orderby=views': '$card<a href="https://dragontranslation.org/manga/luna/capitulo-1/" title="Leer">1</a><a href="https://dragontranslation.org/manga/page/3/?m_orderby=views">3</a>',
      'dragontranslation.org/manga/luna/': '<h1>LUNA</h1><div><a href="https://dragontranslation.org/manga-genre/accion/">Accion</a></div><div id="sinfoGrid"><div><span class="l">Estado</span><span class="v">OnGoing</span></div></div>',
      'dragontranslation.org/manga/luna/ajax/chapters/': '<li class="wp-manga-chapter"><a href="https://dragontranslation.org/manga/luna/capitulo-2/">Capitulo 2</a></li><li class="wp-manga-chapter"><a href="https://dragontranslation.org/manga/luna/capitulo-1/">Capitulo 1</a></li>',
    });
    final r = await search(e, {'feed': 'popular'}, 2);
    expect([ids(r), r['next']], [['luna'], 3]);
    final item = (await e.call('item', ['luna']))! as Map;
    expect(item['tags'], ['genre:accion', 'status:ongoing']);
    expect(chaptersOf(item, 'id'), ['capitulo-1', 'capitulo-2']);
  });
}

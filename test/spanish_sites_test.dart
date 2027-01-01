import 'dart:convert';

import 'package:extension_engine/extension_engine.dart';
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

  test('MangaVault does the site’s sum, and reads its series from Astro’s islands', () async {
    final e = await onSite('mangavault', {
      // SHA-256 of "nonce:5" is the first to start with a zero.
      'mangavault.lat/api/v1/shield': {'nonce': 'nonce', 'ts': 5, 'difficulty': 1, 'sig': 'firma'},
      'mangavault.lat/api/mangas/search': {'results': [{'slug': 'luna-1', 'title': 'Luna', 'cover_url': 'https://media.mangavault.lat/luna.webp', 'alternative_titles': {'en': 'Moon'}}], 'hasMore': true},
      'mangavault.lat/explore': '<astro-island props="{&quot;taxonomyOptions&quot;:[1,[[0,{&quot;value&quot;:[0,&quot;Drama&quot;],&quot;label&quot;:[0,&quot;Drama&quot;]}]]]}"></astro-island>',
      'mangavault.lat/manga/luna-1': '<main><h1>Luna</h1><p>por <span>Ana Paz, Luis Sol</span></p><p>Moon · Lune</p>'
          '<span class="rounded-full capitalize">Manhwa</span><span class="rounded-full capitalize">Finalizado</span><span class="rounded-full capitalize">Seinen</span><span class="rounded-full capitalize">Drama</span>'
          '<details><p>Una historia.</p></details></main><astro-island props="{&quot;chaptersToken&quot;:[0,&quot;abc&quot;]}"></astro-island>',
      'mangavault.lat/api/v1/series-chapters?t=abc': {'chapters': [{'chapter_number': 2, 'title': 'Final', 'created_at': '2026-12-02T10:00:00Z'}, {'chapter_number': 1, 'title': 'Capítulo 1', 'created_at': '2026-12-01T10:00:00Z'}]},
      'mangavault.lat/manga/luna-1/2': '<astro-island props="{&quot;readerToken&quot;:[0,&quot;xyz&quot;]}"></astro-island>',
      'mangavault.lat/api/v1/reader-pages?t=xyz': {'pages': ['https://media.mangavault.lat/1.webp']},
    }, only: {'POST mangavault.lat/api/v1/shield': '{"nonce":"nonce","ts":5,"sol":"5","sig":"firma"}'});
    final r = await search(e, {'feed': 'latest'});
    expect([ids(r), r['next']], [['luna-1'], 2]);
    final item = (await e.call('item', ['luna-1']))! as Map;
    expect(item['altTitles'], ['Moon', 'Lune']);
    expect(item['tags'], ['type:manhwa', 'status:finalizado', 'demographic:seinen', 'genre:drama', 'author:ana paz', 'author:luis sol']);
    expect(chaptersOf(item, 'title'), ['Capítulo 1', 'Capítulo 2: Final']);
    expect(urlsOf(await e.call('pages', [{'id': 'luna-1', 'chapter': '2'}])), ['https://media.mangavault.lat/1.webp']);
  });

  group('Komiwa unpacks its pages', () {
    String chapter(String pack, String packed, String key, String part) {
      final data = '7:T${packed.length.toRadixString(16)},${packed}5:{"id":"c0ffee","number":"12","$pack":"\$7","$key":"$part"}';
      return '<script src="/_next/static/chunks/a.js"></script><script>self.__next_f.push([1,${jsonEncode('1:null\n$data')}])</script>';
    }

    // Sealed outside the extension, from three pages, one in a folder the site's reader leaves out.
    const pages = ['https://x4v1.komiwa.net/v/aHR0cHM6Ly9jZG4uZXhhbXBsZS9hLzEud2VicA?s=firma', 'https://cdn.example/a/3.webp'];

    test('with the word it knows', () async {
      final e = await onSite('komiwa', {
        'www.komiwa.net/chapter/c0ffee': chapter('_x81d', 'F0wUE04vRhgQTx0RB1MZDg0HSkcAEUlfEE1cCl0fVAV0Kz57MTIjMDE1Ln1sZH87L30gJ2c_L2osLgcvLSNgPQpBVFAQTkYLVw9PDlBRR0xKE1JaVgxfQF8GWkZbBVNCNCYkdz53PUIyenUsZC4oNm11bDMqN2h8cG1tK2l_fmObiMKEmcTZkpqHyM7fnpnegIWLx9iE', '_44za', 'g7XF1uMIO10'),
      });
      expect(urlsOf(await e.call('pages', [{'id': 'luna', 'chapter': 'c0ffee'}])), pages);
    });

    test('and with a new one from the site’s script', () async {
      final e = await onSite('komiwa', {
        'www.komiwa.net/chapter/c0ffee': chapter('_huzb', 'SlcBTFAkTl0USAIOT1ERAxkXRQVaGxYEHBQAEwpOSlkhcTFvfnJ_ITtvNSB3cSAlJHVlI2AgMCIuJgo7PSwiZwAeD1xJEl9cBhETWwpeUwMKT0NQDBcCW0pZRE1TQFdFKzlsdTZ6KVI9OC8mO3UkbzFsO2I0az0mf3kiazVudDmA1dmRxtrSmt-Dz9HA1pvWjZGbyJre', '_q4us', 'n7PQ87caMwE'),
        'www.komiwa.net/_next/static/chunks/a.js': 'let b=function(a){let b=new Uint8Array(a.length>>1);for(let c=0;c<b.length;c++)b[c]=(parseInt(a.slice(2*c,2*c+2),16)^7*c+13)&255;return new TextDecoder().decode(b)}("6260694304405652242e213b");',
      });
      expect(urlsOf(await e.call('pages', [{'id': 'luna', 'chapter': 'c0ffee'}])), pages);
    });
  });

  test('M440 takes its chapters from the page’s script once, then opens the list with its key', () async {
    // CryptoJS's form of `openssl enc -aes-256-cbc -md md5 -k 'una clave' -S 0102030405060708`.
    const sealed = r'{\"ct\":\"\\\/smkd9VGHQ4oVm5QmCmUvyK0WA1OVhDfEGqmtz6cP\\\/g5GiLusBgu8BBOKgnNqletuohk3U7LPRiq7keV9rTSORRi\\\/nJ4yHrP5k5AoMMnvb10NtPOnurz8KTSSn05yFEZckm3i9j6XsXLGoOYYc4G2cFLqzMx1llXOBMjb2tIjydWTCbx3l02wO9Vr2S8tjyIEPPuBaz+e0kvXssWtXXODkr\\\/drJLxmXXSVNFe50zE3TOyPlc4wJivs0hpN+rKo22TOdQ\\\/np3XF\\\/nW2fMSnWyqSeM7la8gUL9e+3cu7xt2nc=\",\"iv\":\"00\",\"s\":\"0102030405060708\"}';
    const list = [{'slug': '2-bb', 'name': 'Final', 'number': '2', 'created_at': '2026-12-02 10:00:00'}, {'slug': '1-aa', 'name': '1', 'number': '1', 'created_at': '2026-12-01 10:00:00'}];
    var runs = 0;
    final e = await onSite('m440', {
      'm440.in/manga/luna': '<script>\nconst jsmangas = {"name":"Luna","slug":"luna","otherNames":"Moon, Lune","author":"Ana Paz","summary":"<p>Una m&aacute;s.<\\/p>","categories":[{"name":"Drama"}],"tags":[{"name":"Drama"},{"name":"Brujas"}],"status":{"label":"Complete"},"type":{"label":"Manga"}};\nconst UsaPoncho = "$sealed";\n</script>',
    }, run: (_) {
      runs++;
      return {'key': 'una clave', 'list': list};
    });
    for (var i = 0; i < 2; i++) {
      final item = (await e.call('item', ['luna']))! as Map;
      expect(item['altTitles'], ['Moon', 'Lune']);
      expect(item['description'], 'Una más.');
      expect(item['tags'], ['genre:drama', 'tag:brujas', 'type:manga', 'status:complete', 'author:ana paz']);
      expect(chaptersOf(item, 'id'), ['1-aa', '2-bb']);
      expect(chaptersOf(item, 'title'), ['Capítulo 1', 'Capítulo 2: Final']);
      expect(chaptersOf(item, 'posted'), ['2026-12-01', '2026-12-02']);
    }
    expect(runs, 1);
  });

  test('Code Arc follows a name to its number, and marks the chapters kept for supporters', () async {
    String data(String json) => '<script>self.__next_f.push([1,${jsonEncode(json)}])</script>';
    final e = await onSite('codearc', {
      'mangas.codearctraducciones.com/luna': data('9:{"digest":"NEXT_REDIRECT;replace;https://mangas.codearctraducciones.com/005982;308;"}'),
      'mangas.codearctraducciones.com/005982': data('67:T13,Una canción {más}8:["\$","\$L1",null,{"empresaId":1,"mangaId":5982,"mangaSlugValue":"005982","titulo":"Luna","portadaUrl":"r2://data/manga/005982/a.webp","tipoLabel":"Doujinshi","estadoLabel":"En emision","artistaData":[{"name":"Ana"}],"tagsData":[{"name":"A color"}],"sipnosis":"\$67",'
          '"chapters":[{"numero":"2","titulo":"Luna","created_at":"2026-12-02T10:00:00Z","is_exclusive":true},{"numero":"1","titulo":"Broma","created_at":"2026-12-01T10:00:00Z","is_exclusive":false}],"mainGrupo":"Un grupo"}]'),
      'mangas.codearctraducciones.com/api/mangas/search': {'items': [{'id': 5982, 'slug': 'luna', 'titulo': 'Luna', 'portada': null}]},
    });
    expect(ids(await search(e, {'text': 'luna'})), ['005982']);
    final item = (await e.call('item', ['luna']))! as Map;
    expect([item['id'], (item['thumb'] as Map)['url'], item['description']], ['005982', 'https://data.codearctraducciones.com/manga/005982/a.webp', 'Una canción {más}']);
    expect(item['tags'], ['genre:a color', 'artist:ana', 'type:doujinshi', 'status:en emision']);
    expect(chaptersOf(item, 'title'), ['Capítulo 1: Broma', 'Locked: Capítulo 2']);
  });

  test('M440 lists by views and by one of its genres', () async {
    const media = '<div class="media"><a href="https://m440.in/manga/luna"><img src="x.jpg"></a><h5 class="media-heading"><a href="https://m440.in/manga/luna"> Luna </a></h5></div>';
    final e = await onSite('m440', {
      'm440.in/manga-list': '<a class="category" href="https://m440.in/manga-list?cat=7">Acción</a>',
      'm440.in/filterList': '$media<ul class="pagination"><li><a rel="next" href="?page=2">»</a></li></ul>',
    });
    for (final q in [
      {'text': '', 'include': const <String>[], 'exclude': const <String>[], 'filters': const {}, 'feed': 'views'},
      {'text': '', 'include': ['genre:acción'], 'exclude': const <String>[], 'filters': const {}, 'feed': null},
    ]) {
      final r = (await e.call('search', [q, null]))! as Map;
      expect([for (final i in r['items'] as List) (i as Map)['id']], ['luna']);
      expect(r['next'], 2);
    }
    expect(await e.call('suggest', ['accion']), [{'tag': 'genre:acción'}]);
  });

  test('YupManga answers its question on the series page, without that page’s scripts', () async {
    const site = 'www.yupmanga.com';
    var asked = '';
    final e = await onSite('yupmanga', {
      '$site/series.php': '<main><em class="slpec">x</em><img src="a.jpg"><script>ads()</script></main>',
      '$site/ajax/get_challenge.php': {'success': true, 'challenge_id': 'q1', 'challenge_js': 'return 42'},
      '$site/ajax/open_chapter.php': {'success': true, 'token': 't0', 'chapter_id': 'AB'},
      '$site/reader_v2.php': '<script>const cfg = { totalPages: 2 };</script>',
    }, only: {'POST $site/ajax/get_challenge.php': 'chapter_key=1.00', 'POST $site/ajax/open_chapter.php': 'answer=42'}, run: (r) {
      asked = r.html ?? '';
      return {'answer': '42'};
    });
    expect(urlsOf(await e.call('pages', [{'id': '0HL9', 'chapter': '1.00'}])), [
      'https://$site/image-proxy-v2.php?chapter=AB&page=1&token=t0&context=reader',
      'https://$site/image-proxy-v2.php?chapter=AB&page=2&token=t0&context=reader',
    ]);
    expect(asked, contains('slpec'));
    expect(asked, isNot(contains('ads()')));
  });

  test('YupManga waits out an ad page’s countdown before the chapter', () async {
    const site = 'www.yupmanga.com';
    final e = await onSite('yupmanga', {
      '$site/series.php': '<main></main>',
      '$site/ajax/get_challenge.php': {'success': true, 'challenge_id': 'q1', 'challenge_js': 'return 42'},
      '$site/ajax/open_chapter.php': {'success': true, 'token': 't0', 'chapter_id': 'AB'},
      '$site/reader_v2.php': InTurn([Uri.parse('https://$site/box-modal.php?chapter=AB'), '<script>const cfg = { totalPages: 1 };</script>']),
      '$site/box-modal.php': '<script>const adTicket = {"chapter":"AB","nonce":"n1"}; let countdown = 2;</script>',
      '$site/ajax/complete_ad_interstitial.php': {'success': true},
    }, run: (_) => {'answer': '42'});
    final took = Stopwatch()..start();
    expect(urlsOf(await e.call('pages', [{'id': '0HL9', 'chapter': '1.00'}])), ['https://$site/image-proxy-v2.php?chapter=AB&page=1&token=t0&context=reader']);
    expect(took.elapsed, greaterThanOrEqualTo(const Duration(seconds: 2)));
  });

  test('Code Arc asks for the reader pass, and its picture server gets it too', () async {
    const pages = 'mangas.codearctraducciones.com/api/mangas/reader-pages';
    final e = await onSite('codearc', {
      '403': {'ok': false, 'error': 'READER_ACCESS_REQUIRED'},
      pages: {'items': [{'orden': 2, 'imagen_url': 'https://media.codearctraducciones.com/2.webp'}, {'orden': 1, 'imagen_url': 'https://media.codearctraducciones.com/1.webp'}], 'total': 2},
    }, only: {'GET $pages': 'codearc_reader=pase'}, pass: (cookies: [{'name': 'codearc_reader', 'value': 'pase', 'path': '/'}], userAgent: ''));
    expect(urlsOf(await e.call('pages', [{'id': '005982', 'chapter': '1'}])), ['https://media.codearctraducciones.com/1.webp', 'https://media.codearctraducciones.com/2.webp']);
    expect(e.cookieHeader(Uri.parse('https://media.codearctraducciones.com/1.webp')), 'codearc_reader=pase');
    expect(e.cookieHeader(Uri.parse('https://mangas.codearctraducciones.com/')), 'codearc_reader=pase');
  });

  test('Emperor Scan searches its second catalogue too, and says when a chapter is locked', () async {
    String page(Map<String, Object?> props) => '<script data-page="app" type="application/json">${jsonEncode({'component': 'x', 'props': props})}</script>';
    const luna = {'slug': 'luna', 'title': 'Luna', 'cover': 'https://imperiomanhwa.com/img/193', 'cover_srcset': 'https://imperiomanhwa.com/img/193 193w, https://imperiomanhwa.com/img/386 386w', 'type': 'manhwa', 'genres': [{'name': 'Drama'}], 'tags': [{'name': 'Un grupo'}]};
    Object? answer = {'urls': ['https://imperiomanhwa.com/img/a']};
    final e = await onSite('emperorscan', {
      'imperiomanhwa.com/': page({'genres': [{'slug': 'accion', 'name': 'Acción'}]}),
      'imperiomanhwa.com/catalogo-completo/page/2/?orden=vistas&genero=accion': page({'series': [luna], 'pagination': {'next': '/3', 'total': 60}}),
      'imperiomanhwa.com/manga/luna/': page({'series': luna, 'tags_label': 'Grupo encargado', 'chapters': [{'slug': 'capitulo-2', 'title': 'Final', 'published_at': '2026-12-02T10:00:00+00:00'}]}),
      'imperiomanhwa.com/manga/luna/capitulos.json': {'items': [{'slug': 'capitulo-2', 'label': 'Capítulo 2', 'locked': true, 'published_label': '2 dic.'}, {'slug': 'capitulo-1', 'label': 'Capítulo 1', 'locked': false, 'published_label': '1 dic.'}]},
    }, only: {'GET imperiomanhwa.com/catalogo-completo/page/2/': 'cp=3'}, run: (_) => answer);
    final r = await search(e, {'sort': 'vistas', 'include': ['genre:acción'], 'filters': {'catalogue': 'extended'}}, 2);
    expect([ids(r), r['next'], (((r['items'] as List).single as Map)['thumb'] as Map)['url']], [['luna'], 3, 'https://imperiomanhwa.com/img/386']);
    final item = (await e.call('item', ['luna']))! as Map;
    expect(item['tags'], ['genre:drama', 'group:un grupo', 'type:manhwa']);
    expect(chaptersOf(item, 'title'), ['Capítulo 1', 'Locked: Capítulo 2: Final']);
    expect(chaptersOf(item, 'posted'), [null, '2026-12-02T10:00:00+00:00']);
    expect(urlsOf(await e.call('pages', [{'id': 'luna', 'chapter': 'capitulo-1'}])), ['https://imperiomanhwa.com/img/a']);
    answer = {'locked': true};
    await expectLater(e.call('pages', [{'id': 'luna', 'chapter': 'capitulo-2'}]), throwsA(isA<ExtensionException>().having((x) => x.code, 'code', 'login')));
  });

  test('Lector XD asks for adult titles too, and for titles with every genre', () async {
    final e = await onSite('lectorxd', {
      'lectorxd.com/catalogo': '<label data-category-name="Romance"><input type="checkbox" name="tags" value="27">Romance</label><label data-category-name="Drama"><input type="checkbox" name="tags" value="30">Drama</label>'
          '<label data-category-name="Gore"><input type="checkbox" name="tags" value="57">Gore</label>',
      'lectorxd.com/api/catalog?page=1&adult=all&types=manga%2Cone_shot&tags=27%2C30&excludeTags=57&exactTags=1': {
        'totalCount': 25,
        'mangas': [
          {'title': 'Luna', 'slug': 'luna', 'type': 'one_shot', 'adult': true, 'coverImage': 'https://s2.cdnlxd.xyz/luna.webp', 'tags': [{'tag': {'name': 'Romance'}}]},
        ],
      },
    });
    final r = await search(e, {'include': ['genre:romance', 'genre:drama'], 'exclude': ['genre:gore'], 'filters': {'type': ['manga', 'one_shot']}});
    expect([ids(r), r['next']], [['one_shot/luna'], 2]);
    expect(((r['items'] as List).single as Map)['tags'], ['genre:romance', 'other:adult']);
  });

  test('Lector XD keeps each group’s upload of a chapter', () async {
    const list = '{"chapters":[1,[[0,{"chapter":[0,"2"],"title":[0,"Eco"],"groupId":[0,7],"group":[0,{"name":[0,"Sol"]}],"publishAt":[0,"2026-12-28T00:00:00.000Z"]}],'
        '[0,{"chapter":[0,"2"],"title":[0,null],"groupId":[0,null],"group":[0,null],"publishAt":[0,"2026-12-27T00:00:00.000Z"]}],'
        '[0,{"chapter":[0,"1.5"],"title":[0,null],"groupId":[0,null],"group":[0,null],"publishAt":[0,"2026-12-26T00:00:00.000Z"]}]]],"mangaStatus":[0,"en_emision"]}';
    final e = await onSite('lectorxd', {
      'lectorxd.com/manga/luna': '<h1>Luna</h1><div id="manga-tags"><a>Drama</a></div><astro-island component-url="/_astro/ChapterList.r0.js" props="${list.replaceAll('"', '&quot;')}"></astro-island>',
      'lectorxd.com/manga/luna/leer/2?g=7': '<img class="page-image" src="data:," data-original-src="https://s2.cdnlxd.xyz/1/2/a.webp">',
    });
    final item = (await e.call('item', ['manga/luna']))! as Map;
    expect(chaptersOf(item, 'id'), ['1.5', '2', '2?g=7']);
    expect(chaptersOf(item, 'number'), [1.5, 2, 2]);
    expect(chaptersOf(item, 'title'), ['Capítulo 1.5', 'Capítulo 2', 'Capítulo 2: Eco']);
    expect(chaptersOf(item, 'groups').last, ['Sol']);
    expect(item['tags'], unorderedEquals(['genre:drama', 'type:manga', 'status:en emision']));
    expect(urlsOf(await e.call('pages', [{'id': 'manga/luna', 'chapter': '2?g=7'}])), ['https://s2.cdnlxd.xyz/1/2/a.webp']);
  });

  test('LectorTMO.online reads its lists, a title and its chapters from its API', () async {
    final e = await onSite('lectortmoonline', {
      'lectortmo.online/api/genres': [{'name': 'Boys Love', 'slug': 'boys-love'}],
      'lectortmo.online/api/mangas?page=1&per_page=30&order=date&type=Manga&genre=boys-love': {
        'data': [{'slug': 'luna', 'title': 'Luna', 'type': 'Manga', 'status': 'En curso', 'adult': true}],
        'meta': {'last_page': 3},
      },
      'lectortmo.online/api/mangas/luna': {
        'data': {
          'slug': 'luna', 'title': 'Luna', 'title_en': 'Moon', 'title_ja': null, 'type': 'Manga', 'status': 'Finalizado', 'genres': [{'name': 'Drama'}],
          'chapters': [
            {'number': '2', 'slug': 'luna-2-b', 'title': 'Capítulo 2', 'lang': 'es-la', 'page_count': 6, 'published_at': '2026-12-25T14:50:16+00:00'},
            {'number': '1', 'slug': 'luna-1-a', 'title': 'Capítulo 1', 'lang': 'es-la', 'page_count': 5, 'published_at': '2026-12-18T14:00:35+00:00'},
          ],
        },
      },
      'lectortmo.online/api/chapters/luna-1-a': {'data': {'reader_type': 'standard', 'pages': ['https://cdn.lectortmoo.com/luna/1.jpg']}},
      'lectortmo.online/api/chapters/luna-2-b': {'data': {'reader_type': 'text', 'pages': null}},
    });
    final r = await search(e, {'include': ['genre:boys love'], 'filters': {'type': 'Manga'}});
    expect([ids(r), r['next']], [['luna'], 2]);
    expect(((r['items'] as List).single as Map)['tags'], contains('other:adult'));
    final item = (await e.call('item', ['luna']))! as Map;
    expect(item['altTitles'], ['Moon']);
    expect([...chaptersOf(item, 'id'), ...chaptersOf(item, 'pages')], ['luna-1-a', 'luna-2-b', 5, 6]);
    expect(chaptersOf(item, 'language'), ['es', 'es']);
    expect(urlsOf(await e.call('pages', [{'id': 'luna', 'chapter': 'luna-1-a'}])), ['https://cdn.lectortmoo.com/luna/1.jpg']);
    await expectLater(e.call('pages', [{'id': 'luna', 'chapter': 'luna-2-b'}]), throwsA(predicate((x) => '$x'.contains('text'))));
  });

  test('ONF Mangas lists every group’s version of a chapter', () async {
    final e = await onSite('onfmangas', {
      'onfmangas.com/manga/7/luna': '<h1 class="manga-title">Luna</h1><script>const chaptersData = [{"numero":"2.00","fecha_subida":"2026-12-16 12:47:35","titulo_str":"Capítulo 2","url":"/lector/92/luna-2","grupos_list":[{"nombre":"Uno"}],"otras_versiones":[{"numero":"2.00","titulo_str":"Capítulo 2","url":"/lector/93/luna-2","grupos_list":[{"nombre":"Dos"}]}]},{"numero":"1.00","titulo_str":"Capítulo 1","url":"/lector/91/luna-1","grupos_list":[],"otras_versiones":[]}]; const API = 1;</script>',
      'onfmangas.com/lector/91/luna-1': '<script>window.onfReaderPagesPromise = TOTAL_PAGES ? (function(ticket) { return fetch("/reader_pages.php"); })("abc-1_") : null;</script><img src="/avatar.webp">',
      'onfmangas.com/reader_pages.php': {'pages': [{'src': 'https://img.onfmangas.com/1.webp'}, {'src': '', 'fallback': '/reader_image.php/2.webp'}]},
    });
    expect(urlsOf(await e.call('pages', [{'id': '7/luna', 'chapter': '91/luna-1'}])), ['https://img.onfmangas.com/1.webp', 'https://onfmangas.com/reader_image.php/2.webp']);
    final item = (await e.call('item', ['7/luna']))! as Map;
    expect(chaptersOf(item, 'id'), ['91/luna-1', '92/luna-2', '93/luna-2']);
    expect(chaptersOf(item, 'groups'), [<Object?>[], ['Uno'], ['Dos']]);
  });

  test('Ikigai Mangas opens a chapter only once the site gives all of it', () async {
    const chapter = 'visualikigai.cmpunjabrashancard.pk/capitulo/901/';
    String reader(int pages, {bool cut = false}) => '<div id="reader-pages">${[for (var n = 1; n <= pages; n++) '<img alt="Página $n" src="https://img.example/$n.webp">'].join()}</div>'
        '${cut ? '<section aria-label="Resto del capítulo">Cargando las siguientes páginas</section>' : ''}';
    const BrowserCheckPass pass = (cookies: [], userAgent: 'Browser');
    final e = await onSite('ikigai', {chapter: InTurn([reader(3, cut: true), reader(8)])}, pass: pass);
    expect(urlsOf(await e.call('pages', [{'id': 'luna', 'chapter': '901'}])), hasLength(8));
    final still = await onSite('ikigai', {chapter: reader(3, cut: true)}, pass: pass);
    await expectLater(still.call('pages', [{'id': 'luna', 'chapter': '901'}]), throwsA(predicate((x) => '$x'.contains('only the first pages'))));
  });

  test('Bar Manga keeps chapters of the same number in two volumes apart, and labels its list requests', () async {
    String chapter(String at, String name) => '<li class="novel-chap-item has-thumb"><div class="novel-chap-inner"><a href="https://archiviumbar.com/manga/luna/$at/" class="novel-chap-link">'
        '<span class="novel-chap-name"> $name </span><span class="novel-chap-date"><i>07/11/2026</i></span></a></div></li>';
    final site = _WantsLabels({
      'archiviumbar.com/manga/luna/': '<div class="post-title"><h1>Luna</h1></div>',
      'archiviumbar.com/manga/luna/ajax/chapters/': '<ul>${chapter('volumen-02/capitulo-01_1', 'Capítulo 01')}${chapter('volumen-01/capitulo-02', 'Capítulo 02')}${chapter('volumen-01/capitulo-01', 'Capítulo 01')}</ul>',
      'archiviumbar.com/manga/luna/volumen-01/capitulo-01/': '<div class="reading-content"><div class="page-break"><img class="wp-manga-chapter-img" src="https://archiviumbar.com/1.webp"></div></div>',
    });
    final e = await onSite('barmanga', const {}, site: site);
    final item = await e.call('item', ['luna']);
    expect(chaptersOf(item, 'id'), unorderedEquals(['volumen-01/capitulo-01', 'volumen-01/capitulo-02', 'volumen-02/capitulo-01_1']));
    expect(chaptersOf(item, 'title'), containsAll(['Volumen 1, Capítulo 01', 'Volumen 2, Capítulo 01']));
    expect(chaptersOf(item, 'posted').toSet(), {'2026-11-07'});
    expect(urlsOf(await e.call('pages', [{'id': 'luna', 'chapter': 'volumen-01/capitulo-01'}])), ['https://archiviumbar.com/1.webp']);
  });

  test('Mangas No Sekai adds the older chapters its script asks for, and searches by the page that can', () async {
    String row(String n, String time) => '<div class="contenedor-capitulo-miniatura"><a href="https://mangasnosekai.com/manga/luna/capitulo-$n/"><img></a><a href="https://mangasnosekai.com/manga/luna/capitulo-$n/" class="group"><div><div class="text-sm">Capítulo $n</div><div class="text-sm">Final</div><time>$time</time></div></a></div>';
    final e = await onSite('mangasnosekai', {
      'mangasnosekai.com/manga/luna/': '<div class="thumble-container"><img data-src="https://mangasnosekai.com/luna.webp"><p class="titleMangaSingle">Luna</p></div><button class="titleMangaSingle">En emisión</button>'
          '${row('3', '<i>diciembre 24, 2026</i>')}'
          '<div id="section-sinopsis"><section><p>Una historia.</p><div class="row"><div class="d-flex"><div class="text-white">Generos:</div><div class="d-flex"><p><a>Drama</a>, <a>Ecchi</a></p></div></div><div class="d-flex"><div class="text-white">Otros nombres:</div><div><p>Moon, Lune</p></div></div></div></section></div>'
          '<script>var manga_id3 = 7; var totalPageCount = 2; var muslitos_rest = {"nonce":"ab12"};</script><script id="wp-manga-js" src="https://mangasnosekai.com/script.js?ver=1"></script>',
      'mangasnosekai.com/script.js?ver=1': "\$.ajax({ url: manga.ajax_url, data: { action: 'views' } }); ask({ type: 'POST', url: '/wp-json/x/v1/caps', headers: {}, data: { action: 'list', page: page, mangaid: manga_id3, key:'k1' } });",
      'mangasnosekai.com/wp-json/x/v1/caps': {'total_pages': 2, 'chapters_to_display': [
        {'link': 'https://mangasnosekai.com/manga/luna/capitulo-2/', 'name': 'Capítulo 2', 'name_extend': '', 'date': '<i>octubre 4, 2026</i>'},
        {'link': 'https://mangasnosekai.com/manga/luna/capitulo-1/', 'name': 'Capítulo 1', 'name_extend': '', 'date': '<i>octubre 1, 2026</i>'},
      ]},
      'mangasnosekai.com/manga/': '<select id="genre_select"><option value="ecchi">Ecchi</option><option value="harem">Harem</option></select>',
      'mangasnosekai.com/?s&post_type=wp-manga&genre%5B%5D=ecchi&genre%5B%5D=harem&op=1': '<div class="c-tabs-item__content"><a href="https://mangasnosekai.com/manga/luna/" title="Luna"></a></div>',
      'mangasnosekai.com/manga/?exclude_genre%5B%5D=ecchi': '<div class="page-listing-item"><div class="badge-pos-1"><a href="https://mangasnosekai.com/manga/sol/" title="Sol"></a></div></div><a class="next page-numbers">2</a>',
    }, only: {'POST mangasnosekai.com/wp-json/x/v1/caps': 'action=list&key=k1&page=2&mangaid=7'});
    final item = (await e.call('item', ['luna']))! as Map;
    expect([item['altTitles'], item['tags'], item['description']], [['Moon', 'Lune'], ['genre:drama', 'genre:ecchi', 'status:en emisión'], 'Una historia.']);
    expect([...chaptersOf(item, 'title'), ...chaptersOf(item, 'posted')], ['Capítulo 1', 'Capítulo 2', 'Capítulo 3 - Final', '2026-10-01', '2026-10-04', '2026-12-24']);
    expect(ids(await search(e, {'include': ['genre:ecchi', 'genre:harem']})), ['luna']);
    final without = await search(e, {'exclude': ['genre:ecchi']});
    expect([ids(without), without['next']], [['sol'], 2]);
  });

  test('Mangas No Sekai lists every chapter of a title whose list has many pages', () async {
    final e = await onSite('mangasnosekai', {
      'mangasnosekai.com/manga/luna/': '<p class="titleMangaSingle">Luna</p><script>var manga_id3 = 7; var totalPageCount = 31;</script><script id="wp-manga-js" src="https://mangasnosekai.com/script.js?ver=1"></script>',
      'mangasnosekai.com/script.js?ver=1': "ask({ type: 'POST', url: '/wp-json/x/v1/caps', headers: {}, data: { action: 'list', page: page, mangaid: manga_id3 } });",
      'mangasnosekai.com/wp-json/x/v1/caps': InTurn([
        for (var n = 30; n > 0; n--)
          {'chapters_to_display': [{'link': 'https://mangasnosekai.com/manga/luna/capitulo-$n/', 'name': 'Capítulo $n', 'name_extend': '', 'date': '<i>octubre 1, 2026</i>'}]},
      ]),
    });
    expect(chaptersOf(await e.call('item', ['luna']), 'number'), unorderedEquals([for (var n = 1; n <= 30; n++) n]));
  });

  test('a site that is down says so, not that a title is missing', () async {
    for (final name in ['mangasnosekai']) {
      final e = await onSite(name, {});
      await expectLater(search(e, {}), throwsA(isA<ExtensionException>().having((x) => x.message, 'message', contains('answered 404. The site may be down'))), reason: name);
    }
  });
}

/// Refuses an AJAX request without the labels a browser gives a page's own, as Bar Manga does.
class _WantsLabels extends MadeUpSite {
  _WantsLabels(super.pages);

  @override
  Future<TransportResponse> send(String method, Uri uri, Map<String, String> headers, List<int>? body, Duration timeout) async {
    final h = {for (final e in headers.entries) e.key.toLowerCase(): e.value};
    if (method == 'POST' && h['sec-fetch-mode'] != 'cors') return TransportResponse(403, const {}, const Stream.empty());
    return super.send(method, uri, headers, body, timeout);
  }
}

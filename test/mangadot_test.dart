// Offline: how MangaDot's answers are read (dates, cover addresses, people, the ".data" pages,
// chapter names) and how a page list would be signed, against Python's hmac.
import 'dart:io';

import 'package:extension_engine/extension_engine.dart';
import 'package:flutter_test/flutter_test.dart';

void main() {
  late Extension e;
  setUpAll(() async {
    final code = '${await File('site/mangadot.js').readAsString()}\n'
        'extension.internal = function (name, args) { return mangadotInternals[name].apply(null, args); };';
    e = Extension(code: code, manifest: await Extension.readManifest(code), cache: ExtensionCache());
  });
  tearDownAll(() => e.dispose());
  Future<Object?> run(String name, List<Object?> args) => e.call('internal', [name, args]);

  test('dates, with and without a zone', () async {
    expect(await run('when', ['2026-11-28 17:37:44.99178+00']), '2026-11-28T17:37:44.991+00:00');
    expect(await run('when', ['2026-12-01 00:58:18']), '2026-12-01T00:58:18.000Z');
    expect(await run('when', ['2026-02-07 19:43:05+0530']), '2026-02-07T19:43:05.000+05:30');
    expect(await run('when', ['soon']), isNull);
  });

  test('covers: the full file, or the site\'s 640 px copy', () async {
    expect(await run('upload', ['/uploads/cover_a.jpg']), 'https://mangadot.net/uploads/cover_a.jpg');
    expect(await run('upload', ['uploads/uploads/x.webp']), 'https://mangadot.net/uploads/x.webp');
    expect(await run('upload', ['covers/y.png']), 'https://mangadot.net/uploads/covers/y.png');
    expect(await run('smallCover', ['/uploads/covers/mangadex_1.jpg']), 'https://mangadot.net/uploads/thumbs/640/covers/mangadex_1.jpg.webp');
    expect(await run('smallCover', ['/uploads/thumbs/320/z.webp.webp']), 'https://mangadot.net/uploads/thumbs/320/z.webp.webp');
    expect(await run('smallCover', ['https://elsewhere.example/c.jpg']), 'https://elsewhere.example/c.jpg');
    expect(await run('smallCover', [null]), '');
  });

  test('authors and artists come as a JSON list in a string', () async {
    expect(await run('people', ['["LEE Dong Wook/ PARK Saenal"]']), ['LEE Dong Wook', 'PARK Saenal']);
    expect(await run('people', [['ONE', 'Murata Yusuke']]), ['ONE', 'Murata Yusuke']);
    expect(await run('people', ['Someone']), ['Someone']);
    expect(await run('people', [null]), isEmpty);
  });

  test('a series: tags, type, score out of 5, nothing hidden for adult titles', () async {
    final item = await run('toItem', [
      {
        'id': 47, 'title': 'Overgeared', 'title_native': '템빨', 'photo': '/uploads/a.webp', 'genres': ['Action', 'Harem'],
        'tags': [
          {'category': 'Themes', 'tags': [{'name': 'Video Games'}]},
        ],
        'authors': '["LEE Dong Wook/ PARK Saenal"]', 'status': 'Ongoing', 'content_rating': 'pornographic', 'is_adult': true,
        'country_of_origin': 'KR', 'avg_rating': 8, 'tracked_count': 1592, 'date_added': '2026-02-07 19:43:05+00',
      },
      true,
    ]) as Map;
    expect(item['id'], '47');
    expect(item['altTitle'], '템빨');
    expect(item['thumb'], 'https://mangadot.net/uploads/a.webp', reason: 'the whole cover on its own page');
    expect(item['category'], 'Manhwa');
    expect(item['rating'], 4);
    expect(item['url'], 'https://mangadot.net/manga/47');
    expect(item['tags'], [
      'genre:action', 'genre:harem', 'tag:video games', 'author:lee dong wook', 'author:park saenal', 'status:ongoing',
      'rating:pornographic', 'type:manhwa',
    ]);
    expect(item.containsKey('blacklisted'), isFalse);
  });

  test('a ".data" page: a self-referencing array, shared objects, dates', () async {
    const text = '[{"_1":2},"pages/ViewAllPage",{"_3":4},"data",{"_5":6,"_3":7},"section","recently-added",'
        '{"_8":9,"_10":11},"manga_list",[12,12],"pagination",{"_13":14},{"_15":16,"_17":-5,"_18":19,"_20":21},'
        '"total_pages",3,"id",81376,"photo","title","Reborn","when",["D",1796513738000]]\n';
    final d = await run('routeData', [text]) as Map;
    final data = (d['pages/ViewAllPage'] as Map)['data'] as Map;
    expect(data['section'], 'recently-added');
    final inner = data['data'] as Map;
    expect((inner['pagination'] as Map)['total_pages'], 3);
    final list = inner['manga_list'] as List;
    expect(list, hasLength(2));
    expect(list.first, {'id': 81376, 'photo': null, 'title': 'Reborn', 'when': '2026-12-05T23:35:38.000Z'});
  });

  test('chapters: the number once in the name; group and language as their own fields', () async {
    Future<Map> chapter(Map<String, Object?> c) async => await run('toChapter', [c]) as Map;
    final base = {'id': 7, 'source': 'user', 'chapter_number': 44, 'date_added': '2026-11-15 10:00:00+00', 'page_count': 102};
    expect(await chapter({...base, 'chapter_title': 'Chapter 44: Season 1 END', 'groups': [{'name': 'StoneScape'}], 'language': 'en'}), {
      'id': 'u7', 'title': 'Chapter 44: Season 1 END', 'number': 44, 'posted': '2026-11-15T10:00:00.000+00:00', 'pages': 102,
      'language': 'en', 'groups': ['StoneScape'],
    });
    final tapas = await chapter({...base, 'chapter_title': 'Episode 44', 'scanlator_name': 'Tapas'});
    expect(tapas['title'], 'Chapter 44');
    expect(tapas['groups'], ['Tapas']);
    expect(tapas.containsKey('language'), isFalse);
    final half = await chapter({...base, 'source': 'scraper', 'chapter_number': 0.5, 'chapter_title': 'Chapter 0.50', 'language': 'es'});
    expect((half['title'], half['language']), ('Chapter 0.5', 'es'));
    expect(half['groups'], isEmpty);
    expect(half['id'], 'c7', reason: 'the other page endpoint');
  });

  test('one copy of each chapter: the group with most chapters, then the newest', () async {
    final rows = [
      {'id': 1, 'chapter_number': 1, 'group_id': 10, 'date_added': '2026-01-01'},
      {'id': 2, 'chapter_number': 1, 'group_id': 20, 'date_added': '2026-02-01'},
      {'id': 3, 'chapter_number': 2, 'group_id': 10, 'date_added': '2026-01-02'},
      {'id': 4, 'chapter_number': 3, 'group_id': 20, 'date_added': '2026-03-01'},
      {'id': 5, 'chapter_number': 3, 'group_id': 30, 'date_added': '2026-04-01'},
      {'id': 6, 'chapter_number': 4, 'group_id': 10, 'date_added': '2026-01-03'},
    ];
    final kept = await run('onePerNumber', [rows]) as List;
    expect([for (final r in kept) (r as Map)['id']], [1, 3, 4, 6], reason: 'group 10 has the most; 20 beats 30 for chapter 3');
    // A tie goes to the newer upload.
    final tie = await run('onePerNumber', [rows.take(2).toList()]) as List;
    expect([for (final r in tie) (r as Map)['id']], [2]);
  });

  test('signed page lists: HMAC-SHA256 of nonce|time|path, and a version 4 UUID', () async {
    // python3 -c "import hmac,hashlib;print(hmac.new(b'k3y',b'n0nce|1700000000|/api/uploads/1/images',hashlib.sha256).hexdigest())"
    expect(await run('signature', ['k3y', 'n0nce', '1700000000', '/api/uploads/1/images']),
        '57f6aa5be34cb4fe57a429145e39a7d503eda37279d67e030e1ce2052b293abb');
    expect(await run('uuid', []), matches(RegExp(r'^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$')));
  });
}

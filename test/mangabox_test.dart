// Offline: MangaBox's chapter list, and the newer pages of Mangabat's mirrors.
import 'package:flutter_test/flutter_test.dart';

import 'support/made_up_site.dart';

const _list = 'api/manga/lighthouse/chapters';

void main() {
  test('every chapter is asked for, not the fifty the site gives by itself', () async {
    Map<String, Object> answer(int newest, int oldest) => {
      'data': {'chapters': [for (var n = newest; n >= oldest; n--) {'chapter_slug': 'chapter-$n', 'chapter_name': 'Chapter $n', 'chapter_num': n}]},
    };
    final e = await onSite('mangabat', {
      'www.mangabats.com/manga/lighthouse': '<div class="manga-info-text"><h1>Lighthouse</h1><li>Status : Ongoing</li></div>',
      'www.mangabats.com/$_list': answer(120, 71),
      'www.mangabats.com/$_list?limit=-1': answer(120, 1),
    });
    expect(chaptersOf(await e.call('item', ['lighthouse']), 'number'), hasLength(120));
  });

  test("a mirror's newer pages give the same details and pages", () async {
    final e = await onSite('mangabat', {
      'www.mangabats.com/manga/lighthouse': '<div><a href="/genre/horror">Horror</a><h1>Lighthouse</h1><div><a href="/manga/lighthouse/chapter-1">Start</a></div><div>A keeper alone.</div><div><a href="/genre/drama">Drama</a></div></div>'
          '<aside><div><div><span>Author</span><span>Ana Mar</span></div><div><span>Status</span><span>Ongoing</span></div></div></aside>',
      'www.mangabats.com/$_list': {'data': {'chapters': [{'chapter_slug': 'chapter-1', 'chapter_name': 'Chapter 1', 'chapter_num': 1}], 'pagination': {'has_more': false}}},
      'www.mangabats.com/manga/lighthouse/chapter-1': '<img alt="The page boy" src="https://img.example/thumb/x.webp"><img alt="Lighthouse Chapter 1 page 1 - X" src="https://img.example/1/0.webp"><img alt="Lighthouse Chapter 1 page 2 - X" src="https://img.example/1/1.webp">',
      'www.mangabats.com/manga-list/latest-manga': '<div><div><img src="https://img.example/thumb/l.webp"></div><h3><a href="/manga/lighthouse" title="Lighthouse">Lighthouse</a></h3></div><a href="/manga-list/latest-manga?page=2">2</a>',
    });
    final item = await e.call('item', ['lighthouse']) as Map;
    expect(item['tags'], ['genre:drama', 'author:ana mar', 'status:ongoing']);
    expect(item['description'], 'A keeper alone.');
    expect(urlsOf(await e.call('pages', [{'id': 'lighthouse', 'chapter': 'chapter-1'}])), ['https://img.example/1/0.webp', 'https://img.example/1/1.webp']);
    final list = await e.call('search', [{'text': '', 'include': <String>[], 'exclude': <String>[], 'filters': <String, Object>{}, 'sort': '', 'feed': 'latest'}, null]) as Map;
    expect((list['items'] as List).single, containsPair('id', 'lighthouse'));
    expect(list['next'], 2);
  });
}

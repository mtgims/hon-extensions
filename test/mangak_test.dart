// Offline: how the MangaK theme reads its API.
import 'package:flutter_test/flutter_test.dart';

import 'support/made_up_site.dart';

void main() {
  test('chapters are numbered from their names, not the API count', () async {
    final e = await onSite('mangabuddy', {
      'api.mangak.io/titles/t1': {'data': {'title': {'id': 't1', 'name': 'Lighthouse', 'alt_names': [{'name': 'Lighthouse'}, {'name': 'Faro'}]}}},
      'api.mangak.io/titles/t1/chapters': {'data': {'chapters': [{'id': 'b', 'name': 'Chapter 202', 'slug': 'chapter-202', 'number': 270}, {'id': 'a', 'name': 'Chapter 201', 'slug': 'chapter-201', 'number': 269}]}},
    });
    final item = await e.call('item', ['t1']) as Map;
    expect(chaptersOf(item, 'number'), [201, 202]);
    expect(item['altTitles'], ['Faro']);
  });

  test('a link with only the name opens the title with that address, not one named alike', () async {
    final e = await onSite('comizy', {
      'api.comizy.io/titles/search': {'data': {'items': [{'id': 'a1', 'name': 'Lighthouse Zero', 'url': '/lighthouse-zero'}, {'id': 'b2', 'name': 'Lighthouse', 'url': '/lighthouse'}]}},
      'api.comizy.io/titles/b2': {'data': {'title': {'id': 'b2', 'name': 'Lighthouse', 'url': '/lighthouse'}}},
      'api.comizy.io/titles/b2/chapters': {'data': {'chapters': <Object>[]}},
    });
    expect((await e.call('item', ['/lighthouse']) as Map)['id'], 'b2');
  });
}

// Offline: ComicK's chapters.
import 'package:flutter_test/flutter_test.dart';

import 'support/made_up_site.dart';

void main() {
  test('chapters keep their language and group, and open at their address', () async {
    final e = await onSite('comick', {
      'comick.live/comic/lighthouse': '<script id="comic-data" type="application/json">{"title":"Lighthouse","country":"kr"}</script>',
      'comick.live/api/comics/lighthouse/chapter-list': {'data': [{'hid': 'zz', 'chap': '2', 'lang': 'es', 'group_name': ['Harbor']}, {'hid': 'yy', 'chap': '1', 'vol': '1', 'title': 'Fog', 'lang': 'en', 'group_name': <Object>[]}], 'pagination': {'last_page': 3}},
      'comick.live/comic/lighthouse/yy-chapter-1-en': '<script id="sv-data" type="application/json">{"chapter":{"images":[{"url":"https://img.example/1.webp"}]}}</script>',
    });
    final item = await e.call('item', ['lighthouse']) as Map;
    expect(chaptersOf(item, 'title'), ['Vol. 1 Chapter 1: Fog', 'Chapter 2']);
    expect(chaptersOf(item, 'language'), ['en', 'es']);
    expect(item['moreChapters'], 2);
    expect(urlsOf(await e.call('pages', [{'id': 'lighthouse', 'chapter': 'yy-chapter-1-en'}])), ['https://img.example/1.webp']);
  });
}

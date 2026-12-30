// Offline: how ManhuaTop is asked.
import 'package:flutter_test/flutter_test.dart';

import 'support/made_up_site.dart';

void main() {
  test('an apostrophe is escaped, which the site refuses otherwise', () async {
    final e = await onSite('manhuatop', {
      'manhuatop.org/api/discovery?path=%2Fseries%2F%3Fsort%3Dviews%26q%3Dcan%2527t': {'items': [{'slug': 'cant', 'title': "Can't"}], 'hasMore': false},
    });
    final found = await e.call('search', [{'text': "can't", 'include': <String>[], 'exclude': <String>[], 'filters': <String, Object>{}, 'sort': '', 'feed': ''}, null]) as Map;
    expect(found['items'], hasLength(1));
  });

  test('a long series gives its newest chapters first and says there are more', () async {
    final e = await onSite('manhuatop', {
      'manhuatop.org/manhua/lighthouse/': '<h1 id="manga-title">Lighthouse</h1>',
      'manhuatop.org/api/reader': {'items': [{'slug': 'chapter-80', 'title': 'Chapter 80'}, {'slug': 'chapter-79', 'title': 'Chapter 79', 'extra': 'Fog'}], 'hasMore': true},
    });
    final item = await e.call('item', ['lighthouse']) as Map;
    expect(chaptersOf(item, 'title'), ['Chapter 79: Fog', 'Chapter 80']);
    expect(item['moreChapters'], 2);
  });
}

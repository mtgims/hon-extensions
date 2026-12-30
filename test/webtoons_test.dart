// Offline: what WEBTOONS says a series is.
import 'package:flutter_test/flutter_test.dart';

import 'support/made_up_site.dart';

const _query = {'text': '', 'include': <String>[], 'exclude': <String>[], 'sort': '', 'feed': 'popular', 'minPages': 0, 'maxPages': 0, 'filters': <String, Object>{}};

String _series(String title) => '<html><body><div class="detail_header"><div class="info"><h2 class="genre">Fantasy</h2><h1 class="subj">$title</h1></div></div></body></html>';
String _card(String href, String title) => '<li><a href="$href"><strong class="title">$title</strong></a></li>';

void main() {
  // Its strips come in slices of 800×1280, too short to be known as a strip by their shape.
  test('a series is a webtoon in a list and once opened, Originals and Canvas', () async {
    final e = await onSite('webtoons', {
      'www.webtoons.com/en/ranking/popular': '<html><body><ul class="webtoon_list">'
          '${_card('https://www.webtoons.com/en/fantasy/a/list?title_no=11', 'A')}${_card('https://www.webtoons.com/en/canvas/b/list?title_no=22', 'B')}</ul></body></html>',
      'www.webtoons.com/episodeList?titleNo=11': _series('A'),
      'www.webtoons.com/challenge/episodeList?titleNo=22': _series('B'),
      'm.webtoons.com/api/v1/webtoon/11/episodes': {'result': {'episodeList': [{'episodeNo': 1, 'episodeTitle': 'Ep. 1'}]}},
      'm.webtoons.com/api/v1/canvas/22/episodes': {'result': {'episodeList': [{'episodeNo': 1, 'episodeTitle': 'Ep. 1'}]}},
    });
    final listed = (await e.call('search', [_query, null]) as Map)['items'] as List;
    expect(listed.map((i) => (i as Map)['id']), ['11', 'c22']);
    for (final i in listed.cast<Map>()) {
      final opened = await e.call('item', [i['id']]) as Map;
      expect(opened['title'], i['title']);
      expect((i['tags'] as List).where((t) => t == 'format:webtoon'), hasLength(1), reason: 'listed ${i['id']}');
      expect((opened['tags'] as List).where((t) => t == 'format:webtoon'), hasLength(1), reason: 'opened ${i['id']}');
    }
  });
}

// Offline: KaliScans' title page.
import 'package:flutter_test/flutter_test.dart';

import 'support/made_up_site.dart';

void main() {
  test('details come from their labels, and chapters oldest first', () async {
    final e = await onSite('kaliscans', {
      'kaliscans.org/series/lighthouse': '<div class="detail"><h1>Lighthouse</h1><h2>Faro ; El faro</h2><div class="meta"><p><strong>Authors :</strong> Ana Mar, Leo Sol</p><p><strong>Status :</strong> Ongoing</p></div></div>'
          '<ul id="chapter-list"><li><a href="/series/lighthouse/chapter-2"><strong class="chapter-title">Chapter 2</strong></a></li><li><a href="/series/lighthouse/chapter-1"><strong class="chapter-title">Chapter 1</strong></a></li></ul>',
    });
    final item = await e.call('item', ['lighthouse']) as Map;
    expect(item['altTitles'], ['Faro', 'El faro']);
    expect(item['tags'], containsAll(['author:ana mar', 'author:leo sol', 'status:ongoing']));
    expect(chaptersOf(item, 'id'), ['chapter-1', 'chapter-2']);
  });
}

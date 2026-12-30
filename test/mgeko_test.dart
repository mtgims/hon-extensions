// Offline: MgeKo's chapter names.
import 'package:flutter_test/flutter_test.dart';

import 'support/made_up_site.dart';

void main() {
  test('24-5-eng-li is chapter 24.5', () async {
    String row(String name) => '<li><a href="/reader/en/lighthouse-$name/"><strong class="chapter-title">$name</strong></a></li>';
    final e = await onSite('mgeko', {
      'www.mgeko.cc/manga/lighthouse/': '<h1 class="novel-title">Lighthouse</h1>',
      'www.mgeko.cc/manga/lighthouse/all-chapters/': '<ul class="chapter-list">${[for (final n in ['25-eng', '24-5-eng-li', '24-eng-li']) row(n)].join()}</ul>',
    });
    final item = await e.call('item', ['lighthouse']);
    expect(chaptersOf(item, 'title'), ['Chapter 24', 'Chapter 24.5', 'Chapter 25']);
    expect(chaptersOf(item, 'number'), [24, 24.5, 25]);
  });
}

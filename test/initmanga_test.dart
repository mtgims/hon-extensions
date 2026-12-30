// Offline: InitManga's chapters kept for members.
import 'package:flutter_test/flutter_test.dart';

import 'support/made_up_site.dart';

void main() {
  test('a chapter the site keeps for members is listed as locked', () async {
    final e = await onSite('mgread', {
      'mgread.io/manga/lighthouse/': '<h1 id="manga-title" data-id="7">Lighthouse</h1>',
      'mgread.io/wp-json/initmanga/v1/chapters': {
        'items': [{'slug': 'chapter-2', 'number': '2', 'title': '', 'lock_type': 'coin'}, {'slug': 'chapter-1', 'number': '1', 'title': 'Fog', 'lock_type': 'none'}], 'total_pages': 1,
      },
    });
    expect(chaptersOf(await e.call('item', ['lighthouse']), 'title'), ['Chapter 1: Fog', 'Locked: Chapter 2']);
  });
}

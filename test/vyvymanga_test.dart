// Offline: VyvyManga's chapters and the address its reader is asked at.
import 'package:flutter_test/flutter_test.dart';

import 'support/made_up_site.dart';

String _row(String at, String name, String link) => '<a class="list-chapter" id="$at" href="https://aovheroes.com/rds/br/$link"><span class="v2-ch-name">$name</span></a>';

void main() {
  test('chapters keep their own id when two share a number, and the reader is asked at its fixed address', () async {
    final e = await onSite('vyvymanga', {
      'mangavyvy.net/manga/lighthouse': '<h1 class="title">Lighthouse</h1>${_row('chapter-2', 'Chapter 2', 'c')}${_row('chapter-1', 'Chapter 1 : Again', 'b')}${_row('chapter-1', 'Chapter 1', 'a')}',
      'aovheroes.com/rds/b': '<img class="lozad" data-src="https://img.example/1.jpg"><img class="lozad" data-src="https://img.example/2.jpg">',
    });
    final item = await e.call('item', ['lighthouse']);
    expect(chaptersOf(item, 'id'), ['1', '1~2', '2']);
    expect(chaptersOf(item, 'title'), ['Chapter 1', 'Chapter 1: Again', 'Chapter 2']);
    expect(urlsOf(await e.call('pages', [{'id': 'lighthouse', 'chapter': '1~2'}])), ['https://img.example/1.jpg', 'https://img.example/2.jpg']);
  });
}

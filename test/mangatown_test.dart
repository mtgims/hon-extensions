// Offline: how MangaTown's reader pages turn into a chapter's pages.
import 'package:flutter_test/flutter_test.dart';

import 'support/made_up_site.dart';

String _reader(String file, int total) => '<script>var total_pages = $total;</script><div class="read_img"><img id="image" src="//img.example/store/manga/1/$file"></div>';

void main() {
  const at = 'www.mangatown.com/manga/lighthouse/c001/';

  test('files numbered in order are worked out from the first, middle and last page', () async {
    final e = await onSite('mangatown', {at: _reader('a008.jpg', 5), '${at}3.html': _reader('a010.jpg', 5), '${at}5.html': _reader('a012.jpg', 5)});
    expect(urlsOf(await e.call('pages', [{'id': 'lighthouse', 'chapter': 'c001'}])), [for (final n in ['008', '009', '010', '011', '012']) 'https://img.example/store/manga/1/a$n.jpg']);
  });

  test('files out of order are read page by page', () async {
    final e = await onSite('mangatown', {at: _reader('a1.jpg', 4), '${at}2.html': _reader('x2.jpg', 4), '${at}3.html': _reader('credits.jpg', 4), '${at}4.html': _reader('a9.jpg', 4)});
    expect(urlsOf(await e.call('pages', [{'id': 'lighthouse', 'chapter': 'c001'}])), [for (final f in ['a1', 'x2', 'credits', 'a9']) 'https://img.example/store/manga/1/$f.jpg']);
  });

  test('a webtoon has every picture on one page', () async {
    final e = await onSite('mangatown', {at: '<div class="read_img"><img src="//img.example/store/manga/1/a.jpg"><img src="//img.example/store/manga/1/b.jpg"></div>'});
    expect(urlsOf(await e.call('pages', [{'id': 'lighthouse', 'chapter': 'c001'}])), ['https://img.example/store/manga/1/a.jpg', 'https://img.example/store/manga/1/b.jpg']);
  });
}

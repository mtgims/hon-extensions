// Offline: MangaHome's older reader, whose answers are packed scripts with two pages each.
import 'package:flutter_test/flutter_test.dart';

import 'support/made_up_site.dart';

String _packed(String files, String words) =>
    "eval(function(p,a,c,k,e,d){return p;}('h c(){2 f=\"//a.8.7/3\";2 1=[$files];2 pix=f}',27,27,'$words'.split('|'),0,{}))";

void main() {
  test('packed answers are put together into the pages of the chapter', () async {
    const at = 'www.mangahome.com/manga/lighthouse/v01/c001';
    // 1: pvalue, 2: var, 3: store, 7: example, 8: img, a: cdn, c: get, d and e: the files, f: pix, h: function
    String words(String first, String second) => '|pvalue|var|store||||example|img||cdn||get|$first|$second|pix||function';
    final e = await onSite('mangahome', {
      at: '<script>var chapter_id=9; var imagecount=3;</script><section id="viewer"><img id="image"></section>',
      '$at/chapterfun.ashx?cid=9&page=1&key': _packed('"/d.jpg","/e.jpg"', words('p01', 'p02')),
      '$at/chapterfun.ashx?cid=9&page=3&key': _packed('"/d.jpg"', words('p03', '')),
    });
    expect(urlsOf(await e.call('pages', [{'id': 'lighthouse', 'chapter': 'v01/c001'}])), [for (final n in [1, 2, 3]) 'https://cdn.img.example/store/p0$n.jpg']);
  });
}

// Offline: Mangago's encrypted page lists and shuffled pages. The lists were encrypted with openssl.
import 'package:flutter_test/flutter_test.dart';

import 'support/made_up_site.dart';

const _first = '75V4qtcn1Ex6r/Q6AKqj9FKzBIkJKrh74kqmjewH37e/Egzzj1XlB+/oe+HwpZtLcjcDF7+746t5ABbvgiwO0NwOMHR+0eAQaXbMZNSJllk=';
const _second = 'Q7mkaWM6F0ETuvKAOMRUTrIAp/4+fzZIkdkfn47lOVDbfEhai/s2u+YTPVtdrHLR0Cn3BISPVI5C1kmQ534qwA==';

String _reader(String list) => "<script>var total_pages=4;</script><script>var imgsrcs = '$list';</script>";

void main() {
  test('a list given in parts is put together, and only a shuffled page says so', () async {
    final e = await onSite('mangago', {'www.mangago.zone/chapter/7/9/': _reader(_first), 'www.mangago.zone/chapter/7/9/3/': _reader(_second)});
    final pages = await e.call('pages', [{'id': 'lighthouse', 'chapter': 'chapter/7/9'}]) as List;
    expect(urlsOf(pages), ['https://img.example/r/cspiclink/a/1.jpg', for (final n in [2, 3, 4]) 'https://img.example/$n.jpg']);
    expect([for (final p in pages) (p as Map).containsKey('scramble')], [true, false, false, false]);
  });

  test('the pieces of a shuffled page cover it exactly', () async {
    final e = await onSite('mangago', {});
    final pieces = [for (final p in (await e.call('unscramble', [{'scramble': '', 'width': 900, 'height': 1800, 'url': ''}]) as Map)['pieces'] as List) (p as List).cast<num>()];
    // The site's own key starts 18, 72, 69: rows of nine.
    expect(pieces.take(3), [[0, 0, 100, 200, 0, 400], [100, 0, 100, 200, 0, 1600], [200, 0, 100, 200, 600, 1400]]);
    expect({for (final p in pieces) (p[4], p[5])}, hasLength(81));
  });
}

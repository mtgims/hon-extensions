// Offline: TCB Scans' chapter names.
import 'package:flutter_test/flutter_test.dart';

import 'support/made_up_site.dart';

void main() {
  test('the series name is left out of its chapters, and their own names kept', () async {
    String row(int n, String about) => '<a href="/chapters/$n/x"><div class="text-lg font-bold">Lighthouse Chapter $n</div><div>$about</div></a>';
    final e = await onSite('tcbscans', {'tcbonepiecechapters.com/mangas/5/-': '<h1>Lighthouse</h1>${row(2, 'The Storm')}${row(1, '')}'});
    final item = await e.call('item', ['5']);
    expect(chaptersOf(item, 'title'), ['Chapter 1', 'Chapter 2: The Storm']);
    expect(chaptersOf(item, 'number'), [1, 2]);
  });
}

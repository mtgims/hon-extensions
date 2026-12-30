// Offline: Dynasty Scans' volumes and one-shots.
import 'package:flutter_test/flutter_test.dart';

import 'support/made_up_site.dart';

void main() {
  test('chapters say which volume heading they come under', () async {
    final e = await onSite('dynastyscans', {
      'dynasty-scans.com/series/lighthouse.json': {
        'name': 'Lighthouse', 'aliases': ['Faro'], 'tags': <Object>[],
        'taggings': [{'header': 'Volume 1'}, {'title': 'Chapter 1', 'permalink': 'l_ch01', 'tags': [{'type': 'Scanlator', 'name': 'Harbor'}]}, {'header': 'Extras'}, {'title': 'Omake', 'permalink': 'l_omake', 'tags': <Object>[]}],
      },
    });
    final item = await e.call('item', ['series/lighthouse']);
    expect(chaptersOf(item, 'title'), ['Vol. 1 Chapter 1', 'Omake']);
    expect(chaptersOf(item, 'id'), ['l_ch01', 'l_omake']);
  });
}

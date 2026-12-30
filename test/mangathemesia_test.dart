// Offline: the MangaThemesia theme on Arena Scans' own design, against a stand-in for the site.
import 'dart:convert';
import 'dart:io';

import 'package:extension_engine/extension_engine.dart';
import 'package:flutter_test/flutter_test.dart';

/// Genres as arenascan.com lists them: some twice under two numbers, each with its own titles, and
/// none in both.
const _genres = {'74': 'Action', '31': 'Action', '90': 'Comedy'};
const _titles = {
  '74': ['rank', 'assassin'],
  '31': ['tank'],
  '90': ['rank'],
};

class _Site implements Transport {
  @override
  Future<TransportResponse> send(String method, Uri uri, Map<String, String> headers, List<int>? body, Duration timeout) async {
    if (uri.path != '/manga/') throw TransportException('unexpected', '$uri');
    final q = uri.queryParametersAll, page = int.parse(q['page']?.first ?? '1');
    final genres = [for (final MapEntry(:key, :value) in q.entries) if (key.startsWith('genre')) ...value];
    var all = {for (final l in _titles.values) ...l};
    for (final g in genres) {
      all = all.intersection({...?_titles[g]});
    }
    final shown = all.skip(page - 1).take(1); // one title a page
    final html = '<fieldset><div class="mrc-chips__list">'
        '${[for (final MapEntry(:key, :value) in _genres.entries) '<label><input type="checkbox" name="genre[]" value="$key"><span>$value</span></label>'].join()}'
        '</div></fieldset><ul class="mrc-titles">'
        '${[for (final t in shown) '<li class="mrc-title"><a href="https://arenascan.com/manga/$t/" title="Title $t"><span class="mrc-title__cover"><img src="https://cdn.arenascan.com/$t.webp"></span><strong class="mrc-title__name">Title $t</strong></a></li>'].join()}'
        '</ul><div class="pagination">${page < all.length ? '<a class="next page-numbers" href="/manga/?page=${page + 1}">Next</a>' : ''}</div>';
    return TransportResponse(200, {'content-type': ['text/html; charset=utf-8']}, Stream.value(utf8.encode(html)));
  }

  @override
  void close() {}
}

/// A list of [open] and four more titles, which have no chapters yet; [open] has one.
class _NewTitles implements Transport {
  final String? open;
  _NewTitles(this.open);

  @override
  Future<TransportResponse> send(String method, Uri uri, Map<String, String> headers, List<int>? body, Duration timeout) async {
    const site = 'https://arenascan.com';
    final html = switch (uri.path) {
      '/manga/' => '<ul class="mrc-titles">${[for (final t in ['new', 'b', 'open', 'd', 'e']) '<li class="mrc-title"><a href="$site/manga/$t/" title="$t"><img src="$site/$t.webp"></a></li>'].join()}</ul>',
      '/open-chapter-1/' => '<div id="readerarea"><img src="$site/1.webp"></div>',
      final p => '<h1 class="entry-title">Title</h1><div id="chapterlist"><ul>'
          '${p == '/manga/$open/' ? '<li><a href="$site/open-chapter-1/"><span class="chapternum">Chapter 1</span></a></li>' : ''}</ul></div>',
    };
    return TransportResponse(200, {'content-type': ['text/html; charset=utf-8']}, Stream.value(utf8.encode(html)));
  }

  @override
  void close() {}
}

void main() {
  late Extension e;
  setUp(() async {
    final code = await File('site/arenascans.js').readAsString();
    e = Extension(code: code, manifest: await Extension.readManifest(code), cache: ExtensionCache(), net: const NetConfig(platform: _Site.new));
    addTearDown(e.dispose);
  });

  /// The ids on every page for [tags].
  Future<List<String>> ids(List<String> tags) async {
    final out = <String>[];
    Object? cursor;
    do {
      final page = await e.call('search', [
        {'text': '', 'include': tags, 'exclude': <String>[], 'sort': '', 'feed': 'latest', 'minPages': 0, 'maxPages': 0, 'filters': <String, Object?>{}},
        cursor,
      ]) as Map;
      out.addAll([for (final i in page['items'] as List) '${(i as Map)['id']}']);
      cursor = page['next'];
    } while (cursor != null);
    return out;
  }

  test('the list is read from its own design, page after page, with covers', () async {
    expect(await ids([]), ['rank', 'assassin', 'tank']);
    final first = await e.call('search', [
      {'text': '', 'include': <String>[], 'exclude': <String>[], 'sort': '', 'feed': 'latest', 'minPages': 0, 'maxPages': 0, 'filters': <String, Object?>{}},
      null,
    ]) as Map;
    final item = (first['items'] as List).single as Map;
    expect(item['title'], 'Title rank');
    expect((item['thumb'] as Map)['url'], 'https://cdn.arenascan.com/rank.webp');
  });

  test('a genre the site has twice gives the titles of both', () async {
    expect((await ids(['genre:action'])).toSet(), {'rank', 'assassin', 'tank'});
    expect((await ids(['genre:action', 'genre:comedy'])).toSet(), {'rank'}, reason: 'in both genres');
  });

  test('the self-test goes on past titles without chapters, and fails when none has any', () async {
    final code = await File('site/arenascans.js').readAsString();
    Future<List<String>> failures(String? open) async {
      final x = Extension(code: code, manifest: await Extension.readManifest(code), cache: ExtensionCache(), net: NetConfig(platform: () => _NewTitles(open)));
      addTearDown(x.dispose);
      return [for (final t in await x.selfTest()) if (!t.passed) '${t.error}'];
    }

    expect(await failures('open'), isEmpty);
    expect((await failures(null)).single, contains('no chapters'));
  });
}

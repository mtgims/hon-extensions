// Offline: ComicHubFree's comic page, cut down to the markup the site sends.
import 'dart:convert';
import 'dart:io';

import 'package:extension_engine/extension_engine.dart';
import 'package:flutter_test/flutter_test.dart';

const _site = 'https://comichubfree.com';

String _issue(int n) => '<li><a href="$_site/paper-lighthouse-2026/issue-$n" class="m-chapters__link"><span class="m-chapters__title">Paper Lighthouse (2026-) Issue #$n</span>'
    '<time class="m-chapters__date" datetime="2026-12-2$n">2$n-Dec-2026</time></a></li>';

final _comic = '<body><section class="m-hero"><div class="m-hero__cover"><img src="https://img.example.com/cover.jpg"></div><h1>Paper Lighthouse (2026-)</h1>'
    '<ul class="m-stats"><li><span class="m-stats__label">Status</span><a class="m-status m-status--ongoing" href="$_site/ongoing-comic">Ongoing</a></li></ul>'
    '<dl class="m-meta"><dt>Author</dt><dd>Ann One, Bob Two</dd><dt>Category</dt><dd><a href="$_site/comic-list">Comic</a></dd></dl>'
    '<ul class="m-chips"><li><a class="m-chip" href="$_site/horror-comic">Horror</a></li></ul></section>'
    '<div class="m-summary__text" id="film-content">A lamp of paper.</div>'
    '<ul class="m-chapters" id="chapter-list">${_issue(2)}${_issue(1)}</ul>'
    '<ul class="m-linklist"><li><a href="$_site/comic/other">Other</a> · <a href="$_site/other/issue-9">Issue #9</a></li></ul></body>';

class _Site implements Transport {
  @override
  Future<TransportResponse> send(String method, Uri uri, Map<String, String> headers, List<int>? body, Duration timeout) async {
    final (status, html) = uri.path == '/comic/paper-lighthouse-2026' ? (200, _comic) : (404, '');
    return TransportResponse(status, {'content-type': ['text/html; charset=UTF-8']}, Stream.value(utf8.encode(html)));
  }

  @override
  void close() {}
}

void main() {
  test('a comic has its issues in reading order, with cover, author, status and genres', () async {
    final code = await File('site/comichubfree.js').readAsString();
    final e = Extension(code: code, manifest: await Extension.readManifest(code), cache: ExtensionCache(), net: const NetConfig(platform: _Site.new));
    addTearDown(e.dispose);
    final item = await e.call('item', ['paper-lighthouse-2026']) as Map;
    expect([for (final c in item['chapters'] as List) ((c as Map)['id'], c['number'], c['posted'])], [
      ('paper-lighthouse-2026/issue-1', 1, '2026-12-21'),
      ('paper-lighthouse-2026/issue-2', 2, '2026-12-22'),
    ]);
    expect(item['title'], 'Paper Lighthouse (2026-)');
    expect((item['thumb'] as Map)['url'], 'https://img.example.com/cover.jpg');
    expect(item['tags'], ['genre:horror', 'author:ann one', 'author:bob two', 'status:ongoing']);
    expect(item['description'], 'A lamp of paper.');
  });
}

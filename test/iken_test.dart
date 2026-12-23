// Offline: the Iken theme's ids, against a stand-in for its API.
import 'dart:convert';
import 'dart:io';

import 'package:extension_engine/extension_engine.dart';
import 'package:flutter_test/flutter_test.dart';

const _slug = 'the-"bond"-knight\'s-tale';

/// Finds a post by the slug as the site stores it, as api.orion-scans.com does.
class _Api implements Transport {
  @override
  Future<TransportResponse> send(String method, Uri uri, Map<String, String> headers, List<int>? body, Duration timeout) async {
    final post = {'id': 7, 'slug': _slug, 'postTitle': 'The “Bond” Knight', 'seriesType': 'MANHWA', 'chapters': [{'id': 70, 'number': 1}]};
    final answer = switch (uri.path) {
      '/api/query' => {'posts': [post], 'totalCount': 1},
      '/api/post' => {'post': uri.queryParameters['postSlug'] == _slug ? post : null},
      _ => throw TransportException('unexpected', '$uri'),
    };
    return TransportResponse(200, {'content-type': ['application/json']}, Stream.value(utf8.encode(jsonEncode(answer))));
  }

  @override
  void close() {}
}

void main() {
  test('a series with a quote in its address: its own link gives its id, and both open it', () async {
    final code = await File('site/orionscans.js').readAsString();
    final e = Extension(code: code, manifest: await Extension.readManifest(code), cache: ExtensionCache(), net: const NetConfig(platform: _Api.new));
    addTearDown(e.dispose);
    final page = await e.call('search', [
      {'text': '', 'include': <String>[], 'exclude': <String>[], 'sort': '', 'feed': 'latest', 'minPages': 0, 'maxPages': 0, 'filters': <String, Object?>{}},
      null,
    ]) as Map;
    final item = (page['items'] as List).single as Map;
    expect(Uri.parse('${item['url']}').toString(), 'https://orion-scans.com/series/the-%22bond%22-knight\'s-tale');

    final link = ((e.manifest['links'] as List).single as Map)['match'] as String;
    final pasted = RegExp(link).firstMatch(Uri.parse('${item['url']}').toString())![1]!;
    expect(pasted, item['id']);
    // The slug itself is what earlier versions gave as the id: a library still has it.
    for (final id in [pasted, _slug]) {
      final opened = await e.call('item', [id]) as Map;
      expect(opened['id'], id);
      expect(opened['chapters'], hasLength(1));
      expect(Uri.parse('${opened['url']}').toString(), Uri.parse('${item['url']}').toString());
    }
  });
}

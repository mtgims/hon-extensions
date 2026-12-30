// Offline: the self-tests that open a title from a list, on titles that stand in for the site's.
import 'dart:convert';
import 'dart:io';

import 'package:extension_engine/extension_engine.dart';
import 'package:flutter_test/flutter_test.dart';

/// Galleries: the titles they list first have pages and no chapters.
const _galleries = {'dynasty', 'hentaiforce', 'tmohentai'};

/// Extensions of their own that open a title from a list. The others look one up by its name, or
/// list galleries.
const _own = [
  'atsumaru', 'baetoon', 'comix', 'kumanga', 'mangaball', 'mangadex', 'mangadot', 'mangafire', 'mangapill', 'manhwashot', 'olympus', 'shademanga', 'tmomanhwa', 'webtoons',
];

void main() {
  final themes = [
    for (final f in Directory('src/themes').listSync().whereType<File>())
      if (f.path.endsWith('.sites.json')) f.uri.pathSegments.last.replaceFirst('.sites.json', ''),
  ]..sort();

  for (final theme in themes) {
    if (_galleries.contains(theme)) continue;
    /// What the self-test of the theme's first site says when its twelve titles have [chapters], by
    /// their place in the list, and a chapter has [pages]; null when it passes.
    Future<String?> says(Map<int, List<String>> chapters, {int pages = 1}) async {
      final file = ((jsonDecode(await File('src/themes/$theme.sites.json').readAsString()) as List).first as Map)['file'];
      final code = '${await File('site/$file.js').readAsString()}\n'
          'extension.search = async () => ({ items: Array.from({ length: 12 }, (_, i) => ({ id: "t" + i, title: "T" + i, thumb: "https://a.example/" + i })), next: null });\n'
          'extension.item = async (id) => ({ id, title: id, chapters: (${jsonEncode({for (final MapEntry(:key, :value) in chapters.entries) 't$key': value})}[id] || []).map((title, i) => ({ id: id + "/" + i, title })) });\n'
          'extension.pages = async ({ chapter }) => Array.from({ length: $pages }, () => ({ url: "https://a.example/" + chapter }));\n';
      final e = Extension(code: code, manifest: await Extension.readManifest(code), cache: ExtensionCache());
      addTearDown(e.dispose);
      final name = RegExp(r"async '([^']*\bopens\b[^']*)'").firstMatch(code)!.group(1)!;
      return (await e.selfTest(only: [name])).single.error?.toString();
    }

    test('$theme: the first titles can be without chapters, but not all of them', () async {
      expect(await says({2: ['Chapter 1', 'Chapter 2']}), isNull);
      expect(await says({}), contains('no '));
      expect(await says({0: ['Chapter 1']}, pages: 0), isNotNull);
    });
  }

  for (final name in _own) {
    /// As above, when the titles at [open] have 20 dated chapters and the others none.
    Future<String?> says(List<int> open, {int pages = 5}) async {
      final code = '${await File('site/$name.js').readAsString()}\n'
          'extension.search = async () => ({ items: Array.from({ length: 12 }, (_, i) => ({ id: "t" + i, title: "T" + i, thumb: "https://a.example/" + i })), next: null });\n'
          'extension.item = async (id) => ({ id, title: id, thumb: "https://a.example/" + id, chapters: ${jsonEncode([for (final i in open) 't$i'])}.includes(id) ? Array.from({ length: 20 }, (_, i) => ({ id: id + "/" + i, title: "", number: i + 1, posted: "2026-01-02" })) : [] });\n'
          'extension.pages = async ({ chapter }) => Array.from({ length: $pages }, (_, i) => "https://a.example/" + chapter + "/" + i)${name == 'mangafire' ? '.map((url) => ({ url }))' : ''};\n';
      final e = Extension(code: code, manifest: await Extension.readManifest(code), cache: ExtensionCache());
      addTearDown(e.dispose);
      final test = RegExp(r"async '([^']*\bopens\b[^']*)'").firstMatch(code)!.group(1)!;
      return (await e.selfTest(only: [test])).single.error?.toString();
    }

    test('$name: the first titles can be without chapters, but not all of them', () async {
      expect(await says([0]), isNull);
      expect(await says([2]), isNull);
      expect(await says([]), isNotNull);
      expect(await says([0], pages: 0), isNotNull);
    });
  }
}

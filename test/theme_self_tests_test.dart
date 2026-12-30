// Offline: every theme's self-test, on titles that stand in for the site's.
import 'dart:convert';
import 'dart:io';

import 'package:extension_engine/extension_engine.dart';
import 'package:flutter_test/flutter_test.dart';

/// Galleries: their titles have pages and no chapters.
const _galleries = {'hentaiforce', 'tmohentai'};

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
}

// Offline: which larger picture a theme gives beside its cover.
import 'dart:io';

import 'package:extension_engine/extension_engine.dart';
import 'package:flutter_test/flutter_test.dart';

void main() {
  Future<Object?> run(String site, String expression, Object? arg) async {
    final code = '${await File('site/$site.js').readAsString()}\nextension.internal = function (x) { return ($expression)(x) || null; };';
    final e = Extension(code: code, manifest: await Extension.readManifest(code), cache: ExtensionCache());
    addTearDown(e.dispose);
    return e.call('internal', [arg]);
  }

  test("WordPress's smaller copies lead to the upload they were made from", () async {
    for (final (small, large) in [
      ('https://a.example/wp-content/uploads/2026/10/cover-33-193x278.jpg', 'https://a.example/wp-content/uploads/2026/10/cover-33.jpg'),
      ('https://a.example/uploads/IMG_1-772x1024.webp?v=2', 'https://a.example/uploads/IMG_1.webp?v=2'),
      ('https://i0.wp.com/cdn.example/manga/1944/cover.webp?resize=193,278&ssl=1', 'https://i0.wp.com/cdn.example/manga/1944/cover.webp'),
      // The upload itself, also one named like a copy, and other servers' own addresses.
      ('https://a.example/uploads/cover-33.jpg', null),
      ('https://a.example/uploads/tall-2-1-193x278-1.webp', null),
      ('https://a.example/uploads/cover.jpg?resize=193,278', null),
      (null, null),
    ]) {
      expect(await run('bunmanga', 'fullSize', small), large, reason: '$small');
    }
  });

  test("MangaKatana's larger covers are its AVIF files", () async {
    final p = await run('mangakatana', 'pictures', 'https://mangakatana.com/imgs/cover/09c/1f/cfb5b.jpg') as Map;
    expect((p['thumb'] as Map)['url'], 'https://mangakatana.com/imgs/cover/09c/1f/cfb5b.jpg');
    expect((p['cover'] as Map)['url'], 'https://mangakatana.com/imgs/cover/09c/1f/cfb5b.avif');
    expect((await run('mangakatana', 'pictures', 'https://mangakatana.com/static/none.png') as Map)['cover'], isNull);
  });
}

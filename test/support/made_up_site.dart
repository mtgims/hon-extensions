import 'dart:convert';
import 'dart:io';

import 'package:extension_engine/extension_engine.dart';
import 'package:flutter_test/flutter_test.dart';

/// Answers from [pages], by address without `https://` (with its query first, then without);
/// anything else is a 404. A value that isn't text is sent as JSON.
class MadeUpSite implements Transport {
  MadeUpSite(this.pages);

  final Map<String, Object> pages;

  @override
  Future<TransportResponse> send(String method, Uri uri, Map<String, String> headers, List<int>? body, Duration timeout) async {
    final plain = '${uri.host}${uri.path}';
    final page = pages[uri.hasQuery ? '$plain?${uri.query}' : plain] ?? pages[plain];
    return TransportResponse(
      page == null ? 404 : 200,
      {'content-type': [page is String? ? 'text/html; charset=UTF-8' : 'application/json']},
      Stream.value(utf8.encode(page is String? ? page ?? '' : jsonEncode(page))),
    );
  }

  @override
  void close() {}
}

/// The built extension [name], on a site with only [pages].
Future<Extension> onSite(String name, Map<String, Object> pages) async {
  final code = await File('site/$name.js').readAsString();
  final e = Extension(code: code, manifest: await Extension.readManifest(code), cache: ExtensionCache(), net: NetConfig(platform: () => MadeUpSite(pages)));
  addTearDown(e.dispose);
  return e;
}

/// The [key] of each chapter of an item, oldest first.
List<Object?> chaptersOf(Object? item, String key) => [for (final c in (item! as Map)['chapters'] as List) (c as Map)[key]];

/// The addresses of pages, given as text or as `{url}`.
List<Object?> urlsOf(Object? pages) => [for (final p in pages! as List) p is Map ? p['url'] : p];

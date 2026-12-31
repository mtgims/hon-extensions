import 'dart:convert';
import 'dart:io';

import 'package:extension_engine/extension_engine.dart';
import 'package:flutter_test/flutter_test.dart';

class InTurn {
  InTurn(this.answers);
  final List<Object> answers;
  var _asked = 0;
  Object next() => answers[_asked < answers.length ? _asked++ : answers.length - 1];
}

/// Answers from [pages], by address without `https://` (with its query first, then without);
/// anything else is a 404. A value that isn't text is sent as JSON, a [Uri] as a redirect there,
/// and [InTurn] gives another answer each time.
class MadeUpSite implements Transport {
  MadeUpSite(this.pages, [this.only = const {}]);

  final Map<String, Object> pages;

  /// What the body or the cookies must hold, by address; without it the answer is a 403, with
  /// the page named '403' if there is one.
  final Map<String, String> only;

  @override
  Future<TransportResponse> send(String method, Uri uri, Map<String, String> headers, List<int>? body, Duration timeout) async {
    final plain = '${uri.host}${uri.path}';
    final needed = only['$method $plain'];
    if (needed != null && !'${utf8.decode(body ?? const [])}\n${headers['cookie']}'.contains(needed)) return TransportResponse(403, const {}, Stream.value(utf8.encode(jsonEncode(pages['403']))));
    var page = pages[uri.hasQuery ? '$plain?${uri.query}' : plain] ?? pages[plain];
    if (page is InTurn) page = page.next();
    if (page is Uri) return TransportResponse(302, {'location': ['$page']}, const Stream.empty());
    return TransportResponse(
      page == null ? 404 : 200,
      {'content-type': [page is String? ? 'text/html; charset=UTF-8' : 'application/json']},
      Stream.value(utf8.encode(page is String? ? page ?? '' : jsonEncode(page))),
    );
  }

  @override
  void close() {}
}

/// The built extension [name], on a site with only [pages]. [run] answers for its hidden pages,
/// [pass] is what a browser check leaves, and [site] answers in place of one made from [pages].
Future<Extension> onSite(String name, Map<String, Object> pages, {Map<String, String> only = const {}, Object? Function(BrowserRun)? run, BrowserCheckPass? pass, MadeUpSite? site}) async {
  final code = await File('site/$name.js').readAsString();
  final e = Extension(code: code, manifest: await Extension.readManifest(code), cache: ExtensionCache(), net: NetConfig(platform: () => site ?? MadeUpSite(pages, only)),
    onBrowserRun: run == null ? null : (r) async => jsonEncode(run(r)),
    onBrowserCheck: pass == null ? null : (_, _, _, {required person}) async => pass);
  addTearDown(e.dispose);
  return e;
}

/// The [key] of each chapter of an item, oldest first.
List<Object?> chaptersOf(Object? item, String key) => [for (final c in (item! as Map)['chapters'] as List) (c as Map)[key]];

/// The addresses of pages, given as text or as `{url}`.
List<Object?> urlsOf(Object? pages) => [for (final p in pages! as List) p is Map ? p['url'] : p];

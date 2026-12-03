// Live: the built extensions, installed into Hon and used the way the app uses them, against the
// real sites. Run with `HON_LIVE=1 flutter test test/live_test.dart`. Requests stay within each
// extension's rate limits, so this takes a few minutes.
@Tags(['live'])
library;

import 'dart:io';

import 'package:flutter_test/flutter_test.dart';
import 'package:hon/core/app.dart';
import 'package:hon/core/models.dart';
import 'package:hon/core/query.dart';
import 'package:hon/core/secrets.dart';
import 'package:hon/extensions/extension_source.dart';
import 'package:hon/sources/source.dart';

late App hon;

Future<ExtensionSource> install(String file) async {
  final id = await hon.extensions.installCode(await File('site/$file').readAsString());
  return hon.sources[id]! as ExtensionSource;
}

/// An image Hon can show: fetched through Hon's own network code, with the extension's headers.
Future<void> expectImage(String url) async {
  final r = await hon.net.get(Uri.parse(url));
  expect(r.status, 200, reason: url);
  expect(r.bytes.length, greaterThan(500), reason: url);
  expect(r.contentType, startsWith('image/'), reason: url);
}

Matcher sourceError(String code) => throwsA(isA<SourceException>().having((e) => e.code, 'code', code));

void main() {
  final live = Platform.environment['HON_LIVE'] == '1';

  setUpAll(() async {
    if (!live) return;
    final d = await Directory.systemTemp.createTemp('hon-live');
    addTearDown(() => d.delete(recursive: true));
    hon = await App.create(dataDir: d.path, libraryDir: '${d.path}/lib', secrets: Secrets(null), persist: false);
  });

  group('nHentai', skip: !live, () {
    late ExtensionSource s;
    setUpAll(() async => s = await install('nhentai.js'));

    test('newest, next page, a gallery and its first and last pages', () async {
      final first = await s.search(SearchQuery());
      expect(first.items, hasLength(25));
      expect(first.next, isNotNull);
      // Tag names for blacklists come with the list.
      expect(first.items.where((g) => g.tags.isNotEmpty).length, greaterThan(20));
      final second = await s.search(SearchQuery(), cursor: first.next);
      expect(second.items.first.id, isNot(first.items.first.id));

      final g = await s.detail(first.items.first);
      expect(g.pages, greaterThan(0));
      expect(g.tags, isNotEmpty);
      expect(g.posted, isNotNull);
      await expectImage(g.thumb);
      await expectImage((await s.pageUrl(g, 0)).toString());
      await expectImage((await s.pageUrl(g, g.pages - 1)).toString());
      expect((await s.pageUrl(g, 0, attempt: 1)).host, isNot((await s.pageUrl(g, 0)).host));
      expect(s.parseLink('https://nhentai.net/g/${g.id}/')?.id, g.id);
    }, timeout: const Timeout(Duration(minutes: 4)));

    test('search with tags and a sort, Popular, suggestions', () async {
      final r = await s.search(SearchQuery(include: ['language:english'], exclude: ['tag:full color'], sort: 'popular-week', minPages: 20));
      expect(r.items, isNotEmpty);
      for (final g in r.items) {
        expect(g.tags.map((t) => t.key), contains('language:english'), reason: g.title);
        expect(g.tags.map((t) => t.key), isNot(contains('tag:full color')), reason: g.title);
        expect(g.pages, greaterThanOrEqualTo(20));
      }
      expect((await s.search(SearchQuery(feed: 'popular'))).items, isNotEmpty);
      expect((await s.suggest('glass')).map((t) => t.tag.key), contains('tag:glasses'));
    }, timeout: const Timeout(Duration(minutes: 4)));

    test('a missing gallery, and favorites without a key', () async {
      await expectLater(s.detail(Gallery(source: s.id, id: '9999999', title: '')), sourceError('notFound'));
      await expectLater(s.favorites(), sourceError('login'));
      expect(s.signedIn, isFalse);
    });

    test('self-tests', () async {
      final r = await s.ext.selfTest();
      expect([for (final t in r) if (!t.passed) '${t.name}: ${t.error}'], isEmpty);
    }, timeout: const Timeout(Duration(minutes: 4)));
  });

  group('E-Hentai', skip: !live, () {
    late ExtensionSource s;
    setUpAll(() async => s = await install('ehentai.js'));

    test('front page, next page, a gallery and its pages', () async {
      final first = await s.search(SearchQuery());
      expect(first.items.length, greaterThan(20));
      expect(first.items.where((g) => g.tags.isNotEmpty).length, greaterThan(10));
      final second = await s.search(SearchQuery(), cursor: first.next);
      expect(second.items, isNotEmpty);
      expect(second.items.first.id, isNot(first.items.first.id));

      // One with more pages than the first page of thumbnails holds.
      final g = await s.detail(first.items.firstWhere((g) => g.pages > 45, orElse: () => first.items.first));
      expect(g.pages, greaterThan(0));
      await expectImage(g.thumb);
      await expectImage((await s.pageUrl(g, 0)).toString());
      await expectImage((await s.pageUrl(g, g.pages - 1)).toString());
      expect(s.parseLink('https://e-hentai.org/g/${g.id}/')?.id, g.id);
    }, timeout: const Timeout(Duration(minutes: 4)));

    test('search with tags, categories and a narrow page range; Popular; suggestions', () async {
      final r = await s.search(SearchQuery(include: ['language:english', 'category:manga'], minPages: 20, maxPages: 22));
      expect(r.items, isNotEmpty);
      for (final g in r.items) {
        expect(g.category, 'Manga');
        expect(g.tags.map((t) => t.key), contains('language:english'));
      }
      final popular = await s.search(SearchQuery(feed: 'popular', exclude: ['category:misc']));
      expect(popular.items, isNotEmpty);
      expect(popular.items.map((g) => g.category), isNot(contains('Misc')));
      expect((await s.suggest('glass')).map((t) => t.tag.key), contains('female:glasses'));
    }, timeout: const Timeout(Duration(minutes: 4)));

    test('search filters: categories and minimum rating', () async {
      final r = await s.search(SearchQuery(filters: {'categories': ['manga', 'doujinshi'], 'minRating': '4'}));
      expect(r.items, isNotEmpty);
      for (final g in r.items) {
        expect(['Manga', 'Doujinshi'], contains(g.category));
        expect(g.rating, greaterThanOrEqualTo(3.5));
      }
      final popular = await s.search(SearchQuery(feed: 'popular', filters: {'categories': ['manga']}));
      expect(popular.items.map((g) => g.category).toSet(), anyOf(isEmpty, {'Manga'}));
    }, timeout: const Timeout(Duration(minutes: 4)));

    test('a missing gallery', () async {
      await expectLater(s.detail(Gallery(source: s.id, id: '1/0000000000', title: '')), sourceError('notFound'));
    });

    test('self-tests', () async {
      final r = await s.ext.selfTest();
      expect([for (final t in r) if (!t.passed) '${t.name}: ${t.error}'], isEmpty);
    }, timeout: const Timeout(Duration(minutes: 4)));
  });

  group('ExHentai', skip: !live, () {
    test('asks to sign in', () async {
      final s = await install('exhentai.js');
      expect(s.signedIn, isFalse);
      await expectLater(s.search(SearchQuery()), sourceError('login'));
    });
  });
}

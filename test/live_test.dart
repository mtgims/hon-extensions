// Live: the built extensions, installed into Hon and used the way the app uses them, against the
// real sites. Run with `HON_LIVE=1 flutter test test/live_test.dart`. Requests stay within each
// extension's rate limits, so this takes a few minutes.
@Tags(['live'])
library;

import 'dart:io';

import 'package:flutter_test/flutter_test.dart';
import 'package:hon/core/app.dart';
import 'package:hon/core/downloads.dart';
import 'package:hon/core/models.dart';
import 'package:hon/core/query.dart';
import 'package:hon/core/secrets.dart';
import 'package:hon/extensions/extension_source.dart';
import 'package:hon/sources/source.dart';

import 'chromium_page.dart';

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

/// As Hon loads a page or cover itself: with the manifest's image headers, the extension's
/// cookies and a passed check's User-Agent.
Future<void> expectSourceImage(ExtensionSource s, String url) async {
  final u = Uri.parse(url);
  final client = HttpClient();
  try {
    final req = await client.getUrl(u);
    s.headersFor(u).forEach(req.headers.set);
    final r = await req.close();
    final bytes = await r.fold<int>(0, (n, b) => n + b.length);
    expect(r.statusCode, 200, reason: url);
    expect(bytes, greaterThan(500), reason: url);
    expect(r.headers.contentType?.primaryType, 'image', reason: url);
  } finally {
    client.close(force: true);
  }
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

  group('MangaDex', skip: !live, () {
    late ExtensionSource s;
    setUpAll(() async => s = await install('mangadex.js'));

    test('latest updates, next page, a series with chapters, pages and a chapter download', () async {
      final first = await s.search(SearchQuery(feed: 'latest'));
      expect(first.items, hasLength(30));
      expect(first.items.every((g) => g.isSeries), isTrue);
      final second = await s.search(SearchQuery(feed: 'latest'), cursor: first.next);
      expect(second.items.first.id, isNot(first.items.first.id));
      await expectImage(first.items.firstWhere((g) => g.thumb.isNotEmpty).thumb);

      // A popular comedy with English chapters.
      // The most followed often have only official links in English, which MangaDex doesn't host.
      final found = await s.search(SearchQuery(include: ['genre:comedy'], sort: 'follows', filters: {'translated': true}));
      Gallery? hosted;
      for (final i in found.items.take(5)) {
        final d = await s.detail(i);
        if (d.chapters.isNotEmpty) {
          hosted = d;
          break;
        }
        expect(d.description, contains('published on other sites'), reason: d.title);
      }
      final g = hosted!;
      expect(g.isSeries, isTrue);
      expect(g.chapters.length, greaterThan(5), reason: g.title);
      final numbers = [for (final c in g.chapters) if (c.number != null) c.number!];
      expect(numbers, orderedEquals([...numbers]..sort()), reason: 'reading order');
      expect(g.tags.map((t) => t.key), contains('genre:comedy'));
      expect(g.rating, greaterThan(0));
      expect(s.parseLink('https://mangadex.org/title/${g.id}/whatever')?.id, g.id);
      final author = g.tags.firstWhere((t) => t.key.startsWith('author:')).key;
      expect((await s.search(SearchQuery(include: [author]))).items.map((i) => i.id), contains(g.id), reason: author);

      final short = g.chapters.where((c) => c.pages > 0).reduce((a, b) => a.pages <= b.pages ? a : b);
      final chapter = g.chapterOf(short);
      await expectImage((await s.pageUrl(chapter, 0)).toString());
      await expectImage((await s.pageUrl(chapter, short.pages - 1)).toString());

      hon.settings.set('dl.format', 'cbz');
      expect(hon.downloads.add(chapter), isTrue);
      for (var i = 0; i < 1500 && hon.downloads.tasks.any((t) => t.status.index < DlStatus.failed.index); i++) {
        await Future.delayed(const Duration(milliseconds: 100));
      }
      expect(hon.downloads.tasks.map((t) => (t.status, t.error)), [(DlStatus.done, '')]);
      await hon.library.scan();
      final saved = hon.library.items.singleWhere((i) => i.gallery.source == s.id);
      expect(saved.isSeries, isTrue, reason: 'a chapter is saved inside its series');
      expect((await hon.library.pages(saved.chapters.single)).length, short.pages);
    }, timeout: const Timeout(Duration(minutes: 4)));

    test('tags and ratings in searches; suggestions; a missing series', () async {
      final r = await s.search(SearchQuery(include: ['rating:safe', 'theme:school life'], exclude: ['genre:romance']));
      expect(r.items, isNotEmpty);
      for (final g in r.items) {
        final tags = g.tags.map((t) => t.key);
        expect(tags, containsAll(['rating:safe', 'theme:school life']), reason: g.title);
        expect(tags, isNot(contains('genre:romance')), reason: g.title);
      }
      final nothingLeftOut = await s.search(SearchQuery(sort: 'follows'));
      expect(nothingLeftOut.total, greaterThan(r.total ?? 0));
      expect((await s.suggest('isekai')).map((t) => t.tag.key), contains('genre:isekai'));
      await expectLater(s.detail(Gallery(source: s.id, id: '00000000-0000-0000-0000-000000000000', title: '')), sourceError('notFound'));
    }, timeout: const Timeout(Duration(minutes: 2)));

    test('self-tests', () async {
      final r = await s.ext.selfTest();
      expect([for (final t in r) if (!t.passed) '${t.name}: ${t.error}'], isEmpty);
    }, timeout: const Timeout(Duration(minutes: 2)));
  });

  group('Comix', skip: !live ? true : (chromium() == null ? 'needs Chromium for its key page' : false), () {
    late ExtensionSource s;
    setUpAll(() async {
      hon.extensions.browserRun = (run, _) => chromiumRun(run);
      // Comix may show a Turnstile check; HON_CHECK=1 opens it in a window for you to pass.
      if (Platform.environment['HON_CHECK'] == '1') hon.extensions.browserCheck = (_, url, names, {required show, Object? onScreen}) => chromiumCheck(url, names);
      s = await install('comix.js');
      // Or pass it in your own browser and give its cookie and User-Agent.
      final pass = Platform.environment['HON_COMIX_PASS'], agent = Platform.environment['HON_COMIX_UA'];
      if (pass != null && agent != null) {
        s.ext.addCookies('https://comix.ws/', [{'name': 'waf_pass', 'value': pass, 'domain': 'comix.ws', 'secure': true}]);
        s.ext.setAgent('comix.ws', agent);
      }
    });

    test('latest updates, next page, search, a series with chapters and its pages', () async {
      final first = await s.search(SearchQuery(feed: 'latest'));
      expect(first.items, hasLength(28));
      expect(first.items.every((g) => g.isSeries), isTrue);
      final second = await s.search(SearchQuery(feed: 'latest'), cursor: first.next);
      expect(second.items.first.id, isNot(first.items.first.id));
      await expectImage(first.items.firstWhere((g) => g.thumb.isNotEmpty).thumb);

      final found = await s.search(SearchQuery(include: ['genre:comedy'], feed: 'popular'));
      expect(found.items, isNotEmpty);
      final g = await s.detail(found.items.first);
      expect(g.chapters.length, greaterThan(5), reason: g.title);
      final numbers = [for (final c in g.chapters) if (c.number != null) c.number!];
      expect(numbers, orderedEquals([...numbers]..sort()), reason: 'reading order');
      expect(g.tags.map((t) => t.key), contains('genre:comedy'));
      expect(s.parseLink('https://comix.to/title/${g.id}-whatever')?.id, g.id);

      final chapter = await s.chapter(g, g.chapters.first.id);
      expect(chapter.pages, greaterThan(0));
      await expectImage((await s.pageUrl(chapter, 0)).toString());
      await expectImage((await s.pageUrl(chapter, chapter.pages - 1)).toString());

      final text = await s.search(SearchQuery(text: g.title));
      expect(text.items.map((i) => i.id), contains(g.id), reason: g.title);
    }, timeout: const Timeout(Duration(minutes: 5)));
  });

  // Cloudflare checks every request. Pass it in your own browser and give its cf_clearance
  // cookie and that browser's User-Agent: HON_MANGADOT_PASS, HON_MANGADOT_UA.
  final mangadotPass = Platform.environment['HON_MANGADOT_PASS'], mangadotAgent = Platform.environment['HON_MANGADOT_UA'];
  group('MangaDot', skip: !live ? true : (mangadotPass == null || mangadotAgent == null ? 'needs HON_MANGADOT_PASS and HON_MANGADOT_UA' : false), () {
    late ExtensionSource s;
    setUpAll(() async {
      s = await install('mangadot.js');
      s.ext.addCookies('https://mangadot.net/', [{'name': 'cf_clearance', 'value': mangadotPass!, 'domain': 'mangadot.net', 'secure': true}]);
      s.ext.setAgent('mangadot.net', mangadotAgent!);
    });

    test('latest updates, next page, recently added, a series with chapters and its pages', () async {
      final first = await s.search(SearchQuery(feed: 'latest'));
      expect(first.items, hasLength(30));
      expect(first.items.every((g) => g.isSeries), isTrue);
      final second = await s.search(SearchQuery(feed: 'latest'), cursor: first.next);
      expect(second.items.first.id, isNot(first.items.first.id));
      await expectImage(first.items.firstWhere((g) => g.thumb.isNotEmpty).thumb);

      final added = await s.search(SearchQuery(feed: 'new'));
      expect(added.items, isNotEmpty);
      final added2 = await s.search(SearchQuery(feed: 'new'), cursor: added.next);
      expect(added2.items.first.id, isNot(added.items.first.id));

      final g = await s.detail((await s.search(SearchQuery(include: ['genre:action'], sort: 'tracked'))).items.first);
      expect(g.chapters.length, greaterThan(5), reason: g.title);
      final numbers = [for (final c in g.chapters) if (c.number != null) c.number!];
      expect(numbers, orderedEquals([...numbers]..sort()), reason: 'reading order');
      expect(g.tags.map((t) => t.key), contains('genre:action'));
      await expectImage(g.thumb);
      expect(s.parseLink('https://mangadot.net/manga/${g.id}')?.id, g.id);

      final chapter = await s.chapter(g, g.chapters.first.id);
      expect(chapter.pages, greaterThan(0));
      await expectImage((await s.pageUrl(chapter, 0)).toString());
      await expectImage((await s.pageUrl(chapter, chapter.pages - 1)).toString());
    }, timeout: const Timeout(Duration(minutes: 5)));

    test('search: text, genres in and out, ratings, status, type; suggestions', () async {
      final text = await s.search(SearchQuery(text: 'solo leveling'));
      expect(text.items.map((i) => i.title.toLowerCase()), contains('solo leveling'));

      final r = await s.search(SearchQuery(include: ['genre:fantasy', 'status:completed', 'type:manhwa'], exclude: ['genre:romance', 'rating:pornographic']));
      expect(r.items, isNotEmpty);
      for (final g in r.items) {
        final tags = g.tags.map((t) => t.key);
        expect(tags, containsAll(['genre:fantasy', 'status:completed', 'type:manhwa']), reason: g.title);
        expect(tags, isNot(contains('genre:romance')), reason: g.title);
        expect(tags, isNot(contains('rating:pornographic')), reason: g.title);
      }
      // Nothing is left out by default: adult titles are in an unfiltered list.
      final adult = await s.search(SearchQuery(include: ['rating:pornographic']));
      expect(adult.total, greaterThan(1000));
      expect((await s.suggest('isek')).map((t) => t.tag.key), contains('tag:isekai'));
    }, timeout: const Timeout(Duration(minutes: 3)));

    test('a missing series', () async {
      await expectLater(s.detail(Gallery(source: s.id, id: '99999999', title: '', kind: 'series')), sourceError('notFound'));
    });

    test('self-tests', () async {
      final r = await s.ext.selfTest();
      expect([for (final t in r) if (!t.passed) '${t.name}: ${t.error}'], isEmpty);
    }, timeout: const Timeout(Duration(minutes: 4)));
  });

  group('Weeb Central', skip: !live, () {
    late ExtensionSource s;
    setUpAll(() async => s = await install('weebcentral.js'));

    test('latest updates, next page, a series with chapters and its pages', () async {
      final first = await s.search(SearchQuery(feed: 'latest'));
      expect(first.items, hasLength(32));
      expect(first.items.every((g) => g.isSeries), isTrue);
      final second = await s.search(SearchQuery(feed: 'latest'), cursor: first.next);
      expect(second.items.first.id, isNot(first.items.first.id));
      await expectImage(first.items.first.thumb);

      final found = await s.search(SearchQuery(text: 'solo leveling'));
      final hit = found.items.firstWhere((i) => i.title == 'Solo Leveling');
      final g = await s.detail(hit);
      expect(g.chapters.length, greaterThanOrEqualTo(200), reason: g.title);
      final numbers = [for (final c in g.chapters) if (c.number != null) c.number!];
      expect(numbers, orderedEquals([...numbers]..sort()), reason: 'reading order');
      expect(g.tags.map((t) => t.key), containsAll(['tag:action', 'type:manhwa', 'author:redice studio', 'status:complete']));
      expect(g.description, contains('Jinwoo'));
      await expectImage(g.thumb);
      expect(s.parseLink('https://weebcentral.com/series/${g.id}/Solo-Leveling')?.id, g.id);

      final chapter = await s.chapter(g, g.chapters.last.id);
      expect(chapter.pages, greaterThan(10));
      await expectImage((await s.pageUrl(chapter, 0)).toString());
      await expectImage((await s.pageUrl(chapter, chapter.pages - 1)).toString());
    }, timeout: const Timeout(Duration(minutes: 3)));

    test('search: tags in and out, type, status, an author by its lowercase tag; suggestions', () async {
      final r = await s.search(SearchQuery(include: ['tag:fantasy', 'type:manhwa', 'status:complete'], exclude: ['tag:romance']));
      expect(r.items, isNotEmpty);
      for (final g in r.items) {
        final tags = g.tags.map((t) => t.key);
        expect(tags, containsAll(['tag:fantasy', 'type:manhwa', 'status:complete']), reason: g.title);
        expect(tags, isNot(contains('tag:romance')), reason: g.title);
      }
      final by = await s.search(SearchQuery(include: ['author:redice studio']));
      expect(by.items.map((i) => i.title), contains('Solo Leveling'));
      // Nothing is left out by default.
      final adult = await s.search(SearchQuery(include: ['other:adult']));
      expect(adult.items, isNotEmpty);
      expect((await s.suggest('isek')).map((t) => t.tag.key), contains('tag:isekai'));
    }, timeout: const Timeout(Duration(minutes: 3)));

    test('self-tests', () async {
      final r = await s.ext.selfTest();
      expect([for (final t in r) if (!t.passed) '${t.name}: ${t.error}'], isEmpty);
    }, timeout: const Timeout(Duration(minutes: 3)));
  });

  group('Manga Ball', skip: !live, () {
    late ExtensionSource s;
    setUpAll(() async => s = await install('mangaball.js'));

    test('latest updates, next page, a series with English chapters and its pages', () async {
      final first = await s.search(SearchQuery(feed: 'latest'));
      expect(first.items, hasLength(24));
      expect(first.items.every((g) => g.isSeries), isTrue);
      final second = await s.search(SearchQuery(feed: 'latest'), cursor: first.next);
      expect(second.items.first.id, isNot(first.items.first.id));
      await expectImage(first.items.firstWhere((g) => g.thumb.isNotEmpty).thumb);

      final found = await s.search(SearchQuery(text: 'solo leveling ragnarok'));
      final g = await s.detail(found.items.firstWhere((i) => i.title.startsWith('Solo Leveling')));
      expect(g.chapters.length, greaterThan(20), reason: g.title);
      expect(g.chapters.map((c) => c.language).toSet(), {'en'});
      final numbers = [for (final c in g.chapters) if (c.number != null) c.number!];
      expect(numbers, orderedEquals([...numbers]..sort()), reason: 'reading order');
      expect(g.tags.map((t) => t.key), containsAll(['genre:action', 'type:manhwa']));
      await expectImage(g.thumb);
      expect(s.parseLink('https://mangaball.net/title-detail/${g.id}')?.id, g.id);

      final chapter = await s.chapter(g, g.chapters.last.id);
      expect(chapter.pages, greaterThan(3));
      await expectImage((await s.pageUrl(chapter, 0)).toString());
      await expectImage((await s.pageUrl(chapter, chapter.pages - 1)).toString());
    }, timeout: const Timeout(Duration(minutes: 3)));

    test('search: tags in and out, status, adult titles; suggestions', () async {
      final r = await s.search(SearchQuery(include: ['genre:fantasy', 'status:completed'], exclude: ['genre:romance']));
      expect(r.items, isNotEmpty);
      for (final g in r.items) {
        final tags = g.tags.map((t) => t.key);
        expect(tags, containsAll(['genre:fantasy', 'status:completed']), reason: g.title);
        expect(tags, isNot(contains('genre:romance')), reason: g.title);
      }
      // Nothing is left out by default.
      final adult = await s.search(SearchQuery(include: ['other:18+']));
      expect(adult.items, isNotEmpty);
      expect(adult.items.every((g) => g.tags.map((t) => t.key).contains('other:18+')), isTrue);
      expect((await s.suggest('isek')).map((t) => t.tag.key), contains('genre:isekai'));
    }, timeout: const Timeout(Duration(minutes: 3)));

    test('self-tests', () async {
      final r = await s.ext.selfTest();
      expect([for (final t in r) if (!t.passed) '${t.name}: ${t.error}'], isEmpty);
    }, timeout: const Timeout(Duration(minutes: 3)));
  });

  group('WebtoonClub', skip: !live, () {
    late ExtensionSource s;
    setUpAll(() async => s = await install('webtoonclub.js'));

    test('latest updates, next page, a series with chapters and its pages', () async {
      final first = await s.search(SearchQuery(feed: 'latest'));
      expect(first.items, hasLength(24));
      expect(first.items.every((g) => g.isSeries && g.thumb.isNotEmpty), isTrue);
      final second = await s.search(SearchQuery(feed: 'latest'), cursor: first.next);
      expect(second.items.first.id, isNot(first.items.first.id));
      await expectImage(first.items.first.thumb);

      final found = await s.search(SearchQuery(text: 'sword devouring swordmaster'));
      final g = await s.detail(found.items.firstWhere((i) => i.id == 'sword-devouring-swordmaster'));
      expect(g.chapters.length, greaterThan(20), reason: g.title);
      final numbers = [for (final c in g.chapters) if (c.number != null) c.number!];
      expect(numbers, orderedEquals([...numbers]..sort()), reason: 'reading order');
      expect(g.tags.map((t) => t.key), containsAll(['genre:action', 'type:manhwa', 'author:real culprit']));
      expect(g.description, contains('swordmaster'));
      await expectImage(g.thumb);
      expect(s.parseLink('https://webtoonclub.com/webtoon/${g.id}')?.id, g.id);

      final chapter = await s.chapter(g, g.chapters.first.id);
      expect(chapter.pages, greaterThan(10));
      await expectImage((await s.pageUrl(chapter, 0)).toString());
      await expectImage((await s.pageUrl(chapter, chapter.pages - 1)).toString());
    }, timeout: const Timeout(Duration(minutes: 3)));

    test('search: genres in and out, status; adult titles listed; suggestions', () async {
      final r = await s.search(SearchQuery(include: ['genre:fantasy', 'status:completed'], exclude: ['genre:romance']));
      expect(r.items, isNotEmpty);
      for (final g in (r.items.take(3))) {
        final d = await s.detail(g);
        final tags = d.tags.map((t) => t.key);
        expect(tags, containsAll(['genre:fantasy', 'status:completed']), reason: g.title);
        expect(tags, isNot(contains('genre:romance')), reason: g.title);
      }
      expect((await s.search(SearchQuery(include: ['genre:adult']))).items, isNotEmpty);
      expect((await s.suggest('isek')).map((t) => t.tag.key), contains('genre:isekai'));
    }, timeout: const Timeout(Duration(minutes: 3)));

    test('self-tests', () async {
      final r = await s.ext.selfTest();
      expect([for (final t in r) if (!t.passed) '${t.name}: ${t.error}'], isEmpty);
    }, timeout: const Timeout(Duration(minutes: 3)));
  });

  group('BaeToon', skip: !live, () {
    late ExtensionSource s;
    setUpAll(() async => s = await install('baetoon.js'));

    test('latest updates, next page, a series with chapters and its pages', () async {
      final first = await s.search(SearchQuery(feed: 'latest'));
      expect(first.items, hasLength(24));
      expect(first.items.every((g) => g.isSeries), isTrue);
      final second = await s.search(SearchQuery(feed: 'latest'), cursor: first.next);
      expect(second.items.first.id, isNot(first.items.first.id));
      await expectImage(first.items.firstWhere((g) => g.thumb.isNotEmpty).thumb);

      final found = await s.search(SearchQuery(text: 'solo leveling'));
      final g = await s.detail(found.items.firstWhere((i) => i.title.toLowerCase() == 'solo leveling'));
      expect(g.chapters.length, greaterThan(100), reason: g.title);
      final numbers = [for (final c in g.chapters) if (c.number != null) c.number!];
      expect(numbers, orderedEquals([...numbers]..sort()), reason: 'reading order');
      expect(g.chapters.every((c) => c.groups.isNotEmpty), isTrue);
      expect(g.tags.map((t) => t.key), contains('genre:action'));
      await expectImage(g.thumb);
      expect(s.parseLink('https://baetoon.com/title-detail/solo-leveling-${g.id}')?.id, g.id);

      final chapter = await s.chapter(g, g.chapters.last.id);
      expect(chapter.pages, greaterThan(3));
      await expectImage((await s.pageUrl(chapter, 0)).toString());
      await expectImage((await s.pageUrl(chapter, chapter.pages - 1)).toString());
    }, timeout: const Timeout(Duration(minutes: 3)));

    test('search: two genres, one left out, a status; suggestions', () async {
      final r = await s.search(SearchQuery(include: ['genre:romance', 'genre:drama', 'status:ongoing'], exclude: ['genre:comedy']));
      expect(r.items, isNotEmpty);
      for (final g in r.items) {
        final tags = g.tags.map((t) => t.key);
        expect(tags, containsAll(['genre:romance', 'genre:drama', 'status:ongoing']), reason: g.title);
        expect(tags, isNot(contains('genre:comedy')), reason: g.title);
      }
      expect((await s.suggest('isek')).map((t) => t.tag.key), contains('genre:isekai'));
    }, timeout: const Timeout(Duration(minutes: 3)));

    test('self-tests', () async {
      final r = await s.ext.selfTest();
      expect([for (final t in r) if (!t.passed) '${t.name}: ${t.error}'], isEmpty);
    }, timeout: const Timeout(Duration(minutes: 3)));
  });

  group('WEBTOONS', skip: !live, () {
    late ExtensionSource s;
    setUpAll(() async => s = await install('webtoons.js'));

    test('trending, a series with episodes and its pages', () async {
      final trending = await s.search(SearchQuery(feed: 'trending'));
      expect(trending.items.length, greaterThan(10));
      expect(trending.items.every((g) => g.isSeries), isTrue);
      await expectImage(trending.items.first.thumb);

      final g = await s.detail(Gallery(source: s.id, id: '5970', title: '', kind: 'series'));
      expect(g.title, 'The Primal Hunter');
      expect(g.chapters.length, greaterThan(100));
      final numbers = [for (final c in g.chapters) if (c.number != null) c.number!];
      expect(numbers, orderedEquals([...numbers]..sort()), reason: 'reading order');
      expect(g.tags.map((t) => t.key), containsAll(['genre:action', 'author:zogarth', 'type:originals']));
      await expectImage(g.thumb);
      expect(s.parseLink('https://www.webtoons.com/en/action/the-primal-hunter/list?title_no=5970')?.id, '5970');
      expect(s.parseLink('https://www.webtoons.com/en/canvas/the-quickscribbles/list?title_no=72074')?.id, 'c72074');
      expect(s.parseLink(s.webUrl(g).toString())?.id, g.id, reason: 'its own link');
      expect(s.parseLink('https://www.webtoons.com/challenge/episodeList?titleNo=72074')?.id, 'c72074');

      final chapter = await s.chapter(g, g.chapters.first.id);
      expect(chapter.pages, greaterThan(20));
      await expectImage((await s.pageUrl(chapter, 0)).toString());
      await expectImage((await s.pageUrl(chapter, chapter.pages - 1)).toString());
    }, timeout: const Timeout(Duration(minutes: 3)));

    test('search Originals and Canvas, a genre, Canvas updates and a Canvas series', () async {
      final o = await s.search(SearchQuery(text: 'love'));
      expect(o.items, isNotEmpty);
      expect(o.next, isNotNull);
      expect(o.items.every((i) => !i.id.startsWith('c')), isTrue);
      final c = await s.search(SearchQuery(text: 'love', include: ['type:canvas']));
      expect(c.items.every((i) => i.id.startsWith('c')), isTrue);
      final romance = await s.search(SearchQuery(include: ['genre:romance']));
      expect(romance.items.length, greaterThan(50));
      final fresh = await s.search(SearchQuery(feed: 'canvasNew'));
      expect(fresh.next, isNotNull);
      final g = await s.detail(fresh.items.first);
      expect(g.chapters, isNotEmpty);
      final chapter = await s.chapter(g, g.chapters.last.id);
      await expectImage((await s.pageUrl(chapter, 0)).toString());
      expect((await s.suggest('roman')).map((t) => t.tag.key), contains('genre:romance'));
    }, timeout: const Timeout(Duration(minutes: 3)));

    test('self-tests', () async {
      final r = await s.ext.selfTest();
      expect([for (final t in r) if (!t.passed) '${t.name}: ${t.error}'], isEmpty);
    }, timeout: const Timeout(Duration(minutes: 3)));
  });

  group('Atsumaru', skip: !live, () {
    late ExtensionSource s;
    setUpAll(() async => s = await install('atsumaru.js'));

    test('latest (safe and adult merged) with a next page, a series with chapters and its pages', () async {
      final latest = await s.search(SearchQuery(feed: 'latest'));
      expect(latest.items.length, 40);
      expect(latest.items.any((g) => g.tags.any((t) => t.key == 'other:adult')), isTrue, reason: 'adult titles included');
      expect(latest.items.any((g) => !g.tags.any((t) => t.key == 'other:adult')), isTrue);
      final more = await s.search(SearchQuery(feed: 'latest'), cursor: latest.next);
      expect(more.items, isNotEmpty);
      expect(more.items.map((g) => g.id).toSet().intersection(latest.items.map((g) => g.id).toSet()), isEmpty);

      final g = await s.detail(Gallery(source: s.id, id: '2VgNt', title: '', kind: 'series'));
      expect(g.title, 'Witch Hat Atelier');
      expect(g.chapters.length, greaterThan(50));
      expect(g.tags.map((t) => t.key), containsAll(['genre:adventure', 'type:manga']));
      expect(s.parseLink('https://atsu.moe/manga/2VgNt')?.id, '2VgNt');
      final chapter = await s.chapter(g, g.chapters.last.id);
      expect(chapter.pages, greaterThan(5));
      expect((await s.pageUrl(chapter, 0)).toString(), startsWith('https://cdn.atsu.moe/static/'));
    }, timeout: const Timeout(Duration(minutes: 3)));

    test('search with tags in and out, an author, adult only', () async {
      final r = await s.search(SearchQuery(text: 'witch hat'));
      expect(r.items.first.title, 'Witch Hat Atelier');
      final rom = await s.search(SearchQuery(include: ['genre:romance'], exclude: ['genre:comedy']));
      expect(rom.items.length, 40);
      expect(rom.next, isNotNull);
      final by = await s.search(SearchQuery(include: ['author:kamome shirahama']));
      expect(by.items.map((g) => g.title), contains('Witch Hat Atelier'));
      final adult = await s.search(SearchQuery(include: ['other:adult']));
      expect(adult.items.every((g) => g.tags.any((t) => t.key == 'other:adult')), isTrue);
      expect((await s.suggest('roman')).map((t) => t.tag.key), contains('genre:romance'));
    }, timeout: const Timeout(Duration(minutes: 3)));

    test('self-tests', () async {
      final r = await s.ext.selfTest();
      expect([for (final t in r) if (!t.passed) '${t.name}: ${t.error}'], isEmpty);
    }, timeout: const Timeout(Duration(minutes: 3)));
  });

  // Cloudflare checks every request: HON_KAGANE_PASS (cf_clearance) and HON_CF_UA, from your own
  // browser.
  final kaganePass = Platform.environment['HON_KAGANE_PASS'], cfAgent = Platform.environment['HON_CF_UA'];
  group('Kagane', skip: !live ? true : (kaganePass == null || cfAgent == null ? 'needs HON_KAGANE_PASS and HON_CF_UA' : false), () {
    late ExtensionSource s;
    setUpAll(() async {
      s = await install('kagane.js');
      s.ext.addCookies('https://kagane.moe/', [{'name': 'cf_clearance', 'value': kaganePass!, 'domain': 'kagane.moe', 'secure': true}]);
      s.ext.setAgent('kagane.moe', cfAgent!);
    });

    test('latest updates past the first page, a series with chapters and its pages', () async {
      final first = await s.search(SearchQuery(feed: 'latest'));
      expect(first.items, hasLength(35));
      final second = await s.search(SearchQuery(feed: 'latest'), cursor: first.next);
      expect(second.items.map((g) => g.id).toSet().intersection(first.items.map((g) => g.id).toSet()), isEmpty);

      final g = await s.detail(Gallery(source: s.id, id: '019c2544-d015-7b78-8e9f-d8c69c20bfeb', title: '', kind: 'series'));
      expect(g.title, 'Low Tide in Twilight');
      expect(g.chapters.length, greaterThan(20));
      final numbers = [for (final c in g.chapters) if (c.number != null) c.number!];
      expect(numbers.first, lessThan(numbers.last), reason: 'reading order');
      expect(g.tags.map((t) => t.key), containsAll(['type:manhwa', 'tag:full color']));
      expect(g.chapters.first.groups, isNotEmpty);
      expect(s.parseLink('https://kagane.moe/series/low-tide-in-twilight-019c2544-d015-7b78-8e9f-d8c69c20bfeb')?.id, '019c2544-d015-7b78-8e9f-d8c69c20bfeb');

      final chapter = await s.chapter(g, g.chapters.first.id);
      expect(chapter.pages, greaterThan(5));
      expect((await s.pageUrl(chapter, 0)).toString(), contains('/api/v2/books/page/'));
      await expectSourceImage(s, (await s.pageUrl(chapter, 0)).toString());
      await expectSourceImage(s, (await s.pageUrl(chapter, chapter.pages - 1)).toString());
      await expectSourceImage(s, g.thumb);
    }, timeout: const Timeout(Duration(minutes: 3)));

    test('search with genres and tags in and out, an author, adult only', () async {
      final r = await s.search(SearchQuery(text: 'low tide in twilight'));
      expect(r.items.map((g) => g.id), contains('019c2544-d015-7b78-8e9f-d8c69c20bfeb'));
      final rom = await s.search(SearchQuery(include: ['genre:romance', 'tag:full color'], exclude: ['genre:comedy']));
      expect(rom.items, hasLength(35));
      final adult = await s.search(SearchQuery(include: ['other:pornographic']));
      expect(adult.items.every((g) => g.tags.any((t) => t.key == 'other:pornographic')), isTrue);
      final all = await s.search(SearchQuery(feed: 'latest'));
      expect(all.items.map((g) => g.tags.map((t) => t.key)).expand((t) => t).toSet(), contains('rating:18+'), reason: 'every rating by default');
      final by = await s.search(SearchQuery(include: ['author:yoon ha-wol']));
      expect(by.items, isNotEmpty);
      expect((await s.suggest('roman')).map((t) => t.tag.key), contains('genre:romance'));
    }, timeout: const Timeout(Duration(minutes: 3)));
  });

  // Cloudflare checks every request: HON_MANGAFIRE_PASS (cf_clearance) and HON_CF_UA.
  final mangafirePass = Platform.environment['HON_MANGAFIRE_PASS'];
  group('MangaFire', skip: !live ? true : (mangafirePass == null || cfAgent == null ? 'needs HON_MANGAFIRE_PASS and HON_CF_UA' : false), () {
    late ExtensionSource s;
    setUpAll(() async {
      s = await install('mangafire.js');
      s.ext.addCookies('https://mangafire.to/', [{'name': 'cf_clearance', 'value': mangafirePass!, 'domain': 'mangafire.to', 'secure': true}]);
      s.ext.setAgent('mangafire.to', cfAgent!);
    });

    test('latest updates with a next page, a series with chapters and its pages', () async {
      final first = await s.search(SearchQuery(feed: 'latest'));
      expect(first.items, hasLength(50));
      final second = await s.search(SearchQuery(feed: 'latest'), cursor: first.next);
      expect(second.items.first.id, isNot(first.items.first.id));
      await expectImage(first.items.first.thumb);

      final g = await s.detail(Gallery(source: s.id, id: 'y8pnp', title: '', kind: 'series'));
      expect(g.title, 'Sweet Savior');
      expect(g.chapters.length, greaterThan(5));
      final numbers = [for (final c in g.chapters) if (c.number != null) c.number!];
      expect(numbers, orderedEquals([...numbers]..sort()), reason: 'reading order');
      expect(g.tags.map((t) => t.key), containsAll(['genre:romance', 'genre:josei', 'type:manhwa', 'rating:safe']));
      expect(s.parseLink('https://mangafire.to/title/y8pnp-sweet-savior')?.id, 'y8pnp');
      expect(s.parseLink('https://mangafire.to/manga/one-piecee.dkw')?.id, 'dkw');

      final chapter = await s.chapter(g, g.chapters.first.id);
      expect(chapter.pages, greaterThan(5));
      await expectSourceImage(s, (await s.pageUrl(chapter, 0)).toString());
      await expectSourceImage(s, (await s.pageUrl(chapter, chapter.pages - 1)).toString());
    }, timeout: const Timeout(Duration(minutes: 3)));

    test('search with words, genres in and out, a theme, an author, adult only', () async {
      final r = await s.search(SearchQuery(text: 'one piece'));
      expect(r.items.first.title.toLowerCase(), contains('one piece'));
      final rom = await s.search(SearchQuery(include: ['genre:romance', 'theme:reincarnation'], exclude: ['genre:comedy']));
      expect(rom.items, isNotEmpty);
      final by = await s.search(SearchQuery(include: ['author:oda eiichirou']));
      expect(by.items.map((g) => g.title.toLowerCase()).join(' '), contains('one piece'));
      final adult = await s.search(SearchQuery(include: ['rating:pornographic']));
      expect(adult.items, isNotEmpty);
      final g = await s.detail(adult.items.first);
      expect(g.tags.map((t) => t.key), contains('rating:pornographic'));
    }, timeout: const Timeout(Duration(minutes: 3)));
  });
}

// Offline: every built extension loads, passes Hon's checks and opens its own links.
import 'dart:io';

import 'package:extension_engine/extension_engine.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:hon/extensions/protocol.dart';
import 'package:hon/sources/source.dart';

void main() {
  final files = {for (final f in Directory('site').listSync().whereType<File>()) if (f.path.endsWith('.js')) f.uri.pathSegments.last: f};

  test('the site folder is built', () {
    expect(files.keys, containsAll(['nhentai.js', 'ehentai.js', 'exhentai.js', 'mangadex.js', 'comix.js', 'mangadot.js', 'weebcentral.js', 'mangaball.js', 'baetoon.js', 'webtoons.js', 'atsumaru.js', 'mangafire.js', 'olympus.js', 'manhwaweb.js', 'leercapitulo.js', 'inmanga.js', 'kumanga.js', 'shademanga.js', 'mangatv.js', 'manhwashot.js', 'lectormanga.js', 'heavenmanga.js', 'zonatmo.js', 'tmomanhwa.js']));
  });

  for (final (file, id, name, link, expected) in [
    ('nhentai.js', 'net.nhentai', 'nHentai', 'https://nhentai.net/g/177013/', '177013'),
    ('ehentai.js', 'org.e-hentai', 'E-Hentai', 'https://e-hentai.org/g/4375930/045c69beff/', '4375930/045c69beff'),
    ('exhentai.js', 'org.exhentai', 'ExHentai', 'https://exhentai.org/g/4375930/045c69beff/', '4375930/045c69beff'),
    ('mangadex.js', 'org.mangadex', 'MangaDex', 'https://mangadex.org/title/aa6c76f7-5f5f-46b6-a800-911145f81b9b/sono-bisque-doll',
        'aa6c76f7-5f5f-46b6-a800-911145f81b9b'),
    ('comix.js', 'to.comix', 'Comix', 'https://comix.li/title/5r8qz-trapped-on-a-remote-island-with-the-male-leads', '5r8qz'),
    ('mangadot.js', 'net.mangadot', 'MangaDot', 'https://mangadot.net/manga/47', '47'),
    ('weebcentral.js', 'com.weebcentral', 'Weeb Central', 'https://weebcentral.com/series/01J76XYC2K8QWFZZRYYCZMN6EF/witch-hat-atelier',
        '01J76XYC2K8QWFZZRYYCZMN6EF'),
    ('mangaball.js', 'net.mangaball', 'Manga Ball', 'https://mangaball.net/title-detail/68516a86702284f83417c943-childhood-friend-complex',
        '68516a86702284f83417c943'),
    ('baetoon.js', 'com.baetoon', 'BaeToon', 'https://baetoon.com/title-detail/solo-leveling-6788f4b1a7e2b3c4d5e6f708', '6788f4b1a7e2b3c4d5e6f708'),
    ('webtoons.js', 'com.webtoons', 'WEBTOONS', 'https://www.webtoons.com/en/action/the-primal-hunter/list?title_no=5970', '5970'),
    ('atsumaru.js', 'moe.atsu', 'Atsumaru', 'https://atsu.moe/manga/2VgNt', '2VgNt'),
    ('mangafire.js', 'to.mangafire', 'MangaFire', 'https://mangafire.to/title/y8pnp-sweet-savior', 'y8pnp'),
    ('olympus.js', 'com.olympusbiblioteca', 'Olympus Scanlation', 'https://olympusxyz.com/series/comic-20-225-2sabueso13424#743', '743'),
    ('manhwaweb.js', 'com.manhwaweb', 'ManhwaWeb', 'https://manhwaweb.com/manhwa/the_teachers_efforts_1721917381532',
        'the_teachers_efforts_1721917381532'),
    ('leercapitulo.js', 'co.leercapitulo', 'LeerCapitulo', 'https://www.leercapitulo.co/manga/0wdem0o1jg/level-up-alone/', '0wdem0o1jg'),
    ('inmanga.js', 'com.inmanga', 'InManga', 'https://inmanga.com/ver/manga/One-Piece/dfc7ecb5-e9b3-4aa5-a61b-a498993cd935',
        'dfc7ecb5-e9b3-4aa5-a61b-a498993cd935'),
    ('kumanga.js', 'com.kumanga', 'KuManga', 'https://www.kumanga.com/manga/13832/saikyou-no-uta', '13832'),
    ('shademanga.js', 'com.shademanga', 'ShadeManga', 'https://shademanga.com/serie/local/103500', '103500'),
    ('mangatv.js', 'net.mangatv', 'MangaTV', 'https://mangatv.net/manga/32703/solo-leveling', '32703'),
    ('manhwashot.js', 'lat.manhwashot', 'ManhwaShot', 'https://manhwashot.lat/manga/break-new-world/', 'break-new-world'),
    ('lectormanga.js', 'lat.lector-mangas', 'Lectormanga', 'https://lector-mangas.lat/comics/tokyo-ghoul-re', 'tokyo-ghoul-re'),
    ('heavenmanga.js', 'com.heavenmanga', 'HeavenManga', 'https://heavenmanga.com/manga/one-piece', 'one-piece'),
    ('zonatmo.js', 'to.zonatmo', 'Zonatmo.to', 'https://zonatmo.to/manga/solo-leveling', 'solo-leveling'),
    ('mangapill.js', 'com.mangapill', 'MangaPill', 'https://mangapill.com/manga/7529/kagurabachi', '7529'),
    ('mangabuddy.js', 'io.mangak', 'MangaBuddy', 'https://mangak.io/titles/VYPXzEYz-solo-leveling', 'VYPXzEYz'),
    ('mangahere.js', 'cc.mangahere', 'MangaHere', 'https://www.mangahere.cc/manga/fairy_tail/', 'fairy_tail'),
    ('mangatown.js', 'com.mangatown', 'MangaTown', 'https://www.mangatown.com/manga/fairy_tail/', 'fairy_tail'),
    ('mangago.js', 'me.mangago', 'Mangago', 'https://www.mangago.me/read-manga/here_u_are/', 'here_u_are'),
    ('manhuatop.js', 'org.manhuatop', 'ManhuaTop', 'https://manhuatop.org/manhua/solo-leveling/', 'solo-leveling'),
    ('tmomanhwa.js', 'com.tmomanhwa', 'TmoManhwa', 'https://tmomanhwa.com/manhwa/termine-con-mi-esposo-ahora-ire-a-hacer-dinero/',
        'termine-con-mi-esposo-ahora-ire-a-hacer-dinero'),
  ]) {
    test(file, () async {
      final m = checkHonManifest(await Extension.readManifest(await files[file]!.readAsString()));
      expect(m['id'], id);
      expect(m['name'], name);
      expect(LinkPatterns(m).idFor(link), expected);
    });
  }

  test('a rate limit that holds Hon\'s page images too has a link to where the site says so', () {
    final sources = [
      for (final d in ['src', 'src/themes'])
        for (final f in Directory(d).listSync().whereType<File>())
          if (f.path.endsWith('.js')) f,
    ];
    final unsourced = <String>[];
    for (final f in sources) {
      final lines = f.readAsLinesSync();
      for (final (i, line) in lines.indexed) {
        if (!RegExp(r'\bimages:\s*true\b').hasMatch(line)) continue;
        final near = [line, if (i > 0) lines[i - 1]].join('\n');
        if (!RegExp(r'//.*https?://').hasMatch(near)) unsourced.add('${f.path}:${i + 1}');
      }
    }
    expect(unsourced, isEmpty);
  });

  test('Spanish sites: other links they open', () async {
    Future<LinkPatterns> links(String file) async =>
        LinkPatterns(checkHonManifest(await Extension.readManifest(await files[file]!.readAsString())));
    // A link from Olympus itself has only the slug, which item() looks up.
    expect((await links('olympus.js')).idFor('https://olympusbiblioteca.com/series/comic-20-225-2sabueso13424'), '20-225-2sabueso13424');
    expect((await links('leercapitulo.js')).idFor('https://www.leercapitulo.co/leer/0wdem0o1jg/level-up-alone/183.5/'), '0wdem0o1jg');
    expect((await links('manhwaweb.js')).idFor('https://manhwaweb.com/manga/ldlive_1781589982404'), 'ldlive_1781589982404');
    expect((await links('shademanga.js')).idFor('https://shademanga.com/adultos/manga/o/1753486388'), 'o1753486388');
    expect((await links('kumanga.js')).idFor('https://www.kumanga.com/mangalist?page=2'), isNull);
    // A chapter link opens its series.
    expect((await links('manhwashot.js')).idFor('https://manhwashot.lat/manga/break-new-world/capitulo-1/'), 'break-new-world');
    expect((await links('manhwashot.js')).idFor('https://manhwashox.org/manga/break-new-world/'), 'break-new-world');
    expect((await links('tmomanhwa.js')).idFor('https://tmomanhwa.com/manhwa/abc/capitulo-136/'), 'abc');
    expect((await links('zonatmo.js')).idFor('https://otakuteca.net/manga/solo-leveling/solo-leveling-capitulo-199'), 'solo-leveling');
    // HeavenManga's reader lives under /manga/ver/<chapter id>, which isn't a series.
    expect((await links('heavenmanga.js')).idFor('https://heavenmanga.com/manga/ver/662990'), isNull);
  });

  test('only sites that are all adult say so', () async {
    final adults = {
      for (final MapEntry(:key, :value) in files.entries)
        if ((await Extension.readManifest(await value.readAsString()))['adult'] == true) key,
    };
    expect(adults, hasLength(44));
    expect(adults, containsAll(['nhentai.js', 'ehentai.js', 'exhentai.js', 'hentaiforce.js', 'hentai20ink.js']));
    for (final mixed in ['mangadex.js', 'shademanga.js', 'tmomanhwa.js', 'comix.js']) {
      expect(files.keys, contains(mixed));
      expect(adults, isNot(contains(mixed)), reason: 'it has other things too');
    }
  });

  test('ShadeManga leaves nothing out unless the user does', () async {
    final m = checkHonManifest(await Extension.readManifest(await files['shademanga.js']!.readAsString()));
    final filters = {for (final f in m['filters'] as List) SearchFilter.parse(f)!.key: SearchFilter.parse(f)!};
    expect(filters['catalog']!.fallback, 'all');
  });

  test('E-Hentai and ExHentai search filters', () async {
    for (final file in ['ehentai.js', 'exhentai.js']) {
      final m = checkHonManifest(await Extension.readManifest(await files[file]!.readAsString()));
      final filters = {for (final f in m['filters'] as List) SearchFilter.parse(f)!.key: SearchFilter.parse(f)!};
      expect(filters.keys, ['categories', 'minRating', 'expunged', 'torrent', 'ignoreFilters']);
      expect(filters['categories']!.fallback, hasLength(10), reason: 'every category by default, like the site');
      expect(filters['minRating']!.fallback, '0');
      final settings = [for (final s in m['settings'] as List) (s as Map)['key']];
      expect(settings, ['skipWarnings', 'favoriteFolder']);
      expect(m['alsoOn'], [file == 'ehentai.js' ? 'org.exhentai' : 'org.e-hentai'], reason: 'one gallery database');
    }
  });

  test('MangaDex leaves nothing out unless the user does', () async {
    final m = checkHonManifest(await Extension.readManifest(await files['mangadex.js']!.readAsString()));
    final filters = {for (final f in m['filters'] as List) SearchFilter.parse(f)!.key: SearchFilter.parse(f)!};
    expect(filters['ratings']!.fallback, ['safe', 'suggestive', 'erotica', 'pornographic']);
    for (final k in ['status', 'demographic', 'original']) {
      expect(filters[k]!.fallback, isEmpty, reason: k);
    }
    expect(filters['translated']!.fallback, false);
    expect([for (final s in m['settings'] as List) (s as Map)['key']], ['languages', 'dataSaver', 'external', 'userAgent']);
  });

  test('Comix leaves nothing out unless the user does', () async {
    final m = checkHonManifest(await Extension.readManifest(await files['comix.js']!.readAsString()));
    final filters = {for (final f in m['filters'] as List) SearchFilter.parse(f)!.key: SearchFilter.parse(f)!};
    expect(filters['ratings']!.fallback, ['safe', 'suggestive', 'erotica', 'pornographic']);
    for (final k in ['types', 'status']) {
      expect(filters[k]!.fallback, isEmpty, reason: k);
    }
    expect([for (final s in m['settings'] as List) (s as Map)['key']], ['mirror', 'deduplicate']);
    expect([for (final s in m['settings'] as List) if ((s as Map)['key'] == 'deduplicate') s['default']], [false]);
    final links = LinkPatterns(m);
    expect(links.idFor('https://comix.ws/title/e1wlg-the-scandal-maker-has-returned/12-chapter-3'), 'e1wlg');
    expect(links.idFor('https://comix.to/browse'), isNull);
    expect(links.idFor('https://comix.to/title/e1wlg-old-link'), 'e1wlg');
    expect([for (final h in m['hosts'] as List) h], ['comix.ws', 'comix.li', 'comix.st']);
  });

  test('MangaDot leaves nothing out unless the user does, and says it checks browsers', () async {
    final m = checkHonManifest(await Extension.readManifest(await files['mangadot.js']!.readAsString()));
    final filters = {for (final f in m['filters'] as List) SearchFilter.parse(f)!.key: SearchFilter.parse(f)!};
    expect(filters['ratings']!.fallback, ['safe', 'suggestive', 'erotica', 'pornographic']);
    expect(filters['status']!.fallback, '');
    expect(filters['origin']!.fallback, isEmpty);
    expect(filters['longstrip']!.fallback, false);
    expect([for (final s in m['settings'] as List) ((s as Map)['key'], s['default'])], [('languages', ''), ('deduplicate', false)]);
    expect(m['browserCheck'], isTrue);
    final links = LinkPatterns(m);
    expect(links.idFor('https://mangadot.net/series/47/overgeared'), '47');
    expect(links.idFor('https://mangadot.net/chapter/3264199?source=user'), isNull);
  });

  test("E-Hentai and ExHentai don't open each other's links", () async {
    final eh = LinkPatterns(await Extension.readManifest(await files['ehentai.js']!.readAsString()));
    final ex = LinkPatterns(await Extension.readManifest(await files['exhentai.js']!.readAsString()));
    expect(eh.idFor('https://exhentai.org/g/1/0123456789/'), isNull);
    expect(ex.idFor('https://e-hentai.org/g/1/0123456789/'), isNull);
  });
}

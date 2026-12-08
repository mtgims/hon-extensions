// Offline: the site folder, signed with a throwaway key, installs through Hon as a repo.
import 'dart:io';

import 'package:flutter_test/flutter_test.dart';
import 'package:hon/core/app.dart';
import 'package:hon/core/secrets.dart';

void main() {
  test('the signed repo installs every extension', () async {
    final d = await Directory.systemTemp.createTemp('hon-repo');
    addTearDown(() => d.delete(recursive: true));
    final site = Directory('${d.path}/site')..createSync();
    for (final f in Directory('site').listSync().whereType<File>().where((f) => f.path.endsWith('.js'))) {
      f.copySync('${site.path}/${f.uri.pathSegments.last}');
    }
    final engine = Directory('../hon/packages/extension_engine').absolute.path;
    Future<void> repo(List<String> args) async {
      final r = await Process.run('dart', ['run', 'extension_engine:repo', ...args], workingDirectory: engine);
      expect(r.exitCode, 0, reason: '${r.stdout}${r.stderr}');
    }

    await repo(['keygen', '${d.path}/key.txt']);
    await repo(['build', site.path, '--key', '${d.path}/key.txt', '--name', 'Hon extensions']);

    final app = await App.create(dataDir: '${d.path}/data', libraryDir: '${d.path}/lib', secrets: Secrets(null), persist: false);
    final r = await app.extensions.preview(site.uri.toString());
    expect(r.name, 'Hon extensions');
    expect(r.keys, hasLength(1));
    expect(r.extensions.map((e) => e.id), unorderedEquals(['net.nhentai', 'org.e-hentai', 'org.exhentai', 'org.mangadex', 'to.comix', 'net.mangadot', 'com.weebcentral', 'net.mangaball', 'com.webtoonclub', 'com.baetoon', 'com.webtoons', 'moe.atsu', 'moe.kagane', 'to.mangafire', 'com.olympusbiblioteca', 'com.manhwaweb', 'co.leercapitulo', 'com.inmanga', 'com.kumanga', 'com.shademanga', 'net.mangatv', 'lat.manhwashot', 'lat.lector-mangas', 'com.heavenmanga', 'to.zonatmo', 'com.tmomanhwa']));
    app.extensions.addRepo(r);
    for (final e in r.extensions) {
      await app.extensions.install(e, r);
    }
    expect(app.sources.keys, unorderedEquals(['net.nhentai', 'org.e-hentai', 'org.exhentai', 'org.mangadex', 'to.comix', 'net.mangadot', 'com.weebcentral', 'net.mangaball', 'com.webtoonclub', 'com.baetoon', 'com.webtoons', 'moe.atsu', 'moe.kagane', 'to.mangafire', 'com.olympusbiblioteca', 'com.manhwaweb', 'co.leercapitulo', 'com.inmanga', 'com.kumanga', 'com.shademanga', 'net.mangatv', 'lat.manhwashot', 'lat.lector-mangas', 'com.heavenmanga', 'to.zonatmo', 'com.tmomanhwa']));
    expect(await app.extensions.updates(), isEmpty);
  }, timeout: const Timeout(Duration(minutes: 3)));
}

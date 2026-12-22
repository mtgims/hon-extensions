// Offline: Comix's request signing and answer unmasking, against values made with Python's
// hashlib, hmac and zlib (an HMAC-SHA256 key's pad states stand in for the site's key).
import 'dart:convert';
import 'dart:io';

import 'package:extension_engine/extension_engine.dart';
import 'package:flutter_test/flutter_test.dart';

const _material = 'DhpuYCIPHGntywc3lohASrQi528d/bhOsrEvP4TFe1vqLNxUqHapdkWbvS+smpZ8kCxh4u7hwTI1QWAaXv+wQwMKERgfJi00O0JJUFdeZWxzeoGIj5adpKuyucDHztXc4+rx+P8GDRQbIikwNz5FTFNaYWhvdn2Ei5KZoKeutbzDytHY3+bt9PsCCRAXHiUsMzpBSE9WXWRrcnmAh46VnKOqsbi/xs3U2+Lp8Pf+BQwTGiEoLzY9REtSWWBnbnV8g4qRmJ+mrbS7wsnQ197l7PP6AQgPFh0kKzI5QEdOVVxjanF4f4aNlJuiqbC3vsXM09rh6O/2/QQLEhkgJy41PENKUVhfZm10e4KJkJeepayzusHIz9bd5Ovy+QAHDhUcIyoxOD9GTVRbYmlwd36FjJOaoaivtr3Ey9LZ4Ofu9fwDChEYHyYtNDtCSVBXXmVsc3qBiI+WnaSrsrnAx87V3OPq8fj/Bg0UGyIpMDc+RUxTWmFob3Z9hIuSmaCnrrW8w8rR2N/m7fT7AgkQFx4lLDM6QUhPVl1ka3J5gIeOlZyjqrG4v8bN1Nvi6fD3/gUMExohKC82PURLUllgZ251fIOKkZifpq20u8LJ0Nfe5ezz+gEIDxYdJCsyOUBHTlVcY2pxeH+GjZSboqmwt77FzNPa4ejv9v0ECxIZICcuNTxDSlFYX2ZtdHuCiZCXnqWss7rByM/W3eTr8vkABw4VHCMqMTg/Rk1UW2JpcHd+hYyTmqGor7a9xMvS2eDn7vX8AwoRGB8mLTQ7QklQV15lbHN6gYiPlp2kq7K5wMfO1dzj6vH4/wYNFBsiKTA3PkVMU1phaG92fYSLkpmgp661vMPK0djf5u30+wIJEBceJSwzOkFIT1ZdZGtyeYCHjpWco6qxuL/GzdTb4unw9/4FDBMaISgvNj1ES1JZYGdudXyDipGYn6attLvCydDX3uXs8/oBCA8WHSQrMjlAR05VXGNqcXh/ho2Um6KpsLe+xczT2uHo7/b9BAsSGSAnLjU8Q0pRWF9mbXR7gomQl56lrLO6wcjP1t3k6/L5AAcOFRwjKjE4P0ZNVFtiaXB3foWMk5qhqK+2vcTL0tng5+71/AMKERgfJi00O0JJUFdeZWxzeoGIj5adpKuyucDHztXc4+rx+P8GDRQbIikwNz5FTFNaYWhvdn2Ei5KZoKeutbzDytHY3+bt9PsCCRAXHiUsMzpBSE9WXWRrcnmAh46VnKOqsbi/xs3U2+Lp8Pf+BQwTGiEoLzY9REtSWWBnbnV8g4qRmJ+mrbS7wsnQ197l7PP6AQgPFh0kKzI5QEdOVVxjanF4f4aNlJuiqbC3vsXM09rh6O/2/QQLEhkgJy41PENKUVhfZm10e4KJkJeepayzusHIz9bd5Ovy+QAHDhUcIyoxOD9GTVRbYmlwd36FjJOaoaivtr3Ey9LZ4Ofu9fw=';

void main() {
  late Extension e;
  setUpAll(() async {
    final code = '${await File('site/comix.js').readAsString()}\n'
        'extension.internal = function (name, args) { return comixInternals[name].apply(null, args); };';
    e = Extension(code: code, manifest: await Extension.readManifest(code), cache: ExtensionCache());
  });
  tearDownAll(() => e.dispose());
  Future<Object?> run(String name, List<Object?> args) => e.call('internal', [name, args]);

  final material = base64.decode(_material).toList();

  test('the signed form of a request: sorted, arrays numbered, the signature left out', () async {
    expect(
        await run('canonical', [
          '/manga',
          [
            ['page', '1'], ['order[score]', 'desc'], ['content_rating[]', 'safe'], ['keyword', 'one piece ✓'],
            ['content_rating[]', 'erotica'], ['limit', '28'], ['_', 'old'],
          ],
        ]),
        '/manga?content_rating[0]=safe&content_rating[1]=erotica&keyword=one piece ✓&limit=28&order[score]=desc&page=1');
    expect(await run('canonical', ['/manga/abc', <Object>[]]), '/manga/abc');
  });

  test('signing is HMAC-SHA256 from the key\'s pad states, cut to 12 bytes', () async {
    final key = {
      'kid': 'k1',
      'inner': await run('words', [material, 0]),
      'outer': await run('words', [material, 32]),
      'mask': material.sublist(64),
      'build': 'x',
    };
    expect(
        await run('sign', [
          key,
          '/manga',
          [
            ['order[score]', 'desc'], ['content_rating[]', 'safe'], ['content_rating[]', 'erotica'],
            ['keyword', 'one piece ✓'], ['page', '1'], ['limit', '28'],
          ],
        ]),
        'k1~qmxLcs2mbWz9Hu7G');
  });

  test("the key's holders inside the site's module are handed to globalThis", () async {
    // The start of the site's key script, and where it keeps the key.
    const code = 'const vmww="undefined"!=typeof globalThis?globalThis:void 0,vmw7_32cc4e={"__proto__":null},'
        '_\$26DE8C={"_\$43CdOH":void 0};var f={"kid":"2nx","material":e},{}=(vmw7_32cc4e.f=f,0);export{Q as i};';
    expect(await run('exposeHolders', [code]), '\n;globalThis.__honHolder0=vmw7_32cc4e;');
    expect(await run('exposeHolders', ['export{Q as i};']), '');
  });

  test('answers are unmasked from their rotation and inflated', () async {
    final enc = base64.decode('EjTEIFfOprxUifYcH+oJBYdqjZw5xbCjO6VPt5M6Mw==').toList();
    expect(await run('unmask', [{'mask': material.sublist(64)}, enc]), '{"result":{"ok":"√ yes"}}');
  });

  test('links and dates', () async {
    expect(await run('resolve', ['secure-a.js', 'https://comix.to/assets/build/x/dist/main-a.js']), 'https://comix.to/assets/build/x/dist/secure-a.js');
    expect(await run('resolve', ['/images/c.jpg', 'https://comix.to/']), 'https://comix.to/images/c.jpg');
    expect(await run('resolve', ['./secure-a.js', 'https://comix.to/d/main.js?v=1']), 'https://comix.to/d/secure-a.js');
    expect(await run('pathOf', ['https://comix.to/@waf/challenge?r=/x']), '/@waf/challenge');
    final day = await run('ago', ['3d ago']) as num;
    expect(DateTime.now().difference(DateTime.fromMillisecondsSinceEpoch(day.toInt())).inHours, inInclusiveRange(71, 73));
    expect(await run('ago', ['soon']), isNull);
  });

  group('the site\'s key', () {
    final key = {'kid': 'k1', 'inner': <int>[1], 'outer': <int>[2], 'mask': <int>[3], 'build': 'b'};
    Future<Extension> started(MemoryStorage storage) async {
      final code = '${await File('site/comix.js').readAsString()}\n'
          'extension.internal = function (name, args) { return comixInternals[name].apply(null, args); };';
      // A new cache, as after a restart of the app; no web page to read a key from.
      final x = Extension(code: code, manifest: await Extension.readManifest(code), cache: ExtensionCache(), storage: storage);
      addTearDown(x.dispose);
      return x;
    }

    test('a key read today is used again after a restart, without the hidden page', () async {
      final storage = MemoryStorage();
      final until = DateTime.now().add(const Duration(hours: 5)).millisecondsSinceEpoch;
      await storage.write('to.comix', {'key:https://comix.ws': {'key': key, 'until': until}});
      final x = await started(storage);
      expect(await x.call('internal', ['siteKey', []]), key);
    });

    test('a forgotten key is gone from the disk too', () async {
      final storage = MemoryStorage();
      final until = DateTime.now().add(const Duration(hours: 5)).millisecondsSinceEpoch;
      await storage.write('to.comix', {'key:https://comix.ws': {'key': key, 'until': until}});
      final x = await started(storage);
      await x.call('internal', ['forgetKey', []]);
      expect(await storage.read('to.comix'), isEmpty);
    });
  });

  test('one copy per chapter: official, then the official group, votes, newest', () async {
    Map<String, Object?> c(String id, num n, {bool official = false, int? group, int votes = 0}) =>
        {'id': id, 'number': n, 'official': official, 'groupId': group, 'votes': votes};
    final kept = await run('deduplicate', [
      [c('1', 1, votes: 5), c('2', 1, official: true), c('3', 2, votes: 1), c('4', 2, group: 10702), c('5', 3, votes: 2), c('6', 3, votes: 2)],
    ]) as List;
    expect([for (final k in kept) (k as Map)['id']], ['2', '4', '6']);
  });
}

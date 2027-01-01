import 'dart:convert';
import 'dart:io';
import 'dart:math';
import 'dart:typed_data';

import 'package:extension_engine/extension_engine.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:pointycastle/export.dart';

import 'checkup_run.dart';
import 'support/made_up_site.dart';

const _api = 'api.nexusscanlation.com/api/v1';

String _b64(List<int> b) => base64Url.encode(b).replaceAll('=', '');
Uint8List _hkdf(List<int> secret, List<int> salt, String info) =>
    (HKDFKeyDerivator(SHA256Digest())..init(HkdfParameters(Uint8List.fromList(secret), 28, Uint8List.fromList(salt), utf8.encode(info)))).process(Uint8List(0));

/// The site's side of a chapter: what [secrets] become for the reader's key, by pointycastle.
String _wrapped(String readersKey, String chapter, Object secrets) {
  final curve = ECCurve_secp256r1();
  final random = FortunaRandom()..seed(KeyParameter(Uint8List.fromList([for (var i = 0; i < 32; i++) Random.secure().nextInt(256)])));
  final pair = (ECKeyGenerator()..init(ParametersWithRandom(ECKeyGeneratorParameters(curve), random))).generateKeyPair();
  final reader = base64Url.decode(base64Url.normalize(readersKey));
  final shared = (ECDHBasicAgreement()..init(pair.privateKey as ECPrivateKey)).calculateAgreement(ECPublicKey(curve.curve.decodePoint(reader), curve));
  final mine = (pair.publicKey as ECPublicKey).Q!.getEncoded(false);
  final secret = [for (final x in RegExp('..').allMatches(shared.toRadixString(16).padLeft(64, '0'))) int.parse(x[0]!, radix: 16)];
  final keys = _hkdf(secret, [...mine, ...reader], 'nexus:lector:v2:$chapter');
  final gcm = GCMBlockCipher(AESEngine())..init(true, AEADParameters(KeyParameter(keys.sublist(0, 16)), 128, keys.sublist(16), Uint8List(0)));
  return _b64([...gcm.process(utf8.encode(jsonEncode(secrets))), ...mine]);
}

class _Site extends MadeUpSite {
  _Site(super.pages);
  @override
  Future<TransportResponse> send(String method, Uri uri, Map<String, String> headers, List<int>? body, Duration timeout) {
    final sent = headers.map((k, v) => MapEntry(k.toLowerCase(), v));
    final key = sent['accept-language'] == null ? null : sent['x-rs'];
    if ('${uri.host}${uri.path}' != '$_api/series/luna/capitulos/capitulo-1' || key == null) return super.send(method, uri, headers, body, timeout);
    return MadeUpSite({
      '${uri.host}${uri.path}': {
        'data': {
          'id': 'c1',
          'paginas': [
            {'url': 'https://cdn.nexusscanlation.com/2.webp', 'orden': 2, 'w': 721, 'h': 1000, 'sc': {'c': 2, 'r': 3, 'v': 2}, 'e': null},
            {'url': 'https://cdn.nexusscanlation.com/1.webp', 'orden': 1, 'w': 720, 'h': 13925, 'sc': null, 'e': 1},
          ],
          'r': _wrapped(key, 'c1', {'k': {'1': _b64(List.generate(16, (i) => i))}, 's': {'2': 123456789}}),
        },
      },
    }).send(method, uri, headers, body, timeout);
  }
}

/// Refuses a chapter, naming the key it was asked with: an extension runs in an isolate of its own.
class _SaysTheKey extends MadeUpSite {
  _SaysTheKey() : super({});
  @override
  Future<TransportResponse> send(String method, Uri uri, Map<String, String> headers, List<int>? body, Duration timeout) async =>
      TransportResponse(403, const {}, Stream.value(utf8.encode(jsonEncode({'message': 'key ${headers.map((k, v) => MapEntry(k.toLowerCase(), v))['x-rs']}'}))));
}

Future<Extension> _onSite(Map<String, Object> pages) => onSite('nexusscanlation', pages, site: _Site(pages));

void main() {
  test('a replay asks for a chapter with the key its recording was made with', () async {
    final code = withSteadyRandom(await File('site/nexusscanlation.js').readAsString());
    final keys = <String>[];
    for (var i = 0; i < 2; i++) {
      final e = Extension(code: code, manifest: await Extension.readManifest(code), cache: ExtensionCache(), net: const NetConfig(platform: _SaysTheKey.new));
      addTearDown(e.dispose);
      await e.call('pages', [{'id': 'luna', 'chapter': 'capitulo-1'}]).then((_) {}, onError: (Object x) => keys.add('$x'));
    }
    expect(keys, [matches(RegExp(r'key [\w-]{87}\b')), keys.first]);
  });

  test('Nexus Scanlation unwraps the keys of its pages, and puts the tiles back', () async {
    for (var i = 0; i < 3; i++) {
      final e = await _onSite({});
      final pages = await e.call('pages', [{'id': 'luna', 'chapter': 'capitulo-1'}]) as List;
      expect(pages.first, {
        'url': 'https://cdn.nexusscanlation.com/1.webp', 'headers': {'Referer': 'https://nexusscanlation.com/'},
        'width': 720, 'height': 13925, 'seal': {'aes128gcm': '000102030405060708090a0b0c0d0e0f'},
      });
      final shuffled = pages.last as Map;
      // The site cuts the column and the row that don't fill a tile.
      expect([shuffled['width'], shuffled['height'], shuffled['seal']], [720, 999, null]);
      final plan = await e.call('unscramble', [{'scramble': shuffled['scramble'], 'width': 721, 'height': 1000, 'url': ''}]) as Map;
      expect([plan['width'], plan['height']], [720, 999]);
      expect(plan['pieces'], [[0, 0, 360, 333, 360, 666, 2], [360, 0, 360, 333, 0, 333, 3], [0, 333, 360, 333, 0, 0, 1], [360, 333, 360, 333, 360, 333, 0], [0, 666, 360, 333, 0, 666, 0], [360, 666, 360, 333, 360, 0, 1]]);
    }
  });

  test('Nexus Scanlation lists what can be read, and marks the chapters it sells', () async {
    const luna = {'slug': 'luna', 'titulo': 'Luna', 'tipo': 'manhwa', 'estado': 'en_emision', 'clasificacion': '+18', 'portada_url': 'https://cdn.nexusscanlation.com/luna.jpg'};
    final e = await _onSite({
      '$_api/public/landing': {'latest_updates': [for (final n in [2, 1]) {'serie_slug': 'luna', 'serie_titulo': 'Luna', 'tipo': 'manhwa', 'portada_url': '', 'cap_numero': n}]},
      '$_api/catalog/genres?has_series=true': {'data': [{'slug': 'ciencia-ficcion', 'nombre': 'Ciencia ficción'}]},
      '$_api/catalog?page=1&orden=popular&tipo=manhwa&genero=ciencia-ficcion': {'data': [luna, {...luna, 'slug': 'letras', 'tipo': 'novel'}], 'meta': {'has_next': true}},
      '$_api/series/luna': {
        'data': {
          'serie': {...luna, 'titulos_alt': ['Moon'], 'generos': [{'nombre': 'Drama'}], 'autores': [{'nombre': 'Ana Paz', 'rol': 'ambos'}], 'grupo_nombre': 'Nexus', 'descripcion': 'Una historia.'},
          'capitulos': [
            {'slug': 'capitulo-2', 'numero': 2, 'titulo': 'Final', 'es_premium': true, 'published_at': '2026-12-02T10:00:00Z', 'total_paginas': 9},
            {'slug': 'capitulo-1', 'numero': 1, 'titulo': '', 'es_premium': false, 'published_at': '2026-12-01T10:00:00Z', 'total_paginas': 8},
          ],
        },
      },
    });
    Future<Map> search(Map<String, Object?> q) async => await e.call('search', [
          {'text': '', 'include': <String>[], 'exclude': <String>[], 'sort': '', 'feed': '', 'filters': <String, Object?>{}, ...q},
          null,
        ]) as Map;
    expect([for (final i in (await search({'feed': 'latest'}))['items'] as List) (i as Map)['id']], ['luna']);
    final found = await search({'include': ['genre:ciencia ficción'], 'filters': {'tipo': 'manhwa'}});
    expect([for (final i in found['items'] as List) (i as Map)['id']], ['luna']);
    expect(found['next'], 2);
    expect(() => search({'include': ['genre:nada']}), throwsA(anything));

    final item = await e.call('item', ['luna']) as Map;
    expect(chaptersOf(item, 'title'), ['Capítulo 1', 'Locked: Capítulo 2: Final']);
    expect(chaptersOf(item, 'pages'), [8, 9]);
    expect(item['tags'], unorderedEquals(['genre:drama', 'type:manhwa', 'rating:+18', 'status:en emision', 'author:ana paz', 'artist:ana paz']));
    expect(item['altTitles'], ['Moon']);
  });
}

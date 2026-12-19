// Offline: MangaFire's request signing and answer decoding. The first signature is the one the
// site's own script made in a browser with these keys (read on 2026-12-19; they change daily); the
// rest were made with WebCrypto in Deno.
import 'dart:convert';
import 'dart:io';

import 'package:extension_engine/extension_engine.dart';
import 'package:flutter_test/flutter_test.dart';

const _keys = {
  'prefix': '2z2',
  'sign': 'c5d8326194861d57d9ac8c84685f71541bd11aaa554a9ce905c8a624df0f8af6',
  'data': '6f79c12352ae8a045b0d675c56f84e7e76a087d56fea1e4f8ac1179fc8e1c635',
};

void main() {
  late Extension e;
  setUpAll(() async {
    final code = '${await File('site/mangafire.js').readAsString()}\n'
        'extension.internal = function (name, args) { return mangafireInternals[name].apply(null, args); };\n'
        'extension.decodeList = function (keys, list) { return mangafireInternals.decode(keys, new Uint8Array(list)); };';
    e = Extension(code: code, manifest: await Extension.readManifest(code), cache: ExtensionCache());
  });
  tearDownAll(() => e.dispose());
  Future<Object?> run(String name, List<Object?> args) => e.call('internal', [name, args]);

  test('the signature matches the site script\'s own for the same keys and period', () async {
    final period = int.parse('1s7ub', radix: 36);
    expect(await run('vrf', [_keys, '/api/v2/me', period * 600000 + 123456]), '2z2.1s7ub.4cGvFWKI0aDvAuVL');
  });

  test('a query is signed as it is sent, escaped', () async {
    final target = '/api/v2/titles?${await run('queryOf', [
      [
        ['languages[]', 'en'], ['keyword', 'one piece ✓'], ['page', 1],
      ],
    ])}';
    expect(target, '/api/v2/titles?languages%5B%5D=en&keyword=one%20piece%20%E2%9C%93&page=1');
    expect(await run('vrf', [_keys, target, 1797700000000]), '2z2.1s7uu.X0Nm76Kh0ibkygbw');
  });

  test('answers are AES-GCM after a 12-byte IV, over raw deflate', () async {
    const sent = 'AQIDBAUGBwgJCgsMSLLBxkbcD8Qarqw3WusvrCuf1c6TN+ZhzX2xWUFTyl1/mQVgSU596pcphgq07PsBD350ntwozMrPcU/9';
    expect(await e.call('decodeList', [_keys, base64.decode(sent).toList()]), '{"data":[{"id":"x","title":"√ yes"}]}');
  });
}


// For live tests on Linux, where Hon has no web view: host.browser.run in headless Chromium,
// through its DevTools protocol. The page's own address is answered with run.html, as
// Android's loadDataWithBaseURL does; everything else loads from the network.
import 'dart:async';
import 'dart:convert';
import 'dart:io';

import 'package:extension_engine/extension_engine.dart' show BrowserCheckPass, BrowserRun;

String? chromium() {
  for (final p in ['/usr/bin/chromium', '/usr/bin/chromium-browser', '/usr/bin/google-chrome']) {
    if (File(p).existsSync()) return p;
  }
  return null;
}

Future<String?> chromiumRun(BrowserRun run) async {
  final profile = await Directory.systemTemp.createTemp('hon-chromium');
  final proc = await Process.start(chromium()!, [
    '--headless=new',
    '--remote-debugging-port=0',
    '--user-data-dir=${profile.path}',
    '--no-first-run',
    '--no-default-browser-check',
    'about:blank',
  ]);
  try {
    final ws = await proc.stderr
        .transform(utf8.decoder)
        .transform(const LineSplitter())
        .map((l) => RegExp(r'DevTools listening on (ws://\S+)').firstMatch(l)?.group(1))
        .firstWhere((u) => u != null)
        .timeout(const Duration(seconds: 20));
    final cdp = await _Cdp.connect(ws!);
    try {
      final target = await cdp.send('Target.createTarget', {'url': 'about:blank'});
      final attached = await cdp.send('Target.attachToTarget', {'targetId': target['targetId'], 'flatten': true});
      final session = attached['sessionId'] as String;
      final page = run.url.toString();
      cdp.on('Fetch.requestPaused', session, (p) {
        final req = p['request'] as Map;
        if (run.html != null && req['url'] == page) {
          cdp.fire('Fetch.fulfillRequest', {
            'requestId': p['requestId'],
            'responseCode': 200,
            'responseHeaders': [
              {'name': 'Content-Type', 'value': 'text/html; charset=utf-8'},
            ],
            'body': base64.encode(utf8.encode(run.html!)),
          }, session);
        } else {
          cdp.fire('Fetch.continueRequest', {'requestId': p['requestId']}, session);
        }
      });
      await cdp.send('Fetch.enable', {
        'patterns': [
          {'urlPattern': '*', 'requestStage': 'Request'},
        ],
      }, session);
      await cdp.send('Page.enable', {}, session);
      await cdp.send('Page.navigate', {'url': page}, session);
      final js = '(function(){try{var v=(${run.expression});'
          'return v===undefined||v===null?null:JSON.stringify(v);}catch(e){return null;}})()';
      final until = DateTime.now().add(run.timeout);
      while (DateTime.now().isBefore(until)) {
        await Future<void>.delayed(const Duration(milliseconds: 250));
        final r = await cdp.send('Runtime.evaluate', {'expression': js, 'returnByValue': true}, session);
        final v = (r['result'] as Map?)?['value'];
        if (v is String) return v;
      }
      return null;
    } finally {
      await cdp.close();
    }
  } finally {
    proc.kill();
    await proc.exitCode.timeout(const Duration(seconds: 5), onTimeout: () => -1);
    await profile.delete(recursive: true).catchError((_) => profile);
  }
}

/// A site's own check, in a Chromium window for a person to pass (HON_CHECK=1 only: it opens a
/// window). Gives the named cookies and Chromium's User-Agent once one of them is set.
Future<BrowserCheckPass?> chromiumCheck(Uri url, List<String> names) async {
  final profile = await Directory.systemTemp.createTemp('hon-chromium');
  final proc = await Process.start(chromium()!, [
    '--remote-debugging-port=0',
    '--user-data-dir=${profile.path}',
    '--no-first-run',
    '--no-default-browser-check',
    '--new-window',
    url.toString(),
  ]);
  try {
    final ws = await proc.stderr
        .transform(utf8.decoder)
        .transform(const LineSplitter())
        .map((l) => RegExp(r'DevTools listening on (ws://\S+)').firstMatch(l)?.group(1))
        .firstWhere((u) => u != null)
        .timeout(const Duration(seconds: 20));
    final cdp = await _Cdp.connect(ws!);
    try {
      final agent = (await cdp.send('Browser.getVersion', {}))['userAgent'] as String;
      final wanted = names.isEmpty ? const ['cf_clearance'] : names;
      final until = DateTime.now().add(const Duration(minutes: 3));
      while (DateTime.now().isBefore(until)) {
        await Future<void>.delayed(const Duration(seconds: 1));
        final all = ((await cdp.send('Storage.getCookies', {}))['cookies'] as List).cast<Map>();
        final mine = [for (final c in all) if ('${c['domain']}'.replaceFirst('.', '') == url.host || '${c['domain']}'.endsWith('.${url.host}')) c];
        if (mine.any((c) => wanted.contains(c['name']))) {
          return (
            cookies: [
              for (final c in mine) {'name': c['name'], 'value': c['value'], 'domain': url.host, 'path': c['path'] ?? '/', 'secure': true, 'maxAge': 86400},
            ],
            userAgent: agent.replaceFirst('HeadlessChrome', 'Chrome'),
          );
        }
      }
      return null;
    } finally {
      await cdp.close();
    }
  } finally {
    proc.kill();
    await proc.exitCode.timeout(const Duration(seconds: 5), onTimeout: () => -1);
    await profile.delete(recursive: true).catchError((_) => profile);
  }
}

class _Cdp {
  final WebSocket _ws;
  int _next = 1;
  final _waiting = <int, Completer<Map<String, Object?>>>{};
  final _handlers = <String, void Function(Map<String, Object?>)>{};

  _Cdp(this._ws) {
    _ws.listen((raw) {
      final m = jsonDecode(raw as String) as Map<String, Object?>;
      if (m['id'] case final int id) {
        final c = _waiting.remove(id);
        if (m['error'] != null) {
          c?.completeError(StateError('${m['error']}'));
        } else {
          c?.complete((m['result'] as Map?)?.cast() ?? {});
        }
      } else if (m['method'] case final String method) {
        _handlers['$method ${m['sessionId']}']?.call((m['params'] as Map).cast());
      }
    });
  }

  static Future<_Cdp> connect(String url) async => _Cdp(await WebSocket.connect(url));

  Future<Map<String, Object?>> send(String method, Map<String, Object?> params, [String? session]) {
    final id = _next++;
    final c = _waiting[id] = Completer();
    _ws.add(jsonEncode({'id': id, 'method': method, 'params': params, 'sessionId': ?session}));
    return c.future.timeout(const Duration(seconds: 30));
  }

  /// For replies nobody waits on; they may fail once the page is gone.
  void fire(String method, Map<String, Object?> params, [String? session]) => send(method, params, session).ignore();

  void on(String method, String session, void Function(Map<String, Object?>) f) => _handlers['$method $session'] = f;

  Future<void> close() => _ws.close();
}

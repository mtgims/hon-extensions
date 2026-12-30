import 'dart:async';
import 'dart:io';
import 'dart:typed_data';

import 'package:flutter_test/flutter_test.dart';

import '../tool/tape.dart';

void main() {
  test("the recording proxy's certificates hold for a phone whose clock is behind", () async {
    final proxy = await TapeProxy.start(recording: false);
    if (proxy == null) return markTestSkipped('openssl is not installed');
    final d = await Directory.systemTemp.createTemp('hon-tape-test');
    try {
      await File('${d.path}/ca.pem').writeAsBytes(proxy.ca);
      final r = await Process.run('openssl', ['x509', '-in', 'ca.pem', '-noout', '-startdate', '-dateopt', 'iso_8601'],
          workingDirectory: d.path);
      final start = DateTime.parse((r.stdout as String).trim().replaceFirst('notBefore=', '').replaceFirst(' ', 'T'));
      expect(DateTime.now().difference(start), greaterThan(const Duration(hours: 23)));
    } finally {
      await d.delete(recursive: true);
      await proxy.close();
    }
  });

  test('a client that hangs up while it is being answered does not end the replay', () async {
    final proxy = await TapeProxy.start(recording: false);
    if (proxy == null) return markTestSkipped('openssl is not installed');
    proxy.load(Tape('1.0.0', '2026-01-01', [Take('GET', 'http://a.example/', null, 200, [], Uint8List(8 << 20))]));
    for (var i = 0; i < 10; i++) {
      final s = await Socket.connect(InternetAddress.loopbackIPv4, int.parse(proxy.address.split(':').last));
      s.write('GET http://a.example/ HTTP/1.1\r\nHost: a.example\r\n\r\n');
      final answered = Completer<void>();
      s.listen((_) => answered.isCompleted ? null : answered.complete());
      await answered.future;
      s.destroy();
    }
    await Future<void>.delayed(const Duration(milliseconds: 500));
    final r = await (await proxy.client().getUrl(Uri.parse('http://a.example/'))).close();
    expect(await r.fold(0, (n, d) => n + d.length), 8 << 20);
    await proxy.close();
  });
}

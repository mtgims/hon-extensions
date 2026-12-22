import 'dart:io';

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
}

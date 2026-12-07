// The tape proxy on its own, recording a device's checkup (tool/device_checkup.sh --record):
//   dart tool/tape_proxy.dart <dir>
// Writes <dir>/record.json ({"proxy": "127.0.0.1:<port>", "ca": "<PEM>"}, for Hon's
// checkup-request.json) once it listens. On SIGTERM or SIGINT it writes <dir>/<id>.tape for
// every extension Hon checked through it, and quits.
import 'dart:async';
import 'dart:convert';
import 'dart:io';

import 'tape.dart';

Future<void> main(List<String> args) async {
  final dir = Directory(args.single)..createSync(recursive: true);
  final proxy = await TapeProxy.start(recording: true);
  if (proxy == null) {
    stderr.writeln('needs openssl');
    exit(2);
  }
  File('${dir.path}/record.json').writeAsStringSync(jsonEncode({'proxy': proxy.address, 'ca': utf8.decode(proxy.ca)}));
  stdout.writeln('recording on ${proxy.address}');
  final stop = Completer<void>();
  for (final s in [ProcessSignal.sigterm, ProcessSignal.sigint]) {
    s.watch().listen((_) => stop.isCompleted ? null : stop.complete());
  }
  await stop.future;
  for (final e in proxy.finish().entries) {
    e.value.write(Tape.fileFor(dir, e.key));
    stdout.writeln('${e.key}: ${e.value.takes.length} answers, ${e.value.events.length} browser events');
  }
  await proxy.close();
  exit(0);
}

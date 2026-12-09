#!/usr/bin/env python3
"""Turns checkup reports (build/checkup/*.json) into GitHub issues labelled `checkup`.

One issue per extension and platform while it fails ("recorded answers" is the offline replay:
Hon or the extension changed, not the site). A run that fails differently adds a
comment; one that passes closes it. Blocked runs (a browser check that wasn't passed) are
left alone: they say nothing about the extension. Neither do failures on GitHub's machines that
are only HTTP 403s (sites refusing datacenter networks), nor ones that only need a hidden page
where the checkup has no web engine (Linux, and Windows on GitHub).
    tool/file_issues.py build/checkup/*.json
"""
import json
import re
import subprocess
import sys


def gh(*args, input=None):
    return subprocess.run(['gh', *args], input=input, capture_output=True, text=True, check=True).stdout


def title(c, platform):
    return f"Checkup: {c['name']} fails on {platform}"


def refused(c):
    """Every failure is an HTTP 403: on GitHub's machines that's the site refusing datacenter
    networks (the local runs, on a home connection, catch real 403 bugs)."""
    fails = failing(c)
    return bool(fails) and all(re.search(r'\b403\b', s['detail'] or '') for s in fails)


def no_web_engine(c):
    """Every failure is a hidden page the device can't run: the checkup on Linux (and Windows on
    GitHub) has no web engine, so it says nothing about the extension; phones and the iPad do."""
    fails = failing(c)
    return bool(fails) and all('needs a web page to run in, and Hon has none on this device' in (s['detail'] or '')
                               for s in fails)


def undecodable(c):
    """Recorded on a device that decodes a format this one can't (AVIF on Linux): only replays
    report this, and it's no change to Hon or the extension."""
    fails = failing(c)
    return bool(fails) and all("doesn't decode on this device" in (s['detail'] or '') for s in fails)


def failing(c):
    return [s for s in c['steps'] if s['status'] == 'fail']


def body(c, platform, hon):
    lines = [f"{c['name']} {c['version']} on {platform} (Hon {hon}), {c['started']}", '', '```']
    for s in c['steps']:
        took = '' if s['status'] == 'skipped' else f" ({s['ms']} ms)"
        detail = f": {s['detail']}" if s['detail'] else ''
        lines.append(f"{s['status']:<7} {s['name']}{detail}{took}")
    lines.append('```')
    lines.append(f"<!-- failing: {marker(c)} -->")
    return '\n'.join(lines)


def marker(c):
    return ','.join(sorted(s['name'] for s in failing(c)))


def last_marker(text):
    for line in reversed(text.splitlines()):
        if line.startswith('<!-- failing: '):
            return line[len('<!-- failing: '):-len(' -->')]
    return None


def main(paths):
    subprocess.run(['gh', 'label', 'create', 'checkup', '--color', 'd93f0b',
                    '--description', 'Found by the nightly checkup'], capture_output=True)
    open_issues = {i['title']: i for i in json.loads(gh(
        'issue', 'list', '--label', 'checkup', '--state', 'open', '--limit', '200', '--json', 'number,title,body,comments'))}
    for path in paths:
        report = json.load(open(path))
        platform = report['platform'].split(' ')[0]
        if '/android-' in path:
            platform = 'Android (' + path.rsplit('/android-', 1)[1].removesuffix('.json') + ')'
        if path.endswith('/replay.json'):
            platform = 'recorded answers'
        ci = '/android-' not in path and not path.endswith(('/linux.json', '/replay.json'))
        for c in report['checkups']:
            t = title(c, platform)
            issue = open_issues.get(t)
            if c['status'] == 'fail' and path.endswith('/replay.json') and undecodable(c):
                continue
            if c['status'] == 'fail' and no_web_engine(c):
                if issue is not None:
                    gh('issue', 'close', str(issue['number']), '--comment',
                       f"Only fails where Hon has no web engine for {c['name']}'s hidden page, which says nothing about the extension.")
                    print(f"closed #{issue['number']} (no web engine)")
                continue
            if c['status'] == 'fail' and ci and refused(c):
                if issue is not None:
                    gh('issue', 'close', str(issue['number']), '--comment',
                       f"Only refused (HTTP 403) on GitHub's network, which says nothing about {c['name']}.")
                    print(f"closed #{issue['number']} (refused)")
                continue
            if c['status'] == 'fail':
                text = body(c, platform, report.get('hon', '?'))
                if issue is None:
                    url = gh('issue', 'create', '--title', t, '--label', 'checkup', '--body-file', '-', input=text).strip()
                    print(f'opened {url}')
                else:
                    last = issue['comments'][-1]['body'] if issue['comments'] else issue['body']
                    if last_marker(last) != marker(c):
                        gh('issue', 'comment', str(issue['number']), '--body-file', '-', input='Fails differently now:\n\n' + text)
                        print(f"commented on #{issue['number']}")
            elif c['status'] in ('pass', 'warn') and issue is not None:
                gh('issue', 'close', str(issue['number']), '--comment',
                   f"Passes on {platform} with {c['name']} {c['version']}.")
                print(f"closed #{issue['number']}")


def check(paths):
    """For CI: exit 1 when an extension fails for real (not refused, not blocked)."""
    bad = [f"{c['name']} ({p})" for p in paths for c in json.load(open(p))['checkups']
           if c['status'] == 'fail' and not refused(c) and not no_web_engine(c)]
    for b in bad:
        print(f'fails: {b}')
    sys.exit(1 if bad else 0)


if __name__ == '__main__':
    if sys.argv[1:2] == ['--check']:
        check(sys.argv[2:])
    else:
        main(sys.argv[1:])

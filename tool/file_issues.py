#!/usr/bin/env python3
"""Turns checkup reports (build/checkup/*.json) into GitHub issues labelled `checkup`.

One issue per extension and platform while it fails. A run that fails differently adds a
comment; one that passes closes it. Blocked runs (a browser check that wasn't passed) are
left alone: they say nothing about the extension.
    tool/file_issues.py build/checkup/*.json
"""
import json
import subprocess
import sys


def gh(*args, input=None):
    return subprocess.run(['gh', *args], input=input, capture_output=True, text=True, check=True).stdout


def title(c, platform):
    return f"Checkup: {c['name']} fails on {platform}"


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
        for c in report['checkups']:
            t = title(c, platform)
            issue = open_issues.get(t)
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


if __name__ == '__main__':
    main(sys.argv[1:])

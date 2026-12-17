#!/usr/bin/env python3
"""Turns checkup reports (build/checkup/*.json) into GitHub issues labelled `checkup`.

The live runs on this PC (Linux, and the phone when one is plugged in) are on a home connection:
what fails there fails for people. GitHub's runs (Windows, the iOS simulator) come from
datacenter networks that many sites refuse or challenge, so they only count next to a home run:
  - an extension that fails at home gets one issue, listing every platform it fails on;
  - one that passes at home but fails on GitHub is left out when the failure looks like the
    network (refused, challenged, timed out, sent elsewhere), and otherwise becomes an issue only
    after failing the same way on two GitHub runs in a row (counted in the --state file);
  - one with no home result to compare (not checked, blocked, no web engine there) waits;
  - one that fails on one home run the way a refused network does while another home run (the
    PC, the phone) passes is left out: the site refuses that connection, not everyone;
  - one that fails at home only because the site was slow or down (timed out, 5xx) becomes an
    issue after two nights in a row: a site has a bad night now and then.
"Recorded answers" is the offline replay: Hon or the extension changed, not the site, so it gets
its own issue. Blocked runs (a browser check that wasn't passed) say nothing about the extension,
nor do failures that only need a hidden page where the checkup has no web engine.
    tool/file_issues.py [--state FILE] build/checkup/*.json
    tool/file_issues.py --check report.json ...     (CI: exit 1 when something fails for real)
"""
import json
import re
import subprocess
import sys

LIVE_TITLE = 'Checkup: {} fails'
REPLAY_TITLE = 'Checkup: {} fails on recorded answers'


def gh(*args, input=None):
    return subprocess.run(['gh', *args], input=input, capture_output=True, text=True, check=True).stdout


def failing(c):
    return [s for s in c['steps'] if s['status'] == 'fail']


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


# What a site does to a network it doesn't trust, as the checkup words it.
NETWORK = re.compile('|'.join([
    r'\b(403|429|5\d\d)\b',
    r'asks to slow down',
    r'check the browser|browser check|Cloudflare',
    r'timed out|TimeoutException|Connection (reset|refused|closed)|SocketException|HandshakeException',
    r'www\.google\.com is not one of',
    r'no main script',
]), re.I)


# The site having a bad night, as the checkup words it.
SLOW = re.compile(r'did not answer in \d+ s|timed out|TimeoutException|answered 5\d\d\b', re.I)


def site_trouble(c):
    """Every failed step says the site didn't answer in time or answered with a server error."""
    fails = failing(c)
    return bool(fails) and all(SLOW.search(s['detail'] or '') for s in fails)


def network_shaped(c):
    """Failures that look like the site refusing the network rather than the extension breaking.
    With the checkup's own count of what the network met (`net`), any refusal it saw counts;
    without one, every failed step's wording has to say so."""
    fails = failing(c)
    if not fails:
        return False
    net = c.get('net') or {}
    if any(net.get(k) for k in ('refused', 'challenged', 'timeouts', 'unreachable', 'elsewhere')):
        return True
    # A step stopped by a browser check that couldn't be passed: what else failed followed it.
    if any(s['status'] == 'blocked' for s in c['steps']):
        return True
    return all(NETWORK.search(s['detail'] or '') for s in fails)


def platform_of(path, report):
    if path.endswith('/replay.json'):
        return 'recorded answers'
    if '/android-' in path:
        return 'Android (' + path.rsplit('/android-', 1)[1].removesuffix('.json') + ')'
    return report['platform'].split(' ')[0]


def kind_of(path):
    if path.endswith('/replay.json'):
        return 'replay'
    if '/android-' in path or path.endswith('/linux.json'):
        return 'home'
    return 'ci'


def body(results, hon):
    """results: [(platform, checkup)] that fail."""
    out = []
    for platform, c in results:
        out += [f"{c['name']} {c['version']} on {platform} (Hon {hon.get(platform, '?')}), {c['started']}", '', '```']
        for s in c['steps']:
            took = '' if s['status'] == 'skipped' else f" ({s['ms']} ms)"
            detail = f": {s['detail']}" if s['detail'] else ''
            out.append(f"{s['status']:<7} {s['name']}{detail}{took}")
        if c.get('net'):
            out.append("The site's answers: " + ', '.join(f'{n} {k}' for k, n in c['net'].items()))
        out += ['```', '']
    out.append(f"<!-- failing: {marker(results)} -->")
    return '\n'.join(out)


def marker(results):
    return ','.join(sorted(f"{p}:{s['name']}" for p, c in results for s in failing(c)))


def last_marker(text):
    for line in reversed(text.splitlines()):
        if line.startswith('<!-- failing: '):
            return line[len('<!-- failing: '):-len(' -->')]
    return None


def load(paths):
    """[(path, kind, platform, report)]"""
    out = []
    for path in paths:
        report = json.load(open(path))
        out.append((path, kind_of(path), platform_of(path, report), report))
    return out


def plan(reports, open_titles, streaks):
    """What to do, without doing it: (actions, notes, streaks after). An action is
    ('open'|'update', title, results, hon) or ('close', title, comment). A streak counts the
    GitHub runs in a row an extension failed the same way there and only there, or the home runs
    in a row it failed there only because the site was slow or down (keys starting "home|")."""
    actions, notes = [], []
    has_ci = any(kind == 'ci' for _, kind, _, _ in reports)
    has_home = any(kind == 'home' for _, kind, _, _ in reports)
    after = {} if has_ci else {k: v for k, v in streaks.items() if not k.startswith('home|')}
    if not has_home:
        after.update({k: v for k, v in streaks.items() if k.startswith('home|')})
    hon, by_source = {}, {}
    for _, kind, platform, report in reports:
        hon[platform] = report.get('hon', '?')
        for c in report['checkups']:
            by_source.setdefault(c['source'], []).append((kind, platform, c))

    for source, results in sorted(by_source.items()):
        name = results[0][2]['name']

        replay = [(p, c) for k, p, c in results if k == 'replay']
        replay_fails = [(p, c) for p, c in replay if c['status'] == 'fail' and not undecodable(c) and not no_web_engine(c)]
        title = REPLAY_TITLE.format(name)
        if replay_fails:
            actions.append(('update' if title in open_titles else 'open', title, replay_fails, hon))
        elif replay and title in open_titles:
            actions.append(('close', title, f"Passes on recorded answers with {name} {replay[0][2]['version']}."))

        counted = lambda c: c['status'] != 'blocked' and not no_web_engine(c)
        home = [(p, c) for k, p, c in results if k == 'home' and counted(c)]
        ci = [(p, c) for k, p, c in results if k == 'ci' and counted(c)]
        home_fails = [(p, c) for p, c in home if c['status'] == 'fail']

        if any(c['status'] != 'fail' for _, c in home):
            for p, c in [x for x in home_fails if network_shaped(x[1])]:
                notes.append(f"{name} fails on {p} the way a refused network does but passes on another home run; left out")
                home_fails.remove((p, c))
        title = LIVE_TITLE.format(name)
        worth = list(home_fails)
        if home_fails and title not in open_titles and all(site_trouble(c) for _, c in home_fails):
            key = 'home|' + source
            was = streaks.get(key) or {}
            run = max(c['started'] for _, c in home_fails)[:10]  # a night, not a run: reruns count once
            n = was.get('n', 0) + (0 if was.get('run') == run else 1)
            after[key] = {'n': n, 'run': run}
            if n < 2:
                notes.append(f"{name} fails at home only because the site was slow or down; an issue if it does again next night")
                worth = []
                home_fails = []
        for p, c in ci:
            if c['status'] != 'fail':
                continue
            if home_fails:
                worth.append((p, c))
            elif not home:
                notes.append(f"{name} fails on {p}; no home result to compare, so it waits")
            elif network_shaped(c):
                notes.append(f"{name} fails on {p} only, the way a refused network does; left out")
            else:
                key = f"{source}|{p}|{','.join(sorted(s['name'] for s in failing(c)))}"
                was = streaks.get(key) or {}
                n = was.get('n', 0) + (0 if was.get('run') == c['started'] else 1)
                after[key] = {'n': n, 'run': c['started']}
                if n >= 2:
                    worth.append((p, c))
                else:
                    notes.append(f"{name} fails on {p} only; an issue if its next GitHub run fails the same way")

        if worth:
            actions.append(('update' if title in open_titles else 'open', title, worth, hon))
        elif home and title in open_titles:
            where = ', '.join(p for p, _ in home)
            rest = ", and what fails on GitHub's machines looks like their network." if any(c['status'] == 'fail' for _, c in ci) else '.'
            actions.append(('close', title, f"Passes on {where} with {name} {home[0][1]['version']}{rest}"))
    return actions, notes, after


def ours(issues):
    """The open checkup issues by title, the oldest where one was filed twice. Found by title, not
    by the label: a token that can't add labels files them without it."""
    titled = re.compile('|'.join('^' + re.escape(t).replace(r'\{\}', '.+') + '$' for t in (LIVE_TITLE, REPLAY_TITLE)))
    found = {}
    for i in sorted(issues, key=lambda i: i['number']):
        if titled.match(i['title']) and i['title'] not in found:
            found[i['title']] = i
    return found


def main(paths, state=None):
    subprocess.run(['gh', 'label', 'create', 'checkup', '--color', 'd93f0b',
                    '--description', 'Found by the nightly checkup'], capture_output=True)
    labelled = 'checkup' in gh('label', 'list', '--limit', '200', '--json', 'name', '--jq', '.[].name').split()
    open_issues = ours(json.loads(gh(
        'issue', 'list', '--state', 'open', '--limit', '500', '--json', 'number,title,body,comments')))
    streaks = {}
    if state:
        try:
            streaks = json.load(open(state))
        except (OSError, ValueError):
            pass  # no streaks yet, or a damaged file: they start again
    actions, notes, after = plan(load(paths), set(open_issues), streaks)
    for n in notes:
        print(n)
    for a in actions:
        if a[0] == 'close':
            issue = open_issues[a[1]]
            gh('issue', 'close', str(issue['number']), '--comment', a[2])
            print(f"closed #{issue['number']}")
            continue
        _, title, results, hon = a
        text = body(results, hon)
        issue = open_issues.get(title)
        if issue is None:
            label = ['--label', 'checkup'] if labelled else []
            url = gh('issue', 'create', '--title', title, *label, '--body-file', '-', input=text).strip()
            print(f'opened {url}')
        else:
            last = issue['comments'][-1]['body'] if issue['comments'] else issue['body']
            if last_marker(last) != marker(results):
                gh('issue', 'comment', str(issue['number']), '--body-file', '-', input='Fails differently now:\n\n' + text)
                print(f"commented on #{issue['number']}")
    if state:
        with open(state, 'w') as f:
            json.dump(after, f, indent=1, sort_keys=True)


def check(paths):
    """For CI: exit 1 when an extension fails for real (not the network, not blocked)."""
    bad = [f"{c['name']} ({p})" for p in paths for c in json.load(open(p))['checkups']
           if c['status'] == 'fail' and not network_shaped(c) and not no_web_engine(c)]
    for b in bad:
        print(f'fails: {b}')
    sys.exit(1 if bad else 0)


if __name__ == '__main__':
    args = sys.argv[1:]
    if args[:1] == ['--check']:
        check(args[1:])
    else:
        state = None
        if args[:1] == ['--state']:
            state, args = args[1], args[2:]
        main(args, state)

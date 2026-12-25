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
its own issue. Blocked runs (a browser check that wasn't passed, a VPN the site refuses) say nothing about the extension,
nor do failures that only need a hidden page where the checkup has no web engine.
A failure at home counts only if it fails again when checked a second time at the end of the
night (recheck-*.json, made from --recheck-names); one that passes then is left out. A run where
many extensions fail at once, or many the same way, is the checkup's own trouble (the recording
proxy, the network, Hon): it becomes one issue about the run instead of one per extension. When
the nightly can't run its checkups at all, --nightly says so in one issue, closed by --nightly ok.
    tool/file_issues.py [--state FILE] build/checkup/*.json
    tool/file_issues.py --check report.json COUNT   (CI, a pull request: exit 1 when one of the COUNT
        extensions wasn't checked, or fails for real)
    tool/file_issues.py --check-run report.json COUNT     (CI, daily: exit 1 only when one wasn't checked)
    tool/file_issues.py --recheck-names report.json ...   (file names to check again)
    tool/file_issues.py --nightly 'what went wrong' | ok
"""
import json
import os
import re
import subprocess
import sys
from collections import Counter

LIVE_TITLE = 'Checkup: {} fails'
REPLAY_TITLE = 'Checkup: {} fails on recorded answers'
RUN_TITLE = 'Checkup: the run on {} looks broken'
NIGHTLY_TITLE = "Checkup: the nightly run didn't finish"

# A run with at least this many failures, and over this share of what it checked failing or this
# many failing the same way, is taken for the run's own trouble. A normal night fails a few.
BROKEN_AT_LEAST = 10
BROKEN_SHARE = 0.2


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
    if any(net.get(k) for k in ('refused', 'blocked', 'challenged', 'timeouts', 'unreachable', 'elsewhere')):
        return True
    # A step stopped by a browser check that couldn't be passed: what else failed followed it.
    if any(s['status'] == 'blocked' for s in c['steps']):
        return True
    return all(NETWORK.search(s['detail'] or '') for s in fails)


def _file(path):
    """The report's file name, without the recheck- of a second look."""
    return os.path.basename(path).removeprefix('recheck-')


def platform_of(path, report):
    name = _file(path)
    if name == 'replay.json':
        return 'recorded answers'
    if name.startswith('android-'):
        return 'Android (' + name.removeprefix('android-').removesuffix('.json') + ')'
    return report['platform'].split(' ')[0]


def kind_of(path):
    name = _file(path)
    if name == 'replay.json':
        return 'replay'
    if name.startswith('android-') or name == 'linux.json':
        return 'recheck' if os.path.basename(path).startswith('recheck-') else 'home'
    return 'ci'


def counted(c):
    return c['status'] != 'blocked' and not c.get('unfinished') and not no_web_engine(c)


def error_of(c):
    """A failed checkup's first error with what differs between sites taken out (its name, hosts,
    numbers, quoted titles), so the same trouble reads the same on every site."""
    detail = next((s['detail'] or '' for s in failing(c)), '')
    detail = re.sub(re.escape(c['name']), '<site>', detail, flags=re.I)
    detail = re.sub(r'"[^"]*"|“[^”]*”', '"…"', detail)
    detail = re.sub(r'\b[\w-]+(\.[\w-]+)+\b', '<host>', detail)
    detail = re.sub(r'\d+', 'N', detail)
    return detail.split('; ')[0]


def broken_run(report):
    """None, or (failed, checked, [(error, how many)]) when the run itself looks broken."""
    checked = [c for c in report['checkups'] if counted(c)]
    failed = [c for c in checked if c['status'] == 'fail']
    if len(failed) < BROKEN_AT_LEAST:
        return None
    common = Counter(error_of(c) for c in failed).most_common(3)
    if len(failed) > BROKEN_SHARE * len(checked) or common[0][1] >= BROKEN_AT_LEAST:
        return len(failed), len(checked), common
    return None


def run_text(platform, report, why):
    failed, checked, common = why
    names = sorted(c['name'] for c in report['checkups'] if counted(c) and c['status'] == 'fail')
    out = [f"{failed} of {checked} extensions failed on {platform} in one run, more than the sites"
           " do on their own: likely the checkup's own trouble (the recording proxy, the network,"
           " Hon), so no issue was filed for each. The commonest errors:", '', '```']
    out += [f"{n:>3}  {e}" for e, n in common]
    out += ['```', '', 'Failed: ' + ', '.join(names), '', f"<!-- failing: run:{platform}:{common[0][0]} -->"]
    return '\n'.join(out)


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


def _read(path):
    # Python on Windows reads files as cp1252 unless told, and titles are in every script.
    with open(path, encoding='utf-8') as f:
        return json.load(f)


def load(paths):
    """[(path, kind, platform, report)]"""
    out = []
    for path in paths:
        report = _read(path)
        out.append((path, kind_of(path), platform_of(path, report), report))
    return out


def plan(reports, open_titles, streaks):
    """What to do, without doing it: (actions, notes, streaks after). An action is
    ('open'|'update', title, results, hon) or ('close', title, comment). A streak counts the
    GitHub runs in a row an extension failed the same way there and only there, or the home runs
    in a row it failed there only because the site was slow or down (keys starting "home|")."""
    actions, notes = [], []
    whole = []
    for path, kind, platform, report in reports:
        why = broken_run(report) if kind in ('home', 'replay') else None
        title = RUN_TITLE.format(platform)
        if why:
            actions.append(('report', title, run_text(platform, report, why)))
            notes.append(f"The run on {platform} looks broken: {why[0]} of {why[1]} failed; no issue for each")
            report = dict(report, checkups=[c for c in report['checkups'] if not (counted(c) and c['status'] == 'fail')])
        elif kind in ('home', 'replay') and title in open_titles:
            actions.append(('close', title, f"The run on {platform} looks normal again."))
        whole.append((path, kind, platform, report))
    reports = whole
    again = {(platform, c['source']): c for _, kind, platform, report in reports if kind == 'recheck'
             for c in report['checkups']}
    has_ci = any(kind == 'ci' for _, kind, _, _ in reports)
    has_home = any(kind == 'home' for _, kind, _, _ in reports)
    after = {} if has_ci else {k: v for k, v in streaks.items() if not k.startswith('home|')}
    if not has_home:
        after.update({k: v for k, v in streaks.items() if k.startswith('home|')})
    hon, by_source = {}, {}
    for _, kind, platform, report in reports:
        if kind == 'recheck':
            continue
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

        home = []
        for p, c in [(p, c) for k, p, c in results if k == 'home']:
            second = again.get((p, source))
            if c['status'] == 'fail' and second is not None:
                if second['status'] != 'fail':
                    notes.append(f"{name} fails on {p} but not when checked again ({second['status']}); left out")
                if not counted(second):
                    continue
                c = second
            if counted(c):
                home.append((p, c))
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
    titled = re.compile('|'.join('^' + re.escape(t).replace(r'\{\}', '.+') + '$'
                                 for t in (LIVE_TITLE, REPLAY_TITLE, RUN_TITLE, NIGHTLY_TITLE)))
    found = {}
    for i in sorted(issues, key=lambda i: i['number']):
        if titled.match(i['title']) and i['title'] not in found:
            found[i['title']] = i
    return found


def _issues():
    """(open checkup issues by title, whether the checkup label exists)"""
    subprocess.run(['gh', 'label', 'create', 'checkup', '--color', 'd93f0b',
                    '--description', 'Found by the nightly checkup'], capture_output=True)
    labelled = 'checkup' in gh('label', 'list', '--limit', '200', '--json', 'name', '--jq', '.[].name').split()
    return ours(json.loads(gh(
        'issue', 'list', '--state', 'open', '--limit', '500', '--json', 'number,title,body,comments'))), labelled


def _say(open_issues, labelled, title, text):
    """Opens the issue, or comments on it when what it says changed since its last word."""
    issue = open_issues.get(title)
    if issue is None:
        label = ['--label', 'checkup'] if labelled else []
        url = gh('issue', 'create', '--title', title, *label, '--body-file', '-', input=text).strip()
        print(f'opened {url}')
        return
    last = issue['comments'][-1]['body'] if issue['comments'] else issue['body']
    if last_marker(last) != last_marker(text):
        gh('issue', 'comment', str(issue['number']), '--body-file', '-', input='Fails differently now:\n\n' + text)
        print(f"commented on #{issue['number']}")


def main(paths, state=None):
    open_issues, labelled = _issues()
    streaks = {}
    if state:
        try:
            streaks = _read(state)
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
        elif a[0] == 'report':
            _say(open_issues, labelled, a[1], a[2])
        else:
            _, title, results, hon = a
            _say(open_issues, labelled, title, body(results, hon))
    if state:
        with open(state, 'w', encoding='utf-8') as f:
            json.dump(after, f, indent=1, sort_keys=True)


def check(path, asked, strict):
    """For CI: what is wrong with a run over [asked] extensions, as lines to print. That it didn't
    check them all, always; that some fail for real (not the network, not blocked), only when
    [strict]: a pull request answers for the extensions it changes, while a daily run's failures are
    the sites' and become issues."""
    try:
        done = [c for c in _read(path)['checkups'] if not c.get('unfinished')]
        cut = [c['name'] for c in _read(path)['checkups'] if c.get('unfinished')]
    except (OSError, ValueError) as e:
        return [f'no report: {e}'], []
    bad = [f"{c['name']} fails" for c in done if c['status'] == 'fail' and not network_shaped(c) and not no_web_engine(c)]
    wrong = []
    if len(done) < asked:
        wrong.append(f"only {len(done)} of {asked} checked" + (f"; not over: {', '.join(cut)}" if cut else ''))
    return wrong + (bad if strict else []), [] if strict else bad


def recheck_names(paths, index='site/index.json'):
    """The file names (site/<name>.js) of what failed at home in a run that isn't broken: what the
    nightly checks a second time."""
    entries = _read(index)
    files = {e['id']: e['url'].removesuffix('.js') for e in (entries.get('extensions') or entries)}
    names = []
    for path in paths:
        report = _read(path)
        if broken_run(report):
            continue
        names += [files[c['source']] for c in report['checkups']
                  if c['status'] == 'fail' and counted(c) and c['source'] in files]
    return sorted(set(names))


def nightly_text(why, private=os.path.expanduser('~/.config/hon/private-words')):
    """The issue for a nightly that didn't run its checkups. Paths lose the home folder, and a
    message with one of the private words in it isn't posted, only pointed at."""
    why = why.replace(os.path.expanduser('~'), '~').strip()
    try:
        with open(private, encoding='utf-8') as f:
            words = [w.strip().lower() for w in f if w.strip() and not w.startswith('#')]
    except OSError:
        words = []
    if any(w in why.lower() for w in words):
        why = "(not posted: it names something private; see today's build/nightly log on the PC)"
    first = re.sub(r'\d+', 'N', why.splitlines()[0] if why else '')
    return (f"The nightly checkup on the PC didn't finish, so tonight's results are missing:\n\n```\n{why}\n```\n\n"
            f"<!-- failing: nightly:{first} -->")


def nightly(why):
    open_issues, labelled = _issues()
    if why == 'ok':
        issue = open_issues.get(NIGHTLY_TITLE)
        if issue:
            gh('issue', 'close', str(issue['number']), '--comment', 'The nightly checkup runs again.')
            print(f"closed #{issue['number']}")
        return
    _say(open_issues, labelled, NIGHTLY_TITLE, nightly_text(why))


if __name__ == '__main__':
    args = sys.argv[1:]
    if args[:1] in (['--check'], ['--check-run']):
        wrong, notes = check(args[1], int(args[2]), strict=args[0] == '--check')
        for line in notes + wrong:
            print(line)
        sys.exit(1 if wrong else 0)
    elif args[:1] == ['--recheck-names']:
        print(' '.join(recheck_names(args[1:])))
    elif args[:1] == ['--nightly']:
        nightly(' '.join(args[1:]))
    else:
        state = None
        if args[:1] == ['--state']:
            state, args = args[1], args[2:]
        main(args, state)

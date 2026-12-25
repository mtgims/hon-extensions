#!/usr/bin/env python3
"""Offline: which checkup results become issues.   python3 tool/file_issues_test.py"""
import json
import os
import subprocess
import sys
import tempfile
import unittest

sys.path.insert(0, os.path.dirname(__file__))
import file_issues as fi  # noqa: E402


def checkup(status='pass', fails=(), started='2026-12-13T03:00:00Z', net=None, source='org.site', name='Site'):
    steps = [{'name': 'Listing', 'status': 'pass', 'detail': '24 on the first page', 'ms': 100}]
    steps += [{'name': step, 'status': 'fail', 'detail': detail, 'ms': 100} for step, detail in fails]
    c = {'source': source, 'name': name, 'version': '1.0.0', 'status': status, 'started': started, 'ms': 1, 'steps': steps}
    if net is not None:
        c['net'] = net
    return c


def report(path, platform, *checkups):
    return (path, fi.kind_of(path), fi.platform_of(path, {'platform': platform}), {'hon': 'test', 'platform': platform, 'checkups': list(checkups)})


def linux(*c):
    return report('build/checkup/linux.json', 'linux', *c)


def windows(*c):
    return report('build/checkup/ci/windows-1.json', 'windows', *c)


def ios(*c):
    return report('build/checkup/ci/ios-simulator-1.json', 'ios simulator', *c)


BROKEN = [('Pages', 'Site has no pages for this chapter.')]
REFUSED = [('Listing', 'Site answered 403.')]


class Plan(unittest.TestCase):
    def test_a_failure_at_home_is_one_issue_with_every_platform_it_fails_on(self):
        actions, _, _ = fi.plan([linux(checkup('fail', BROKEN)), windows(checkup('fail', BROKEN)), ios(checkup('pass'))], set(), {})
        self.assertEqual(len(actions), 1)
        kind, title, results, _ = actions[0]
        self.assertEqual((kind, title), ('open', 'Checkup: Site fails'))
        self.assertEqual([p for p, _ in results], ['linux', 'windows'])

    def test_what_only_github_fails_the_way_a_refused_network_does_is_left_out(self):
        for fails, net in [(REFUSED, None),
                           ([('Self-tests', 'www.google.com is not one of this extension\'s hosts')], None),
                           ([('Listing', 'the first page is empty')], {'timeouts': 3}),
                           ([('Search', '"Moon" found nothing')], {'blocked': 1})]:
            actions, notes, after = fi.plan([linux(checkup('pass')), ios(checkup('fail', fails, net=net))], set(), {})
            self.assertEqual(actions, [], fails)
            self.assertEqual(after, {})
            self.assertIn('refused network', notes[0])

    def test_an_empty_list_without_the_network_to_blame_is_not_network_shaped(self):
        self.assertFalse(fi.network_shaped(checkup('fail', [('Listing', 'the first page is empty')])))
        self.assertFalse(fi.network_shaped(checkup('fail', [('Listing', 'the first page is empty')], net={'refused': 0, 'timeouts': 0})))

    def test_a_failure_only_on_github_becomes_an_issue_on_its_second_run_in_a_row(self):
        first = [linux(checkup('pass')), ios(checkup('fail', BROKEN, started='day1'))]
        actions, _, streaks = fi.plan(first, set(), {})
        self.assertEqual(actions, [])
        again, _, same = fi.plan(first, set(), streaks)
        self.assertEqual(again, [], 'the same GitHub run read twice is still one run')
        self.assertEqual(same, streaks)
        actions, _, _ = fi.plan([linux(checkup('pass')), ios(checkup('fail', BROKEN, started='day2'))], set(), streaks)
        self.assertEqual([(a[0], a[1], [p for p, _ in a[2]]) for a in actions], [('open', 'Checkup: Site fails', ['ios'])])

    def test_a_site_slow_or_down_at_home_becomes_an_issue_on_its_second_night_in_a_row(self):
        slow = [('Feeds', 'www.kazokuden.com did not answer in 15 s')]
        night1 = [linux(checkup('fail', slow, started='2026-12-15T03:00:00Z'))]
        actions, notes, streaks = fi.plan(night1, set(), {})
        self.assertEqual(actions, [])
        self.assertIn('slow or down', notes[0])
        rerun = [linux(checkup('fail', slow, started='2026-12-15T09:30:00Z'))]
        again, _, same = fi.plan(rerun, set(), streaks)
        self.assertEqual(again, [], 'a rerun the same night is still one night')
        self.assertEqual(same, streaks)
        night2 = [linux(checkup('fail', [('Listing', 'Site answered 520.')], started='2026-12-16T03:00:00Z'))]
        actions, _, _ = fi.plan(night2, set(), streaks)
        self.assertEqual([(a[0], a[1]) for a in actions], [('open', 'Checkup: Site fails')])

    def test_a_night_the_site_answers_ends_the_slow_streak(self):
        slow = [('Search', 'site.example did not answer in 15 s')]
        _, _, streaks = fi.plan([linux(checkup('fail', slow, started='2026-12-15T03:00:00Z'))], set(), {})
        _, _, streaks = fi.plan([linux(checkup('pass', started='2026-12-16T03:00:00Z'))], set(), streaks)
        actions, _, _ = fi.plan([linux(checkup('fail', slow, started='2026-12-17T03:00:00Z'))], set(), streaks)
        self.assertEqual(actions, [])

    def test_a_slow_site_that_also_breaks_or_already_has_an_issue_is_not_held_back(self):
        slow = ('Feeds', 'site.example did not answer in 15 s')
        actions, _, _ = fi.plan([linux(checkup('fail', [slow, *BROKEN]))], set(), {})
        self.assertEqual([a[0] for a in actions], ['open'])
        actions, _, _ = fi.plan([linux(checkup('fail', [slow]))], {'Checkup: Site fails'}, {})
        self.assertEqual([a[0] for a in actions], ['update'])

    def test_a_site_that_refuses_one_home_connection_but_not_another_is_left_out(self):
        phone = report('build/checkup/android-2412DPC0AG.json', 'android', checkup('pass'))
        actions, notes, _ = fi.plan([linux(checkup('fail', REFUSED)), phone], set(), {})
        self.assertEqual(actions, [])
        self.assertIn('passes on another home run', notes[0])
        actions, _, _ = fi.plan([linux(checkup('fail', BROKEN)), phone], set(), {})
        self.assertEqual([a[0] for a in actions], ['open'], 'a real break on one home run still counts')

    def test_a_github_run_that_passes_ends_the_streak(self):
        _, _, streaks = fi.plan([linux(checkup('pass')), ios(checkup('fail', BROKEN, started='day1'))], set(), {})
        _, _, streaks = fi.plan([linux(checkup('pass')), ios(checkup('pass', started='day2'))], set(), streaks)
        actions, _, _ = fi.plan([linux(checkup('pass')), ios(checkup('fail', BROKEN, started='day3'))], set(), streaks)
        self.assertEqual(actions, [])

    def test_a_day_without_github_reports_keeps_the_streaks(self):
        streaks = {'org.site|ios|Pages': {'n': 1, 'run': 'day1'}}
        _, _, after = fi.plan([linux(checkup('pass'))], set(), streaks)
        self.assertEqual(after, streaks)

    def test_without_a_home_result_a_github_failure_waits(self):
        for home in ([], [linux(checkup('blocked'))]):
            actions, notes, after = fi.plan([*home, windows(checkup('fail', BROKEN))], set(), {})
            self.assertEqual(actions, [])
            self.assertEqual(after, {})
            self.assertIn('waits', notes[0])

    def test_the_phone_counts_as_home_when_linux_is_blocked(self):
        phone = report('build/checkup/android-ABC.json', 'android', checkup('fail', BROKEN))
        actions, _, _ = fi.plan([linux(checkup('blocked')), phone], set(), {})
        self.assertEqual([p for p, _ in actions[0][2]], ['Android (ABC)'])

    def test_an_open_issue_closes_once_home_passes_even_if_github_is_refused(self):
        actions, _, _ = fi.plan([linux(checkup('warn')), windows(checkup('fail', REFUSED))], {'Checkup: Site fails'}, {})
        self.assertEqual(actions[0][:2], ('close', 'Checkup: Site fails'))
        self.assertIn("GitHub's machines", actions[0][2])

    def test_an_open_issue_stays_while_there_is_nothing_to_compare(self):
        actions, _, _ = fi.plan([windows(checkup('pass'))], {'Checkup: Site fails'}, {})
        self.assertEqual(actions, [])

    def test_recorded_answers_keep_their_own_issue(self):
        replay = report('build/checkup/replay.json', 'replay', checkup('fail', BROKEN))
        actions, _, _ = fi.plan([replay, linux(checkup('pass'))], set(), {})
        self.assertEqual([(a[0], a[1]) for a in actions], [('open', 'Checkup: Site fails on recorded answers')])

    def test_an_open_issue_is_commented_only_when_it_fails_differently(self):
        results = [('linux', checkup('fail', BROKEN))]
        text = fi.body(results, {'linux': 'test'})
        self.assertEqual(fi.last_marker(text), fi.marker(results))
        self.assertEqual(fi.marker(results), 'linux:Pages')


def write(path, data):
    with open(path, 'w', encoding='utf-8') as f:
        json.dump(data, f, ensure_ascii=False)


def recheck(*c):
    return report('build/checkup/recheck-linux.json', 'linux', *c)


def many(n, fails, total=160):
    """A run of `total` extensions where the first `n` fail with `fails`."""
    return [checkup('fail' if i < n else 'pass', [(step, d.format(f'img{i}.site{i}.com')) for step, d in fails] if i < n else (),
                    source=f'org.site{i}', name=f'Site {i}') for i in range(total)]


NOT_YET_VALID = [('Listing', 'Secure connection to {} failed: Handshake error in client '
                  '(CERTIFICATE_VERIFY_FAILED: certificate is not yet valid)')]


class Recheck(unittest.TestCase):
    def test_a_failure_at_home_that_passes_when_checked_again_is_left_out_and_closes_its_issue(self):
        actions, notes, _ = fi.plan([linux(checkup('fail', BROKEN)), recheck(checkup('pass'))], {'Checkup: Site fails'}, {})
        self.assertEqual([a[0] for a in actions], ['close'])
        self.assertIn('not when checked again', notes[0])

    def test_a_failure_at_home_that_fails_again_is_filed_with_the_second_result(self):
        second = checkup('fail', [('Pages', 'Site has no pages for this chapter, again.')], started='later')
        actions, _, _ = fi.plan([linux(checkup('fail', BROKEN)), recheck(second)], set(), {})
        self.assertEqual([(a[0], a[1]) for a in actions], [('open', 'Checkup: Site fails')])
        self.assertIs(actions[0][2][0][1], second)

    def test_a_second_check_stopped_by_a_browser_check_files_nothing(self):
        blocked = checkup('blocked')
        blocked['steps'][0]['status'] = 'blocked'
        actions, notes, _ = fi.plan([linux(checkup('fail', BROKEN)), recheck(blocked)], set(), {})
        self.assertEqual(actions, [])
        self.assertIn('blocked', notes[0])

    def test_without_a_second_check_a_failure_at_home_is_filed_as_before(self):
        other = checkup('pass', source='org.other', name='Other')
        actions, _, _ = fi.plan([linux(checkup('fail', BROKEN)), recheck(other)], set(), {})
        self.assertEqual([(a[0], a[1]) for a in actions], [('open', 'Checkup: Site fails')])

    def test_a_phone_second_check_pairs_with_the_phone_run(self):
        path = 'build/checkup/recheck-android-SM-A536B.json'
        self.assertEqual((fi.kind_of(path), fi.platform_of(path, {'platform': 'android'})), ('recheck', 'Android (SM-A536B)'))
        self.assertEqual(fi.kind_of('build/checkup/android-SM-A536B.json'), 'home')

    def test_the_names_to_check_again_are_file_names_and_none_from_a_broken_run(self):
        d = tempfile.mkdtemp()
        index = os.path.join(d, 'index.json')
        write(index, {'extensions': [{'id': 'org.site', 'url': 'site.js'}, {'id': 'org.ok', 'url': 'ok.js'}]})
        fine = os.path.join(d, 'linux.json')
        write(fine, {'platform': 'linux', 'checkups': [checkup('fail', BROKEN), checkup('pass', source='org.ok')]})
        self.assertEqual(fi.recheck_names([fine], index), ['site'])
        broken = os.path.join(d, 'android-X.json')
        write(broken, {'platform': 'android', 'checkups': many(30, NOT_YET_VALID)})
        self.assertEqual(fi.recheck_names([broken], index), [])


class BrokenRun(unittest.TestCase):
    def test_many_failing_the_same_way_in_one_run_is_one_issue_about_the_run(self):
        actions, notes, after = fi.plan([report('build/checkup/android-SM-A536B.json', 'android', *many(28, NOT_YET_VALID))], set(), {})
        self.assertEqual([(a[0], a[1]) for a in actions], [('report', 'Checkup: the run on Android (SM-A536B) looks broken')])
        text = actions[0][2]
        self.assertIn('28 of 160 extensions failed', text)
        self.assertIn('28  Secure connection to <host> failed: Handshake error in client (CERTIFICATE_VERIFY_FAILED: certificate is not yet valid)', text)
        self.assertEqual(after, {})

    def test_ten_failing_the_same_way_is_broken_even_under_a_fifth(self):
        refused = [('Listing', 'Couldn\'t reach {}: Connection refused')]
        self.assertIsNotNone(fi.broken_run({'checkups': many(10, refused)}))

    def test_a_normal_night_of_different_failures_files_each(self):
        night = [checkup('fail', [('Listing', f'Site {i} problem number {chr(97 + i)}{chr(98 + i)}x')], source=f'org.s{i}', name=f'S{i}')
                 for i in range(12)] + [checkup('pass', source=f'org.p{i}', name=f'P{i}') for i in range(150)]
        actions, _, _ = fi.plan([linux(*night)], set(), {})
        self.assertEqual(len(actions), 12)
        self.assertTrue(all(a[0] == 'open' for a in actions))

    def test_the_run_issue_closes_once_the_run_looks_normal(self):
        actions, _, _ = fi.plan([linux(checkup('pass'))], {'Checkup: the run on linux looks broken'}, {})
        self.assertEqual([(a[0], a[1]) for a in actions], [('close', 'Checkup: the run on linux looks broken')])


class Nightly(unittest.TestCase):
    def test_the_home_folder_is_left_out_of_what_is_posted(self):
        text = fi.nightly_text(os.path.expanduser('~/hon-extensions/test/checkup_run.dart:98:35: Error'), private='/nonexistent')
        self.assertIn('~/hon-extensions/test/checkup_run.dart:98:35', text)
        self.assertNotIn(os.path.expanduser('~') + '/', text)

    def test_a_message_naming_a_private_word_is_not_posted(self):
        d = tempfile.mkdtemp()
        private = os.path.join(d, 'words')
        with open(private, 'w', encoding='utf-8') as f:
            f.write('Zyxwordq\n')
        text = fi.nightly_text('build failed in zyxwordq/src', private=private)
        self.assertNotIn('zyxwordq', text.lower())
        self.assertIn('not posted', text)

    def test_the_same_trouble_on_another_night_reads_the_same(self):
        self.assertEqual(fi.last_marker(fi.nightly_text('Took 12 s: no report', private='/nonexistent')),
                         fi.last_marker(fi.nightly_text('Took 40 s: no report', private='/nonexistent')))
        self.assertIn(fi.NIGHTLY_TITLE, fi.ours([{'number': 1, 'title': fi.NIGHTLY_TITLE}]))


class Check(unittest.TestCase):
    def test_github_checks_fail_only_for_failures_that_are_not_the_network(self):
        self.assertFalse(fi.network_shaped(checkup('fail', BROKEN)))
        self.assertTrue(fi.network_shaped(checkup('fail', REFUSED)))
        self.assertTrue(fi.network_shaped(checkup('fail', [('Listing', 'empty')], net={'challenged': 1})))
        blocked = checkup('fail', [('Self-tests', "Site's reader gave no pages for this chapter.")])
        blocked['steps'].append({'name': 'Filters', 'status': 'blocked', 'detail': 'The site still asks to check the browser after it was passed', 'ms': 1})
        self.assertTrue(fi.network_shaped(blocked))

    def _check(self, *checkups, asked=2, strict=True):
        path = os.path.join(tempfile.mkdtemp(), 'windows-1.json')
        write(path, {'hon': 'test', 'platform': 'windows', 'checkups': list(checkups)})
        return fi.check(path, asked, strict)

    def test_a_daily_run_is_red_only_when_it_did_not_check_them_all(self):
        bad = checkup('fail', BROKEN, name='Bad')
        self.assertEqual(self._check(checkup(), bad, strict=False), ([], ['Bad fails']))
        self.assertEqual(self._check(checkup(), bad), (['Bad fails'], []))
        cut = dict(checkup(name='Slow'), unfinished=True)
        self.assertEqual(self._check(checkup(), cut, strict=False), (['only 1 of 2 checked; not over: Slow'], []))
        self.assertIn('no report', fi.check('/nonexistent.json', 2, False)[0][0])

    def test_a_checkup_that_was_cut_off_says_nothing_of_the_extension(self):
        title = 'Checkup: Site fails'
        actions, _, _ = fi.plan([linux(dict(checkup('pass'), unfinished=True))], {title}, {})
        self.assertEqual(actions, [])

    def test_reports_are_read_as_utf8_whatever_the_system_reads_files_as(self):
        path = os.path.join(tempfile.mkdtemp(), 'windows-1.json')
        write(path, {'hon': 'test', 'platform': 'windows', 'checkups': [checkup(name='漫画 “Á”')]})
        # Python in the C locale without UTF-8 mode, as cp1252 on Windows: neither reads this file.
        env = {**os.environ, 'LC_ALL': 'C', 'PYTHONUTF8': '0', 'PYTHONCOERCECLOCALE': '0'}
        ran = subprocess.run([sys.executable, fi.__file__, '--check', path, '1'], env=env, capture_output=True, text=True, encoding='utf-8')
        self.assertEqual((ran.returncode, ran.stderr), (0, ''))


class Ours(unittest.TestCase):
    def test_open_issues_are_found_by_title_without_the_label_and_the_oldest_of_repeats_is_kept(self):
        issues = [
            {'number': 73, 'title': 'Checkup: Hijala Scans fails', 'labels': []},
            {'number': 42, 'title': 'Checkup: Hijala Scans fails', 'labels': []},
            {'number': 65, 'title': 'Checkup: Hijala Scans fails', 'labels': []},
            {'number': 50, 'title': 'Checkup: Comix fails on recorded answers', 'labels': []},
            {'number': 12, 'title': 'Comix: covers missing', 'labels': []},
        ]
        found = fi.ours(issues)
        self.assertEqual({t: i['number'] for t, i in found.items()}, {
            'Checkup: Hijala Scans fails': 42,
            'Checkup: Comix fails on recorded answers': 50,
        })


if __name__ == '__main__':
    unittest.main()

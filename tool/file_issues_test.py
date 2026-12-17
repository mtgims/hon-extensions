#!/usr/bin/env python3
"""Offline: which checkup results become issues.   python3 tool/file_issues_test.py"""
import os
import sys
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
                           ([('Listing', 'the first page is empty')], {'timeouts': 3})]:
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


class Check(unittest.TestCase):
    def test_github_checks_fail_only_for_failures_that_are_not_the_network(self):
        self.assertFalse(fi.network_shaped(checkup('fail', BROKEN)))
        self.assertTrue(fi.network_shaped(checkup('fail', REFUSED)))
        self.assertTrue(fi.network_shaped(checkup('fail', [('Listing', 'empty')], net={'challenged': 1})))
        blocked = checkup('fail', [('Self-tests', "Site's reader gave no pages for this chapter.")])
        blocked['steps'].append({'name': 'Filters', 'status': 'blocked', 'detail': 'The site still asks to check the browser after it was passed', 'ms': 1})
        self.assertTrue(fi.network_shaped(blocked))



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

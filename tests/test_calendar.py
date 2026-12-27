"""Verify that the two completed-season peak definitions and their links agree."""
from html import unescape
import json
from pathlib import Path
import sys
import unittest

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT/'scripts'))
from build import percentage, weeks_for
from calendar_view import calendar, peaks


class CalendarTests(unittest.TestCase):
    def test_ties_missing_denominators_and_reported_zero(self):
        values = [None, [None, 100], [9, None], [0, 0], [0, 1], [1, 2], [2, 4], [2, 100]]
        observations = [(35+i, str(i), pair) for i, pair in enumerate(values)]
        for metric, expected in [('positive', [6, 7]), ('percent', [5, 6])]:
            self.assertEqual([r[0] for r in peaks(observations, percentage, metric)], expected)
            self.assertEqual(peaks(observations[:4], percentage, metric), [])
            self.assertEqual(peaks(observations[:5], percentage, metric)[0][0], 4)

    def test_one_week_and_extra_reporting_area(self):
        sample = {'areas':['A & B'], 'viruses':{'flu':'Influenza','rsv':'RSV','sarscov2':'COVID-19'},
                  'seasons':[{'label':'2025-26','source':'source.csv','released':'2026-10-02',
                              'weeks':[[35,'2025-08-30']], 'values':{'A & B':{'sarscov2':[[0,12]]}}}]}
        output = calendar(sample, weeks_for, percentage)
        self.assertIn('<option>A &amp; B</option>', output)
        self.assertIn('area=A+%26+B', output)
        self.assertIn('0 detections / 12 tests', output)
        self.assertIn('No usable weeks', output)
        self.assertNotIn('data-example=', output)
        self.assertIn('No single pair of peaks', output)
        sample['seasons'][0]['values']['A & B'].update(flu=[[2, 3]], rsv=[[2, 6]])
        self.assertIn('Both peaked in the same week', calendar(sample, weeks_for, percentage))
        sample['seasons'][0]['values']['A & B']['flu'] = [[0, 9]]
        self.assertIn('No single pair of peaks', calendar(sample, weeks_for, percentage))

    def test_both_canadian_covid_weeks_and_sources(self):
        data = json.loads((ROOT/'web/data/index.json').read_text())
        data['seasons'] = [s for s in data['seasons'] if s['label']=='2025-26']
        output = unescape(calendar(data, weeks_for, percentage))
        query = 'mode=virus&area=Canada&season=2025-26&virus=sarscov2&otherVirus=flu&week='
        self.assertIn(query+'39&metric=percent#results', output)
        self.assertIn(query+'53&metric=positive#results', output)
        self.assertIn('2025-09-27 · 10.47% · 3,076 detections / 29,372 tests', output)
        self.assertIn('2026-01-03 · 5.21% · 3,127 detections / 60,025 tests', output)
        self.assertIn(data['seasons'][0]['source'], output)
        self.assertIn('data-example="Canada"', output)

import json
from pathlib import Path
import sys
import unittest

ROOT=Path(__file__).resolve().parents[1]
sys.path.insert(0,str(ROOT/'scripts'))
from bulletin import bulletin, notice
from build import weeks_for


class BulletinTests(unittest.TestCase):
    def test_count_cards_have_dates_and_no_script_routes(self):
        data=json.loads((ROOT/'web/data/index.json').read_text())
        config=json.loads((ROOT/'config.json').read_text())
        season=data.get('current') or data['seasons'][0]
        count,tests=season['values']['Canada']['sarscov2'][-1]
        config['summary_weeks']=12
        html=bulletin(data,config,'Canada','./',weeks_for)
        self.assertIn('data-span="12"',html)
        self.assertIn('data-date="'+season['weeks'][-1][1]+'"',html)
        if count is not None and tests:
            self.assertIn(f'<span class="total">{count:,}</span>',html)
            self.assertIn(f'of {tests:,} tests',html)
        self.assertIn('results/canada-covid-19-peaks/?area=Canada',html)
        self.assertIn('metric=positive',html)
        self.assertNotIn('cases',html)
        config['summary_weeks']=0
        with self.assertRaises(ValueError):
            bulletin(data,config,'Canada','./',weeks_for)

    def test_absent_week_untested_zero_and_positive_specimens(self):
        edition={'weeks':[[35,'2025-08-30']], 'values':{'A':{'flu':[[0,0]],'rsv':[[0,11]],'sarscov2':[[None,None]]}},
                 'label':'2025-26','source':'counts.csv'}
        data={'seasons':[edition],'viruses':{'flu':'Flu','sarscov2':'COVID-19','rsv':'RSV'},'checked_at':'2026-08-31'}
        html=bulletin(data,{'pages':[]},'A','./',weeks_for)
        self.assertEqual(html.count('class="total">0<'),1)
        self.assertIn('No tests',html)
        self.assertIn('No report',html)
        self.assertIn('0.00%',html)
        self.assertNotIn('Provisional',html)

    def test_time_limited_notice(self):
        cfg={'report_notice':{'start':'2026-12-18','end':'2027-01-08','message':'Test & verify','url':'https://health-infobase.canada.ca/'}}
        self.assertIn('Test &amp; verify',notice(cfg,'2026-12-31'))
        for day in ('2026-12-17','2027-01-09'):
            self.assertFalse(notice(cfg,day))
        self.assertFalse(notice({},'2026-12-31'))

import copy
import json
from pathlib import Path
import sys
import unittest
ROOT=Path(__file__).resolve().parents[1]
sys.path.insert(0,str(ROOT/'scripts'))
import hospital as h


class HospitalChecks(unittest.TestCase):
    def setUp(self):
        self.data=json.loads((ROOT/'web/data/index.json').read_text())['hospital']

    def test_full_history(self):
        h.verify(self.data)
        self.assertGreaterEqual(len(self.data['weeks']),122)
        self.assertEqual(self.data['weeks']['2026-12-05'].keys(),set(h.VIRUSES))

    def test_omitted_week_or_changed_units(self):
        for operation in ['gap','null','bad','range','digest','clock','missing']:
            d=copy.deepcopy(self.data)
            row=d['weeks']['2026-12-05']
            if operation=='gap': del d['weeks']['2026-12-05']
            if operation=='null': row['RSV']=None
            if operation=='bad': row['RSV']=float('nan')
            if operation=='range': row['RSV']=1001
            if operation=='clock': d['released']='2024-12-01'
            if operation=='missing': del row['Influenza B']
            if operation=='digest': row['RSV']+=1
            else: d['digest']=h.digest(d['weeks'])
            with self.assertRaises(ValueError): h.verify(d)

    def test_repeated_or_misaligned_source_rows(self):
        row={'Week':'2024-08-04','age_group':'All','virus':'RSV','rate':'1'}
        page='COVID-19 are based on information submitted by 70 hospitals. Data on the incidence of patients hospitalized with Influenza A, Influenza B, and RSV are based on information submitted by 60 hospitals, per 1,000 patient admissions'
        for other,error in [(row,'Duplicate'),(dict(row,Week='2024-08-05'),'week'),(dict(row,age_group='Adult'),'age')]:
            def fetch(url):
                if url==h.PAGE:return page
                if url.endswith('.csv'):return 'date\n2026-12-05'
                return json.dumps([row,other])
            with self.assertRaisesRegex(ValueError,error):h.collect(fetch)

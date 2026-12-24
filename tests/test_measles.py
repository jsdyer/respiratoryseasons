from scripts.measles import TARGET,merge,first_end
import unittest,json
class Measles(unittest.TestCase):
    def test_source_counts(self):
        d=json.loads(TARGET.read_text())
        self.assertEqual(first_end(2025).isoformat(),'2025-01-04')
        for entry in d['editions']:
            self.assertEqual(sum(entry['curves']['Canada'])+entry['visitors'],sum(entry['annual'][str(entry['year'])].values()))
            self.assertTrue(all(len(c)==entry['weeks'] for c in entry['curves'].values()))
        self.assertTrue(any(e['year']==2025 and e['weeks']==53 for e in d['editions']))

    def test_retention(self):
        first=dict(year=2026,end='2026-12-12',updated='2026-12-21',archived=False,count=1)
        book=merge({'editions':[]},[first],'a')
        merge(book,[first],'b')
        self.assertEqual(book['count'],1)
        merge(book,[dict(first,count=2)],'c')
        self.assertEqual(book['count'],2)
        self.assertRaises(ValueError,merge,book,[dict(first,end='2026-12-05')],'d')

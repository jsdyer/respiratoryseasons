import csv
from datetime import timedelta
from io import StringIO
import json
from pathlib import Path
import shutil
import sys
import tempfile
import unittest
from xml.etree import ElementTree as ET

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / "scripts"))
from build import ROOT, build, card, measurement, percentage
from refresh import first_week_end, parse_season, releases, provisional


class BuildTests(unittest.TestCase):
    def test_new_result_is_indexable_before_javascript(self):
        with tempfile.TemporaryDirectory() as temp:
            root = Path(temp)
            shutil.copytree(ROOT / "web", root / "web")
            for name in ("tool.json", "README.md", "config.json"):
                shutil.copy(ROOT / name, root / name)
            config = json.loads((root / "config.json").read_text())
            config["pages"].append(["alberta-rsv-extra", "Alberta", "rsv"])
            (root / "config.json").write_text(json.dumps(config))
            build(root)
            xml = ET.parse(root / "dist/sitemap.xml")
            pages = [n.text for n in xml.findall("./{*}url/{*}loc")]
            self.assertEqual(len(pages), len(config["pages"]) + 4)
            self.assertIn("https://coolcode.ca/respiratoryseasons/results/peak-calendar/",pages)
            calendar = (root / "dist/results/peak-calendar/index.html").read_text()
            self.assertIn('id="s2025-26"',calendar)
            self.assertIn("2025-12-27 · 34.70%",calendar)
            self.assertIn("mode=virus&amp;area=Canada",calendar)
            self.assertIn("PHAC laboratory counts",calendar)
            for url in pages:
                relative = url.removeprefix("https://coolcode.ca/respiratoryseasons/")
                html = (root / "dist" / relative / "index.html").read_text()
                self.assertIn(f'rel="canonical" href="{url}"', html)
                if relative=="measles/":
                    self.assertIn("confirmed cases", html)
                    self.assertNotIn("detections / ",html)
                else:
                    self.assertIn("detections / ", html)
                self.assertNotIn("{{", html)
            html = (root / "dist/results/alberta-rsv-extra/index.html").read_text()
            self.assertIn("When did RSV peak in Alberta?", html)
            self.assertIn("area=Alberta&amp;virus=rsv", html)

    def test_reported_national_peak(self):
        capture = json.loads((ROOT / "web/data/index.json").read_text())
        seasons = {s["label"]:s for s in capture["seasons"]}
        peak = card(seasons["2025-26"],"Canada","flu")
        self.assertIn("34.70%", peak)
        self.assertIn("20,727 detections / 59,729 tests", peak)
        self.assertIn("2025-12-27", peak)
        self.assertEqual(len(seasons["2025-26"]["weeks"]), 53)
        self.assertEqual(len(seasons["2024-25"]["weeks"]), 52)

    def test_missing_counts_and_earlier_coverage(self):
        for missing in [None, [None,3], [0,0], [2,None]]:
            self.assertIsNone(percentage(missing))
        self.assertEqual(percentage([0,3]),0)
        self.assertIn("Unavailable",measurement([0,0]))
        old = {"label":"2009-10","weeks":[[35,"2009-08-29"]],"values":{"Canada":{}}}
        self.assertIn("0 of 1",card(old, "Canada","rsv"))


class SourceTests(unittest.TestCase):
    def test_only_latest_final_report_per_season(self):
        row = {"lang":"en","prod":"CRVSR","Surveillance_Week":"2025-34 (week ending August 23, 2025)","date":"2025-09-12"}
        self.assertEqual(releases([row,dict(row,date="2025-09-13"),dict(row,lang="fr"),dict(row,prod="other")],2025),{2025:"2025-09-13"})
        with self.assertRaises(ValueError):
            releases([],2025)

    def csv(self):
        start = first_week_end(2024) + timedelta(weeks=34)
        rows = []
        for i in range(52):
            rows.append([35+i if i < 18 else i-17, (start + timedelta(weeks=i)).isoformat(), "Canada", "0", "4"])
        return rows

    def parse(self, rows):
        out = StringIO()
        writer = csv.writer(out)
        writer.writerow(["week","date","ReportingLaboratory","pos_flu","test_flu"])
        writer.writerows(rows)
        return parse_season(out.getvalue(), 2025,"2025-09-12",{"areas":["Canada"],"viruses":{"flu":"Influenza"}})

    def test_partial_stops_at_last_week_and_skips_archived_year(self):
        stream = StringIO()
        writer = csv.writer(stream)
        writer.writerow(["week","date","ReportingLaboratory","pos_flu","test_flu"])
        writer.writerows(self.csv()[:3])
        cfg = {"areas":["Canada"],"viruses":{"flu":"Influenza"}}
        partial = provisional(stream.getvalue(),cfg,{2024})
        self.assertTrue(partial["partial"])
        self.assertEqual(len(partial["weeks"]),3)
        self.assertIsNone(provisional(stream.getvalue(),cfg,{2025}))

    def test_aggregate_only_and_count_validation(self):
        rows = self.csv()
        source = self.parse(rows + [rows[0][:2] + ["Local lab","4","5"]])
        self.assertEqual(source["values"]["Canada"]["flu"][0], [0,4])
        for invalid in [rows[:-1], rows + [rows[0]], [rows[0][:3] + ["7","3"]] + rows[1:]]:
            with self.assertRaises(ValueError):
                self.parse(invalid)

from pathlib import Path
import sys
import unittest

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / "scripts"))
from refresh import retain_capture


class RevisionTests(unittest.TestCase):
    def test_additions_corrections_unchanged_checks_and_withdrawals(self):
        history = {}
        source = {"label":"2026-27", "weeks":[[45,"2026-11-14"]],
                  "values":{"British Columbia":{"flu":[[934,4227]]}}}
        retain_capture(history, source, "2026-12-06T19:51:27Z")
        retain_capture(history, source, "2026-12-06T19:51:27Z")
        retain_capture(history, source, "2026-12-10T10:27:59Z")
        source["values"]["British Columbia"]["flu"] = [[1009,5091]]
        source["values"]["New area"] = {"flu":[[0,2]]}
        retain_capture(history, source, "2026-12-12T12:52:37Z")
        del source["values"]["New area"]
        retain_capture(history, source, "2026-12-13T02:21:14Z")
        saved = history["2026-27"]
        self.assertEqual([len(c["rows"]) for c in saved], [1,0,2,1])
        self.assertEqual(saved[0]["rows"][0][-1],[934,4227])
        self.assertEqual(saved[-1]["rows"], [["2026-11-14","New area","flu",None]])
        with self.assertRaises(ValueError):
            retain_capture(history,source,"2026-12-10T10:27:59Z")
        retain_capture(history, None, "2026-12-20T10:27:59Z")
        self.assertEqual(len(history["2026-27"]),4)

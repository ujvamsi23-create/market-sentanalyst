import importlib.util
import sys
import unittest
from pathlib import Path
from tempfile import TemporaryDirectory
from unittest.mock import patch

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT))
spec = importlib.util.spec_from_file_location("fund_comparison", ROOT / "fund-comparison.py")
comparison = importlib.util.module_from_spec(spec)
spec.loader.exec_module(comparison)


class FundComparisonTest(unittest.TestCase):
    def row(self, **changes):
        return {
            "navDate": "2026-12-03",
            "metrics": {"aum": 501, "inception": "2021-12-02", "ter": 0.99,
                        "sortino": 0.011, "alpha": 1.01, "return3y": 10.01, **changes}
        }

    def test_passes_only_above_or_below_the_stated_cutoffs(self):
        self.assertEqual(comparison.classify(self.row(), 10), "qualified")
        at_cutoff = self.row(aum=500, inception="2021-12-03", ter=1,
                             sortino=0.01, alpha=1, return3y=10)
        self.assertEqual(comparison.classify(at_cutoff, 10), "excluded")
        self.assertEqual(at_cutoff["failed"], list(comparison.RULES))
        self.assertFalse(comparison.age_ok("2020-02-29", "2025-02-28"))
        self.assertTrue(comparison.age_ok("2020-02-29", "2025-03-01"))

    def test_missing_peer_average_and_expense_do_not_count_as_passes(self):
        unverified = self.row(ter=None)
        self.assertEqual(comparison.classify(unverified, None), "unverified")
        self.assertEqual(unverified["missing"], ["Expense ratio", "Category return"])
        excluded = self.row(aum=500, ter=None)
        self.assertEqual(comparison.classify(excluded, 10), "excluded")
        self.assertEqual(excluded["failed"], ["AUM"])

    def test_weekend_nav_does_not_hide_the_larger_matching_cohort(self):
        def row(date, value):
            return {"navDate": date, "metrics": {"return3y": value}}
        weekday = [row("2026-12-11", 4), row("2026-12-11", 5)]
        self.assertEqual(comparison.comparison_date(weekday + [row("2026-12-13", 6)]), "2026-12-11")
        self.assertEqual(comparison.comparison_date(weekday + [row("2026-12-13", 6), row("2026-12-13", 7)]), "2026-12-13")
        self.assertIsNone(comparison.comparison_date([row("2026-12-13", None)]))

    def test_first_refresh_publishes_base_figures_then_priority_rank(self):
        nav_date = comparison.datetime.now(comparison.IST).date().isoformat()
        master = {"rows": [[code, code, "Example", "Equity Scheme - " + category + " Fund", "Direct", "Growth", nav_date, "10", "Open Ended Schemes"]
                           for code, category in [("123451", "Mid Cap"), ("123452", "Mid Cap"), ("123453", "Small Cap"), ("123454", "Small Cap")]]}
        quotes = {r[0]: {"search_id": r[0], "nav": 10, "aum": 700, "expense_ratio": .8,
                         "return3y": 14 if int(r[0]) % 2 else 10} for r in master["rows"]}
        saved = []
        facts = {"inception": "2000-01-01", "alpha": 2, "sortino": .2}
        with TemporaryDirectory() as temp, patch.object(comparison, "pages", return_value=quotes), patch.object(comparison, "detail", return_value=facts), patch.object(comparison.public, "directory", side_effect=lambda p: real_save(p, master)):
            with patch.object(comparison.public, "save", side_effect=lambda p, d: saved.append((p.name, d))):
                comparison.compare(Path(temp))
        progress = [data for name, data in saved if name == "fund-comparison-progress.json.gz"]
        self.assertEqual(progress[0]["segments"][0]["covered"], 2)
        self.assertEqual(progress[0]["segments"][0]["ranked"], [])
        self.assertEqual(progress[1]["segments"][0]["ranked"][0]["code"], "123451")
        self.assertTrue(progress[1]["segments"][1]["pending"])
        self.assertFalse(saved[-1][1]["progress"])


real_save = comparison.public.save


if __name__ == "__main__":
    unittest.main()

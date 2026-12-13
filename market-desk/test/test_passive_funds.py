import datetime
import importlib
import io
import sys
import unittest
import zipfile
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
passive = importlib.import_module("passive-funds")


class PassiveFundsTest(unittest.TestCase):
    def test_exact_isin_uses_reported_rupee_turnover_and_session(self):
        data = io.BytesIO()
        with zipfile.ZipFile(data, 'w') as archive:
            archive.writestr('cm.csv', 'ISIN,TradDt,TckrSymb,TtlTrfVal,TtlTradgVol,SsnId\n'
                             'INF204KB14I2,2026-12-08,NIFTYBEES,2619090150.83,8816181,F1\n'
                             'INF999999999,2026-12-08,NIFTYBEES,1,1,F1\n')
        wanted = {'INF204KB14I2'}
        result = passive.market_rows(data.getvalue(), '2026-12-08', wanted)
        self.assertEqual(list(result), list(wanted))
        self.assertAlmostEqual(result['INF204KB14I2']['turnoverCr'], 261.909015083)
        self.assertEqual(result['INF204KB14I2']['volume'], 8816181)
        with self.assertRaises(ValueError):
            passive.market_rows(data.getvalue(), '2026-12-07', wanted)

    def test_unmatched_evidence_stays_missing_and_fund_of_funds_is_excluded(self):
        master = {'rows': [
            ['123450', 'Example Nifty Index Fund Direct Plan', 'House', 'Index Funds', 'Direct Plan', 'Growth', '2026-12-08', '12', 'Open Ended Schemes'],
            ['123451', 'Example Nifty ETF', 'House', 'Other ETFs', '', '', '2026-12-08', '13', 'Open Ended Schemes'],
            ['123452', 'Example ETF FoF', 'House', 'Fund of Funds', '', '', '2026-12-08', '11', 'Open Ended Schemes']]}
        observed = datetime.datetime(2026, 12, 9, tzinfo=datetime.timezone.utc)
        mismatched = {'123450': {'search_id': 'example-fund', 'nav': 15, 'expense_ratio': 1, 'aum': 500}}
        rows = passive.catalogue(master, mismatched, None, {}, observed)
        self.assertEqual({r['code'] for r in rows}, {'123450', '123451'})
        self.assertTrue(all(r['figures'] is None and r['liquidity'] is None for r in rows))


if __name__ == '__main__':
    unittest.main()

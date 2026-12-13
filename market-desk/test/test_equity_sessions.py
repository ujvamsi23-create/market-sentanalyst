import importlib.util
import tempfile
import unittest
from datetime import datetime
from pathlib import Path
from unittest.mock import Mock


def load(name):
    path = Path(__file__).resolve().parents[1] / (name + '.py')
    spec = importlib.util.spec_from_file_location(name, path)
    module = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(module)
    return module


equity = load('equity-source')
market = load('public-market')


class EquitySessionTest(unittest.TestCase):
    def setUp(self):
        folder = tempfile.TemporaryDirectory()
        self.addCleanup(folder.cleanup)
        self.cache = Path(folder.name)
        self.provider = Mock(wraps=market)
        self.provider.HOLIDAY_SOURCE = market.HOLIDAY_SOURCE
        self.provider.SPECIAL_SESSIONS = market.SPECIAL_SESSIONS
        self.provider.trading_days.side_effect = lambda *args: []
        self.provider.daily_report.side_effect = lambda args: (args[1].isoformat(), {})
        self.holidays = self.cache/'nse-cm-holidays-2026.json.gz'
        market.save(self.holidays, {'2026-11-24':'Holiday', '2026-12-25':'Christmas'})

    def published(self, date):
        records = {str(i):[1,2,1,2,5000] for i in range(1000)}
        records['TCS'] = [3200,3250,3150,3230,9000]
        market.save(self.cache/'nse-sessions'/(date+'.json.gz'), records)

    def run_at(self, stamp):
        return equity.session(cache=self.cache, market=self.provider, now=datetime.fromisoformat(stamp+'+05:30'))

    def test_holiday_and_premarket_use_previous_session(self):
        self.published('2026-11-23')
        for stamp in ('2026-11-24T17:00','2026-11-25T09:00'):
            row = self.run_at(stamp)
            self.assertTrue(row['calendarKnown'])
            self.assertEqual((row['expected'],row['latest']), ('2026-11-23','2026-11-23'))
            self.assertEqual(row['histories']['TCS'],[['2026-11-23',3230]])

    def test_known_sunday_requires_its_own_final_archive(self):
        self.published('2026-11-06')
        pending = self.run_at('2026-11-08T16:30')
        self.assertEqual((pending['expected'],pending['latest']), ('2026-11-08','2026-11-06'))
        self.published('2026-11-08')
        completed = self.run_at('2026-11-09T08:30')
        self.assertEqual(completed['latest'],completed['expected'])
        self.assertIn('08112026.csv',completed['archiveSource'])

    def test_unlisted_weekend_with_actual_report_and_calendar_outage(self):
        self.published('2026-12-12')
        row = self.run_at('2026-12-12T17:00')
        self.assertEqual(row['expected'],'2026-12-12')
        self.holidays.unlink()
        row = self.run_at('2026-12-12T17:00')
        self.assertFalse(row['calendarKnown'])
        self.assertIsNone(row['expected'])
        self.assertEqual(row['latest'],'2026-12-12')


if __name__ == '__main__':
    unittest.main()

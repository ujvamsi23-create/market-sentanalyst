import csv
import importlib
import io
import sys
import unittest
from pathlib import Path
from zipfile import ZipFile

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
parse = importlib.import_module("options-chain").parse


class NSEStockOptionReport(unittest.TestCase):
    def test_preserves_actual_expiry_price_lot_and_no_traded_close(self):
        row = {
            "TradDt": "2026-12-08", "FinInstrmTp": "STO", "Sgmt": "FO", "Src": "NSE",
            "TckrSymb": "TCS", "OptnTp": "CE", "XpryDt": "2027-01-26",
            "FininstrmActlXpryDt": "2027-01-25", "StrkPric": "2560",
            "NewBrdLotQty": "250", "TtlNbOfTxsExctd": "5", "ClsPric": "125.00",
            "UndrlygPric": "2667.10", "OpnIntrst": "1000",
        }
        csv_data = io.StringIO()
        writer = csv.DictWriter(csv_data, fieldnames=list(row))
        writer.writeheader()
        writer.writerows([row, {**row, "OptnTp": "PE", "TtlNbOfTxsExctd": "0"},
                          {**row, "FinInstrmTp": "IDO"}, {**row, "TradDt": "2026-12-07"}])
        payload = io.BytesIO()
        with ZipFile(payload, "w") as archive:
            archive.writestr("fo.csv", csv_data.getvalue())
        actual = parse(payload.getvalue(), "2026-12-08")
        self.assertEqual(actual, {"TCS": {"spot": 2667.10, "contracts": [
            ["2027-01-25", "CE", 2560, 250, 125, 5, 1000],
            ["2027-01-25", "PE", 2560, 250, None, 0, 1000],
        ]}})

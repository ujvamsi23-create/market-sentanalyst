# Stock Research

Double-click `Start-Stock-Research.cmd`. It checks the two Python dependencies and opens the connected dashboard at `http://127.0.0.1:8771/`. Python 3.10+ is required. Closing the server terminal stops the connection. You can also open `stock-scorer.html` directly for offline calculations and JSON imports.

In **Data connection**, click **Check sources**, then **Refresh NSE stock list**, then **Refresh selected companies** or **Scan entire loaded NSE list**. Start with TCS, INFY, HCLTECH, WIPRO and TECHM to check mappings and source availability. Each successful record is saved immediately. Public provider failures stop a scan after three consecutive failures; no failed request is converted into a current quote.

The application uses these free sources without API keys:

| Source | Role | Limitation |
|---|---|---|
| NSE equity master | EQ/BE/BZ ordinary-equity universe | Separate SME and BSE-only lists are excluded |
| Yahoo chart endpoint | Current/delayed quote and ten-year monthly history | Unofficial, availability not guaranteed |
| Screener public company pages | Annual consolidated financial tables, P/E and market cap | Public HTML, not an API; may block requests |
| Official NSE MCP | Optional query explorer for quotes and daily history | Near-real-time data advertised as delayed 1–3 minutes; discovered schemas |

Use for personal educational research. Free access is not permission for commercial redistribution. See provider terms and `rulebook.md`.

- `stock-scorer.html`: self-contained research dashboard.
- `rulebook.md`: observed methodology, reconstruction choices, eligibility rules and limitations.
- `stock-universe.json`: observed TCS record and editable import template, not a full-market dataset.
- `tests.cjs`: calculation, eligibility, input-validation and export-safety checks. Run with Node: `node tests.cjs`.
- `server.py`: localhost data service and provider adapters.
- `test_server.py`: 18 provider-parser and local request-handler checks. Run `python -m unittest -v test_server`.
- `test_ui.cjs`: four connected-interface logic checks. Run `node test_ui.cjs`.
- `requirements.txt`: requests and Beautiful Soup dependency ranges.
- `market-data.json` and `cache/`: generated locally after successful refreshes; these preserve provider dates and errors. They are not part of the initial download.

The initial dataset has one stock and no verified current valuation fields. It intentionally produces no current buy candidate. Read the rulebook before importing or interpreting results. Download JSON after editing to keep a portable copy; local browser storage can be cleared.

This is a reconstruction of public workflows, not recovered proprietary server code. Exact scoring parity is unverified. A complete market ranking requires successful universe loading, provider coverage and a completed scan. Missing records remain visible. The optional NSE explorer returns provider-native results; it does not automatically substitute unadjusted NSE prices into the annual trend model.

Setup verification on 16 November 2026: the server reached its ready state and all 43 automated checks passed (21 scoring, 18 provider/handler and four connected-interface logic checks). This execution environment blocked outbound DNS and localhost client sockets, so live provider responses and rendered UI could not be verified from it. The launcher runs the service under your normal desktop session; check the source indicators there. No firewall, proxy or security settings are changed by setup.

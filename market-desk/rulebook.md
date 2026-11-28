# Indian Market Desk rulebook

## Screen of 22 November 2026

The local screen evaluated 2,646 loaded NSE symbols under Moderate sensitivity. HCLTECH (65/100), INFY (64), TCS (61), TECHM (55) and WIPRO (52) qualified for the Watchlist. None reached the Candidate threshold of 76. TECHM also failed the four-trend test. The remaining 2,641 companies lacked enough evidence for a decision. An unassessed company has no buy or avoid verdict. See the separate CSV for every symbol and its reason.

The five companies use annual financial histories from the 16 November capture. Their latest price is the Stock Analysis observation at 15:28 IST on 20 November. P/E and rounded market capitalisation are from the same company quote pages retrieved on 22 November. Market cap is converted from trillions of rupees to crore. A company's peer P/E is the median of the four other observed companies in its loaded sector. This small group is the available comparison set. The connected scorer refreshes the peer calculation against the Indian date before returning the dataset. Scores summarise historical financial data and have no calibrated probability of future returns.

Sources for the supplementary observations are the Stock Analysis NSE quote pages for [HCL Technologies](https://stockanalysis.com/quote/nse/HCLTECH/), [Infosys](https://stockanalysis.com/quote/nse/INFY/), [TCS](https://stockanalysis.com/quote/nse/TCS/), [Tech Mahindra](https://stockanalysis.com/quote/nse/TECHM/) and [Wipro](https://stockanalysis.com/quote/nse/WIPRO/). Dated mutual fund examples are from [HDFC Mutual Fund](https://www.hdfcfund.com/nav-and-idcw). Online fund searches and NAV histories follow the [MFapi documentation](https://www.mfapi.in/docs/).

## Trader calculations

Daily equity change is the percentage difference between the latest two available daily closes. SMA is the arithmetic mean of the most recent 20 or 50 closes. The 14-session RSI starts with mean positive and negative changes over 14 differences and applies Wilder smoothing thereafter. Both zero gives 50, zero loss alone gives 100. The desk requires enough observations and shows missing values as a dash.

The long cash position size is the smaller of the whole shares affordable and the whole shares supported by the risk budget. The risk budget is capital multiplied by risk percentage. The loss per share at the stop is entry minus stop. A gap through the stop, fees or slippage changes realised loss.

Options gross expiry P&L sums intrinsic value minus premium for each long leg and its negative for each short leg, multiplied by lots and contract lot size. All legs share an underlying and expiry. Break-even levels come from the piecewise-linear payoff over nonnegative underlying prices. The table shows selected scenarios. The displayed limits also account for the slope above the highest strike. Actual fees, tax, margin and early-exit pricing are outside these calculations.

## Original scoring methodology and reference observations

The following document records the original reconstruction and its initial dataset on 16 November 2026. The later dated export above uses the updated market evidence.

# Parallax Signal Lab Rulebook

Version 1.0 • Inspected 16 November 2026 • Indian ordinary equities

This rulebook accompanies `stock-scorer.html`. It distinguishes observations from a local reconstruction and from newly proposed investment-screen rules. No complete, current all-stock ranking was obtained. The bundled TCS record is an observed example, not a recommendation or an independently audited market-data feed.

## 1. What the source actually exposes

Primary source: [Wealthcon Investment Scorer](https://nesliferesearch.com/education/).

The public interface has two company-search workflows, annual breakdowns, raw-data disclosures, recent searches and a disclaimer. It does not expose a full-market ranking or a downloadable full-market dataset in the inspected interface.

| Feature | Observed behaviour | Confidence |
|---|---|---|
| Reference growth score | Five parameters, five annual periods, maximum 100 | Direct observation |
| Growth inputs | Sales, PAT, operating profit margin, ROCE, tax | Direct observation |
| Individual cell | Integer score from 0 to 4 | Direct observation |
| Watchlist | Score 50–75 | Explicit source label |
| Debt flag | NCL/total equity below 0.3 passes | Direct observation |
| Reference trend inputs | Annual price, tax, total dividend, sales | Direct observation |
| Moderate | Annual change ≥5% and R² ≥0.25 | Explicit setting |
| Strict | Annual change ≥10% and R² ≥0.55 | Explicit setting |
| Period | Latest five annual observations or maximum available, up to ten | Explicit setting |
| Valid | Market cap ≥₹10,000 crore and all four trends increasing | Explicit source verdict |

The source describes its model as proprietary and says its data comes from automated third-party parsing. Its server code, complete scoring thresholds, handling of every exceptional case and autocomplete database were not recovered. The public JavaScript asset was identified but could not be retrieved through the available access paths. This deliverable is therefore not an exact code or backend clone.

## 2. Observed company: TCS

The original growth screen returned **61/100, Watchlist** on the inspection date. Its five annual periods were March 2022–March 2026, using March 2021 as the first growth baseline.

| Parameter | 2022 | 2023 | 2024 | 2025 | 2026 | Score subtotal |
|---|---:|---:|---:|---:|---:|---:|
| Sales growth % | 16.8 | 17.6 | 6.8 | 6.0 | 4.6 | 8 |
| PAT growth % | 18.1 | 10.0 | 9.0 | 5.9 | 1.3 | 7 |
| OPM % | 27.7 | 26.3 | 26.7 | 26.4 | 27.1 | 20 |
| ROCE % | 39.7 | 43.1 | 46.8 | 46.9 | 41.7 | 20 |
| Tax growth % | 18.2 | 10.3 | 8.9 | 4.0 | −3.0 | 6 |

The growth screen showed market cap ₹866,966 crore and borrowings/equity approximately 0.11. The trend screen separately showed ₹869,247 crore. These were separate retrievals; the reason for the discrepancy was not established. The sample keeps the growth-screen market cap and makes no claim that either is a current, exchange-verified value.

At Moderate sensitivity over March 2017–March 2026, the source returned a **Valid** trend verdict:

| Series | Displayed annual change | Displayed R² |
|---|---:|---:|
| Price | 7.5% | 0.50 |
| Tax | 8.6% | 0.95 |
| Total dividend | 16.4% | 0.70 |
| Sales | 9.5% | 0.98 |

Annual prices are historical March closes, not today's tradable quote. The supplied data does not contain a verified current quote, current P/E or peer P/E. TCS therefore appears as **Needs data** in the local buy screen despite having computable historical growth and trend results.

## 3. Growth Vector calculation

These thresholds are proposed, not confirmed source rules. They reproduce the observed TCS score cells, but one company cannot identify all original cutoffs or edge cases.

For Sales, PAT and Tax, compute `100 × (current / previous − 1)` using unrounded inputs. A nonpositive previous value is undefined for this model. This deliberately avoids treating a loss-to-profit turnaround as ordinary percentage growth. OPM and ROCE use the supplied annual percentage level.

| Value (%) | Points per cell |
|---|---:|
| Below 5 | 0 |
| At least 5, below 10 | 1 |
| At least 10, below 15 | 2 |
| At least 15, below 20 | 3 |
| At least 20 | 4 |

Add five parameters across five years: 25 cells × four points = 100 maximum. Exactly six consecutive annual rows are needed for five growth intervals. The latest six rows are used even when ten are supplied. Missing values block the complete score; they are not silently scored zero.

The local labels are: ≥76 strong growth signal, 50–75 Watchlist, below 50 weak growth. Only the middle interval was explicitly verified on the original site. The ≥76 and <50 labels are local conventions. A growth label is separate from the final research screen.

## 4. Trend Orbit calculation

Use ordinary least squares against calendar year for the selected five to ten annual observations:

`slope = Σ[(year − mean(year)) × (value − mean(value))] / Σ[(year − mean(year))²]`

`annual_change_percent = 100 × slope / mean(value)`

`R² = 1 − Σ(actual − fitted)² / Σ(actual − mean(actual))²`

This mean-normalized slope reproduces the rounded TCS trend outputs. It is a reconstruction choice, not confirmed source code. It is neither CAGR nor the average of year-over-year growth rates. It describes a fitted historical line, not a return forecast.

A series passes if slope is positive, annual change meets the selected threshold, and R² meets the selected threshold. Constant series receive R² zero and fail. A missing observation, fewer than five points, a gap in years or a nonpositive mean makes that series incomplete. A nonpositive market cap is blocked by the research screen. A negative slope cannot pass even if other calculations appear favourable.

All four series must pass and market cap must be at least ₹10,000 crore for Valid. An incomplete history produces **Incomplete**, not Invalid. A zero or falling dividend is not universally a bad business; it simply does not meet this particular screen.

Use adjusted annual prices so splits and bonuses do not manufacture trends. Use total cash dividend in ₹ crore, consistently; do not mix dividend per share with aggregate dividend. The sample preserves values reported by the source; corporate-action adjustment and dividend calculations were not independently verified.

## 5. Buy / do-not-buy research policy

The following is an independent, conservative screening policy added to make the ranking explainable. The inspected site did not provide a verified buy-now or sell recommendation framework. These thresholds have not been backtested or optimized. They express a screening preference, not expected returns.

### Data eligibility comes first

A company needs a stated source URL, valid capture date, known nonfinancial sector, positive market cap, six consecutive annual financial rows and at least five complete annual trend points. Dates cannot be in the future relative to the browser's current Indian date. The latest March year-end must be no more than 550 days old. A quote must be positive, dated within the last four calendar days, and no later than the capture date. Current P/E and sector peer P/E must both be positive. Missing inputs remain missing.

The four-day quote allowance is a simple weekend buffer, not an exchange calendar. A long trading holiday can block a valid quote; the software deliberately asks for review instead of labelling it current. The application recalculates freshness when opened; a candidate can become stale later.

Banks, insurers, lenders and NBFCs are **Needs data / sector-specific model required**. Operating margins and corporate borrowings/equity are not interchangeable across those businesses. Their appropriate model would require bank capital, asset quality, provisioning and sector-specific valuation inputs; that model is not included.

### Classification in evaluation order

| Status | Local rule | Practical interpretation |
|---|---|---|
| Needs data | Any required input is missing, stale, unsupported or invalid | No buy conclusion; fix the evidence first |
| Screened out | Complete data, but score <50, cap <₹10,000 crore, borrowings/equity ≥0.3, or latest PAT ≤0 | Do not buy under this screen; inspect why |
| Watchlist | Complete data and hard filters pass, but score 50–75, any trend fails or P/E exceeds peer P/E | Wait for a stronger or cheaper setup under this policy |
| Candidate | Complete data; score ≥76; all four trends pass; cap, debt and PAT filters pass; positive P/E ≤ positive peer P/E | Prioritize for further research, not automatic purchase |

The application reports all known reasons even when missing data takes precedence. For example, a company can be Needs data and also show a debt-ratio failure. Debt means the imported `borrowingsCr` proxy, divided by `equityCr`; NCL in accounting can include more than interest-bearing borrowings, so verify the source mapping rather than assuming the label proves equivalence.

The P/E test is deliberately simple. A low multiple can reflect declining earnings, cyclicality or governance problems. A peer median must come from a genuinely comparable sector and the same valuation date. An expensive company may still be a successful investment; the screen does not estimate fair value.

### Ordering

Candidate ranks apply only to companies that pass all eligibility and research filters. Sort candidates by reconstructed growth score descending, then mean normalized change of the four trends descending, then symbol alphabetically. Other statuses are displayed after candidates, ordered Watchlist, Screened out, Needs data. Within each group, use the same numeric ordering. The tie-break rule is an explicit preference; it has no validated forecasting power.

## 6. How to rank all stocks

1. Download the current ordinary-equity security master from [NSE Securities Available for Trading](https://www.nseindia.com/market-data/securities-available-for-trading). Define whether mainboard, SME, suspended securities and BSE-only stocks are in scope. This app's default intended universe is NSE ordinary equities; other instruments should not be mixed in.
2. Put every expected ticker in `universe`, even when financial data is unavailable. Supply the security-master URL and date. Missing company records then remain visible as Needs data instead of disappearing from the coverage count.
3. Obtain current prices, dated valuations, annual histories and corporate-action adjustments from an authorized data source. Verify material values against company filings. A bhavcopy alone supplies price/trading data, not the multi-year fundamentals needed here.
4. Use the JSON contract shown in the application and in `stock-universe.json`. Keep years ascending. Use null for missing values. Keep consolidated/standalone accounting basis consistent and normalize units.
5. Open `stock-scorer.html` in a browser, import the JSON, and inspect all coverage counts and reasons. Select the trend sensitivity before exporting. CSV export includes every imported symbol, regardless of the table's current search/filter.
6. Investigate filings, cash conversion, dilution, contingent liabilities, management conduct, customer concentration and upcoming results before any purchase. Size positions and diversification separately; the model has no portfolio construction or execution logic.

Official reference: [NSE Reports](https://www.nseindia.com/all-reports/) publishes exchange reports and bhavcopy downloads. A security master defines membership; it does not supply a complete investment assessment.

The standalone file works offline. Connected mode uses the companion localhost service described below and does not call the original site's private backend. The original functionality remains accessible through the original-tool link, subject to that site's availability. Do not call a partial list “all stocks”; the tool shows coverage relative to the supplied list, not independent exchange verification.

## 7. Feature parity and limitations

| Capability | Delivered |
|---|---|
| Similar two-tool layout, company selection, year breakdown, raw tables | Yes |
| Five/ten-year choice and Moderate/Strict settings | Yes |
| Regression cards with history sparklines | Yes, reconstructed normalization |
| Exact reference growth formula | Not recovered; proposed bands labelled |
| Original name-to-ticker autocomplete | No; lookup across the imported or downloaded NSE universe |
| Automatic financial fetching | Added in connected mode from public Screener tables; original backend not recovered |
| Local data retention | Browser local storage when available; download JSON to retain a portable copy |
| Bulk stock screen, reasons, coverage and CSV | Yes, for supplied data |
| Complete current-market ranking already populated | No; complete data was not available |
| Independent source verification, backtesting, trade execution | Not included |

Source statements and the TCS observations above were inspected through the public UI. They should not be represented as independently verified financial facts. The Methodology view identifies the reference observations and the independently chosen thresholds.

## 8. Connected setup and free data sources

Launch `Start-Stock-Research.cmd` and use the browser window it opens. The service binds only to `127.0.0.1`, port 8771 by default. It does not need brokerage access, API credentials or a login. Opening the HTML directly still supports offline calculations but cannot refresh the server's data.

### Provider roles and provenance

| Provider | Endpoint / documentation | Use |
|---|---|---|
| NSE official equity master | https://nsearchives.nseindia.com/content/equities/EQUITY_L.csv | Ordinary-equity symbols in EQ/BE/BZ series |
| Yahoo public chart | https://query1.finance.yahoo.com/v8/finance/chart/TCS.NS?range=10y&interval=1mo | NSE quote, provider market timestamp and monthly price history |
| Screener public tables | https://www.screener.in/company/TCS/consolidated/ | Consolidated annual accounts, reported ratios and visible quote date |
| NSE official near-real-time MCP | https://mcp.nseindia.in/cmmkt/mcp | Optional provider-native queries in the data explorer |
| NSE official daily-history MCP | https://mcp.nseindia.in/bhavcopy/cm/mcp | Optional end-of-day history and corporate-action queries |

NSE documents free, no-registration access and a 1–3 minute delay for its near-real-time feed. Historical exchange prices may require corporate-action adjustment. The explorer discovers provider tool names and schemas at runtime instead of relying on guessed calls. Its raw output does not silently overwrite the fundamental dataset or supply an investment recommendation.

Yahoo's chart interface is unofficial and can fail or be rate limited. A timestamp comes from `regularMarketTime`, never from the download time. Monthly March close values are retained as supplied; users must check adjustment conventions before comparing long histories. Dividend-adjusted total-return prices are not silently substituted for ordinary stock closes.

Screener is an HTML source, not an official free API. Only publicly available consolidated tables are read. The service does not bypass login pages, challenges, rate limits or paywalls. Published OPM is recalculated from operating profit divided by sales when both are available. ROCE comes from the reported annual ratio. Accounting tax is calculated as PBT minus PAT; this is not cash tax paid. Dividend is estimated as PAT times reported payout percentage; it is not independently verified cash dividend. Equity is share capital plus reserves, and borrowings is the reported balance-sheet line for the same annual date. These mappings can differ from the original tool and from accounting definitions.

If Yahoo returns a newer quote than the financial page, current P/E and market cap are rescaled by new price / page price, holding implied TTM earnings and share count constant. That is a derivation, not a fresh provider-reported valuation. It can be wrong after an earnings update or share-count change; review material corporate events. The quote source is separately recorded in every company record.

Peer P/E is recalculated only when at least three *other* companies share the exact parsed sector and have positive P/Es captured on the current Indian date. The benchmark is their median, with the subject excluded. This is a median of loaded peers, not necessarily a full-sector median. Insufficient sector coverage leaves peer P/E missing and blocks candidate status. Unknown sectors and unsupported fiscal calendars remain incomplete.

### Refresh behaviour

First check sources, then download the NSE equity list. The loader rejects an unexpectedly small master and retains the previous universe on failure. A full scan covers the loaded master, not all Indian exchanges. Missing histories remain in the coverage table. Each successfully processed company is saved immediately to `market-data.json`.

Requests are spaced by two seconds between companies, financial pages are cached for one hour, price-history requests for three minutes, and the universe for one day. Failed responses are not cached as successful data. Three consecutive company refreshes with provider failures pause the scan. A stop request retains completed results and waits for the current request to finish. No recurring scheduled job is installed.

Cached records never become current just because refresh was attempted. Provider errors, capture dates, financial history and quote dates remain visible. Source-connectivity checks verify expected payload structure, not just HTTP status. Local host checks, same-origin controls and a session token restrict data-refresh actions; there are no trade-execution endpoints.

### Verification limits for this setup

On 16 November 2026, the local server reached its ready state. All 43 automated checks passed: 21 scoring, 18 provider-parser/request-handler and four connected-interface logic checks. These use deterministic inputs. The execution environment denied outbound name resolution and local client socket access. Browser preview access also timed out. Consequently the source adapters and rendered connected workflow were not verified end to end against live providers in this session. Use the dashboard's source check from the normal desktop launch to verify connectivity. The initial download still contains only the explicitly labelled observed TCS record; no full-market buy list is claimed.

# Parallax market terminal

Open the URL printed by the launcher, then choose **Create a local account**. Every service runs on the Windows computer. The public providers receive requested symbols or scheme searches. The app keeps local passwords, login history, watchlists and journal entries out of provider requests.

## Windows launch

Keep the sibling folders `market-desk` and `stock-research` together. The bundled offline build includes Express and its runtime dependencies, React, market observations and the original scorer.

| Entry point | What it starts |
|---|---|
| Start-Offline.cmd | Starts the React dashboard, Express gateway, Node account, notebook and market services, and Python scorer with local SQLite. Requires Node 22.13+ and Python 3.10+ with the packages in the scorer's requirements file. |
| Install.cmd | Installs the npm dependencies and Python environment, builds the React assets, then launches the MongoDB configuration. Requires working npm, PyPI and Docker image access, and running Docker Desktop. |
| Start-MongoDB.cmd | Starts the installed MERN configuration using a persistent MongoDB 8 Docker volume, per-service credentials and a loopback-only port. |

Close the active launch console with **Ctrl+C** before switching modes. The default HTTP address is http://127.0.0.1:5173/. Set DESK_PORT to a different port or 0 for automatic selection. The URL and readiness details are written to `running.json` in the private data directory. During the first switch to an empty MongoDB installation, the launcher copies the offline accounts, login history, notebooks and preferences. Sign in again there. Subsequent changes belong to the active database. No password is supplied by default.

## Research sections

| Section | Use |
|---|---|
| Equity tape | Look up a ticker, compare daily closes, refresh automatically once per minute while the tab is visible and save a symbol. Quotes can be delayed. The page displays its provider, timestamp and delivery method. |
| Signal lab | Run Growth Vector and Trend Orbit, inspect the data, rank the loaded universe, export CSV, or refresh companies. Prices alone cannot establish a buy candidate. |
| Fund explorer | Search Indian schemes by name or AMFI code, read dated daily NAVs and history, and save schemes to the watchlist. |
| Swing desk | Review 20- and 50-session simple moving averages and 14-session Wilder RSI, then calculate whole-share cash positions from capital, entry and stop. |
| Payoff studio | Enter one to four call or put legs sharing an underlying and expiry. Set the lot size and premiums to see break-evens, bounded or unbounded profit/loss, and an expiry scenario table. Quotes and chain selection are manual in this section. |
| Field notes | Store and remove private watchlist and journal entries. |
| System console | Review past sign-ins, set the home section, view service health or revoke every session. |

The separate `rulebook.md` documents the source observations, reconstructed rules, eligibility and assumptions. `current-screen.csv` contains the 22 November 2026 screening export. The scorer can generate a fresh CSV after updates.

## Data and security

If Yahoo or MFapi is unavailable, the market service also checks the NSE security-wise daily close archive or AMFI's complete NAV report. One downloaded exchange or fund report serves all instruments covered by it. The app distinguishes a fresh retrieval, a cached report and a bundled snapshot. Official report access depends on the provider and network.

The source bundle contains 126 daily prices for each of five NSE equities and 61 dated NAVs for each of two HDFC direct growth schemes. Online lookups use Yahoo Finance charts and MFapi. The original scorer also supports the NSE equity master, public financial tables and the official NSE data explorer. An unavailable provider yields a timestamped cached observation or a visible error. Mutual fund NAVs are published daily. The stock list covers the loaded NSE universe and excludes BSE-only securities.

The browser talks to a single Express gateway bound to 127.0.0.1. The service processes communicate over local IPC. The gateway checks the host and origin, requires JSON for changes and verifies the current session before passing a username to the notebook. Passwords use per-user salts and scrypt. Session IDs have 256 bits of randomness, expire, and are stored as hashes. Cookies are HttpOnly and SameSite Strict. Remembered sessions last 30 days, ordinary sessions expire within eight hours. The account service throttles failed password attempts. Notebook contents use AES-256-GCM with the account name authenticated as associated data. Windows protects the encryption and database credentials using current-user DPAPI. The supervisor restarts failed workers. SQLite uses WAL and full synchronous writes. MongoDB uses a persistent Docker volume.

For a standard installation the data directory is `%LOCALAPPDATA%\IndianMarketDesk`. The launch scripts also detect this workstation's existing installation at `C:\workspace\IndianMarketDesk-private`. To choose another local directory before first use, set `DESK_PRIVATE`. Keep the application on a trusted computer. Use a Windows directory accessible only to the intended user for private data. A Windows administrator or software running as the signed-in user can access a running application. The app serves HTTP over loopback.

For a local offline backup, stop the app cleanly and copy the **entire** private directory to protected local storage using the same Windows account. Restore that directory with the app stopped. The key file is needed to read encrypted notes. MongoDB deployments also need a backup of the Docker data volume taken with MongoDB stopped. The application does not install a background schedule.

## Verification

Run `node --test test/desk.test.cjs` in `market-desk`. The integration suite uses temporary databases, independent processes and HTTP over a local named pipe. It covers signed-in routes, cookies, persistence across worker restarts, user isolation, session revocation, data provenance, expiry payoffs and swing calculations. The original scorer's calculation, provider and interface checks are in `stock-research`.

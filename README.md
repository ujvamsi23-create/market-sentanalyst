# Parallax

Parallax is a local research application for Indian equities and mutual funds. Open **Signal lab** for Growth Vector, Trend Orbit and the universe screen. The app shows the data and rules behind each result. The [rulebook](market-desk/rulebook.md) explains how the local reconstruction differs from the proprietary [reference scorer](https://nesliferesearch.com/education/).

## Run on your computer

### Windows 10 or 11 from a fresh installation

Open **PowerShell** and run this first block. Accept any Windows installer prompts. These commands install Git, Node.js 22 and Python 3.13.

```powershell
winget install --id Git.Git --exact --source winget --accept-source-agreements --accept-package-agreements
winget install --id OpenJS.NodeJS.22 --exact --source winget --accept-source-agreements --accept-package-agreements
winget install --id Python.Python.3.13 --exact --source winget --accept-source-agreements --accept-package-agreements
```

If Windows does not recognize `winget`, install or update [Microsoft App Installer](https://apps.microsoft.com/detail/9nblggh4nns1), reopen PowerShell and run the block.

**Close and reopen PowerShell** so it sees the new tools. Paste the following block in the new window.

```powershell
Set-Location $HOME
git clone https://github.com/ujvamsi23-create/market-sentanalyst.git
if ($LASTEXITCODE -ne 0) { throw "Clone failed. Check the Git output above." }
Set-Location market-sentanalyst
$env:DESK_PYTHON = (py -3.13 -c "import sys; print(sys.executable)")
if (-not $env:DESK_PYTHON) { throw "Python 3.13 was not found. Check its installation." }
node tools/release.cjs
```

Keep that window open. When the launcher prints its address, open [Parallax on this computer](http://127.0.0.1:5173/) and select **Create a local account**. The first launch downloads dependencies and tests the release. The default database is SQLite, included with Node.js. Each person keeps their account and notebooks on their own computer.

**Next launch** from PowerShell:

```powershell
Set-Location "$HOME\market-sentanalyst"
node tools/release.cjs
```

Press **Ctrl+C** in the server window to stop. You can also double-click **Start-Desk.cmd** in the clone. If port 5173 is already in use, set `$env:DESK_PORT = '5174'` before launching and open the printed address.

### macOS from a fresh installation

On a Homebrew-supported Mac, open Terminal and run the following. Wait for Apple's Command Line Tools installer to finish before installing Homebrew. [Official Homebrew instructions](https://brew.sh/)

```bash
xcode-select --install
```

```bash
/bin/bash -c "$(curl -fsSL https://raw.githubusercontent.com/Homebrew/install/HEAD/install.sh)"
```

Use macOS's default zsh shell. The commands select the Homebrew path for Apple Silicon or Intel and configure the tools for future launches.

```bash
if [ -x /opt/homebrew/bin/brew ]; then
  BREW=/opt/homebrew/bin/brew
else
  BREW=/usr/local/bin/brew
fi
printf '\neval "$(%s shellenv)"\n' "$BREW" >> "$HOME/.zprofile"
eval "$("$BREW" shellenv)"
brew install git node@22 python@3.13
printf '\nexport PATH="%s/bin:$PATH"\nexport DESK_PYTHON="%s/bin/python3.13"\n' "$(brew --prefix node@22)" "$(brew --prefix python@3.13)" >> "$HOME/.zprofile"
source "$HOME/.zprofile"
```

```bash
cd "$HOME" && git clone https://github.com/ujvamsi23-create/market-sentanalyst.git && cd market-sentanalyst && node tools/release.cjs
```

Keep Terminal open and visit [Parallax on this Mac](http://127.0.0.1:5173/). Choose **Create a local account**. Press **Control+C** to stop the desk. On subsequent launches, pull the latest version and start again.

```bash
cd "$HOME/market-sentanalyst" && git pull --ff-only origin main && node tools/release.cjs
```


### Linux with prerequisites installed

Install Git, Node.js 22.13+ with npm, Python 3.10+ and Python venv support, then run:

```sh
git clone https://github.com/ujvamsi23-create/market-sentanalyst.git
cd market-sentanalyst
node tools/release.cjs
```

### Optional MongoDB setup

The default launch uses SQLite. For the full MongoDB configuration, start Docker Desktop and run `node tools/release.cjs --mongo`. The app creates a persistent local MongoDB volume and uses a separate free loopback port for the database. Close the current server before switching modes or restarting into a new release.

If Docker is unavailable, install MongoDB Community Server locally and run `node tools/release.cjs --native-mongo`. Put `mongod` on PATH or set `DESK_MONGOD` to its executable. The launcher provisions authenticated loopback access and remembers the backend on that device. Native MongoDB data lives in the private directory under `mongo-data`. Stop the app and database before backing up this directory.

## Using the desk

| Section | What you can do |
| --- | --- |
| Equity tape | Enter an NSE ticker or choose a shortcut. Inspect the quote, select a chart period and move the date slider to see a closing price. |
| Signal lab | Inspect the Growth Vector score grid, compare Trend Orbit regressions, or rank companies in the universe screen. |
| Fund explorer | Search by scheme name or AMFI code. View published daily NAVs and the chart for the selected scheme. |
| Swing desk | Review the price history, simple moving averages and RSI. Enter your capital, entry and stop to calculate a position size. |
| Payoff studio | Enter premiums, strikes and lot size. Explore the expiry payoff graph, break-even prices and scenario table. |
| Watchlist | Save equities and funds to your private account. The list is encrypted on this device and survives sign-out and restarts. |
| Field notes and System console | Save research, choose a home section, inspect sign-ins or revoke sessions. |

Price and NAV charts use dated provider observations. Each instrument identifies the source and whether it came from an online response, cache or saved snapshot. Equity data can be delayed. NAVs are published daily. The options graph uses the positions and premiums you enter.

## Morning wire and personal Gemini research

Open **Morning wire** in the left navigation for Nifty 50 and Bank Nifty histories, dated news and the large-cap swing screen. **Connect Gemini** opens a private key dialog. Each person uses their own [Google AI Studio project](https://aistudio.google.com/apikey). The desk collects public news at 08:00 IST. At 08:30 a connected session with daily updates enabled requests one grounded Gemini edition covering the catalyst, sector impact and a condition to watch. Quota errors show the local digest and defer retries. The chart compares benchmark returns across shared trading dates. Select a topic in the coverage chart to read its sources. Instrument research is requested separately. Google applies its own service terms and quotas.

The loopback server holds the Gemini key and briefing in memory for the current login. Logout, session expiry, disconnect and server restart clear the connection. Sign out all sessions clears that account's connections. The server must be awake and the session valid at 08:00 and 08:30 Asia/Kolkata. A later start catches up using the scheduled information cutoff and labels the actual generation time. The app requires source citations for Gemini output. **Use my Gemini account in another tab** provides a copyable research question for a separate Google login.

Instrument search matches company names, tickers, fund names and AMFI codes. Funds can be filtered by fund house, category, plan and payout option. **Search with Gemini** sends the entered instrument query to Google and resolves its suggested identifiers against the local catalog. Watchlist search and edits use the local desk only.

Every stock chart uses dated closing prices, SMA 20/50, Wilder RSI and an optional least-squares trend fit. Candles and volume use provider observations when available. At 08:00 IST the desk checks the public NSE archive for 20-session closing breakouts and relative volume. The highlight list applies the large-cap and fundamental checks. A connected daily Gemini session can add one cited review to the highlight list. The scan uses public market data and runs while the server is awake or catches up on launch.

Stock profiles show dated financial statements and quality checks. The swing screen applies the AMFI large-cap classification and ranks up to ten qualifying nonfinancial companies using fundamental and price-history gates. Exchange holidays or incomplete data can reduce coverage. The fund explorer shows dated NAV performance and risk, with disclosed holdings and fees where available. **Payoff studio** includes monthly share-covered calls and cash-secured puts. Open **More tools → Scenario calculator** to compare investments and amortizing loans.

## Updates on every device

Use **Start-Desk.cmd** or `node tools/release.cjs` for each launch. The launcher checks the clone's `origin/main`, prepares a release on that computer and runs it on the next start. Open **System console** to see the running version and commit. The version button in the header shows the running commit and release highlights. The desk checks the configured origin’s main branch about every five minutes while signed in. When an update is available, select the notice for its highlights and restart using the same launch command to install it. Your current session continues until you stop the server.

1. **Protect local work and history.** The launcher checks the Git ancestry and tracked edits, and keeps the current release when the fetch fails, the remote rewinds or the source checkout has edits.
2. **Test before activation.** A candidate runs in a separate Git worktree. The release check verifies dependency installation and runs the scorer and service tests with temporary accounts and databases. A failed check preserves the last tested release.
3. **Recover the previous version.** Stop the app and run `node tools/release.cjs --rollback`. For MongoDB, add `--mongo`. The launcher remembers the rollback and skips that rejected commit on subsequent launches. A rollback changes application code. Back up private data before a release that changes a database format.

`node tools/release.cjs --check` prepares a tested version without starting the app. GitHub Actions runs repository checks on pushes and pull requests. To publish a numbered release, update the version in `market-desk/package.json` and `package-lock.json`, write user-facing highlights in `market-desk/release-notes.json`, and push the commit to `main`. Updates without a version change use commit subjects as their highlights. Users keep their own local data directory across releases. First-time installers need network access to obtain the repository and dependencies.

The checkout contains the application, public market observations, tests and rulebook. Passwords, session records, encryption keys, cache files and personal notebooks stay on the device. See [local storage and backup instructions](market-desk/README.md).

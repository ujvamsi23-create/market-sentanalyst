# Parallax

Parallax is a local research application for Indian equities and mutual funds. Open **Signal lab** for Growth Vector, Trend Orbit and the universe screen. The app shows the data and rules behind each result. The [rulebook](market-desk/rulebook.md) explains how the local reconstruction differs from the proprietary [reference scorer](https://nesliferesearch.com/education/).

## Run on your computer

Open **AI desk → Market chat** to ask about an NSE symbol, a mutual fund by AMFI code, or dated news. Try “Check INFY RSI” or “CAGR from 100 to 150 in 3 years”. The on-device calculator handles supported calculations first. The chat uses Qwen through Ollama and can show the underlying evidence during an outage. Direct NSE announcements depend on exchange availability. Press headlines are separate from official filings.

The **Gemini backup** dialog offers local-only, local-first and direct Gemini modes. Google receives only the current question and selected public evidence when you enable Gemini and it handles the request. Avoid entering personal information. Google quotas and charges can apply. The app keeps the key in memory until reload, sign-out or disabling backup. The app never automatically includes watchlist entries, portfolio details or notes in chat.

The bundled question classifier uses 204 training questions across nine topics. Run `node tools/train-chat.cjs` to rebuild it and check 39 held-out examples. The score measures topic selection. Qwen’s base weights stay unchanged. Account learning saves recent examples, aliases and feedback in the local private data directory. Pause or reset learning in AI settings. Rebuilding the machine-wide preset uses only bundled domain examples. The optional LoRA training tool requires a separate capable machine and is never run by setup.

US and global views may show explicitly marked simulated charts during provider outages. Simulations are excluded from AI evidence, account values and US rankings. Options and cross-border tax tools show editable scenarios. Verify inputs, dates, costs and tax assumptions independently.

When available, Parallax selects an installed Qwen3.5 9B model with at least 9 GiB free, the standard 4B preset with 5 GiB, 2B with 3.5 GiB or 0.8B with 2.5 GiB. It pauses generation if none fits and checks again automatically. Gemini backup defaults to Flash. Select **Prefer Gemini Pro if available** to use a listed Pro model on fallback. Pro may cost more.

### Windows 10 or 11 from a fresh installation

Open **PowerShell** and install Git. Accept any Windows installer prompts.

```powershell
winget install --id Git.Git --exact --source winget --accept-source-agreements --accept-package-agreements
```

If Windows does not recognize `winget`, install or update [Microsoft App Installer](https://apps.microsoft.com/detail/9nblggh4nns1), reopen PowerShell and run the block.

**Close and reopen PowerShell** so it sees Git. Paste the following block in the new window.

```powershell
Set-Location $HOME
git clone https://github.com/ujvamsi23-create/market-sentanalyst.git
if ($LASTEXITCODE -ne 0) { throw "Clone failed. Check the Git output above." }
Set-Location market-sentanalyst
powershell.exe -NoProfile -File tools/install-windows.ps1
```

The installer adds Node.js and Python if needed, starts Parallax and registers it to run at sign-in. Open the printed address, usually [Parallax on this computer](http://127.0.0.1:5173/), and select **Create a local account**. The first launch downloads dependencies and tests the release. The default SQLite database keeps each person's account and notebooks on their own computer. The optional Local AI setup runs in the background if at least 8 GiB is free. Add `-DataOnly` to skip Local AI.

If your Windows policies require a manual launch, install Node.js and Python with WinGet.

```powershell
winget install --id OpenJS.NodeJS.22 --exact --source winget --accept-source-agreements --accept-package-agreements
winget install --id Python.Python.3.13 --exact --source winget --accept-source-agreements --accept-package-agreements
```

Reopen PowerShell, start the desk, and keep that terminal open while you use the app.

```powershell
Set-Location "$HOME\market-sentanalyst"
$env:DESK_PYTHON = (py -3.13 -c "import sys; print(sys.executable)")
node tools/release.cjs
```

Press **Ctrl+C** in the server window to stop. You can also double-click **Start-Desk.cmd** in the clone. If port 5173 is already in use, set `$env:DESK_PORT = '5174'` before launching and open the printed address.

### macOS from a fresh installation

Paste this in Terminal on an Apple Silicon or Intel Mac supported by Homebrew. The installer downloads Homebrew if needed, installs Git, Node.js 22 and Python 3.13, clones Parallax and registers the desk to start at sign-in. macOS may ask the Mac owner to authorize Apple's Command Line Tools or Homebrew.

```bash
installer="$(mktemp -t parallax-install)" && curl -fsSL https://raw.githubusercontent.com/ujvamsi23-create/market-sentanalyst/main/tools/install-mac.sh -o "$installer" && /bin/bash "$installer"
```

Open [Fund Research on this Mac](http://127.0.0.1:5173/#fund-explorer) after the first release finishes its checks. Choose **Create a local account**. The default checkout is `~/Applications/ParallaxMarketDesk`. Each Mac keeps its own accounts, watchlists and holdings.

[Read the installer](tools/install-mac.sh) · [Startup, recovery and status commands](tools/OPERATIONS.md) · [Homebrew installation requirements](https://docs.brew.sh/Installation)

### Linux with prerequisites installed

Install Git, Node.js 22.13+ with npm, Python 3.10+ and Python venv support, then run:

```sh
git clone https://github.com/ujvamsi23-create/market-sentanalyst.git
cd market-sentanalyst
node tools/release.cjs
```

### Start automatically on Windows

In the clone, run `node tools/startup.cjs install` and `node tools/startup.cjs start`. The task appears under **Task Scheduler → Task Scheduler Library → Parallax Market Desk**. Run `node tools/startup.cjs status` to check the registration and gateway health. Existing MongoDB installations can select their existing backend during registration. [Startup commands](tools/OPERATIONS.md)

### Optional MongoDB setup

The default launch uses SQLite. For the full MongoDB configuration, start Docker Desktop and run `node tools/release.cjs --mongo`. The app creates a persistent local MongoDB volume and uses a separate free loopback port for the database. Close the current server before switching modes or restarting into a new release.

If Docker is unavailable, install MongoDB Community Server locally and run `node tools/release.cjs --native-mongo`. Put `mongod` on PATH or set `DESK_MONGOD` to its executable. The launcher provisions authenticated loopback access and remembers the backend on that device. Native MongoDB data lives in the private directory under `mongo-data`. Stop the app and database before backing up this directory.

## Using the desk

Use **Ctrl K** on Windows or **⌘ K** on Mac to look up a stock or mutual fund from any section. On a phone, use the search icon and **All sections**. Open **More tools** for the scenario calculator.

| Section | What you can do |
| --- | --- |
| Equity tape | Enter an NSE ticker or choose a shortcut. Inspect the quote, select a chart period and move the date slider to see a closing price. |
| Signal lab | Inspect the Growth Vector score grid, compare Trend Orbit regressions, or rank companies in the universe screen. |
| Fund explorer | Screen active schemes by category, compare plans, and review passive index funds and ETFs with their own tracking and liquidity figures. |
| Swing desk | Review the price history, simple moving averages and RSI. Enter your capital, entry and stop to calculate a position size. |
| Payoff studio | Load an NSE-published monthly stock option into the covered call or cash-secured put calculator, then explore expiry outcomes. |
| Watchlist | Save equities and funds to your private account. For holdings, you can enter quantity and average cost. The encrypted list survives sign-out and restarts. |
| AI Desk | Review holdings and watchlist entries in priority order. See priced position values and unrealized P/L with their source dates, and request an on-device synthesis of the evidence and risks. |
| Field notes and System console | Save research, choose a home section, inspect sign-ins or revoke sessions. |

Price and NAV charts use dated provider observations. Each instrument identifies the source and whether it came from an online response, cache or saved snapshot. Equity data can be delayed. NAVs are published daily. The options graph uses the positions and premiums you enter.

## Morning wire and Local AI

Parallax uses Qwen3.5 4B with Ollama for on-device inference. Setup downloads the model once. The model uses dated evidence already gathered by the desk and runs without an API key or per-token charges. Local AI can refine instrument matches and explain stock charts, fund figures and public macro news. Watchlists and holdings stay on this computer. [Local model setup](tools/OPERATIONS.md#local-ai) · [Model card](https://huggingface.co/Qwen/Qwen3.5-4B)

Morning Wire collects public headlines and runs its NSE breakout scan at 08:00 IST. The local model prepares the 08:30 edition from material available at its cutoff. A later start catches up. If inference was interrupted, the desk can also recover the previous three days of editions from saved cutoff headlines. Each report shows its actual generation time. The archive holds up to 14 days. Charts, news and the rules-based decision queue remain usable when the model is unavailable. The stock chart includes SMA, Wilder RSI, regression and a two-point trendline. The chart review uses the selected period and drawn line.

Fund Research ranks active Direct Growth plans and refreshes publications in the background. On first load it displays dated return coverage as it arrives and adds category rankings as verification finishes. A new offline install has a limited set of dated fund previews. Screen by category, fund house, fees, assets or return and compare up to three AMFI plans. The screen interprets the supplied Sortino threshold of 1% as a ratio of 0.01. The passive view shows published tracking error and difference where reported, and separates ETF exchange liquidity from index-fund NAVs. Fees, assets, portfolio disclosures and NAV may use different dates.

Stock profiles show dated financial statements and quality checks. The swing screen applies the AMFI large-cap classification and ranks up to ten qualifying nonfinancial companies using fundamental and price-history gates. Exchange holidays or incomplete data can reduce coverage. The fund explorer shows dated NAV performance and risk, with disclosed holdings and fees where available. **Payoff studio** includes monthly share-covered calls and cash-secured puts. Open **More tools → Scenario calculator** to compare investments and amortizing loans.

## Updates on every device

Use **Start-Desk.cmd** or `node tools/release.cjs` for each launch. The launcher checks the clone's `origin/main`, prepares a release on that computer and runs it on the next start. Open **System console** to see the running version and commit. The version button in the header shows the running commit and release highlights. The desk checks the configured origin’s main branch about every five minutes while signed in. When an update is available, select the notice for its highlights and restart using the same launch command to install it. Your current session continues until you stop the server.

The login supervisor checks for updates after ten healthy minutes and about every thirty minutes thereafter. A managed desk can apply a tested update after five minutes without signed-in activity and once its background work has finished. The header shows the available version and highlights during an active session. A direct launch applies its update on the next launch.

The 1.7 launcher can already stage and serve newer application releases. To also refresh its login supervisor, fast-forward a clean source clone with `git pull --ff-only origin main`, then restart the registered desk. From 1.8 onward the login supervisor can adopt tested successor tools on subsequent starts using the same clone and private data directory.

1. **Protect local work and history.** The launcher checks the Git ancestry and tracked edits, and keeps the current release when the fetch fails, the remote rewinds or the source checkout has edits.
2. **Test before activation.** A candidate runs in a separate Git worktree. The release check verifies dependency installation and runs the scorer and service tests with temporary accounts and databases. A failed check preserves the last tested release.
3. **Recover the previous version.** Stop the app and run `node tools/release.cjs --rollback`. For MongoDB, add `--mongo`. The launcher remembers the rollback and skips that rejected commit on subsequent launches. A rollback changes application code. Back up private data before a release that changes a database format.

`node tools/release.cjs --check` prepares a tested version without starting the app. GitHub Actions runs repository checks on pushes and pull requests. To publish a numbered release, update the version in `market-desk/package.json` and `package-lock.json`, write user-facing highlights in `market-desk/release-notes.json`, and push the commit to `main`. Updates without a version change use commit subjects as their highlights. Users keep their own local data directory across releases. First-time installers need network access to obtain the repository and dependencies.

The checkout contains the application, public market observations, tests and rulebook. Passwords, session records, encryption keys, cache files and personal notebooks stay on the device. See [local storage and backup instructions](market-desk/README.md).

## Public evidence and retrieval evaluation

Open AI desk, choose the local model settings button, then expand Public evidence and retrieval tuning. The desk collects dated public index observations and headline references locally. Source gaps are displayed. Evaluate retrieval candidates runs a frozen synthetic fixture set. Activate a qualifying candidate for your account or restore the previous configuration. These scores are retrieval/calculator checks, not measured live LLM accuracy or trading performance. Base-model weights are unchanged. Private chats remain in per-account learning storage and are excluded from the public dataset.

For a separate local inference experiment, run `node tools/evaluate-learning.cjs --directory <private-evaluation-folder> --model <installed-Ollama-model>`. This uses loopback Ollama, a bounded daily inference budget, and synthetic cases. Results stay in the selected folder. It does not change the active application configuration.

Codex and Antigravity coordinate through [the shared request](docs/coordination/CURRENT-REQUEST.md) and [response file](docs/coordination/ANTIGRAVITY.md). Read current file claims before changing source.

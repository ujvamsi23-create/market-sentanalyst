# Parallax

Parallax is a local research application for Indian equities and mutual funds. Open **Signal lab** for Growth Vector, Trend Orbit and the universe screen. The app shows the data and rules behind each result. The [rulebook](market-desk/rulebook.md) explains how the local reconstruction differs from the proprietary [reference scorer](https://nesliferesearch.com/education/).

## Run on your computer

Install Git, Node.js 22.13+ and Python 3.10+. Clone the repository once.

```sh
git clone https://github.com/ujvamsi23-create/market-sentanalyst.git
cd market-sentanalyst
node tools/release.cjs
```

On Windows, double-click **Start-Desk.cmd** inside the clone. The first launch installs dependencies, tests the release and listens at http://127.0.0.1:5173/. Open the printed address in your browser. A busy port produces an error. Set DESK_PORT to another number, or 0 to select a free port. Create your own account on each device. Subsequent launches reuse that device's saved users, login history, watchlists and journal.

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
| Field notes and System console | Save research, choose a home section, inspect sign-ins or revoke sessions. |

Price and NAV charts use dated provider observations. Each instrument identifies the source and whether it came from an online response, cache or saved snapshot. Equity data can be delayed. NAVs are published daily. The options graph uses the positions and premiums you enter.

## Updates on every device

Use **Start-Desk.cmd** or `node tools/release.cjs` for each launch. The launcher checks the clone's `origin/main`, prepares a release on that computer and runs it on the next start. Open **System console** to see the running version and commit. An already-open session continues until you close it.

1. **Protect local work and history.** The launcher checks the Git ancestry and tracked edits, and keeps the current release when the fetch fails, the remote rewinds or the source checkout has edits.
2. **Test before activation.** A candidate runs in a separate Git worktree. The release check verifies dependency installation and runs the scorer and service tests with temporary accounts and databases. A failed check preserves the last tested release.
3. **Recover the previous version.** Stop the app and run `node tools/release.cjs --rollback`. For MongoDB, add `--mongo`. The launcher remembers the rollback and skips that rejected commit on subsequent launches. A rollback changes application code. Back up private data before a release that changes a database format.

`node tools/release.cjs --check` prepares a tested version without starting the app. GitHub Actions runs repository checks on pushes and pull requests. Publishing an update consists of committing the source and pushing `main`. Users keep their own local data directory across releases. First-time installers need network access to obtain the repository and dependencies.

The checkout contains the application, public market observations, tests and rulebook. Passwords, session records, encryption keys, cache files and personal notebooks stay on the device. See [local storage and backup instructions](market-desk/README.md).

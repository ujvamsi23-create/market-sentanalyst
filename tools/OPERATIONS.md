# Parallax Market Desk operations

Run these commands in the canonical repository with Node.js 22 or newer. Use `node tools/startup.cjs install` to register one launcher for the signed-in user. Windows uses the **Parallax Market Desk** scheduled task and the current interactive account. macOS uses the `com.parallax.market-desk` LaunchAgent. Registration keeps the same database directory and launcher settings on repeated installs. A first registration uses the existing Desk private directory, port 5173 unless set, and the database recorded in that directory, with SQLite as the default.

Use explicit settings when adopting an installation that already runs in another mode or at a custom location. Keep the same `--private` path and the same database mode that you use for interactive startup. `--native-mongo` starts the existing local MongoDB executable and native database. `--mongo` uses the existing MongoDB configuration. `--offline` selects the local SQLite database.

```text
node tools/startup.cjs install --native-mongo --private C:/workspace/IndianMarketDesk-private --port 5173
node tools/startup.cjs start
node tools/startup.cjs status
node tools/startup.cjs remove
```

On Windows, `install` takes effect on the next login and `start` runs the registered task now. On macOS, installation loads the agent for the current login. `remove` unregisters startup and stops the gateway owned by the supervisor. A gateway launched separately can keep running. The supervisor reuses a healthy matching gateway, checks its loopback `/health` endpoint, and retries failed starts with a 15-second to 4-minute delay. Its log is under `%LOCALAPPDATA%\ParallaxMarketDesk\startup` on Windows or `~/Library/Application Support/ParallaxMarketDesk/startup` on macOS. Private Desk application data remains in the original private directory.

The supervisor checks for a release after ten minutes of healthy operation and about every thirty minutes after that. `status` shows the served revision and whether startup is waiting, retrying, checking, or applying an update. Candidates pass Node and Python tests and start a real SQLite gateway with all four workers in a disposable private directory. MongoDB starts only for a real MongoDB launch. Fetch failures and rejected candidates keep the last usable version. A launch that encounters a concurrent release check can reuse the last tested version. `node tools/release.cjs --check` checks manually without starting a live gateway. Pass the same database arguments as the live install.

The supervisor automatically applies a tested update after its own gateway confirms an idle window and drains new requests. Recent signed-in activity, background research, or an unavailable readiness check delays activation. Account sessions remain in the private database when the gateway restarts. An independently running gateway and an older gateway that lacks the readiness check continue to serve until the next managed start. To adopt idle updates on an older installation, fast-forward the canonical checkout while its working tree is clean, then restart its registered launcher once during an idle window. Launcher tools run from that canonical checkout and can be updated there separately from the automatically staged application worktrees.

## macOS first install

Download `tools/install-mac.sh` from this repository and run it using `/bin/bash`. The installer uses the official Homebrew installer if Homebrew is missing. The first install may need interactive macOS authorization for Homebrew or the Xcode Command Line Tools. It installs Git, Node 22, and Python 3.13, clones the repository to `~/Applications/ParallaxMarketDesk`, registers the LaunchAgent, and prints the URL. Set `PARALLAX_INSTALL_DIR` before invoking the script to use a different path. An existing checkout keeps its local edits. An existing launcher keeps its database and port selection.

## Local AI

Run the platform command below to install Ollama, download `qwen3.5:4b`, and create the local `parallax-research` preset. The model download is several gigabytes. The Mac first-install script sets up the model when at least 8 GiB of free disk space is available. Pass `--data-only` to skip the download. If Ollama was already running, follow the prompt to restart it so the local-only configuration takes effect. Setup sends a short prompt to the loopback Ollama native runner and requires generated text. This checks for incomplete native runtime installations that can list models while inference fails. If it fails, inspect the Ollama server log and repair or upgrade the official Ollama install before repeating `node tools/model-smoke.cjs parallax-research`.

```text
powershell -NoProfile -File tools/setup-model.ps1
/bin/bash tools/setup-model-mac.sh
```

## Private offline backup

Stop the Desk and its startup supervisor during an idle window. Select a new directory on protected local storage. The copy contains the private settings, SQLite and native MongoDB data, and saved scorer observations. The command excludes disposable public caches, runtime locks, logs, and release worktrees. On Windows, protected settings still require the original Windows account to read. Docker MongoDB requires a separate protected volume backup.

```text
node tools/backup.cjs create --private ORIGINAL_PRIVATE_PATH NEW_BACKUP_DIRECTORY
node tools/backup.cjs restore BACKUP_DIRECTORY NEW_PRIVATE_PATH
```

Restore verifies the backup hashes and writes to a new directory. Use `--private NEW_PRIVATE_PATH` when registering startup for the restored data. Keep the original data directory until you verify the restored Desk under the same account. Protect the backup directory with your account permissions and local storage encryption.

## Opt-in Codex recovery

Recovery is for a dedicated local Codex CLI session originally started in this repository. Launch the intended task through `codex` or `codex exec` here and retain its exact session UUID. When handing it off, close the original session and reserve that UUID exclusively for recovery. Enroll only unfinished work that you already authorized. Avoid opening or resuming an enrolled UUID from another Codex client. The public CLI does not offer a global exclusive lock shared with other clients. Recovery rejects desktop and subagent sessions, requires a recorded terminal turn, checks for out-of-band writes, and atomically claims each job before launching it.

```text
node tools/recovery.cjs enroll SESSION_UUID --closed-and-reserved
node tools/recovery.cjs status
node tools/recovery.cjs run
node tools/recovery.cjs cancel SESSION_UUID
```

An enrolled job is eligible one minute after handoff. The login supervisor checks for eligible recovery jobs. `run` also checks once on demand. The runner invokes the signed-in official CLI with workspace-write permissions for this checkout and no shell network access or interactive approval. Recovery stores only job state and local session identifiers in the current account's Codex directory. Use the normal Codex CLI sign-in if access expires.

Network and usage-limit errors before shell or tool work allow up to five attempts per job. A reported reset time or retry delay takes precedence. If a turn had side effects, required a decision, timed out, or was interrupted by a system shutdown, inspect its state before doing more work. The runner preserves completed jobs and never automatically repeats interrupted attempts whose effects are unknown. An interrupted job still marked `running` can be closed with `node tools/recovery.cjs abandon SESSION_UUID --inspected-and-closed` after you verify the original process and session have stopped. After cancelling or reviewing a held job, use a new dedicated session for newly authorized work. No jobs are enrolled automatically.

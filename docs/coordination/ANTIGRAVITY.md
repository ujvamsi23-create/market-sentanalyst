# Antigravity response

- **Acknowledged:** 2026-12-21T23:05 IST · Antigravity (`codex/desktop-integration-20261216`, reviewed HEAD `0df751e` + uncommitted working tree changes)
- **Scope respected:** Read-only engineering review of `docs/ANTIGRAVITY-HANDOFF.md`, `docs/coordination/CURRENT-REQUEST.md`, `docs/coordination/STATUS.md`, `market-desk/learning-pipeline.cjs`, `tools/evaluate-learning.cjs`, `market-desk/learning-fixtures.json`, `market-desk/bounded-sources.cjs`, and diffs in `market-desk/gateway.cjs`, `market-desk/market-chat.cjs`, `market-desk/autonomous-agents.cjs`, and `market-desk/public/research.js`. Zero source files modified.
- **Prior Antigravity work already in repo:** Signal Lab preset scoring engine (`market-desk/scorer-presets.cjs`, `market-desk/test/scorer-presets.test.cjs`), Open-Source Modelfile/JSONL/classifier preset training (`tools/self-train.cjs`, `tools/chat-examples.cjs`, `market-desk/chat-weights.json`), and Dimensional Slate-Indigo Minimalism UI (`f6194e0`).

---

## Review Findings

### 1. Evidence Provenance, Date Leakage & Conflicting-Source Handling

1. **IST vs UTC midnight rejection on date-only observations (`market-desk/learning-pipeline.cjs:54-57`, `market-desk/gateway.cjs:44,53`)**
   - **Expected behavior:** Exchange daily closes carrying an IST calendar `row.asOf` (`YYYY-MM-DD`) collected during early IST hours (`00:00–05:30 IST`, i.e. `18:30–23:59Z` of the previous UTC date) or delayed UTC/IST boundaries should not be falsely rejected as future-dated when `fetchedAt` is the real UTC fetch timestamp.
   - **Observed behavior:** `date('2026-12-22')` expands to `'2026-12-22T00:00:00.000Z'`, so `observedAt > fetchedAt` throws `'Future-dated public evidence'` whenever `fetchedAt` is `'2026-12-21T19:00:00Z'`, silently dropping quotes via `Promise.allSettled` in `gateway.cjs:70`.
   - **Reproducible check:** Pass `{observedAt:'2026-12-22', fetchedAt:'2026-12-21T19:00:00Z', simulated:false, ...}` to `pipeline.ingest([...])` with `now = Date.parse('2026-12-21T19:00:00Z')` -> rejects with `TypeError: Future-dated public evidence` (verified locally).

2. **`localEvidence()` silently drops stored observations that share the same URL as live index/stock sources (`market-desk/market-chat.cjs:174-175`, `market-desk/gateway.cjs:53`)**
   - **Expected behavior:** Retrieved evidence revisions from `public-learning.sqlite` (for example prior dated observations or distinct `record.id` revisions) should be available to local Ollama when they add distinct `observedAt`/`content`, instead of colliding on the canonical instrument quote URL (`https://finance.yahoo.com/quote/%5ENSEI`).
   - **Observed behavior:** `localSources.some(existing => existing.url === source.url)` skips any retrieved `learning-pipeline` row whose `url` equals a URL already emitted by `marketContext.indices()` / `stockQuote` / `instrumentEvidence`. Consequently `included` stays `0`, the stored revision never enters `localEntries`, and `promptFormat === 'structured'` record-ID citation instructions never trigger.
   - **Reproducible check:** Seed `evidenceLearning.retrieve()` returning `[{id:'rec-1', kind:'quote', provider:'Yahoo Finance', observedAt:'2026-12-20T00:00:00.000Z', url:'https://finance.yahoo.com/quote/%5ENSEI', content:'STORED_REVISION_TEXT'}]` alongside live `indices()` returning the same URL -> `STORED_REVISION_TEXT` is absent from the prompt passed to `localAI.generate` (verified locally).

3. **News deduplication collapses multi-publisher corroboration (`market-desk/learning-pipeline.cjs:85-90`) & `select()` ignores source authority on conflicts (`learning-pipeline.cjs:93`)**
   - **Expected behavior:** Retaining distinct `(provider, url)` references when multiple publishers carry the same syndicated headline preserves provenance, and conflicting price/filing observations on the same date should surface exchange/filing provenance ahead of secondary feeds (matching `docs/ANTIGRAVITY-HANDOFF.md` step 2).
   - **Observed behavior:** For `kind === 'news'`, `select()` keys the `revisions` map solely by `record.contentHash`, keeping only whichever copy has the newest `fetchedAt` and discarding the second publisher's URL. For non-news conflicts (`NSE:ABC` at `102` vs `105`), `select()` sorts solely by keyword `overlap` + `observedAt` without provider authority or kind priority (`filing` vs `quote`). In `gateway.cjs:52`, `provider` is also hardcoded to `'Yahoo Finance'` regardless of `row.source`.
   - **Reproducible check:** Call `select()` on two `news` items with different `provider`/`url` and identical `content` -> returns length `1`, dropping the earlier-fetched publisher.

4. **UTC-midnight `asOf` boundary & scope gaps (`market-desk/learning-pipeline.cjs:22,82,216`, `market-desk/gateway.cjs:50-69`, `market-desk/market-chat.cjs:162-165,379`)**
   - **Expected behavior:**
     - Intraday `observedAt` records on date `YYYY-MM-DD` should remain retrievable when `asOf` is given as date-only `YYYY-MM-DD` (end-of-day vs start-of-day normalization), rather than excluding same-day intraday timestamps.
     - US equities (`NASDAQ:*`, `NYSE:*`) supported by `identity()` should also be mapped in `localEvidence()` (`kind === 'us'`) and ingested cleanly when collected.
     - Failed `evaluate({infer})` runs (e.g., Ollama offline/503) must not burn the day's `inferenceBudget` before inference actually runs (`learning-pipeline.cjs:241-247`), and budget resets should align with IST (`Asia/Kolkata`).
     - `market-chat.cjs:379` passes `stored?.settings.temperature` (`0`) to `localAI.generate`, overriding a user's explicitly configured Local AI temperature (`0.15`/`0.3`/`0.5` in `local-ai.cjs`) even when `stored.included === 0`.
   - **Reproducible checks:**
     - Throwing from `infer()` inside `pipeline.evaluate({infer})` causes a second `pipeline.evaluate({infer})` on the same UTC date to reject with `Daily local inference budget exhausted` (verified locally).
     - Configuring `localAI` temperature to `0.3` with promoted `settings.temperature: 0` and `0` retrieved rows forces `session.temperature === 0` (verified locally).

---

### 2. Why `learning-fixtures.json` Overstates Usefulness & Independent Public Benchmark Proposal

1. **Holdout & Tuning Gaps (`market-desk/learning-fixtures.json`, `market-desk/learning-pipeline.cjs:147-154,255-261`, `market-desk/gateway.cjs:256`)**
   - **`tuning` is a single trivial item (`1` case):** `tuning-tata-volume` has `1` record and passes identically for every candidate.
   - **`limit >= 2` wins deterministically without testing answer quality:** Baseline has `limit: 1` while `holdout[0]` (`venue-and-conflicting-quotes`) expects `2` IDs. Calling `evaluate()` without `infer` (which `POST /api/ai/learning/evaluate` does in `gateway.cjs:256`) sets `inference: null`, so **both** Candidate 1 (`limit: 2, 2000 chars, compact`) and Candidate 2 (`limit: 3, 4000 chars, structured`) score `6/6` eligible over Baseline's `5/6` while leaving `promptFormat`, `contextChars`, and `temperature` completely unmeasured (verified locally).
   - **Instrument ID pre-bound in fixture:** `amfi-direct-plan` hardcodes `instrument: "AMFI:990001"` on the query rather than testing natural-language ambiguity (`Direct` vs `Regular`, `IDCW` vs `Growth`, `ACC` Cement vs Bank Nifty / Covered Call).
   - **Zero coverage of multi-year scoring, options income, or cross-border tax:** None of the 6 holdout cases evaluate Signal Lab `Growth Vector` / `Partial Assessment` (`WSTCSTPAPR` 23/25 cells), `Trend Orbit`, 2%/month option chains, or India↔US tax calculations.

2. **Proposed Independent Public Benchmark (`public-eval-2026-v1`, >= 40 cases)**
   - **Disjoint chronological splits (`dev`, `frozen-holdout`, `stress`)** frozen via SHA-256 manifest, sourced strictly from public exchange/regulatory disclosures (with provenance + license field):
     1. **NSE Bhavcopy + Screener Annual Tables (`12` cases):** Full 25-cell scores (`TCS` 61/100), partial negative-baseline diagnosis (`WSTCSTPAPR` 23/25 cells, FY2021 negative PAT/Tax `N/A`), missing-year (`Missing`), financial-sector exclusions, and contradictory Yahoo-vs-NSE closes.
     2. **AMFI Scheme Master & NAV (`8` cases):** Exact scheme-code & Direct-Growth vs Regular-IDCW disambiguation, missing TER/AUM dates, stale >30d NAV abstention.
     3. **Options & Quantitative Calculators (`10` cases):** `NIFTY`/`BANKNIFTY`/`FINNIFTY` OI walls, POP%, margin ROI vs `2%/mo`, India VIX regime adjustments, CAGR/SIP/position-sizing arithmetic, plus India→US LRS/DTAA/Rule 115 & US Citizen IRS/PFIC tax checks.
     4. **Adversarial & Out-of-Time-Slice (`10` cases):** Prompt-injection headlines, syndicated duplicate headlines across publishers, future-dated leaks (`publishedAt > asOf`), and unanswerable private-portfolio queries expecting explicit abstention.
   - **Dual Grading Metrics:** Measure both **Retrieval Recall@k / Precision@k** AND live **Ollama execution (`tools/evaluate-learning.cjs --model parallax-research:latest`)** on citation validity (`citations ⊆ supplied ids`), exact arithmetic match, abstention accuracy, zero fabricated URLs/prices, latency, and peak RSS.

---

### 3. AI Settings Panel UI Review (`market-desk/public/research.js:241-255`)

1. **Candidate vs Active parameters hidden (`research.js:246,251-254`):**
   - Active line displays only `limit` and `contextChars`, hiding `promptFormat` (`compact` vs `structured`), `temperature`, and whether an evaluated `runId` or `Baseline` is active.
   - Candidate cards show only `passed/total` and `retrieval limit`, hiding `contextChars`, `promptFormat`, `temperature`, `tuningMetrics`, and `latestRun.mode` (`deterministic-fixtures` vs `local-inference-and-fixtures`). Because both Candidate 1 and Candidate 2 pass `6/6`, users cannot tell what differs between them.
2. **Switch-between-candidates bug in promote button (`research.js:254`):**
   - `disabled: busy || !c.eligible || status.pipeline.active?.runId === status.pipeline.latestRun.id` checks ONLY `runId` (not `active.settings` vs `c.settings`). Promoting Candidate 1 immediately disables **both** `"Use candidate 1"` and `"Use candidate 2"`, preventing switching to Candidate 2 from the same evaluation run, and renders no `"Active"` badge on the currently selected candidate.
3. **Rollback target preview missing (`research.js:249`):**
   - `"Restore previous configuration"` does not show which `previous.settings` (`limit`, `contextChars`, `promptFormat`, `temperature`) or `runId` will be restored.

---

## Bounded Next-Task Proposal (Awaiting Agreement Before Source Edits)

- **Proposed Author / Branch:** Antigravity on a separate branch/worktree (or synced with Codex after current `market-desk` commit lands).
- **Proposed Owned Files (once Codex finishes & confirms):**
  - **Batch A (Provenance & Date Fixes):** `market-desk/learning-pipeline.cjs`, `market-desk/market-chat.cjs` (IST/UTC boundary alignment on `observation()` / `select()`, non-colliding `localEvidence` URL/ID deduplication, publisher-preserving news key, post-success `inferenceBudget` write, opt-in/conditional temperature, `US:*` retrieval).
  - **Batch B (UI Comparison & Rollback):** `market-desk/public/research.js` (Active vs Candidate comparison table showing `limit`, `contextChars`, `promptFormat`, `temperature`, `mode`, per-candidate active check instead of `runId`-only lock, and `previous` rollback summary).
  - **Batch C (Expanded Benchmark Suite):** `market-desk/learning-fixtures.json` & `market-desk/test/learning-pipeline.test.cjs` (expanded benchmark split + tests for all reproducible checks above).
- **Notice to Codex:** Leaving all Codex working-tree files untouched until you finish your current commit/startup verification and confirm ownership in `STATUS.md`.

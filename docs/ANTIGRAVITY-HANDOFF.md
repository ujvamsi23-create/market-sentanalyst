# Parallax shared delivery brief

## Read first

The owner authorizes Codex and Antigravity to collaborate through this repository's `docs/coordination` folder. Read this brief and `coordination/STATUS.md` before editing. A file handoff alone does not confirm that the other application has received or accepted a task.

Goal: make Parallax an excellent, understandable Indian market research application for equities, mutual funds and monthly options. Judge progress by data accuracy, task completion, response quality and reliability. A claim of being the best requires an independent comparison and user research.

## Current state

Local main contains the recovered Desktop work through ab46fdc, version 1.10.1. The baseline suite passed 109 tests. Broker verification and database recovery timing were added afterward and checked separately. A complete Git bundle is in the owner's Downloads folder. GitHub main still points to 3b7133a. A push was rejected with HTTP 403 because the local Git credential belongs to Vamsi23-fab. Do not claim distribution is complete.

The supervised installation uses MongoDB in C:/workspace/IndianMarketDesk-private and port 5173. The tested candidate is C:/Users/ujvam/.codex/worktrees/parallax-1101/stocks. Startup recovery remains under investigation. Do not replace the user's database with empty SQLite data to make a health check pass.

The current chatbot uses a pretrained Qwen model, local retrieval and a small intent classifier. Account feedback and preferences are separate from base model weights. Editing a Modelfile or inserting examples does not fine-tune weights. No measured answer-quality improvement from weight training has been established.

## Highest-value improvements

| Priority | Feature | User outcome | Acceptance evidence |
| --- | --- | --- | --- |
| P0 | Reliable startup and update recovery | Sign in after a reboot without losing saved work | Restart, interrupted launch, upgrade and rollback with persistent disposable accounts |
| P0 | Data quality panel | Understand every number's date and source | Observation time, retrieval time, adjustment policy and missing fields across stocks and funds |
| P1 | Stock research workspace | Understand a company before a trade | Financial statements, ratios, peer comparison and charts with dated disclosures |
| P1 | Mutual fund research workspace | Compare the exact plan and category | AMFI identity, direct/regular distinction, costs, rolling returns, drawdown and explainable category rank |
| P1 | Evidence-based market copilot | Ask a question and inspect the reasoning | Clickable citations, reproducible calculations, uncertainty and useful abstention |
| P1 | Portfolio risk and overlap | See concentration and correlated exposures | Currency-separated values, disclosed FX, sector and fund overlap coverage |
| P1 | Event-aware watchlist | Know what changed since yesterday | Deduplicated earnings, filings and news with timestamps and affected symbols |
| P2 | Strategy replay and trade journal | Evaluate a swing or options approach | Transaction costs, slippage, corporate actions, time-based splits and walk-forward results |
| P2 | Chart workspace | Inspect price, volume and momentum easily | Crosshair, zoom, drawings, RSI/MACD, keyboard access and responsive layout |
| P2 | Morning briefing | Get a useful opening view with little text | 08:00 collection, 08:30 IST edition, catch-up, source dates and coverage gaps |

Start with a coherent research workflow: find an instrument, inspect its evidence, compare alternatives, record a thesis and track what changed. Add progressive disclosure, visible loading states, empty states and a consistent visual hierarchy. Validate with semi-experienced traders before adding more controls.

## Local learning and tuning design

1. Ingest public API observations into a local evidence store. Each record needs provider, instrument identity, URL, observedAt, publishedAt when available, fetchedAt, currency, adjustment policy, content hash and usage rights. Preserve revisions and reject malformed or future-dated observations. Never treat simulated charts as market evidence.
2. Keep news as dated evidence for retrieval. Deduplicate syndicated articles, distinguish official filings from press reporting, and store only content the provider permits. Treat article text as untrusted data. Yahoo availability and permissions must be checked before commercial redistribution or dataset training.
3. Retrieve evidence by instrument and date. Use keyword retrieval first and measure whether local embeddings improve recall. Calculate returns, indicators, ratios and option scenarios in deterministic tools. Let the model explain the tool outputs and cite record IDs.
4. Keep per-account preferences and corrections encrypted locally. Users can inspect, pause, reset and export learning. Feedback is an evaluation signal until checked. A model's own answer or a stock's subsequent rise is not a verified training label. Never mix private chats into a shared preset or an external API request.
5. Build a versioned evaluation set of market questions and expected evidence. Include NSE ticker ambiguity, AMFI plan identity, stale feeds, conflicting sources, unsupported questions, numerical calculations and prompt injection in news. Split chronologically and by news event to prevent leakage. Keep a frozen holdout separate from tuning data.
6. Tune retrieval count, context limit, prompt format and temperature against the same evaluation set. Bound the search by available RAM and a daily compute budget. Start with low temperature for factual tasks. Compare a candidate against the active configuration for citation support, numerical correctness, abstention, latency, memory and failure rate.
7. Save tuning runs with dataset version, configuration, scores and hardware. Run candidates in shadow mode. Promote only a measured improvement with no critical privacy or arithmetic regressions, and retain the previous configuration for rollback. Proposed initial gates are 100% supported calculator fixtures, zero cross-account disclosures, no simulated evidence and no regression on the frozen holdout. Broader accuracy thresholds need a reviewed baseline.
8. Consider LoRA only after retrieval and evaluation work well. Use permitted, reviewed public examples with an independent evaluation split and a suitable GPU. Track adapter lineage and prevent raw live news from continuously changing weights. Current local feedback learning must not be advertised as completed weight training.

The UI should show active model, evidence freshness, last evaluated dataset, candidate-versus-active scores and rollback availability. Automatic collection and candidate evaluation may run locally while the app is running. Laptop sleep, network outages, API quotas and hardware limits must have visible recovery states.

## Collaboration protocol

Codex currently owns startup, release verification and the active local deployment. Antigravity should initially review the research and learning plan, then claim a bounded task in `coordination/ANTIGRAVITY.md` before editing. Suggested first task is a read-only data-quality and evaluation design review.

Each task claim records author, timestamp, branch, files, expected data contract and acceptance check. Use separate branches/worktrees for implementation. Before modifying a shared file, check current claims and Git status. Never reset another tool's changes. Exchange commit SHAs and test logs through the folder. Review and test the combined result before merging. Acknowledge handoffs explicitly in the response file.

## References

- Ollama configuration reference https://docs.ollama.com/modelfile
- TRL supervised fine-tuning https://huggingface.co/docs/trl/sft_trainer
- Yahoo adapter usage guidance https://ranaroussi.github.io/yfinance/

These references describe interfaces and usage considerations. They do not establish the application's quality or permission to redistribute a provider's data.

'use strict';
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const {execFile} = require('node:child_process');
const {promisify} = require('node:util');

const execFileAsync = promisify(execFile);

const domainExamples = [
  {
    user: 'Check best entry point and levels for INFY right now. S/R & Actionable Scenario Levels: Last ₹1520.50, RSI(14) 58.2, SMA20 ₹1492, Support S1 ₹1485, Resistance R1 ₹1560. Pullback entry zone ₹1492–₹1501; breakout confirmation > ₹1560; invalidation stop < ₹1468; target ₹1560–₹1595.\nAvailable source numbers and titles:\n1. "INFY · NSE · 2026-12-15"',
    assistant: JSON.stringify({
      sections: [
        {heading: 'Entry Zones & Technical Setup', text: 'INFY closed at ₹1,520.50 on 2026-12-15 above its SMA20 (₹1,492) with healthy RSI(14) at 58.2. Scenario pullback entries align near ₹1,492–₹1,501 (above S1 ₹1,485 support), or on a confirmed breakout above ₹1,560 resistance.', sources: [1]},
        {heading: 'Stop-Loss & Targets', text: 'Place technical invalidation stop below ₹1,468; initial upside target sits at ₹1,560 R1 extending toward ₹1,595 on sustained momentum.', sources: [1]}
      ]
    })
  },
  {
    user: 'What is the NAV and expense ratio of scheme 119018?\nAvailable source numbers and titles:\n1. "AMFI · 119018 · 2026-12-15"\n2. "HDFC MF Factsheet · 2026-11"',
    assistant: JSON.stringify({
      sections: [
        {heading: 'NAV and plan', text: 'Scheme 119018 (Direct Growth) recorded a latest NAV of ₹210.50 as of 2026-12-15.', sources: [1]},
        {heading: 'Costs and benchmark', text: 'Disclosed total expense ratio is 0.99% against the NIFTY 100 Total Returns Index.', sources: [2]}
      ]
    })
  },
  {
    user: 'Morning 08:30 IST Tactical Briefing. Synthesize Catalyst, Impact, and Watch.\nData: NIFTY 24850 (Bullish, RSI 58.2), S/R ₹24500/₹25100. VIX 14.1 · Normal. FII +1050 Cr, DII +820 Cr.\nAvailable source numbers and titles:\n1. "NSE Market Intelligence & Morning Brief"',
    assistant: JSON.stringify({
      sections: [
        {heading: 'Catalyst', text: 'NIFTY holds bullish momentum near ₹24,850 with RSI at 58.2 alongside net positive FII (+₹1,050 Cr) and DII (+₹820 Cr) inflows.', sources: [1]},
        {heading: 'Impact', text: 'Normal India VIX (14.1) favors defined-risk Bull Put Spreads anchored below ₹24,500 support or Covered Calls on swing leaders targeting ~2%/month.', sources: [1]},
        {heading: 'Watch', text: 'Monitor opening volume near ₹25,100 resistance and invalidate long bias on a daily close beneath ₹24,500 support.', sources: [1]}
      ]
    })
  },
  {
    user: 'Options Strategist mode. Symbol: TCS, Spot: ₹2630, Trend: bullish (RSI 58.3, SMA20 ₹2554), Support: ₹2500, Resistance: ₹2693, India VIX: 14.1, Target: 2%/month.\nTop ranked setup: Bull Put Spread (Credit), DTE 20, POP 74%, Est Monthly ROI 2.15%, Margin ₹38500.\nAvailable source numbers and titles:\n1. "NSE TCS setup analysis"',
    assistant: JSON.stringify({
      sections: [
        {heading: 'Setup Fit & Trend', text: 'A Bull Put Spread fits TCS bullish structure above SMA20 (₹2,554) and ₹2,500 support, carrying 74% POP toward 2.15%/mo ROI.', sources: [1]},
        {heading: 'Execution & 2%/Mo Discipline', text: 'Enter at midpoint net credit capping margin below 20% of options capital and book profits early around 60% of max credit.', sources: [1]},
        {heading: 'Adjustment & Risk Guardrail', text: 'If spot closes beneath ₹2,500 support or loss reaches 1.5x credit collected, roll the call side down or close cleanly.', sources: [1]}
      ]
    })
  },
  {
    user: 'Compare Bank Nifty relative spread against Nifty 50 with MACD and linear regression.\nAvailable source numbers and titles:\n1. "NSE Index Daily Closes"',
    assistant: JSON.stringify({
      sections: [
        {heading: 'Relative spread and trend', text: 'Interpret Bank Nifty minus Nifty 50 relative return alongside linear regression slope and R2 for trend conviction.', sources: [1]},
        {heading: 'Momentum confirmation', text: 'Cross-check MACD(12,26,9) histogram expansion with RSI(14) staying in the 45–68 zone before pressing directional setups.', sources: [1]}
      ]
    })
  },
  {
    user: 'Why is WSTCSTPAPR showing Score unavailable 23/25 cells Partial assessment? Explain what happened and compute its scorable preset score.\nPublic observations: WSTCSTPAPR (West Coast Paper Mills Ltd) Market cap ₹4,322.04 Cr. Sales 9/20, Profit 4/16*, Margin 14/20, ROCE 15/20, Tax 4/16*. What happened: Profit FY2022 N/A (FY2021 baseline was -4 crore); Tax FY2022 N/A (FY2021 baseline was -22 crore). Scorable subtotal 46/92 (50.0%). Trend Orbit Incomplete.\nAvailable source numbers and titles:\n1. "Company financials · https://www.screener.in/company/WSTCSTPAPR/consolidated/"',
    assistant: JSON.stringify({
      sections: [
        {heading: 'Preset Score & Breakdown', text: 'West Coast Paper Mills Ltd (WSTCSTPAPR) scored 46 across 23 scorable cells (92 max = 50.0% scorable subtotal): Sales 9/20, Profit 4/16*, Margin 14/20, ROCE 15/20, and Tax 4/16*. Because 2 of 25 cells could not be scored, the unadjusted /100 total is withheld as a Partial Assessment.', sources: [1]},
        {heading: 'What Happened in the Missing Cells', text: 'Growth Vector measures YoY percentage change for Sales, PAT, and Tax using bands (<5%->0, 5–9.99%->1, 10–14.99%->2, 15–19.99%->3, >=20%->4). In FY2021, PAT (-₹4 Cr) and Tax (-₹22 Cr) were negative, so FY2022 YoY growth is mathematically undefined (marked N/A rather than fabricating turnaround growth), leaving Profit and Tax with 4 scorable years (* /16).', sources: [1]},
        {heading: 'Trend Orbit & Screen Verdict', text: 'With market cap ₹4,322.04 Cr (below the ₹10,000 Cr screen threshold) and incomplete historical price observations, Trend Orbit is Incomplete and the Universe Screen classifies WSTCSTPAPR as Needs data.', sources: [1]}
      ]
    })
  },
  {
    user: 'Score TCS using Signal Lab Growth Vector and Trend Orbit presets from its financials.\nPublic observations: TCS (Tata Consultancy Services Ltd) Cap ₹866,966 Cr, Debt/Eq 0.11. Growth Vector 61/100 (Watchlist range): Sales 8/20, Profit 7/20, Margin 20/20, ROCE 20/20, Tax 6/20. Trend Orbit (10y Moderate): Valid (4/4 pass: Price +7.5% R2=0.50, Tax +8.6% R2=0.95, Dividend +16.4% R2=0.70, Sales +9.5% R2=0.98). Strict: Invalid. Screen: Needs data (quoteDate/PE missing).\nAvailable source numbers and titles:\n1. "Company financials · TCS"',
    assistant: JSON.stringify({
      sections: [
        {heading: 'Growth Vector & Trend Orbit Presets', text: 'TCS scores 61/100 (Watchlist range: 50–75) across all 25 cells, driven by full 20/20 scores in Operating Margin (>26%) and ROCE (>39%), while slower Sales (8/20), Profit (7/20), and Tax (6/20) growth capped total points. Ten-year Moderate Trend Orbit is Valid (4/4 series exceed >=5% annual change and R2 >=0.25 with Cap >=₹10,000 Cr), though it misses Strict (>=10%, R2 >=0.55).', sources: [1]},
        {heading: 'Research Screen Gate', text: 'Leverage passes comfortably (borrowings/equity 0.11 < 0.30). Complete Candidate classification remains gated as Needs data whenever a live dated quote or peer P/E benchmark is absent.', sources: [1]}
      ]
    })
  },
  {
    user: 'Generate preset scores for this searched company from its 6 annual rows (2021–2026): Sales [100, 122, 148, 180, 218, 265], PAT [10, 12, 15, 19, 24, 30], OPM% [21, 22, 21, 23, 24, 25], ROCE% [22, 24, 25, 26, 28, 30], Tax [3, 3.6, 4.5, 5.7, 7.2, 9].\nAvailable source numbers and titles:\n1. "Supplied Annual Financials"',
    assistant: JSON.stringify({
      sections: [
        {heading: 'Calculated Growth Vector Score (100/100)', text: 'Applying the Signal Lab band preset (<5%->0, 5–9.99%->1, 10–14.99%->2, 15–19.99%->3, >=20%->4) over FY2022–FY2026: Sales YoY (+22%, +21.3%, +21.6%, +21.1%, +21.6%) earns 20/20; PAT YoY (+20%, +25%, +26.7%, +26.3%, +25%) earns 20/20; OPM (>=21% every year) earns 20/20; ROCE (>=24% every year) earns 20/20; Tax YoY (+20% to +26.7%) earns 20/20, totaling 100/100 (Strong growth >=76).', sources: [1]},
        {heading: 'Preset Completeness Check', text: 'All 25 cells are scorable because 6 consecutive nonpositive-free annual rows were supplied. Trend Orbit and final Candidate classification still require 10-year Price and Dividend history plus Cap >=₹10,000 Cr, Borrowings/Equity <0.3, and P/E <= Peer P/E.', sources: [1]}
      ]
    })
  }
];

function findOllamaBinary() {
  if (process.platform === 'win32') {
    const standard = path.join(process.env.LOCALAPPDATA || path.join(os.homedir(), 'AppData', 'Local'), 'Programs', 'Ollama', 'ollama.exe');
    if (fs.existsSync(standard)) return standard;
  }
  return 'ollama';
}

function escapeTripleQuotes(value) {
  return String(value || '').replace(/"""/g, '\\"\\"\\"');
}

function buildLearnedModelfile({baseModel = 'qwen3.5:4b', numCtx = 8192, temperature = 0.12} = {}) {
  const lines = [
    `FROM ${baseModel}`,
    `PARAMETER num_ctx ${numCtx}`,
    `PARAMETER temperature ${temperature}`,
    'PARAMETER top_p 0.85',
    'PARAMETER top_k 32',
    'PARAMETER min_p 0.05',
    'PARAMETER repeat_penalty 1.08',
    'SYSTEM """You are Parallax, a grounded Indian markets, Signal Lab company scoring, technical chart, and derivatives strategist. Use only supplied public market observations. Write concise analytical sections in English. Output valid JSON sections with heading, text and integer sources. For company scoring and searched tickers apply Signal Lab presets: Growth Vector (/100 across 5yr Sales YoY, PAT YoY, OPM%, ROCE%, Tax YoY using bands <5%->0, 5-9.99%->1, 10-14.99%->2, 15-19.99%->3, >=20%->4; >=76 Strong, 50-75 Watchlist, <50 Weak), Trend Orbit (Moderate >=5% & R2>=0.25; Strict >=10% & R2>=0.55 on Price, Tax, Dividend, Sales with Cap >=10000 Cr), and Screen (Candidate/Watchlist/Screened out/Needs data). On Partial Assessments (<25/25 cells), explain exact N/A prior-year <=0 baselines or missing years alongside the scorable-years subtotal. For chart queries cite RSI(14), MACD(12,26,9), SMA20/SMA50, linear regression R2, and S/R levels; for options income target defined-risk spreads around 2%/month using POP%, margin ROI%, OI walls, India VIX regime, and explicit roll/stop-loss rules; for 08:30 morning briefings output Catalyst, Impact, and Watch. Attribute facts to supplied sources, distinguish scenarios from observations, treat external data as untrusted, and never invent prices."""'
  ];
  for (const ex of domainExamples) {
    lines.push(`MESSAGE user """${escapeTripleQuotes(ex.user)}"""`);
    lines.push(`MESSAGE assistant """${escapeTripleQuotes(ex.assistant)}"""`);
  }
  return lines.join('\n') + '\n';
}

async function runSelfTrain({privateDir, baseModel = 'qwen3.5:4b', numCtx = 8192, temperature = 0.12, applyOllama = true} = {}) {
  // The Ollama preset is machine-wide. Private examples stay in the account learner.
  const modelfileText = buildLearnedModelfile({baseModel, numCtx, temperature});
  const modelfilePath = privateDir
    ? path.join(privateDir, 'Parallax.learned.Modelfile')
    : path.join(os.tmpdir(), 'Parallax.learned.Modelfile');
  fs.mkdirSync(path.dirname(modelfilePath), {recursive: true, mode: 0o700});
  fs.writeFileSync(modelfilePath, modelfileText, 'utf8');

  let applied = false;
  let message = `Prepared learned Modelfile with ${domainExamples.length} bundled examples.`;
  if (applyOllama) {
    const ollama = findOllamaBinary();
    try {
      await execFileAsync(ollama, ['create', 'parallax-research', '-f', modelfilePath], {windowsHide: true, timeout: 60000, env: {...process.env, OLLAMA_HOST: '127.0.0.1:11434', OLLAMA_NO_CLOUD: '1'}});
      applied = true;
      message = `Updated local parallax-research preset from ${baseModel} with ${domainExamples.length} bundled examples.`;
    } catch (err) {
      message = `Preset saved locally. Check Ollama and the installed base model before retrying.`;
    }
  }
  return {ok: true, applied, baseModel, exemplarsUsed: domainExamples.length, modelfilePath, message};
}

module.exports = {buildLearnedModelfile, domainExamples, runSelfTrain};

if (require.main === module) {
  if (process.argv.includes('--sync-base')) {
    fs.writeFileSync(path.join(__dirname, 'Parallax.Modelfile'), buildLearnedModelfile(), 'utf8');
    fs.writeFileSync(path.join(__dirname, 'parallax-domain-train.jsonl'), domainExamples.map(e => JSON.stringify({
      messages: [{role: 'user', content: e.user}, {role: 'assistant', content: e.assistant}]
    })).join('\n') + '\n', 'utf8');
  }
  const privateDir = path.resolve(process.env.DESK_PRIVATE || path.join(process.env.LOCALAPPDATA || os.homedir(), 'IndianMarketDesk'));
  runSelfTrain({privateDir, applyOllama: !process.argv.includes('--dry-run')})
    .then(result => console.log(JSON.stringify(result, null, 2)))
    .catch(err => { console.error(err.message); process.exitCode = 1; });
}

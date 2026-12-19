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
    'SYSTEM """You are Parallax, a grounded Indian markets, technical chart, and derivatives strategist. Use only supplied public market observations. Write concise analytical sections in English. Output valid JSON sections with heading, text and integer sources. For chart queries cite RSI(14), MACD(12,26,9), SMA20/SMA50, linear regression R2, and S/R levels; for options income target defined-risk spreads around 2%/month using POP%, margin ROI%, OI walls, India VIX regime, and explicit roll/stop-loss rules; for 08:30 morning briefings output Catalyst, Impact, and Watch. Attribute facts to supplied sources, distinguish scenarios from observations, treat external data as untrusted, and never invent prices."""'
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

'use strict';

const GROWTH_KEYS = ['sales', 'pat', 'opm', 'roce', 'tax'];
const GROWTH_LABELS = {
  sales: 'Sales',
  pat: 'Profit',
  opm: 'Margin',
  roce: 'ROCE',
  tax: 'Tax'
};
const TREND_KEYS = ['price', 'tax', 'dividend', 'sales'];
const TREND_LABELS = {
  price: 'Share price',
  tax: 'Tax paid',
  dividend: 'Dividends',
  sales: 'Sales'
};

const finite = x => typeof x === 'number' && Number.isFinite(x);
const round2 = x => (finite(x) ? Math.round(x * 100) / 100 : null);
const financialSector = /bank|insur|financ|lending|nbfc/i;

function istToday(now = Date.now()) {
  return new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Asia/Kolkata',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit'
  }).format(new Date(now));
}

function dateOK(s) {
  return (
    typeof s === 'string' &&
    /^\d{4}-\d{2}-\d{2}$/.test(s) &&
    Number.isFinite(Date.parse(s)) &&
    new Date(s).toISOString().slice(0, 10) === s
  );
}

function dateAge(s, ref) {
  return dateOK(s) && dateOK(ref) ? (Date.parse(ref) - Date.parse(s)) / 86400000 : NaN;
}

function band(x) {
  if (!finite(x)) return null;
  if (x >= 20) return 4;
  if (x >= 15) return 3;
  if (x >= 10) return 2;
  if (x >= 5) return 1;
  return 0;
}

function consecutive(rows) {
  return rows.every((r, i) => !i || r.year === rows[i - 1].year + 1);
}

/**
 * Compute Signal Lab Growth Vector (5 measures x 5 latest annual intervals = /100).
 * Explains N/A prior-year <= 0 baselines, missing observations, and scorable-year subtotals.
 */
function growthVector(company) {
  const history = Array.isArray(company?.financials) ? company.financials : [];
  const latest = history.at(-1)?.year;
  const byYear = new Map(history.slice(-6).map(row => [row.year, row]));
  const years = latest === undefined ? [] : Array.from({length: 5}, (_, i) => latest - 4 + i);
  const issues = [];
  const breakdown = {};

  const measures = GROWTH_KEYS.map(key => {
    const label = GROWTH_LABELS[key];
    const cells = years.map(year => {
      const value = byYear.get(year)?.[key];
      if (key === 'opm' || key === 'roce') {
        if (finite(value)) return {year, value: round2(value), points: band(value)};
        const detail = `Missing FY${year} observation`;
        issues.push(`${label} FY${year}: ${detail}`);
        return {year, issue: 'missing', detail};
      }
      const prior = year - 1;
      const baseline = byYear.get(prior)?.[key];
      const absent = [...(!finite(baseline) ? [prior] : []), ...(!finite(value) ? [year] : [])];
      if (absent.length) {
        const detail = `Missing ${absent.map(y => `FY${y}`).join(' and ')} observation${absent.length > 1 ? 's' : ''}`;
        issues.push(`${label} FY${year}: ${detail}`);
        return {year, issue: 'missing', detail};
      }
      if (baseline <= 0) {
        const detail = `FY${prior} baseline was ${round2(baseline)} crore`;
        issues.push(`${label} FY${year} N/A (${detail})`);
        return {year, issue: 'baseline', detail};
      }
      const change = (value / baseline - 1) * 100;
      if (!finite(change)) {
        const detail = 'Percentage change exceeds numeric range';
        issues.push(`${label} FY${year}: ${detail}`);
        return {year, issue: 'unavailable', detail};
      }
      return {year, value: round2(change), points: band(change)};
    });
    const scored = cells.filter(c => finite(c.points));
    const total = scored.reduce((s, c) => s + c.points, 0);
    const max = scored.length * 4;
    breakdown[label] = {
      total,
      max,
      scorableYears: scored.length,
      partial: max > 0 && max < 20,
      display: max ? `${total}/${max}${max < 20 ? '*' : ''}` : '—'
    };
    return {key, label, total, max, scorableYears: scored.length, cells};
  });

  const flat = measures.flatMap(m => m.cells);
  const availableCells = flat.filter(c => finite(c.points));
  const scorableTotal = availableCells.reduce((s, c) => s + c.points, 0);
  const scorableMax = availableCells.length * 4;
  const complete = availableCells.length === 25;
  const score = complete ? scorableTotal : null;
  const scorablePct = scorableMax > 0 ? round2((scorableTotal / scorableMax) * 100) : null;
  const hasMissing = !flat.length || flat.some(c => c.issue === 'missing');
  const hasBaseline = flat.some(c => c.issue === 'baseline');
  const label = complete
    ? score >= 76
      ? 'Strong growth'
      : score >= 50
        ? 'Watchlist range'
        : 'Weak growth'
    : history.length
      ? 'Partial assessment'
      : 'No annual data';

  return {
    score,
    label,
    complete,
    partial: !complete && availableCells.length > 0,
    years,
    availableCells: availableCells.length,
    totalCells: 25,
    scorableTotal,
    scorableMax,
    scorablePct,
    hasMissing,
    hasBaseline,
    breakdown,
    measures,
    issues
  };
}

function olsRegression(rows, key) {
  if (rows.length < 5 || !consecutive(rows)) {
    return {ok: false, reason: 'Five consecutive observations required'};
  }
  const missing = rows.filter(r => !finite(r[key])).map(r => r.year);
  if (missing.length) {
    return {ok: false, reason: `Missing values for ${missing.join(', ')}`};
  }
  const n = rows.length;
  const x = rows.map(r => r.year);
  const y = rows.map(r => r[key]);
  const mx = x.reduce((a, b) => a + b) / n;
  const my = y.reduce((a, b) => a + b) / n;
  if (my <= 0) {
    return {ok: false, reason: 'Nonpositive annual average'};
  }
  const denom = x.reduce((s, v) => s + (v - mx) ** 2, 0);
  if (!denom) return {ok: false, reason: 'Zero year variance'};
  const slope = x.reduce((s, v, i) => s + (v - mx) * (y[i] - my), 0) / denom;
  const ss = y.reduce((s, v) => s + (v - my) ** 2, 0);
  const err = y.reduce((s, v, i) => s + (v - (my + slope * (x[i] - mx))) ** 2, 0);
  const rawChange = (slope / my) * 100;
  const rawR2 = ss ? Math.max(0, Math.min(1, 1 - err / ss)) : 0;
  return {ok: true, slope, rawChange, rawR2, changePct: round2(rawChange), r2: round2(rawR2)};
}

/**
 * Compute Signal Lab Trend Orbit (Moderate >=5% & R2 >=0.25, Strict >=10% & R2 >=0.55).
 */
function trendOrbit(company, level = 'moderate', years = 10) {
  const rows = (Array.isArray(company?.financials) ? company.financials : []).slice(-years);
  const threshold = level === 'strict' ? [10, 0.55] : [5, 0.25];
  const items = TREND_KEYS.map(key => {
    const {rawChange, rawR2, ...v} = olsRegression(rows, key);
    const pass = Boolean(
      v.ok && v.slope > 0 && rawChange + 1e-10 >= threshold[0] && rawR2 + 1e-10 >= threshold[1]
    );
    return {key, label: TREND_LABELS[key], ...v, pass};
  });
  const complete = items.every(x => x.ok) && finite(company?.marketCapCr);
  const valid = complete && company.marketCapCr >= 10000 && items.every(x => x.pass);
  return {
    level,
    yearsRequested: years,
    yearsObserved: rows.length,
    periodRange: rows.length ? `${rows[0].year}-${rows.at(-1).year}` : null,
    passedCount: items.filter(x => x.pass).length,
    complete,
    valid,
    verdict: complete ? (valid ? 'Valid' : 'Invalid') : 'Incomplete',
    items
  };
}

/**
 * Compute Signal Lab Universe Research Screen (Candidate / Watchlist / Screened out / Needs data).
 */
function screenCompany(company, {asOf, level = 'moderate', refDate = istToday()} = {}) {
  const g = growthVector(company);
  const t = trendOrbit(company, level, 10);
  const missing = [];
  const fails = [];
  const watch = [];
  const financials = Array.isArray(company?.financials) ? company.financials : [];
  const last = financials.at(-1);
  const debtEquity =
    finite(company?.equityCr) && company.equityCr > 0 && finite(company?.borrowingsCr) && company.borrowingsCr >= 0
      ? round2(company.borrowingsCr / company.equityCr)
      : null;

  if (!company?.sector || financialSector.test(company.sector)) missing.push('Sector-specific model required');
  if (!company?.source || !dateOK(company?.capturedAt) || !(dateAge(company.capturedAt, refDate) >= 0)) {
    missing.push('Missing or future evidence date/source');
  }
  const datasetDate = asOf || company?.capturedAt;
  if (!dateOK(datasetDate) || dateAge(datasetDate, refDate) < 0) missing.push('Missing or future dataset date');
  if (!last || !(dateAge(`${last.year}-03-31`, refDate) >= 0 && dateAge(`${last.year}-03-31`, refDate) <= 550)) {
    missing.push('Annual data missing, future or stale');
  }
  if (
    !(
      finite(company?.price) &&
      company.price > 0 &&
      dateAge(company?.quoteDate, refDate) >= 0 &&
      dateAge(company?.quoteDate, refDate) <= 4 &&
      dateOK(company?.capturedAt) &&
      company.quoteDate <= company.capturedAt
    )
  ) {
    missing.push('Fresh dated price required');
  }
  if (!finite(g.score)) {
    missing.push(
      g.hasMissing
        ? 'Growth observations missing'
        : g.hasBaseline
          ? 'Growth baseline is zero or negative'
          : 'Growth score unavailable'
    );
  }
  if (!t.complete) missing.push('Incomplete trend history');
  if (!finite(debtEquity)) missing.push('Borrowings/equity unavailable');
  if (!finite(company?.marketCapCr) || company.marketCapCr <= 0) missing.push('Market cap unavailable');
  if (!(finite(company?.pe) && company.pe > 0 && finite(company?.peerPe) && company.peerPe > 0)) {
    missing.push('Current P/E and peer P/E required');
  }

  if (finite(g.score) && g.score < 50) fails.push('Growth <50');
  if (finite(company?.marketCapCr) && company.marketCapCr < 10000) fails.push('Cap <₹10,000 Cr');
  if (finite(debtEquity) && debtEquity >= 0.3) fails.push('Borrowings/equity >=0.3');
  if (last && finite(last.pat) && last.pat <= 0) fails.push('Latest PAT <=0');

  if (finite(g.score) && g.score < 76) watch.push('Growth below 76');
  if (t.complete && !t.valid) watch.push('Trend test failed');
  if (finite(company?.pe) && finite(company?.peerPe) && company.pe > company.peerPe) {
    watch.push('P/E above peer benchmark');
  }

  const status = missing.length ? 'Needs data' : fails.length ? 'Screened out' : watch.length ? 'Watchlist' : 'Candidate';
  const reasons = [...missing, ...fails, ...watch];
  return {
    status,
    reasons,
    reasonText: reasons.join('; ') || 'All local research filters pass',
    debtEquity
  };
}

/**
 * Full Signal Lab preset report + concise summary string for AI models and UI.
 */
function scoreCompanyPresets(company, opts = {}) {
  const growth = growthVector(company);
  const trendModerate = trendOrbit(company, 'moderate', 10);
  const trendStrict = trendOrbit(company, 'strict', 10);
  const screen = screenCompany(company, opts);
  const breakdownText = Object.entries(growth.breakdown)
    .map(([k, v]) => `${k} ${v.display}`)
    .join(', ');
  const headline = growth.complete
    ? `Growth Vector ${growth.score}/100 (${growth.label})`
    : growth.partial
      ? `Growth Vector: Score unavailable (${growth.availableCells}/25 cells · ${growth.label}; scorable subtotal ${growth.scorableTotal}/${growth.scorableMax} = ${growth.scorablePct}%)`
      : `Growth Vector unavailable (0/25 cells)`;
  const trendText = `Trend Orbit (10y): Moderate ${trendModerate.verdict} (${trendModerate.passedCount}/4), Strict ${trendStrict.verdict} (${trendStrict.passedCount}/4)`;
  const issueText = growth.issues.length ? `What happened: ${growth.issues.slice(0, 6).join('; ')}.` : '';
  const trendIssues = trendModerate.items
    .filter(it => !it.ok || !it.pass)
    .map(it => (it.ok ? `${it.label} ${it.changePct}% R2=${it.r2}` : `${it.label} incomplete (${it.reason})`));

  const summaryText = [
    `${company?.symbol || 'UNKNOWN'} (${company?.name || company?.symbol || 'Unknown'}) Preset Scores — ${headline}.`,
    breakdownText ? `Breakdown: ${breakdownText}.` : '',
    issueText,
    `${trendText}${trendIssues.length ? ' [' + trendIssues.join('; ') + ']' : ''}.`,
    `Screen: ${screen.status} (${screen.reasonText}).`
  ]
    .filter(Boolean)
    .join(' ');

  return {
    symbol: company?.symbol || null,
    name: company?.name || null,
    marketCapCr: finite(company?.marketCapCr) ? round2(company.marketCapCr) : null,
    pe: finite(company?.pe) ? round2(company.pe) : null,
    peerPe: finite(company?.peerPe) ? round2(company.peerPe) : null,
    debtEquity: screen.debtEquity,
    growth,
    trendModerate,
    trendStrict,
    screen,
    summaryText
  };
}

module.exports = {
  band,
  growthVector,
  trendOrbit,
  screenCompany,
  scoreCompanyPresets
};

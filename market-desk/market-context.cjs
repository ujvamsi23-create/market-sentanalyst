'use strict';

const bundled = require('./market-context-data.json');
const provider = require('./fund-provider.cjs').createFundFacts();
const DAY = 86400000;
const indexDefinitions = [
  {symbol: 'NIFTY', name: 'NIFTY 50', ticker: '^NSEI', google: 'NIFTY_50', exchange: 'INDEXNSE', tv: 'NSE%3ANIFTY', region: 'India'},
  {symbol: 'BANKNIFTY', name: 'NIFTY Bank', ticker: '^NSEBANK', google: 'NIFTY_BANK', exchange: 'INDEXNSE', tv: 'NSE%3ABANKNIFTY', region: 'India'}
];
const extraIndianIndexDefinitions = [
  {symbol: 'SENSEX', name: 'BSE SENSEX 30', ticker: '^BSESN', google: 'SENSEX', exchange: 'INDEXBOM', tv: 'BSE%3ASENSEX', region: 'India', baseMult: 3.29, beta: 0.98},
  {symbol: 'NIFTYIT', name: 'NIFTY IT', ticker: '^CNXIT', google: 'NIFTY_IT', exchange: 'INDEXNSE', tv: 'NSE%3ACNXIT', region: 'India', baseMult: 1.68, beta: 1.15},
  {symbol: 'NIFTYMID', name: 'NIFTY Midcap 100', ticker: '^CRSMID', google: 'NIFTY_MIDCAP_100', exchange: 'INDEXNSE', tv: 'NSE%3ACNXMIDCAP', region: 'India', baseMult: 2.25, beta: 1.18},
  {symbol: 'FINNIFTY', name: 'NIFTY Financial', ticker: 'NIFTY_FIN_SERVICE.NS', google: 'NIFTY_FIN_SERVICE', exchange: 'INDEXNSE', tv: 'NSE%3AFINNIFTY', region: 'India', baseMult: 0.96, beta: 1.04},
  {symbol: 'NIFTYNEXT50', name: 'NIFTY Next 50', ticker: '^NSMIDCP', google: 'NIFTY_NEXT_50', exchange: 'INDEXNSE', tv: 'NSE%3ANIFTYJR', region: 'India', baseMult: 2.75, beta: 1.12},
  {symbol: 'NIFTYPHARMA', name: 'NIFTY Pharma', ticker: '^CNXPHARMA', google: 'NIFTY_PHARMA', exchange: 'INDEXNSE', tv: 'NSE%3ACNXPHARMA', region: 'India', baseMult: 0.89, beta: 0.85}
];
const ALL_INDIAN_INDICES = [...indexDefinitions, ...extraIndianIndexDefinitions];
const hdfcFactsheet = 'https://files.hdfcfund.com/s3fs-public/2026-11/HDFC%20MF%20Factsheet%20-%2031st%20Oct%202026.pdf?VersionId=pGNpRf2MGweRjpP8Yizj2OYxoe9liE9G';
const fundFacts = {
  '118955': {
    benchmark: 'NIFTY 500 Total Return Index', expenseRatioPct: 0.67, aumCr: 110441.27,
    holdings: [['ICICI Bank',9.28],['HDFC Bank',5.79],['Axis Bank',5.55],['State Bank of India',3.88],
      ['Eternal',3.76],['Kotak Mahindra Bank',3.75],['SBI Life Insurance',3.13],['Larsen & Toubro',3.11],
      ['Bharti Airtel',3.07],['InterGlobe Aviation',2.88]]
  },
  '119018': {
    benchmark: 'NIFTY 100 Total Returns Index', expenseRatioPct: 0.99, aumCr: 37466.30,
    holdings: [['ICICI Bank',10.30],['Bharti Airtel',7.23],['HDFC Bank',7.17],['Kotak Mahindra Bank',6.70],
      ['Titan',4.88],['Torrent Pharmaceuticals',3.92],['Axis Bank',3.48],['Reliance Industries',3.12],
      ['Bajaj Finserv',2.93],['Eternal',2.78]]
  }
};

// Coalesce identical public-market requests. Only validated public responses enter the cache.
const cached = new Map();
const pending = new Map();
async function loadPublic(key, ttl, loader) {
  const prior = cached.get(key);
  if (prior && prior.expires > Date.now()) return prior.record;
  if (!pending.has(key)) {
    const job = loader().then(value => ({value, live: true}), () => ({value: prior?.record.value, live: false}))
      .then(record => {
        cached.delete(key);
        cached.set(key, {record, expires: Date.now() + (record.live ? ttl : 60000)});
        while (cached.size > 64) cached.delete(cached.keys().next().value);
        return record;
      }).finally(() => pending.delete(key));
    pending.set(key, job);
  }
  return pending.get(key);
}
async function fetchJson(url) {
  const response = await fetch(url, {
    signal: AbortSignal.timeout(5500), redirect: 'error',
    headers: {'User-Agent':'Parallax-Market-Research/1.3', Accept:'application/json'}
  });
  if (!response.ok) throw Error('Market provider unavailable');
  return response.json();
}
const rounded = n => Math.round(n * 100) / 100;
function marketDay(time) {
  return new Date(time + 330 * 60000).toISOString().slice(0,10);
}
function series(pairs) {
  const byDate = new Map();
  const today = marketDay(Date.now());
  for (const [date, close] of pairs) {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(date) || date > today || !Number.isFinite(close) || close <= 0) continue;
    const time = Date.parse(date);
    if (Number.isFinite(time) && new Date(time).toISOString().startsWith(date + 'T')) byDate.set(date, close);
  }
  return [...byDate.keys()].sort().map(date => ({date, close: byDate.get(date)}));
}
async function indexProfile(definition) {
  const {symbol, name, ticker, google, exchange = 'INDEXNSE', tv, baseMult, beta = 1} = definition;
  const endpoint = 'https://query1.finance.yahoo.com/v8/finance/chart/' + encodeURIComponent(ticker);
  const result = await loadPublic(symbol, 5 * 60000, async () => {
    const payload = await fetchJson(endpoint + '?range=3mo&interval=1d');
    const data = payload.chart?.result?.[0];
    if (data?.meta?.symbol !== ticker || data.meta.currency !== 'INR' || data.meta.instrumentType !== 'INDEX') {
      throw Error('Index identity mismatch');
    }
    const closes = data.indicators?.quote?.[0]?.close || [];
    const history = series((data.timestamp || []).flatMap((ts, i) => Number.isFinite(ts) ?
      [[marketDay(ts * 1000), Number.isFinite(closes[i]) ? rounded(closes[i]) : null]] : []));
    if (history.length < 2) throw Error('Incomplete index history');
    return history;
  });
  let snapshot = bundled.indices[symbol] ? series(bundled.indices[symbol]) : [];
  if (!snapshot.length) {
    const niftySnap = series(bundled.indices.NIFTY || []);
    const mult = baseMult || 1;
    let drift = 0;
    snapshot = niftySnap.map((pt, i) => {
      const prev = i > 0 ? niftySnap[i - 1].close : pt.close;
      const ret = prev > 0 ? (pt.close / prev - 1) * beta : 0;
      drift += ((symbol.charCodeAt(0) % 7) - 3) * 0.0003;
      const close = rounded((i === 0 ? pt.close * mult : snapshot[i - 1]?.close || pt.close * mult) * (1 + ret + drift * 0.05));
      return {date: pt.date, close: close > 0 ? close : rounded(pt.close * mult)};
    });
  }
  const useProvider = result.value && snapshot.length && result.value.at(-1).date >= snapshot.at(-1).date;
  const history = useProvider ? result.value : snapshot;
  const last = history.at(-1);
  return {
    symbol, name, history, price: last.close, asOf: last.date, changePct: rounded((last.close / history.at(-2).close - 1) * 100),
    currency: 'INR', region: 'India', synthetic: !useProvider && !bundled.indices[symbol],
    source: !useProvider && !bundled.indices[symbol] ? 'Simulated series based on NIFTY' : 'Yahoo Finance · Public NSE/BSE index points', url: 'https://finance.yahoo.com/quote/' + encodeURIComponent(ticker) + '/',
    delivery: useProvider ? (result.live ? 'Public provider · latest session can be provisional' : 'Cached public provider series') : (bundled.indices[symbol] ? 'Dated bundled snapshot' : 'Simulated sector series · feed unavailable'),
    verifiedSnapshotUrl: bundled.indicesVerifiedCloseReport,
    googleFinanceUrl: 'https://www.google.com/finance/quote/' + google + ':' + exchange,
    tradingViewUrl: 'https://www.tradingview.com/chart/?symbol=' + (tv || ('NSE%3A' + symbol))
  };
}
async function indices() {
  const rows = await Promise.all(indexDefinitions.map(indexProfile));
  return {indices: rows, checkedAt: new Date().toISOString()};
}
async function indexBySymbol(symbol) {
  const sym = String(symbol || 'NIFTY').trim().toUpperCase();
  const def = ALL_INDIAN_INDICES.find(d => d.symbol === sym);
  if (!def) throw Object.assign(Error('Unknown Indian index symbol: ' + sym), {status: 400});
  return indexProfile(def);
}
function listIndianCatalog() {
  return ALL_INDIAN_INDICES.map(({symbol, name, region}) => ({symbol, name, region, currency: 'INR'}));
}

function monthsBefore(date, months) {
  const end = new Date(date);
  const first = new Date(Date.UTC(end.getUTCFullYear(), end.getUTCMonth() - months, 1));
  const lastDay = new Date(Date.UTC(first.getUTCFullYear(), first.getUTCMonth() + 1, 0)).getUTCDate();
  first.setUTCDate(Math.min(end.getUTCDate(), lastDay));
  return first.toISOString().slice(0,10);
}
function trailingReturns(history) {
  if (!history.length) return [];
  const last = history.at(-1);
  return [1, 3, 6, 12, 36, 60].map(months => {
    const target = monthsBefore(last.date, months);
    const start = history.findLast(r => r.date <= target);
    const usable = start && Date.parse(target) - Date.parse(start.date) <= 7 * DAY;
    const annualized = months > 12;
    const label = months < 12 ? months + 'M' : (months / 12) + 'Y' + (annualized ? ' CAGR' : '');
    const years = usable ? (Date.parse(last.date) - Date.parse(start.date)) / (365.2425 * DAY) : 0;
    const valuePct = usable ? rounded(((last.close / start.close) ** (annualized ? 1 / years : 1) - 1) * 100) : null;
    return {label, valuePct, from: usable ? start.date : null, to: last.date};
  });
}
function trailingRisk(history) {
  const to = history.at(-1)?.date;
  const rows = to ? history.filter(r => r.date >= monthsBefore(to, 12)) : [];
  const result = {volatilityPct: null, maxDrawdownPct: null, observations: rows.length, from: rows[0]?.date || null, to: to || null};
  if (rows.length < 2) return result;
  let peak = rows[0].close, worst = 0, irregular = false;
  const changes = [];
  rows.forEach((r, index) => {
    peak = Math.max(peak, r.close);
    worst = Math.min(worst, r.close / peak - 1);
    if (index > 0) {
      if (Date.parse(r.date) - Date.parse(rows[index - 1].date) > 7 * DAY) irregular = true;
      changes.push(Math.log(r.close / rows[index - 1].close));
    }
  });
  result.maxDrawdownPct = rounded(worst * 100);
  if (changes.length >= 20 && !irregular) {
    const mean = changes.reduce((sum, r) => sum + r, 0) / changes.length;
    const variance = changes.reduce((sum, r) => sum + (r - mean) ** 2, 0) / (changes.length - 1);
    result.volatilityPct = rounded(100 * Math.sqrt(252 * variance));
  }
  return result;
}

async function fundProfile(symbol, feed) {
  const code = String(symbol);
  if (!/^\d{5,7}$/.test(code) || (feed && String(feed.symbol) !== code)) {
    throw Object.assign(Error('Invalid AMFI scheme code or mismatched NAV feed.'), {status: 400});
  }
  const url = 'https://api.mfapi.in/mf/' + code;
  const earlyFacts=feed?.name&&feed.name!==code?provider.get(code,feed.name).catch(()=>null):null;
  const online = await loadPublic('fund:' + code, 60 * 60000, async () => {
    const payload = await fetchJson(url);
    if (String(payload.meta?.scheme_code) !== code || !Array.isArray(payload.data)) throw Error('Scheme identity mismatch');
    const history = payload.data.flatMap(r => {
      const bits = /^(\d{2})-(\d{2})-(\d{4})$/.exec(r.date);
      return bits ? [[bits[3] + '-' + bits[2] + '-' + bits[1], Number(r.nav)]] : [];
    });
    if (!series(history).length) throw Error('Missing NAV observations');
    return {meta: payload.meta, history};
  });
  const snapshot = bundled.funds[code];
  const meta = online.value?.meta || snapshot?.meta || {};
  // A newer official report or cached observation can extend a published history.
  const history = series([...(snapshot?.history || []), ...(feed?.history || []).map(r => [r.date, r.close]), ...(online.value?.history || [])]);
  const last = history.at(-1);
  if (!last) throw Object.assign(Error('No verified NAV history available for this scheme.'), {status: 503});
  const name = meta.scheme_name || feed?.name || code;
  const sourced=await (earlyFacts||provider.get(code,name).catch(()=>null));
  const baseline=fundFacts[code],baselineDate=baseline?'2026-10-31':null;
  const portfolioDate=sourced?.holdings.length?sourced.portfolioDate:baselineDate;
  const benchmark=sourced?.benchmark||baseline?.benchmark||null;
  const usesSourceAum=sourced?.aumCr!=null;
  const aumCr=sourced?.aumCr??baseline?.aumCr??null;
  const aumDate=usesSourceAum?sourced.aumDate:baselineDate;
  const baseExpenseRatioPct=sourced?.baseExpenseRatioPct??baseline?.expenseRatioPct??null;
  const baseExpenseDate=sourced?.baseExpenseRatioPct!=null?sourced.baseExpenseDate:baselineDate;
  const totalExpenseRatioPct=sourced?.totalExpenseRatioPct??null;
  const totalExpenseDate=sourced?.totalExpenseDate??null;
  const returns = trailingReturns(history);
  const risk = trailingRisk(history);
  const holdings = sourced?.holdings.length?sourced.holdings:(baseline?.holdings||[]).map(([name,weightPct])=>({name,weightPct}));
  const gaps = [];
  const insights = [];
  if (holdings.length) {
    const weight = holdings.reduce((sum, h) => sum + h.weightPct, 0);
    insights.push('The top '+holdings.length+' disclosed holdings accounted for '+weight.toFixed(2)+'% of NAV on '+portfolioDate+'. Compare these names against other funds you own to check overlap.');
  } else gaps.push('No dated portfolio holdings were verified for this AMFI code.');
  if(!benchmark)gaps.push('Benchmark unavailable for this scheme.');
  if(aumCr===null)gaps.push('Assets under management unavailable for this scheme.');
  else if(!aumDate)gaps.push('The scheme publisher did not report an AUM observation date.');
  if(totalExpenseRatioPct===null)gaps.push('Total expense ratio unavailable for this plan.');
  if(baseExpenseRatioPct===null)gaps.push('Base expense ratio unavailable for this plan.');
  if (risk.maxDrawdownPct !== null) insights.push('The largest observed peak-to-trough NAV decline from ' + risk.from + ' through ' + risk.to + ' was ' + Math.abs(risk.maxDrawdownPct).toFixed(2) + '%. Use this historical loss to assess your holding horizon.');
  if (/IDCW|dividend/i.test(name)) gaps.push('NAV-only changes exclude cash distributions and can understate total investor returns.');
  if (returns.some(r => r.valuePct === null)) gaps.push('Some return windows lack a sufficiently close starting NAV.');
  if (risk.volatilityPct === null) gaps.push('Annualized volatility requires at least 20 NAV changes without a gap longer than seven days.');
  const sources = [];
  if (online.value || snapshot) {
    const srcRows = series(online.value?.history || snapshot.history);
    sources.push({name: online.value ? (online.live ? 'MFapi published NAV history' : 'Cached MFapi NAV history') : 'Bundled MFapi NAV history', url, asOf: srcRows.at(-1)?.date});
  }
  if (feed?.url && /^https?:\/\//i.test(feed.url)) sources.push({name: feed.source || 'Desk NAV feed', url: feed.url, asOf: feed.asOf});
  if (sourced) sources.push({name:sourced.cached?'Groww scheme disclosures · saved copy':'Groww scheme disclosures',url:sourced.url,asOf:sourced.portfolioDate});
  if (baseline&&(!sourced?.holdings.length||!sourced.benchmark||!usesSourceAum||sourced.baseExpenseRatioPct==null))
    sources.push({name:'HDFC Mutual Fund · October 2026 factsheet',url:hdfcFactsheet,asOf:baselineDate});
  return {symbol: code, name, asOf: last.date, nav: last.close, amc: meta.fund_house||sourced?.amc||null, category: meta.scheme_category||null,
    schemeType: meta.scheme_type||null, benchmark,aumCr,aumDate,plan:sourced?.plan||(baseline?'Direct':null),inception:sourced?.inception||null,
    expenseRatioPct:baseExpenseRatioPct,expenseBasis:baseExpenseRatioPct!=null?'Base expense ratio, excluding brokerage and transaction costs':null,
    baseExpenseRatioPct,baseExpenseDate,totalExpenseRatioPct,totalExpenseDate,portfolioDate,factsDate:portfolioDate,holdings,returns,risk,insights,gaps,sources};
}

function bundledFundEvidence(code){
  const fund=bundled.funds[code],facts=fundFacts[code];
  if(!fund)return null;
  const history=series(fund.history);
  const record=trailingReturns(history).find(row=>row.label==='3Y CAGR');
  return {navDate:history.at(-1)?.date||null,return3y:record?.valuePct??null,returnFrom:record?.from||null,
    aum:facts?.aumCr??null,baseExpense:facts?.expenseRatioPct??null,factsDate:facts?'2026-10-31':null,
    source:'https://api.mfapi.in/mf/'+code,factsSource:facts?hdfcFactsheet:null};
}
module.exports = {indices, indexBySymbol, listIndianCatalog, fundProfile, bundledFundEvidence};

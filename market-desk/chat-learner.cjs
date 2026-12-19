'use strict';
const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');
const {features} = require('./chat-intent.cjs');
const baseWeights = require('./chat-weights.json');

const labels = baseWeights.labels;
const labelIndex = new Map(labels.map((label, i) => [label, i]));

const styleRules = [
  [/\b(?:be brief|keep it short|shorter|too long|one line|tldr|tl;dr)\b/i, 'Keep answers brief and concise.'],
  [/\b(?:more detail|in detail|deep dive|elaborate|thoroughly)\b/i, 'Provide thorough explanations with supporting metrics.'],
  [/\b(?:simple terms|plain english|eli5|for beginners|simpler)\b/i, 'Use simple, plain-English explanations and explain jargon.'],
  [/\b(?:bullet points?|use bullets|as a list)\b/i, 'Present key findings as concise bullet points.']
];

function emptyState(now = Date.now()) {
  return {
    version: 1,
    enabled: true,
    updatedAt: new Date(now).toISOString(),
    stats: {turnsObserved: 0, helpfulCount: 0, correctedCount: 0, intentUpdates: 0, aliasCount: 0, exemplarCount: 0},
    intentCounts: {},
    aliases: {},
    preferences: [],
    exemplars: []
  };
}

function userKey(user) {
  return crypto.createHash('sha256').update(String(user || 'default')).digest('hex').slice(0, 24);
}

function atomicWrite(file, content) {
  fs.mkdirSync(path.dirname(file), {recursive: true, mode: 0o700});
  const tmp = file + '.' + crypto.randomUUID().slice(0, 8) + '.tmp';
  try {
    fs.writeFileSync(tmp, content, {encoding: 'utf8', mode: 0o600});
    fs.renameSync(tmp, file);
  } finally {
    try { if (fs.existsSync(tmp)) fs.unlinkSync(tmp); } catch {}
  }
}

function inferOutcomeIntent({question, intent, resolvedSymbols = [], report}) {
  if (report?.model === 'Local calculator') return 'math';
  if (resolvedSymbols.some(s => s.kind === 'fund')) return 'fund';
  if (resolvedSymbols.length) {
    if (/\b(rsi|sma|macd|atr|breakout|support|resistance|trend|overbought|oversold|chart)\b/i.test(question)) return 'technical';
    if (/\b(pe|p\/e|roe|roce|margin|revenue|profit|earnings|valuation|debt|dividend|balance sheet|fundamental)\b/i.test(question)) return 'fundamental';
    if (/\b(news|headlines?|filings?|announcements?|today|latest)\b/i.test(question)) return 'news';
    if (/\b(price|quote|close|trading at|worth)\b/i.test(question)) return 'quote';
  }
  if (/\b(rbi|repo|inflation|cpi|gdp|rupee|usd|crude|brent|fed|yield)\b/i.test(question)) return 'macro';
  if (/\b(news|headlines?|filings?|announcements?|today|latest)\b/i.test(question)) return 'news';
  return labelIndex.has(intent) ? intent : 'education';
}

function extractAlias(question, history, directory) {
  if (!directory) return null;
  const patterns = [
    /\b([A-Za-z][A-Za-z0-9\s&.-]{2,32}?)\s+(?:means?|is|refers?\s+to|ticker\s+is|code\s+is)\s+([A-Z0-9&_-]{2,20}|\d{5,7})\b/i,
    /\b(?:i\s+meant|use|check|meant)\s+([A-Z0-9&_-]{2,20}|\d{5,7})\s+(?:for|instead\s+of)\s+([A-Za-z][A-Za-z0-9\s&.-]{2,32})\b/i
  ];
  for (const [idx, re] of patterns.entries()) {
    const m = re.exec(question);
    if (!m) continue;
    const rawPhrase = (idx === 0 ? m[1] : m[2]).trim().toUpperCase().replace(/\s+/g, ' ');
    const rawCode = (idx === 0 ? m[2] : m[1]).trim().toUpperCase();
    if (rawPhrase.length < 3 || rawPhrase.length > 36 || /^(?:IT|THIS|THAT|THE|STOCK|FUND)$/i.test(rawPhrase)) continue;
    const kind = /^\d{5,7}$/.test(rawCode) ? 'fund' : 'stock';
    const row = directory.lookup(kind, rawCode);
    if (row) return {phrase: rawPhrase, entry: {kind, code: rawCode, name: row.name}};
  }
  if (history?.length) {
    const follow = /^(?:no[,\s]+)?(?:i\s+meant|try|use|check)\s+([A-Z0-9&_-]{2,20}|\d{5,7})[.!?]?$/i.exec(question.trim());
    if (follow) {
      const code = follow[1].toUpperCase();
      const kind = /^\d{5,7}$/.test(code) ? 'fund' : 'stock';
      const row = directory.lookup(kind, code);
      const prev = history.at(-1)?.question || '';
      const candidate = prev.match(/\b([A-Z][a-z]+(?:\s+[A-Z][a-z]+){0,2})\b/)?.[1]?.toUpperCase();
      if (row && candidate && candidate.length >= 3 && !/^(?:WHAT|HOW|WHY|SHOW|CHECK|TELL|GIVE|LATEST)$/.test(candidate)) {
        return {phrase: candidate, entry: {kind, code, name: row.name}};
      }
    }
  }
  return null;
}

function summarizeReport(report) {
  return (report?.blocks || []).map(b => b.text).join(' ').replace(/\s+/g, ' ').trim().slice(0, 420);
}

function createLearner({root, cipher, now = Date.now} = {}) {
  const memory = new Map();
  const dir = root ? path.join(root, 'chat-learning') : null;
  function load(user) {
    const key = userKey(user);
    if (memory.has(key)) return memory.get(key);
    let state = emptyState(now());
    if (dir) {
      const file = path.join(dir, key + '.json');
      try {
        const stored = JSON.parse(fs.readFileSync(file, 'utf8'));
        const parsed = cipher && stored.tag ? cipher.decrypt(key, stored) : stored;
        if (parsed && typeof parsed === 'object' && parsed.version === 1) {
          state = {...emptyState(now()), ...parsed, stats: {...emptyState(now()).stats, ...parsed.stats}};
        }
        if (cipher && !stored.tag && parsed.version===1) save(user,state);
      } catch (err) {
        if (err.code !== 'ENOENT') throw Object.assign(Error('Account learning data could not be read. The original file was preserved.'),{status:503});
      }
    }
    memory.set(key, state);
    return state;
  }

  function save(user, state) {
    state.updatedAt = new Date(now()).toISOString();
    state.stats.aliasCount = Object.keys(state.aliases).length;
    state.stats.exemplarCount = state.exemplars.length;
    const key = userKey(user);
    memory.set(key, state);
    if (dir) atomicWrite(path.join(dir, key + '.json'), JSON.stringify(cipher ? cipher.encrypt(key,state) : state));
  }

  function prepare(user, question) {
    const state = load(user);
    if (!state.enabled) {
      return {enabled: false, onlineCounts: null, aliases: {}, preferences: [], hints: []};
    }
    const qTokens = new Set(features(question));
    const ranked = state.exemplars.map(ex => {
      let score = 0;
      for (const t of ex.tokens || []) if (qTokens.has(t)) score += 1.5;
      if (!score) return {ex, score};
      if (ex.rating === 'corrected') score += 3;
      else if (ex.rating === 'helpful') score += 1.5;
      return {ex, score};
    }).filter(item => item.score >= 2).sort((a, b) => b.score - a.score).slice(0, 2);

    return {
      enabled: true,
      onlineCounts: state.intentCounts,
      aliases: state.aliases,
      preferences: state.preferences.slice(0, 6),
      hints: ranked.map(({ex}) => ({
        question: ex.question,
        ...(ex.correction ? {correction: ex.correction} : {answer: ex.answer.slice(0, 260)}),
        rating: ex.rating
      }))
    };
  }

  function observe({user, question, intent, resolvedSymbols = [], report, history = [], directory}) {
    const state = load(user);
    if (!state.enabled || !question) return null;

    state.stats.turnsObserved++;

    for (const [pattern, rule] of styleRules) {
      if (pattern.test(question) && !state.preferences.includes(rule)) {
        state.preferences.unshift(rule);
        state.preferences = state.preferences.slice(0, 12);
      }
    }

    const learnedAlias = extractAlias(question, history, directory);
    if (learnedAlias) {
      state.aliases[learnedAlias.phrase] = {...learnedAlias.entry, updatedAt: new Date(now()).toISOString()};
      const keys = Object.keys(state.aliases);
      if (keys.length > 100) delete state.aliases[keys[0]];
    }

    const finalIntent = inferOutcomeIntent({question, intent, resolvedSymbols, report});
    const idx = labelIndex.get(finalIntent);
    if (idx !== undefined && (report?.provider === 'local' || report?.provider === 'gemini' || report?.model === 'Local calculator')) {
      for (const feat of features(question)) {
        if (!Object.hasOwn(state.intentCounts, feat)) state.intentCounts[feat] = labels.map(() => 0);
        state.intentCounts[feat][idx]++;
      }
      const featureKeys = Object.keys(state.intentCounts);
      if (featureKeys.length > 800) {
        for (const old of featureKeys.slice(0, featureKeys.length - 800)) delete state.intentCounts[old];
      }
      state.stats.intentUpdates++;
    }

    const turnId = crypto.randomUUID();
    const summary = summarizeReport(report);
    if (summary && (report?.provider === 'local' || report?.provider === 'gemini')) {
      const entry = {
        id: turnId,
        question: question.slice(0, 300),
        answer: summary,
        intent: finalIntent,
        symbols: resolvedSymbols.map(s => s.code),
        rating: 'auto',
        tokens: features(question).slice(0, 24),
        updatedAt: new Date(now()).toISOString()
      };
      state.exemplars.unshift(entry);
      if (state.exemplars.length > 60) {
        const dropIndex = state.exemplars.findLastIndex(e => e.rating === 'auto');
        state.exemplars.splice(dropIndex >= 0 ? dropIndex : state.exemplars.length - 1, 1);
      }

    }

    save(user, state);
    return {turnId, intent: finalIntent, stats: {...state.stats}};
  }

  function feedback({user, turnId, question, answer, rating, correction}) {
    if (!['helpful', 'corrected'].includes(rating)) throw Object.assign(Error('Choose helpful or corrected feedback.'), {status: 400});
    const state = load(user);
    if (!state.enabled) throw Object.assign(Error('Enable learning before saving feedback.'), {status: 409});
    const cleanCorrection = typeof correction === 'string' ? correction.replace(/[\r\n\t]+/g, ' ').trim().slice(0, 240) : '';
    if (rating === 'corrected' && cleanCorrection) {
      for (const [pattern, rule] of styleRules) {
        if (pattern.test(cleanCorrection) && !state.preferences.includes(rule)) {
          state.preferences.unshift(rule);
          state.preferences = state.preferences.slice(0, 12);
        }
      }
    }

    const existing = turnId ? state.exemplars.find(e => e.id === turnId) : null;
    if (existing) {
      existing.rating = rating;
      if (cleanCorrection) existing.correction = cleanCorrection;
      existing.updatedAt = new Date(now()).toISOString();
    } else if (typeof question === 'string' && question.trim()) {
      state.exemplars.unshift({
        id: turnId || crypto.randomUUID(),
        question: question.trim().slice(0, 300),
        answer: typeof answer === 'string' ? answer.trim().slice(0, 420) : '',
        intent: 'education',
        symbols: [],
        rating,
        ...(cleanCorrection ? {correction: cleanCorrection} : {}),
        tokens: features(question).slice(0, 24),
        updatedAt: new Date(now()).toISOString()
      });
      if (state.exemplars.length > 60) state.exemplars.pop();
    }

    if (rating === 'helpful') state.stats.helpfulCount++;
    else state.stats.correctedCount++;

    save(user, state);
    return status(user);
  }

  function configure(user, {enabled, reset} = {}) {
    const state = reset ? {...emptyState(now()), enabled: load(user).enabled} : load(user);
    if (typeof enabled === 'boolean') state.enabled = enabled;
    save(user, state);
    return status(user);
  }

  function status(user) {
    const state = load(user);
    return {
      enabled: state.enabled,
      updatedAt: state.updatedAt,
      stats: {...state.stats},
      preferences: [...state.preferences],
      aliases: Object.entries(state.aliases).map(([phrase, info]) => ({phrase, ...info})),
      exemplars: state.exemplars.filter(e => e.rating !== 'auto' || e.answer).slice(0, 8).map(({question, answer, correction, rating}) => ({
        question, answer, correction, rating
      }))
    };
  }

  return {prepare, observe, feedback, configure, status};
}

module.exports = {createLearner};

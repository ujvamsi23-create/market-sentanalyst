'use strict';

const stopWords = new Set('a an and are at be can did do does for from had has have i in is it me my of on or our that the these this to was were what where which who will with you your'.split(' '));

function features(text) {
  if (typeof text !== 'string') return [];
  const normalized = text.slice(0, 2000).normalize('NFKC').toLowerCase()
    .replace(/p\s*\/\s*e\b/g, ' pe ')
    .replace(/\b(?:rs\.?|inr|rupees?)\b|₹/g, ' currency ')
    .replace(/%/g, ' percent ')
    .replace(/\b\d+(?:[.,]\d+)*\b/g, ' amount ')
    .replace(/\b(?:prices|shares|indices|levels|ratios|rates|headlines|returns|funds|schemes|yields|averages|markets|options|stocks|valuations|quotes|filings|announcements|updates|multiples|margins|breakouts)\b/g,
      word => word === 'indices' ? 'index' : word.slice(0, -1));
  const tokens = normalized.match(/[a-z][a-z0-9]*/g) ?? [];
  const result = new Set();
  tokens.forEach((word, index) => {
    if (!stopWords.has(word)) result.add(word);
    const next = tokens[index + 1];
    if (next && !stopWords.has(word) && !stopWords.has(next)) result.add(word + ' ' + next);
  });
  if (/\d\s*[+*/=]\s*\d/.test(text.slice(0, 2000))) result.add('arithmetic operator');
  return [...result];
}

function predict(text, model, onlineCounts) {
  const scores = model.labels.map(() => 0);
  let matched = 0;
  for (const feature of features(text)) {
    const weights = Object.hasOwn(model.weights, feature) ? model.weights[feature] : null;
    const online = onlineCounts && Object.hasOwn(onlineCounts, feature) ? onlineCounts[feature] : null;
    if (!weights && !online) continue;
    matched++;
    if (weights) weights.forEach((weight, index) => { scores[index] += weight; });
    if (online) {
      const total = online.reduce((sum, n) => sum + n, 0);
      if (total > 0) {
        const logs = online.map(count => Math.log((count + 1) / (total + model.labels.length)));
        const mean = logs.reduce((sum, value) => sum + value, 0) / model.labels.length;
        logs.forEach((value, index) => { scores[index] += Math.round(70 * (value - mean)); });
      }
    }
  }
  if (!matched) return 'education';
  const order = scores.map((score, index) => ({score, index})).sort((left, right) => right.score - left.score);
  return order[0].score - order[1].score >= model.margin ? model.labels[order[0].index] : 'education';
}

function classify(text, onlineCounts) {
  return predict(text, require('./chat-weights.json'), onlineCounts);
}

module.exports = {classify, features, predict};

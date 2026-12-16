'use strict';

const fs = require('node:fs');
const path = require('node:path');
const examples = require('./chat-examples.cjs');
const {features, predict} = require('../market-desk/chat-intent.cjs');

const labels = Object.keys(examples).sort();
const counts = new Map();
const checkpoints = new Set();
const totals = labels.map(() => 0);
let trainSize = 0;

for (const [index, label] of labels.entries()) {
  for (const text of examples[label].train) {
    trainSize++;
    checkpoints.add(text.toLowerCase());
    for (const feature of features(text)) {
      if (!counts.has(feature)) counts.set(feature, labels.map(() => 0));
      counts.get(feature)[index]++;
      totals[index]++;
    }
  }
}

// Laplace-smoothed multinomial naive Bayes with equal intent priors.
// Save centered, quantized log likelihoods so prediction uses only integer addition.
const weights = {};
for (const feature of [...counts.keys()].sort()) {
  const hits = counts.get(feature);
  const logLikelihoods = hits.map((count, index) => Math.log((count + 1) / (totals[index] + counts.size)));
  const mean = logLikelihoods.reduce((sum, value) => sum + value, 0) / labels.length;
  weights[feature] = logLikelihoods.map(value => Math.round(100 * (value - mean)));
}
const model = {version: 1, labels, margin: 45, weights};
let correct = 0;
let size = 0;

for (const label of labels) {
  for (const text of examples[label].test) {
    if (checkpoints.has(text.toLowerCase())) throw Error('Held-out question appears in training: ' + text);
    const actual = predict(text, model);
    size++;
    if (actual === label) correct++;
    else console.log('Expected %s, predicted %s — %s', label, actual, text);
  }
}

const accuracy = correct / size;
console.log('Training: %d questions. Held-out accuracy: %d/%d (%s%%).',
  trainSize, correct, size, (accuracy * 100).toFixed(1));

if (accuracy < 0.75) throw Error('Held-out accuracy is below 75%.');
const output = path.join(__dirname, '..', 'market-desk', 'chat-weights.json');
fs.writeFileSync(output, JSON.stringify(model) + '\n');

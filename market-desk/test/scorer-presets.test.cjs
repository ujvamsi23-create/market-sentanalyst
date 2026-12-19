'use strict';

const {test} = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const {growthVector, trendOrbit, screenCompany, scoreCompanyPresets} = require('../scorer-presets.cjs');
const {createChat} = require('../market-chat.cjs');
const {classify} = require('../chat-intent.cjs');
const sample = require('../../stock-research/stock-universe.json');

test('computes TCS observed Growth Vector 61/100 and Moderate Trend Orbit Valid presets', () => {
  const tcs = sample.companies[0];
  const res = scoreCompanyPresets(tcs, {asOf: '2026-11-16', refDate: '2026-11-16'});
  assert.equal(res.growth.score, 61);
  assert.equal(res.growth.availableCells, 25);
  assert.deepEqual(
    res.growth.measures.map(m => m.total),
    [8, 7, 20, 20, 6]
  );
  assert.equal(res.trendModerate.valid, true);
  assert.equal(res.trendStrict.valid, false);
  assert.equal(res.screen.status, 'Needs data');
  assert.match(res.summaryText, /61\/100 \(Watchlist range\)/);
});

test('diagnoses WSTCSTPAPR 23/25 partial assessment with negative FY2021 baselines and scorable subtotal', () => {
  const wst = {
    symbol: 'WSTCSTPAPR',
    name: 'West Coast Paper Mills Ltd',
    sector: 'Paper',
    source: 'https://www.screener.in/company/WSTCSTPAPR/consolidated/',
    capturedAt: '2026-12-19',
    marketCapCr: 4322.04,
    financials: Array.from({length: 9}, (_, i) => ({
      year: 2018 + i,
      sales: 100 + i * 16,
      pat: 40 + i * 5,
      opm: 22,
      roce: 17,
      tax: 20 + i,
      dividend: 2 + i,
      price: null
    }))
  };
  Object.assign(wst.financials.find(r => r.year === 2021), {pat: -4, tax: -22});
  const res = scoreCompanyPresets(wst, {asOf: '2026-12-19', refDate: '2026-12-19'});
  assert.equal(res.growth.score, null);
  assert.equal(res.growth.availableCells, 23);
  assert.equal(res.growth.breakdown.Profit.display, '4/16*');
  assert.equal(res.growth.breakdown.Tax.display, '0/16*');
  assert.ok(res.growth.issues.some(x => /Profit FY2022 N\/A.*-4 crore/.test(x)));
  assert.ok(res.growth.issues.some(x => /Tax FY2022 N\/A.*-22 crore/.test(x)));
  assert.match(res.summaryText, /23\/25 cells · Partial assessment/);
  assert.match(res.summaryText, /What happened:/);
});

test('AI chat resolves any searched ticker for preset scoring and passes partial diagnosis to local AI', async () => {
  let seenPrompt = '';
  const wst = {
    symbol: 'WSTCSTPAPR',
    name: 'West Coast Paper Mills Ltd',
    sector: 'Paper',
    source: 'https://www.screener.in/company/WSTCSTPAPR/consolidated/',
    capturedAt: '2026-12-19',
    marketCapCr: 4322.04,
    financials: Array.from({length: 6}, (_, i) => ({year: 2021 + i, sales: 100 + i * 15, pat: i === 0 ? -4 : 30 + i * 4, opm: 16, roce: 16, tax: i === 0 ? -22 : 10 + i}))
  };
  const presetScores = scoreCompanyPresets(wst, {asOf: '2026-12-19', refDate: '2026-12-19'});
  const chat = createChat({
    now: () => Date.parse('2026-12-19T12:00:00Z'),
    directory: {lookup: () => null},
    stockQuote: async () => null,
    instrumentEvidence: async (kind, code) => ({
      symbol: code,
      name: 'West Coast Paper Mills Ltd',
      asOf: '2026-12-19',
      metrics: [{label: 'Market cap', value: 4322.04, unit: '₹ crore'}],
      financials: wst.financials,
      presetScores,
      sources: [{name: 'Screener', url: 'https://www.screener.in/company/WSTCSTPAPR/consolidated/'}]
    }),
    localAI: {
      status: async () => ({ready: true, model: 'parallax-research:latest'}),
      generate: async (s, p, {sources}) => {
        seenPrompt = p;
        return {blocks: [{text: 'Preset Score & Breakdown | Scorable subtotal explained', citations: sources}], model: 'parallax-research:latest'};
      }
    }
  });
  const reply = await chat({question: 'score WSTCSTPAPR and explain what happened'});
  assert.equal(reply.provider, 'local');
  assert.match(seenPrompt, /WSTCSTPAPR.*23\/25 cells/);
  assert.match(seenPrompt, /FY2021 baseline was -4 crore/);
  assert.equal(classify('Score WSTCSTPAPR using Growth Vector presets'), 'fundamental');
});

test('Parallax.Modelfile and LoRA JSONL include scoring preset training exemplars', () => {
  const modelfile = fs.readFileSync(path.join(__dirname, '../../tools/Parallax.Modelfile'), 'utf8');
  const jsonl = fs.readFileSync(path.join(__dirname, '../../tools/parallax-domain-train.jsonl'), 'utf8');
  assert.match(modelfile, /Growth Vector/);
  assert.match(modelfile, /Trend Orbit/);
  assert.match(modelfile, /WSTCSTPAPR/);
  assert.match(modelfile, /23\/25 cells/);
  assert.match(jsonl, /WSTCSTPAPR/);
  assert.match(jsonl, /61\/100/);
});

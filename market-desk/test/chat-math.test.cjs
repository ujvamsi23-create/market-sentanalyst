'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const {solve} = require('../chat-math.cjs');

test('calculates percentage change and CAGR from provided values', () => {
  assert.match(solve('What is the return from ₹800 to ₹1,000?').text, /25%/);
  assert.match(solve('Percentage change from 40 to 30').text, /-25%/);
  assert.match(solve('CAGR from Rs. 1,00,000 to ₹2 lakh over 5 years').text, /14\.8698%/);
  assert.match(solve('CAGR from ₹100 to ₹0 over 2 years').text, /-100%/);
  assert.match(solve('12.5% of ₹2 lakh').text, /₹25,000\.00/);
  assert.match(solve('1% of ₹1 crore').text, /₹1,00,000\.00/);
  assert.equal(solve('Percentage change from 0 to 100'), null);
  assert.equal(solve('CAGR from 100 to 200 over 0 years'), null);
});

test('calculates monthly investment growth and describes contribution timing', () => {
  const sip = solve('SIP of ₹10,000 per month at 12% p.a. for 10 years');
  assert.match(sip.text, /₹23,00,386\.89.*₹12,00,000\.00/);
  assert.match(sip.text, /at the end of each month/);
  const beginning = solve('SIP of ₹1,000 for 2 months at 12% annually, at the start of each month');
  assert.match(beginning.text, /₹2,030\.10.*₹2,000\.00/);
  assert.match(beginning.text, /at the start of each month/);
  assert.match(solve('SIP of ₹1,000 at 0% per year for 6 months').text, /₹6,000\.00/);
  assert.match(solve('Future value of ₹1 lakh at 12% p.a. for 1 year compounded monthly').text, /₹1,12,682\.50/);
  assert.match(solve('Compound ₹1 lakh monthly at an annual rate of 12% for 1 year').text, /₹1,12,682\.50/);
  assert.equal(solve('Future value of ₹1 lakh at 12% annually for 1 year'), null);
  assert.equal(solve('SIP of ₹1,000 at 12% for 6 months'), null);
  assert.equal(solve('SIP of ₹1,000 at 12% annually for 1.5 months'), null);
});

test('uses whole shares and exact paise while observing capital and risk limits', () => {
  assert.match(solve('Position size: capital ₹1 lakh, risk 1%, entry ₹100.25, stop ₹100.15').text, /997 whole shares/);
  assert.match(solve('Position size with entry ₹100.25, stop-loss ₹100.15, capital ₹1 lakh, and risk ₹1').text, /10 whole shares/);
  assert.match(solve('Position size: capital 100000, risk 1%, entry 100, stop 98').text, /500 whole shares/);
  assert.equal(solve('Position size: capital 100000, risk 1%, entry 100, stop 100'), null);
  assert.equal(solve('Position size: capital 100000, risk 100, entry 100, stop 90'), null);
  assert.equal(solve('Position size: capital 100000, entry 100, stop 98'), null);
});

test('evaluates bounded arithmetic with exact decimal inputs and standard precedence', () => {
  assert.match(solve('Calculate 2 + 3 × (4 - 1)').text, /= 11\./);
  assert.match(solve('0.1 + 0.2').text, /= 0\.3\./);
  assert.match(solve('1/3').text, /≈ 0\.33333333\./);
  assert.match(solve('1,00,000 + 1').text, /= 1,00,001\./);
  assert.match(solve('8 / 4 / (1 + 1)').text, /= 1\./);
  assert.match(solve('2*(-.5)').text, /= −1\./);
  assert.equal(solve('1/0'), null);
  assert.equal(solve('2 ** 3'), null);
  assert.equal(solve('2 + (3'), null);
});

test('leaves tickers, market questions, dates and ambiguous inputs to research', () => {
  for (const question of [
    '2025-12-15', '15/12/2025', 'BANKNIFTY 26000 + 100', 'What was the NIFTY return today?',
    'Why did INFY rise from ₹1,500 to ₹1,550 today?', 'What should I buy for ₹50,000?',
    'CAGR from ₹50,000 to USD 2,000 over 5 years', '5% of ₹1,0,000', '2025-12-15\n2+3'
  ]) assert.equal(solve(question), null, question);
});

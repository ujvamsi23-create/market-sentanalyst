'use strict';

const numberPattern = String.raw`(?:\d{1,2}(?:,\d{2})*,\d{3}|\d{1,3}(?:,\d{3})+|\d+)(?:\.\d+)?`;
const currencyPattern = String.raw`(?:₹\s*|(?:inr|rs\.?)\s*)`;
const moneyPattern = String.raw`(?<prefix>${currencyPattern})?(?<number>${numberPattern})(?:\s*(?<scale>lakhs?|lacs?|crores?))?(?:\s*(?<suffix>rupees|inr))?`;
const amount = `(?:${moneyPattern.replace(/\?<\w+>/g, '?:')})`;
const annualRate = String.raw`(-?${numberPattern})\s*%\s*(?:p\.?\s*a\.?|per (?:annum|year)|(?:annually|annual(?: rate| interest| return)?))`;
const duration = String.raw`(${numberPattern})\s*(years?|yrs?|months?)`;
const questionPrefix = /^(?:please\s+)?(?:(?:what (?:is|was)|calculate|compute|find|work out)\s+(?:the\s+)?)/i;
const formats = {
  cash: new Intl.NumberFormat('en-IN', {style:'currency',currency:'INR'}),
  number: new Intl.NumberFormat('en-IN', {maximumFractionDigits:8}),
  percent: new Intl.NumberFormat('en-IN', {style:'percent',maximumFractionDigits:4})
};

function money(value) {
  const match = new RegExp(`^${moneyPattern}$`, 'i').exec(value);
  if (!match) return null;
  const {prefix, number, scale, suffix} = match.groups;
  const multiplier = !scale ? 1 : /^crore/i.test(scale) ? 1e7 : 1e5;
  const parsed = Number(number.replaceAll(',', '')) * multiplier;
  return parsed <= 1e13 ? {value:parsed, currency:Boolean(prefix || suffix), paise:Math.round(parsed * 100)} : null;
}

function describeChange(start, end, years) {
  if (!start || !end || start.value <= 0 || (years !== undefined && (!(years > 0) || years > 1000))) return null;
  const format = start.currency || end.currency ? formats.cash : formats.number;
  const change = (end.value - start.value) / start.value;
  if (years !== undefined) {
    const rate = end.value === 0 ? -1 : Math.expm1(Math.log(end.value / start.value) / years);
    if (!Number.isFinite(rate)) return null;
    return {heading:'Compound annual growth rate',text:`The CAGR is ${formats.percent.format(rate)} over ${formats.number.format(years)} years. Calculation: (${format.format(end.value)} ÷ ${format.format(start.value)})^(1 ÷ ${years}) − 1. This uses the starting and ending values and assumes no intermediate cash flows.`};
  }
  return {heading:'Percentage change',text:`The change from ${format.format(start.value)} to ${format.format(end.value)} is ${formats.percent.format(change)} (${format.format(end.value - start.value)} in value). Calculation: (ending value − starting value) ÷ starting value × 100.`};
}

function grow(payment, annual, length, unit, sip, timing) {
  if (!payment || payment.value <= 0 || !(annual > -100 && annual <= 1000)) return null;
  const months = /^m/i.test(unit) ? length : length * 12;
  if (!Number.isSafeInteger(months) || months < 1 || months > 1200) return null;
  const monthly = annual / 1200;
  const growth = Math.expm1(months * Math.log1p(monthly));
  const invested = payment.value * (sip ? months : 1);
  const factor = monthly ? growth / monthly : months;
  const beginning = /^beginning|^start/i.test(timing || '');
  const balance = payment.value * (sip ? factor * (beginning ? 1 + monthly : 1) : 1 + growth);
  if (!Number.isFinite(balance) || balance > 1e15 || invested > 1e15) return null;
  const fmt = formats.cash.format;
  const rate = formats.percent.format(annual / 100);
  const assumption = sip ? `${fmt(payment.value)} contributed at the ${beginning ? 'start' : 'end'} of each month` : `One starting deposit of ${fmt(payment.value)}`;
  return {heading:sip?'SIP future value':'Monthly compound growth',text:`The projected ending value is ${fmt(balance)} after ${months} ${months === 1 ? 'month' : 'months'}. Total contributed: ${fmt(invested)}. Projected ${balance < invested ? 'loss' : 'gain'}: ${fmt(Math.abs(balance - invested))}. ${assumption} at a constant nominal annual rate of ${rate}, divided by 12 for monthly compounding. This illustrative calculation excludes fees and taxes.`};
}

function position(capital, riskText, entry, stop) {
  if (!capital || !entry || !stop || ![capital, entry, stop].every(item => item.paise > 0 && Math.abs(item.value * 100 - item.paise) < 1e-5) || stop.paise >= entry.paise) return null;
  const percent = /%$/.test(riskText);
  const risk = money(riskText.replace(/\s*%$/, ''));
  if (!risk || risk.value <= 0 || (percent && risk.value > 100) || (!percent && !risk.currency)) return null;
  const percentageUnits = Math.round(risk.value * 1e6);
  if (percent && Math.abs(risk.value * 1e6 - percentageUnits) > 1e-5) return null;
  if (!percent && Math.abs(risk.value * 100 - risk.paise) > 1e-5) return null;

  const budget = percent ? BigInt(capital.paise) * BigInt(percentageUnits) / 100000000n : BigInt(risk.paise);
  if (budget < 1n || budget > BigInt(capital.paise)) return null;
  const perShare = BigInt(entry.paise - stop.paise);
  const sharesByRisk = budget / perShare;
  const sharesByCash = BigInt(capital.paise) / BigInt(entry.paise);
  const shares = Number(sharesByRisk < sharesByCash ? sharesByRisk : sharesByCash);
  const fmt = formats.cash.format;
  return {heading:'Cash equity position size',text:`The supplied limits allow ${formats.number.format(shares)} whole shares. Risk budget: ${fmt(Number(budget) / 100)}. Entry minus stop: ${fmt(Number(perShare) / 100)} per share. The result is the lower of risk budget ÷ risk per share and capital ÷ entry, rounded down. At this size, the entry cost is ${fmt(shares * entry.paise / 100)} and the loss at the specified stop price is ${fmt(shares * Number(perShare) / 100)} before fees or slippage.`};
}

function positionInputs(query) {
  const prefix = /^(?:position size|cash equity position size)\s*[:-]?\s*(?:with\s+)?/i.exec(query);
  if (!prefix) return null;
  const field = new RegExp(String.raw`^(capital|risk|entry(?: price)?|stop(?:[ -]loss)?)\s*(?::|=|at\b|of\b)?\s*(${numberPattern}\s*%|${amount})`, 'i');
  const values = {};
  let rest = query.slice(prefix[0].length);
  for (let index = 0; index < 4; index++) {
    const match = field.exec(rest);
    if (!match) return null;
    const name = match[1].toLowerCase().split(/[ -]/)[0];
    if (Object.hasOwn(values, name) || (name !== 'risk' && /%$/.test(match[2]))) return null;
    values[name] = match[2];
    rest = rest.slice(match[0].length).replace(/^(?:\s*[,;]\s*|\s+)(?:and\s+)?/i, '');
  }
  if (rest || !values.risk) return null;
  return position(money(values.capital), values.risk, money(values.entry), money(values.stop));
}

function arithmetic(input) {
  const source = input.replace(/\s*=\s*$/, '').replaceAll('×', '*').replaceAll('÷', '/').replaceAll('−', '-').trim();
  if (!/^[\d,.()+*/\-\s]+$/.test(source) || !/[+*/-]/.test(source) || /^\d{1,4}([-/])\d{1,2}\1\d{1,4}$/.test(source)) return null;
  const tokens = source.match(new RegExp(`${numberPattern}|\\.\\d+|[()+*/-]|\\s+`, 'g')) || [];
  if (tokens.join('') !== source || tokens.length > 100) return null;
  const parts = tokens.filter(token => !/^\s/.test(token));
  let next = 0;
  function term() {
    const token = parts[next++];
    if (token === '(') {
      const inner = expression(0);
      return parts[next++] === ')' ? inner : null;
    }
    if (token === '-' || token === '+') {
      const inner = term();
      return inner && [token === '-' ? -inner[0] : inner[0], inner[1]];
    }
    if (!token || !/^[\d.]/.test(token)) return null;
    const [integer, fraction = ''] = token.replaceAll(',', '').split('.');
    return [BigInt(integer + fraction), 10n ** BigInt(fraction.length)];
  }
  function expression(minimum) {
    let result = term();
    while (next < parts.length) {
      const operator = parts[next];
      const precedence = operator === '+' || operator === '-' ? 1 : operator === '*' || operator === '/' ? 2 : 0;
      if (precedence <= minimum) break;
      next++;
      const right = expression(precedence);
      if (!result || !right || (operator === '/' && right[0] === 0n)) return null;
      const [a,b] = result, [c,d] = right;
      if (operator === '+') result = [a*d + c*b, b*d];
      if (operator === '-') result = [a*d - c*b, b*d];
      if (operator === '*') result = [a*c, b*d];
      if (operator === '/') result = c < 0n ? [-a*d, -b*c] : [a*d, b*c];
    }
    return result;
  }
  const answer = expression(0);
  if (next !== parts.length || !answer) return null;
  const [numerator, denominator] = answer;
  const magnitude = numerator < 0n ? -numerator : numerator;
  const scale = 100000000n;
  const scaled = magnitude * scale;
  const rounded = (scaled + denominator / 2n) / denominator;
  const exact = scaled % denominator === 0n;
  const fraction = (rounded % scale).toString().padStart(8, '0').replace(/0+$/, '');
  const whole = formats.number.format(rounded / scale);
  const shown = `${numerator < 0n && rounded ? '−' : ''}${whole}${fraction ? '.' + fraction : ''}`;
  return {heading:'Arithmetic',text:`${input.replace(/\s*=\s*$/, '')} ${exact ? '=' : '≈'} ${shown}. Evaluated using standard order of operations.`};
}

function solve(text) {
  if (typeof text !== 'string' || text.length > 400 || /[\r\n]/.test(text)) return null;
  const query = text.trim().replace(/[?!.]+$/, '').replace(questionPrefix, '').trim()
    .replace(/\bat\s+(?:(?:a|an|the)\s+)?(?:nominal\s+)?annual\s+(?:rate|return|interest)\s+of\s+(-?[\d,.]+)\s*%/i, 'at $1% annually');
  const match = pattern => new RegExp(`^${pattern}$`, 'i').exec(query);
  let found = match(String.raw`(?:cagr|compound annual growth rate)(?:\s+(?:of|on))?\s+from\s+(${amount})\s+to\s+(${amount})\s+(?:over|in|after)\s+(${numberPattern})\s*(?:years?|yrs?)`);
  if (found) return describeChange(money(found[1]), money(found[2]), Number(found[3].replaceAll(',', '')));

  found = match(String.raw`(?:(?:(?:absolute|percentage|percent|price|total|stock)\s+)?(?:change|return|gain|loss)\s+(?:in\s+price\s+)?|(?:(?:stock|share)\s+)?price\s+(?:went|moved|rose|fell)\s+)from\s+(${amount})\s+to\s+(${amount})`);
  if (found) return describeChange(money(found[1]), money(found[2]));

  found = match(String.raw`(sip(?:\s+future value)?|future value(?:\s+of)?)\s*(?:of\s+)?(${amount})\s*(?:(?:per month|monthly)\s+)?(?:at\s+${annualRate}\s+for\s+${duration}|for\s+${duration}\s+at\s+${annualRate})(?:\s+(?:compounded monthly|with monthly compounding))?(?:[\s,]+(?:at\s+)?(?:the\s+)?(beginning|start|end)\s+of\s+each\s+month)?`);
  if (found) {
    const [,mode,payment,rateFirst,durationSecond,unitSecond,durationFirst,unitFirst,rateSecond,timing] = found;
    const sip = /^sip/i.test(mode) || /(?:per month|monthly)\s+(?:at|for)/i.test(query);
    if (!sip && (timing || !/(?:compounded monthly|with monthly compounding)$/i.test(query))) return null;
    const number = value => Number(value.replaceAll(',', ''));
    return grow(money(payment), number(rateFirst || rateSecond), number(durationSecond || durationFirst), unitSecond || unitFirst, sip, timing);
  }

  found = match(String.raw`compound\s+(${amount})\s+monthly\s+at\s+${annualRate}\s+for\s+${duration}`);
  if (found) return grow(money(found[1]), Number(found[2].replaceAll(',', '')), Number(found[3].replaceAll(',', '')), found[4], false);

  if (/^(?:cash equity )?position size\b/i.test(query)) return positionInputs(query);

  found = match(String.raw`(-?${numberPattern})\s*%\s+of\s+(${amount})`);
  if (found) {
    const base = money(found[2]);
    const rate = Number(found[1].replaceAll(',', '')) / 100;
    const result = base && base.value * rate;
    if (!base || !Number.isFinite(result) || Math.abs(result) > 1e15) return null;
    const format = base.currency ? formats.cash : formats.number;
    return {heading:'Percentage of a value',text:`${formats.percent.format(rate)} of ${format.format(base.value)} is ${format.format(result)}. Calculation: base × percentage ÷ 100.`};
  }
  return arithmetic(query);
}

module.exports = {solve};

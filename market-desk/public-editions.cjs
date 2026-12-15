'use strict';
const fs = require('node:fs');
const path = require('node:path');
const {randomUUID} = require('node:crypto');

const dayPattern = /^\d{4}-\d{2}-\d{2}$/;
const kinds = ['collection', 'news', 'edition', 'patternReport'];
function createPublicEditions(directory) {
  const file = directory && path.join(directory, 'morning-editions.json');
  let entries = {};
  try {
    const saved = JSON.parse(fs.readFileSync(file, 'utf8'));
    entries = Object.fromEntries(Object.entries(saved).filter(([day, value]) =>
      dayPattern.test(day) && value && typeof value === 'object' && !Array.isArray(value)));
  } catch {}
  function put(day, kind, value) {
    if (!dayPattern.test(day) || !kinds.includes(kind) || !value) return;
    entries[day] = {...entries[day], [kind]: value};
    const dates = Object.keys(entries).sort().reverse();
    for (const date of dates.slice(14)) delete entries[date];
    if (!file) return;
    const temporary = file + '.' + randomUUID() + '.tmp';
    try {
      fs.mkdirSync(directory, {recursive: true, mode: 0o700});
      fs.writeFileSync(temporary, JSON.stringify(entries), {mode: 0o600, flag: 'wx'});
      fs.renameSync(temporary, file);
    } catch {
      // A disk failure should leave both the previous public file and today's in-memory report available.
      try { fs.unlinkSync(temporary); } catch {}
    }
  }
  const read = (day, kind) => entries[day]?.[kind] || null;
  function unfinished(today) {
    const earliest = new Date(Date.parse(today) - 3 * 86400000).toISOString().slice(0,10);
    return Object.keys(entries).sort().reverse().filter(day =>
      day >= earliest && day < today && !entries[day].edition && entries[day].news?.items?.length);
  }
  function list(today) {
    return Object.keys(entries).sort().reverse().filter(day => day <= today && (entries[day].edition || entries[day].patternReport))
      .map(day => ({day, edition: read(day, 'edition'), patternReport: read(day, 'patternReport')}));
  }
  return {read, put, list, unfinished};
}

module.exports = {createPublicEditions};

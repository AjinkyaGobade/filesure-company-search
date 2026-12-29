import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import {
  buildIndex,
  damerauLevenshtein,
  getSimilarCompanies,
  MAX_QUERY_LENGTH,
  parseCSV,
  searchCompanies,
} from '../js/search.js';
import {
  decodeCIN,
  escapeHTML,
  formatCapitalCompact,
  formatCapitalExact,
  formatDate,
  highlightText,
} from '../js/formatters.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const csvPath = path.join(__dirname, '..', 'data', 'companies.csv');
const csvText = fs.readFileSync(csvPath, 'utf-8');
const rows = parseCSV(csvText);
const index = buildIndex(rows);

test('loads all 600 companies with 10 states and 4 statuses', () => {
  assert.equal(rows.length, 600);
  assert.equal(index.states.length, 10);
  assert.deepEqual(index.statuses, ['Active', 'Amalgamated', 'Under Liquidation', 'Strike Off']);
  assert.equal(index.records.filter((r) => r.hasOldName).length, 90);
});

test('damerau-levenshtein treats adjacent transposition as distance 1', () => {
  assert.equal(damerauLevenshtein('manhtan', 'manthan'), 1);
  assert.equal(damerauLevenshtein('logstics', 'logistics'), 1);
  assert.equal(damerauLevenshtein('abc', 'abc'), 0);
});

test('finds exact and near-twin companies for Chandika Textiles', () => {
  const res = searchCompanies(index, { query: 'Chandika Textiles' });
  assert.ok(res.totalMatches >= 5, `expected >= 5 matches, got ${res.totalMatches}`);
  const cins = res.items.slice(0, 5).map((i) => i.record.company_number);
  assert.ok(cins.includes('U63241UP2023PTC100000'));
  assert.ok(cins.includes('U39395MH1999PTC101781'));
  // Every returned near-twin should expose twinCount > 1 for disambiguation
  assert.ok(res.items[0].record.twinCount >= 5);
  const sims = getSimilarCompanies(index, res.items[0].record);
  assert.ok(sims.length >= 4);
});

test('handles spelling mistakes and transpositions (Manhtan Logstics)', () => {
  const res = searchCompanies(index, { query: 'Manhtan Logstics' });
  assert.ok(res.totalMatches >= 1, 'should find Manthan Logistics');
  assert.match(res.items[0].record.name, /^Manthan Logistics/i);
  assert.ok(res.items[0].matchedField === 'name');
});

test('handles phonetic / vowel swaps (Vasundara Cemicals, Quilon Agro, Westbrook Foods, Chandiqa)', () => {
  const cases = [
    ['Vasundara Cemicals', /Vasundhra Chemicals/i],
    ['Quilon Agro', /Quillon Agro/i],
    ['Westbrook Foods', /Westbrooke Foods/i],
    ['Chandiqa Textiles', /Chandika Textiles/i],
    ['Harborly Electricals', /Harbourly Electricals/i],
  ];
  for (const [q, expected] of cases) {
    const res = searchCompanies(index, { query: q });
    assert.ok(res.totalMatches >= 1, `expected matches for "${q}"`);
    assert.match(res.items[0].record.name, expected, `top match for "${q}" was "${res.items[0].record.name}"`);
  }
});

test('handles abbreviations, punctuation, and missing spaces', () => {
  const pvtRes = searchCompanies(index, { query: 'Chandika Pvt Ltd' });
  assert.ok(pvtRes.totalMatches >= 1);
  assert.match(pvtRes.items[0].record.name, /^Chandika/i);

  const spacedRes = searchCompanies(index, { query: 'blue peak trading' });
  assert.ok(spacedRes.totalMatches >= 1);
  assert.match(spacedRes.items[0].record.name, /^Bluepeak Trading/i);

  const parenRes = searchCompanies(index, { query: 'Girnar Infra India Ltd' });
  assert.ok(parenRes.totalMatches >= 1);
  assert.ok(parenRes.items.some((i) => i.record.name === 'Girnar Infra (India) Limited'));
});

test('finds companies by former (old_name) and tags them clearly', () => {
  const res = searchCompanies(index, { query: 'Everline Foods Pvt Ltd' });
  const oldMatch = res.items.find((i) => i.record.company_number === 'U91543WB1991PTC100411');
  assert.ok(oldMatch, 'should find Quillon Agro via former name Everline Foods Pvt Ltd');
  assert.equal(oldMatch.matchedField, 'old_name');
  assert.match(oldMatch.reason, /Former name/i);
});

test('ranks current name ahead of colliding old_name (Harbourly Electricals)', () => {
  const res = searchCompanies(index, { query: 'Harbourly Electricals' });
  assert.ok(res.totalMatches >= 2);
  // First match should be a current Harbourly Electricals entity
  assert.equal(res.items[0].matchedField, 'name');
  assert.match(res.items[0].record.name, /^Harbourly Electricals/i);
  // And Manthan Logistics (formerly Harbourly Electricals) should also appear
  const manthan = res.items.find((i) => i.record.company_number === 'U16488TG1997PTC100685');
  assert.ok(manthan, 'should also surface Manthan Logistics via old_name');
  assert.equal(manthan.matchedField, 'old_name');
});

test('matches full, spaced, partial, suffix, OCR-typo, and fuzzy CINs', () => {
  // Exact
  let res = searchCompanies(index, { query: 'U91543WB1991PTC100411' });
  assert.equal(res.items[0].record.company_number, 'U91543WB1991PTC100411');
  assert.equal(res.items[0].kind, 'cin_exact');

  // Lowercase + spaces/dashes
  res = searchCompanies(index, { query: 'u91543 wb-1991 ptc 100411' });
  assert.equal(res.items[0].record.company_number, 'U91543WB1991PTC100411');

  // 6-digit registration suffix
  res = searchCompanies(index, { query: '100685' });
  assert.equal(res.items[0].record.company_number, 'U16488TG1997PTC100685');
  assert.equal(res.items[0].kind, 'cin_suffix');

  // OCR confusable: letter O instead of digit 0
  res = searchCompanies(index, { query: 'U91543WB1991PTC1OO411' });
  assert.equal(res.items[0].record.company_number, 'U91543WB1991PTC100411');
  assert.equal(res.items[0].kind, 'cin_corrected');

  // 1-char wrong digit in CIN
  res = searchCompanies(index, { query: 'U91543WB1991PTC100419' });
  assert.ok(res.items.some((i) => i.record.company_number === 'U91543WB1991PTC100411'));

  // Partial state + year
  res = searchCompanies(index, { query: 'WB1991' });
  assert.ok(res.totalMatches >= 1);
  assert.ok(res.items.every((i) => i.record.company_number.includes('WB1991')));
});

test('handles empty, whitespace, nonsense, and very long queries safely', () => {
  const empty = searchCompanies(index, { query: '   ' });
  assert.equal(empty.hasQuery, false);
  assert.equal(empty.totalMatches, 600);

  const nonsense = searchCompanies(index, { query: 'zzzzqqqxxx123456' });
  assert.equal(nonsense.totalMatches, 0);

  const nearMiss = searchCompanies(index, { query: 'manthanxzz' });
  assert.ok(nearMiss.totalMatches >= 1 || nearMiss.suggestions.length >= 1);

  const longQuery = 'Chandika Textiles Private Limited '.repeat(25);
  const longRes = searchCompanies(index, { query: longQuery });
  assert.equal(longRes.query.wasTruncated, true);
  assert.ok(longRes.query.text.length <= MAX_QUERY_LENGTH);
  assert.ok(longRes.query.text.length >= MAX_QUERY_LENGTH - 5);
  assert.ok(longRes.totalMatches >= 1);

  const oldTypo = searchCompanies(index, { query: 'Everlin Food' });
  assert.ok(
    oldTypo.items.some((i) => i.record.company_number === 'U91543WB1991PTC100411' && i.matchedField === 'old_name'),
    'should find Quillon Agro even with a typo in its former name Everline Foods'
  );
});

test('provides zero-result diagnostics when filters hide real matches', () => {
  // Query exists in West Bengal, filter to Kerala + Strike Off where it shouldn't match
  const all = searchCompanies(index, { query: 'U91543WB1991PTC100411' });
  assert.equal(all.totalMatches, 1);

  const hidden = searchCompanies(index, {
    query: 'U91543WB1991PTC100411',
    state: 'Kerala',
    status: 'Strike Off',
  });
  assert.equal(hidden.totalMatches, 0);
  assert.equal(hidden.unfilteredCount, 1);
});

test('state and status filters and facet counts remain accurate', () => {
  const res = searchCompanies(index, {
    query: 'Manthan Logistics',
    state: 'Telangana',
    status: 'Active',
  });
  assert.ok(res.totalMatches >= 2);
  for (const item of res.items) {
    assert.equal(item.record.state, 'Telangana');
    assert.equal(item.record.status, 'Active');
  }
});

test('did-you-mean suggestions return real words for misspelled dead-ends', () => {
  const res = searchCompanies(index, { query: 'qqvasundhraaa' });
  if (res.totalMatches === 0) {
    assert.ok(
      res.suggestions.some((w) => /vasundhra/i.test(w)),
      `expected Vasundhra suggestion, got ${JSON.stringify(res.suggestions)}`
    );
  }
});

test('search runs fast across all 600 companies (< 25ms avg per query)', () => {
  const queries = [
    'Manhtan Logstics',
    'Everline Foods',
    'U91543WB1991PTC100411',
    'Chandika Textiles Pvt Ltd',
    'bluepeak',
    'Kaveriya Trading',
    'asdfghjklqwerty',
  ];
  const start = performance.now();
  for (let round = 0; round < 5; round++) {
    for (const q of queries) {
      searchCompanies(index, { query: q });
    }
  }
  const avg = (performance.now() - start) / (queries.length * 5);
  assert.ok(avg < 25, `average search took ${avg.toFixed(2)}ms (expected < 25ms)`);
});

test('formatters format INR, dates, CIN anatomy, and escape HTML safely', () => {
  assert.equal(formatCapitalCompact(42900000), '₹4.29 Cr');
  assert.equal(formatCapitalCompact(4900000), '₹49 L');
  assert.equal(formatCapitalExact(42900000), '₹4,29,00,000');
  assert.equal(formatDate('1997-10-23'), '23 Oct 1997');

  const parts = decodeCIN('U16488TG1997PTC100685');
  assert.equal(parts.length, 6);
  assert.equal(parts[2].meaning, 'Telangana');
  assert.equal(parts[4].meaning, 'Private Limited');

  assert.equal(escapeHTML('<script>alert("x")</script>'), '&lt;script&gt;alert(&quot;x&quot;)&lt;/script&gt;');
  assert.equal(
    highlightText('<b>Manthan</b> Logistics', ['Manthan']),
    '&lt;b&gt;<mark>Manthan</mark>&lt;/b&gt; Logistics'
  );
  assert.equal(
    highlightText('Aarohan Agro Private Limited', ['a']),
    '<mark>A</mark>arohan <mark>A</mark>gro Private Limited'
  );
});

test('handles single-character and two-character prefix queries', () => {
  const aRes = searchCompanies(index, { query: 'a' });
  assert.ok(aRes.totalMatches >= 17, `expected >= 17 matches for "a", got ${aRes.totalMatches}`);
  assert.match(aRes.items[0].record.name, /^Aarohan/i);
  assert.ok(aRes.items.some((i) => / Agro /i.test(i.record.name)));

  const maRes = searchCompanies(index, { query: 'ma' });
  assert.ok(maRes.totalMatches >= 10);
  assert.match(maRes.items[0].record.name, /^Manthan/i);

  const xRes = searchCompanies(index, { query: 'x' });
  assert.equal(xRes.totalMatches, 0);
});

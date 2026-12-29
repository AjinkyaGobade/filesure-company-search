/**
 * FileSure Company Search Engine
 * Zero-dependency, pure JS module (works identically in browser ES modules & Node tests).
 *
 * Handles:
 *  - RFC-4180 CSV parsing for companies.csv
 *  - Name & legal-suffix normalization (Pvt/Private, Ltd/Limited, (India), punctuation)
 *  - Indian-English phonetic encoding (ph/f, w/v, ee/i, q/k, double chars, silent h/e)
 *  - Damerau-Levenshtein distance (insert, delete, substitute, adjacent transposition)
 *  - Full, partial, spaced, and OCR-confusable (O/0, I/1) CIN matching
 *  - Current name + former (old_name) matching with transparent match reasons
 *  - Exact/near-twin grouping for disambiguation
 *  - Very long query capping (prevents UI lag or runaway scoring)
 *  - Helpful zero-result diagnostics (filter conflicts + "Did you mean" suggestions)
 */

export const MAX_QUERY_LENGTH = 120;
export const MAX_QUERY_TOKENS = 12;

const STATE_CODE_MAP = {
  DL: 'Delhi',
  GJ: 'Gujarat',
  KA: 'Karnataka',
  KL: 'Kerala',
  MH: 'Maharashtra',
  RJ: 'Rajasthan',
  TG: 'Telangana',
  TN: 'Tamil Nadu',
  UP: 'Uttar Pradesh',
  WB: 'West Bengal',
};

const STOP_WORDS = new Set([
  'private',
  'pvt',
  'limited',
  'ltd',
  'india',
  'llp',
  'the',
  'of',
  'and',
  'co',
  'company',
  'corp',
  'corporation',
]);

const SUFFIX_CANONICAL = {
  pvt: 'private',
  priv: 'private',
  ltd: 'limited',
  lim: 'limited',
  ind: 'india',
  corp: 'corporation',
  co: 'company',
};

/**
 * Parse RFC-4180 CSV text into an array of row objects.
 */
export function parseCSV(csvText) {
  const rows = [];
  let currentRow = [];
  let currentField = '';
  let inQuotes = false;

  const text = csvText.replace(/^\uFEFF/, ''); // strip BOM if present
  for (let i = 0; i < text.length; i++) {
    const ch = text[i];
    const next = text[i + 1];

    if (inQuotes) {
      if (ch === '"' && next === '"') {
        currentField += '"';
        i++;
      } else if (ch === '"') {
        inQuotes = false;
      } else {
        currentField += ch;
      }
    } else if (ch === '"') {
      inQuotes = true;
    } else if (ch === ',') {
      currentRow.push(currentField);
      currentField = '';
    } else if (ch === '\n' || ch === '\r') {
      if (ch === '\r' && next === '\n') i++;
      currentRow.push(currentField);
      currentField = '';
      if (currentRow.some((cell) => cell.length > 0)) {
        rows.push(currentRow);
      }
      currentRow = [];
    } else {
      currentField += ch;
    }
  }

  if (currentField.length > 0 || currentRow.length > 0) {
    currentRow.push(currentField);
    if (currentRow.some((cell) => cell.length > 0)) {
      rows.push(currentRow);
    }
  }

  if (rows.length === 0) return [];
  const headers = rows[0].map((h) => h.trim());
  return rows.slice(1).map((cells) => {
    const obj = {};
    for (let i = 0; i < headers.length; i++) {
      obj[headers[i]] = (cells[i] ?? '').trim();
    }
    return obj;
  });
}

/**
 * Clean user input, collapse whitespace, strip invisible characters,
 * and safely truncate extremely long pastes.
 */
export function sanitizeQuery(raw) {
  if (typeof raw !== 'string') {
    return { raw: '', text: '', wasTruncated: false, originalLength: 0 };
  }
  const cleaned = raw
    .replace(/[\u0000-\u001F\u007F\u200B-\u200D\uFEFF]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();

  const wasTruncated = cleaned.length > MAX_QUERY_LENGTH;
  const text = wasTruncated ? cleaned.slice(0, MAX_QUERY_LENGTH).trim() : cleaned;
  return {
    raw: cleaned,
    text,
    wasTruncated,
    originalLength: cleaned.length,
  };
}

/**
 * Normalize text for comparison: lowercase, strip diacritics, unify punctuation,
 * expand common legal abbreviations (pvt -> private, ltd -> limited).
 */
export function normalizeText(str) {
  if (!str) return '';
  return str
    .toLowerCase()
    .normalize('NFKD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/&/g, ' and ')
    .replace(/[^a-z0-9\s]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .split(' ')
    .filter(Boolean)
    .map((tok) => SUFFIX_CANONICAL[tok] || tok)
    .join(' ');
}

/**
 * Extract meaningful core tokens (removes Private/Limited/India/etc.).
 */
export function getCoreTokens(normalizedText) {
  if (!normalizedText) return [];
  const all = normalizedText.split(' ').filter(Boolean);
  const core = all.filter((t) => !STOP_WORDS.has(t));
  // Keep original tokens if stripping left nothing (e.g. user literally typed "India Private Limited")
  return core.length > 0 ? core : all;
}

/**
 * Lightweight phonetic encoder tailored to Indian-English company names.
 * Example: "Vasundhara" & "Vasundhra" -> "vasundara",
 *          "Quilon" & "Quillon" -> "kilon",
 *          "Westbrook" & "Westbrooke" -> "vestbruk",
 *          "Chandiqa" & "Chandika" -> "kandika",
 *          "Harborly" & "Harbourly" -> "arborli".
 */
export function phoneticKey(token) {
  if (!token) return '';
  let s = token.toLowerCase().replace(/[^a-z0-9]/g, '');
  if (!s) return '';

  // Keep short numeric tokens as-is
  if (/^\d+$/.test(s)) return s;

  // Common Indian-English orthographic equivalents
  s = s
    .replace(/^ph/, 'f')
    .replace(/ph/g, 'f')
    .replace(/gh/g, 'g')
    .replace(/kh/g, 'k')
    .replace(/ch/g, 'k')
    .replace(/sh/g, 's')
    .replace(/th/g, 't')
    .replace(/dh/g, 'd')
    .replace(/bh/g, 'b')
    .replace(/ck/g, 'k')
    .replace(/qu/g, 'k')
    .replace(/q/g, 'k')
    .replace(/c(?=[eiy])/g, 's')
    .replace(/c/g, 'k')
    .replace(/x/g, 'ks')
    .replace(/z/g, 's')
    .replace(/w/g, 'v')
    .replace(/ou/g, 'u')
    .replace(/oo/g, 'u')
    .replace(/ee/g, 'i')
    .replace(/ea/g, 'i')
    .replace(/ei/g, 'i')
    .replace(/ie/g, 'i')
    .replace(/y/g, 'i');

  // Drop weak medial/initial h (e.g. harbour -> arbor, sahyadri -> sayadri)
  if (s.length > 2) {
    s = s.replace(/h/g, '');
  }

  // Collapse repeated adjacent characters (e.g. quillon -> kilon, westbrooke -> vestbruke)
  s = s.replace(/(.)\1+/g, '$1');

  // Remove trailing silent 'e'
  if (s.length > 3 && s.endsWith('e')) {
    s = s.slice(0, -1);
  }

  return s;
}

/**
 * Normalize a CIN string for comparison (uppercase alphanumeric only).
 */
export function normalizeCIN(str) {
  if (!str) return '';
  return str.toUpperCase().replace(/[^A-Z0-9]/g, '');
}

/**
 * Collapse visually confusable OCR/typo characters in a CIN
 * (O/Q -> 0, I/L -> 1, S -> 5, B -> 8) so "U91543WB1991PTC1O0411" matches.
 * Applied carefully: keep letter slots untouched only when matching full-length CINs
 * against already-normalized company CINs.
 */
export function confusableCIN(str) {
  return normalizeCIN(str)
    .replace(/[OQ]/g, '0')
    .replace(/[IL]/g, '1')
    .replace(/S/g, '5')
    .replace(/B/g, '8');
}

/**
 * Optimal String Alignment (Damerau-Levenshtein) distance:
 * counts insertions, deletions, substitutions, and adjacent transpositions as 1 edit.
 * Early-aborts with Infinity when distance exceeds maxDist.
 */
export function damerauLevenshtein(a, b, maxDist = 4) {
  if (a === b) return 0;
  const alen = a.length;
  const blen = b.length;
  if (Math.abs(alen - blen) > maxDist) return Infinity;
  if (alen === 0) return blen;
  if (blen === 0) return alen;

  const dp = new Array(alen + 1);
  for (let i = 0; i <= alen; i++) {
    dp[i] = new Int16Array(blen + 1);
    dp[i][0] = i;
  }
  for (let j = 0; j <= blen; j++) {
    dp[0][j] = j;
  }

  for (let i = 1; i <= alen; i++) {
    let rowMin = Infinity;
    for (let j = 1; j <= blen; j++) {
      const cost = a[i - 1] === b[j - 1] ? 0 : 1;
      let val = Math.min(
        dp[i - 1][j] + 1, // deletion
        dp[i][j - 1] + 1, // insertion
        dp[i - 1][j - 1] + cost // substitution
      );
      if (i > 1 && j > 1 && a[i - 1] === b[j - 2] && a[i - 2] === b[j - 1]) {
        val = Math.min(val, dp[i - 2][j - 2] + 1); // adjacent transposition
      }
      dp[i][j] = val;
      if (val < rowMin) rowMin = val;
    }
    if (rowMin > maxDist) return Infinity;
  }

  return dp[alen][blen] <= maxDist ? dp[alen][blen] : Infinity;
}

/**
 * Determine how many typos we tolerate for a token of length len.
 */
export function maxTyposForLength(len) {
  if (len <= 2) return 0;
  if (len <= 4) return 1;
  if (len <= 8) return 2;
  return Math.min(3, Math.floor(len * 0.35));
}

/**
 * Pre-index all company records once for instant search & near-twin detection.
 */
export function buildIndex(rawRecords) {
  const twinCounts = new Map();
  const vocabCounts = new Map();

  const records = rawRecords.map((row) => {
    const capital = Number.parseInt(row.paid_up_capital_inr, 10) || 0;
    const cin = row.company_number || '';
    const cinNorm = normalizeCIN(cin);
    const cinConf = confusableCIN(cin);
    const cinSuffix = cinNorm.slice(-6);
    const entityType = cinNorm.slice(12, 15) === 'PLC' ? 'Public' : 'Private';

    const nameNorm = normalizeText(row.name);
    const nameCoreTokens = getCoreTokens(nameNorm);
    const nameCore = nameCoreTokens.join(' ');
    const nameCompact = nameCoreTokens.join('');
    const namePhoneticTokens = nameCoreTokens.map(phoneticKey);
    const nameAllTokens = nameNorm.split(' ').filter(Boolean);

    const hasOldName = Boolean(row.old_name && row.old_name.trim());
    const oldNorm = hasOldName ? normalizeText(row.old_name) : '';
    const oldCoreTokens = hasOldName ? getCoreTokens(oldNorm) : [];
    const oldCore = oldCoreTokens.join(' ');
    const oldCompact = oldCoreTokens.join('');
    const oldPhoneticTokens = oldCoreTokens.map(phoneticKey);

    const twinKey = nameCore;
    twinCounts.set(twinKey, (twinCounts.get(twinKey) || 0) + 1);

    // Build vocabulary for "Did you mean?" suggestions (original casing)
    const displayTokens = `${row.name} ${row.old_name || ''}`.split(/[\s(),.&/-]+/).filter(Boolean);
    for (const dt of displayTokens) {
      const lower = dt.toLowerCase();
      if (lower.length >= 4 && !STOP_WORDS.has(lower)) {
        const entry = vocabCounts.get(lower);
        if (entry) {
          entry.count++;
        } else {
          vocabCounts.set(lower, {
            word: dt,
            lower,
            phonetic: phoneticKey(lower),
            count: 1,
          });
        }
      }
    }

    return {
      company_number: cin,
      name: row.name,
      old_name: row.old_name || '',
      state: row.state,
      incorporated: row.incorporated,
      status: row.status,
      paid_up_capital_inr: capital,
      entityType,
      cinNorm,
      cinConf,
      cinSuffix,
      nameNorm,
      nameAllTokens,
      nameCore,
      nameCoreTokens,
      nameCompact,
      namePhoneticTokens,
      hasOldName,
      oldNorm,
      oldCore,
      oldCoreTokens,
      oldCompact,
      oldPhoneticTokens,
      twinKey,
      twinCount: 1, // populated below
    };
  });

  // Attach twinCount to every record
  for (const rec of records) {
    rec.twinCount = twinCounts.get(rec.twinKey) || 1;
  }

  // Extract sorted unique facets
  const states = Array.from(new Set(records.map((r) => r.state))).sort((a, b) => a.localeCompare(b));
  const statusOrder = ['Active', 'Amalgamated', 'Under Liquidation', 'Strike Off'];
  const presentStatuses = new Set(records.map((r) => r.status));
  const statuses = statusOrder.filter((s) => presentStatuses.has(s));
  for (const r of records) {
    if (!statuses.includes(r.status)) statuses.push(r.status);
  }

  const vocabulary = Array.from(vocabCounts.values());

  return {
    records,
    states,
    statuses,
    vocabulary,
    stateCodeMap: STATE_CODE_MAP,
  };
}

/**
 * Determine if the user's query looks like a CIN or registration number lookup.
 */
function analyzeCinQuery(text) {
  const norm = normalizeCIN(text);
  const digits = (norm.match(/\d/g) || []).length;
  const looksLikeCIN =
    digits >= 4 ||
    /^[UL]\d{2,}/.test(norm) ||
    /^[A-Z]{2}\d{4}/.test(norm) ||
    /(PTC|PLC)\d{2,}/.test(norm);

  return {
    norm,
    conf: confusableCIN(text),
    digits,
    looksLikeCIN,
  };
}

/**
 * Score a single query token against a list of target tokens (exact, prefix, phonetic, fuzzy).
 */
function matchTokenAgainst(qTok, qPhon, targetTokens, targetPhonTokens) {
  let best = { quality: 0, kind: null, distance: Infinity, matchedToken: null };
  const budget = maxTyposForLength(qTok.length);

  for (let i = 0; i < targetTokens.length; i++) {
    const tTok = targetTokens[i];
    const tPhon = targetPhonTokens[i];

    // 1. Exact token match
    if (qTok === tTok) {
      return { quality: 1.0, kind: 'exact', distance: 0, matchedToken: tTok };
    }

    // 2. Prefix match (min length 2, strong bonus for longer prefixes)
    if (qTok.length >= 2 && tTok.startsWith(qTok)) {
      const ratio = qTok.length / tTok.length;
      const quality = 0.8 + 0.16 * ratio;
      if (quality > best.quality) {
        best = { quality, kind: 'prefix', distance: 0, matchedToken: tTok };
      }
      continue;
    }

    // 3. Phonetic exact match (catches Quilon/Quillon, Chandiqa/Chandika, Westbrook/Westbrooke, etc.)
    if (qTok.length >= 4 && qPhon && qPhon === tPhon) {
      const quality = 0.84;
      if (quality > best.quality) {
        best = { quality, kind: 'phonetic', distance: 0, matchedToken: tTok };
      }
      continue;
    }

    // 4. Damerau-Levenshtein typo match (handles transpositions like Manhtan -> Manthan)
    if (budget > 0) {
      const dist = damerauLevenshtein(qTok, tTok, budget);
      if (dist !== Infinity) {
        const sim = 1 - dist / Math.max(qTok.length, tTok.length);
        // Require solid similarity so random words don't match short terms
        if (sim >= 0.56) {
          const quality = 0.52 + 0.34 * sim;
          if (quality > best.quality) {
            best = { quality, kind: 'fuzzy', distance: dist, matchedToken: tTok };
          }
        }
      } else if (tTok.length > qTok.length + 1 && qTok.length >= 4) {
        // Also check typo against same-length prefix of target (e.g. "vasundr" vs "vasundhra")
        const prefixTarget = tTok.slice(0, Math.min(tTok.length, qTok.length + 1));
        const pDist = damerauLevenshtein(qTok, prefixTarget, Math.max(1, budget - 1));
        if (pDist !== Infinity) {
          const quality = 0.62 - pDist * 0.08;
          if (quality > best.quality) {
            best = { quality, kind: 'fuzzy', distance: pDist, matchedToken: tTok };
          }
        }
      }
    }

    // 5. Phonetic distance 1 (e.g. "vasundara" vs "vasundhra" -> "vasundara" vs "vasundra")
    if (qPhon.length >= 5 && tPhon.length >= 5) {
      const pDist = damerauLevenshtein(qPhon, tPhon, 1);
      if (pDist === 1) {
        const quality = 0.72;
        if (quality > best.quality) {
          best = { quality, kind: 'phonetic', distance: 1, matchedToken: tTok };
        }
      }
    }
  }

  return best;
}

/**
 * Score a normalized query against one field (either current name or former old_name).
 */
function scoreNameField(
  qNorm,
  qCoreTokens,
  qCoreCompact,
  qPhonTokens,
  targetNorm,
  targetCore,
  targetCoreTokens,
  targetCompact,
  targetPhonTokens,
  isOldName
) {
  if (!targetNorm || qCoreTokens.length === 0) return null;

  const multiplier = isOldName ? 0.91 : 1.0;

  // 1. Exact full legal name match (including Pvt/Ltd normalized)
  if (qNorm === targetNorm) {
    return {
      score: 900 * multiplier,
      reason: isOldName ? 'Former name match' : 'Exact name match',
      kind: isOldName ? 'old_name' : 'exact',
      matchedField: isOldName ? 'old_name' : 'name',
      matchedTerms: [...qCoreTokens],
      correction: null,
    };
  }

  const qCore = qCoreTokens.join(' ');

  // 2. Exact core name match (ignoring Pvt/Ltd/(India))
  if (qCore === targetCore) {
    return {
      score: 860 * multiplier,
      reason: isOldName ? 'Former name match' : 'Exact name match',
      kind: isOldName ? 'old_name' : 'exact',
      matchedField: isOldName ? 'old_name' : 'name',
      matchedTerms: [...qCoreTokens],
      correction: null,
    };
  }

  // 2b. Single-character query (e.g. typing "a" or "m" as the first keystroke)
  if (qCoreTokens.length === 1 && qCoreTokens[0].length === 1 && /^[a-z]$/.test(qCoreTokens[0])) {
    const ch = qCoreTokens[0];
    if (targetCore.startsWith(ch)) {
      return {
        score: 800 * multiplier,
        reason: isOldName ? 'Former name match' : 'Starts with query',
        kind: isOldName ? 'old_name' : 'prefix',
        matchedField: isOldName ? 'old_name' : 'name',
        matchedTerms: [ch],
        correction: null,
      };
    }
    if (targetCoreTokens.some((tok) => tok.startsWith(ch))) {
      return {
        score: 720 * multiplier,
        reason: isOldName ? 'Former name match' : 'Starts with query',
        kind: isOldName ? 'old_name' : 'prefix',
        matchedField: isOldName ? 'old_name' : 'name',
        matchedTerms: [ch],
        correction: null,
      };
    }
    return null;
  }

  // 3. Prefix on core name (e.g. "ch", "chandika tex")
  if (qCore.length >= 2 && targetCore.startsWith(qCore)) {
    const typePenalty = qNorm.includes('private') && !targetNorm.includes('private') ? 25 : 0;
    const isExactFirstWord = targetCoreTokens[0] === qCoreTokens[0];
    return {
      score: (780 + (isExactFirstWord ? 20 : 0) - typePenalty) * multiplier,
      reason: isOldName ? 'Former name match' : 'Starts with query',
      kind: isOldName ? 'old_name' : 'prefix',
      matchedField: isOldName ? 'old_name' : 'name',
      matchedTerms: [...qCoreTokens],
      correction: null,
    };
  }

  // 4. Compact match without spaces (e.g. "blue peak" -> "Bluepeak", "manthanlogistics")
  if (qCoreCompact.length >= 4) {
    if (qCoreCompact === targetCompact) {
      return {
        score: 840 * multiplier,
        reason: isOldName ? 'Former name match' : 'Exact name match',
        kind: isOldName ? 'old_name' : 'exact',
        matchedField: isOldName ? 'old_name' : 'name',
        matchedTerms: [...qCoreTokens],
        correction: null,
      };
    }
    if (targetCompact.startsWith(qCoreCompact)) {
      return {
        score: 745 * multiplier,
        reason: isOldName ? 'Former name match' : 'Close name match',
        kind: isOldName ? 'old_name' : 'prefix',
        matchedField: isOldName ? 'old_name' : 'name',
        matchedTerms: [...qCoreTokens],
        correction: null,
      };
    }
    // Single compound typo (e.g. "bluepeka", "westbroook")
    if (qCoreTokens.length === 1 && qCoreCompact.length >= 5) {
      const dist = damerauLevenshtein(qCoreCompact, targetCompact, maxTyposForLength(qCoreCompact.length));
      if (dist !== Infinity && dist <= 2) {
        return {
          score: (680 - dist * 45) * multiplier,
          reason: isOldName ? 'Former name (spelling)' : 'Close spelling',
          kind: isOldName ? 'old_name' : 'fuzzy',
          matchedField: isOldName ? 'old_name' : 'name',
          matchedTerms: [qCoreCompact],
          correction: targetCore,
        };
      }
    }
    if (qCoreCompact.length >= 5 && targetCompact.includes(qCoreCompact)) {
      return {
        score: 690 * multiplier,
        reason: isOldName ? 'Former name match' : 'Contains query',
        kind: isOldName ? 'old_name' : 'contains',
        matchedField: isOldName ? 'old_name' : 'name',
        matchedTerms: [...qCoreTokens],
        correction: null,
      };
    }
  }

  // 5. Token-by-token matching (handles misspellings, out-of-order words, partial names)
  let totalQuality = 0;
  let matchedCount = 0;
  let exactCount = 0;
  let fuzzyCount = 0;
  let phoneticCount = 0;
  const matchedTerms = [];
  let firstCorrection = null;

  for (let i = 0; i < qCoreTokens.length; i++) {
    const qTok = qCoreTokens[i];
    const qPhon = qPhonTokens[i];
    const res = matchTokenAgainst(qTok, qPhon, targetCoreTokens, targetPhonTokens);
    if (res.quality > 0) {
      matchedCount++;
      totalQuality += res.quality;
      matchedTerms.push(res.matchedToken);
      if (res.kind === 'exact' || res.kind === 'prefix') exactCount++;
      if (res.kind === 'fuzzy') {
        fuzzyCount++;
        if (!firstCorrection && res.matchedToken && res.matchedToken !== qTok) {
          firstCorrection = res.matchedToken;
        }
      }
      if (res.kind === 'phonetic') {
        phoneticCount++;
        if (!firstCorrection && res.matchedToken && res.matchedToken !== qTok) {
          firstCorrection = res.matchedToken;
        }
      }
    }
  }

  if (matchedCount === 0) return null;

  const coverage = matchedCount / qCoreTokens.length;
  const avgQuality = totalQuality / qCoreTokens.length;

  // Enforce relevance threshold:
  // - 1 token: must match cleanly (handled above)
  // - 2 tokens: must match at least 1 strong token (prefer both!)
  // - 3+ tokens: must match at least 50% of tokens (avoids noise on random sentences)
  if (qCoreTokens.length >= 3 && coverage < 0.5) return null;
  if (qCoreTokens.length === 2 && coverage < 1.0 && avgQuality < 0.42) return null;

  // Penalty if query had many extra unrelated tokens
  const coverageBonus = coverage === 1 ? 1.0 : 0.42 + 0.35 * coverage;
  // Slight bonus if all matched tokens appear in order
  let score = 700 * avgQuality * coverageBonus * multiplier;

  // Small boost for exact word hits over fuzzy hits
  if (exactCount === qCoreTokens.length) {
    score += 40 * multiplier;
  }

  // If record has no extra unmatched core tokens (tight match), boost it slightly
  if (coverage === 1 && targetCoreTokens.length === qCoreTokens.length) {
    score += 25 * multiplier;
  }

  // Penalty if the user searched a very different company type word ("private" vs PLC or "public" vs PTC)
  if (qNorm.includes('private') && !targetNorm.includes('private')) {
    score -= 22;
  }

  let kind = 'token';
  let reason = 'Name match';
  if (isOldName) {
    kind = 'old_name';
    reason = fuzzyCount > 0 || phoneticCount > 0 ? 'Former name (close spelling)' : 'Former name match';
  } else if (fuzzyCount > 0 || phoneticCount > 0) {
    kind = 'fuzzy';
    reason = firstCorrection ? `Close spelling (${capitalize(firstCorrection)})` : 'Close spelling';
  } else if (exactCount === qCoreTokens.length && coverage === 1) {
    kind = 'exact_tokens';
    reason = 'Name match';
  } else {
    reason = 'Partial match';
  }

  return {
    score,
    reason,
    kind,
    matchedField: isOldName ? 'old_name' : 'name',
    matchedTerms: Array.from(new Set(matchedTerms)),
    correction: firstCorrection,
  };
}

/**
 * Score a CIN query against a record.
 */
function scoreCIN(cinQuery, rec) {
  if (!cinQuery.norm) return null;
  const q = cinQuery.norm;
  const qConf = cinQuery.conf;

  // 1. Exact CIN match
  if (q === rec.cinNorm) {
    return {
      score: 1000,
      reason: 'Exact CIN match',
      kind: 'cin_exact',
      matchedField: 'company_number',
      matchedTerms: [rec.company_number],
    };
  }

  // 2. Confusable exact CIN match (e.g. letter O typed for digit 0, I/L typed for 1)
  if (q.length === rec.cinNorm.length && qConf === rec.cinConf) {
    return {
      score: 945,
      reason: 'CIN match (corrected O/0 or I/1)',
      kind: 'cin_corrected',
      matchedField: 'company_number',
      matchedTerms: [rec.company_number],
    };
  }

  // 3. Exact 6-digit registration suffix match (e.g. "100685")
  if (q.length === 6 && /^\d{6}$/.test(q) && rec.cinSuffix === q) {
    return {
      score: 890,
      reason: 'Registration number match',
      kind: 'cin_suffix',
      matchedField: 'company_number',
      matchedTerms: [q],
    };
  }

  // 4. Substring CIN match (e.g. "WB1991", "PTC1004", "U91543")
  if (q.length >= 4 && rec.cinNorm.includes(q)) {
    return {
      score: 790 + 60 * (q.length / rec.cinNorm.length),
      reason: 'Partial CIN match',
      kind: 'cin_partial',
      matchedField: 'company_number',
      matchedTerms: [q],
    };
  }

  // 5. Confusable substring CIN match (length >= 6)
  if (q.length >= 6 && rec.cinConf.includes(qConf)) {
    return {
      score: 760,
      reason: 'Partial CIN match (corrected O/0 or I/1)',
      kind: 'cin_corrected',
      matchedField: 'company_number',
      matchedTerms: [q],
    };
  }

  // 6. Fuzzy CIN match (1–2 edits on full or near-full CIN)
  if (q.length >= 12) {
    const dist = damerauLevenshtein(q, rec.cinNorm, 2);
    if (dist !== Infinity) {
      return {
        score: 810 - dist * 55,
        reason: `Close CIN (${dist} char off)`,
        kind: 'cin_fuzzy',
        matchedField: 'company_number',
        matchedTerms: [rec.company_number],
      };
    }
  }

  return null;
}

function capitalize(str) {
  if (!str) return '';
  return str.charAt(0).toUpperCase() + str.slice(1);
}

/**
 * Compute helpful "Did you mean" suggestions from the dataset vocabulary
 * when a search returns 0 results.
 */
export function buildSuggestions(index, qCoreTokens) {
  if (!qCoreTokens || qCoreTokens.length === 0) return [];
  const scored = new Map();

  for (const qTok of qCoreTokens) {
    if (qTok.length < 3) continue;
    const qPhon = phoneticKey(qTok);
    const maxDist = Math.max(2, Math.min(4, Math.floor(qTok.length * 0.45)));

    for (const entry of index.vocabulary) {
      let quality = 0;
      if (entry.lower.startsWith(qTok) || qTok.startsWith(entry.lower.slice(0, 4))) {
        quality = 0.72;
      } else if (entry.phonetic === qPhon) {
        quality = 0.85;
      } else {
        const dist = damerauLevenshtein(qTok, entry.lower, maxDist);
        if (dist !== Infinity) {
          const sim = 1 - dist / Math.max(qTok.length, entry.lower.length);
          if (sim >= 0.42) quality = sim * 0.9;
        } else if (qPhon.length >= 4) {
          const pDist = damerauLevenshtein(qPhon, entry.phonetic, 2);
          if (pDist !== Infinity) {
            quality = 0.55 - pDist * 0.12;
          }
        }
      }

      if (quality > 0) {
        const prev = scored.get(entry.lower);
        const total = quality + Math.min(entry.count, 50) * 0.001;
        if (!prev || total > prev.score) {
          scored.set(entry.lower, { word: entry.word, score: total });
        }
      }
    }
  }

  return Array.from(scored.values())
    .sort((a, b) => b.score - a.score)
    .slice(0, 5)
    .map((s) => s.word);
}

/**
 * Main search entry point.
 *
 * @param {ReturnType<typeof buildIndex>} index
 * @param {object} options
 * @param {string} [options.query]
 * @param {string} [options.state] - '' for all
 * @param {string} [options.status] - '' for all
 * @param {string} [options.sort] - 'relevance' | 'name_asc' | 'date_desc' | 'date_asc' | 'capital_desc'
 */
export function searchCompanies(index, options = {}) {
  const { state = '', status = '', sort = 'relevance' } = options;
  const sanitized = sanitizeQuery(options.query || '');
  const hasQuery = sanitized.text.length > 0;

  let scoredAll = [];

  if (!hasQuery) {
    scoredAll = index.records.map((rec) => ({
      record: rec,
      score: rec.status === 'Active' ? 1 : 0,
      reason: null,
      kind: 'browse',
      matchedField: null,
      matchedTerms: [],
      correction: null,
    }));
  } else {
    const cinQuery = analyzeCinQuery(sanitized.text);
    const qNorm = normalizeText(sanitized.text);
    const qCoreTokens = getCoreTokens(qNorm).slice(0, MAX_QUERY_TOKENS);
    const qCoreCompact = qCoreTokens.join('');
    const qPhonTokens = qCoreTokens.map(phoneticKey);

    for (const rec of index.records) {
      let bestMatch = null;

      // 1. Try CIN matching when query has digits or CIN-like pattern
      if (cinQuery.looksLikeCIN) {
        const cinMatch = scoreCIN(cinQuery, rec);
        if (cinMatch && (!bestMatch || cinMatch.score > bestMatch.score)) {
          bestMatch = cinMatch;
        }
      }

      // 2. Try current name matching (skip only if exact CIN already hit 1000)
      if (!bestMatch || bestMatch.score < 1000) {
        const nameMatch = scoreNameField(
          qNorm,
          qCoreTokens,
          qCoreCompact,
          qPhonTokens,
          rec.nameNorm,
          rec.nameCore,
          rec.nameCoreTokens,
          rec.nameCompact,
          rec.namePhoneticTokens,
          false
        );
        if (nameMatch && (!bestMatch || nameMatch.score > bestMatch.score)) {
          bestMatch = nameMatch;
        }

        // 3. Try former (old_name) matching
        if (rec.hasOldName) {
          const oldMatch = scoreNameField(
            qNorm,
            qCoreTokens,
            qCoreCompact,
            qPhonTokens,
            rec.oldNorm,
            rec.oldCore,
            rec.oldCoreTokens,
            rec.oldCompact,
            rec.oldPhoneticTokens,
            true
          );
          if (oldMatch && (!bestMatch || oldMatch.score > bestMatch.score)) {
            bestMatch = oldMatch;
          }
        }
      }

      // Apply minimum noise floor so unrelated strings cleanly show 0 results
      if (bestMatch && bestMatch.score >= 300) {
        scoredAll.push({
          record: rec,
          ...bestMatch,
        });
      }
    }
  }

  // Facet counts computed dynamically against current query + the *other* filter
  const stateCounts = {};
  const statusCounts = {};
  for (const s of index.states) stateCounts[s] = 0;
  for (const st of index.statuses) statusCounts[st] = 0;

  for (const item of scoredAll) {
    const r = item.record;
    if (!status || r.status === status) {
      stateCounts[r.state] = (stateCounts[r.state] || 0) + 1;
    }
    if (!state || r.state === state) {
      statusCounts[r.status] = (statusCounts[r.status] || 0) + 1;
    }
  }

  // Apply active state + status filters
  const filtered = scoredAll.filter((item) => {
    if (state && item.record.state !== state) return false;
    if (status && item.record.status !== status) return false;
    return true;
  });

  // Sort results
  filtered.sort((a, b) => {
    if (sort === 'name_asc') {
      return a.record.name.localeCompare(b.record.name) || a.record.company_number.localeCompare(b.record.company_number);
    }
    if (sort === 'date_desc') {
      return b.record.incorporated.localeCompare(a.record.incorporated) || a.record.name.localeCompare(b.record.name);
    }
    if (sort === 'date_asc') {
      return a.record.incorporated.localeCompare(b.record.incorporated) || a.record.name.localeCompare(b.record.name);
    }
    if (sort === 'capital_desc') {
      return b.record.paid_up_capital_inr - a.record.paid_up_capital_inr || a.record.name.localeCompare(b.record.name);
    }

    // Default: relevance (with Active tie-breaker, then alphabetical for identical scores)
    if (hasQuery) {
      const scoreDiff = b.score - a.score;
      if (Math.abs(scoreDiff) > 0.5) return scoreDiff;
      const aActive = a.record.status === 'Active' ? 1 : 0;
      const bActive = b.record.status === 'Active' ? 1 : 0;
      if (aActive !== bActive) return bActive - aActive;
      return a.record.name.localeCompare(b.record.name) || b.record.incorporated.localeCompare(a.record.incorporated);
    }

    // Browse mode default: Active first, then alphabetical
    const aActive = a.record.status === 'Active' ? 1 : 0;
    const bActive = b.record.status === 'Active' ? 1 : 0;
    if (aActive !== bActive) return bActive - aActive;
    return a.record.name.localeCompare(b.record.name) || a.record.company_number.localeCompare(b.record.company_number);
  });

  // Zero-result diagnostics: only suggest alternate spellings when nothing matched globally
  let suggestions = [];
  if (hasQuery && scoredAll.length === 0) {
    const qNorm = normalizeText(sanitized.text);
    const qCoreTokens = getCoreTokens(qNorm).slice(0, MAX_QUERY_TOKENS);
    suggestions = buildSuggestions(index, qCoreTokens);
  }

  return {
    items: filtered,
    totalMatches: filtered.length,
    unfilteredCount: scoredAll.length,
    hasQuery,
    query: sanitized,
    stateCounts,
    statusCounts,
    suggestions,
  };
}

/**
 * Find other companies in the dataset with the same normalized core name (near-twins).
 */
export function getSimilarCompanies(index, record) {
  return index.records
    .filter((r) => r.twinKey === record.twinKey && r.company_number !== record.company_number)
    .sort((a, b) => {
      if (a.state === record.state && b.state !== record.state) return -1;
      if (b.state === record.state && a.state !== record.state) return 1;
      return b.incorporated.localeCompare(a.incorporated);
    });
}

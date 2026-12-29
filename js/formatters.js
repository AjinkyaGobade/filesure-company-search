/**
 * Display formatters & safe HTML highlighting utilities for FileSure Company Search.
 */

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

const STATUS_META = {
  Active: { cls: 'status-active', label: 'Active' },
  Amalgamated: { cls: 'status-amalgamated', label: 'Amalgamated' },
  'Strike Off': { cls: 'status-strike-off', label: 'Strike Off' },
  'Under Liquidation': { cls: 'status-liquidation', label: 'Under Liquidation' },
};

const STATE_NAMES = {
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

export function escapeHTML(str) {
  return String(str ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

export function getStatusMeta(status) {
  return STATUS_META[status] || { cls: 'status-default', label: status || 'Unknown' };
}

/**
 * Format INR in compact Indian notation: ₹4.29 Cr, ₹48.5 L, ₹9.2 K.
 */
export function formatCapitalCompact(amount) {
  const num = Number(amount) || 0;
  if (num >= 10000000) {
    const cr = num / 10000000;
    return `₹${trimDecimals(cr)} Cr`;
  }
  if (num >= 100000) {
    const lakh = num / 100000;
    return `₹${trimDecimals(lakh)} L`;
  }
  return `₹${num.toLocaleString('en-IN')}`;
}

function trimDecimals(val) {
  const fixed = val.toFixed(2);
  return fixed.replace(/\.?0+$/, '');
}

/**
 * Format INR with full Indian comma grouping: ₹4,29,00,000.
 */
export function formatCapitalExact(amount) {
  const num = Number(amount) || 0;
  return `₹${num.toLocaleString('en-IN')}`;
}

/**
 * Format ISO date (YYYY-MM-DD) to readable Indian legal style: "23 Oct 1997".
 */
export function formatDate(isoDate) {
  if (!isoDate) return '—';
  const parts = isoDate.split('-');
  if (parts.length !== 3) return isoDate;
  const year = parts[0];
  const monthIdx = Number.parseInt(parts[1], 10) - 1;
  const day = Number.parseInt(parts[2], 10);
  if (!MONTHS[monthIdx] || Number.isNaN(day)) return isoDate;
  return `${day} ${MONTHS[monthIdx]} ${year}`;
}

/**
 * Compute company age label in years relative to a reference year/date.
 */
export function formatCompanyAge(isoDate, now = new Date()) {
  if (!isoDate) return '';
  const d = new Date(`${isoDate}T00:00:00`);
  if (Number.isNaN(d.getTime())) return '';
  let years = now.getFullYear() - d.getFullYear();
  const m = now.getMonth() - d.getMonth();
  if (m < 0 || (m === 0 && now.getDate() < d.getDate())) {
    years--;
  }
  if (years < 1) return '<1 yr';
  return `${years} yr${years === 1 ? '' : 's'}`;
}

/**
 * Decode a 21-character Indian CIN into its structured MCA components.
 */
export function decodeCIN(cin) {
  const clean = String(cin || '').toUpperCase().trim();
  if (clean.length !== 21) return null;

  const listing = clean.slice(0, 1);
  const nic = clean.slice(1, 6);
  const stateCode = clean.slice(6, 8);
  const year = clean.slice(8, 12);
  const classCode = clean.slice(12, 15);
  const regNo = clean.slice(15, 21);

  return [
    {
      part: listing,
      label: 'Listing',
      meaning: listing === 'L' ? 'Listed company' : listing === 'U' ? 'Unlisted company' : 'Other',
    },
    {
      part: nic,
      label: 'Industry (NIC)',
      meaning: `Activity code ${nic}`,
    },
    {
      part: stateCode,
      label: 'RoC State',
      meaning: STATE_NAMES[stateCode] || stateCode,
    },
    {
      part: year,
      label: 'Year',
      meaning: `Incorporated ${year}`,
    },
    {
      part: classCode,
      label: 'Ownership',
      meaning:
        classCode === 'PTC'
          ? 'Private Limited'
          : classCode === 'PLC'
            ? 'Public Limited'
            : classCode,
    },
    {
      part: regNo,
      label: 'Reg. No.',
      meaning: 'RoC serial number',
    },
  ];
}

/**
 * Safely highlight matched terms inside plain text using <mark>.
 * Always HTML-escapes the underlying text first.
 */
export function highlightText(text, terms) {
  if (!text) return '';
  if (!terms || terms.length === 0) return escapeHTML(text);

  const unique = Array.from(
    new Set(
      terms
        .map((t) => String(t || '').trim())
        .filter((t) => t.length >= 1)
    )
  ).sort((a, b) => b.length - a.length);

  if (unique.length === 0) return escapeHTML(text);

  const pattern = unique
    .map((t) => {
      const escaped = t.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
      return t.length === 1 ? `\\b${escaped}` : escaped;
    })
    .join('|');
  const regex = new RegExp(`(${pattern})`, 'ig');

  const parts = String(text).split(regex);
  return parts
    .map((part, idx) => (idx % 2 === 1 ? `<mark>${escapeHTML(part)}</mark>` : escapeHTML(part)))
    .join('');
}

/**
 * Build a clean citation string for CAs/lawyers copying a company record.
 */
export function buildCompanySummary(rec) {
  const lines = [
    rec.name,
    `CIN: ${rec.company_number}`,
    `Status: ${rec.status} | State: ${rec.state} | Incorporated: ${formatDate(rec.incorporated)}`,
    `Paid-up Capital: ${formatCapitalExact(rec.paid_up_capital_inr)} (${formatCapitalCompact(rec.paid_up_capital_inr)})`,
  ];
  if (rec.old_name) {
    lines.push(`Formerly known as: ${rec.old_name}`);
  }
  return lines.join('\n');
}

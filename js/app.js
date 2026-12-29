/**
 * FileSure Company Search — UI Controller
 */

import {
  buildIndex,
  getSimilarCompanies,
  MAX_QUERY_LENGTH,
  parseCSV,
  searchCompanies,
} from './search.js';
import {
  buildCompanySummary,
  decodeCIN,
  escapeHTML,
  formatCapitalCompact,
  formatCapitalExact,
  formatCompanyAge,
  formatDate,
  getStatusMeta,
  highlightText,
} from './formatters.js';

const PAGE_SIZE = 25;
const MAX_COMPARE = 3;

const state = {
  index: null,
  query: '',
  stateFilter: '',
  statusFilter: '',
  sort: 'relevance',
  visibleCount: PAGE_SIZE,
  activeRowIndex: -1,
  lastResult: null,
  selectedCins: [],
  openDrawerCin: null,
  compareOpen: false,
  toastTimer: null,
};

const el = {};

function cacheElements() {
  const ids = [
    'dataset-meta',
    'brand-home',
    'search-input',
    'clear-btn',
    'search-kbd',
    'search-hint',
    'examples-row',
    'status-pills',
    'state-filter',
    'sort-select',
    'results-summary',
    'active-filters',
    'twin-notice',
    'loading-state',
    'error-state',
    'error-message',
    'retry-btn',
    'empty-state',
    'empty-title',
    'empty-desc',
    'empty-actions',
    'suggestions-wrap',
    'suggestions-list',
    'results-shell',
    'results-list',
    'load-more-wrap',
    'showing-note',
    'load-more-btn',
    'compare-tray',
    'compare-count',
    'compare-hint',
    'compare-clear-btn',
    'compare-open-btn',
    'detail-backdrop',
    'detail-drawer',
    'drawer-type',
    'drawer-title',
    'drawer-body',
    'drawer-close-btn',
    'compare-backdrop',
    'compare-modal',
    'compare-modal-body',
    'compare-close-btn',
    'toast',
  ];
  for (const id of ids) {
    el[id] = document.getElementById(id);
  }
}

function readUrlState() {
  const params = new URLSearchParams(window.location.search);
  state.query = params.get('q') || '';
  state.stateFilter = params.get('state') || '';
  state.statusFilter = params.get('status') || '';
  const sort = params.get('sort') || 'relevance';
  const validSorts = ['relevance', 'name_asc', 'date_desc', 'date_asc', 'capital_desc'];
  state.sort = validSorts.includes(sort) ? sort : 'relevance';
}

function syncUrlState() {
  const params = new URLSearchParams();
  if (state.query.trim()) params.set('q', state.query.trim());
  if (state.stateFilter) params.set('state', state.stateFilter);
  if (state.statusFilter) params.set('status', state.statusFilter);
  if (state.sort && state.sort !== 'relevance') params.set('sort', state.sort);

  const qs = params.toString();
  const nextUrl = qs ? `${window.location.pathname}?${qs}` : window.location.pathname;
  window.history.replaceState(null, '', nextUrl);
}

function showToast(message) {
  el.toast.textContent = message;
  el.toast.hidden = false;
  if (state.toastTimer) clearTimeout(state.toastTimer);
  state.toastTimer = setTimeout(() => {
    el.toast.hidden = true;
  }, 2200);
}

async function copyText(text, label = 'Copied to clipboard') {
  try {
    await navigator.clipboard.writeText(text);
    showToast(label);
    return true;
  } catch {
    // Fallback for restricted clipboard contexts
    const ta = document.createElement('textarea');
    ta.value = text;
    ta.setAttribute('readonly', '');
    ta.style.position = 'fixed';
    ta.style.left = '-9999px';
    document.body.appendChild(ta);
    ta.select();
    let ok = false;
    try {
      ok = document.execCommand('copy');
      if (ok) showToast(label);
    } catch {
      ok = false;
    }
    document.body.removeChild(ta);
    if (!ok) showToast('Could not copy automatically');
    return ok;
  }
}

async function loadData() {
  el['loading-state'].hidden = false;
  el['error-state'].hidden = true;
  el['results-shell'].hidden = true;
  el['empty-state'].hidden = true;
  el['load-more-wrap'].hidden = true;

  try {
    const res = await fetch('./data/companies.csv', { cache: 'no-cache' });
    if (!res.ok) {
      throw new Error(`HTTP ${res.status} while fetching companies.csv`);
    }
    const csvText = await res.text();
    const rows = parseCSV(csvText);
    if (rows.length === 0) {
      throw new Error('The company dataset appears to be empty.');
    }

    state.index = buildIndex(rows);
    el['dataset-meta'].textContent = `${rows.length.toLocaleString('en-IN')} companies · ${state.index.states.length} states`;

    // Validate URL filter values against actual dataset facets
    if (state.stateFilter && !state.index.states.includes(state.stateFilter)) {
      state.stateFilter = '';
    }
    if (state.statusFilter && !state.index.statuses.includes(state.statusFilter)) {
      state.statusFilter = '';
    }

    // Sync controls to initial URL state
    el['search-input'].value = state.query;
    el['sort-select'].value = state.sort;

    el['loading-state'].hidden = true;
    render();
  } catch (err) {
    el['loading-state'].hidden = true;
    el['error-state'].hidden = false;
    el['dataset-meta'].textContent = 'Unavailable';
    const isFileProtocol = window.location.protocol === 'file:';
    el['error-message'].textContent = isFileProtocol
      ? 'Browsers block loading CSV files directly from disk. Run a local server (for example: python3 -m http.server) and open http://localhost:8000.'
      : `Could not load data/companies.csv (${err.message}). Please try again.`;
  }
}

function renderStatusPills(result) {
  const counts = result.statusCounts;
  const totalForAll = Object.values(counts).reduce((sum, n) => sum + n, 0);

  const options = [{ value: '', label: 'All', count: totalForAll }];
  for (const status of state.index.statuses) {
    options.push({ value: status, label: status, count: counts[status] || 0 });
  }

  el['status-pills'].innerHTML = options
    .map((opt) => {
      const active = state.statusFilter === opt.value;
      return `<button
        type="button"
        class="status-pill-btn"
        data-status="${escapeHTML(opt.value)}"
        aria-pressed="${active}"
      >
        <span>${escapeHTML(opt.label)}</span>
        <span class="pill-count">${opt.count}</span>
      </button>`;
    })
    .join('');
}

function renderStateOptions(result) {
  const counts = result.stateCounts;
  const totalAll = Object.values(counts).reduce((sum, n) => sum + n, 0);
  const current = state.stateFilter;

  const opts = [`<option value="">All states (${totalAll})</option>`];
  for (const st of state.index.states) {
    const count = counts[st] || 0;
    const selected = current === st ? ' selected' : '';
    opts.push(`<option value="${escapeHTML(st)}"${selected}>${escapeHTML(st)} (${count})</option>`);
  }
  el['state-filter'].innerHTML = opts.join('');
}

function renderActiveFilters() {
  const tags = [];
  if (state.statusFilter) {
    tags.push(
      `<span class="filter-tag">Status: ${escapeHTML(state.statusFilter)} <button type="button" data-clear-filter="status" aria-label="Remove status filter">&times;</button></span>`
    );
  }
  if (state.stateFilter) {
    tags.push(
      `<span class="filter-tag">State: ${escapeHTML(state.stateFilter)} <button type="button" data-clear-filter="state" aria-label="Remove state filter">&times;</button></span>`
    );
  }
  if (tags.length > 0) {
    tags.push(
      `<button type="button" class="reset-filters-btn" data-clear-filter="all">Clear filters</button>`
    );
  }
  el['active-filters'].innerHTML = tags.join('');
}

function renderSearchHint(result) {
  const hasRaw = state.query.length > 0;
  el['clear-btn'].hidden = !hasRaw;
  el['search-kbd'].hidden = hasRaw;
  el['examples-row'].hidden = result.hasQuery;

  if (result.query.wasTruncated) {
    el['search-hint'].hidden = false;
    el['search-hint'].textContent = `Input was ${result.query.originalLength} characters long, so only the first ${MAX_QUERY_LENGTH} characters are used for matching. Try entering just the company name or CIN.`;
  } else {
    el['search-hint'].hidden = true;
    el['search-hint'].textContent = '';
  }
}

function renderTwinNotice(result) {
  if (!result.hasQuery || result.items.length < 2) {
    el['twin-notice'].hidden = true;
    return;
  }

  // Count groups with 2+ visible matches sharing the same normalized core name
  const groupCounts = new Map();
  for (const item of result.items) {
    const key = item.record.twinKey;
    groupCounts.set(key, (groupCounts.get(key) || 0) + 1);
  }

  let largestName = '';
  let largestCount = 0;
  for (const [key, count] of groupCounts.entries()) {
    if (count > largestCount) {
      largestCount = count;
      largestName = key;
    }
  }

  if (largestCount < 2) {
    el['twin-notice'].hidden = true;
    return;
  }

  const label = largestName
    .split(' ')
    .map((w) => (w ? w[0].toUpperCase() + w.slice(1) : ''))
    .join(' ');

  el['twin-notice'].hidden = false;
  el['twin-notice'].innerHTML = `
    <span><strong>${largestCount} similarly named companies</strong> matched for "${escapeHTML(label)}". Check the CIN, status, incorporation date, and capital — or tick checkboxes to compare side by side.</span>
  `;
}

function renderResultsSummary(result) {
  const { totalMatches, hasQuery, query } = result;
  if (!hasQuery) {
    if (state.stateFilter || state.statusFilter) {
      el['results-summary'].innerHTML = `<strong>${totalMatches}</strong> ${totalMatches === 1 ? 'company' : 'companies'} matching selected filters`;
    } else {
      el['results-summary'].innerHTML = `Browsing all <strong>${totalMatches}</strong> companies &middot; Active entities listed first`;
    }
    return;
  }

  const shortQ = query.text.length > 40 ? `${query.text.slice(0, 40)}…` : query.text;
  if (totalMatches === 0) {
    el['results-summary'].innerHTML = `No matches for <strong>"${escapeHTML(shortQ)}"</strong>`;
  } else {
    el['results-summary'].innerHTML = `<strong>${totalMatches}</strong> ${totalMatches === 1 ? 'match' : 'matches'} for <strong>"${escapeHTML(shortQ)}"</strong>`;
  }
}

function renderEmptyState(result) {
  el['results-shell'].hidden = true;
  el['load-more-wrap'].hidden = true;
  el['empty-state'].hidden = false;

  const shortQ = result.query.text.length > 48 ? `${result.query.text.slice(0, 48)}…` : result.query.text;
  const activeFilterNames = [];
  if (state.stateFilter) activeFilterNames.push(state.stateFilter);
  if (state.statusFilter) activeFilterNames.push(state.statusFilter);

  if (result.hasQuery && result.unfilteredCount > 0 && activeFilterNames.length > 0) {
    el['empty-title'].textContent = `No matches in ${activeFilterNames.join(' · ')}`;
    el['empty-desc'].textContent = `There ${result.unfilteredCount === 1 ? 'is' : 'are'} ${result.unfilteredCount} matching ${result.unfilteredCount === 1 ? 'company' : 'companies'} for "${shortQ}" in other states or statuses.`;
    el['empty-actions'].innerHTML = `
      <button type="button" class="btn btn-primary" data-empty-action="clear-filters">
        Show all ${result.unfilteredCount} ${result.unfilteredCount === 1 ? 'match' : 'matches'}
      </button>
      <button type="button" class="btn btn-secondary" data-empty-action="clear-all">
        Clear search
      </button>
    `;
  } else if (result.hasQuery) {
    el['empty-title'].textContent = `No companies matched "${shortQ}"`;
    el['empty-desc'].textContent = activeFilterNames.length > 0
      ? `Nothing matched even after checking names, former names, and CINs with filters (${activeFilterNames.join(', ')}).`
      : 'We checked current names, former names, and CIN numbers, including close spellings.';
    el['empty-actions'].innerHTML = `
      <button type="button" class="btn btn-secondary" data-empty-action="clear-all">Clear search and browse all</button>
    `;
  } else {
    el['empty-title'].textContent = 'No companies match these filters';
    el['empty-desc'].textContent = `Try removing ${activeFilterNames.join(' or ')} to view available companies.`;
    el['empty-actions'].innerHTML = `
      <button type="button" class="btn btn-primary" data-empty-action="clear-filters">Reset filters</button>
    `;
  }

  if (result.suggestions && result.suggestions.length > 0) {
    el['suggestions-wrap'].hidden = false;
    el['suggestions-list'].innerHTML = result.suggestions
      .map(
        (word) =>
          `<button type="button" class="suggestion-btn" data-suggestion="${escapeHTML(word)}">${escapeHTML(word)}</button>`
      )
      .join('');
  } else {
    el['suggestions-wrap'].hidden = true;
    el['suggestions-list'].innerHTML = '';
  }
}

function buildRowHTML(item, idx) {
  const rec = item.record;
  const statusMeta = getStatusMeta(rec.status);
  const isSelected = state.selectedCins.includes(rec.company_number);
  const isActiveNav = idx === state.activeRowIndex;
  const nameHighlightTerms = item.matchedField === 'name' ? item.matchedTerms : [];
  const oldHighlightTerms = item.matchedField === 'old_name' ? item.matchedTerms : [];
  const cinHighlightTerms = item.matchedField === 'company_number' ? item.matchedTerms : [];

  const isOldMatch = item.matchedField === 'old_name';
  const showReasonBadge =
    item.reason &&
    ['old_name', 'fuzzy', 'cin_corrected', 'cin_suffix', 'cin_fuzzy'].includes(item.kind);

  const sublineParts = [];
  if (rec.hasOldName) {
    sublineParts.push(
      `<span class="old-name-line${isOldMatch ? ' is-matched' : ''}">Formerly: <span class="old-name-text">${highlightText(rec.old_name, oldHighlightTerms)}</span></span>`
    );
  }
  if (showReasonBadge) {
    sublineParts.push(
      `<span class="badge-inline badge-reason${isOldMatch ? ' is-old' : ''}">${escapeHTML(item.reason)}</span>`
    );
  }
  if (rec.twinCount > 1) {
    sublineParts.push(
      `<span class="badge-inline badge-twin" title="${rec.twinCount} records share this core name">${rec.twinCount} similar</span>`
    );
  }

  const age = formatCompanyAge(rec.incorporated);
  const capCompact = formatCapitalCompact(rec.paid_up_capital_inr);
  const capExact = formatCapitalExact(rec.paid_up_capital_inr);

  return `
    <li
      class="company-row${isSelected ? ' is-selected' : ''}${isActiveNav ? ' is-active-nav' : ''}"
      data-cin="${escapeHTML(rec.company_number)}"
      data-index="${idx}"
      tabindex="0"
      aria-label="${escapeHTML(rec.name)}, ${escapeHTML(rec.status)}, ${escapeHTML(rec.state)}, CIN ${escapeHTML(rec.company_number)}"
    >
      <div class="row-check-wrap">
        <input
          type="checkbox"
          class="row-checkbox"
          data-compare-check="${escapeHTML(rec.company_number)}"
          ${isSelected ? 'checked' : ''}
          aria-label="Select ${escapeHTML(rec.name)} to compare"
        >
      </div>

      <div class="cell-company">
        <h3 class="company-name">${highlightText(rec.name, nameHighlightTerms)}</h3>
        ${sublineParts.length > 0 ? `<div class="company-subline">${sublineParts.join('')}</div>` : ''}
      </div>

      <div class="mobile-meta-grid">
        <span class="status-badge ${statusMeta.cls}"><span class="status-dot" aria-hidden="true"></span>${escapeHTML(statusMeta.label)}</span>
        <span class="mobile-meta-item">${escapeHTML(rec.state)}</span>
        <span class="mobile-meta-item">Inc. ${escapeHTML(formatDate(rec.incorporated))}</span>
        <span class="mobile-meta-item mobile-meta-capital">${escapeHTML(capCompact)}</span>
      </div>

      <div class="cell-cin">
        <span class="cin-text">${highlightText(rec.company_number, cinHighlightTerms)}</span>
        <button
          type="button"
          class="copy-cin-btn"
          data-copy-cin="${escapeHTML(rec.company_number)}"
          title="Copy CIN"
          aria-label="Copy CIN ${escapeHTML(rec.company_number)}"
        >
          <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
            <rect x="9" y="9" width="12" height="12" rx="2"/>
            <path d="M5 15H4a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h9a2 2 0 0 1 2 2v1"/>
          </svg>
        </button>
      </div>

      <div class="cell-status">
        <span class="status-badge ${statusMeta.cls}"><span class="status-dot" aria-hidden="true"></span>${escapeHTML(statusMeta.label)}</span>
      </div>

      <div class="cell-state">${escapeHTML(rec.state)}</div>

      <div class="cell-date">
        ${escapeHTML(formatDate(rec.incorporated))}
        ${age ? `<span class="cell-date-age">${escapeHTML(age)}</span>` : ''}
      </div>

      <div class="cell-capital" title="Paid-up capital: ${escapeHTML(capExact)}">
        ${escapeHTML(capCompact)}
        <span class="cell-capital-sub">${escapeHTML(rec.entityType)}</span>
      </div>
    </li>
  `;
}

function renderResultsList(result) {
  el['empty-state'].hidden = true;
  el['results-shell'].hidden = false;

  const visibleItems = result.items.slice(0, state.visibleCount);
  el['results-list'].innerHTML = visibleItems.map((item, idx) => buildRowHTML(item, idx)).join('');

  if (result.totalMatches > visibleItems.length) {
    el['load-more-wrap'].hidden = false;
    el['showing-note'].textContent = `Showing ${visibleItems.length} of ${result.totalMatches} companies`;
    const remaining = result.totalMatches - visibleItems.length;
    const nextBatch = Math.min(PAGE_SIZE, remaining);
    el['load-more-btn'].textContent = `Show ${nextBatch} more (${remaining} left)`;
  } else if (result.totalMatches > PAGE_SIZE) {
    el['load-more-wrap'].hidden = false;
    el['showing-note'].textContent = `Showing all ${result.totalMatches} companies`;
    el['load-more-btn'].hidden = true;
    return;
  } else {
    el['load-more-wrap'].hidden = true;
  }
  el['load-more-btn'].hidden = result.totalMatches <= visibleItems.length;
}

function renderCompareTray() {
  const count = state.selectedCins.length;
  if (count === 0 || state.compareOpen || state.openDrawerCin) {
    el['compare-tray'].hidden = true;
    return;
  }
  el['compare-tray'].hidden = false;
  el['compare-count'].textContent = `${count} selected (max ${MAX_COMPARE})`;
  if (count === 1) {
    el['compare-hint'].textContent = 'Select 1 more company to compare side by side';
    el['compare-open-btn'].disabled = true;
  } else {
    el['compare-hint'].textContent = 'Ready to inspect differences side by side';
    el['compare-open-btn'].disabled = false;
  }
}

function render() {
  if (!state.index) return;

  const result = searchCompanies(state.index, {
    query: state.query,
    state: state.stateFilter,
    status: state.statusFilter,
    sort: state.sort,
  });
  state.lastResult = result;

  renderSearchHint(result);
  renderStatusPills(result);
  renderStateOptions(result);
  renderActiveFilters();
  renderResultsSummary(result);
  renderTwinNotice(result);
  renderCompareTray();

  if (result.totalMatches === 0) {
    renderEmptyState(result);
  } else {
    renderResultsList(result);
  }

  syncUrlState();
}

function openDetailDrawer(cin) {
  if (!state.index) return;
  const rec = state.index.records.find((r) => r.company_number === cin);
  if (!rec) return;

  state.openDrawerCin = cin;
  const statusMeta = getStatusMeta(rec.status);
  const parts = decodeCIN(rec.company_number);
  const similar = getSimilarCompanies(state.index, rec);
  const isCompared = state.selectedCins.includes(rec.company_number);
  const age = formatCompanyAge(rec.incorporated);

  el['drawer-type'].textContent = `${rec.entityType} Company · ${rec.state}`;
  el['drawer-title'].textContent = rec.name;

  const cinBreakdownHTML = parts
    ? `<div class="cin-parts">${parts
        .map(
          (p) => `
          <div class="cin-part">
            <div class="cin-part-code">${escapeHTML(p.part)}</div>
            <div class="cin-part-label">${escapeHTML(p.label)}</div>
            <div class="cin-part-meaning">${escapeHTML(p.meaning)}</div>
          </div>`
        )
        .join('')}</div>`
    : '';

  const similarHTML =
    similar.length > 0
      ? `
        <section class="drawer-section">
          <h3 class="drawer-section-title">Similar companies in registry (${similar.length})</h3>
          <div class="similar-list">
            ${similar
              .map((sim) => {
                const simStatus = getStatusMeta(sim.status);
                const sameState = sim.state === rec.state;
                return `
                  <button type="button" class="similar-card" data-open-cin="${escapeHTML(sim.company_number)}">
                    <div class="similar-card-top">
                      <span class="similar-card-name">${escapeHTML(sim.name)}</span>
                      <span class="status-badge ${simStatus.cls}"><span class="status-dot" aria-hidden="true"></span>${escapeHTML(simStatus.label)}</span>
                    </div>
                    <div class="similar-card-meta">
                      <span class="similar-card-cin">${escapeHTML(sim.company_number)}</span>
                      <span>${escapeHTML(sim.state)}${sameState ? ' <span class="same-state-tag">Same state</span>' : ''}</span>
                      <span>Inc. ${escapeHTML(formatDate(sim.incorporated))}</span>
                      <span>${escapeHTML(formatCapitalCompact(sim.paid_up_capital_inr))}</span>
                    </div>
                  </button>
                `;
              })
              .join('')}
          </div>
        </section>
      `
      : '';

  el['drawer-body'].innerHTML = `
    <div class="drawer-status-row">
      <span class="status-badge ${statusMeta.cls}"><span class="status-dot" aria-hidden="true"></span>${escapeHTML(statusMeta.label)}</span>
      ${rec.twinCount > 1 ? `<span class="badge-inline badge-twin">${rec.twinCount} similarly named entities exist</span>` : ''}
    </div>

    <div class="drawer-actions">
      <button type="button" class="btn btn-primary btn-sm" data-drawer-copy-cin="${escapeHTML(rec.company_number)}">
        Copy CIN
      </button>
      <button type="button" class="btn btn-secondary btn-sm" data-drawer-copy-summary="${escapeHTML(rec.company_number)}">
        Copy summary
      </button>
      <button type="button" class="btn btn-secondary btn-sm" data-drawer-toggle-compare="${escapeHTML(rec.company_number)}">
        ${isCompared ? 'Remove from compare' : 'Add to compare'}
      </button>
    </div>

    <div class="detail-grid">
      <div class="detail-item">
        <div class="detail-item-label">Registered State</div>
        <div class="detail-item-value">${escapeHTML(rec.state)}</div>
      </div>
      <div class="detail-item">
        <div class="detail-item-label">Company Type</div>
        <div class="detail-item-value">${escapeHTML(rec.entityType)} Limited</div>
      </div>
      <div class="detail-item">
        <div class="detail-item-label">Date of Incorporation</div>
        <div class="detail-item-value">${escapeHTML(formatDate(rec.incorporated))}</div>
        ${age ? `<div class="detail-item-sub">${escapeHTML(age)} since incorporation</div>` : ''}
      </div>
      <div class="detail-item">
        <div class="detail-item-label">Paid-up Capital</div>
        <div class="detail-item-value">${escapeHTML(formatCapitalCompact(rec.paid_up_capital_inr))}</div>
        <div class="detail-item-sub">${escapeHTML(formatCapitalExact(rec.paid_up_capital_inr))}</div>
      </div>
      ${
        rec.hasOldName
          ? `
        <div class="detail-item detail-item-full">
          <div class="detail-item-label">Former Name</div>
          <div class="detail-item-value">${escapeHTML(rec.old_name)}</div>
        </div>`
          : ''
      }
    </div>

    <section class="drawer-section">
      <h3 class="drawer-section-title">CIN Breakdown</h3>
      <div class="cin-banner">
        <span class="cin-banner-code">${escapeHTML(rec.company_number)}</span>
      </div>
      ${cinBreakdownHTML}
    </section>

    ${similarHTML}
  `;

  el['detail-backdrop'].hidden = false;
  el['detail-drawer'].hidden = false;
  el['detail-drawer'].scrollTop = 0;
  el['drawer-body'].scrollTop = 0;
  document.body.style.overflow = 'hidden';
  renderCompareTray();
  el['drawer-close-btn'].focus();
}

function closeDetailDrawer() {
  state.openDrawerCin = null;
  el['detail-backdrop'].hidden = true;
  el['detail-drawer'].hidden = true;
  if (!state.compareOpen) {
    document.body.style.overflow = '';
  }
  renderCompareTray();
}

function toggleCompareSelection(cin) {
  const idx = state.selectedCins.indexOf(cin);
  if (idx >= 0) {
    state.selectedCins.splice(idx, 1);
  } else {
    if (state.selectedCins.length >= MAX_COMPARE) {
      showToast(`You can compare up to ${MAX_COMPARE} companies at once`);
      return false;
    }
    state.selectedCins.push(cin);
  }
  renderCompareTray();
  // Keep checkboxes & row highlights in sync without resetting scroll
  document.querySelectorAll('.company-row').forEach((row) => {
    const rowCin = row.dataset.cin;
    const checked = state.selectedCins.includes(rowCin);
    row.classList.toggle('is-selected', checked);
    const cb = row.querySelector('.row-checkbox');
    if (cb) cb.checked = checked;
  });
  return true;
}

function openCompareModal() {
  if (!state.index || state.selectedCins.length < 2) return;
  const recs = state.selectedCins
    .map((cin) => state.index.records.find((r) => r.company_number === cin))
    .filter(Boolean);

  if (recs.length < 2) return;
  state.compareOpen = true;

  const fields = [
    {
      label: 'CIN',
      getValue: (r) => r.company_number,
      render: (r) => `<span class="cin-text">${escapeHTML(r.company_number)}</span>`,
    },
    {
      label: 'Status',
      getValue: (r) => r.status,
      render: (r) => {
        const meta = getStatusMeta(r.status);
        return `<span class="status-badge ${meta.cls}"><span class="status-dot" aria-hidden="true"></span>${escapeHTML(meta.label)}</span>`;
      },
    },
    {
      label: 'State',
      getValue: (r) => r.state,
      render: (r) => escapeHTML(r.state),
    },
    {
      label: 'Incorporated',
      getValue: (r) => r.incorporated,
      render: (r) => `${escapeHTML(formatDate(r.incorporated))} <span class="cell-date-age">(${escapeHTML(formatCompanyAge(r.incorporated))})</span>`,
    },
    {
      label: 'Paid-up Capital',
      getValue: (r) => String(r.paid_up_capital_inr),
      render: (r) => `<strong>${escapeHTML(formatCapitalCompact(r.paid_up_capital_inr))}</strong><div class="detail-item-sub">${escapeHTML(formatCapitalExact(r.paid_up_capital_inr))}</div>`,
    },
    {
      label: 'Type',
      getValue: (r) => r.entityType,
      render: (r) => `${escapeHTML(r.entityType)} Limited`,
    },
    {
      label: 'Former Name',
      getValue: (r) => r.old_name || '—',
      render: (r) => (r.old_name ? escapeHTML(r.old_name) : '<span style="color:var(--ink-subtle)">None on record</span>'),
    },
  ];

  el['compare-modal-body'].innerHTML = `
    <table class="compare-table">
      <thead>
        <tr>
          <th aria-label="Field"></th>
          ${recs
            .map(
              (r) => `
              <th>
                <div>${escapeHTML(r.name)}</div>
                <button type="button" class="compare-remove" data-compare-remove="${escapeHTML(r.company_number)}">Remove</button>
              </th>`
            )
            .join('')}
        </tr>
      </thead>
      <tbody>
        ${fields
          .map((field) => {
            const values = recs.map(field.getValue);
            const hasDiff = new Set(values).size > 1;
            return `
              <tr class="${hasDiff ? 'is-diff' : ''}">
                <th scope="row">${escapeHTML(field.label)}</th>
                ${recs.map((r) => `<td>${field.render(r)}</td>`).join('')}
              </tr>
            `;
          })
          .join('')}
      </tbody>
    </table>
  `;

  el['compare-backdrop'].hidden = false;
  el['compare-modal'].hidden = false;
  document.body.style.overflow = 'hidden';
  renderCompareTray();
  el['compare-close-btn'].focus();
}

function closeCompareModal() {
  state.compareOpen = false;
  el['compare-backdrop'].hidden = true;
  el['compare-modal'].hidden = true;
  if (!state.openDrawerCin) {
    document.body.style.overflow = '';
  }
  renderCompareTray();
}

function clearAll() {
  state.query = '';
  state.stateFilter = '';
  state.statusFilter = '';
  state.sort = 'relevance';
  state.visibleCount = PAGE_SIZE;
  state.activeRowIndex = -1;
  el['search-input'].value = '';
  el['sort-select'].value = 'relevance';
  render();
  el['search-input'].focus();
}

function bindEvents() {
  // Search input — instant filtering
  el['search-input'].addEventListener('input', (e) => {
    state.query = e.target.value;
    state.visibleCount = PAGE_SIZE;
    state.activeRowIndex = -1;
    render();
  });

  // Clear button
  el['clear-btn'].addEventListener('click', () => {
    state.query = '';
    state.visibleCount = PAGE_SIZE;
    state.activeRowIndex = -1;
    el['search-input'].value = '';
    render();
    el['search-input'].focus();
  });

  // Brand home reset
  el['brand-home'].addEventListener('click', (e) => {
    e.preventDefault();
    clearAll();
  });

  // Example chips
  el['examples-row'].addEventListener('click', (e) => {
    const chip = e.target.closest('[data-query]');
    if (!chip) return;
    state.query = chip.dataset.query;
    state.visibleCount = PAGE_SIZE;
    state.activeRowIndex = -1;
    el['search-input'].value = state.query;
    render();
    el['search-input'].focus();
  });

  // Status filter pills
  el['status-pills'].addEventListener('click', (e) => {
    const btn = e.target.closest('[data-status]');
    if (!btn) return;
    const val = btn.dataset.status;
    state.statusFilter = state.statusFilter === val && val !== '' ? '' : val;
    state.visibleCount = PAGE_SIZE;
    state.activeRowIndex = -1;
    render();
  });

  // State select
  el['state-filter'].addEventListener('change', (e) => {
    state.stateFilter = e.target.value;
    state.visibleCount = PAGE_SIZE;
    state.activeRowIndex = -1;
    render();
  });

  // Sort select
  el['sort-select'].addEventListener('change', (e) => {
    state.sort = e.target.value;
    state.visibleCount = PAGE_SIZE;
    state.activeRowIndex = -1;
    render();
  });

  // Active filter tags
  el['active-filters'].addEventListener('click', (e) => {
    const btn = e.target.closest('[data-clear-filter]');
    if (!btn) return;
    const which = btn.dataset.clearFilter;
    if (which === 'status' || which === 'all') state.statusFilter = '';
    if (which === 'state' || which === 'all') state.stateFilter = '';
    state.visibleCount = PAGE_SIZE;
    render();
  });

  // Empty state actions & suggestions
  el['empty-state'].addEventListener('click', (e) => {
    const actionBtn = e.target.closest('[data-empty-action]');
    if (actionBtn) {
      if (actionBtn.dataset.emptyAction === 'clear-filters') {
        state.stateFilter = '';
        state.statusFilter = '';
        state.visibleCount = PAGE_SIZE;
        render();
      } else {
        clearAll();
      }
      return;
    }

    const sugBtn = e.target.closest('[data-suggestion]');
    if (sugBtn) {
      state.query = sugBtn.dataset.suggestion;
      state.visibleCount = PAGE_SIZE;
      el['search-input'].value = state.query;
      render();
      el['search-input'].focus();
    }
  });

  // Results list interactions (copy CIN, compare checkbox, open drawer)
  el['results-list'].addEventListener('click', (e) => {
    const copyBtn = e.target.closest('[data-copy-cin]');
    if (copyBtn) {
      e.stopPropagation();
      const cin = copyBtn.dataset.copyCin;
      copyText(cin, `Copied CIN ${cin}`).then((ok) => {
        if (ok) {
          copyBtn.classList.add('copied');
          setTimeout(() => copyBtn.classList.remove('copied'), 1200);
        }
      });
      return;
    }

    const check = e.target.closest('[data-compare-check]');
    if (check) {
      e.stopPropagation();
      const allowed = toggleCompareSelection(check.dataset.compareCheck);
      if (!allowed) check.checked = false;
      return;
    }

    const row = e.target.closest('.company-row');
    if (row) {
      openDetailDrawer(row.dataset.cin);
    }
  });

  // Allow Enter / Space to open a focused row
  el['results-list'].addEventListener('keydown', (e) => {
    if (e.target.matches('input, button')) return;
    if (e.key === 'Enter' || e.key === ' ') {
      const row = e.target.closest('.company-row');
      if (row) {
        e.preventDefault();
        openDetailDrawer(row.dataset.cin);
      }
    }
  });

  // Load more
  el['load-more-btn'].addEventListener('click', () => {
    state.visibleCount += PAGE_SIZE;
    render();
  });

  // Retry button
  el['retry-btn'].addEventListener('click', () => loadData());

  // Detail drawer actions
  el['drawer-close-btn'].addEventListener('click', closeDetailDrawer);
  el['detail-backdrop'].addEventListener('click', closeDetailDrawer);

  el['drawer-body'].addEventListener('click', (e) => {
    const copyCinBtn = e.target.closest('[data-drawer-copy-cin]');
    if (copyCinBtn) {
      copyText(copyCinBtn.dataset.drawerCopyCin, 'CIN copied to clipboard');
      return;
    }

    const copySummaryBtn = e.target.closest('[data-drawer-copy-summary]');
    if (copySummaryBtn) {
      const rec = state.index.records.find((r) => r.company_number === copySummaryBtn.dataset.drawerCopySummary);
      if (rec) copyText(buildCompanySummary(rec), 'Company summary copied');
      return;
    }

    const toggleCmpBtn = e.target.closest('[data-drawer-toggle-compare]');
    if (toggleCmpBtn) {
      const cin = toggleCmpBtn.dataset.drawerToggleCompare;
      if (toggleCompareSelection(cin)) {
        const isNow = state.selectedCins.includes(cin);
        toggleCmpBtn.textContent = isNow ? 'Remove from compare' : 'Add to compare';
      }
      return;
    }

    const openSim = e.target.closest('[data-open-cin]');
    if (openSim) {
      openDetailDrawer(openSim.dataset.openCin);
    }
  });

  // Compare tray & modal
  el['compare-clear-btn'].addEventListener('click', () => {
    state.selectedCins = [];
    render();
  });
  el['compare-open-btn'].addEventListener('click', openCompareModal);
  el['compare-close-btn'].addEventListener('click', closeCompareModal);
  el['compare-backdrop'].addEventListener('click', closeCompareModal);
  el['compare-modal-body'].addEventListener('click', (e) => {
    const rm = e.target.closest('[data-compare-remove]');
    if (!rm) return;
    const cin = rm.dataset.compareRemove;
    state.selectedCins = state.selectedCins.filter((c) => c !== cin);
    renderCompareTray();
    render();
    if (state.selectedCins.length < 2) {
      closeCompareModal();
    } else {
      openCompareModal();
    }
  });

  // Global keyboard shortcuts
  document.addEventListener('keydown', (e) => {
    const target = e.target;
    const inInput = target.tagName === 'INPUT' || target.tagName === 'TEXTAREA' || target.tagName === 'SELECT';

    if (e.key === 'Escape') {
      if (state.compareOpen) {
        closeCompareModal();
      } else if (state.openDrawerCin) {
        closeDetailDrawer();
      } else if (state.query) {
        state.query = '';
        state.activeRowIndex = -1;
        el['search-input'].value = '';
        render();
        el['search-input'].focus();
      }
      return;
    }

    if (e.key === '/' && !inInput && !state.openDrawerCin && !state.compareOpen) {
      e.preventDefault();
      el['search-input'].focus();
      el['search-input'].select();
      return;
    }

    // Arrow key navigation through results while search input is focused or outside form controls
    if (!state.openDrawerCin && !state.compareOpen && state.lastResult && state.lastResult.items.length > 0) {
      const visibleMax = Math.min(state.visibleCount, state.lastResult.items.length) - 1;
      if (e.key === 'ArrowDown' && (!inInput || target === el['search-input'])) {
        e.preventDefault();
        state.activeRowIndex = Math.min(visibleMax, state.activeRowIndex + 1);
        updateActiveRowHighlight();
      } else if (e.key === 'ArrowUp' && (!inInput || target === el['search-input'])) {
        e.preventDefault();
        state.activeRowIndex = Math.max(-1, state.activeRowIndex - 1);
        updateActiveRowHighlight();
      } else if (e.key === 'Enter' && target === el['search-input'] && state.activeRowIndex >= 0) {
        e.preventDefault();
        const item = state.lastResult.items[state.activeRowIndex];
        if (item) openDetailDrawer(item.record.company_number);
      }
    }
  });
}

function updateActiveRowHighlight() {
  const rows = el['results-list'].querySelectorAll('.company-row');
  rows.forEach((row, idx) => {
    const active = idx === state.activeRowIndex;
    row.classList.toggle('is-active-nav', active);
    if (active) {
      row.scrollIntoView({ block: 'nearest' });
    }
  });
}

function init() {
  cacheElements();
  readUrlState();
  bindEvents();
  loadData();
}

init();

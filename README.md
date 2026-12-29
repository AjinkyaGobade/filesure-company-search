# FileSure — Company Search

A fast, zero-dependency company search page over 600 fictional Indian MCA company records, designed for Chartered Accountants, corporate lawyers, and business owners.

Built as a static HTML/CSS/ES-modules site so it opens instantly on any free host (GitHub Pages, Vercel, or Netlify) and is easy to read, test, and modify live.

## Features

- **Finds what people actually type**
  - **Spelling mistakes & transpositions**: Optimal String Alignment (Damerau-Levenshtein) treats adjacent swaps like `Manhtan` → `Manthan` as 1 edit.
  - **Phonetic / Indian-English variations**: Handles swaps such as `Quilon` ↔ `Quillon`, `Westbrook` ↔ `Westbrooke`, `Harborly` ↔ `Harbourly`, `Chandiqa` ↔ `Chandika`, and `Vasundara` ↔ `Vasundhra`.
  - **Legal suffix & punctuation normalization**: `Pvt`, `Ltd`, `(India)`, hyphens, and missing spaces (`blue peak` → `Bluepeak`) all normalize cleanly.
  - **Former names (`old_name`)**: Searches all 90 renamed entities (e.g. `Everline Foods` → `Quillon Agro India Private Limited`) and labels why the row matched. When a former name collides with another company's current name (e.g. `Harbourly Electricals`), the current company ranks first and the former-name match surfaces right underneath.
  - **CIN & registration number lookup**: Supports full CIN, lowercase/spaced CINs, partial slices (`WB1991`), 6-digit registration numbers (`100685`), 1–2 character typos, and OCR-confusable swaps (`O`↔`0`, `I`/`L`↔`1`).
- **Disambiguates near-twins clearly**
  - The dataset contains **132 exact duplicate names** and **28 same-name + same-state collisions** (for example, two *Active* `Manthan Logistics Private Limited` entries in Telangana).
  - Every row displays **CIN (with one-click copy)**, **status**, **state**, **incorporation date + age**, **paid-up capital** (Indian formatting: `₹4.29 Cr`, exact `₹4,29,00,000` in tooltip/drawer), and a **`N similar` pill** when records share a core name.
  - Click any row for a full **detail drawer** with a **6-part CIN anatomy breakdown** (`U` / NIC / State / Year / `PTC` or `PLC` / Serial), **Copy summary**, and a **Similar companies in registry** list.
  - Select 2–3 companies to **compare side by side** with differing fields highlighted.
- **Filters & URL state**
  - Filter by **State** and **Status** with live counts updated against the active query and the other filter.
  - Sort by **Best match**, **Name A–Z**, **Incorporated (newest/oldest)**, or **Paid-up capital (highest)**.
  - State syncs to query parameters (`?q=...&state=...&status=...&sort=...`) for shareable links.
- **Thoughtful edge cases**
  - **Empty input**: Clean browse mode with Active companies first and one-click example searches.
  - **Very long input**: Safely caps matching at 120 characters and 12 tokens to prevent UI freezes, showing a clear notice.
  - **Zero results**: Distinguishes between *no matches at all* (with `"Did you mean"` suggestions and search tips) and *matches hidden by active filters* (with a one-click button to reveal them).
- **Responsive & keyboard-friendly**
  - Adapts from a scannable desktop table to compact stacked cards on mobile with no horizontal scroll.
  - Shortcuts: `/` focus search, `↑`/`↓` navigate rows, `Enter` open details, `Esc` close drawer or clear query.

## How the parts connect

```text
data/companies.csv
       │  (fetched once on load)
       ▼
js/search.js
  ├─ parseCSV()          RFC-4180 CSV parser
  ├─ buildIndex()        Pre-computes canonical, core, compact, phonetic, CIN & twin counts
  └─ searchCompanies()   CIN matcher + current/former name scorer + facet counts + suggestions
       │
       ▼
js/formatters.js         Indian INR (Cr/L), dates, CIN anatomy decoder, XSS-safe <mark> highlighting
       │
       ▼
js/app.js                URL sync, live rendering, filters, keyboard nav, detail drawer & compare modal
```

## Project Structure

```text
.
├── index.html            # Semantic HTML5 shell and accessible modals/drawer
├── styles.css            # Vanilla CSS design system and responsive breakpoints
├── data/
│   └── companies.csv     # Dataset of 600 fictional Indian companies
├── js/
│   ├── search.js         # Zero-dependency, pure search engine module
│   ├── formatters.js     # Currency, date, CIN decoder, safe HTML helpers
│   └── app.js            # UI state and event controller
└── tests/
    └── search.test.mjs   # Automated Node test suite (15 test groups)
```

## Running Locally

Because browsers block `fetch('./data/companies.csv')` over `file://`, serve the folder over HTTP:

```bash
python3 -m http.server 4173
# Open http://localhost:4173
```

## Running Tests

Requires Node.js 18+:

```bash
node --test tests/search.test.mjs
```

Tests verify CSV loading, Damerau-Levenshtein transpositions, phonetic/vowel swaps, abbreviations and punctuation, former-name matches and collisions, CIN matching (including OCR `O`/`0` swaps), filter diagnostics, very long inputs, zero-result suggestions, query performance (`< 5 ms` average across 600 rows), and XSS-safe highlighting.

## Deploying (Free Hosts)

No build step is needed — push the repository as-is:

- **GitHub Pages**: Repo Settings → Pages → Deploy from branch (`main`, `/ (root)`).
- **Vercel / Netlify**: Import the GitHub repository with no build command and output directory `.` (root).

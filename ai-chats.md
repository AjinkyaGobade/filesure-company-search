##### You said

\[Skip to content\]([https://careers.filesure.in/project#main)\[Careers\](https://careers.filesure.in/)\[About (opens in a new tab)](https://careers.filesure.in/project#main)[Careers](https://careers.filesure.in/)[About) FileSure\]([https://www.filesure.in/about)\[filesure.in\](https://www.filesure.in/ (opens in a new tab)](https://www.filesure.in/about)[filesure.in](https://www.filesure.in/)) Take-home project Company search Send it byFriday, 1 January at 11:59 pm India time2 days left What to send 1Live page 2GitHub repository 3AI chats 4Video \[Send my project\]([https://careers.filesure.in/project/send)Questions (opens in a new tab)](https://careers.filesure.in/project/send)Questions)? Reply to the project email and our team will help. \[1The project\]([https://careers.filesure.in/project)\[2Send (opens in a new tab)](https://careers.filesure.in/project)[2Send) your work\]([https://careers.filesure.in/project/send)Company (opens in a new tab)](https://careers.filesure.in/project/send)Company) search Thank you for applying to FileSure. This is your take-home project: one task, about 3 hours. FileSure (filesure.in) holds the official records of every Indian company and LLP: master data, directors, financials, filings and the original MCA documents. A small team builds it with the best AI tools available. Use AI. We expect it. Claude, ChatGPT, Cursor, Copilot, anything you like. We are not testing whether you can work without AI. We are testing how well you work with it: how you prompt it, how you check it, and what you make with it. There is one task. It takes about 3 hours. Send everything from the \[Send your work\]([https://careers.filesure.in/project/send (opens in a new tab)](https://careers.filesure.in/project/send)) tab by Friday, 1 January at 11:59 pm India time. The task: build a company search People rarely type a company’s name the way it’s registered. Build a search page over our list of 600 made-up companies that finds the right one anyway. It should: Find companies by name, old name or company number, even with a spelling mistake Show enough to tell two similar companies apart Filter by state and status Make it clear when nothing matches, and what to try next \[Download the company list (CSV)\]([https://careers.filesure.in/public/data/companies.csv (opens in a new tab)](https://careers.filesure.in/public/data/companies.csv)) Then put the page online on any free host (GitHub Pages, Vercel, Netlify, …). How we assess the project. AI steering 35 points, system architecture 20, functionality 20, presentation 15 and design 10.

1h ago

###### Agent said

Worked for 5m

I've built the FileSure Company Search app in

![](https://www.gstatic.com/antigravity/web/latest/symbols-icons/icons/files/document.svg)

`filesure-company-search/`, verified all 15 automated test cases (`node --test tests/search.test.mjs`), and started a local server to run desktop and mobile browser QA. I'll report back as soon as the browser check completes.

Worked for 35s

Message from UI & Visual QA Tester

Explored artifact, ran command, edited files

Browser QA passed 8 of 9 flows on desktop with zero console errors and caught 4 polish issues—mobile horizontal overflow on the filter bar, orphan middots on wrapped mobile cards, false `"Did you mean"` suggestions during filter conflicts, and the compare tray showing behind the compare modal. I've fixed all 4 and re-run the 15/15 unit tests; waiting for the browser subagent to confirm the fixes on mobile and desktop.

Worked for 5m7/7 steps

I have built and verified the **FileSure Company Search** application in

![](https://www.gstatic.com/antigravity/web/latest/symbols-icons/icons/files/document.svg)

`filesure-company-search/` using zero dependencies (semantic HTML5, Vanilla CSS, and ES modules) so it deploys directly on GitHub Pages, Vercel, or Netlify with no build step.

### What was built

-   **Dataset analysis** (
    
    ![](https://www.gstatic.com/antigravity/web/latest/symbols-icons/icons/files/csv.svg)
    
    companies.csv): Found **600** companies across **10** states and **4** statuses (`Active`: 339, `Amalgamated`: 91, `Strike Off`: 85, `Under Liquidation`: 85), **90** with `old_name` (**30** colliding with another company's current name), **132** exact duplicate names, **177** near-twin groups, and **28** same-name + same-state collisions (including identical `Active` pairs).
-   **Search engine** (
    
    ![](https://www.gstatic.com/antigravity/web/latest/symbols-icons/icons/files/js.svg)
    
    `searchCompanies` in
    
    ![](https://www.gstatic.com/antigravity/web/latest/symbols-icons/icons/files/js.svg)
    
    search.js):
    -   Normalizes legal suffixes (`Pvt`/`Private`, `Ltd`/`Limited`), `(India)`, punctuation, and spacing (`blue peak` → `Bluepeak`).
    -   Handles typos and adjacent transpositions via
        
        ![](https://www.gstatic.com/antigravity/web/latest/symbols-icons/icons/files/js.svg)
        
        `damerauLevenshtein` (`Manhtan Logstics` → `Manthan Logistics`) plus Indian-English phonetic matching via
        
        ![](https://www.gstatic.com/antigravity/web/latest/symbols-icons/icons/files/js.svg)
        
        `phoneticKey` (`Vasundara`, `Quilon`, `Westbrook`, `Chandiqa`, `Harborly`).
    -   Searches both current `name` and former `old_name` (ranking current names above colliding former names, e.g. `Harbourly Electricals`, while still surfacing `Manthan Logistics` with a `Former name match` badge).
    -   Supports exact, lowercase/spaced, 6-digit suffix (`100685`), partial (`WB1991`), fuzzy, and OCR-confusable (`O`→`0`, `I`/`L`→`1`) CIN matching.
    -   Safely truncates inputs past `120` chars with a clear inline notice, computes live facet counts, and distinguishes _global misses_ (`Did you mean` suggestions + tips) from _filter conflicts_ (exact count hidden by filters + one-click reveal button).
-   **Disambiguation & formatting** (
    
    ![](https://www.gstatic.com/antigravity/web/latest/symbols-icons/icons/files/js.svg)
    
    formatters.js):
    -   Indian currency formatting (`₹4.29 Cr`, exact `₹4,29,00,000` in tooltip/drawer), dates with age, XSS-safe `<mark>` highlighting, and a 6-part
        
        ![](https://www.gstatic.com/antigravity/web/latest/symbols-icons/icons/files/js.svg)
        
        `decodeCIN` anatomy breakdown inside the detail drawer.
-   **UI & interactions** (
    
    ![](https://www.gstatic.com/antigravity/web/latest/symbols-icons/icons/files/code-orange.svg)
    
    index.html,
    
    ![](https://www.gstatic.com/antigravity/web/latest/symbols-icons/icons/files/brackets-sky.svg)
    
    styles.css,
    
    ![](https://www.gstatic.com/antigravity/web/latest/symbols-icons/icons/files/js.svg)
    
    app.js):
    -   Corporate-registry styling, URL query sync (`?q=&state=&status=&sort=`), one-click CIN copy, keyboard navigation (`/`, `↑`, `↓`, `Enter`, `Esc`), detail drawer with **Similar companies in registry**, and a **2–3 company side-by-side compare modal** with differing rows highlighted.
    -   Documented in
        
        ![](https://www.gstatic.com/antigravity/web/latest/symbols-icons/icons/files/markdown.svg)
        
        README.md.

### What we checked & fixed

-   **Automated unit tests** (
    
    ![](https://www.gstatic.com/antigravity/web/latest/symbols-icons/icons/files/js-test.svg)
    
    search.test.mjs): **15/15 passing** (`node --test tests/search.test.mjs`), covering all edge cases and query speed (`~4.3 ms` average across 600 records).
-   **Real query ranking audit**: Caught that a small name-length bonus was letting an `Under Liquidation` prefix match outrank an `Active` one on `Chandika Pvt Ltd`; tightened prefix scoring and tie-breakers so `Active` matching entity types appear first.
-   **Browser QA (desktop 1280px & mobile 390px)** — 0 console errors:
    -   Caught & fixed mobile horizontal overflow on the status pills and State/Sort selects (all 5 pills now wrap neatly on two rows and both dropdowns fit cleanly within 390px with zero horizontal scroll).
    -   Removed orphan middots (`·`) on wrapped mobile card metadata.
    -   Suppressed false `"Did you mean"` suggestions when active filters were simply hiding valid matches.
    -   Hid the floating compare tray while the detail drawer or compare modal is open.
    -   Re-verified all fixes in the browser; `390x844` mobile layout confirmed with no overflow.

### Next steps for your FileSure submission

1.  **GitHub repo & live link**: The project is initialized as a local `git` repo (`main` branch) with no commits yet. Connect GitHub or push
    
    ![](https://www.gstatic.com/antigravity/web/latest/symbols-icons/icons/files/document.svg)
    
    `filesure-company-search/` to a public GitHub repository, then enable **GitHub Pages** (`Settings → Pages → Deploy from branch: main / (root)`) or import it into **Vercel / Netlify** (no build command, root output).
2.  **AI chats (`ai-chats/` folder)**: Export your **full, unedited** chat(s) as `.md` files into an `ai-chats/` folder inside the repo (FileSure explicitly requires raw exported Markdown, not rewritten summaries or screenshots).
3.  **5-minute video**: Record an unscripted screen + camera walkthrough covering what you built, tracing one search from input to result, the decisions/trade-offs you made, and real issues caught and fixed (such as the prefix ranking tie-break and mobile overflow). Avoid using an AI-written script.

Let me know if you want to commit these files locally, connect GitHub to publish the repo, or tweak any behavior in the search UI.

Start local server finished

7 files changed

+4731\-0

Review

1h ago

##### You said

WHERE THE PROJECT IS LOCATED IN MY COMPUTER

1h ago

###### Agent said

The project is **not on your personal computer yet** — this conversation runs on a remote cloud workspace, so the files are stored there at:

![](https://www.gstatic.com/antigravity/web/latest/symbols-icons/icons/files/document.svg)

`/home/antigravity/filesure-company-search/`

### How to get it onto your computer (and online)

1.  **Easiest — Push straight to GitHub:** Connect GitHub below and reply once it's connected. I'll create a public repository and push the entire project so you can clone it locally and enable GitHub Pages (or deploy to Vercel/Netlify).
    
    ![](https://www.gstatic.com/antigravity/plugins/github/assets/logo.svg)
    
    GitHub
    
    Access and clone GitHub repositories in remote projects
    
    Added
    
    Available in new conversations
    
2.  **Or ask for a ZIP archive:** If you'd prefer not to connect GitHub yet, let me know and I can package the folder into a `.zip` file for you.

1h ago

##### You said

CONNECTED

59m ago

###### Agent said

Worked for 3m

Done! I created the public GitHub repository, pushed all project files, and enabled **GitHub Pages**.

-   **GitHub Repository:** [https://github.com/AjinkyaGobade/filesure-company-search (opens in a new tab)](https://github.com/AjinkyaGobade/filesure-company-search)
-   **Live Page (GitHub Pages):** [https://ajinkyagobade.github.io/filesure-company-search/ (opens in a new tab)](https://ajinkyagobade.github.io/filesure-company-search/) _(currently building with no errors — give it ~30–60 seconds, then refresh)_

### Clone it onto your computer

```bash
bashgit clone https://github.com/AjinkyaGobade/filesure-company-search.gitcd filesure-company-searchnode --test tests/search.test.mjs
```

### Remaining items before you submit to FileSure

1.  **Add `ai-chats/`:** Export your full, unedited AI chat(s) as `.md` files into an `ai-chats/` folder inside the cloned repo, then commit and push (`git add ai-chats && git commit -m "Add exported AI chats" && git push`).
2.  **Record your video (~5 min):** Share your screen and camera and talk through the live page, one end-to-end search trace, the decisions you made, and real issues that were caught and fixed — unscripted, as you would in an interview.
3.  **Double-check the live link** in an incognito window to confirm it opens without signing in.

FileSure Company Search (GitHub Repository)Public GitHub repository containing the FileSure Company Search app, CSV dataset, tests, and README.

Open

FileSure Company Search (Live Page)Live GitHub Pages deployment for the FileSure Company Search take-home project.

Open

1 file changed

+6\-0

Review

1 task running

56m ago

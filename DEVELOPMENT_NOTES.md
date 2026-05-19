# DEVELOPMENT_NOTES.md

Ongoing notes for `github-pr-bulk-viewed`. Keep this file updated so future AI sessions can continue without re-researching everything.

---

## GitHub DOM — current assumptions (as of 2025)

### File containers

GitHub wraps each changed file in a `<div>` with `data-tagsearch-path` set to the relative file path (e.g. `"app/routes/dashboard/route.ts"`).

**Selector priority (tried in order):**

1. `div[data-tagsearch-path]` — most reliable; GitHub's own search uses this
2. `.js-file` — older class, still present in most GitHub themes
3. `.file` elements that contain `.file-header` — broad fallback
4. `[data-path]` within `#files` or `.js-diff-progressive-container` — broader still

**Deduplication**: We run the set through `new Set()` to prevent double-processing when multiple selectors return the same element.

**Known risk**: If GitHub moves to a fully virtualized list (off-screen files not in the DOM), only visible files will be processed. There's no workaround without the GitHub API.

---

### File path extraction

**Attribute priority (tried in order):**

1. `container.getAttribute('data-tagsearch-path')` — set directly on the file div
2. `container.getAttribute('data-path')` — also common
3. `.file-header[data-path]` — the header child sometimes carries it
4. Nested `[data-tagsearch-path]` child
5. Nested `[data-path]` child
6. `.file-info a[title]` — file-info anchor title
7. Regex extraction from `.file-header a[href]` — last resort for href like `/blob/sha/path`
8. `.file-info` text content — plaintext fallback (very broad, risky)

**Known risk**: Paths extracted from text content may include extra whitespace or copy/rename annotations like `→`. The text fallback is a last resort only.

---

### Viewed checkbox

GitHub shows a "Viewed" checkbox per file in the file header.

**Selector priority:**

1. `input.js-reviewed-toggle` — class name used in GitHub's classic UI
2. `input.js-reviewed-checkbox`
3. `input[type="checkbox"][data-target*="reviewed"]`
4. `input[type="checkbox"][aria-label*="iewed"]` (intentionally loose on capital)
5. `input[type="checkbox"][name*="reviewed"]`
6. Fallback scan: any `input[type=checkbox]` whose enclosing `<label>` or parent text contains "viewed"

**Known risk**: GitHub may replace the checkbox with a different control in future redesigns (e.g. a toggle button). If `result.failed` is high for viewed actions, inspect the file header DOM.

**How to test**: Open a PR files page in DevTools, click a `.file` element, and run:
```js
document.querySelector('input.js-reviewed-toggle')
```

---

### Collapse button

Each file header has a toggle button to collapse/expand the diff.

**Selector priority:**

1. `button.js-file-header-toggle-contents` — historical GitHub class
2. `button[data-action*="toggle"]` — Stimulus controller action
3. `button[data-toggle-for]`
4. `button[aria-label*="ollapse" i]` — case-insensitive label match
5. `button[aria-label*="Toggle file" i]`
6. `button[aria-label*="toggle" i]`
7. `button[aria-label*="hide" i]`
8. `button[aria-label*="expand" i]`
9. Last resort: any button in `.file-header` with `aria-expanded` attribute

**Collapse state detection:**
- Primary: `button[aria-expanded]` → `"false"` = collapsed, `"true"` = expanded
- Fallback: computed style of `.js-file-content` / `.file-body` / `.data.highlight`

**Known risk**: GitHub may change aria-expanded to aria-pressed or use a different mechanism. If collapse state detection is wrong, files may get double-clicked (toggled open instead of closed). Monitor `result.skipped` vs `result.collapsed` ratios.

---

## GitHub client-side navigation

GitHub uses **Turbo** (formerly Pjax). Page transitions don't trigger full browser navigation events.

**How we handle it:**
- Patch `history.pushState` and `history.replaceState`
- Listen for `popstate` and `hashchange`
- Listen for `turbo:load` and `turbo:render` events

**Limitation**: If GitHub ships a new navigation layer (e.g. React Router), these patches may not fire. A `MutationObserver` on `<title>` or the URL bar would be a more robust long-term solution.

---

## Shadow DOM rationale

We use `attachShadow({ mode: 'open' })` so:
- GitHub's CSS cannot leak into our panel (GitHub uses many global selectors)
- Our CSS cannot accidentally affect GitHub's page

The host element is a `<div id="github-pr-bulk-viewed-host">` appended to `<body>`. The `.panel` inside uses `position: fixed` which in Shadow DOM is relative to the viewport — this works correctly.

**Potential issue**: Some GitHub Content Security Policies block inline styles. Using Shadow DOM with a `<style>` element injected from the content script is generally safe under `script-src 'self'` because the content script's own scope is trusted. If GitHub tightens its CSP, this may need revisiting.

---

## Timing / click delays

Between each checkbox click or collapse button click, we `await delay(150)`. This gives GitHub's React/Turbo event handlers time to process the click before the next one fires.

**Tuning**: If bulk actions on large PRs (50+ files) seem unreliable, increase the delay to 200–300ms. If they're too slow, try 100ms. The bottleneck is GitHub's server round-trip for "viewed" state (it persists per-user, so a POST request fires on each click).

---

## Known fragile areas

1. **Viewed checkbox selectors** — most likely to break; GitHub redesigns this control frequently
2. **`data-tagsearch-path` on containers** — quite stable (used since ~2020), but not guaranteed
3. **Collapse `aria-expanded` attribute** — reliable pattern, but button identity may change
4. **Turbo navigation events** — `turbo:load` may be renamed or replaced
5. **Large PRs** — only acts on DOM-visible files (lazy rendering means scrolling is required)

---

## Manual test checklist

Before shipping / after GitHub updates, manually verify on a real PR:

- [ ] Panel appears in bottom-right on `…/pull/N/files`
- [ ] Panel does NOT appear on other GitHub pages
- [ ] Panel disappears when navigating away (SPA navigation)
- [ ] Panel reappears when navigating back to files tab
- [ ] Suffix input is restored after page reload
- [ ] Preview lists correct files for `route.ts`
- [ ] Preview badge shows correct count
- [ ] "Viewed + Collapse" marks files viewed AND collapses them
- [ ] "Viewed Only" marks files viewed but does NOT collapse
- [ ] "Collapse Only" collapses files but does NOT change viewed state
- [ ] "Unview" unchecks already-viewed files, does NOT expand them
- [ ] Result summary shows correct counts (viewed / collapsed / skipped / failed)
- [ ] Minimise/restore toggle works
- [ ] Enter key in textarea triggers preview
- [ ] Multi-suffix input works: `route.ts, page.tsx`
- [ ] Case-insensitive matching: `Route.TS` should match `Route.ts`
- [ ] Panel does not break GitHub's own UI (clicking files, inline comments, etc.)
- [ ] No console errors after normal usage
- [ ] Works in GitHub dark mode (default theme)
- [ ] Acceptable appearance in GitHub light mode

---

## Future hardening ideas

- **MutationObserver on URL**: Instead of patching `history.pushState`, watch for URL changes via a MutationObserver on `document.title` or the `<meta>` tags GitHub updates on navigation — more resilient to navigation layer changes.
- **File-load observer**: After the panel mounts, start a `MutationObserver` on `#files` to detect when GitHub lazily renders more file containers. Could auto-update the match count badge.
- **Retry logic**: If `findViewedCheckbox` returns `null`, retry after 200ms (file may still be rendering).
- **CSP fallback**: If Shadow DOM inline styles break due to CSP, fall back to carefully prefixed class names with `data-prv-` prefix.
- **Preset storage**: Store named suffix groups in `browser.storage.local` (e.g. `{"name": "Next.js routes", "suffixes": "route.ts, page.tsx, layout.tsx"}`).
- **Glob/regex mode**: Allow `*.test.ts` or `/\.(test|spec)\.tsx?$/` patterns.

# github-pr-bulk-viewed

A Firefox browser extension for GitHub Pull Request "Files changed" pages that lets you **bulk mark files as viewed and/or collapse them** by matching file path suffixes.

## What it does

When reviewing a large PR, you can open the extension panel, type a suffix like `route.ts`, and with one click mark every matching file as viewed and collapse it — clearing visual clutter so you can focus on the files that matter.

Supported actions:

| Button | Effect |
|---|---|
| **Preview** | List all matching files and show a count |
| **Viewed + Collapse** | Mark matching files viewed *and* collapse them |
| **Viewed Only** | Mark matching files as viewed |
| **Collapse Only** | Collapse matching files |
| **Unview** | Uncheck the "Viewed" state on matching files |

## Install dependencies

Requires [pnpm](https://pnpm.io/). Install via:

```bash
npm install -g pnpm
# or: corepack enable
```

Then from the project root:

```bash
pnpm install
```

## Build

```bash
pnpm build
```

This runs `tsc --noEmit` (type-check) followed by `esbuild` bundling.  
Output goes to `dist/` — two files: `manifest.json` and `content.js`.

For a faster build without type-checking (e.g. while iterating on CSS/UI):

```bash
pnpm build:fast
```

For watch mode (rebuilds on every file save):

```bash
pnpm watch
```

## Load in Firefox (temporary add-on)

1. Open Firefox and navigate to `about:debugging#/runtime/this-firefox`
2. Click **"Load Temporary Add-on…"**
3. Select `dist/manifest.json`
4. The extension is now active until Firefox restarts

After editing source files, run `pnpm build` and click **Reload** next to the extension in `about:debugging` to pick up changes.

## How to use

1. Navigate to any GitHub Pull Request **Files changed** tab  
   (URL pattern: `https://github.com/owner/repo/pull/N/files`)
2. A floating panel appears in the **bottom-right corner**
3. Type one or more comma-separated suffixes in the input, e.g.:  
   ```
   route.ts, page.tsx, layout.tsx, loading.tsx
   ```
4. Click **Preview** (or press **Enter**) to see which files match
5. Click the action button you want

The last-used suffix list is automatically saved and restored across sessions.

## Suffix matching

A file matches if its full GitHub path **ends with** the entered suffix. Matching is case-insensitive.

Examples:

| Suffix | Matches |
|---|---|
| `route.ts` | `app/dashboard/route.ts` ✓, `route.test.ts` ✗ |
| `.test.ts` | `utils/helpers.test.ts` ✓ |
| `components/Button.tsx` | `src/components/Button.tsx` ✓ |

Multiple suffixes are comma-separated:  
`route.ts, page.tsx` matches files ending in either suffix.

## Project structure

```
github-pr-bulk-viewed/
  manifest.json          WebExtension manifest (MV2)
  package.json           pnpm + build scripts
  tsconfig.json          TypeScript (strict, noEmit)
  build.mjs              esbuild build script
  README.md
  DEVELOPMENT_NOTES.md   Selector research, known fragile areas, test checklist
  src/
    browser.d.ts         Ambient types for Firefox browser global + CSS imports
    types.ts             Shared TypeScript interfaces
    storage.ts           browser.storage.local wrapper (localStorage fallback)
    github-dom.ts        All GitHub DOM interaction (selectors, actions)
    styles.css           Panel CSS (injected into Shadow DOM)
    panel.ts             Floating panel UI (Shadow DOM)
    content.ts           Entry point, navigation handling
  dist/                  Build output (load this in Firefox)
```

## Why Manifest V2?

MV2 is simpler for temporary local extensions in Firefox: no service-worker complexity, no import restrictions, and content scripts work identically. Firefox supports MV2 for the foreseeable future. MV3 would work too but offers no benefit for a personal tool that only runs content scripts.

## Why no React / no bundled runtime?

This is a personal tooling extension. The full build output is ~25 KB. Adding React would balloon it by 150 KB+ for no benefit. Plain TypeScript + Shadow DOM is sufficient and loads faster.

## Known limitations

- **GitHub DOM changes** may break selectors. The extension uses multiple fallback selectors for robustness, but if GitHub ships a large redesign you may need to update `src/github-dom.ts`.
- **Lazy-loaded files**: On very large PRs, GitHub only renders file diffs as you scroll. The extension can only act on files that are currently in the DOM. Scroll to load more files before running bulk actions.
- **Only works on the Files tab**: The `https://github.com/*/pull/*/files*` URL pattern. Other PR tabs are unaffected.
- **Collapse state detection**: Relies on `aria-expanded` on the toggle button. If GitHub changes this attribute, collapse detection may misbehave.

## Future improvements

- Regex and glob pattern matching
- Preset save/load (name and store frequently used suffix groups)
- "Select all" / "Deselect all" in the preview list
- GitHub API mode for loading the full file list (not just what's visible)
- Chrome / Manifest V3 support
- Auto-collapse files that have already been viewed when the page loads

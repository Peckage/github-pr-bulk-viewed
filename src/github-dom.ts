// src/github-dom.ts
// All GitHub PR DOM interaction lives here.
// GitHub's DOM changes frequently, so every public function uses multiple
// selector strategies and degrades gracefully instead of hard-failing.

import type { ActionOptions, ActionResult, FileInfo } from './types';

const delay = (ms: number): Promise<void> =>
  new Promise((resolve) => setTimeout(resolve, ms));

// ─── File container detection ──────────────────────────────────────────────

/**
 * Returns all changed-file containers on the current PR files page.
 * Tries progressively broader selectors and deduplicates results.
 */
export function getChangedFileContainers(): Element[] {
  const strategies: Array<() => Element[]> = [
    // Most reliable: GitHub sets data-tagsearch-path on every file container
    () => Array.from(document.querySelectorAll('div[data-tagsearch-path]')),
    // Fallback: classic .js-file class
    () => Array.from(document.querySelectorAll('.js-file')),
    // Fallback: generic .file class (may include non-diff elements)
    () =>
      Array.from(document.querySelectorAll('.file')).filter((el) =>
        el.querySelector('.file-header'),
      ),
    // Broader fallback: any element with data-path inside the diff container
    () =>
      Array.from(
        document.querySelectorAll(
          '.js-diff-progressive-container [data-path], #files [data-path]',
        ),
      ).filter((el) => el.tagName === 'DIV'),
  ];

  for (const strategy of strategies) {
    const results = strategy();
    if (results.length > 0) {
      // Deduplicate by element identity
      return [...new Set(results)];
    }
  }

  console.warn('[PR Bulk Viewed] No file containers found — GitHub DOM may have changed.');
  return [];
}

// ─── File path extraction ──────────────────────────────────────────────────

/**
 * Extracts the file path string from a container element.
 * Tries multiple approaches in order of reliability.
 */
export function getFilePath(container: Element): string | null {
  // 1. data-tagsearch-path directly on the container (most common)
  const tagPath = container.getAttribute('data-tagsearch-path');
  if (tagPath) return tagPath;

  // 2. data-path directly on the container
  const dataPath = container.getAttribute('data-path');
  if (dataPath) return dataPath;

  // 3. data-path on the .file-header child
  const headerPath = container
    .querySelector('.file-header')
    ?.getAttribute('data-path');
  if (headerPath) return headerPath;

  // 4. data-tagsearch-path on any nested element
  const nestedTagPath = container
    .querySelector('[data-tagsearch-path]')
    ?.getAttribute('data-tagsearch-path');
  if (nestedTagPath) return nestedTagPath;

  // 5. data-path on any nested element
  const nestedDataPath = container
    .querySelector('[data-path]')
    ?.getAttribute('data-path');
  if (nestedDataPath) return nestedDataPath;

  // 6. title attribute on the file-info anchor
  const anchorTitle = container
    .querySelector<HTMLAnchorElement>('.file-info a[title], .file-header a[title]')
    ?.getAttribute('title');
  if (anchorTitle) return anchorTitle;

  // 7. href-based extraction: GitHub file hrefs contain the file path
  const anchor = container.querySelector<HTMLAnchorElement>(
    '.file-header a[href]',
  );
  if (anchor) {
    // Try the title first
    const t = anchor.title;
    if (t) return t;
    // Try extracting from href like /owner/repo/blob/sha/path/to/file
    const href = anchor.getAttribute('href') ?? '';
    const blobMatch = /\/blob\/[^/]+\/(.+?)(?:\?|$)/.exec(href);
    if (blobMatch) return blobMatch[1] ?? null;
  }

  // 8. Last resort: raw text from .file-info
  const fileInfoText = container.querySelector('.file-info')?.textContent?.trim();
  if (fileInfoText && fileInfoText.length > 0 && fileInfoText.length < 512) {
    return fileInfoText;
  }

  return null;
}

// ─── Viewed checkbox ───────────────────────────────────────────────────────

/**
 * Finds the "Viewed" checkbox for a file container.
 */
export function findViewedCheckbox(
  container: Element,
): HTMLInputElement | null {
  // Try well-known class names first
  const directSelectors = [
    'input.js-reviewed-toggle',
    'input.js-reviewed-checkbox',
    'input[type="checkbox"][data-target*="reviewed"]',
    'input[type="checkbox"][aria-label*="iewed"]',
    'input[type="checkbox"][name*="reviewed"]',
  ];

  for (const sel of directSelectors) {
    const el = container.querySelector<HTMLInputElement>(sel);
    if (el) return el;
  }

  // Fallback: look for any checkbox whose label mentions "viewed"
  const checkboxes = Array.from(
    container.querySelectorAll<HTMLInputElement>('input[type="checkbox"]'),
  );

  for (const cb of checkboxes) {
    // Check enclosing <label>
    const enclosingLabel = cb.closest('label');
    if (enclosingLabel?.textContent?.toLowerCase().includes('viewed')) return cb;

    // Check parent element text
    if (cb.parentElement?.textContent?.toLowerCase().includes('viewed')) return cb;

    // Check <label for="..."> in the same container
    if (cb.id) {
      const labelFor = container.querySelector<HTMLLabelElement>(
        `label[for="${cb.id}"]`,
      );
      if (labelFor?.textContent?.toLowerCase().includes('viewed')) return cb;
    }

    // Check HTMLInputElement.labels (browser API)
    if (cb.labels && cb.labels.length > 0) {
      for (const lbl of Array.from(cb.labels)) {
        if (lbl.textContent?.toLowerCase().includes('viewed')) return cb;
      }
    }
  }

  return null;
}

// ─── Collapse button ───────────────────────────────────────────────────────

/**
 * Finds the collapse/expand toggle button for a file container.
 */
export function findCollapseButton(container: Element): HTMLElement | null {
  // Search within file-header first for precision
  const searchRoot =
    container.querySelector('.file-header') ?? container;

  const selectors = [
    'button.js-file-header-toggle-contents',
    'button[data-action*="toggle"]',
    'button[data-toggle-for]',
    'button[aria-label*="ollapse" i]',
    'button[aria-label*="Toggle file" i]',
    'button[aria-label*="toggle" i]',
    'button[aria-label*="hide" i]',
    'button[aria-label*="expand" i]',
  ];

  for (const sel of selectors) {
    const el = searchRoot.querySelector<HTMLElement>(sel);
    if (el) return el;
  }

  // Fallback: any button in the file header that has aria-expanded
  const buttons = Array.from(searchRoot.querySelectorAll<HTMLElement>('button'));
  for (const btn of buttons) {
    if (btn.hasAttribute('aria-expanded')) return btn;
  }

  return null;
}

/**
 * Returns true if the file content is currently collapsed/hidden.
 */
export function isFileCollapsed(container: Element): boolean {
  // Most reliable: check aria-expanded on the toggle button
  const toggleBtn = findCollapseButton(container);
  if (toggleBtn) {
    const expanded = toggleBtn.getAttribute('aria-expanded');
    if (expanded !== null) {
      return expanded === 'false';
    }
  }

  // Fallback: check if the file-body/content area is visually hidden
  const contentArea = container.querySelector<HTMLElement>(
    '.js-file-content, .file-body, .data.highlight',
  );
  if (contentArea) {
    const style = window.getComputedStyle(contentArea);
    return (
      style.display === 'none' ||
      contentArea.hidden ||
      contentArea.getAttribute('aria-hidden') === 'true'
    );
  }

  return false;
}

// ─── Suffix matching ───────────────────────────────────────────────────────

/**
 * Returns true if the given path ends with any of the supplied suffixes.
 * Matching is case-insensitive and handles both slash styles.
 */
export function matchesSuffix(path: string, suffixes: string[]): boolean {
  const normalized = path.replace(/\\/g, '/').toLowerCase();
  return suffixes.some((suffix) => {
    const s = suffix.trim().toLowerCase();
    return s.length > 0 && normalized.endsWith(s);
  });
}

/**
 * Splits a comma-separated suffix string into a cleaned array.
 * e.g. "route.ts, page.tsx" → ["route.ts", "page.tsx"]
 */
export function parseSuffixes(input: string): string[] {
  return input
    .split(',')
    .map((s) => s.trim())
    .filter((s) => s.length > 0);
}

// ─── Preview & bulk action ─────────────────────────────────────────────────

/**
 * Returns all file containers whose paths match any of the given suffixes.
 */
export function previewMatches(suffixes: string[]): FileInfo[] {
  const containers = getChangedFileContainers();
  const matches: FileInfo[] = [];

  for (const container of containers) {
    const path = getFilePath(container);
    if (path !== null && matchesSuffix(path, suffixes)) {
      matches.push({ path, container });
    }
  }

  return matches;
}

/**
 * Runs a bulk viewed/collapse/unview action on the supplied file list.
 * Applies a small delay between DOM interactions so GitHub doesn't miss clicks.
 */
export async function runBulkAction(
  files: FileInfo[],
  options: ActionOptions,
): Promise<ActionResult> {
  const result: ActionResult = {
    matched: files.length,
    viewed: 0,
    collapsed: 0,
    unviewed: 0,
    skipped: 0,
    failed: 0,
  };

  for (const file of files) {
    try {
      const { container, path } = file;

      if (options.markViewed || options.unview) {
        const checkbox = findViewedCheckbox(container);

        if (checkbox) {
          if (options.unview && checkbox.checked) {
            checkbox.click();
            result.unviewed++;
            await delay(150);
          } else if (options.markViewed && !checkbox.checked) {
            checkbox.click();
            result.viewed++;
            await delay(150);
          } else {
            result.skipped++;
          }
        } else {
          console.warn(`[PR Bulk Viewed] No viewed checkbox found for: ${path}`);
          result.failed++;
        }
      }

      if (options.collapse) {
        const btn = findCollapseButton(container);

        if (btn) {
          if (!isFileCollapsed(container)) {
            btn.click();
            result.collapsed++;
            await delay(150);
          } else {
            result.skipped++;
          }
        } else {
          console.warn(`[PR Bulk Viewed] No collapse button found for: ${path}`);
          result.failed++;
        }
      }
    } catch (err) {
      console.error(`[PR Bulk Viewed] Error processing file: ${file.path}`, err);
      result.failed++;
    }
  }

  return result;
}

// src/content.ts
// Entry point for the content script.
// Injects the panel on PR files pages and handles GitHub's client-side navigation.

import { createPanel, removePanel } from './panel';

// ─── URL routing ───────────────────────────────────────────────────────────

const PR_FILES_PATTERN = /github\.com\/[^/]+\/[^/]+\/pull\/\d+\/files/;

function isPRFilesPage(): boolean {
  return PR_FILES_PATTERN.test(location.href);
}

// ─── Lifecycle ─────────────────────────────────────────────────────────────

let panelMounted = false;
let lastUrl = location.href;

async function tryMount(): Promise<void> {
  if (!isPRFilesPage() || panelMounted) return;
  panelMounted = true;
  await createPanel();
  console.debug('[PR Bulk Viewed] Panel injected.');
}

function handleNavigation(): void {
  const currentUrl = location.href;
  if (currentUrl === lastUrl) return;
  lastUrl = currentUrl;

  if (isPRFilesPage()) {
    void tryMount();
  } else {
    removePanel();
    panelMounted = false;
    console.debug('[PR Bulk Viewed] Panel removed (navigated away).');
  }
}

// ─── Client-side navigation support ────────────────────────────────────────
// GitHub uses Turbo (and previously Pjax) for in-app navigation.
// Patch history.pushState / replaceState so we detect URL changes immediately.

const _origPushState = history.pushState.bind(history);
const _origReplaceState = history.replaceState.bind(history);

history.pushState = function (
  ...args: Parameters<typeof history.pushState>
): void {
  _origPushState(...args);
  handleNavigation();
};

history.replaceState = function (
  ...args: Parameters<typeof history.replaceState>
): void {
  _origReplaceState(...args);
  handleNavigation();
};

window.addEventListener('popstate', handleNavigation);
window.addEventListener('hashchange', handleNavigation);

// Turbo frame events (GitHub's current navigation layer)
document.addEventListener('turbo:load', handleNavigation);
document.addEventListener('turbo:render', handleNavigation);

// ─── Initial mount ─────────────────────────────────────────────────────────

if (document.readyState === 'loading') {
  document.addEventListener('DOMContentLoaded', () => void tryMount());
} else {
  void tryMount();
}

// src/panel.ts
// Creates and manages the floating panel UI using Shadow DOM.
// Shadow DOM isolates our CSS from GitHub's stylesheet.

import type { BulkActionMode, FileInfo } from './types';
import { getSuffixes, setSuffixes } from './storage';
import { parseSuffixes, previewMatches, runBulkAction } from './github-dom';
import panelCSS from './styles.css';

// ─── State ────────────────────────────────────────────────────────────────

let hostEl: HTMLElement | null = null;
let shadowRoot: ShadowRoot | null = null;
let isMinimized = false;

// Shadow DOM element references
let suffixTextarea: HTMLTextAreaElement;
let statusArea: HTMLElement;
let previewList: HTMLElement;
let badge: HTMLElement;
let panelBody: HTMLElement;
let toggleBtn: HTMLButtonElement;

// ─── Helpers ──────────────────────────────────────────────────────────────

type StatusType = 'idle' | 'info' | 'success' | 'error';

function setStatus(msg: string, type: StatusType = 'idle'): void {
  statusArea.textContent = msg;
  statusArea.className = 'status-area';
  if (type !== 'idle') statusArea.classList.add(`status-${type}`);
}

function updateBadge(count: number): void {
  badge.textContent = String(count);
  badge.classList.toggle('hidden', count === 0);
}

function renderPreviewList(files: FileInfo[]): void {
  previewList.innerHTML = '';

  if (files.length === 0) {
    previewList.classList.remove('visible');
    return;
  }

  for (const f of files) {
    const item = document.createElement('div');
    item.className = 'preview-list-item';
    item.textContent = f.path;
    item.title = f.path;
    previewList.appendChild(item);
  }

  previewList.classList.add('visible');
}

function setButtonsDisabled(disabled: boolean): void {
  if (!shadowRoot) return;
  for (const btn of Array.from(shadowRoot.querySelectorAll<HTMLButtonElement>('.btn'))) {
    btn.disabled = disabled;
  }
}

function getSuffixesFromInput(): string[] {
  return parseSuffixes(suffixTextarea.value);
}

// ─── Action handlers ──────────────────────────────────────────────────────

async function handlePreview(): Promise<void> {
  const suffixes = getSuffixesFromInput();

  if (suffixes.length === 0) {
    setStatus('Enter at least one suffix.', 'error');
    return;
  }

  const matches = previewMatches(suffixes);
  updateBadge(matches.length);

  if (matches.length === 0) {
    setStatus('No matching files found on this page.', 'info');
    renderPreviewList([]);
  } else {
    const noun = matches.length === 1 ? 'file' : 'files';
    setStatus(`Found ${matches.length} matching ${noun}. Press Enter to re-preview.`, 'info');
    renderPreviewList(matches);
  }
}

async function handleBulkAction(mode: BulkActionMode): Promise<void> {
  const suffixes = getSuffixesFromInput();

  if (suffixes.length === 0) {
    setStatus('Enter at least one suffix.', 'error');
    return;
  }

  const matches = previewMatches(suffixes);

  if (matches.length === 0) {
    setStatus('No matching files found on this page.', 'info');
    updateBadge(0);
    renderPreviewList([]);
    return;
  }

  const noun = matches.length === 1 ? 'file' : 'files';
  setStatus(`Working on ${matches.length} ${noun}…`, 'info');
  setButtonsDisabled(true);
  renderPreviewList(matches);
  updateBadge(matches.length);

  const options = {
    markViewed: mode === 'viewedCollapse' || mode === 'viewedOnly',
    collapse: mode === 'viewedCollapse' || mode === 'collapseOnly',
    unview: mode === 'unview',
  };

  const result = await runBulkAction(matches, options);

  setButtonsDisabled(false);

  const parts: string[] = [];
  if (result.viewed > 0) parts.push(`${result.viewed} viewed`);
  if (result.collapsed > 0) parts.push(`${result.collapsed} collapsed`);
  if (result.unviewed > 0) parts.push(`${result.unviewed} unviewed`);
  if (result.skipped > 0) parts.push(`${result.skipped} skipped`);
  if (result.failed > 0) parts.push(`${result.failed} failed`);

  const summary = parts.length > 0 ? parts.join(', ') : 'Nothing to do';
  const statusType: StatusType = result.failed > 0 ? 'error' : 'success';
  setStatus(`Done: ${summary}.`, statusType);
}

// ─── Panel HTML template ──────────────────────────────────────────────────

function buildPanelHTML(): string {
  return `
    <div class="panel" role="complementary" aria-label="PR Bulk Viewer">
      <div class="panel-header">
        <span class="panel-title">
          <svg class="panel-title-icon" viewBox="0 0 16 16" fill="currentColor" aria-hidden="true"
               xmlns="http://www.w3.org/2000/svg">
            <path d="M13.78 4.22a.75.75 0 0 1 0 1.06l-7.25 7.25a.75.75 0 0 1-1.06 0L2.22 9.28a.751.751 0 0 1 .018-1.042.751.751 0 0 1 1.042-.018L6 10.94l6.72-6.72a.75.75 0 0 1 1.06 0Z"/>
          </svg>
          PR Bulk Viewer
          <span class="badge hidden" id="match-badge">0</span>
        </span>
        <button class="panel-toggle-btn" id="panel-toggle" title="Toggle panel" aria-label="Toggle panel">
          <span aria-hidden="true">−</span>
        </button>
      </div>

      <div class="panel-body" id="panel-body">
        <div>
          <label class="input-label" for="suffix-input">File suffixes</label>
          <textarea
            class="suffix-input"
            id="suffix-input"
            placeholder="route.ts, page.tsx, layout.tsx"
            spellcheck="false"
            autocomplete="off"
            rows="3"
          ></textarea>
        </div>

        <div class="btn-row">
          <button class="btn btn-preview" id="btn-preview">Preview</button>
          <button class="btn btn-primary" id="btn-viewed-collapse">Viewed + Collapse</button>
        </div>

        <div class="btn-row">
          <button class="btn btn-secondary" id="btn-viewed-only">Viewed Only</button>
          <button class="btn btn-secondary" id="btn-collapse-only">Collapse Only</button>
          <button class="btn btn-danger" id="btn-unview">Unview</button>
        </div>

        <div class="divider"></div>

        <div class="status-area" id="status-area" role="status" aria-live="polite">
          Ready. Enter suffixes above and click Preview.
        </div>

        <div class="preview-list" id="preview-list" aria-label="Matched files"></div>
      </div>
    </div>
  `;
}

// ─── Public API ───────────────────────────────────────────────────────────

/** Injects the floating panel into the page via Shadow DOM. */
export async function createPanel(): Promise<void> {
  if (hostEl) return; // already mounted

  hostEl = document.createElement('div');
  hostEl.id = 'github-pr-bulk-viewed-host';
  document.body.appendChild(hostEl);

  shadowRoot = hostEl.attachShadow({ mode: 'open' });

  // Inject CSS isolation
  const styleEl = document.createElement('style');
  styleEl.textContent = panelCSS;
  shadowRoot.appendChild(styleEl);

  // Inject panel markup
  const wrapper = document.createElement('div');
  wrapper.innerHTML = buildPanelHTML();
  shadowRoot.appendChild(wrapper.firstElementChild!);

  // Grab element references
  suffixTextarea = shadowRoot.getElementById('suffix-input') as HTMLTextAreaElement;
  statusArea = shadowRoot.getElementById('status-area') as HTMLElement;
  previewList = shadowRoot.getElementById('preview-list') as HTMLElement;
  badge = shadowRoot.getElementById('match-badge') as HTMLElement;
  panelBody = shadowRoot.getElementById('panel-body') as HTMLElement;
  toggleBtn = shadowRoot.getElementById('panel-toggle') as HTMLButtonElement;

  // Restore saved suffixes
  const saved = await getSuffixes();
  if (saved) suffixTextarea.value = saved;

  // ── Event listeners ──

  toggleBtn.addEventListener('click', () => {
    isMinimized = !isMinimized;
    panelBody.classList.toggle('hidden', isMinimized);
    const icon = toggleBtn.querySelector('span');
    if (icon) icon.textContent = isMinimized ? '+' : '−';
    toggleBtn.setAttribute('aria-label', isMinimized ? 'Expand panel' : 'Collapse panel');
  });

  suffixTextarea.addEventListener('input', () => {
    void setSuffixes(suffixTextarea.value);
  });

  // Enter (without Shift) triggers preview
  suffixTextarea.addEventListener('keydown', (e: KeyboardEvent) => {
    if (e.key === 'Enter' && !e.shiftKey) {
      e.preventDefault();
      void handlePreview();
    }
  });

  shadowRoot.getElementById('btn-preview')!
    .addEventListener('click', () => void handlePreview());

  shadowRoot.getElementById('btn-viewed-collapse')!
    .addEventListener('click', () => void handleBulkAction('viewedCollapse'));

  shadowRoot.getElementById('btn-viewed-only')!
    .addEventListener('click', () => void handleBulkAction('viewedOnly'));

  shadowRoot.getElementById('btn-collapse-only')!
    .addEventListener('click', () => void handleBulkAction('collapseOnly'));

  shadowRoot.getElementById('btn-unview')!
    .addEventListener('click', () => void handleBulkAction('unview'));
}

/** Removes the panel from the DOM (called on navigation away from PR page). */
export function removePanel(): void {
  if (hostEl) {
    hostEl.remove();
    hostEl = null;
    shadowRoot = null;
    isMinimized = false;
  }
}

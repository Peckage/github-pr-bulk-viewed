// src/browser.d.ts
// Minimal ambient type declarations for the Firefox WebExtension browser global.
// This avoids needing a full @types package while keeping strict TypeScript happy.

interface BrowserStorageLocal {
  get(keys: string | string[] | Record<string, unknown> | null): Promise<Record<string, unknown>>;
  set(items: Record<string, unknown>): Promise<void>;
  remove(keys: string | string[]): Promise<void>;
}

interface BrowserStorage {
  local: BrowserStorageLocal;
}

declare const browser: {
  storage: BrowserStorage;
};

// Allow esbuild CSS text imports
declare module '*.css' {
  const content: string;
  export default content;
}

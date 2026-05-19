// src/storage.ts
// Persists the suffix input value using browser.storage.local, with a
// graceful fallback to localStorage if the browser API is unavailable.

const STORAGE_KEY = 'github_pr_bulk_viewed_suffixes';

export async function getSuffixes(): Promise<string> {
  try {
    const result = await browser.storage.local.get(STORAGE_KEY);
    return (result[STORAGE_KEY] as string | undefined) ?? '';
  } catch {
    return localStorage.getItem(STORAGE_KEY) ?? '';
  }
}

export async function setSuffixes(value: string): Promise<void> {
  try {
    await browser.storage.local.set({ [STORAGE_KEY]: value });
  } catch {
    localStorage.setItem(STORAGE_KEY, value);
  }
}

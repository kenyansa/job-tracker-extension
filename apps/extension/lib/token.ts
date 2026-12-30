import { browser } from 'wxt/browser';

// The token can only add jobs. It is kept in the extension's own storage, which web pages cannot read.
const key = 'token';

export async function readToken(): Promise<string | undefined> {
  const stored = await browser.storage.local.get(key);
  const token: unknown = stored[key];
  return typeof token === 'string' ? token : undefined;
}

export async function saveToken(token: string) {
  // Also keeps it from any content script added later. Firefox does not have this setting.
  await browser.storage.local.setAccessLevel?.({ accessLevel: 'TRUSTED_CONTEXTS' });
  await browser.storage.local.set({ [key]: token });
}

export const clearToken = () => browser.storage.local.remove(key);

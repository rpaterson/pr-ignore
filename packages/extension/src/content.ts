import { Controller } from './controller.ts';
import { GitHubSession } from './session.ts';
import { type PreferenceStorage, Settings } from './settings.ts';

/** `browser` is the promise-based API of Firefox; Chromium's `chrome` returns promises too. */
const extension = (globalThis as { browser?: typeof chrome }).browser ?? chrome;

/**
 * Requests have to be sent the way the page itself sends them, so that they carry the user's
 * github.com session. Firefox sends a content script's own `fetch` from outside the page and
 * offers `content.fetch` for this instead.
 */
const page = (globalThis as { content?: { fetch: typeof fetch } }).content;
const pageFetch = (url: string, init?: RequestInit) =>
  page ? page.fetch(url, init) : fetch(url, init);

const preferences: PreferenceStorage = {
  get: (key) => extension.storage.sync.get(key),
  set: (items) => extension.storage.sync.set(items),
};

/** The page's session storage, or a stand-in that forgets if the browser denies access. */
function tabStorage(): Pick<Storage, 'getItem' | 'setItem' | 'removeItem'> {
  try {
    sessionStorage.getItem('pr-ignore');
    return sessionStorage;
  } catch {
    const items = new Map<string, string>();
    return {
      getItem: (key) => items.get(key) ?? null,
      setItem: (key, value) => void items.set(key, value),
      removeItem: (key) => void items.delete(key),
    };
  }
}

const tab = tabStorage();
const settings = new Settings(preferences, tab);
const controller = new Controller({
  document,
  location,
  session: new GitHubSession(pageFetch, location.origin),
  settings,
  cache: tab,
});

// A change made in another tab applies here as well.
extension.storage.onChanged.addListener(() => {
  void settings.load().then(() => controller.refresh());
});

void settings.load().then(() => controller.start());

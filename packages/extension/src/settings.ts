/** The "Ignored files" options offered in the Diff settings menu. */
export type Mode = 'hide' | 'show' | 'show-once';

export const MODE_LABELS: Record<Mode, string> = {
  hide: 'Always hide',
  show: 'Always show',
  'show-once': 'Show for this diff only',
};

/** What each option does, in the words GitHub uses for its "Whitespace changes" setting. */
export const MODE_DESCRIPTIONS: Record<Mode, string> = {
  hide: 'Hide in all pull requests.',
  show: 'Show in all pull requests.',
  'show-once': 'Other diffs stay unchanged.',
};

export const MODES = Object.keys(MODE_LABELS) as Mode[];

/** The saved preference, which applies to every pull request. */
export type Preference = Exclude<Mode, 'show-once'>;

/** Minimal key-value storage, satisfied by `chrome.storage.sync` and by fakes in tests. */
export interface PreferenceStorage {
  get(key: string): Promise<Record<string, unknown>>;
  set(items: Record<string, unknown>): Promise<void>;
}

const PREFERENCE_KEY = 'ignoredFiles';
const SHOW_ONCE_PREFIX = 'pr-ignore:show:';

/**
 * Remembers how ignored files should be treated.
 *
 * "Always hide" and "Always show" are a saved preference that applies everywhere. "Show for
 * this diff only" keeps the preference at "Always hide" and makes an exception for one pull
 * request, for as long as the tab stays open.
 */
export class Settings {
  readonly #preferences: PreferenceStorage;
  readonly #tab: Pick<Storage, 'getItem' | 'setItem' | 'removeItem'>;
  #preference: Preference = 'hide';

  constructor(
    preferences: PreferenceStorage,
    tab: Pick<Storage, 'getItem' | 'setItem' | 'removeItem'>,
  ) {
    this.#preferences = preferences;
    this.#tab = tab;
  }

  /** Reads the saved preference; call again when it may have changed elsewhere. */
  async load(): Promise<void> {
    try {
      const stored = (await this.#preferences.get(PREFERENCE_KEY))[PREFERENCE_KEY];
      this.#preference = stored === 'show' ? 'show' : 'hide';
    } catch {
      // Storage can be unavailable (for example after the extension is reloaded): keep the
      // last known preference.
    }
  }

  /** The mode in effect for the pull request identified by `key`. */
  mode(key: string): Mode {
    if (this.#preference === 'show') return 'show';
    return this.#tab.getItem(SHOW_ONCE_PREFIX + key) === null ? 'hide' : 'show-once';
  }

  async select(key: string, mode: Mode): Promise<void> {
    if (mode === 'show-once') this.#tab.setItem(SHOW_ONCE_PREFIX + key, '1');
    else this.#tab.removeItem(SHOW_ONCE_PREFIX + key);

    this.#preference = mode === 'show' ? 'show' : 'hide';
    try {
      await this.#preferences.set({ [PREFERENCE_KEY]: this.#preference });
    } catch {
      // Still applies to this page; it just is not remembered.
    }
  }
}

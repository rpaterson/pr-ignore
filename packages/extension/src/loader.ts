import { isPrIgnoreFile, PrIgnore, type PrIgnoreSource, prIgnorePathsFor } from '@pr-ignore/core';
import type { GitHubSession, Repository } from './session.ts';

/** Keeps what was read across page loads; satisfied by `sessionStorage`. */
export type LoaderCache = Pick<Storage, 'getItem' | 'setItem'>;

export interface LoaderOptions {
  cache?: LoaderCache | undefined;
  /** Called when the branch turns out to have moved on, so the rules may have changed. */
  onChange?: (() => void) | undefined;
  /** How long the branch is trusted not to have moved, in milliseconds. */
  maxAge?: number | undefined;
  now?: (() => number) | undefined;
}

/** Which `.prignore` files a branch has. */
interface Listing {
  /** The commit the branch pointed to, or the branch itself if GitHub would not list it. */
  ref: string;
  /** Paths of the `.prignore` files; `undefined` if unknown, so each one has to be tried. */
  paths: string[] | undefined;
}

const DEFAULT_MAX_AGE = 5 * 60 * 1000;

/**
 * Loads the `.prignore` files of one branch, fetching only the files that can affect the
 * paths asked about, and each of them once.
 *
 * What was read is remembered for the tab. A remembered state is used right away, so that
 * ignored files do not flash up on every page load, and is checked against the branch in the
 * background.
 */
export class PrIgnoreLoader {
  readonly #session: GitHubSession;
  readonly #repository: Repository;
  readonly #branch: string;
  readonly #cache: LoaderCache | undefined;
  readonly #onChange: () => void;
  readonly #maxAge: number;
  readonly #now: () => number;

  #listing: Promise<Listing> | undefined;
  #checkedAt = 0;
  #checking = false;
  readonly #files = new Map<string, Promise<string | undefined>>();
  #rules: { key: string; prIgnore: PrIgnore } | undefined;

  constructor(
    session: GitHubSession,
    repository: Repository,
    branch: string,
    options: LoaderOptions = {},
  ) {
    this.#session = session;
    this.#repository = repository;
    this.#branch = branch;
    this.#cache = options.cache;
    this.#onChange = options.onChange ?? (() => {});
    this.#maxAge = options.maxAge ?? DEFAULT_MAX_AGE;
    this.#now = options.now ?? Date.now;
  }

  /** The rules that apply to `paths`, read from the tip of the branch. */
  async rulesFor(paths: Iterable<string>): Promise<PrIgnore> {
    const listing = await this.#currentListing();

    const candidates = [...prIgnorePathsFor(paths)].filter(
      (path) => listing.paths === undefined || listing.paths.includes(path),
    );
    const sources: PrIgnoreSource[] = [];
    await Promise.all(
      candidates.map(async (path) => {
        const content = await this.#read(listing.ref, path);
        if (content !== undefined) sources.push({ path, content });
      }),
    );

    sources.sort((a, b) => (a.path < b.path ? -1 : 1));
    const key = JSON.stringify(sources);
    if (this.#rules?.key !== key) this.#rules = { key, prIgnore: new PrIgnore(sources) };
    return this.#rules.prIgnore;
  }

  /** Forgets everything, so that the next call reads the branch again. */
  reset(): void {
    this.#listing = undefined;
    this.#files.clear();
  }

  #currentListing(): Promise<Listing> {
    if (!this.#listing) {
      const remembered = this.#remembered();
      if (remembered) {
        this.#listing = Promise.resolve(remembered);
        this.#check(remembered);
      } else {
        this.#listing = this.#list();
        this.#checkedAt = this.#now();
      }
    } else if (this.#now() - this.#checkedAt > this.#maxAge) {
      void this.#listing.then((listing) => this.#check(listing)).catch(() => {});
    }
    return this.#listing;
  }

  /** Looks in the background whether the branch still is where `known` says it is. */
  #check(known: Listing): void {
    if (this.#checking) return;
    this.#checking = true;
    this.#checkedAt = this.#now();
    this.#list()
      .then((current) => {
        if (current.paths === undefined || current.ref === known.ref) return;
        this.#listing = Promise.resolve(current);
        this.#onChange();
      })
      .catch(() => {
        // Keep using what is known.
      })
      .finally(() => {
        this.#checking = false;
      });
  }

  /**
   * Finds the `.prignore` files with one listing of the branch. If GitHub will not list it,
   * the files are requested by name from the branch instead, and may turn out not to exist.
   */
  async #list(): Promise<Listing> {
    let listing: Listing;
    try {
      const commit = await this.#session.branchCommit(this.#repository, this.#branch);
      const paths = await this.#session.listPaths(this.#repository, commit);
      listing = { ref: commit, paths: paths.filter(isPrIgnoreFile) };
    } catch {
      return { ref: this.#branch, paths: undefined };
    }
    this.#remember(this.#listingKey(), JSON.stringify(listing));
    return listing;
  }

  #read(ref: string, path: string): Promise<string | undefined> {
    const key = `${ref}:${path}`;
    let file = this.#files.get(key);
    if (!file) {
      // What a commit contains never changes; what a branch contains does.
      const cacheKey = ref === this.#branch ? undefined : this.#fileKey(ref, path);
      const cached = cacheKey === undefined ? null : (this.#cache?.getItem(cacheKey) ?? null);
      if (cached !== null) {
        file = Promise.resolve(cached);
      } else {
        const request = this.#session.readFile(this.#repository, ref, path).then((content) => {
          if (cacheKey !== undefined && content !== undefined) this.#remember(cacheKey, content);
          return content;
        });
        request.catch(() => this.#files.delete(key));
        file = request;
      }
      this.#files.set(key, file);
    }
    return file;
  }

  #remembered(): Listing | undefined {
    try {
      const value = JSON.parse(this.#cache?.getItem(this.#listingKey()) ?? 'null') as unknown;
      if (typeof value !== 'object' || value === null) return undefined;
      const { ref, paths } = value as Record<string, unknown>;
      if (typeof ref !== 'string' || !Array.isArray(paths)) return undefined;
      return { ref, paths: paths.filter((path): path is string => typeof path === 'string') };
    } catch {
      return undefined;
    }
  }

  #remember(key: string, value: string): void {
    try {
      this.#cache?.setItem(key, value);
    } catch {
      // The storage is full or unavailable: carry on without remembering.
    }
  }

  #listingKey(): string {
    const { owner, repo } = this.#repository;
    return `pr-ignore:branch:${owner}/${repo}:${this.#branch}`;
  }

  #fileKey(commit: string, path: string): string {
    const { owner, repo } = this.#repository;
    return `pr-ignore:file:${owner}/${repo}:${commit}:${path}`;
  }
}

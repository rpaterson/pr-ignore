import ignore, { type Ignore } from 'ignore';
import { dirname, isPrIgnoreFile } from './paths.ts';
import { scopePatterns } from './scope.ts';

/** A `.prignore` file read from the pull request's target branch. */
export interface PrIgnoreSource {
  /** Repository-relative path of the file, e.g. `.prignore` or `packages/app/.prignore`. */
  path: string;
  content: string;
}

/** A file changed by a pull request. */
export interface ChangedFile {
  /** Repository-relative path of the file after the change. */
  path: string;
  /** Path before the change, when the pull request renames the file. */
  previousPath?: string | undefined;
}

/**
 * The combined rules of every `.prignore` file in a branch.
 *
 * Follows `.gitignore` conventions: patterns are relative to the directory of the file
 * that contains them, files deeper in the tree take precedence over files higher up, and a
 * file below an ignored directory cannot be re-included.
 */
export class PrIgnore {
  readonly #rules: Ignore;

  constructor(sources: Iterable<PrIgnoreSource>) {
    // Later patterns win in the `ignore` package, so adding files from the root downwards
    // gives deeper files precedence, as Git does. Git paths are case-sensitive.
    this.#rules = ignore({ ignorecase: false });
    const byDepth = [...sources]
      .filter((source) => isPrIgnoreFile(source.path))
      .map((source) => ({ ...source, dir: dirname(source.path) }))
      .sort((a, b) => depth(a.dir) - depth(b.dir) || a.dir.localeCompare(b.dir));
    for (const { dir, content } of byDepth) {
      this.#rules.add(dir === '' ? content : scopePatterns(content, dir));
    }
  }

  /**
   * Whether a change to the file at `path` needs no review.
   *
   * `.prignore` files themselves are never ignored: a change to one alters which files skip
   * review from then on, so it must always be reviewed.
   */
  ignores(path: string): boolean {
    if (isPrIgnoreFile(path) || !ignore.isPathValid(path)) return false;
    return this.#rules.ignores(path);
  }

  /**
   * Whether a changed file needs no review. A rename counts as a change at both paths, so
   * it is ignored only when the old and the new path are.
   */
  ignoresChange(file: ChangedFile): boolean {
    if (!this.ignores(file.path)) return false;
    return file.previousPath === undefined || this.ignores(file.previousPath);
  }
}

function depth(dir: string): number {
  return dir === '' ? 0 : dir.split('/').length;
}

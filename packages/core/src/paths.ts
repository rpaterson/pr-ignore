/** Name of the configuration file, in any directory of the repository. */
export const PRIGNORE_FILE_NAME = '.prignore';

/** Directory part of a repository-relative path; `''` for the repository root. */
export function dirname(path: string): string {
  const slash = path.lastIndexOf('/');
  return slash === -1 ? '' : path.slice(0, slash);
}

/** Last segment of a repository-relative path. */
export function basename(path: string): string {
  return path.slice(path.lastIndexOf('/') + 1);
}

/** Whether `path` is a `.prignore` file, at the root or in any directory. */
export function isPrIgnoreFile(path: string): boolean {
  return basename(path) === PRIGNORE_FILE_NAME;
}

/**
 * Paths of every `.prignore` file that could affect one of `paths`: one in each directory
 * from the repository root down to the directory containing the path.
 */
export function prIgnorePathsFor(paths: Iterable<string>): Set<string> {
  const result = new Set<string>([PRIGNORE_FILE_NAME]);
  for (const path of paths) {
    for (let dir = dirname(path); dir !== ''; dir = dirname(dir)) {
      const candidate = `${dir}/${PRIGNORE_FILE_NAME}`;
      if (result.has(candidate)) break; // every directory above was added with it
      result.add(candidate);
    }
  }
  return result;
}

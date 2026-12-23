/**
 * Rewrites the patterns of a `.prignore` file that lives in a subdirectory so they mean the
 * same thing when evaluated from the repository root.
 *
 * `.gitignore` patterns are relative to the directory of the file that contains them. The
 * `ignore` package evaluates one list of patterns against one root, so nested files are
 * folded into a single root-relative list (see `PrIgnore`).
 */

/** Escapes glob metacharacters so a directory name only matches itself. */
function escapeLiteral(path: string): string {
  return path.replace(/[\\*?[\]]/g, '\\$&');
}

/** Removes trailing spaces, which `.gitignore` ignores unless they are backslash-escaped. */
function stripTrailingSpaces(pattern: string): string {
  return pattern.replace(/(?<!\\) +$/, '');
}

/**
 * Translates one line of the `.prignore` file in `dir` (repository-relative, no trailing
 * slash, not the root) into an equivalent root-relative pattern. Returns `undefined` for
 * lines that hold no pattern: blank lines and comments.
 */
export function scopePattern(line: string, dir: string): string | undefined {
  if (line.startsWith('#')) return undefined;

  const negated = line.startsWith('!');
  let pattern = negated ? line.slice(1) : line;

  // `\#` and `\!` only need escaping at the start of a line, where the pattern no longer is.
  if (pattern.startsWith('\\#') || pattern.startsWith('\\!')) pattern = pattern.slice(1);

  const effective = stripTrailingSpaces(pattern);
  if (effective === '' || effective === '/') return undefined;

  // A separator at the start or in the middle anchors the pattern to the file's directory;
  // without one the pattern matches at any depth below it. A trailing slash does not count.
  const anchored = effective.slice(0, -1).includes('/');
  const relative = pattern.startsWith('/') ? pattern.slice(1) : pattern;

  let prefix = escapeLiteral(dir);
  if (prefix.startsWith('#') || prefix.startsWith('!')) prefix = `\\${prefix}`;

  return `${negated ? '!' : ''}${prefix}/${anchored ? '' : '**/'}${relative}`;
}

/** Translates the whole content of the `.prignore` file in `dir` to root-relative patterns. */
export function scopePatterns(content: string, dir: string): string[] {
  const patterns: string[] = [];
  for (const line of content.split(/\r?\n/)) {
    const pattern = scopePattern(line, dir);
    if (pattern !== undefined) patterns.push(pattern);
  }
  return patterns;
}

import type { PrIgnore } from '@pr-ignore/core';
import type { DiffFile } from './pages/page.ts';
import type { Mode } from './settings.ts';

export interface Decision {
  /** Files that match `.prignore`, whether they are shown or not. */
  ignored: DiffFile[];
  /** The ignored files that are hidden. */
  hidden: DiffFile[];
}

export interface Circumstances {
  mode: Mode;
  /** Digest of the file the address of the page points to, if it points to one. */
  target?: string | undefined;
}

/**
 * Decides which files do not need review and which of those to hide.
 *
 * A file that matches `.prignore` still stays visible when there is something on it to look
 * at (a conversation or a check annotation) or when the page was opened for that very file.
 */
export function decide(
  files: readonly DiffFile[],
  rules: PrIgnore,
  { mode, target }: Circumstances,
): Decision {
  const ignored = files.filter(
    (file) =>
      // A rename is only ignored if both paths are, so the old path has to be known.
      !file.previousPathUnknown &&
      rules.ignoresChange({ path: file.path, previousPath: file.previousPath }),
  );
  const hidden =
    mode === 'hide' ? ignored.filter((file) => !file.hasMarkers && file.digest !== target) : [];
  return { ignored, hidden };
}

import type { Mode } from '../settings.ts';

/** A changed file as one of GitHub's diff pages shows it. */
export interface DiffFile {
  /** GitHub's digest of the path: the diff of the file is the element `diff-<digest>`. */
  digest: string;
  path: string;
  /** Where the file was before, if the change renames it. */
  previousPath?: string | undefined;
  /** The change renames the file, but the page does not (yet) say from where. */
  previousPathUnknown: boolean;
  /** A conversation or a check annotation is attached to the file. */
  hasMarkers: boolean;
}

/** Where the "Ignored" label of a file goes: appended to `parent`, or put before `before`. */
export interface LabelSlot {
  parent: Element;
  before: Node | null;
}

/**
 * What PR Ignore needs to know about, and do to, one of GitHub's two "Files changed" pages:
 * the classic one, which visitors who are not signed in get, and the new one.
 */
export interface Page {
  readonly kind: 'classic' | 'modern';

  /** False while GitHub is still setting the page up and it must not be modified yet. */
  ready(): boolean;

  /** The branch the pull request is to be merged into. */
  baseBranch(): string | undefined;

  /** The changed files the page currently knows about. */
  files(): DiffFile[];

  /** CSS that hides the diffs and the file tree entries of `hidden`. */
  hidingCss(hidden: readonly DiffFile[]): string;

  /** Puts `notice` above the diffs, if it is not there already. */
  placeNotice(notice: HTMLElement): void;

  /** Where the "Ignored" label of `file` goes; `undefined` while its diff is not shown. */
  labelSlot(file: DiffFile): LabelSlot | undefined;

  /** Adds the "Ignored files" setting to any open Diff settings menu, and updates it. */
  syncSettings(mode: Mode, select: (mode: Mode) => void): void;
}

/** Marks every element PR Ignore adds, so they can be found and removed again. */
export const OWNED = 'data-pr-ignore';

const DIFF_ID_PREFIX = 'diff-';

/** The digest in the id of a diff element or in a link to one; `undefined` for anything else. */
export function digestOf(idOrHash: string | null | undefined): string | undefined {
  const match = /^#?diff-([0-9a-f]{16,})/.exec(idOrHash ?? '');
  return match?.[1];
}

export function diffId(file: Pick<DiffFile, 'digest'>): string {
  return DIFF_ID_PREFIX + file.digest;
}

/** Quotes a value for use in a CSS attribute selector. */
export function cssString(value: string): string {
  return `"${value.replace(/[\\"]/g, '\\$&').replace(/\n/g, '\\a ')}"`;
}

/** Collects what different parts of a page say about the same files. */
export class FileCollector {
  readonly #files = new Map<string, DiffFile & { renamed: boolean }>();

  add(
    digest: string | undefined,
    path: string | null | undefined,
    facts: { previousPath?: string | undefined; renamed?: boolean; hasMarkers?: boolean } = {},
  ): void {
    if (!digest || !path) return;
    let file = this.#files.get(digest);
    if (!file) {
      file = { digest, path, previousPathUnknown: false, hasMarkers: false, renamed: false };
      this.#files.set(digest, file);
    }
    file.previousPath ??= facts.previousPath;
    file.renamed ||= facts.renamed === true || facts.previousPath !== undefined;
    file.hasMarkers ||= facts.hasMarkers === true;
  }

  files(): DiffFile[] {
    return [...this.#files.values()].map(({ renamed, ...file }) => ({
      ...file,
      previousPathUnknown: renamed && file.previousPath === undefined,
    }));
  }
}

/** Builds an element owned by PR Ignore. */
export function create<K extends keyof HTMLElementTagNameMap>(
  document: Document,
  tag: K,
  role: string,
  properties: { className?: string; textContent?: string } = {},
): HTMLElementTagNameMap[K] {
  const element = document.createElement(tag);
  element.setAttribute(OWNED, role);
  if (properties.className) element.className = properties.className;
  if (properties.textContent) element.textContent = properties.textContent;
  return element;
}

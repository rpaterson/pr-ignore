import { MODE_LABELS, MODES, type Mode } from '../settings.ts';
import {
  create,
  cssString,
  type DiffFile,
  diffId,
  digestOf,
  FileCollector,
  type LabelSlot,
  OWNED,
  type Page,
} from './page.ts';

const FILE = 'div.file[id^="diff-"]';
const TREE_FILE = 'file-tree li[data-tree-entry-type="file"]';
const TREE_ITEM_PREFIX = 'file-tree-item-';

/** Conversations and check annotations inside the diff of a file. */
const MARKERS = [
  '.js-inline-comments-container',
  '.inline-comments',
  'review-thread-collapsible',
  '.js-inline-annotations',
  '.check-annotation',
].join(', ');

let settingsCount = 0;

/**
 * The classic "Files changed" page, rendered by the server. It is what visitors who are not
 * signed in get, and what signed-in users get who opted out of the new page.
 */
export class ClassicPage implements Page {
  readonly kind = 'classic';
  readonly #document: Document;

  constructor(document: Document) {
    this.#document = document;
  }

  static matches(document: Document): boolean {
    return document.querySelector('#files.diff-view, .js-diff-progressive-container') !== null;
  }

  ready(): boolean {
    return true;
  }

  baseBranch(): string | undefined {
    // The title reads "owner/repo:branch"; the text can be a shortened branch name.
    const ref = this.#document.querySelector('.commit-ref.base-ref');
    const title = ref?.getAttribute('title') ?? '';
    const branch = title.slice(title.indexOf(':') + 1) || ref?.textContent?.trim();
    return branch || undefined;
  }

  files(): DiffFile[] {
    const collector = new FileCollector();

    for (const file of this.#document.querySelectorAll(FILE)) {
      const path =
        file.querySelector('.file-header[data-path]')?.getAttribute('data-path') ??
        file.getAttribute('data-tagsearch-path');
      if (!path) continue;
      // A renamed file is titled "old → new".
      const title = file.querySelector('.file-info a[title]')?.getAttribute('title') ?? path;
      const suffix = ` → ${path}`;
      collector.add(digestOf(file.id), path, {
        previousPath: title.endsWith(suffix) ? title.slice(0, -suffix.length) : undefined,
        hasMarkers: file.querySelector(MARKERS) !== null,
      });
    }

    // The file tree also lists the files whose diff has not been loaded yet.
    for (const item of this.#document.querySelectorAll(TREE_FILE)) {
      collector.add(
        digestOf(item.id.slice(TREE_ITEM_PREFIX.length)),
        item.querySelector('[data-filterable-item-text]')?.textContent?.trim(),
        { renamed: item.querySelector('.octicon-diff-renamed') !== null },
      );
    }

    return collector.files();
  }

  hidingCss(hidden: readonly DiffFile[]): string {
    if (hidden.length === 0) return '';
    const diffs = hidden.map((file) => `[id=${cssString(diffId(file))}]`).join(',\n');
    const entries = hidden
      .map((file) => `[id=${cssString(TREE_ITEM_PREFIX + diffId(file))}]`)
      .join(',\n');
    return [
      `:is(${diffs}) { display: none !important; }`,
      `file-tree :is(${entries}) { display: none !important; }`,
      // Directories in which nothing is left to show.
      `file-tree li[data-tree-entry-type="directory"]:has(:is(${entries})):not(:has(li[data-tree-entry-type="file"]:not(${entries}))) { display: none !important; }`,
    ].join('\n');
  }

  placeNotice(notice: HTMLElement): void {
    const diffs = this.#document.querySelector('#files');
    if (diffs && notice.parentElement !== diffs) diffs.prepend(notice);
  }

  labelSlot(file: DiffFile): LabelSlot | undefined {
    const info = this.#document.getElementById(diffId(file))?.querySelector('.file-info');
    if (!info) return undefined;
    const name = info.querySelector(':scope > .Truncate');
    return { parent: info, before: name?.nextSibling ?? null };
  }

  syncSettings(mode: Mode, select: (mode: Mode) => void): void {
    // There is one menu for wide and one for narrow windows.
    for (const icon of this.#document.querySelectorAll('summary svg[aria-label="Diff settings"]')) {
      const popover = icon.closest('details')?.querySelector('.Popover-message');
      if (!popover) continue;

      let section = popover.querySelector(`[${OWNED}="settings"]`);
      if (!section) {
        section = this.#settings(select);
        popover.append(section);
      }
      for (const option of section.querySelectorAll('input')) {
        const checked = option.value === mode;
        if (option.checked !== checked) option.checked = checked;
      }
    }
  }

  #settings(select: (mode: Mode) => void): HTMLElement {
    const section = create(this.#document, 'div', 'settings', {
      className: 'pr-ignore-settings',
    });
    section.setAttribute('role', 'radiogroup');
    section.setAttribute('aria-label', 'Ignored files');
    section.append(
      Object.assign(this.#document.createElement('h5'), { textContent: 'Ignored files' }),
    );

    const name = `pr-ignore-mode-${settingsCount++}`;
    for (const mode of MODES) {
      const option = this.#document.createElement('input');
      option.type = 'radio';
      option.name = name;
      option.value = mode;
      option.addEventListener('change', () => {
        if (!option.checked) return;
        select(mode);
        // The choice applies at once, so close the menu to show the result.
        section.closest('details')?.querySelector('summary')?.click();
      });

      const label = this.#document.createElement('label');
      label.append(option, ` ${MODE_LABELS[mode]}`);
      section.append(label);
    }
    return section;
  }
}

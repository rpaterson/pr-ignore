import { MODE_LABELS, MODES, type Mode } from '../settings.ts';
import {
  cssString,
  type DiffFile,
  diffId,
  digestOf,
  FileCollector,
  type LabelSlot,
  OWNED,
  type Page,
} from './page.ts';

const DIFF_LIST = '[data-testid="progressive-diffs-list"]';
const TREE = '#pr-file-tree';
const TREE_ITEM = `${TREE} li[role="treeitem"]`;
const BRANCH_NAME = 'a[data-component="BranchName"], a[class*="branchName"]';
const SETTINGS_BUTTON = 'button[data-telemetry-action="pull_requests.diff_settings.open_menu"]';
const SETTINGS_ITEM = '[data-telemetry-action^="pull_requests.diff_settings.select_"]';

/** Conversations and check annotations inside the diff of a file. */
const MARKERS = [
  '[data-inline-markers="true"]',
  '[data-testid="review-thread"]',
  '[data-marker-id]',
  '[id^="annotation_"]',
].join(', ');

/** Invisible marks GitHub wraps paths in to keep them left-to-right. */
const DIRECTION_MARKS = /[\u200e\u200f]/g;

const ELEMENT_NODE = 1;
const TEXT_NODE = 3;

/** The new "Files changed" page, a React application. Signed-in users get it. */
export class ModernPage implements Page {
  readonly kind = 'modern';
  readonly #document: Document;

  constructor(document: Document) {
    this.#document = document;
  }

  static matches(document: Document): boolean {
    return document.querySelector(`${DIFF_LIST}, ${TREE}`) !== null;
  }

  ready(): boolean {
    // React has to take over the server-rendered page before anything may be added to it.
    const app = this.#document.querySelector('react-app');
    return app === null || app.classList.contains('loaded');
  }

  baseBranch(): string | undefined {
    // The header reads "… wants to merge 3 commits into <base> from <head>".
    for (const link of this.#document.querySelectorAll(BRANCH_NAME)) {
      let followedByFrom = false;
      for (let next = link.nextElementSibling; next; next = next.nextElementSibling) {
        followedByFrom ||= next.textContent?.trim() === 'from';
      }
      if (!followedByFrom) continue;

      const [, , , tree, ...branch] = (link.getAttribute('href') ?? '').split('/');
      if (tree !== 'tree' || branch.length === 0) continue;
      try {
        return decodeURIComponent(branch.join('/'));
      } catch {
        return undefined;
      }
    }
    return undefined;
  }

  files(): DiffFile[] {
    const collector = new FileCollector();

    // The file tree lists every file, also those whose diff has not been rendered yet.
    for (const item of this.#document.querySelectorAll(`${TREE_ITEM}:not([aria-expanded])`)) {
      const link = item.querySelector('a[href^="#diff-"]');
      const name = link?.textContent?.trim();
      if (!link || !name || !item.id.endsWith(name)) continue;
      // The label of a file with something on it reads like "main.ts has 2 comments".
      const label = item.getAttribute('aria-label');
      collector.add(digestOf(link.getAttribute('href')), item.id, {
        renamed: item.querySelector('.octicon-file-moved') !== null,
        hasMarkers: label !== null && label !== name,
      });
    }

    for (const diff of this.#diffs()) {
      const heading = diff.querySelector('h3');
      if (!heading) continue;
      const paths = headingPaths(heading);
      collector.add(digestOf(diff.id), paths.at(-1), {
        previousPath: paths.length === 2 ? paths[0] : undefined,
        hasMarkers: diff.querySelector(MARKERS) !== null,
      });
    }

    return collector.files();
  }

  hidingCss(hidden: readonly DiffFile[]): string {
    if (hidden.length === 0) return '';
    const diffs = hidden.map((file) => `[id=${cssString(diffId(file))}]`).join(',\n');
    const links = hidden.map((file) => `[href=${cssString(`#${diffId(file)}`)}]`).join(',\n');
    const entries = hidden.map((file) => `[id=${cssString(file.path)}]`).join(',\n');
    const none = '{ display: none !important; }';
    return [
      `:is(${diffs}) ${none}`,
      // The diffs are spaced by a gap between their wrappers.
      `${DIFF_LIST} > div:has(> :is(${diffs})) ${none}`,
      `${TREE_ITEM}:is(${entries}) ${none}`,
      `${TREE_ITEM}:has(> div a:is(${links})) ${none}`,
      // Open directories in which nothing is left to show. The files of a closed directory
      // are not on the page, so it is left alone, as are its parents.
      `${TREE_ITEM}[aria-expanded="true"]:has(:is(${entries})):not(:has(li[aria-expanded="false"])):not(:has(li[role="treeitem"]:not([aria-expanded]):not(${entries}))) ${none}`,
    ].join('\n');
  }

  placeNotice(notice: HTMLElement): void {
    const list = this.#document.querySelector(DIFF_LIST);
    if (list?.parentElement && notice.nextElementSibling !== list) {
      list.parentElement.insertBefore(notice, list);
    }
  }

  labelSlot(file: DiffFile): LabelSlot | undefined {
    const heading = this.#document.getElementById(diffId(file))?.querySelector('h3');
    if (!heading?.parentElement) return undefined;
    return { parent: heading.parentElement, before: heading.nextSibling };
  }

  syncSettings(mode: Mode, select: (mode: Mode) => void): void {
    for (const menu of this.#settingsMenus()) {
      if (!menu.querySelector(`[${OWNED}="settings"]`)) {
        menu.append(...this.#settings(menu, select));
      }
      for (const item of menu.querySelectorAll(`[${OWNED}="mode"]`)) {
        const checked = String(item.getAttribute('data-mode') === mode);
        if (item.getAttribute('aria-checked') !== checked) {
          item.setAttribute('aria-checked', checked);
        }
      }
    }
  }

  #diffs(): Element[] {
    const scope = this.#document.querySelector(DIFF_LIST) ?? this.#document;
    return [...scope.querySelectorAll('[id^="diff-"]')].filter(
      (element) => digestOf(element.id) !== undefined,
    );
  }

  /** The Diff settings menus that are open; GitHub renders a menu only while it is open. */
  #settingsMenus(): Element[] {
    const menus = new Set<Element>();
    for (const item of this.#document.querySelectorAll(SETTINGS_ITEM)) {
      const menu = item.closest('ul[role="menu"]');
      if (menu) menus.add(menu);
    }
    // The menu is labelled by the tooltip of the button that opens it.
    for (const button of this.#document.querySelectorAll(SETTINGS_BUTTON)) {
      const label = button.getAttribute('aria-labelledby');
      if (button.getAttribute('aria-expanded') !== 'true' || !label) continue;
      for (const menu of this.#document.querySelectorAll('ul[role="menu"]')) {
        if (menu.getAttribute('aria-labelledby') === label) menus.add(menu);
      }
    }
    return [...menus];
  }

  /**
   * Builds the "Ignored files" group from copies of GitHub's own "Layout" group, so that it
   * looks and reads the same as the rest of the menu.
   */
  #settings(menu: Element, select: (mode: Mode) => void): HTMLElement[] {
    const sampleItem = menu.querySelector('li[role="menuitemradio"]');
    const sampleList = sampleItem?.parentElement;
    const sampleGroup = sampleList?.parentElement;
    const sampleHeading = sampleGroup?.querySelector('[data-component="GroupHeadingWrap"]');
    const sampleDivider = menu.querySelector('li[data-component="ActionList.Divider"]');

    const divider = copy(sampleDivider, false) ?? this.#document.createElement('li');
    divider.setAttribute(OWNED, 'divider');
    divider.setAttribute('role', 'separator');

    const group = copy(sampleGroup, false) ?? this.#document.createElement('li');
    group.setAttribute(OWNED, 'settings');
    group.setAttribute('role', 'none');

    const heading = copy(sampleHeading, true) ?? this.#document.createElement('div');
    (heading.querySelector('span') ?? heading).textContent = 'Ignored files';

    const list = copy(sampleList, false) ?? this.#document.createElement('ul');
    list.setAttribute('role', 'group');
    list.setAttribute('aria-label', 'Ignored files');

    for (const mode of MODES) {
      const item = copy(sampleItem, true) ?? this.#document.createElement('li');
      for (const attribute of ['aria-labelledby', 'aria-keyshortcuts', 'data-telemetry-action']) {
        item.removeAttribute(attribute);
      }
      item.setAttribute(OWNED, 'mode');
      item.setAttribute('data-mode', mode);
      item.setAttribute('role', 'menuitemradio');
      item.setAttribute('tabindex', '-1');
      const label = item.querySelector('[data-component="ActionList.Item.Label"]') ?? item;
      label.textContent = MODE_LABELS[mode];

      const choose = (event: Event) => {
        event.preventDefault();
        select(mode);
        this.#closeMenu(item);
      };
      item.addEventListener('click', choose);
      item.addEventListener('keydown', (event) => {
        if (event.key === 'Enter' || event.key === ' ') choose(event);
      });
      list.append(item);
    }

    group.append(heading, list);
    return [divider, group];
  }

  /** Closes the menu `item` is in, the way pressing Escape does. */
  #closeMenu(item: HTMLElement): void {
    const KeyboardEvent = this.#document.defaultView?.KeyboardEvent;
    if (!KeyboardEvent) return;
    item.dispatchEvent(
      new KeyboardEvent('keydown', { key: 'Escape', code: 'Escape', bubbles: true }),
    );
  }
}

/** A copy of `sample` without ids, which have to stay unique. */
function copy(sample: Element | null | undefined, deep: boolean): HTMLElement | undefined {
  if (!sample) return undefined;
  const element = sample.cloneNode(deep) as HTMLElement;
  for (const node of [element, ...element.querySelectorAll('[id]')]) node.removeAttribute('id');
  return element;
}

/**
 * The paths in the heading of a diff: the path of the file, or the old and the new path of a
 * renamed file, which are separated by an arrow icon.
 */
function headingPaths(heading: Element): string[] {
  const parts = [''];
  const read = (node: Node) => {
    for (const child of node.childNodes) {
      if (child.nodeType === TEXT_NODE) {
        parts[parts.length - 1] += child.textContent ?? '';
      } else if (child.nodeType === ELEMENT_NODE) {
        const element = child as Element;
        // Renames are spelled out a second time for screen readers.
        if (element.classList.contains('sr-only')) continue;
        if (element.localName === 'svg') parts.push('');
        else read(element);
      }
    }
  };
  read(heading);
  return parts.map((part) => part.replace(DIRECTION_MARKS, '').trim()).filter(Boolean);
}

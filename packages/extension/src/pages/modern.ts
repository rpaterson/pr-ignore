import { MODE_DESCRIPTIONS, MODE_LABELS, MODES, type Mode } from '../settings.ts';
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
/** GitHub's "Whitespace changes", or failing that any item of the menu that opens a submenu. */
const WHITESPACE_ITEM =
  'li[data-telemetry-action="pull_requests.diff_settings.open_whitespace_menu"]';
const SUBMENU_ITEM = 'li[aria-haspopup="true"]';
const ITEM_LABEL = '[data-component="ActionList.Item.Label"]';
const ITEM_DESCRIPTION = '[data-component="ActionList.Description"]';
const ITEM_TRAILING_VISUAL = '[data-component="ActionList.TrailingVisual"]';
const MENU_OVERLAY = '[data-component="ActionMenu.Overlay"]';

/** The name of the setting in the Diff settings menu. */
const SETTING = 'Ignored files';

/** What a copy of one of GitHub's menu items must not keep. */
const FOREIGN_ATTRIBUTES = [
  OWNED,
  'aria-checked',
  'aria-describedby',
  'aria-expanded',
  'aria-haspopup',
  'aria-keyshortcuts',
  'aria-labelledby',
  'data-mode',
  'data-telemetry-action',
];

/** Pixels between a menu item and its submenu, and between the submenu and the window. */
const SUBMENU_GAP = 4;
const VIEWPORT_MARGIN = 8;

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

/** An open submenu of ours. */
interface Submenu {
  element: HTMLElement;
  close(focusTrigger: boolean): void;
}

/** The new "Files changed" page, a React application. Signed-in users get it. */
export class ModernPage implements Page {
  readonly kind = 'modern';
  readonly #document: Document;
  /** The open submenus, by the item that opened them. */
  readonly #submenus = new Map<Element, Submenu>();
  /** How many menu items have been made, to give each its own ids. */
  #items = 0;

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
    // GitHub removes its menu without telling: let go of the submenus that went with it.
    for (const [trigger, submenu] of this.#submenus) {
      if (!trigger.isConnected) submenu.close(false);
    }

    for (const menu of this.#settingsMenus()) {
      if (!menu.querySelector(`[${OWNED}="trigger"]`)) this.#addSetting(menu, select);
      // The item that opens the submenu names the current choice, like GitHub's own.
      const trigger = menu.querySelector(`[${OWNED}="trigger"]`);
      if (trigger && trigger.getAttribute('data-mode') !== mode) {
        trigger.setAttribute('data-mode', mode);
        const description = trigger.querySelector(ITEM_DESCRIPTION);
        if (description) description.textContent = MODE_LABELS[mode];
      }
      const submenu = trigger && this.#submenus.get(trigger);
      for (const item of submenu?.element.querySelectorAll(`[${OWNED}="mode"]`) ?? []) {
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
    return [...menus].filter((menu) => !this.#isSubmenu(menu));
  }

  /** Whether `menu` is a submenu, such as the one of "Whitespace changes" or our own. */
  #isSubmenu(menu: Element): boolean {
    if (menu.closest(`[${OWNED}]`)) return true;
    // A submenu is labelled by the item that opens it.
    const labels = (menu.getAttribute('aria-labelledby') ?? '').split(/\s+/).filter(Boolean);
    return labels.some(
      (id) => this.#document.getElementById(id)?.closest('[role^="menuitem"]') != null,
    );
  }

  /**
   * Adds the "Ignored files" setting to `menu`: an item that names the setting and the current
   * choice, and opens a submenu with the options. It is a copy of GitHub's own "Whitespace
   * changes", so that it looks and works the same, and goes right below it, in the same group.
   */
  #addSetting(menu: Element, select: (mode: Mode) => void): void {
    const whitespace = menu.querySelector(WHITESPACE_ITEM) ?? menu.querySelector(SUBMENU_ITEM);
    const sample = whitespace ?? menu.querySelector('li[role^="menuitem"]');

    const trigger = this.#item(sample, SETTING, '');
    trigger.setAttribute(OWNED, 'trigger');
    trigger.setAttribute('role', 'menuitem');
    trigger.setAttribute('aria-haspopup', 'true');
    trigger.setAttribute('aria-expanded', 'false');

    const open = () => this.#openSubmenu(menu, trigger, select);
    trigger.addEventListener('click', (event) => {
      event.preventDefault();
      event.stopPropagation();
      const submenu = this.#submenus.get(trigger);
      if (submenu) submenu.close(false);
      else open();
    });
    trigger.addEventListener('keydown', (event) => {
      if (!['Enter', ' ', 'ArrowRight'].includes(event.key)) return;
      event.preventDefault();
      event.stopPropagation();
      open();
    });

    if (whitespace) {
      whitespace.after(trigger);
      return;
    }

    // A menu without "Whitespace changes": the setting gets a group of its own at the end.
    const sampleList = sample?.parentElement;
    const sampleGroup = sampleList?.parentElement;
    const sampleDivider = menu.querySelector('li[data-component="ActionList.Divider"]');

    const divider = copy(sampleDivider, false) ?? this.#document.createElement('li');
    divider.setAttribute(OWNED, 'divider');
    divider.setAttribute('role', 'separator');

    const group = copy(sampleGroup, false) ?? this.#document.createElement('li');
    group.setAttribute(OWNED, 'group');
    group.setAttribute('role', 'none');

    const list = copy(sampleList, false) ?? this.#document.createElement('ul');
    list.setAttribute('role', 'group');
    list.setAttribute('aria-label', SETTING);

    list.append(trigger);
    group.append(list);
    menu.append(divider, group);
  }

  /** An item of the menu, made from a copy of one of GitHub's. */
  #item(sample: Element | null | undefined, label: string, description: string): HTMLElement {
    const item = copy(sample, true) ?? this.#document.createElement('li');
    for (const attribute of FOREIGN_ATTRIBUTES) item.removeAttribute(attribute);
    item.setAttribute('tabindex', '-1');

    const id = `pr-ignore-item-${++this.#items}`;
    const name = item.querySelector(ITEM_LABEL);
    if (name) {
      name.textContent = label;
      name.id = `${id}-label`;
      item.setAttribute('aria-labelledby', name.id);
    } else {
      item.textContent = label;
    }
    const detail = item.querySelector(ITEM_DESCRIPTION);
    if (detail) {
      detail.textContent = description;
      detail.id = `${id}-description`;
      item.setAttribute('aria-describedby', detail.id);
    }
    return item;
  }

  /** Opens the submenu with the options below the item that stands for the setting. */
  #openSubmenu(menu: Element, trigger: HTMLElement, select: (mode: Mode) => void): void {
    const list = trigger.parentElement;
    const group = list?.parentElement;
    // The box of GitHub's menu. The submenu goes inside it, next to the list of items: a
    // click on the submenu must not count as a click outside the menu, which closes the menu,
    // and the submenu has to go when the menu goes. It does not go inside the list, whose
    // styles for items would apply to the options as well.
    const box = menu.parentElement;
    if (!list || !group || !box || this.#submenus.has(trigger)) return;
    const view = this.#document.defaultView;
    const edge = menu.closest(MENU_OVERLAY) ?? box;

    const submenu = this.#document.createElement('div');
    submenu.setAttribute(OWNED, 'submenu');
    submenu.setAttribute('role', 'none');
    submenu.className = 'pr-ignore-submenu';

    const options = copy(menu, false) ?? this.#document.createElement('ul');
    options.setAttribute('role', 'menu');
    options.setAttribute('aria-label', SETTING);
    options.removeAttribute('aria-labelledby');
    options.removeAttribute('data-mixed-descriptions');
    const optionGroup = copy(group, false) ?? this.#document.createElement('li');
    optionGroup.removeAttribute(OWNED);
    const optionList = copy(list, false) ?? this.#document.createElement('ul');
    optionList.setAttribute('aria-label', SETTING);

    const place = () => {
      if (submenu.isConnected) placeBelow(submenu, trigger, edge, view);
      else close(false);
    };
    const close = (focusTrigger: boolean) => {
      view?.removeEventListener('resize', place);
      view?.removeEventListener('scroll', place, true);
      this.#submenus.delete(trigger);
      submenu.remove();
      trigger.setAttribute('aria-expanded', 'false');
      if (focusTrigger) trigger.focus();
    };
    const choose = (mode: Mode) => {
      close(false);
      select(mode);
      this.#closeMenu(menu);
    };

    const current = trigger.getAttribute('data-mode');
    const items = MODES.map((mode) => {
      const item = this.#item(trigger, MODE_LABELS[mode], MODE_DESCRIPTIONS[mode]);
      item.querySelector(ITEM_TRAILING_VISUAL)?.remove();
      item.setAttribute(OWNED, 'mode');
      item.setAttribute('data-mode', mode);
      item.setAttribute('role', 'menuitemradio');
      item.setAttribute('aria-checked', String(mode === current));
      item.addEventListener('click', (event) => {
        event.preventDefault();
        event.stopPropagation();
        choose(mode);
      });
      return item;
    });

    submenu.addEventListener('keydown', (event) => {
      // Tab closes the whole menu, which is GitHub's doing.
      if (event.key === 'Tab') return;
      // Every other key is for the submenu alone: GitHub's menu must not move its own focus,
      // and Escape must not close it.
      event.stopPropagation();
      const at = items.indexOf(this.#document.activeElement as HTMLElement);
      const focus = (index: number) => items.at(index % items.length)?.focus();
      if (event.key === 'ArrowDown') focus(at + 1);
      else if (event.key === 'ArrowUp') focus(at <= 0 ? -1 : at - 1);
      else if (event.key === 'Home') focus(0);
      else if (event.key === 'End') focus(-1);
      else if (event.key === 'Escape' || event.key === 'ArrowLeft') close(true);
      else if ((event.key === 'Enter' || event.key === ' ') && at >= 0) choose(MODES[at] as Mode);
      else return;
      event.preventDefault();
    });

    optionList.append(...items);
    optionGroup.append(optionList);
    options.append(optionGroup);
    submenu.append(options);
    box.append(submenu);
    this.#submenus.set(trigger, { element: submenu, close });
    trigger.setAttribute('aria-expanded', 'true');

    placeBelow(submenu, trigger, edge, view);
    view?.addEventListener('resize', place);
    view?.addEventListener('scroll', place, true);
    items[0]?.focus();
  }

  /** Closes `menu`, the way pressing Escape does. */
  #closeMenu(menu: Element): void {
    const KeyboardEvent = this.#document.defaultView?.KeyboardEvent;
    if (!KeyboardEvent) return;
    menu.dispatchEvent(
      new KeyboardEvent('keydown', { key: 'Escape', code: 'Escape', bubbles: true }),
    );
  }
}

/**
 * Puts `submenu` where GitHub puts its own: below the item that opens it, or above when
 * there is no room below, in line with the left edge of the menu.
 */
function placeBelow(
  submenu: HTMLElement,
  trigger: Element,
  edge: Element,
  view: Window | null,
): void {
  const anchor = trigger.getBoundingClientRect();
  const box = submenu.getBoundingClientRect();
  const height = view?.innerHeight ?? 0;
  const width = view?.innerWidth ?? 0;

  let top = anchor.bottom + SUBMENU_GAP;
  const above = anchor.top - SUBMENU_GAP - box.height;
  if (top + box.height > height - VIEWPORT_MARGIN && above >= VIEWPORT_MARGIN) top = above;
  const left = Math.max(
    VIEWPORT_MARGIN,
    Math.min(edge.getBoundingClientRect().left, width - VIEWPORT_MARGIN - box.width),
  );

  submenu.style.top = `${Math.round(top)}px`;
  submenu.style.left = `${Math.round(left)}px`;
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

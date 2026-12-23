import assert from 'node:assert/strict';
import { test } from 'node:test';
import { detectPage } from '../src/pages/index.ts';
import { ModernPage } from '../src/pages/modern.ts';
import type { Mode } from '../src/settings.ts';
import { modernPage, openModernSettings, openWhitespaceSubmenu } from './pages/modern.ts';
import { digest } from './pages/shared.ts';

const files = [
  { path: '.prignore' },
  { path: 'docs/guide/intro.md' },
  { path: 'generated/api.ts' },
  { path: 'generated/new-name.ts', previousPath: 'generated/old-name.ts' },
  { path: 'generated/with-comment.ts', comment: true },
  { path: 'generated/with-annotation.ts', annotation: true },
  { path: 'src/main.ts' },
];

function open(fixture: Parameters<typeof modernPage>[0] = { files }) {
  const { document } = modernPage(fixture).window;
  return { document, page: new ModernPage(document) };
}

test('is recognized', () => {
  const { document } = open();
  assert.equal(detectPage(document)?.kind, 'modern');
});

test('may only be added to once React has taken over', () => {
  assert.equal(open({ files, hydrated: false }).page.ready(), false);
  assert.equal(open().page.ready(), true);
});

test('reads the branch the pull request is merged into', () => {
  assert.equal(open().page.baseBranch(), 'main');
  assert.equal(open({ files, base: 'release/1.x' }).page.baseBranch(), 'release/1.x');
});

test('does not mistake the branch of the changes for the target branch', () => {
  const { document, page } = open();
  // Without its link the target branch is unknown, which must not make the other one it.
  document.querySelector('a[data-component="BranchName"]')?.remove();
  assert.equal(page.baseBranch(), undefined);
});

test('lists the changed files with their renames, comments and annotations', () => {
  const found = open().page.files();
  assert.deepEqual(found.map((file) => file.path).sort(), files.map((file) => file.path).sort());
  assert.deepEqual(
    found.filter((file) => file.hasMarkers).map((file) => file.path),
    ['generated/with-comment.ts', 'generated/with-annotation.ts'],
  );
  assert.deepEqual(
    found.find((file) => file.path === 'generated/new-name.ts'),
    {
      digest: digest('generated/new-name.ts'),
      path: 'generated/new-name.ts',
      previousPath: 'generated/old-name.ts',
      previousPathUnknown: false,
      hasMarkers: false,
    },
  );
});

test('knows files from the file tree before their diff is rendered', () => {
  const { page } = open({
    files: [
      { path: 'generated/late.ts', notLoaded: true, comment: true },
      { path: 'generated/moved.ts', previousPath: 'src/moved.ts', notLoaded: true },
    ],
  });
  assert.deepEqual(page.files(), [
    {
      digest: digest('generated/late.ts'),
      path: 'generated/late.ts',
      previousPath: undefined,
      previousPathUnknown: false,
      // The tree says "late.ts has 1 comment".
      hasMarkers: true,
    },
    {
      digest: digest('generated/moved.ts'),
      path: 'generated/moved.ts',
      previousPath: undefined,
      previousPathUnknown: true,
      hasMarkers: false,
    },
  ]);
});

test('knows files from their diff when the file tree is closed', () => {
  const { document, page } = open();
  document.querySelector('#pr-file-tree')?.remove();
  const found = page.files();
  assert.deepEqual(
    found.map((file) => file.path),
    files.map((file) => file.path),
  );
  assert.equal(found[3]?.previousPath, 'generated/old-name.ts');
  assert.deepEqual(
    found.filter((file) => file.hasMarkers).map((file) => file.path),
    ['generated/with-comment.ts', 'generated/with-annotation.ts'],
  );
});

test('hides diffs with their spacing, file tree entries and directories left empty', () => {
  const { page } = open();
  const hidden = page.files().filter((file) => file.path === 'generated/api.ts');
  const [file] = hidden;
  assert.ok(file);
  const css = page.hidingCss(hidden);
  assert.match(
    css,
    new RegExp(`> div:has\\(> :is\\(\\[id="diff-${file.digest}"\\]\\)\\) \\{ display: none`),
  );
  assert.match(css, /#pr-file-tree li\[role="treeitem"\]:is\(\[id="generated\/api\.ts"\]\)/);
  assert.match(css, new RegExp(`a:is\\(\\[href="#diff-${file.digest}"\\]\\)`));
  assert.match(
    css,
    /\[aria-expanded="true"\]:has\(.*\):not\(:has\(li\[aria-expanded="false"\]\)\)/,
  );
  assert.equal(page.hidingCss([]), '');
});

test('quotes paths in selectors', () => {
  const { page } = open({ files: [{ path: 'odd/"quoted"\\name.ts' }] });
  assert.match(page.hidingCss(page.files()), /\[id="odd\/\\"quoted\\"\\\\name\.ts"\]/);
});

test('puts the notice above the diffs, once', () => {
  const { document, page } = open();
  const notice = document.createElement('div');
  page.placeNotice(notice);
  page.placeNotice(notice);
  const list = document.querySelector('[data-testid="progressive-diffs-list"]');
  assert.equal(list?.previousElementSibling, notice);
  assert.equal(list?.parentElement?.children.length, 2);
});

test('offers a place for the label next to the name of a file', () => {
  const { document, page } = open();
  const file = page.files().find((each) => each.path === 'src/main.ts');
  assert.ok(file);
  const slot = page.labelSlot(file);
  assert.ok(slot);
  const label = document.createElement('span');
  slot.parent.insertBefore(label, slot.before);
  assert.equal(label.previousElementSibling?.localName, 'h3');
});

/** The open Diff settings menu with the "Ignored files" setting in it. */
function openSettings(mode: Mode = 'hide') {
  const { document, page } = open();
  const selected: Mode[] = [];
  const select = (chosen: Mode) => void selected.push(chosen);
  const menu = openModernSettings(document);
  page.syncSettings(mode, select);

  const trigger = menu.querySelector('[data-pr-ignore="trigger"]') as HTMLElement;
  // GitHub's handlers listen on the box around the menu, and on the document.
  const box = menu.parentElement as HTMLElement;
  const submenu = () => box.querySelector<HTMLElement>('[data-pr-ignore="submenu"]');
  const options = () => [...box.querySelectorAll<HTMLElement>('[data-pr-ignore="mode"]')];
  const press = (key: string, target: Element | null = document.activeElement) => {
    const { KeyboardEvent } = document.defaultView as Window & typeof globalThis;
    const event = new KeyboardEvent('keydown', { key, bubbles: true, cancelable: true });
    target?.dispatchEvent(event);
    return event;
  };
  const escapes: EventTarget[] = [];
  const reachedMenu: string[] = [];
  document.addEventListener('keydown', (event) => {
    if (event.key === 'Escape' && event.target) escapes.push(event.target);
  });
  box.addEventListener('keydown', (event) => void reachedMenu.push(event.key));

  return {
    document,
    page,
    menu,
    trigger,
    submenu,
    options,
    press,
    selected,
    select,
    escapes,
    reachedMenu,
  };
}

const text = (element: Element | null | undefined, part: 'Item.Label' | 'Description') =>
  element?.querySelector(`[data-component="ActionList.${part}"]`)?.textContent;

test('adds the "Ignored files" setting right below "Whitespace changes", in its group', () => {
  const { document, page } = open();
  page.syncSettings('hide', () => {});
  assert.equal(document.querySelector('[data-pr-ignore]'), null);

  const menu = openModernSettings(document);
  const groups = menu.children.length;
  page.syncSettings('hide', () => {});
  page.syncSettings('hide', () => {});

  const triggers = menu.querySelectorAll('[data-pr-ignore="trigger"]');
  assert.equal(triggers.length, 1);
  const whitespace = menu.querySelector('[data-telemetry-action$="open_whitespace_menu"]');
  assert.equal(triggers[0]?.previousElementSibling, whitespace);
  assert.equal(triggers[0]?.parentElement, whitespace?.parentElement);
  assert.equal(triggers[0]?.nextElementSibling, null);
  assert.equal(menu.children.length, groups, 'no group or divider is added');
  assert.equal(menu.querySelectorAll('[data-pr-ignore]').length, 1);
});

test('the setting is an item like "Whitespace changes" that names the current choice', () => {
  const { page, menu, trigger, submenu, select } = openSettings();

  assert.equal(trigger.getAttribute('role'), 'menuitem');
  assert.equal(trigger.getAttribute('aria-haspopup'), 'true');
  assert.equal(trigger.getAttribute('aria-expanded'), 'false');
  assert.equal(text(trigger, 'Item.Label'), 'Ignored files');
  assert.equal(text(trigger, 'Description'), 'Always hide');
  assert.ok(trigger.querySelector('.octicon-chevron-right'), 'has the arrow of a submenu');
  assert.equal(submenu(), null, 'the options stay out of the menu until asked for');

  // Looks like GitHub's own item, but is not mistaken for it.
  const sample = menu.querySelector('[data-telemetry-action$="open_whitespace_menu"]') as Element;
  assert.equal(trigger.className, sample.className);
  assert.equal(trigger.hasAttribute('data-telemetry-action'), false);
  assert.equal(trigger.hasAttribute('aria-keyshortcuts'), false);
  assert.equal(text(sample, 'Item.Label'), 'Whitespace changes', 'the sample is left alone');
  for (const element of menu.querySelectorAll('[data-pr-ignore] [id]')) {
    assert.match(element.id, /^pr-ignore-/, 'ids stay unique');
  }
  const label = trigger.querySelector('[data-component="ActionList.Item.Label"]') as Element;
  assert.equal(trigger.getAttribute('aria-labelledby'), label.id);

  page.syncSettings('show-once', select);
  assert.equal(text(trigger, 'Description'), 'Show for this diff only');
});

test('opens a submenu with the options, described like those of "Whitespace changes"', () => {
  const { document, menu, trigger, submenu, options } = openSettings('show');

  trigger.click();
  assert.equal(trigger.getAttribute('aria-expanded'), 'true');
  const list = submenu()?.querySelector('ul[role="menu"]');
  assert.equal(list?.getAttribute('aria-label'), 'Ignored files');
  assert.equal(list?.querySelector('ul')?.getAttribute('aria-label'), 'Ignored files');
  assert.equal(list?.className, menu.className);
  assert.equal(
    submenu()?.closest('[data-component="ActionMenu.Overlay"]'),
    menu.closest('[data-component="ActionMenu.Overlay"]'),
    'inside the box of the menu, so a click on it is not a click outside the menu',
  );
  assert.equal(submenu()?.closest('ul'), null, 'but not inside its list of items');

  assert.deepEqual(
    options().map((option) => [
      option.getAttribute('role'),
      text(option, 'Item.Label'),
      text(option, 'Description'),
      option.getAttribute('aria-checked'),
    ]),
    [
      ['menuitemradio', 'Always hide', 'Hide in all pull requests.', 'false'],
      ['menuitemradio', 'Always show', 'Show in all pull requests.', 'true'],
      ['menuitemradio', 'Show for this diff only', 'Other diffs stay unchanged.', 'false'],
    ],
  );
  for (const option of options()) {
    assert.equal(option.className, trigger.className);
    assert.equal(option.querySelector('.octicon-chevron-right'), null);
    assert.equal(option.hasAttribute('aria-haspopup'), false);
  }
  assert.equal(document.activeElement, options()[0], 'focus moves into the submenu');
  assert.match(submenu()?.style.top ?? '', /^\d+px$/);

  // A second click closes it again.
  trigger.click();
  assert.equal(submenu(), null);
  assert.equal(trigger.getAttribute('aria-expanded'), 'false');
});

test('choosing an option selects it and closes the whole menu', () => {
  const { page, menu, trigger, submenu, options, selected, select, escapes } = openSettings();

  trigger.click();
  options()[2]?.click();
  assert.deepEqual(selected, ['show-once']);
  assert.equal(submenu(), null);
  assert.deepEqual(escapes, [menu], 'GitHub is told to close its menu');

  // The menu shows the new choice when it is still there, or opened again.
  page.syncSettings('show-once', select);
  trigger.click();
  assert.deepEqual(
    options().map((option) => option.getAttribute('aria-checked')),
    ['false', 'false', 'true'],
  );
  page.syncSettings('show', select);
  assert.deepEqual(
    options().map((option) => option.getAttribute('aria-checked')),
    ['false', 'true', 'false'],
  );
});

test('the submenu works with the keyboard, without GitHub acting on the keys as well', () => {
  const { document, trigger, submenu, options, press, selected, escapes, reachedMenu } =
    openSettings();
  const focused = () => options().indexOf(document.activeElement as HTMLElement);

  for (const key of ['Enter', ' ', 'ArrowRight']) {
    trigger.focus();
    const event = press(key);
    assert.ok(submenu(), `${key} opens the submenu`);
    assert.equal(event.defaultPrevented, true);
    assert.equal(focused(), 0);
    press('ArrowLeft');
    assert.equal(submenu(), null, 'the left arrow closes it');
    assert.equal(document.activeElement, trigger);
  }

  trigger.focus();
  press('Enter');
  press('ArrowDown');
  assert.equal(focused(), 1);
  press('ArrowDown');
  press('ArrowDown');
  assert.equal(focused(), 0, 'wraps around');
  press('ArrowUp');
  assert.equal(focused(), 2);
  press('Home');
  assert.equal(focused(), 0);
  press('End');
  assert.equal(focused(), 2);
  press('a');

  const closing = press('Escape');
  assert.equal(submenu(), null, 'Escape closes the submenu');
  assert.equal(document.activeElement, trigger);
  assert.equal(closing.defaultPrevented, true);
  assert.deepEqual(escapes, [], 'but not the menu');
  assert.deepEqual(reachedMenu, [], 'no key went on to the menu');

  press('ArrowRight');
  press('ArrowDown');
  press('Enter');
  assert.deepEqual(selected, ['show']);
  assert.equal(submenu(), null);

  // Tab is left to GitHub, which closes the menu.
  trigger.focus();
  press('Enter');
  reachedMenu.length = 0;
  press('Tab');
  assert.deepEqual(reachedMenu, ['Tab']);
});

test('leaves the submenu of "Whitespace changes" alone', () => {
  const { document, page, menu, trigger } = openSettings();
  const whitespace = openWhitespaceSubmenu(document);
  page.syncSettings('hide', () => {});

  assert.equal(whitespace.querySelector('[data-pr-ignore]'), null);
  assert.equal(menu.querySelectorAll('[data-pr-ignore="trigger"]').length, 1);

  // Nor does our own submenu get the setting a second time.
  trigger.click();
  page.syncSettings('hide', () => {});
  assert.equal(document.querySelectorAll('[data-pr-ignore="trigger"]').length, 1);
});

test('gives the setting a group of its own at the end when GitHub has no submenu', () => {
  const { document, page } = open();
  const menu = openModernSettings(document);
  menu
    .querySelector('[data-telemetry-action$="open_whitespace_menu"]')
    ?.closest('li[role="none"]')
    ?.remove();
  const selected: Mode[] = [];
  page.syncSettings('hide', (mode) => void selected.push(mode));
  page.syncSettings('hide', (mode) => void selected.push(mode));

  assert.equal(menu.querySelectorAll('[data-pr-ignore="trigger"]').length, 1);
  const trigger = menu.querySelector('[data-pr-ignore="trigger"]') as HTMLElement;
  assert.equal(text(trigger, 'Item.Label'), 'Ignored files');
  const group = menu.lastElementChild;
  assert.equal(group?.getAttribute('data-pr-ignore'), 'group');
  assert.equal(group?.className, 'prc-ActionList-Group-lMIPQ');
  assert.equal(group?.previousElementSibling?.getAttribute('data-component'), 'ActionList.Divider');
  assert.equal(trigger.parentElement?.getAttribute('aria-label'), 'Ignored files');
  assert.equal(trigger.parentElement?.parentElement, group);

  trigger.click();
  const options = [...document.querySelectorAll<HTMLElement>('[data-pr-ignore="mode"]')];
  assert.deepEqual(
    options.map((option) => [text(option, 'Item.Label'), option.getAttribute('aria-checked')]),
    [
      ['Always hide', 'true'],
      ['Always show', 'false'],
      ['Show for this diff only', 'false'],
    ],
  );
  options[1]?.click();
  assert.deepEqual(selected, ['show']);
});

test('lets go of a submenu when GitHub closes the menu under it', () => {
  const { document, page, trigger, submenu } = openSettings();
  trigger.click();
  assert.ok(submenu());

  // GitHub renders the menu anew each time it opens.
  const menu = openModernSettings(document);
  page.syncSettings('hide', () => {});
  const again = menu.querySelector('[data-pr-ignore="trigger"]') as HTMLElement;
  assert.equal(document.querySelector('[data-pr-ignore="submenu"]'), null);
  again.click();
  assert.equal(document.querySelectorAll('[data-pr-ignore="submenu"]').length, 1);
});

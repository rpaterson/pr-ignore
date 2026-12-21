import assert from 'node:assert/strict';
import { test } from 'node:test';
import { detectPage } from '../src/pages/index.ts';
import { ModernPage } from '../src/pages/modern.ts';
import { modernPage, openModernSettings } from './pages/modern.ts';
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

test('adds the "Ignored files" setting to the open Diff settings menu', () => {
  const { document, page } = open();
  const selected: string[] = [];
  page.syncSettings('hide', (mode) => selected.push(mode));
  assert.equal(document.querySelector('[data-pr-ignore]'), null);

  const menu = openModernSettings(document);
  page.syncSettings('hide', (mode) => selected.push(mode));
  page.syncSettings('hide', (mode) => selected.push(mode));

  const groups = menu.querySelectorAll('[data-pr-ignore="settings"]');
  assert.equal(groups.length, 1);
  const group = groups[0] as Element;
  assert.equal(group.previousElementSibling?.getAttribute('data-component'), 'ActionList.Divider');
  assert.equal(
    group.querySelector('[data-component="GroupHeadingWrap"]')?.textContent,
    'Ignored files',
  );
  assert.equal(group.querySelector('ul')?.getAttribute('aria-label'), 'Ignored files');

  const items = [...group.querySelectorAll('li[role="menuitemradio"]')];
  assert.deepEqual(
    items.map((item) => [item.textContent?.trim(), item.getAttribute('aria-checked')]),
    [
      ['Always hide', 'true'],
      ['Always show', 'false'],
      ['Show for this diff only', 'false'],
    ],
  );
  // Looks like GitHub's own items, but is not mistaken for them.
  for (const item of items) {
    assert.equal(item.className, 'prc-ActionList-ActionListItem-So4vC');
    assert.equal(item.hasAttribute('data-telemetry-action'), false);
    assert.equal(item.hasAttribute('aria-keyshortcuts'), false);
  }
  assert.equal(group.querySelectorAll('[id]').length, 0);

  let escaped = 0;
  document.addEventListener('keydown', (event) => {
    if (event.key === 'Escape') escaped++;
  });
  (items[2] as HTMLElement).click();
  assert.deepEqual(selected, ['show-once']);
  assert.equal(escaped, 1);

  page.syncSettings('show-once', () => {});
  assert.deepEqual(
    items.map((item) => item.getAttribute('aria-checked')),
    ['false', 'false', 'true'],
  );
});

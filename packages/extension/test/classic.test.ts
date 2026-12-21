import assert from 'node:assert/strict';
import { test } from 'node:test';
import { ClassicPage } from '../src/pages/classic.ts';
import { detectPage } from '../src/pages/index.ts';
import { classicPage } from './pages/classic.ts';
import { digest, type PageFixture } from './pages/shared.ts';

const files = [
  { path: '.prignore' },
  { path: 'docs/guide/intro.md' },
  { path: 'generated/api.ts' },
  { path: 'generated/new-name.ts', previousPath: 'generated/old-name.ts' },
  { path: 'generated/with-comment.ts', comment: true },
  { path: 'generated/with-annotation.ts', annotation: true },
  { path: 'src/main.ts' },
];

function open(fixture: PageFixture = { files }) {
  const { document } = classicPage(fixture).window;
  return { document, page: new ClassicPage(document) };
}

test('is recognized', () => {
  const { document } = open();
  assert.equal(detectPage(document)?.kind, 'classic');
});

test('reads the branch the pull request is merged into', () => {
  assert.equal(open().page.baseBranch(), 'main');
  assert.equal(open({ files, base: 'release/1.x' }).page.baseBranch(), 'release/1.x');
});

test('lists the changed files with their renames, comments and annotations', () => {
  const found = open().page.files();
  assert.deepEqual(
    found.map((file) => file.path),
    files.map((file) => file.path),
  );
  assert.deepEqual(
    found.filter((file) => file.hasMarkers).map((file) => file.path),
    ['generated/with-comment.ts', 'generated/with-annotation.ts'],
  );
  assert.deepEqual(found[3], {
    digest: digest('generated/new-name.ts'),
    path: 'generated/new-name.ts',
    previousPath: 'generated/old-name.ts',
    previousPathUnknown: false,
    hasMarkers: false,
  });
});

test('knows files from the file tree before their diff has loaded', () => {
  const { page } = open({
    files: [
      { path: 'src/main.ts' },
      { path: 'generated/late.ts', notLoaded: true },
      { path: 'generated/moved.ts', previousPath: 'src/moved.ts', notLoaded: true },
    ],
  });
  assert.deepEqual(page.files().slice(1), [
    {
      digest: digest('generated/late.ts'),
      path: 'generated/late.ts',
      previousPath: undefined,
      previousPathUnknown: false,
      hasMarkers: false,
    },
    {
      digest: digest('generated/moved.ts'),
      path: 'generated/moved.ts',
      previousPath: undefined,
      // The tree only says that the file was renamed, not from where.
      previousPathUnknown: true,
      hasMarkers: false,
    },
  ]);
});

test('hides diffs, file tree entries and directories left empty', () => {
  const { page } = open();
  const [hidden] = page.files().filter((file) => file.path === 'generated/api.ts');
  assert.ok(hidden);
  const css = page.hidingCss([hidden]);
  assert.match(css, new RegExp(`:is\\(\\[id="diff-${hidden.digest}"\\]\\) \\{ display: none`));
  assert.match(
    css,
    new RegExp(`file-tree :is\\(\\[id="file-tree-item-diff-${hidden.digest}"\\]\\)`),
  );
  assert.match(css, /li\[data-tree-entry-type="directory"\]:has\(.*\):not\(:has\(/);
  assert.equal(page.hidingCss([]), '');
});

test('puts the notice above the diffs, once', () => {
  const { document, page } = open();
  const notice = document.createElement('div');
  page.placeNotice(notice);
  page.placeNotice(notice);
  assert.equal(document.querySelector('#files')?.firstElementChild, notice);
});

test('offers a place for the label next to the name of a file', () => {
  const { document, page } = open();
  const [file] = page.files().filter((each) => each.path === 'src/main.ts');
  assert.ok(file);
  const slot = page.labelSlot(file);
  assert.ok(slot);
  const label = document.createElement('span');
  slot.parent.insertBefore(label, slot.before);
  assert.equal(label.previousElementSibling?.className, 'Truncate');
  assert.equal(label.parentElement?.className.includes('file-info'), true);
});

test('adds the "Ignored files" setting to both Diff settings menus', () => {
  const { document, page } = open();
  const selected: string[] = [];
  page.syncSettings('hide', (mode) => selected.push(mode));
  page.syncSettings('hide', (mode) => selected.push(mode));

  const sections = document.querySelectorAll('[data-pr-ignore="settings"]');
  assert.equal(sections.length, 2);
  for (const section of sections) {
    assert.equal(section.querySelector('h5')?.textContent, 'Ignored files');
    assert.deepEqual(
      [...section.querySelectorAll('label')].map((label) => label.textContent?.trim()),
      ['Always hide', 'Always show', 'Show for this diff only'],
    );
    assert.equal(section.querySelector<HTMLInputElement>('input:checked')?.value, 'hide');
    assert.equal(section.previousElementSibling?.localName, 'form');
  }

  const option = sections[0]?.querySelector<HTMLInputElement>('input[value="show-once"]');
  option?.click();
  assert.deepEqual(selected, ['show-once']);

  page.syncSettings('show', () => {});
  assert.deepEqual(
    [...document.querySelectorAll<HTMLInputElement>('[data-pr-ignore] input:checked')].map(
      (input) => input.value,
    ),
    ['show', 'show'],
  );
});

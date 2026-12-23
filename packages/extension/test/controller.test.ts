import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { JSDOM } from 'jsdom';
import { Controller } from '../src/controller.ts';
import type { GitHubSession } from '../src/session.ts';
import { Settings } from '../src/settings.ts';
import { classicPage } from './pages/classic.ts';
import { modernPage, openModernSettings } from './pages/modern.ts';
import { digest } from './pages/shared.ts';

const files = [
  { path: '.prignore' },
  { path: 'generated/api.ts' },
  { path: 'generated/new-name.ts', previousPath: 'generated/old-name.ts' },
  { path: 'generated/util.ts', previousPath: 'src/util.ts' },
  { path: 'generated/with-comment.ts', comment: true },
  { path: 'src/main.ts' },
];

/** A repository whose target branch ignores `generated/`. */
function repository(prIgnore: string | Error = 'generated/\n') {
  return {
    branchCommit: async () => 'c1',
    listPaths: async () => ['.prignore', 'src/main.ts'],
    readFile: async () => {
      if (prIgnore instanceof Error) throw prIgnore;
      return prIgnore;
    },
  } as unknown as GitHubSession;
}

function memory() {
  const items = new Map<string, string>();
  return {
    getItem: (key: string) => items.get(key) ?? null,
    setItem: (key: string, value: string) => void items.set(key, value),
    removeItem: (key: string) => void items.delete(key),
  };
}

async function start(dom: JSDOM, session = repository()) {
  const { document, location } = dom.window;
  const saved: Record<string, unknown> = {};
  const settings = new Settings(
    { get: async () => saved, set: async (items) => void Object.assign(saved, items) },
    memory(),
  );
  const controller = new Controller({ document, location, session, settings });
  await controller.update();
  return { document, controller, settings, window: dom.window };
}

/** Lets the timers and promises of the controller run. */
const settle = () => new Promise((resolve) => setTimeout(resolve, 120));

const hidingCss = (document: Document) =>
  document.querySelector('style[data-pr-ignore="hiding"]')?.textContent ?? '';
const hides = (document: Document, path: string) =>
  hidingCss(document).includes(`[id="diff-${digest(path)}"]`);
const notice = (document: Document) =>
  document.querySelector('[data-pr-ignore="notice"]')?.textContent ?? undefined;
const labelled = (document: Document) =>
  [...document.querySelectorAll('[data-pr-ignore="label"]')].map(
    (label) => label.closest('[id^="diff-"]')?.id,
  );

for (const [kind, build] of [
  ['classic', classicPage],
  ['new', modernPage],
] as const) {
  test(`${kind} page: hides the files that match .prignore of the target branch`, async () => {
    const { document } = await start(build({ files }));

    assert.equal(hides(document, 'generated/api.ts'), true);
    assert.equal(hides(document, 'generated/new-name.ts'), true);
    // Renamed out of a directory that needs review.
    assert.equal(hides(document, 'generated/util.ts'), false);
    assert.equal(hides(document, 'generated/with-comment.ts'), false);
    assert.equal(hides(document, 'src/main.ts'), false);
    assert.equal(hides(document, '.prignore'), false);

    assert.equal(notice(document), '2 files hidden by .prignoreShow');
    assert.equal(document.documentElement.getAttribute('data-pr-ignore-hidden'), '2');
    // The ignored file that stays visible because of its comment says why it is there.
    assert.deepEqual(labelled(document), [`diff-${digest('generated/with-comment.ts')}`]);
  });

  test(`${kind} page: shows and hides the files of this pull request on request`, async () => {
    const { document, settings } = await start(build({ files }));
    const button = () => document.querySelector<HTMLElement>('[data-pr-ignore="notice"] button');

    button()?.click();
    await settle();
    assert.equal(hidingCss(document), '');
    assert.equal(notice(document), 'Showing 3 files ignored by .prignoreHide');
    assert.equal(labelled(document).length, 3);
    assert.equal(settings.mode('octo/demo#7'), 'show-once');
    assert.equal(settings.mode('octo/demo#8'), 'hide');

    button()?.click();
    await settle();
    assert.equal(hides(document, 'generated/api.ts'), true);
    assert.equal(notice(document), '2 files hidden by .prignoreShow');
    assert.equal(labelled(document).length, 1);
  });

  test(`${kind} page: says so when .prignore cannot be read, and hides nothing`, async (t) => {
    t.mock.method(console, 'warn', () => {});
    const { document } = await start(build({ files }), repository(new Error('offline')));
    assert.equal(hidingCss(document), '');
    assert.match(notice(document) ?? '', /could not read the \.prignore files of main/);
    assert.equal(
      document.querySelector('[data-pr-ignore="notice"] button')?.textContent,
      'Try again',
    );
  });

  test(`${kind} page: keeps the file the address points to visible`, async () => {
    const dom = build({ files });
    dom.window.location.hash = `#diff-${digest('generated/api.ts')}R3`;
    const { document } = await start(dom);
    assert.equal(hides(document, 'generated/api.ts'), false);
    assert.equal(hides(document, 'generated/new-name.ts'), true);
    assert.equal(notice(document), '1 file hidden by .prignoreShow');
  });

  test(`${kind} page: shows a file again once a comment appears on it`, async () => {
    const { document, controller } = await start(build({ files }));
    controller.start();
    const row = document.createElement('tr');
    row.className = 'inline-comments js-inline-comments-container';
    row.innerHTML = '<td><div data-inline-markers="true"></div></td>';
    document
      .getElementById(`diff-${digest('generated/api.ts')}`)
      ?.querySelector('tbody')
      ?.append(row);
    await settle();
    assert.equal(hides(document, 'generated/api.ts'), false);
    assert.equal(notice(document), '1 file hidden by .prignoreShow');
  });

  test(`${kind} page: cleans up when the tab turns into another page`, async () => {
    const dom = build({ files });
    const { document, controller } = await start(dom);
    dom.reconfigure({ url: 'https://github.com/octo/demo/pull/7' });
    await controller.update();
    assert.equal(document.querySelectorAll('[data-pr-ignore]').length, 0);
    assert.equal(document.documentElement.hasAttribute('data-pr-ignore-hidden'), false);
  });
}

test('classic page: applies the setting chosen in the Diff settings menu', async () => {
  const { document, settings } = await start(classicPage({ files }));
  document.querySelector<HTMLElement>('[data-pr-ignore="settings"] input[value="show"]')?.click();
  await settle();
  assert.equal(settings.mode('octo/other#1'), 'show');
  assert.equal(hidingCss(document), '');
  // Nothing is hidden for good, so there is nothing to announce.
  assert.equal(notice(document), undefined);
  assert.equal(labelled(document).length, 3);
});

test('new page: applies the setting chosen in the Diff settings menu', async () => {
  const { document, controller, settings } = await start(modernPage({ files }));
  controller.start();
  const menu = openModernSettings(document);
  await settle();
  const trigger = menu.querySelector<HTMLElement>('[data-pr-ignore="trigger"]');
  const description = () =>
    trigger?.querySelector('[data-component="ActionList.Description"]')?.textContent;
  assert.equal(description(), 'Always hide');

  trigger?.click();
  await settle();
  const items = document.querySelectorAll<HTMLElement>('[data-pr-ignore="mode"]');
  assert.equal(items.length, 3);

  items[1]?.click();
  await settle();
  assert.equal(settings.mode('octo/other#1'), 'show');
  assert.equal(hidingCss(document), '');
  assert.equal(description(), 'Always show');
});

test('new page: waits for React before adding to the page, but hides right away', async () => {
  const dom = modernPage({ files, hydrated: false });
  const { document } = await start(dom);
  assert.equal(hides(document, 'generated/api.ts'), true);
  assert.equal(notice(document), undefined);
  assert.deepEqual(labelled(document), []);

  document.querySelector('react-app')?.classList.add('loaded');
  await new Promise((resolve) => setTimeout(resolve, 400));
  assert.equal(notice(document), '2 files hidden by .prignoreShow');
  assert.equal(labelled(document).length, 1);
});

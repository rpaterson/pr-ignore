/**
 * Takes the screenshots shown in the README, with a red ellipse around each part that PR
 * Ignore adds to the page. They are written to e2e/screenshots, from where the ones to publish
 * are copied to docs/screenshots.
 */
import { mkdir } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { FilesChanged } from '../src/files-changed.ts';
import { MIXED, PUBLIC_REPOSITORY } from '../src/fixtures.ts';
import { around, type Box, boxes, boxesInSight, circle } from '../src/markup.ts';
import { expect, requireServiceUser, signedInTest, test } from '../src/test.ts';

const DIRECTORY = fileURLToPath(new URL('../screenshots/', import.meta.url));

const WINDOW: Box = { x: 0, y: 0, width: 1280, height: 860 };
const size = {
  viewport: { width: WINDOW.width, height: WINDOW.height },
  deviceScaleFactor: 2,
};

/** Room for an ellipse around something at the edge of a picture. */
const EDGE = 16;

/**
 * Takes a picture of `view`, with ellipses around the notice, the "Ignored" labels in sight
 * and `parts`.
 */
async function screenshot(files: FilesChanged, name: string, view: Box, parts: Box[] = []) {
  const { page } = files;
  await mkdir(DIRECTORY, { recursive: true });
  // Leave tooltips and hover styles behind.
  await page.mouse.move(0, 0);

  const inside = {
    x: view.x + EDGE,
    y: view.y + EDGE,
    width: view.width - 2 * EDGE,
    height: view.height - 2 * EDGE,
  };
  // What the notice says, not the whole bar it is in, and only when no menu is in front of it.
  const said = files.notice.locator(':scope > *');
  const readable = await boxesInSight(said, inside);
  await circle(page, [
    ...(readable.length === (await said.count()) ? [around(readable)] : []),
    ...parts,
    ...(await boxesInSight(page.locator('[data-pr-ignore="label"]'), inside)),
  ]);

  // Menus fade in: take the picture of how they end up.
  await page.screenshot({ path: `${DIRECTORY}${name}.png`, animations: 'disabled', clip: view });
}

/** The same pictures of either page. */
function screenshots(run: typeof test, kind: FilesChanged['kind']) {
  run.use(size);

  run('Diff settings menu', async ({ page }) => {
    const files = new FilesChanged(page, kind);
    await files.open(PUBLIC_REPOSITORY, MIXED.number);
    await expect(files.notice).toBeVisible();
    await files.openSettings();
    await expect(files.options()).toHaveCount(3);

    const setting =
      kind === 'new'
        ? // The words and the arrow of the item, which has room to spare around them, and
          // the submenu it opens.
          files.setting
            .locator(
              ['Item.Label', 'Description', 'TrailingVisual']
                .map((part) => `[data-component="ActionList.${part}"]`)
                .join(', '),
            )
            .or(files.submenu)
        : page.locator('[data-pr-ignore="settings"]:visible');
    await screenshot(files, `${kind}-settings`, { x: 0, y: 150, width: 1280, height: 690 }, [
      around(await boxes(setting)),
    ]);
  });

  run('ignored files shown', async ({ page }) => {
    const files = new FilesChanged(page, kind);
    await files.open(PUBLIC_REPOSITORY, MIXED.number);
    await files.notice.getByRole('button', { name: 'Show' }).click();
    await expect(files.notice).toContainText('Showing 10 files');
    await expect(files.label('docs/guide/intro.md')).toBeVisible();
    await screenshot(files, `${kind}-shown`, WINDOW);
  });
}

test.describe('screenshots of the classic page', () => {
  screenshots(test, 'classic');
});

signedInTest.describe('screenshots of the new page', () => {
  requireServiceUser();
  screenshots(signedInTest, 'new');
});

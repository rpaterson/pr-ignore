/**
 * Takes the screenshots shown in the README. They are written to e2e/screenshots, from where
 * the ones to publish are copied to docs/screenshots.
 */
import { mkdir } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import type { Page } from '@playwright/test';
import { FilesChanged } from '../src/files-changed.ts';
import { MIXED, PUBLIC_REPOSITORY } from '../src/fixtures.ts';
import { expect, requireServiceUser, signedInTest, test } from '../src/test.ts';

const DIRECTORY = fileURLToPath(new URL('../screenshots/', import.meta.url));

const size = { viewport: { width: 1280, height: 860 }, deviceScaleFactor: 2 };

async function screenshot(
  page: Page,
  name: string,
  clip?: { x: number; y: number; width: number; height: number },
) {
  await mkdir(DIRECTORY, { recursive: true });
  // Leave tooltips and hover styles behind.
  await page.mouse.move(0, 0);
  // Menus fade in: take the picture of how they end up.
  await page.screenshot({
    path: `${DIRECTORY}${name}.png`,
    animations: 'disabled',
    ...(clip ? { clip } : {}),
  });
}

/** The same pictures of either page. */
function screenshots(run: typeof test, kind: FilesChanged['kind']) {
  run.use(size);

  run('hidden files', async ({ page }) => {
    const files = new FilesChanged(page, kind);
    await files.open(PUBLIC_REPOSITORY, MIXED.number);
    await expect(files.notice).toBeVisible();
    await screenshot(page, `${kind}-hidden`);
  });

  run('Diff settings menu', async ({ page }) => {
    const files = new FilesChanged(page, kind);
    await files.open(PUBLIC_REPOSITORY, MIXED.number);
    await expect(files.notice).toBeVisible();
    await files.openSettings();
    await expect(files.options()).toHaveCount(3);
    await screenshot(page, `${kind}-settings`, { x: 0, y: 150, width: 1280, height: 690 });
  });

  run('ignored files shown', async ({ page }) => {
    const files = new FilesChanged(page, kind);
    await files.open(PUBLIC_REPOSITORY, MIXED.number);
    await files.notice.getByRole('button', { name: 'Show' }).click();
    await expect(files.notice).toContainText('Showing 10 files');
    await expect(files.label('docs/guide/intro.md')).toBeVisible();
    await screenshot(page, `${kind}-shown`);
  });
}

test.describe('screenshots of the classic page', () => {
  screenshots(test, 'classic');
});

signedInTest.describe('screenshots of the new page', () => {
  requireServiceUser();
  screenshots(signedInTest, 'new');
});

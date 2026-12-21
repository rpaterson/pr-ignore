import { FilesChanged } from './files-changed.ts';
import { digest, MIXED, ONLY_IGNORED as ONLY, PUBLIC_REPOSITORY } from './fixtures.ts';
import { type test as anonymousTest, expect } from './test.ts';

const ALL = [...MIXED.hidden, ...MIXED.ignoredButShown, ...MIXED.reviewable];
const NOT_HIDDEN = [...MIXED.ignoredButShown, ...MIXED.reviewable];
const IGNORED = [...MIXED.hidden, ...MIXED.ignoredButShown];

/**
 * What PR Ignore has to do on a "Files changed" page. The same expectations hold for the
 * classic page and the new one, so both run this suite.
 */
export function filesChangedSuite(test: typeof anonymousTest, kind: FilesChanged['kind']) {
  const repository = PUBLIC_REPOSITORY;

  test('hides the files that match .prignore of the target branch', async ({ page }) => {
    const files = new FilesChanged(page, kind);
    await files.open(repository, MIXED.number);

    await files.expectShown(ALL, NOT_HIDDEN);
    await expect(files.notice).toContainText('8 files hidden by .prignore');
    for (const directory of MIXED.emptyDirectories) {
      await expect(files.treeDirectory(directory), directory).toBeHidden();
    }
    await expect(files.treeDirectory('docs/security')).toBeVisible();
  });

  test('labels ignored files that stay visible for their comments and annotations', async ({
    page,
  }) => {
    const files = new FilesChanged(page, kind);
    await files.open(repository, MIXED.number);

    for (const path of MIXED.ignoredButShown) {
      await expect(files.label(path), path).toHaveText('Ignored');
    }
    await expect(page.locator('[data-pr-ignore="label"]')).toHaveCount(2);
  });

  test('shows and hides the ignored files of a pull request from the notice', async ({ page }) => {
    const files = new FilesChanged(page, kind);
    await files.open(repository, MIXED.number);

    await files.notice.getByRole('button', { name: 'Show' }).click();
    await files.expectShown(ALL, ALL);
    await expect(files.notice).toContainText('Showing 10 files ignored by .prignore');
    for (const path of IGNORED) await expect(files.label(path), path).toBeVisible();
    for (const path of MIXED.reviewable) await expect(files.label(path), path).toHaveCount(0);

    await files.notice.getByRole('button', { name: 'Hide' }).click();
    await files.expectShown(ALL, NOT_HIDDEN);
    await expect(files.notice).toContainText('8 files hidden by .prignore');
  });

  test('offers the "Ignored files" setting in the Diff settings menu', async ({ page }) => {
    const files = new FilesChanged(page, kind);
    await files.open(repository, MIXED.number);

    await files.openSettings();
    await expect(files.optionNames()).toHaveText([
      'Always hide',
      'Always show',
      'Show for this diff only',
    ]);
    await expect(files.selectedOption()).toHaveText('Always hide');
  });

  test('"Always show" applies to every pull request and is remembered', async ({ page }) => {
    const files = new FilesChanged(page, kind);
    await files.open(repository, MIXED.number);

    await files.choose('Always show');
    await files.expectShown(ALL, ALL);
    await expect(files.notice).toHaveCount(0);
    await expect(page.locator('[data-pr-ignore="label"]')).toHaveCount(10);

    await files.open(repository, ONLY.number);
    await files.expectShown(ONLY.hidden, ONLY.hidden);
    await files.openSettings();
    await expect(files.selectedOption()).toHaveText('Always show');
    await files.closeSettings();

    await files.choose('Always hide');
    await files.expectShown(ONLY.hidden, []);
    await expect(files.notice).toContainText('2 files hidden by .prignore');
  });

  test('"Show for this diff only" leaves other pull requests alone', async ({ page }) => {
    const files = new FilesChanged(page, kind);
    await files.open(repository, MIXED.number);

    await files.choose('Show for this diff only');
    await files.expectShown(ALL, ALL);
    await expect(files.notice).toContainText('Showing 10 files ignored by .prignore');

    await files.open(repository, ONLY.number);
    await files.expectShown(ONLY.hidden, []);

    // The choice lasts for the tab.
    await files.open(repository, MIXED.number);
    await files.expectShown(ALL, ALL);
    await files.openSettings();
    await expect(files.selectedOption()).toHaveText('Show for this diff only');
  });

  test('hides every file of a pull request that only touches ignored files', async ({ page }) => {
    const files = new FilesChanged(page, kind);
    await files.open(repository, ONLY.number);

    await files.expectShown(ONLY.hidden, []);
    await expect(files.notice).toContainText('2 files hidden by .prignore');
  });

  test('keeps a file visible when the address points to it', async ({ page }) => {
    const files = new FilesChanged(page, kind);
    const target = 'deps.lock';
    await files.open(repository, MIXED.number, `#diff-${digest(target)}`);

    await files.expectShown(ALL, [...NOT_HIDDEN, target]);
    await expect(files.label(target)).toBeVisible();
    await expect(files.notice).toContainText('7 files hidden by .prignore');
  });

  test('applies when the tab is opened from the conversation', async ({ page }) => {
    const files = new FilesChanged(page, kind);
    await page.goto(`https://github.com/${repository}/pull/${MIXED.number}`);
    // Nothing of PR Ignore is on pages without a diff.
    await expect(page.locator('[data-pr-ignore]')).toHaveCount(0);

    const tab = page
      .locator(`a[href$="/pull/${MIXED.number}/files"], a[href$="/pull/${MIXED.number}/changes"]`)
      .first();
    // GitHub ignores a click on the tab until its scripts have taken over the page.
    await expect(async () => {
      await tab.click();
      await expect(page).toHaveURL(/\/(files|changes)$/, { timeout: 2_000 });
    }).toPass();
    await files.applied();
    await files.expectShown(ALL, NOT_HIDDEN);
    await expect(files.notice).toContainText('8 files hidden by .prignore');
  });
}

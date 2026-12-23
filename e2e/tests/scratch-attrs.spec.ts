/**
 * Temporary, scratch branch only: records how GitHub's new "Files changed" page shows files
 * marked `linguist-generated`, in a browser without PR Ignore.
 */
import { chromium } from '@playwright/test';
import { digest, PUBLIC_REPOSITORY } from '../src/fixtures.ts';
import { expect, requireServiceUser, signedInTest } from '../src/test.ts';

const test = signedInTest.extend({
  context: async ({ session, viewport }, use) => {
    const context = await chromium.launchPersistentContext('', { channel: 'chromium', viewport });
    await context.addCookies(session);
    await use(context);
    await context.close();
  },
});

const PULL_REQUESTS = [
  { number: 10, files: ['.gitattributes', 'control/c.txt', 'generated/out.txt', 'plain/a.txt'] },
  { number: 11, files: ['.gitattributes', 'control/c.txt', 'generated/out.txt'] },
  { number: 12, files: ['control/c.txt', 'late/out.txt'] },
];

test.describe('linguist-generated on the new page, signed in, without PR Ignore', () => {
  requireServiceUser();

  for (const { number, files } of PULL_REQUESTS) {
    test(`pull request ${number}`, async ({ page }) => {
      await page.goto(`https://github.com/${PUBLIC_REPOSITORY}/pull/${number}/files`);
      await expect(page.locator('[data-testid="progressive-diffs-list"]')).toBeAttached();
      await expect(page.locator('html[data-pr-ignore-hidden]')).toHaveCount(0);
      for (const path of files) {
        const diff = page.locator(`[id="diff-${digest(path)}"]`);
        await expect(diff).toBeAttached();
        await diff.scrollIntoViewIfNeeded();
        await page.waitForTimeout(1500);
        const seen = await diff.evaluate((element) => ({
          text: (element as HTMLElement).innerText.replace(/\s+/g, ' ').trim().slice(0, 400),
          rows: element.querySelectorAll('tr').length,
          buttons: [...element.querySelectorAll('button')]
            .map((button) => (button.textContent ?? '').trim())
            .filter((label) => /load|generated|diff/i.test(label)),
        }));
        console.log(`ATTRS ${JSON.stringify({ number, path, ...seen })}`);
      }
      const tree = await page
        .locator('#pr-file-tree')
        .evaluate((element) => (element as HTMLElement).innerText.replace(/\s+/g, ' ').trim());
      console.log(`ATTRS ${JSON.stringify({ number, tree })}`);
      await page.screenshot({ path: `screenshots/scratch-attrs-${number}.png`, fullPage: true });
    });
  }
});

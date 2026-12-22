/**
 * PR Ignore on the new "Files changed" page, which GitHub serves to signed-in users. These
 * tests sign in as a service user and only run where its credentials are available.
 */
import type { Locator } from '@playwright/test';
import { FilesChanged } from '../src/files-changed.ts';
import { MIXED, PRIVATE_REPOSITORY, PUBLIC_REPOSITORY } from '../src/fixtures.ts';
import { filesChangedSuite } from '../src/suite.ts';
import { expect, requireServiceUser, signedInTest as test } from '../src/test.ts';

test.describe('new page, signed in', () => {
  requireServiceUser();

  filesChangedSuite(test, 'new');

  test('"Ignored files" is a submenu like GitHub\'s "Whitespace changes"', async ({ page }) => {
    const files = new FilesChanged(page, 'new');
    await files.open(PUBLIC_REPOSITORY, MIXED.number);
    const box = (locator: Locator) =>
      locator.evaluate((element) => {
        const style = getComputedStyle(element);
        return [style.backgroundColor, style.borderRadius, style.boxShadow, style.minWidth];
      });

    // What GitHub's own submenu looks like, to compare with.
    await files.openMenu();
    const whitespace = page.getByRole('menuitem', { name: /Whitespace changes/ });
    await whitespace.click();
    const overlays = page.locator('[data-component="ActionMenu.Overlay"]');
    await expect(overlays).toHaveCount(2);
    const theirs = overlays.last();
    await expect(theirs.getByRole('menuitemradio')).toHaveCount(3);
    const look = await box(theirs);
    const weight = (label: Locator) =>
      label.evaluate((element) => getComputedStyle(element).fontWeight);
    const bold = await weight(theirs.locator('[data-component="ActionList.Item.Label"]').first());
    // GitHub's submenu is left alone.
    await expect(theirs.locator('[data-pr-ignore]')).toHaveCount(0);
    await page.keyboard.press('Escape');
    await expect(overlays).toHaveCount(1);

    // The item sits right below "Whitespace changes", in the same group, and the arrow keys
    // reach it like GitHub's own items.
    expect(
      await files.setting.evaluate((element) => [
        element.previousElementSibling?.getAttribute('data-telemetry-action'),
        element.parentElement?.getAttribute('aria-label'),
      ]),
    ).toEqual(['pull_requests.diff_settings.open_whitespace_menu', 'Whitespace changes']);
    await expect(whitespace).toBeFocused();
    await page.keyboard.press('ArrowDown');
    await expect(files.setting).toBeFocused();
    await page.keyboard.press('ArrowDown');
    await expect(files.setting).not.toBeFocused();
    await page.keyboard.press('ArrowUp');
    await expect(files.setting).toBeFocused();

    // The item names the setting and the current choice, and does not show the options.
    await expect(files.setting).toHaveAccessibleName('Ignored files');
    await expect(files.setting).toContainText('Always hide');
    await expect(files.setting).toHaveAttribute('aria-expanded', 'false');
    await expect(files.submenu).toBeHidden();

    // A click opens the options in a box like GitHub's, below the item.
    await files.setting.click();
    await expect(files.optionNames()).toHaveText([
      'Always hide',
      'Always show',
      'Show for this diff only',
    ]);
    await expect(files.options().nth(2)).toContainText('Other diffs stay unchanged.');
    await expect(files.selectedOption()).toHaveText('Always hide');
    await expect(files.options().first()).toBeFocused();
    expect(await box(files.submenu)).toEqual(look);
    // It opens right below the item, in line with the left edge of the menu.
    const [above, item, menu, submenu] = [
      await whitespace.boundingBox(),
      await files.setting.boundingBox(),
      await overlays.first().boundingBox(),
      await files.submenu.boundingBox(),
    ];
    if (!above || !item || !menu || !submenu) throw new Error('The submenu is not on the page.');
    expect(Math.abs(item.y - (above.y + above.height))).toBeLessThanOrEqual(2);
    expect(item.height).toBe(above.height);
    const gap = submenu.y - (item.y + item.height);
    expect(gap).toBeGreaterThanOrEqual(0);
    expect(gap).toBeLessThanOrEqual(8);
    expect(Math.abs(submenu.x - menu.x)).toBeLessThanOrEqual(1);
    expect(await weight(files.optionNames().first())).toBe(bold);

    // Escape and the left arrow close the submenu only; the keyboard opens and walks it.
    await page.keyboard.press('Escape');
    await expect(files.submenu).toBeHidden();
    await expect(files.setting).toBeFocused();
    await page.keyboard.press('ArrowRight');
    await expect(files.options().first()).toBeFocused();
    await page.keyboard.press('ArrowDown');
    await expect(files.options().nth(1)).toBeFocused();
    await page.keyboard.press('ArrowLeft');
    await expect(files.submenu).toBeHidden();
    await expect(files.setting).toBeVisible();

    // Choosing an option closes the whole menu and applies the choice.
    await page.keyboard.press('Enter');
    await page.keyboard.press('ArrowDown');
    await expect(files.options().nth(1)).toBeFocused();
    await page.keyboard.press('Enter');
    await expect(files.setting).toBeHidden();
    await expect(files.notice).toHaveCount(0);
    await files.expectShown(MIXED.hidden, MIXED.hidden);

    await files.openMenu();
    await expect(files.setting).toContainText('Always show');
  });

  test('reads .prignore of a private repository with the session of the user', async ({ page }) => {
    const files = new FilesChanged(page, 'new');
    await files.open(PRIVATE_REPOSITORY, MIXED.number);

    // Leaves out the files that are kept visible for what is on them: the private pull
    // request has no check annotation.
    await files.expectShown([...MIXED.hidden, ...MIXED.reviewable], MIXED.reviewable);
    await expect(files.notice).toContainText(/\d+ files hidden by \.prignore/);
  });
});

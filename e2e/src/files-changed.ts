import { expect, type Locator, type Page } from '@playwright/test';
import { digest } from './fixtures.ts';

export type Mode = 'Always hide' | 'Always show' | 'Show for this diff only';

/** The "Files changed" tab of a pull request, on either of GitHub's two pages. */
export class FilesChanged {
  readonly page: Page;
  /** The classic page for visitors, the new page for signed-in users. */
  readonly kind: 'classic' | 'new';
  /** The notice PR Ignore puts above the diffs. */
  readonly notice: Locator;

  constructor(page: Page, kind: 'classic' | 'new') {
    this.page = page;
    this.kind = kind;
    this.notice = page.locator('[data-pr-ignore="notice"]');
  }

  async open(repository: string, number: number, hash = '') {
    await this.page.goto(`https://github.com/${repository}/pull/${number}/files${hash}`);
    await this.applied();
  }

  /** Waits until PR Ignore has gone over the page. */
  async applied() {
    await expect(this.page.locator('html[data-pr-ignore-hidden]')).toBeAttached();
    const marker = this.kind === 'new' ? '[data-testid="progressive-diffs-list"]' : '#files';
    await expect(this.page.locator(marker), `GitHub served the ${this.kind} page`).toBeAttached();
    await this.dismissCallouts();
  }

  /**
   * GitHub announces new features to a user in callouts that cover part of the page until
   * they are dismissed. Dismissing one is remembered for the user.
   */
  async dismissCallouts() {
    const dismiss = this.page
      .locator('[data-component="Popover"]')
      .getByRole('button', { name: 'Dismiss' });
    if (await dismiss.isVisible()) await dismiss.click();
  }

  /** The diff of a file. */
  diff(path: string): Locator {
    return this.page.locator(`[id="diff-${digest(path)}"]`);
  }

  /** The "Ignored" label on the diff of a file. */
  label(path: string): Locator {
    return this.diff(path).locator('[data-pr-ignore="label"]');
  }

  /** The entry of a file in the file tree. */
  treeFile(path: string): Locator {
    return this.kind === 'new'
      ? this.page.locator(`#pr-file-tree a[href="#diff-${digest(path)}"]`)
      : this.page.locator(`file-tree [id="file-tree-item-diff-${digest(path)}"]`);
  }

  /** The entry of a directory in the file tree. */
  treeDirectory(path: string): Locator {
    if (this.kind === 'new') {
      return this.page.locator(`#pr-file-tree li[role="treeitem"][id="${path}"] > div`);
    }
    const name = path.slice(path.lastIndexOf('/') + 1);
    return this.page
      .locator('file-tree li[data-tree-entry-type="directory"] > button')
      .filter({ hasText: new RegExp(`^\\s*${name}\\s*$`) });
  }

  /** Which of `paths` have their diff on display, in the order given. */
  async shown(paths: readonly string[]): Promise<string[]> {
    const ids = paths.map((path) => `diff-${digest(path)}`);
    const displayed = await this.page.evaluate(
      (candidates) =>
        candidates.map((id) => (document.getElementById(id)?.getClientRects().length ?? 0) > 0),
      ids,
    );
    return paths.filter((_, index) => displayed[index]);
  }

  /** Expects exactly `shown` out of `all` to be on display, as diffs and in the file tree. */
  async expectShown(all: readonly string[], shown: readonly string[]) {
    const expected = all.filter((path) => shown.includes(path));
    await expect.poll(() => this.shown(all), 'diffs on display').toEqual(expected);
    for (const path of all) {
      const entry = this.treeFile(path);
      if (shown.includes(path)) await expect(entry, `tree entry of ${path}`).toBeVisible();
      else await expect(entry, `tree entry of ${path}`).toBeHidden();
    }
  }

  /** Opens the Diff settings menu, unless it is open. */
  async openSettings() {
    const button =
      this.kind === 'new'
        ? this.page.locator('button[data-telemetry-action="pull_requests.diff_settings.open_menu"]')
        : this.page.locator('summary:has(svg[aria-label="Diff settings"]):visible');
    // The toolbar can still move while the page settles, so a click may miss the button.
    await expect(async () => {
      if (!(await this.options().first().isVisible())) await button.click();
      await expect(this.options()).toHaveCount(3, { timeout: 2_000 });
    }).toPass();
  }

  /** Closes the Diff settings menu, unless it is closed. */
  async closeSettings() {
    if (!(await this.options().first().isVisible())) return;
    if (this.kind === 'new') await this.page.keyboard.press('Escape');
    else await this.page.locator('summary:has(svg[aria-label="Diff settings"]):visible').click();
    await expect(this.options()).toHaveCount(0);
  }

  /** The options of the "Ignored files" setting; the Diff settings menu has to be open. */
  options(): Locator {
    return this.kind === 'new'
      ? this.page.getByRole('group', { name: 'Ignored files' }).getByRole('menuitemradio')
      : this.page.locator('[data-pr-ignore="settings"]:visible label');
  }

  /** The selected option of the "Ignored files" setting. */
  selectedOption(): Locator {
    return this.kind === 'new'
      ? this.page.getByRole('group', { name: 'Ignored files' }).locator('[aria-checked="true"]')
      : this.page.locator('[data-pr-ignore="settings"]:visible label:has(input:checked)');
  }

  /** Opens the Diff settings menu and chooses an option of the "Ignored files" setting. */
  async choose(mode: Mode) {
    await this.openSettings();
    await this.options().filter({ hasText: mode }).click();
    // Choosing closes the menu, like GitHub's own settings do.
    await expect(this.options()).toHaveCount(0);
  }
}

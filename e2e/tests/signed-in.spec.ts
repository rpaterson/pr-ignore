/**
 * PR Ignore on the new "Files changed" page, which GitHub serves to signed-in users. These
 * tests sign in as a service user and only run where its credentials are available.
 */
import { FilesChanged } from '../src/files-changed.ts';
import { MIXED, PRIVATE_REPOSITORY } from '../src/fixtures.ts';
import { filesChangedSuite } from '../src/suite.ts';
import { expect, requireServiceUser, signedInTest as test } from '../src/test.ts';

test.describe('new page, signed in', () => {
  requireServiceUser();

  filesChangedSuite(test, 'new');

  test('reads .prignore of a private repository with the session of the user', async ({ page }) => {
    const files = new FilesChanged(page, 'new');
    await files.open(PRIVATE_REPOSITORY, MIXED.number);

    const all = [...MIXED.hidden, ...MIXED.ignoredButShown, ...MIXED.reviewable];
    // The private pull request has no review comment and no check annotation.
    await files.expectShown(all, MIXED.reviewable);
    await expect(files.notice).toContainText('10 files hidden by .prignore');
  });
});

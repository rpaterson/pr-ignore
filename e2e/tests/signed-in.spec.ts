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

    // Leaves out the files that are kept visible for what is on them: the private pull
    // request has no check annotation.
    await files.expectShown([...MIXED.hidden, ...MIXED.reviewable], MIXED.reviewable);
    await expect(files.notice).toContainText(/\d+ files hidden by \.prignore/);
  });
});

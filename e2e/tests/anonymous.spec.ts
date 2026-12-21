/**
 * PR Ignore on the classic "Files changed" page, which GitHub serves to visitors who are
 * not signed in. These tests need no account and run anywhere.
 */
import { filesChangedSuite } from '../src/suite.ts';
import { test } from '../src/test.ts';

test.describe('classic page, not signed in', () => {
  filesChangedSuite(test, 'classic');
});

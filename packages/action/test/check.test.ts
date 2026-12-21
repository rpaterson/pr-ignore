import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import type { ChangedFile, PrIgnoreSource } from '@pr-ignore/core';
import { checkPullRequest } from '../src/check.ts';
import type { GitHubApi } from '../src/github.ts';
import type { Review } from '../src/reviews.ts';

const PR = { owner: 'octo', repo: 'repo', number: 7 };

interface Scenario {
  files: ChangedFile[];
  prIgnore?: Record<string, string>;
  reviews?: Review[];
  writers?: string[];
  /** What GitHub reports as the number of changed files; defaults to `files.length`. */
  changedFileCount?: number;
}

function fakeApi(scenario: Scenario) {
  const calls = {
    readPrIgnoreFiles: [] as { ref: string; candidates: string[] }[],
    listReviews: 0,
  };
  const api: GitHubApi = {
    async getPullRequest() {
      return {
        author: 'author',
        baseRef: 'main',
        changedFileCount: scenario.changedFileCount ?? scenario.files.length,
      };
    },
    async listChangedFiles() {
      return scenario.files;
    },
    async readPrIgnoreFiles(_pr, ref, candidates) {
      calls.readPrIgnoreFiles.push({ ref, candidates: [...candidates].sort() });
      const sources: PrIgnoreSource[] = [];
      for (const [path, content] of Object.entries(scenario.prIgnore ?? {})) {
        if (candidates.has(path)) sources.push({ path, content });
      }
      return sources;
    },
    async listReviews() {
      calls.listReviews++;
      return scenario.reviews ?? [];
    },
    async hasWriteAccess(_pr, user) {
      return (scenario.writers ?? []).includes(user);
    },
  };
  return { api, calls };
}

describe('checkPullRequest', () => {
  it('passes without consulting reviews when every changed file is ignored', async () => {
    const { api, calls } = fakeApi({
      files: [{ path: 'generated/a.ts' }, { path: 'deps.lock' }],
      prIgnore: { '.prignore': 'generated/\n*.lock\n' },
    });
    const result = await checkPullRequest(api, PR);
    assert.equal(result.passed, true);
    assert.equal(result.message, 'No review required: all 2 changed files match .prignore.');
    assert.deepEqual(result.filesNeedingReview, []);
    assert.equal(result.review, undefined);
    assert.equal(calls.listReviews, 0);
  });

  it('reads .prignore from the target branch, only where it can matter', async () => {
    const { api, calls } = fakeApi({
      files: [
        { path: 'packages/app/src/a.ts' },
        { path: 'docs/new.md', previousPath: 'old/doc.md' },
      ],
    });
    await checkPullRequest(api, PR);
    assert.deepEqual(calls.readPrIgnoreFiles, [
      {
        ref: 'main',
        candidates: [
          '.prignore',
          'docs/.prignore',
          'old/.prignore',
          'packages/.prignore',
          'packages/app/.prignore',
          'packages/app/src/.prignore',
        ],
      },
    ]);
  });

  it('fails when a file needs review and nobody approved', async () => {
    const { api } = fakeApi({
      files: [{ path: 'generated/a.ts' }, { path: 'src/main.ts' }],
      prIgnore: { '.prignore': 'generated/\n' },
    });
    const result = await checkPullRequest(api, PR);
    assert.equal(result.passed, false);
    assert.deepEqual(result.filesNeedingReview, ['src/main.ts']);
    assert.deepEqual(result.prIgnoreFiles, ['.prignore']);
    assert.equal(
      result.message,
      'Review required: 1 changed file needs review and nobody with write access has approved the pull request.',
    );
  });

  it('passes when a file needs review and a writer approved', async () => {
    const { api } = fakeApi({
      files: [{ path: 'src/main.ts' }, { path: 'src/util.ts' }],
      reviews: [{ reviewer: 'maintainer', state: 'APPROVED' }],
      writers: ['maintainer'],
    });
    const result = await checkPullRequest(api, PR);
    assert.equal(result.passed, true);
    assert.equal(result.message, 'Approved by maintainer: 2 changed files need review.');
    assert.equal(result.review?.approved, true);
  });

  it('fails while a writer requests changes', async () => {
    const { api } = fakeApi({
      files: [{ path: 'src/main.ts' }],
      reviews: [
        { reviewer: 'maintainer', state: 'APPROVED' },
        { reviewer: 'lead', state: 'CHANGES_REQUESTED' },
      ],
      writers: ['maintainer', 'lead'],
    });
    const result = await checkPullRequest(api, PR);
    assert.equal(result.passed, false);
    assert.equal(
      result.message,
      'Review required: 1 changed file needs review and lead requested changes.',
    );
  });

  it('needs review when there is no .prignore file', async () => {
    const { api } = fakeApi({ files: [{ path: 'generated/a.ts' }] });
    const result = await checkPullRequest(api, PR);
    assert.equal(result.passed, false);
    assert.deepEqual(result.prIgnoreFiles, []);
  });

  it('needs review for a change to .prignore itself', async () => {
    const { api } = fakeApi({ files: [{ path: '.prignore' }], prIgnore: { '.prignore': '*\n' } });
    const result = await checkPullRequest(api, PR);
    assert.equal(result.passed, false);
    assert.deepEqual(result.filesNeedingReview, ['.prignore']);
  });

  it('needs review for a rename out of a reviewed path', async () => {
    const { api } = fakeApi({
      files: [{ path: 'generated/util.ts', previousPath: 'src/util.ts' }],
      prIgnore: { '.prignore': 'generated/\n' },
    });
    const result = await checkPullRequest(api, PR);
    assert.equal(result.passed, false);
    assert.deepEqual(result.filesNeedingReview, ['src/util.ts → generated/util.ts']);
  });

  it('applies nested .prignore files', async () => {
    const { api } = fakeApi({
      files: [{ path: 'packages/app/snapshots/home.snap' }],
      prIgnore: { 'packages/app/.prignore': '/snapshots/\n' },
    });
    assert.equal((await checkPullRequest(api, PR)).passed, true);
  });

  it('passes a pull request that changes no files', async () => {
    const { api } = fakeApi({ files: [] });
    const result = await checkPullRequest(api, PR);
    assert.equal(result.passed, true);
    assert.equal(result.message, 'No review required: the pull request changes no files.');
  });

  it('needs review when GitHub could not list every changed file', async () => {
    const { api } = fakeApi({
      files: [{ path: 'generated/a.ts' }],
      prIgnore: { '.prignore': 'generated/\n' },
      changedFileCount: 3500,
    });
    const result = await checkPullRequest(api, PR);
    assert.equal(result.passed, false);
    assert.match(result.message, /GitHub listed only 1 of 3500 changed files/);
  });
});

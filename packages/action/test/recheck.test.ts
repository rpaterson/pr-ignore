import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import {
  changesApproval,
  recheck,
  type WorkflowRun,
  type WorkflowRunsApi,
} from '../src/recheck.ts';

const SHA = 'c0ffee1234567890';

function run(id: number, extra: Partial<WorkflowRun> = {}): WorkflowRun {
  return { id, event: 'pull_request', completed: true, url: `https://runs/${id}`, ...extra };
}

/**
 * Workflow runs that change as time passes: `listings[n]` is what exists at the n-th look,
 * and `finishesAfter` is how many looks a run that is running needs to finish.
 */
function fake(listings: WorkflowRun[][], finishesAfter = 0) {
  const calls: string[] = [];
  let looks = 0;
  const api: WorkflowRunsApi = {
    async listRuns(headSha) {
      calls.push(`list ${headSha}`);
      return listings[Math.min(looks++, listings.length - 1)] ?? [];
    },
    async getRun(id) {
      calls.push(`get ${id}`);
      return run(id, { completed: --finishesAfter <= 0 });
    },
    async rerun({ id }) {
      calls.push(`rerun ${id}`);
    },
  };
  const slept: number[] = [];
  const options = { sleep: async (ms: number) => void slept.push(ms), pollMs: 10 };
  return { api, calls, slept, options };
}

describe('changesApproval', () => {
  it('is true for approvals, requested changes and dismissals', () => {
    assert.equal(changesApproval('submitted', 'approved'), true);
    assert.equal(changesApproval('submitted', 'changes_requested'), true);
    assert.equal(changesApproval('dismissed', 'dismissed'), true);
  });

  it('is false for reviews that only comment, and for edits of a review', () => {
    assert.equal(changesApproval('submitted', 'commented'), false);
    assert.equal(changesApproval('submitted', 'COMMENTED'), false);
    assert.equal(changesApproval('edited', 'approved'), false);
  });

  it('is true when in doubt', () => {
    assert.equal(changesApproval('submitted', undefined), true);
    assert.equal(changesApproval(undefined, undefined), true);
  });
});

describe('recheck', () => {
  it('runs the newest check of the commit again', async () => {
    const { api, calls, slept, options } = fake([
      [run(9, { event: 'pull_request_review', completed: false }), run(7), run(3)],
    ]);

    assert.deepEqual(await recheck(api, SHA, options), run(7));
    assert.deepEqual(calls, [`list ${SHA}`, 'rerun 7']);
    assert.deepEqual(slept, []);
  });

  it('counts runs of the pull_request_target event as checks', async () => {
    const { api, calls, options } = fake([[run(7, { event: 'pull_request_target' })]]);
    await recheck(api, SHA, options);
    assert.deepEqual(calls.at(-1), 'rerun 7');
  });

  it('waits for the check of a commit that was only just pushed', async () => {
    const review = run(9, { event: 'pull_request_review', completed: false });
    const { api, calls, slept, options } = fake([[review], [review], [run(10), review]]);

    assert.deepEqual(await recheck(api, SHA, options), run(10));
    assert.deepEqual(slept, [10, 10]);
    assert.deepEqual(calls.at(-1), 'rerun 10');
  });

  it('fails when the commit never gets a check', async () => {
    const { api, calls, slept, options } = fake([[run(9, { event: 'pull_request_review' })]]);

    await assert.rejects(
      recheck(api, SHA, { ...options, appearMs: 30 }),
      /has not checked commit c0ffee1.*pull_request event as well/,
    );
    assert.deepEqual(slept, [10, 10, 10]);
    assert.ok(!calls.some((call) => call.startsWith('rerun')));
  });

  it('waits for a check that is running, because only a finished run can run again', async () => {
    const { api, calls, slept, options } = fake([[run(7, { completed: false })]], 3);

    assert.deepEqual(await recheck(api, SHA, options), run(7));
    assert.deepEqual(calls, [`list ${SHA}`, 'get 7', 'get 7', 'get 7', 'rerun 7']);
    assert.deepEqual(slept, [10, 10]);
  });

  it('fails when the check does not finish in time', async () => {
    const { api, calls, options } = fake([[run(7, { completed: false })]], Infinity);

    await assert.rejects(
      recheck(api, SHA, { ...options, finishMs: 20 }),
      /still running.*by hand once it has finished: https:\/\/runs\/7/,
    );
    assert.ok(!calls.some((call) => call.startsWith('rerun')));
  });
});

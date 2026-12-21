import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { type Review, reviewStatus } from '../src/reviews.ts';

const WRITERS = new Set(['maintainer', 'second-maintainer', 'author']);
const status = (reviews: Review[]) =>
  reviewStatus(reviews, 'author', async (user) => WRITERS.has(user));
const review = (reviewer: string, state: string): Review => ({ reviewer, state });

describe('reviewStatus', () => {
  it('is not approved without reviews', async () => {
    assert.deepEqual(await status([]), { approved: false, approvers: [], changesRequestedBy: [] });
  });

  it('is approved by a reviewer with write access', async () => {
    const result = await status([review('maintainer', 'APPROVED')]);
    assert.equal(result.approved, true);
    assert.deepEqual(result.approvers, ['maintainer']);
  });

  it('does not count approvals from reviewers without write access', async () => {
    const result = await status([review('passer-by', 'APPROVED')]);
    assert.equal(result.approved, false);
    assert.deepEqual(result.approvers, []);
  });

  it("does not count the author's own reviews", async () => {
    assert.equal((await status([review('author', 'APPROVED')])).approved, false);
  });

  it('keeps an approval when the reviewer comments afterwards', async () => {
    const result = await status([
      review('maintainer', 'APPROVED'),
      review('maintainer', 'COMMENTED'),
    ]);
    assert.equal(result.approved, true);
  });

  it("uses each reviewer's latest decision", async () => {
    const approvedLater = await status([
      review('maintainer', 'CHANGES_REQUESTED'),
      review('maintainer', 'APPROVED'),
    ]);
    assert.equal(approvedLater.approved, true);

    const changesLater = await status([
      review('maintainer', 'APPROVED'),
      review('maintainer', 'CHANGES_REQUESTED'),
    ]);
    assert.equal(changesLater.approved, false);
    assert.deepEqual(changesLater.changesRequestedBy, ['maintainer']);
  });

  it('ignores dismissed reviews', async () => {
    assert.equal((await status([review('maintainer', 'DISMISSED')])).approved, false);
  });

  it('is blocked while another writer requests changes', async () => {
    const result = await status([
      review('maintainer', 'APPROVED'),
      review('second-maintainer', 'CHANGES_REQUESTED'),
    ]);
    assert.equal(result.approved, false);
    assert.deepEqual(result.approvers, ['maintainer']);
    assert.deepEqual(result.changesRequestedBy, ['second-maintainer']);
  });

  it('is not blocked by change requests from reviewers without write access', async () => {
    const result = await status([
      review('maintainer', 'APPROVED'),
      review('passer-by', 'CHANGES_REQUESTED'),
    ]);
    assert.equal(result.approved, true);
  });

  it('ignores pending reviews', async () => {
    assert.equal((await status([review('maintainer', 'PENDING')])).approved, false);
  });
});

/** A submitted pull request review, in the order GitHub returns them (oldest first). */
export interface Review {
  reviewer: string;
  /** GitHub's review state: APPROVED, CHANGES_REQUESTED, COMMENTED, DISMISSED or PENDING. */
  state: string;
}

export interface ReviewStatus {
  /** At least one approval counts and nobody with write access is requesting changes. */
  approved: boolean;
  /** People with write access whose latest review approves the pull request. */
  approvers: string[];
  /** People with write access whose latest review requests changes. */
  changesRequestedBy: string[];
}

/**
 * Works out whether a pull request counts as approved, the way GitHub does when a branch
 * requires approvals:
 *
 * - Only a reviewer's latest decision counts. A later comment does not withdraw an
 *   approval; a dismissed review no longer counts at all.
 * - Only reviewers with write access count. On a public repository anyone can submit an
 *   "approving" review.
 * - The author's own reviews never count.
 * - A reviewer with write access who requested changes blocks approval until they approve
 *   or their review is dismissed.
 */
export async function reviewStatus(
  reviews: readonly Review[],
  author: string,
  hasWriteAccess: (user: string) => Promise<boolean>,
): Promise<ReviewStatus> {
  const decisions = new Map<string, 'APPROVED' | 'CHANGES_REQUESTED'>();
  for (const { reviewer, state } of reviews) {
    if (reviewer === author) continue;
    if (state === 'APPROVED' || state === 'CHANGES_REQUESTED') decisions.set(reviewer, state);
    else if (state === 'DISMISSED') decisions.delete(reviewer);
  }

  const approvers: string[] = [];
  const changesRequestedBy: string[] = [];
  for (const [reviewer, decision] of decisions) {
    if (!(await hasWriteAccess(reviewer))) continue;
    (decision === 'APPROVED' ? approvers : changesRequestedBy).push(reviewer);
  }

  return {
    approved: approvers.length > 0 && changesRequestedBy.length === 0,
    approvers,
    changesRequestedBy,
  };
}

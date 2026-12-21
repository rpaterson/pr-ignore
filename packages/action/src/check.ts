import { type ChangedFile, PrIgnore, prIgnorePathsFor } from '@pr-ignore/core';
import type { GitHubApi, PullRequestRef } from './github.ts';
import { type ReviewStatus, reviewStatus } from './reviews.ts';

export interface CheckResult {
  /** The pull request may merge: every changed file is ignored, or it is approved. */
  passed: boolean;
  /** One-line explanation of the outcome. */
  message: string;
  /** Number of files the pull request changes. */
  changedFileCount: number;
  /** Changed files that no `.prignore` pattern exempts from review. */
  filesNeedingReview: string[];
  /** Paths of the `.prignore` files found in the target branch that were applied. */
  prIgnoreFiles: string[];
  /** Review state; absent when no file needs review, because reviews were not consulted. */
  review?: ReviewStatus;
}

/**
 * Decides whether a pull request may merge: it passes when every file it changes matches
 * the `.prignore` files of its target branch, or when it has been approved.
 */
export async function checkPullRequest(api: GitHubApi, pr: PullRequestRef): Promise<CheckResult> {
  const pull = await api.getPullRequest(pr);
  const files = await api.listChangedFiles(pr);

  const sources = await api.readPrIgnoreFiles(pr, pull.baseRef, prIgnorePathsFor(allPaths(files)));
  const prIgnore = new PrIgnore(sources);
  const prIgnoreFiles = sources.map((source) => source.path).sort();

  const filesNeedingReview = files.filter((file) => !prIgnore.ignoresChange(file)).map(describe);
  const common = { changedFileCount: pull.changedFileCount, filesNeedingReview, prIgnoreFiles };

  // GitHub lists at most 3,000 files. Files it left out cannot be checked, so assume they
  // need review rather than letting them through.
  const unlisted = pull.changedFileCount - files.length;

  if (filesNeedingReview.length === 0 && unlisted <= 0) {
    return {
      ...common,
      passed: true,
      message:
        files.length === 0
          ? 'No review required: the pull request changes no files.'
          : `No review required: all ${count(files.length, 'changed file')} match .prignore.`,
    };
  }

  const review = await reviewStatus(await api.listReviews(pr), pull.author, (user) =>
    api.hasWriteAccess(pr, user),
  );
  const needing =
    unlisted > 0
      ? `GitHub listed only ${files.length} of ${pull.changedFileCount} changed files, so the rest cannot be checked against .prignore`
      : `${count(filesNeedingReview.length, 'changed file')} ${filesNeedingReview.length === 1 ? 'needs' : 'need'} review`;

  if (review.approved) {
    return {
      ...common,
      review,
      passed: true,
      message: `Approved by ${list(review.approvers)}: ${needing}.`,
    };
  }
  const reason =
    review.changesRequestedBy.length > 0
      ? `${list(review.changesRequestedBy)} requested changes`
      : 'nobody with write access has approved the pull request';
  return {
    ...common,
    review,
    passed: false,
    message: `Review required: ${needing} and ${reason}.`,
  };
}

function allPaths(files: readonly ChangedFile[]): string[] {
  return files.flatMap((file) =>
    file.previousPath === undefined ? [file.path] : [file.path, file.previousPath],
  );
}

function describe(file: ChangedFile): string {
  return file.previousPath === undefined ? file.path : `${file.previousPath} → ${file.path}`;
}

function count(n: number, noun: string): string {
  return `${n} ${noun}${n === 1 ? '' : 's'}`;
}

function list(names: readonly string[]): string {
  return names.join(', ');
}

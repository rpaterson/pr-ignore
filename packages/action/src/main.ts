import * as core from '@actions/core';
import { context, getOctokit } from '@actions/github';
import { type CheckResult, checkPullRequest } from './check.ts';
import { createGitHubApi, type PullRequestRef } from './github.ts';

/** How many file names to print before summarising the rest. */
const MAX_LISTED_FILES = 50;

async function run(): Promise<void> {
  const pr = pullRequestFromEvent();
  const octokit = getOctokit(core.getInput('github-token', { required: true }));

  const result = await checkPullRequest(createGitHubApi(octokit), pr);
  await report(result);

  core.setOutput('ignored', result.filesNeedingReview.length === 0 && result.review === undefined);
  core.setOutput('approved', result.review?.approved ?? false);
  core.setOutput('files-needing-review', JSON.stringify(result.filesNeedingReview));

  if (result.passed) core.info(result.message);
  else core.setFailed(result.message);
}

function pullRequestFromEvent(): PullRequestRef {
  const number = context.payload.pull_request?.number;
  if (typeof number !== 'number') {
    throw new Error(
      `PR Ignore only works on pull request events (pull_request, pull_request_target, pull_request_review), not "${context.eventName}".`,
    );
  }
  return { ...context.repo, number };
}

async function report(result: CheckResult): Promise<void> {
  const applied =
    result.prIgnoreFiles.length > 0
      ? `Applied ${result.prIgnoreFiles.join(', ')} from the target branch.`
      : 'The target branch has no .prignore file that applies, so every changed file needs review.';
  core.info(applied);

  const listed = result.filesNeedingReview.slice(0, MAX_LISTED_FILES);
  const more = result.filesNeedingReview.length - listed.length;
  if (listed.length > 0) {
    core.startGroup(`Files that need review (${result.filesNeedingReview.length})`);
    for (const file of listed) core.info(file);
    if (more > 0) core.info(`… and ${more} more`);
    core.endGroup();
  }

  core.summary.addHeading('PR Ignore', 3).addRaw(`${result.message}\n\n${applied}\n\n`);
  if (listed.length > 0) {
    core.summary
      .addHeading('Files that need review', 4)
      .addList(more > 0 ? [...listed, `… and ${more} more`] : listed);
  }
  await writeSummary();
}

async function writeSummary(): Promise<void> {
  try {
    await core.summary.write();
  } catch (error) {
    // The summary is a convenience; the result must not depend on it.
    core.warning(
      `Could not write the job summary: ${error instanceof Error ? error.message : error}`,
    );
  }
}

run().catch((error: unknown) => {
  core.setFailed(error instanceof Error ? error.message : String(error));
});

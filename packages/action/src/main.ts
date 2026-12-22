import * as core from '@actions/core';
import { context, getOctokit } from '@actions/github';
import { type CheckResult, checkPullRequest } from './check.ts';
import {
  createGitHubApi,
  createWorkflowRunsApi,
  type Octokit,
  type PullRequestRef,
} from './github.ts';
import { CHECK_EVENTS, recheck } from './recheck.ts';

/** How many file names to print before summarising the rest. */
const MAX_LISTED_FILES = 50;

async function run(): Promise<void> {
  const octokit = getOctokit(core.getInput('github-token', { required: true }));

  if (context.eventName === 'workflow_run') {
    await runAgainAfterReview(octokit);
    return;
  }

  const result = await checkPullRequest(createGitHubApi(octokit), pullRequestFromEvent());
  await report(result);

  core.setOutput('ignored', result.filesNeedingReview.length === 0 && result.review === undefined);
  core.setOutput('approved', result.review?.approved ?? false);
  core.setOutput('files-needing-review', JSON.stringify(result.filesNeedingReview));

  if (result.passed) core.info(result.message);
  else core.setFailed(result.message);
}

/**
 * A review does not get a result of its own: the check that the pull request already has is
 * run again, and sees the review. See recheck.ts for the reason, and for why this happens
 * when the workflow that runs on the review has completed.
 */
async function runAgainAfterReview(octokit: Octokit): Promise<void> {
  const { conclusion, head_sha: headSha } = context.payload.workflow_run ?? {};
  if (conclusion === 'skipped') {
    core.info(
      'The review only comments, which does not change whether the pull request is approved, so the result of the PR Ignore check stands.',
    );
    return;
  }
  if (typeof headSha !== 'string') {
    throw new Error('The workflow_run event does not name the commit that was reviewed.');
  }

  const commit = headSha.slice(0, 7);
  const run = await recheck(createWorkflowRunsApi(octokit, context.repo, context.runId), headSha);
  if (!run) {
    core.info(
      `The PR Ignore check of commit ${commit} is waiting for approval to run. It takes the review into account when it does.`,
    );
    return;
  }

  const message = `Running the PR Ignore check of commit ${commit} again, so that it takes the review into account.`;
  core.info(`${message} ${run.url}`);
  core.summary.addHeading('PR Ignore', 3).addRaw(`${message}\n\n`).addLink('Check run', run.url);
  await writeSummary();
}

function pullRequestFromEvent(): PullRequestRef {
  const number = context.payload.pull_request?.number;
  if (!CHECK_EVENTS.has(context.eventName) || typeof number !== 'number') {
    throw new Error(
      `PR Ignore checks pull requests on the events ${[...CHECK_EVENTS].join(' and ')}, and runs its check again on workflow_run. It does not work on "${context.eventName}".`,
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

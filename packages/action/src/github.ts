import type { getOctokit } from '@actions/github';
import type { ChangedFile, PrIgnoreSource } from '@pr-ignore/core';
import type { WorkflowRun, WorkflowRunsApi } from './recheck.ts';
import type { Review } from './reviews.ts';

export type Octokit = ReturnType<typeof getOctokit>;

export interface PullRequestRef {
  owner: string;
  repo: string;
  number: number;
}

export interface PullRequest {
  author: string;
  /** Name of the target branch. */
  baseRef: string;
  /** Number of files GitHub says the pull request changes. */
  changedFileCount: number;
}

/** The GitHub data PR Ignore needs. Implemented with the REST API; faked in tests. */
export interface GitHubApi {
  getPullRequest(pr: PullRequestRef): Promise<PullRequest>;
  listChangedFiles(pr: PullRequestRef): Promise<ChangedFile[]>;
  /** Reads those of `candidates` that exist at the tip of branch `ref`. */
  readPrIgnoreFiles(
    pr: PullRequestRef,
    ref: string,
    candidates: ReadonlySet<string>,
  ): Promise<PrIgnoreSource[]>;
  listReviews(pr: PullRequestRef): Promise<Review[]>;
  hasWriteAccess(pr: PullRequestRef, user: string): Promise<boolean>;
}

const PAGE = { per_page: 100 };

/** Git file modes of regular files; excludes symlinks and submodules. */
const REGULAR_FILE_MODES = new Set(['100644', '100755']);

export function createGitHubApi(octokit: Octokit): GitHubApi {
  const { rest } = octokit;

  return {
    async getPullRequest({ owner, repo, number }) {
      const { data } = await rest.pulls.get({ owner, repo, pull_number: number });
      return {
        author: data.user.login,
        baseRef: data.base.ref,
        changedFileCount: data.changed_files,
      };
    },

    async listChangedFiles({ owner, repo, number }) {
      const files = await octokit.paginate(rest.pulls.listFiles, {
        owner,
        repo,
        pull_number: number,
        ...PAGE,
      });
      return files.map((file) => ({ path: file.filename, previousPath: file.previous_filename }));
    },

    async readPrIgnoreFiles({ owner, repo }, ref, candidates) {
      // Pin the branch to one commit so every file is read from the same snapshot.
      const { data: branch } = await rest.repos.getBranch({ owner, repo, branch: ref });
      const commit = branch.commit.sha;

      const { data: tree } = await rest.git.getTree({
        owner,
        repo,
        tree_sha: commit,
        recursive: 'true',
      });

      const sources: PrIgnoreSource[] = [];
      if (!tree.truncated) {
        for (const entry of tree.tree) {
          if (entry.type !== 'blob' || !REGULAR_FILE_MODES.has(entry.mode)) continue;
          if (!candidates.has(entry.path)) continue;
          const { data: blob } = await rest.git.getBlob({ owner, repo, file_sha: entry.sha });
          sources.push({ path: entry.path, content: decodeBlob(blob.content, blob.encoding) });
        }
        return sources;
      }

      // The repository is too large to list in one request: ask for each candidate instead.
      for (const path of candidates) {
        const content = await readFile(octokit, { owner, repo, path, ref: commit });
        if (content !== undefined) sources.push({ path, content });
      }
      return sources;
    },

    async listReviews({ owner, repo, number }) {
      const reviews = await octokit.paginate(rest.pulls.listReviews, {
        owner,
        repo,
        pull_number: number,
        ...PAGE,
      });
      return reviews.flatMap((review) =>
        review.user ? [{ reviewer: review.user.login, state: review.state }] : [],
      );
    },

    async hasWriteAccess({ owner, repo }, user) {
      try {
        const { data } = await rest.repos.getCollaboratorPermissionLevel({
          owner,
          repo,
          username: user,
        });
        return data.permission === 'admin' || data.permission === 'write';
      } catch (error) {
        // GitHub answers 404 for accounts that are not collaborators, such as most bots.
        if (isHttpError(error, 404)) return false;
        throw error;
      }
    },
  };
}

/** The runs of the workflow that run `runId` belongs to, which is the one this job is part of. */
export function createWorkflowRunsApi(
  octokit: Octokit,
  { owner, repo }: { owner: string; repo: string },
  runId: number,
): WorkflowRunsApi {
  const { rest } = octokit;
  let workflow: Promise<number> | undefined;

  const toRun = (run: {
    id: number;
    event: string;
    status: string | null;
    html_url: string;
  }): WorkflowRun => ({
    id: run.id,
    event: run.event,
    completed: run.status === 'completed',
    url: run.html_url,
  });

  return {
    async listRuns(headSha) {
      workflow ??= rest.actions
        .getWorkflowRun({ owner, repo, run_id: runId })
        .then(({ data }) => data.workflow_id);
      const { data } = await rest.actions.listWorkflowRuns({
        owner,
        repo,
        workflow_id: await workflow,
        head_sha: headSha,
        ...PAGE,
      });
      return data.workflow_runs
        .toSorted((one, other) => other.run_number - one.run_number)
        .map(toRun);
    },

    async getRun(id) {
      const { data } = await rest.actions.getWorkflowRun({ owner, repo, run_id: id });
      return toRun(data);
    },

    async rerun(run) {
      try {
        await rest.actions.reRunWorkflow({ owner, repo, run_id: run.id });
      } catch (error) {
        if (!isHttpError(error, 403)) throw error;
        throw new Error(
          'GitHub did not let PR Ignore run its check again. Give the workflow the ' +
            '"actions: write" permission. GitHub never grants it for pull requests from ' +
            `forks: run the check again by hand at ${run.url}`,
          { cause: error },
        );
      }
    },
  };
}

/** Reads a regular file at `ref`, or `undefined` when there is none at that path. */
async function readFile(
  octokit: Octokit,
  params: { owner: string; repo: string; path: string; ref: string },
): Promise<string | undefined> {
  try {
    const { data } = await octokit.rest.repos.getContent(params);
    if (Array.isArray(data) || data.type !== 'file') return undefined;
    return decodeBlob(data.content, data.encoding);
  } catch (error) {
    if (isHttpError(error, 404)) return undefined;
    throw error;
  }
}

function decodeBlob(content: string, encoding: string): string {
  return encoding === 'base64' ? Buffer.from(content, 'base64').toString('utf8') : content;
}

function isHttpError(error: unknown, status: number): boolean {
  return (
    typeof error === 'object' && error !== null && 'status' in error && error.status === status
  );
}

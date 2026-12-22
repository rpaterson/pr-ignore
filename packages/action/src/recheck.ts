/**
 * What PR Ignore does when a review is submitted or dismissed.
 *
 * GitHub keeps the checks of each event apart: a run started by a review would add a second
 * "PR Ignore" check to the commit instead of replacing the one from the `pull_request`
 * event, and that older check would keep its result. So a review does not produce a result
 * of its own. It runs the existing check again, which then sees the review.
 *
 * A workflow that runs on the review itself cannot do that for a pull request from a fork,
 * because GitHub gives it a read-only token whatever permissions it asks for. That workflow
 * therefore does nothing, and the PR Ignore workflow runs when it has completed (the
 * `workflow_run` event), which comes with the permissions the workflow asks for.
 */

/** A run of the workflow that this job belongs to. */
export interface WorkflowRun {
  id: number;
  /** The event that started the run, such as `pull_request`. */
  event: string;
  completed: boolean;
  /** How the run ended, once it has: `success`, `failure`, `action_required` and so on. */
  conclusion: string | null;
  url: string;
}

/** The workflow runs PR Ignore needs. Implemented with the REST API; faked in tests. */
export interface WorkflowRunsApi {
  /** The runs of this job's workflow for a commit, newest first. */
  listRuns(headSha: string): Promise<WorkflowRun[]>;
  getRun(id: number): Promise<WorkflowRun>;
  rerun(run: WorkflowRun): Promise<void>;
}

export interface RecheckOptions {
  sleep?: (ms: number) => Promise<void>;
  /** Time between two looks at the workflow runs. */
  pollMs?: number;
  /** How long to wait for the check of a commit that was only just pushed. */
  appearMs?: number;
  /** How long to wait for a check that is running, which cannot be run again until it ends. */
  finishMs?: number;
}

/** The events on which PR Ignore checks a pull request, and whose runs carry the result. */
export const CHECK_EVENTS: ReadonlySet<string> = new Set([
  'pull_request',
  'pull_request_target',
  'pull_request_review',
]);

/**
 * Runs the check of commit `headSha` again, and returns the run that was restarted. Returns
 * nothing when the check is waiting for a maintainer to approve it, and so has yet to run.
 */
export async function recheck(
  api: WorkflowRunsApi,
  headSha: string,
  options: RecheckOptions = {},
): Promise<WorkflowRun | undefined> {
  const {
    sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms)),
    pollMs = 5_000,
    appearMs = 60_000,
    finishMs = 300_000,
  } = options;
  const commit = headSha.slice(0, 7);

  // Poll until `look` has an answer, for at most `limit` milliseconds.
  async function poll<T>(limit: number, look: () => Promise<T | undefined>) {
    for (let waited = 0; ; waited += pollMs) {
      const found = await look();
      if (found !== undefined || waited >= limit) return found;
      await sleep(pollMs);
    }
  }

  const latest = await poll(appearMs, async () =>
    (await api.listRuns(headSha)).find((run) => CHECK_EVENTS.has(run.event)),
  );
  if (!latest) {
    throw new Error(
      `PR Ignore has not checked commit ${commit}, so there is no check to run again. ` +
        'The workflow has to run on the pull_request event as well. ' +
        'Push a commit or edit the pull request to start the check.',
    );
  }

  const finished = latest.completed
    ? latest
    : await poll(finishMs, async () => {
        const run = await api.getRun(latest.id);
        return run.completed ? run : undefined;
      });
  if (!finished) {
    throw new Error(
      `The PR Ignore check of commit ${commit} is still running, so it cannot be run again. ` +
        `Run it again by hand once it has finished: ${latest.url}`,
    );
  }

  // GitHub holds back the workflows of a first pull request from a fork until a maintainer
  // approves them. Such a check has not looked at anything yet and will see the review when
  // it runs; running it from here would go around that approval.
  if (finished.conclusion === 'action_required') return undefined;

  await api.rerun(finished);
  return finished;
}

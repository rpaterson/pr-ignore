# Future improvement: a GitHub Action that requires review

PR Ignore is a browser plugin. It hides the files that `.prignore` matches, but it does not stop anyone from merging a pull request whose other files nobody reviewed.

A GitHub Action for that was built and then removed, because making it both reliable and trustworthy turned out to be more complicated than expected. This document records what the Action did, what was learned about GitHub while building it, and where to pick the work up.

The Action's code never reached `master`. Its last version is commit [`11c19fe`](https://github.com/rpaterson/pr-ignore/commit/11c19fe80e11f153bb5b87a0eca6c839a3591ca3): `packages/action`, `action.yml`, `dist/index.js` and the two workflows in `.github/workflows`. That commit was on the branch of pull request #1 until the branch was rebuilt without the Action. It is on no lasting branch, so GitHub may delete it in time.

Each finding below says how it is known:

* **Tested**: seen on github.com on 22 December 2026, in [rpaterson/pr-ignore-fixtures](https://github.com/rpaterson/pr-ignore-fixtures).
* **Documented**: taken from GitHub's documentation, not tested.
* **Not tested**: an expectation or an idea.

## What the Action was meant to do

The Action runs on pull requests and passes when the pull request has been approved, or when every file it changes matches the `.prignore` files in its target branch. A repository then sets up a ruleset like this:

* "Require a pull request before merging", without requiring approvals.
* "Require status checks to pass", with the Action's check as a required check.

Together, a pull request that only changes ignored files can be merged without review, and any other pull request needs an approval.

**Tested:** with such a ruleset, a failing required check makes GitHub report the pull request as `blocked`, and a passing one as `clean`.

## How the Action decided

These rules worked and can be reused.

* **Ignored files.** The rules come from the `.prignore` files at the tip of the target branch, all read from one commit. A changed `.prignore` file always needs review. A renamed file is ignored only if both its old and its new path match. These are the rules of the plugin, from `packages/core`.
* **Too many files.** GitHub's API lists at most 3,000 changed files. The Action treated the files it could not see as needing review.
* **Approved** means what it means when GitHub itself requires approvals:
  * Only the latest review of each person counts. A later comment does not withdraw an approval, and a dismissed review does not count.
  * Only reviewers with write access count. On a public repository anyone can submit an approving review.
  * A review by the author never counts.
  * A reviewer with write access who requested changes blocks the approval.
* **Permissions.** Reading is enough to decide: `contents: read` and `pull-requests: read`. The token of a workflow may only ask who has write access in its own repository.
* **Errors.** The Action failed when it could not decide, so that an error never let a pull request through.

## What was learned about GitHub

### A review must change the result of the check

An approval or a dismissal changes whether the pull request may be merged, so the check has to be decided again after every review. Most of the complication comes from this.

**Tested: a second run of the workflow cannot simply replace the first result.** When one workflow runs on both `pull_request` and `pull_request_review`, and its job is the required check, the newest run of *each* event has to pass:

| Newest `pull_request` run | Newest `pull_request_review` run | Pull request |
| --- | --- | --- |
| failed | none | `blocked` |
| failed | passed | `blocked` |
| passed | passed | `clean` |
| passed | failed | `blocked` |

So after an approval, the failed check from the `pull_request` event keeps blocking the pull request. GitHub's documentation reads differently ("required status checks only evaluate the latest check suite for each workflow") and has no statement about runs from different events.

**Tested: a commit status does not have this problem.** When the workflow writes a commit status instead of relying on the job's own check, the newest status wins, whichever event wrote it. The ruleset accepted the status as the required check.

Both experiments are recorded step by step in [rpaterson/pr-ignore-fixtures#6](https://github.com/rpaterson/pr-ignore-fixtures/pull/6).

Other findings about required checks:

* **Documented:** checks from workflow jobs only count when the run was started by `push`, `pull_request`, `pull_request_review`, `pull_request_target`, `deployment` or `deployment_status`. A job of a `workflow_run` run does not count.
* **Documented:** when a check and a commit status have the same name, both must pass. Job names should be unique across workflows: "Using the same job name in multiple workflows can cause ambiguous status check results and block pull requests from being merged."
* **Tested:** a job that an `if:` skips counts as passed, and GitHub shows it under the unevaluated text of its `name:` expression. The job that is the required check must never have an `if:`.

### Pull requests from forks get a read-only token

**Tested:** a run that a pull request from a fork starts, on `pull_request` or on `pull_request_review`, gets a read-only token and no secrets. It does not matter what the workflow asks for, whether the fork's owner is a collaborator, or who wrote the review.

| The workflow asked for | The token got | Refused with HTTP 403 |
| --- | --- | --- |
| `actions: write` | `Actions: read` | running the check again |
| `statuses: write` | `Statuses: read` | writing a commit status |

A read-only token is enough to decide, but not to change an earlier result.

### `workflow_run` hands over to a run with write access

A workflow can be triggered when another workflow completes.

* **Tested:** such a run comes from the default branch, gets the permissions its workflow asks for, and gets secrets, even when the first run belonged to a pull request from a fork.
* **Tested:** it can write a commit status on the latest commit of a pull request from a fork. The status appeared about 40 seconds after the event.
* **Tested:** GitHub refuses a workflow that is triggered by its own completion: "Workflow '…' cannot listen to itself." So this always takes two workflow files.
* **Tested:** the run's own job is shown on the latest commit of the default branch, not on the pull request.
* **Tested:** for a pull request from a fork, the event does not name the pull request. `workflow_run.pull_requests` is empty and `GET /repos/{owner}/{repo}/commits/{sha}/pulls` returns nothing. `workflow_run.head_sha` is the pull request's latest commit, so the pull request can be found by listing the open ones and comparing that commit.
* **Tested:** a run whose only job was skipped still triggers `workflow_run`, with the conclusion `skipped`.
* **Documented:** `workflow_run` only triggers for a workflow file that is on the default branch, so nothing happens on the pull request that adds the workflows.

### A pull request can change the workflow that judges it

**Tested:** on `pull_request`, GitHub takes the workflow file from the pull request. A pull request that replaced the workflow with one that passes on request satisfied the ruleset. The same holds for any required check that runs on `pull_request`, such as a test workflow. There, a review normally catches the change. The Action decides whether there is a review at all, so it must not be decided by a workflow that the pull request controls.

GitHub offers two ways to run a workflow that the pull request cannot change:

* **`pull_request_target`.** **Documented:** "This event runs in the context of the default branch of the base repository, rather than in the context of the merge commit, as the `pull_request` event does." **Tested:** it does not start in a public repository. GitHub [blocks it by default since 2 December 2026](https://github.blog/changelog/2026-11-02-pull_request_target-blocked-by-default-december-2/); every run ended as `startup_failure` without a job, and the reason is only shown on the run's page to signed-in users. **Documented:** it can be allowed again for particular workflow files under Settings → Actions → Policies. A workflow on this event must never run code from the pull request.
* **`workflow_run`**, as described above. It is not affected by that policy.

### Anyone with write access can set a status

**Documented:** "Any person or integration with write permissions to a repository can set the state of any status check in the repository, but in some cases you may only want to accept a status check from a specific GitHub App." A ruleset can name an app as the expected source of a required check.

* A required check whose source is GitHub Actions accepts the result of any workflow in the repository.
* Contributors without write access cannot write a status: their runs get a read-only token (tested, see above).
* **Not tested:** how far somebody with write access can get around a required check on purpose.
* **Not tested:** to rule that out, the Action could report its result as a dedicated GitHub App that the ruleset names as the expected source. The app's key would be an environment secret that only runs on the default branch can read.

**Documented:** organization and enterprise rulesets, but not repository rulesets, have a rule "Require workflows to pass before merging". It runs a named workflow from a named repository on `pull_request`, `pull_request_target` and `merge_group` only, so it does not react to reviews.

### GitHub can enforce the review itself, with code owners

A ruleset can require review from code owners. **Documented:** "any pull request that modifies content with a code owner must be approved by that code owner".

* **Documented:** the `CODEOWNERS` file is read from the pull request's target branch. A path can be listed without an owner. The last matching pattern wins.
* **Documented:** `CODEOWNERS` does not support `!`, `[ ]` ranges or `\#`. Owners are named users or teams with explicit write access. There is one file, in `.github/`, the root or `docs/`, of at most 3 MB.

So a `CODEOWNERS` file can say what `.prignore` says: everything has an owner, except the paths that `.prignore` matches. A `!` rule becomes a line with an owner further down, and the patterns of a nested `.prignore` file get its directory as a prefix.

**Tested:** a `CODEOWNERS` file written by hand from the fixture repository's `.prignore` files, including a `!` rule and a nested file, had no errors according to GitHub. On three pull requests GitHub requested review from the code owner exactly where the Action said review was needed. The file is on the branch `codeowners-base` of the fixture repository.

**Not tested:** whether the rule lets a pull request without owned files through when zero approvals are required. The documentation does not say.

With this, no workflow takes part in the decision. PR Ignore would generate `CODEOWNERS` from `.prignore` and check that it is up to date.

### Smaller findings

* **Tested:** GitHub does not build a new merge commit for an open pull request when its target branch moves. A workflow added to the target branch reaches an open pull request only after its branch is updated or its target is changed.
* **Documented:** `workflow_run` runs can be chained three levels deep.
* **Not tested:** the runs of a first-time contributor wait for a maintainer's approval, with the conclusion `action_required`. The Action left such a run alone; only unit tests covered this.
* An approval stays valid when more commits are pushed, as with GitHub's own rule, unless the ruleset dismisses stale approvals.

## Designs that were tried

| Design | Result |
| --- | --- |
| One workflow on `pull_request` and `pull_request_review` that decides on both events | Does not work. The failed check from `pull_request` keeps blocking after an approval. |
| One workflow in which the review run starts the `pull_request` run again (needs `actions: write`) | Works for pull requests from the same repository, in about 25 seconds. On a fork the token is read-only, so somebody has to press "Re-run jobs". |
| Two workflows: one reports the review, the other is triggered by `workflow_run` and starts the `pull_request` run again | Works, also for forks, in about 50 seconds. This was the last version. The pull request can still change the workflow that decides. |
| One workflow that listens for its own completion | GitHub refuses the workflow file. |
| One workflow that writes a commit status on both events | Works for pull requests from the same repository. On a fork the token may not write a status. |
| `pull_request_target` | Blocked by default in public repositories. |
| Two workflows: one reports pull request events and reviews, the other is triggered by `workflow_run`, decides and writes a commit status | The parts were tested and worked, also for a fork. The Action was not rebuilt on it. |
| Code owners instead of a check | The matching was tested. The ruleset was not. |

## Where to pick this up

Two directions looked workable.

**A commit status written from the default branch.** A first workflow with no permissions runs on `pull_request` and `pull_request_review` and only reports that something changed. A second workflow is triggered by `workflow_run`, finds the pull request by its latest commit, decides, and writes the commit status that the ruleset requires. The pull request cannot change the second workflow, pull requests from forks work like any other, and nothing has to be run again. Open points:

* **Not tested:** that a pull request which removes the first workflow stays blocked, because no status is written.
* It takes two workflow files and about 40 seconds for each result.
* Binding people with write access needs the dedicated GitHub App described above.

**Code owners.** GitHub enforces the review, and no workflow is involved. Open points:

* The ruleset has to be tested with zero required approvals.
* Reviewers have to be named, instead of "anyone with write access".
* `.prignore` patterns with `[ ]` ranges cannot be translated.
* A repository that already has a `CODEOWNERS` file needs the generated part merged into it.

## How this was tested

* **Fixture repository.** [rpaterson/pr-ignore-fixtures](https://github.com/rpaterson/pr-ignore-fixtures) has pull requests with known files. A second GitHub account with write access wrote the approvals, and opened a pull request from a fork of its own.
* **Ruleset on an experiment branch.** A ruleset that requires the check on a branch nobody uses made it possible to see what GitHub does without protecting a real branch.
* **A check that passes on request.** A workflow that passes or fails depending on the pull request's title or the review's text separates GitHub's behaviour from the Action's.
* **Reading the result.** `mergeable_state` of `GET /repos/{owner}/{repo}/pulls/{number}` is `blocked` while a required check is missing or failed, `clean` when the pull request can be merged, and `unstable` when a check that is not required failed.

## Sources

* [Troubleshooting required status checks](https://docs.github.com/en/pull-requests/how-tos/merge-and-close-pull-requests/troubleshooting-required-status-checks)
* [Available rules for rulesets](https://docs.github.com/en/repositories/configuring-branches-and-merges-in-your-repository/managing-rulesets/available-rules-for-rulesets)
* [About protected branches](https://docs.github.com/en/repositories/configuring-branches-and-merges-in-your-repository/managing-protected-branches/about-protected-branches)
* [Events that trigger workflows](https://docs.github.com/en/actions/reference/workflows-and-actions/events-that-trigger-workflows)
* [About code owners](https://docs.github.com/en/repositories/managing-your-repositorys-settings-and-features/customizing-your-repository/about-code-owners)
* [About Actions policies](https://docs.github.com/actions/concepts/about-actions-policies)
* [`pull_request_target` blocked by default December 2](https://github.blog/changelog/2026-11-02-pull_request_target-blocked-by-default-december-2/)

# PR Ignore

[![End-to-end tests](https://github.com/rpaterson/pr-ignore/actions/workflows/e2e.yml/badge.svg?branch=master)](https://github.com/rpaterson/pr-ignore/actions/workflows/e2e.yml?query=branch%3Amaster)

Ignore files in GitHub Pull Requests based on a `.prignore` file versioned in Git. PR Ignore is useful to allow some less-sensitive files in a monorepo to be changed without review (e.g. by AI), while still requiring review on more sensitive files.

Adding a `.prignore` file to your repository and optionally using the associated PR Ignore browser plugin and GitHub Action allows you to configure which paths in your repository need to be reviewed and which can be changed without review. The `.prignore` has patterns which match paths that do not need to be reviewed. When the PR Ignore browser plugin is installed it hides files which match the `.prignore` file from the GitHub Pull Request UI. The PR Ignore GitHub Action succeeds only if a PR has been reviewed or if all files in the PR match the `.prignore` file. 

## `.prignore` file

`.prignore` files use the same syntax and conventions as [`.gitignore`](https://git-scm.com/docs/gitignore) files. Rules in the `.prignore` file match file paths that do not need to be reviewed. The browser plugin and GitHub Action apply the rules from the `.prignore` files in the pull request's target branch.

```gitignore
# Paths matched here do not need PR review.
docs/**/*.md
frontend/**
!docs/security/**
```

* **Any directory can have a `.prignore` file.** As with `.gitignore`, its patterns are relative to the directory it is in, and a file deeper in the tree overrides the files above it.
* **The rules come from the tip of the target branch**, never from the pull request itself. A pull request cannot exempt its own files from review: a change to a `.prignore` file takes effect once it has been merged.
* **A change to a `.prignore` file always needs review**, even when a pattern matches the file.
* **A renamed file is ignored only when both its old and its new path match.** Moving a file into an ignored directory needs review.

## Browser Plugin

The optional browser plugin modifies the GitHub Pull Request UI to hide files which do not need to be reviewed. It reads the `.prignore` files in the PR's target branch and removes them from the diff in the "Files changed" tab. Under the "Diff settings" menu there is a setting "Ignored files" with options "Always hide" (the default), "Always show", or "Show for this diff only".

![The "Ignored files" setting in the Diff settings menu](docs/screenshots/settings.png)

In the screenshots, red ellipses mark what the plugin adds to GitHub's page.

* **Always hide** and **Always show** are saved in your browser and apply to every repository.
* **Show for this diff only** shows the ignored files of one pull request, for as long as its tab stays open.

A notice above the diffs says how many files are hidden, and shows them on request. Whenever an ignored file is on display it carries an "Ignored" label, so that you can tell it from the files that need review:

![Ignored files on display, each with an "Ignored" label](docs/screenshots/shown.png)

Some files are never hidden, although they match `.prignore`:

* files with a review comment or conversation on them;
* files with an annotation from a check, such as a GitHub Actions warning;
* the file a link points to (a URL that ends in `#diff-…`).

The plugin works on both versions of the "Files changed" tab that GitHub serves, the new one and the classic one.

### Installing

The plugin is not in the browser stores yet. To build it, you need [Node.js](https://nodejs.org/) 24:

```bash
npm ci
```

```bash
npm run build
```

* **Chrome, Edge and other Chromium browsers:** open `chrome://extensions`, turn on "Developer mode", choose "Load unpacked" and pick the directory `packages/extension/dist/chrome`.
* **Firefox:** open `about:debugging#/runtime/this-firefox`, choose "Load Temporary Add-on…" and pick `packages/extension/dist/firefox/manifest.json`. Firefox removes a temporary add-on when it closes.

### Limitations

* The plugin only changes what you see. The counts GitHub shows, such as the number on the "Files changed" tab, still include the hidden files.
* It works on github.com, not on GitHub Enterprise Server.
* GitHub loads the diffs of large files bit by bit. An ignored file whose diff has not been loaded yet is hidden until GitHub reports a comment or an annotation on it.

## GitHub Action

The GitHub Action should be configured to run on Pull Requests and succeeds if the PR has been reviewed, or if all the files in the PR match the `.prignore` files in the PR's target branch. Configure your GitHub repository Ruleset:
 * Enable "Require a pull request before merging" (but do not require approval)
 * Enable "Require status checks to pass" and add a workflow that calls PR Ignore to the "Required status checks" list

Those rules combine to enable PRs with only files that match your `.prignore` patterns to be merged without waiting for reviewer approval. However PRs that contain files which do not match your `.prignore` patterns will still require a reviewer to approve.

Add these two workflows. The status check to require is the one called `PR Ignore`.

`.github/workflows/pr-ignore.yml` checks the pull request:

```yaml
name: PR Ignore

on:
  pull_request:
    # "edited" covers a change of the target branch, whose .prignore files apply.
    types: [opened, reopened, synchronize, edited]
  # A review, reported by pr-ignore-review.yml.
  workflow_run:
    workflows: [PR Ignore review]
    types: [completed]

permissions:
  # Lets a review run the check again.
  actions: write
  contents: read
  pull-requests: read

jobs:
  pr-ignore:
    name: ${{ github.event_name == 'workflow_run' && 'Re-run PR Ignore after review' || 'PR Ignore' }}
    if: github.event_name != 'workflow_run' || github.event.workflow_run.conclusion != 'skipped'
    runs-on: ubuntu-latest
    steps:
      - uses: rpaterson/pr-ignore@master
```

`.github/workflows/pr-ignore-review.yml` reports a review, so that the first workflow runs its check again:

```yaml
name: PR Ignore review

on:
  pull_request_review:
    types: [submitted, dismissed]

permissions: {}

jobs:
  review:
    name: Report the review
    # A review that only comments does not change whether the pull request is approved.
    if: github.event.review.state != 'commented'
    runs-on: ubuntu-latest
    steps:
      - run: echo "The PR Ignore workflow now runs its check again."
```

A review needs a workflow of its own because GitHub gives a workflow that runs on a review of a pull request from a fork a read-only token, which may not run the check again. Reviews take effect once both workflows are on the default branch.

### When a pull request counts as reviewed

PR Ignore follows the rules GitHub applies when a branch requires approval:

* at least one person with write access to the repository has approved the pull request, and
* nobody with write access is requesting changes.

Only the latest review of each person counts, a dismissed review does not count, and neither does a review by the author of the pull request.

### Details

| Output | |
| --- | --- |
| `ignored` | `true` when every changed file matches `.prignore`, so no review is required. |
| `approved` | `true` when the pull request has files that need review and it is approved. |
| `files-needing-review` | JSON array of the changed files that do not match `.prignore`. |

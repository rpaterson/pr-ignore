# PR Ignore
Ignore files in GitHub Pull Requests based on a `.prignore` file versioned in Git. PR Ignore is useful to allow some less-sensitive files in a monorepo to be changed without review (e.g. by AI), while still requiring review on more sensitive files.

Adding a `.prignore` file to your repository and optionally using the associated PR Ignore browser plugin and GitHub Action allows you to configure which paths in your repository need to be reviewed and which can be changed without review. The `.prignore` has patterns which match paths that do not need to be reviewed. When the PR Ignore browser plugin is installed it hides files which match the `.prignore` file from the GitHub Pull Request UI. The PR Ignore GitHub Action succeeds only if a PR has been reviewed or if all files in the PR match the `.prignore` file. 

![The "Files changed" tab with eight files hidden by PR Ignore](docs/screenshots/hidden.png)

## `.prignore` file

`.prignore` files use the same syntax and conventions as [`.gitignore`](https://git-scm.com/docs/gitignore) files. Rules in the `.prignore` file match file paths that do not need to be reviewed. The browser plugin and GitHub Action apply the rules from the `.prignore` files in the pull request's target branch.

```gitignore
# Paths matched here do not need review.
generated/
*.lock
docs/**/*.md
!docs/security/**
```

* **Any directory can have a `.prignore` file.** As with `.gitignore`, its patterns are relative to the directory it is in, and a file deeper in the tree overrides the files above it.
* **The rules come from the tip of the target branch**, never from the pull request itself. A pull request cannot exempt its own files from review: a change to a `.prignore` file takes effect once it has been merged.
* **A change to a `.prignore` file always needs review**, even when a pattern matches the file.
* **A renamed file is ignored only when both its old and its new path match.** Moving a file into an ignored directory needs review.

## Browser Plugin

The optional browser plugin modifies the GitHub Pull Request UI to hide files which do not need to be reviewed. It reads the `.prignore` files in the PR's target branch and removes them from the diff in the "Files changed" tab. Under the "Diff settings" menu there is a setting "Ignored files" with options "Always hide" (the default), "Always show", or "Show for this diff only".

![The "Ignored files" setting in the Diff settings menu](docs/screenshots/settings.png)

* **Always hide** and **Always show** are saved in your browser and apply to every repository.
* **Show for this diff only** shows the ignored files of one pull request, for as long as its tab stays open.

A notice above the diffs says how many files are hidden, and shows them on request. Whenever an ignored file is on display it carries an "Ignored" label, so that you can tell it from the files that need review:

![Ignored files on display, each with an "Ignored" label](docs/screenshots/shown.png)

Some files are never hidden, although they match `.prignore`:

* files with a review comment or conversation on them;
* files with an annotation from a check, such as a GitHub Actions warning;
* the file a link points to (a URL that ends in `#diff-…`).

The plugin works on both versions of the "Files changed" tab that GitHub serves, the new one and the classic one. On the new one, "Ignored files" is a submenu like GitHub's own "Whitespace changes".

### How it reads `.prignore`

The plugin uses the session of the github.com page you are looking at, the same way the page itself loads data. It needs no access token and works for every repository you can open, private ones included. It talks to github.com only, and asks for no browser permission other than storing the "Ignored files" setting.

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
* The automated tests drive Chromium. The Firefox build is made from the same code, but is not tested in Firefox.
* GitHub loads the diffs of a large pull request bit by bit. A file whose diff has not been loaded yet is hidden until GitHub reports a comment or an annotation on it.

## GitHub Action

The GitHub Action should be configured to run on Pull Requests and succeeds if the PR has been reviewed, or if all the files in the PR match the `.prignore` files in the PR's target branch. Configure your GitHub repository Ruleset:
 * Enable "Require a pull request before merging" (but do not require approval)
 * Enable "Require status checks to pass" and add a workflow that calls PR Ignore to the "Required status checks" list

Those rules combine to enable PRs with only files that match your `.prignore` patterns to be merged without waiting for reviewer approval. However PRs that contain files which do not match your `.prignore` patterns will still require a reviewer to approve.

Add this workflow as `.github/workflows/pr-ignore.yml`. The status check to require is the one called `PR Ignore`.

```yaml
name: PR Ignore

on:
  pull_request:
    # "edited" covers a change of the target branch, whose .prignore files apply.
    types: [opened, reopened, synchronize, edited]
  pull_request_review:
    types: [submitted, dismissed]

permissions:
  # Lets a review run the check again.
  actions: write
  contents: read
  pull-requests: read

jobs:
  pr-ignore:
    # After a review, the job runs the check of the pull_request event again instead of
    # checking by itself. It then goes by another name, so that a commit only ever has one
    # check called "PR Ignore".
    name: ${{ github.event_name == 'pull_request_review' && 'Re-run PR Ignore after review' || 'PR Ignore' }}
    runs-on: ubuntu-latest
    steps:
      - uses: rpaterson/pr-ignore@master
```

### When a pull request counts as reviewed

PR Ignore follows the rules GitHub applies when a branch requires approval:

* at least one person with write access to the repository has approved the pull request, and
* nobody with write access is requesting changes.

Only the latest review of each person counts, a dismissed review does not count, and neither does a review by the author of the pull request.

### What happens after a review

GitHub keeps the checks of different events apart. If the workflow simply checked again when a review is submitted, the commit would have two checks called "PR Ignore": the new one, and the one from before the review, which would still say that a review is required and would keep the pull request from merging.

So after an approval, a request for changes or the dismissal of a review, PR Ignore does not produce a result of its own. It starts the existing "PR Ignore" check again, which then takes the review into account. That is what the `actions: write` permission and the two job names in the workflow are for. Reviews that only comment change nothing and are skipped.

GitHub does not give workflows that permission for pull requests from forks. After a review of such a pull request, run the "PR Ignore" check again by hand with "Re-run jobs".

### Details

* **The check fails when in doubt.** If PR Ignore cannot read the pull request, its reviews or the `.prignore` files, the check fails. GitHub lists at most 3,000 changed files of a pull request; files beyond that count as needing review.
* **The result is as fresh as the last event.** The check runs when the pull request is opened, changed or reviewed. If a `.prignore` file in the target branch changes afterwards, open pull requests keep their result until their next event. Enable "Require branches to be up to date before merging" if that matters to you.

| Input | Default | |
| --- | --- | --- |
| `github-token` | `${{ github.token }}` | Token used to read the pull request, its reviews and the `.prignore` files, and to run the check again after a review. |

| Output | |
| --- | --- |
| `ignored` | `true` when every changed file matches `.prignore`, so no review is required. |
| `approved` | `true` when the pull request has files that need review and it is approved. |
| `files-needing-review` | JSON array of the changed files that do not match `.prignore`. |

The outputs are set by the check itself, not by the job that runs after a review.

## Development

PR Ignore is written in TypeScript and runs on Node.js 24, the version of the default GitHub Actions runner.

| Path | |
| --- | --- |
| `packages/core` | Finds and applies `.prignore` files, with [`ignore`](https://www.npmjs.com/package/ignore). Shared by the Action and the plugin. |
| `packages/action` | The GitHub Action. It is bundled into `dist/index.js`, which is committed because GitHub runs Actions straight from the repository. |
| `packages/extension` | The browser plugin. |
| `e2e` | Tests that run the plugin and the Action against github.com. |

```bash
npm ci
```

```bash
npm run build
```

```bash
npm test
```

```bash
npm run lint
```

```bash
npm run typecheck
```

After changing the Action, run `npm run build` and commit `dist/index.js`. CI fails when the bundle is out of date.

### End-to-end tests

```bash
npm run e2e
```

The end-to-end tests load the plugin into Chromium with [Playwright](https://playwright.dev/) and open real pull requests on github.com. Those pull requests are fixtures, kept in [rpaterson/pr-ignore-fixtures](https://github.com/rpaterson/pr-ignore-fixtures) and in a private copy of it. That repository also runs the Action on its pull requests, so they show what PR Ignore does.

GitHub serves the classic "Files changed" tab to visitors and the new one to signed-in users, so the tests run twice:

* **Signed out**, on the classic tab. These tests run anywhere. The tests of the Action need a token for the GitHub API in `GITHUB_TOKEN`; without one they are skipped.
* **Signed in**, on the new tab and on the private repository. These tests sign in as a service user and only run in GitHub Actions, which has its credentials: the repository variable `E2E_GITHUB_USERNAME` and the repository secrets `E2E_GITHUB_PASSWORD` and `E2E_GITHUB_TOTP_SECRET`. The service user needs write access to both fixture repositories. Elsewhere these tests are skipped.

The tests also run every Monday, because GitHub changes its pages without notice. The screenshots in this README are taken by `e2e/tests/screenshots.spec.ts`.

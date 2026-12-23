# PR Ignore

[![End-to-end tests](https://github.com/rpaterson/pr-ignore/actions/workflows/e2e.yml/badge.svg?branch=master)](https://github.com/rpaterson/pr-ignore/actions/workflows/e2e.yml?query=branch%3Amaster)

Ignore files in GitHub Pull Requests based on a `.prignore` file versioned in Git. PR Ignore is useful to allow some less-sensitive files in a monorepo to be changed without review (e.g. by AI), while still requiring review on more sensitive files.

Adding a `.prignore` file to your repository and using the PR Ignore browser plugin allows you to configure which paths in your repository need to be reviewed and which can be changed without review. The `.prignore` has patterns which match paths that do not need to be reviewed. When the PR Ignore browser plugin is installed it hides files which match the `.prignore` file from the GitHub Pull Request UI.

## `.prignore` file

`.prignore` files use the same syntax and conventions as [`.gitignore`](https://git-scm.com/docs/gitignore) files. Rules in the `.prignore` file match file paths that do not need to be reviewed. The browser plugin applies the rules from the `.prignore` files in the pull request's target branch.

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

The browser plugin modifies the GitHub Pull Request UI to hide files which do not need to be reviewed. It reads the `.prignore` files in the PR's target branch and removes them from the diff in the "Files changed" tab. Under the "Diff settings" menu there is a setting "Ignored files" with options "Always hide" (the default), "Always show", or "Show for this diff only".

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

## Why not `linguist-generated`?

GitHub can collapse files in a pull request by itself: the diff of a path that `.gitattributes` marks as [`linguist-generated`](https://docs.github.com/github/administering-a-repository/customizing-how-changed-files-appear-on-github) is replaced by a "Load Diff" button. That is not a safe way to say which files need no review, because GitHub reads `.gitattributes` from the pull request's own branch. The author of a pull request decides what its reviewers see:

* A pull request can mark its own files as generated, and GitHub collapses them at once.
* It can mark `.gitattributes` as generated too, which collapses the change that does this.

A reviewer who skips collapsed files can be led past a malicious change this way. The author of a pull request must not be able to hide files from its reviewers, which is why PR Ignore takes its rules from the target branch:

| | `linguist-generated` in `.gitattributes` | `.prignore` |
|---|---|---|
| Whose rules apply | The pull request's own branch | The tip of the target branch |
| A pull request adds a rule | Its own files are collapsed at once | No effect until it is merged |
| A pull request changes the rules file | The change can be collapsed by its own rule | The change is always shown |
| A rule is added to the target branch | Applies to a pull request once its branch contains the rule | Applies to every open pull request |

GitHub's behaviour was tested in December 2026 on both versions of the "Files changed" tab, with pull requests that [add a rule](https://github.com/rpaterson/pr-ignore-fixtures/pull/10/files), [remove a rule](https://github.com/rpaterson/pr-ignore-fixtures/pull/11/files) and [lack a rule of their target branch](https://github.com/rpaterson/pr-ignore-fixtures/pull/12/files).

## Future improvements

PR Ignore does not enforce review: whether a pull request needs an approval before it can be merged is up to the rules of your repository. A GitHub Action that requires an approval for exactly the files that do not match `.prignore` was built and removed again. [docs/github-action.md](docs/github-action.md) records what was learned and where to pick it up.

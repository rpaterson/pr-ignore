# PR Ignore
Ignore files in GitHub Pull Requests based on a `.prignore` file versioned in Git. PR Ignore is useful to allow some less-sensitive files in a monorepo to be changed without review (e.g. by AI), while still requiring review on more sensitive files.

Adding a `.prignore` file to your repository and using the PR Ignore browser plugin allows you to configure which paths in your repository need to be reviewed and which can be changed without review. The `.prignore` has patterns which match paths that do not need to be reviewed. When the PR Ignore browser plugin is installed it hides files which match the `.prignore` file from the GitHub Pull Request UI.

![The "Files changed" tab with eight files hidden by PR Ignore](docs/screenshots/hidden.png)

## `.prignore` file

`.prignore` files use the same syntax and conventions as [`.gitignore`](https://git-scm.com/docs/gitignore) files. Rules in the `.prignore` file match file paths that do not need to be reviewed. The browser plugin applies the rules from the `.prignore` files in the pull request's target branch.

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

The browser plugin modifies the GitHub Pull Request UI to hide files which do not need to be reviewed. It reads the `.prignore` files in the PR's target branch and removes them from the diff in the "Files changed" tab. Under the "Diff settings" menu there is a setting "Ignored files" with options "Always hide" (the default), "Always show", or "Show for this diff only".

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

## Development

PR Ignore is written in TypeScript. It is built and tested with Node.js 24, the version of the default GitHub Actions runner.

| Path | |
| --- | --- |
| `packages/core` | Finds and applies `.prignore` files, with [`ignore`](https://www.npmjs.com/package/ignore). |
| `packages/extension` | The browser plugin. |
| `e2e` | Tests that run the plugin against github.com. |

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

### End-to-end tests

```bash
npm run e2e
```

The end-to-end tests load the plugin into Chromium with [Playwright](https://playwright.dev/) and open real pull requests on github.com. Those pull requests are fixtures, kept in [rpaterson/pr-ignore-fixtures](https://github.com/rpaterson/pr-ignore-fixtures) and in a private copy of it.

GitHub serves the classic "Files changed" tab to visitors and the new one to signed-in users, so the tests run twice:

* **Signed out**, on the classic tab. These tests run anywhere.
* **Signed in**, on the new tab and on the private repository. These tests sign in as a service user and only run in GitHub Actions, which has its credentials: the repository variable `E2E_GITHUB_USERNAME` and the repository secrets `E2E_GITHUB_PASSWORD` and `E2E_GITHUB_TOTP_SECRET`. The service user needs write access to both fixture repositories. Elsewhere these tests are skipped.

The tests also run every Monday, because GitHub changes its pages without notice. The screenshots in this README are taken by `e2e/tests/screenshots.spec.ts`.

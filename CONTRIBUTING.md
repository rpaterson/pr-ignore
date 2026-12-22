# Contributing to PR Ignore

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

## End-to-end tests

```bash
npm run e2e
```

The end-to-end tests load the plugin into Chromium with [Playwright](https://playwright.dev/) and open real pull requests on github.com. Those pull requests are fixtures, kept in [rpaterson/pr-ignore-fixtures](https://github.com/rpaterson/pr-ignore-fixtures) and in a private copy of it. That repository also runs the Action on its pull requests, so they show what PR Ignore does.

GitHub serves the classic "Files changed" tab to visitors and the new one to signed-in users, so the tests run twice:

* **Signed out**, on the classic tab. These tests run anywhere. The tests of the Action need a token for the GitHub API in `GITHUB_TOKEN`; without one they are skipped.
* **Signed in**, on the new tab and on the private repository. These tests sign in as a service user and only run in GitHub Actions, which has its credentials: the repository variable `E2E_GITHUB_USERNAME` and the repository secrets `E2E_GITHUB_PASSWORD` and `E2E_GITHUB_TOTP_SECRET`. The service user needs write access to both fixture repositories. Elsewhere these tests are skipped.

The tests also run every Monday, because GitHub changes its pages without notice. The screenshots in the README are taken by `e2e/tests/screenshots.spec.ts`, which also draws the red ellipses around the parts that PR Ignore adds.

## Dependency updates

[Dependabot](.github/dependabot.yml) opens pull requests for new versions of the npm packages and of the GitHub Actions that the workflows use: at most one pull request for each of the two per week, and only for versions that have been out for 7 days. Security updates do not wait.

Two things need a hand on these pull requests:

* **The Action bundle.** When an update changes a package that the Action bundles, run `npm run build` and commit `dist/index.js` to the pull request, or CI fails.
* **The signed-in end-to-end tests.** GitHub does not give the repository's secrets to workflows that Dependabot triggers, so these tests are skipped. They run once you push a commit of your own to the pull request, or if `E2E_GITHUB_PASSWORD` and `E2E_GITHUB_TOTP_SECRET` are also stored as Dependabot secrets.

In the workflows, actions are pinned to a commit, with the version in a comment. Dependabot updates both.

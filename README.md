# PR Ignore
Ignore files in GitHub Pull Requests based on a `.prignore` file versioned in Git. PR Ignore is useful to allow some less-sensitive files in a monorepo to be changed without review (e.g. by AI), while still requiring review on more sensitive files.

Adding a `.prignore` file to your repository and optionally using the associated PR Ignore browser plugin and GitHub Action allows you to configure which paths in your repository need to be reviewed and which can be changed without review. The `.prignore` has patterns which match paths that do not need to be reviewed. When the PR Ignore browser plugin is installed it hides files which match the `.prignore` file from the GitHub Pull Request UI. The PR Ignore GitHub Action succeeds only if a PR has been reviewed or if all files in the PR match the `.prignore` file. 

## `.prignore` file

`.prignore` files use the same syntax and conventions as [`.gitignore`](https://git-scm.com/docs/gitignore) files. Rules in the `.prignore` file match file paths that do not need to be reviewed. The browser plugin and GitHub Action apply the rules from the `.prignore` files in the pull request's target branch.

## Browser Plugin

The optional browser plugin modifies the GitHub Pull Request UI to hide files which do not need to be reviewed. It reads the `.prignore` files in the PR's target branch and removes them from the diff in the "Files changed" tab. Under the "Diff settings" menu there is a setting "Ignored files" with options "Always hide" (the default), "Always show", or "Show for this diff only".

## GitHub Action

The GitHub Action should be configured to run on Pull Requests and succeeds if the PR has been reviewed, or if all the files in the PR match the `.prignore` files in the PR's target branch. Configure your GitHub repository Ruleset:
 * Enable "Require a pull request before merging" (but do not require approval)
 * Enable "Require status checks to pass" and add a workflow that calls PR Ignore to the "Required status checks" list

Those rules combine to enable PRs with only files that match your `.prignore` patterns to be merged without waiting for reviewer approval. However PRs that contain files which do not match your `.prignore` patterns will still require a reviewer to approve.

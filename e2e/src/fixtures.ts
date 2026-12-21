/**
 * The pull requests the tests look at. They live in two repositories made for this purpose,
 * one public and one private, with the same content.
 *
 * The target branch of the pull requests has these `.prignore` files:
 *
 *     .prignore                  generated/
 *                                *.lock
 *                                docs/**\/*.md
 *                                !docs/security/**
 *     packages/app/.prignore     /snapshots/
 */
import { createHash } from 'node:crypto';

export const PUBLIC_REPOSITORY = 'rpaterson/pr-ignore-fixtures';
export const PRIVATE_REPOSITORY = 'rpaterson/pr-ignore-fixtures-private';

/** Pull request 1 in both repositories: a mix of files that do and do not need review. */
export const MIXED = {
  number: 1,
  /** Files that match `.prignore` and have nothing on them to look at. */
  hidden: [
    'deps.lock',
    'docs/guide/intro.md',
    'generated/api-client.ts',
    'generated/new-file.ts',
    // Renamed from generated/old-name.ts: both paths are ignored.
    'generated/new-name.ts',
    // Deleted.
    'generated/removed.ts',
    'generated/schema.json',
    // Ignored by packages/app/.prignore.
    'packages/app/snapshots/home.snap',
  ],
  /** Files that match `.prignore`, but carry a review comment or a check annotation. */
  ignoredButShown: ['generated/with-annotation.ts', 'generated/with-comment.ts'],
  /** Files that need review. */
  reviewable: [
    // Changes to .prignore always need review. This one adds "src/" on the pull request's
    // own branch, which must not have any effect.
    '.prignore',
    // Excluded from "docs/**/*.md" by "!docs/security/**".
    'docs/security/policy.md',
    // Renamed from src/util.ts, which is not ignored.
    'generated/util.ts',
    'packages/app/src/index.ts',
    'src/main.ts',
    // Deleted.
    'src/removed.ts',
  ],
  /** Directories of the file tree in which every file is hidden. */
  emptyDirectories: ['docs/guide', 'packages/app/snapshots'],
} as const;

/** Pull request 2 in the public repository: every file matches `.prignore`. */
export const ONLY_IGNORED = {
  number: 2,
  hidden: ['deps.lock', 'generated/schema.json'],
} as const;

/** Pull request 3 in the public repository: needs review, and has been approved. */
export const APPROVED = { number: 3 } as const;

/** GitHub names the diff of a file after the SHA-256 of its path. */
export function digest(path: string): string {
  return createHash('sha256').update(path).digest('hex');
}

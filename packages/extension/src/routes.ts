/** A pull request, as identified by the URL of one of its pages. */
export interface PullRequestRoute {
  owner: string;
  repo: string;
  number: number;
}

/**
 * Pages of a pull request that show a diff: "Files changed" on the classic page (`/files`)
 * and the new one (`/changes`), optionally narrowed to a commit range, and the diff of a
 * single commit (`/commits/<sha>`).
 */
const DIFF_ROUTE = /^\/([^/]+)\/([^/]+)\/pull\/(\d+)\/(?:files|changes|commits\/[0-9a-f]+)(?:\/|$)/;

/** Parses the path of a pull request page that shows a diff; `undefined` for other pages. */
export function parseDiffRoute(pathname: string): PullRequestRoute | undefined {
  const match = DIFF_ROUTE.exec(pathname);
  if (!match) return undefined;
  const [, owner, repo, number] = match as unknown as [string, string, string, string];
  return { owner, repo, number: Number(number) };
}

/** A stable key for a pull request, used to remember per-pull-request state. */
export function routeKey({ owner, repo, number }: PullRequestRoute): string {
  return `${owner}/${repo}#${number}`;
}

/**
 * Reads repository content through github.com itself, the way GitHub's own pages do.
 *
 * Requests go to the same origin as the page, so the browser attaches the signed-in user's
 * session. Private repositories work without a personal access token, and nothing is ever
 * sent anywhere but GitHub.
 */

export interface Repository {
  owner: string;
  repo: string;
}

export type Fetch = (url: string, init?: RequestInit) => Promise<Response>;

/** Thrown when GitHub answers a request with an unexpected status or body. */
export class SessionError extends Error {}

export class GitHubSession {
  readonly #fetch: Fetch;
  readonly #origin: string;

  constructor(fetch: Fetch, origin = 'https://github.com') {
    this.#fetch = fetch;
    this.#origin = origin;
  }

  /** The commit a branch currently points to. */
  async branchCommit(repository: Repository, branch: string): Promise<string> {
    const response = await this.#get(repository, `tree/${encodePath(branch)}`, {
      Accept: 'application/json',
    });
    const body = (await response.json()) as {
      payload?: { codeViewTreeRoute?: { refInfo?: { currentOid?: unknown } } };
    };
    const oid = body.payload?.codeViewTreeRoute?.refInfo?.currentOid;
    if (typeof oid !== 'string' || oid === '') {
      throw new SessionError(`GitHub did not say which commit ${branch} points to`);
    }
    return oid;
  }

  /** Every file path in the tree of a commit. */
  async listPaths(repository: Repository, commit: string): Promise<string[]> {
    const response = await this.#get(repository, `tree-list/${commit}`, {
      Accept: 'application/json',
      'X-Requested-With': 'XMLHttpRequest',
    });
    const body = (await response.json()) as { paths?: unknown };
    if (!Array.isArray(body.paths)) throw new SessionError('GitHub did not list the files');
    return body.paths.filter((path): path is string => typeof path === 'string');
  }

  /** The content of a file at a branch or commit; `undefined` when there is no such file. */
  async readFile(repository: Repository, ref: string, path: string): Promise<string | undefined> {
    const url = this.#url(repository, `raw/${encodePath(ref)}/${encodePath(path)}`);
    const response = await this.#fetch(url);
    if (response.status === 404) return undefined;
    if (!response.ok) throw new SessionError(`GitHub answered ${response.status} for ${path}`);
    return response.text();
  }

  async #get(
    repository: Repository,
    path: string,
    headers: Record<string, string>,
  ): Promise<Response> {
    const response = await this.#fetch(this.#url(repository, path), { headers });
    if (!response.ok) throw new SessionError(`GitHub answered ${response.status} for ${path}`);
    return response;
  }

  #url({ owner, repo }: Repository, path: string): string {
    return `${this.#origin}/${encodeURIComponent(owner)}/${encodeURIComponent(repo)}/${path}`;
  }
}

/** Encodes each segment of a slash-separated path, keeping the slashes. */
function encodePath(path: string): string {
  return path.split('/').map(encodeURIComponent).join('/');
}

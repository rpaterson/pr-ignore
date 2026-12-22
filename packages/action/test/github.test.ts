import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { getOctokit } from '@actions/github';
import { createGitHubApi, createWorkflowRunsApi } from '../src/github.ts';

const PR = { owner: 'octo', repo: 'repo', number: 7 };
const API = 'https://api.github.com';

type Route = (url: URL) => { status?: number; body: unknown; headers?: Record<string, string> };

/** A GitHub API stand-in: answers each request from `routes`, keyed by "METHOD /path". */
function apiWith(routes: Record<string, Route>) {
  const requests: string[] = [];
  const fetch = async (input: string | URL | Request, init?: RequestInit): Promise<Response> => {
    const url = new URL(typeof input === 'string' || input instanceof URL ? input : input.url);
    const key = `${init?.method ?? 'GET'} ${url.pathname}`;
    requests.push(`${key}${url.search}`);
    const route = routes[key];
    if (!route) {
      return Response.json({ message: 'Not Found' }, { status: 404 });
    }
    const { status = 200, body, headers = {} } = route(url);
    return Response.json(body, { status, headers });
  };
  const octokit = getOctokit('token', { request: { fetch } });
  return {
    api: createGitHubApi(octokit),
    // Run 900 is the one the job is part of.
    runs: createWorkflowRunsApi(octokit, PR, 900),
    requests,
  };
}

const base64 = (text: string) => Buffer.from(text).toString('base64');

describe('createGitHubApi', () => {
  it('reads the pull request', async () => {
    const { api } = apiWith({
      'GET /repos/octo/repo/pulls/7': () => ({
        body: { user: { login: 'author' }, base: { ref: 'main' }, changed_files: 3 },
      }),
    });
    assert.deepEqual(await api.getPullRequest(PR), {
      author: 'author',
      baseRef: 'main',
      changedFileCount: 3,
    });
  });

  it('lists changed files across pages, with the previous path of renames', async () => {
    const { api } = apiWith({
      'GET /repos/octo/repo/pulls/7/files': (url) =>
        url.searchParams.get('page') === '2'
          ? { body: [{ filename: 'b.ts', previous_filename: 'a.ts', status: 'renamed' }] }
          : {
              body: [{ filename: 'src/main.ts', status: 'modified' }],
              headers: {
                link: `<${API}/repos/octo/repo/pulls/7/files?per_page=100&page=2>; rel="next"`,
              },
            },
    });
    assert.deepEqual(await api.listChangedFiles(PR), [
      { path: 'src/main.ts', previousPath: undefined },
      { path: 'b.ts', previousPath: 'a.ts' },
    ]);
  });

  describe('readPrIgnoreFiles', () => {
    const candidates = new Set(['.prignore', 'packages/app/.prignore', 'docs/.prignore']);

    it('reads the candidates that exist, from the commit at the tip of the branch', async () => {
      const { api, requests } = apiWith({
        'GET /repos/octo/repo/branches/main': () => ({ body: { commit: { sha: 'c0ffee' } } }),
        'GET /repos/octo/repo/git/trees/c0ffee': () => ({
          body: {
            truncated: false,
            tree: [
              { path: '.prignore', type: 'blob', mode: '100644', sha: 'blob-root' },
              { path: 'packages/app/.prignore', type: 'blob', mode: '100644', sha: 'blob-app' },
              { path: 'other/.prignore', type: 'blob', mode: '100644', sha: 'blob-other' },
              { path: 'docs/.prignore', type: 'blob', mode: '120000', sha: 'blob-symlink' },
              { path: 'packages', type: 'tree', mode: '040000', sha: 'tree' },
            ],
          },
        }),
        'GET /repos/octo/repo/git/blobs/blob-root': () => ({
          body: { content: base64('generated/\n'), encoding: 'base64' },
        }),
        'GET /repos/octo/repo/git/blobs/blob-app': () => ({
          body: { content: base64('/snapshots/\n'), encoding: 'base64' },
        }),
      });

      assert.deepEqual(await api.readPrIgnoreFiles(PR, 'main', candidates), [
        { path: '.prignore', content: 'generated/\n' },
        { path: 'packages/app/.prignore', content: '/snapshots/\n' },
      ]);
      assert.ok(requests.includes('GET /repos/octo/repo/git/trees/c0ffee?recursive=true'));
      assert.ok(!requests.some((request) => request.includes('blob-other')), 'not a candidate');
      assert.ok(!requests.some((request) => request.includes('blob-symlink')), 'not a file');
    });

    it('asks for each candidate when the tree is too large to list', async () => {
      const { api, requests } = apiWith({
        'GET /repos/octo/repo/branches/main': () => ({ body: { commit: { sha: 'c0ffee' } } }),
        'GET /repos/octo/repo/git/trees/c0ffee': () => ({ body: { truncated: true, tree: [] } }),
        'GET /repos/octo/repo/contents/.prignore': () => ({
          body: { type: 'file', content: base64('*.lock\n'), encoding: 'base64' },
        }),
        'GET /repos/octo/repo/contents/docs/.prignore': () => ({ body: [{ type: 'file' }] }),
      });

      assert.deepEqual(await api.readPrIgnoreFiles(PR, 'main', candidates), [
        { path: '.prignore', content: '*.lock\n' },
      ]);
      assert.ok(requests.includes('GET /repos/octo/repo/contents/.prignore?ref=c0ffee'));
    });
  });

  it('lists reviews', async () => {
    const { api } = apiWith({
      'GET /repos/octo/repo/pulls/7/reviews': () => ({
        body: [
          { user: { login: 'maintainer' }, state: 'APPROVED' },
          { user: null, state: 'COMMENTED' },
        ],
      }),
    });
    assert.deepEqual(await api.listReviews(PR), [{ reviewer: 'maintainer', state: 'APPROVED' }]);
  });

  describe('hasWriteAccess', () => {
    const permission = (value: string) =>
      apiWith({
        'GET /repos/octo/repo/collaborators/someone/permission': () => ({
          body: { permission: value },
        }),
      }).api.hasWriteAccess(PR, 'someone');

    it('accepts admin and write permission', async () => {
      assert.equal(await permission('admin'), true);
      assert.equal(await permission('write'), true);
    });

    it('rejects read and no permission', async () => {
      assert.equal(await permission('read'), false);
      assert.equal(await permission('none'), false);
    });

    it('rejects accounts GitHub does not know as collaborators', async () => {
      assert.equal(await apiWith({}).api.hasWriteAccess(PR, 'some-bot[bot]'), false);
    });

    it('fails on any other error, rather than guessing', async () => {
      const { api } = apiWith({
        'GET /repos/octo/repo/collaborators/someone/permission': () => ({
          status: 403,
          body: { message: 'Resource not accessible by integration' },
        }),
      });
      await assert.rejects(api.hasWriteAccess(PR, 'someone'), /Resource not accessible/);
    });
  });
});

describe('createWorkflowRunsApi', () => {
  const run = (id: number, extra: object = {}) => ({
    id,
    run_number: id,
    event: 'pull_request',
    status: 'completed',
    conclusion: 'success',
    html_url: `https://github.com/octo/repo/actions/runs/${id}`,
    ...extra,
  });

  it('lists the runs of its own workflow for a commit, newest first', async () => {
    const { runs, requests } = apiWith({
      'GET /repos/octo/repo/actions/runs/900': () => ({ body: { workflow_id: 42 } }),
      'GET /repos/octo/repo/actions/workflows/42/runs': () => ({
        body: {
          workflow_runs: [
            run(5),
            run(900, { event: 'workflow_run', status: 'in_progress', conclusion: null }),
            run(8),
          ],
        },
      }),
    });

    assert.deepEqual(await runs.listRuns('c0ffee'), [
      {
        id: 900,
        event: 'workflow_run',
        completed: false,
        conclusion: null,
        url: 'https://github.com/octo/repo/actions/runs/900',
      },
      {
        id: 8,
        event: 'pull_request',
        completed: true,
        conclusion: 'success',
        url: 'https://github.com/octo/repo/actions/runs/8',
      },
      {
        id: 5,
        event: 'pull_request',
        completed: true,
        conclusion: 'success',
        url: 'https://github.com/octo/repo/actions/runs/5',
      },
    ]);
    assert.ok(
      requests.includes(
        'GET /repos/octo/repo/actions/workflows/42/runs?head_sha=c0ffee&per_page=100',
      ),
    );

    await runs.listRuns('c0ffee');
    assert.equal(
      requests.filter((request) => request === 'GET /repos/octo/repo/actions/runs/900').length,
      1,
      'looks up its workflow once',
    );
  });

  it('reads one run', async () => {
    const { runs } = apiWith({
      'GET /repos/octo/repo/actions/runs/8': () => ({
        body: run(8, { status: 'queued', conclusion: null }),
      }),
    });
    assert.deepEqual(await runs.getRun(8), {
      id: 8,
      event: 'pull_request',
      completed: false,
      conclusion: null,
      url: 'https://github.com/octo/repo/actions/runs/8',
    });
  });

  const target = {
    id: 8,
    event: 'pull_request',
    completed: true,
    conclusion: 'success',
    url: 'https://github.com/octo/repo/actions/runs/8',
  };

  it('runs a run again', async () => {
    const { runs, requests } = apiWith({
      'POST /repos/octo/repo/actions/runs/8/rerun': () => ({ status: 201, body: {} }),
    });
    await runs.rerun(target);
    assert.deepEqual(requests, ['POST /repos/octo/repo/actions/runs/8/rerun']);
  });

  it('explains what to do when the token may not run it again', async () => {
    const { runs } = apiWith({
      'POST /repos/octo/repo/actions/runs/8/rerun': () => ({
        status: 403,
        body: { message: 'Resource not accessible by integration' },
      }),
    });
    await assert.rejects(
      runs.rerun(target),
      /"actions: write" permission.*by hand at https:\/\/github\.com\/octo\/repo\/actions\/runs\/8/,
    );
  });

  it('passes other errors on', async () => {
    const { runs } = apiWith({
      'POST /repos/octo/repo/actions/runs/8/rerun': () => ({
        status: 422,
        body: { message: 'This workflow run cannot be retried' },
      }),
    });
    await assert.rejects(runs.rerun(target), /cannot be retried/);
  });
});

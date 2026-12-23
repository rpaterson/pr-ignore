import assert from 'node:assert/strict';
import { test } from 'node:test';
import { GitHubSession, SessionError } from '../src/session.ts';

const repository = { owner: 'octo', repo: 'demo' };

/** A session whose requests are answered by `respond` and recorded in `requests`. */
function session(respond: (url: string) => Response) {
  const requests: { url: string; headers: Record<string, string> }[] = [];
  const github = new GitHubSession(async (url, init) => {
    requests.push({ url, headers: { ...(init?.headers as Record<string, string>) } });
    return respond(url);
  });
  return { github, requests };
}

test('asks the tree page which commit a branch points to', async () => {
  const { github, requests } = session(() =>
    Response.json({ payload: { codeViewTreeRoute: { refInfo: { currentOid: 'abc123' } } } }),
  );
  assert.equal(await github.branchCommit(repository, 'release/1.x'), 'abc123');
  assert.deepEqual(requests, [
    {
      url: 'https://github.com/octo/demo/tree/release/1.x',
      headers: { Accept: 'application/json' },
    },
  ]);
});

test('fails when GitHub does not name the commit', async () => {
  const { github } = session(() => Response.json({ payload: {} }));
  await assert.rejects(github.branchCommit(repository, 'main'), SessionError);
});

test('lists the files of a commit the way the file finder does', async () => {
  const { github, requests } = session(() => Response.json({ paths: ['.prignore', 'src/a.ts'] }));
  assert.deepEqual(await github.listPaths(repository, 'abc123'), ['.prignore', 'src/a.ts']);
  assert.deepEqual(requests, [
    {
      url: 'https://github.com/octo/demo/tree-list/abc123',
      headers: { Accept: 'application/json', 'X-Requested-With': 'XMLHttpRequest' },
    },
  ]);
});

test('fails when a request is refused', async () => {
  const { github } = session(() => new Response('', { status: 400 }));
  await assert.rejects(github.listPaths(repository, 'abc123'), /400/);
});

test('reads a file and escapes its path', async () => {
  const { github, requests } = session(() => new Response('dist/\n'));
  assert.equal(await github.readFile(repository, 'abc123', 'my docs/#1/.prignore'), 'dist/\n');
  assert.equal(
    requests[0]?.url,
    'https://github.com/octo/demo/raw/abc123/my%20docs/%231/.prignore',
  );
});

test('reports a file that does not exist as such', async () => {
  const { github } = session(() => new Response('Not found', { status: 404 }));
  assert.equal(await github.readFile(repository, 'abc123', '.prignore'), undefined);
});

test('fails when a file cannot be read for another reason', async () => {
  const { github } = session(() => new Response('', { status: 500 }));
  await assert.rejects(github.readFile(repository, 'abc123', '.prignore'), /500/);
});

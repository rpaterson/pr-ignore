import assert from 'node:assert/strict';
import { test } from 'node:test';
import { PrIgnoreLoader } from '../src/loader.ts';
import type { GitHubSession } from '../src/session.ts';

const repository = { owner: 'octo', repo: 'demo' };

/** A repository with one commit per entry of `commits`; the branch points to the last one. */
function github(commits: Record<string, Record<string, string>>) {
  const calls: string[] = [];
  const state = { listable: true, commits };
  const session = {
    async branchCommit(_: unknown, branch: string) {
      calls.push(`commit ${branch}`);
      if (!state.listable) throw new Error('no listing');
      return Object.keys(state.commits).at(-1) as string;
    },
    async listPaths(_: unknown, commit: string) {
      calls.push(`list ${commit}`);
      return Object.keys(state.commits[commit] ?? {});
    },
    async readFile(_: unknown, ref: string, path: string) {
      calls.push(`read ${ref} ${path}`);
      const files = state.commits[ref] ?? Object.values(state.commits).at(-1);
      return files?.[path];
    },
  } as unknown as GitHubSession;
  return { session, calls, state };
}

function memory() {
  const items = new Map<string, string>();
  return {
    items,
    getItem: (key: string) => items.get(key) ?? null,
    setItem: (key: string, value: string) => void items.set(key, value),
  };
}

const settled = () => new Promise((resolve) => setTimeout(resolve, 0));

test('reads the .prignore files that apply to the changed paths', async () => {
  const { session, calls } = github({
    c1: {
      '.prignore': 'dist/\n',
      'packages/app/.prignore': '/snapshots/\n',
      'packages/other/.prignore': '*\n',
      'src/main.ts': '',
    },
  });
  const loader = new PrIgnoreLoader(session, repository, 'main');
  const rules = await loader.rulesFor(['packages/app/snapshots/a.snap', 'dist/index.js']);

  assert.equal(rules.ignores('dist/index.js'), true);
  assert.equal(rules.ignores('packages/app/snapshots/a.snap'), true);
  assert.equal(rules.ignores('packages/app/src/a.ts'), false);
  assert.deepEqual(calls.sort(), [
    'commit main',
    'list c1',
    'read c1 .prignore',
    'read c1 packages/app/.prignore',
  ]);
});

test('reads every file once, however often it is asked', async () => {
  const { session, calls } = github({ c1: { '.prignore': 'dist/\n', 'docs/.prignore': '*.md\n' } });
  const loader = new PrIgnoreLoader(session, repository, 'main');
  const [first] = await Promise.all([loader.rulesFor(['dist/a.js']), loader.rulesFor(['b.js'])]);
  assert.equal(await loader.rulesFor(['dist/a.js']), first);

  const more = await loader.rulesFor(['dist/a.js', 'docs/intro.md']);
  assert.equal(more.ignores('docs/intro.md'), true);
  assert.deepEqual(calls, [
    'commit main',
    'list c1',
    'read c1 .prignore',
    'read c1 docs/.prignore',
  ]);
});

test('ignores nothing in a repository without .prignore files', async () => {
  const { session, calls } = github({ c1: { 'src/main.ts': '' } });
  const rules = await new PrIgnoreLoader(session, repository, 'main').rulesFor(['src/main.ts']);
  assert.equal(rules.ignores('src/main.ts'), false);
  assert.deepEqual(calls, ['commit main', 'list c1']);
});

test('asks for the files by name when GitHub will not list the branch', async () => {
  const { session, calls, state } = github({ c1: { '.prignore': 'dist/\n' } });
  state.listable = false;
  const rules = await new PrIgnoreLoader(session, repository, 'main').rulesFor(['dist/sub/a.js']);
  assert.equal(rules.ignores('dist/sub/a.js'), true);
  assert.deepEqual(calls.sort(), [
    'commit main',
    'read main .prignore',
    'read main dist/.prignore',
    'read main dist/sub/.prignore',
  ]);
});

test('reports a file that cannot be read, and tries again next time', async () => {
  const { session } = github({ c1: { '.prignore': 'dist/\n' } });
  const readFile = session.readFile.bind(session);
  let failures = 1;
  session.readFile = (...args) =>
    failures-- > 0 ? Promise.reject(new Error('offline')) : readFile(...args);

  const loader = new PrIgnoreLoader(session, repository, 'main');
  await assert.rejects(loader.rulesFor(['dist/a.js']), /offline/);
  assert.equal((await loader.rulesFor(['dist/a.js'])).ignores('dist/a.js'), true);
});

test('starts from what the tab remembers and reads nothing again', async () => {
  const cache = memory();
  const { session } = github({ c1: { '.prignore': 'dist/\n' } });
  await new PrIgnoreLoader(session, repository, 'main', { cache }).rulesFor(['dist/a.js']);

  const next = github({ c1: { '.prignore': 'dist/\n' } });
  let changes = 0;
  const loader = new PrIgnoreLoader(next.session, repository, 'main', {
    cache,
    onChange: () => changes++,
  });
  assert.equal((await loader.rulesFor(['dist/a.js'])).ignores('dist/a.js'), true);
  await settled();
  // Only checks that the branch is still where it was.
  assert.deepEqual(next.calls, ['commit main', 'list c1']);
  assert.equal(changes, 0);
});

test('notices that the branch has moved on since it was remembered', async () => {
  const cache = memory();
  const { session } = github({ c1: { '.prignore': 'dist/\n' } });
  await new PrIgnoreLoader(session, repository, 'main', { cache }).rulesFor(['dist/a.js']);

  const next = github({ c1: { '.prignore': 'dist/\n' }, c2: { '.prignore': 'build/\n' } });
  let changes = 0;
  const loader = new PrIgnoreLoader(next.session, repository, 'main', {
    cache,
    onChange: () => changes++,
  });
  assert.equal((await loader.rulesFor(['dist/a.js'])).ignores('dist/a.js'), true);
  await settled();
  assert.equal(changes, 1);
  const rules = await loader.rulesFor(['dist/a.js', 'build/a.js']);
  assert.equal(rules.ignores('dist/a.js'), false);
  assert.equal(rules.ignores('build/a.js'), true);
});

test('checks the branch again after a while', async () => {
  const { session, state } = github({ c1: { '.prignore': 'dist/\n' } });
  let now = 0;
  let changes = 0;
  const loader = new PrIgnoreLoader(session, repository, 'main', {
    maxAge: 1000,
    now: () => now,
    onChange: () => changes++,
  });
  await loader.rulesFor(['dist/a.js']);

  state.commits = { ...state.commits, c2: { '.prignore': 'build/\n' } };
  now = 500;
  await loader.rulesFor(['dist/a.js']);
  await settled();
  assert.equal(changes, 0);

  now = 1500;
  assert.equal((await loader.rulesFor(['dist/a.js'])).ignores('dist/a.js'), true);
  await settled();
  assert.equal(changes, 1);
  assert.equal((await loader.rulesFor(['dist/a.js'])).ignores('dist/a.js'), false);
});

test('keeps separate memories per repository and branch', async () => {
  const cache = memory();
  const { session } = github({ c1: { '.prignore': 'dist/\n' } });
  await new PrIgnoreLoader(session, repository, 'main', { cache }).rulesFor(['dist/a.js']);
  assert.deepEqual([...cache.items.keys()].sort(), [
    'pr-ignore:branch:octo/demo:main',
    'pr-ignore:file:octo/demo:c1:.prignore',
  ]);
});

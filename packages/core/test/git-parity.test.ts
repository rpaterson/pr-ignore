/**
 * Checks that nested `.prignore` files behave exactly like nested `.gitignore` files by
 * comparing `PrIgnore` with what Git itself reports as ignored for the same tree.
 */
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { after, before, describe, it } from 'node:test';
import { PrIgnore, type PrIgnoreSource } from '../src/index.ts';

/** Ignore files of the scenario, keyed by the directory they live in (`''` is the root). */
const IGNORE_FILES: Record<string, string> = {
  '': [
    '# Root rules',
    'generated/',
    '*.lock',
    '/build',
    'docs/**/*.md',
    '!docs/security/**',
    'logs/*.log',
    '**/tmp/',
    'trailing-space.txt   ',
    '\\#hash.txt',
    'vendor/',
  ].join('\n'),
  docs: ['!keep.md', 'drafts/', '/top-only.txt'].join('\n'),
  'docs/security': ['*.md', '!policy.md'].join('\n'),
  'packages/app': [
    '/snapshots/',
    '*.snap',
    'fixtures/data.json',
    '!src/keep.snap',
    '**/cache/**',
  ].join('\n'),
  'packages/app/src': ['!important.lock', 'local/'].join('\n'),
  vendor: ['!kept.txt'].join('\n'),
  'we[i]rd*dir': ['out/', '*.gen'].join('\n'),
};

const FILES = [
  'README.md',
  'build',
  'src/build',
  'deps.lock',
  '#hash.txt',
  'trailing-space.txt',
  'generated/a.ts',
  'generated/deep/b.ts',
  'src/generated',
  'src/generated-file.ts',
  'logs/app.log',
  'logs/deep/app.log',
  'src/tmp/x.txt',
  'tmp/y.txt',
  'docs/guide/intro.md',
  'docs/keep.md',
  'docs/guide/keep.md',
  'docs/drafts/a.txt',
  'docs/guide/drafts/b.txt',
  'docs/top-only.txt',
  'docs/guide/top-only.txt',
  'docs/security/policy.md',
  'docs/security/other.md',
  'docs/security/notes.txt',
  'packages/app/snapshots/home.txt',
  'packages/app/src/snapshots/home.txt',
  'packages/app/src/a.snap',
  'packages/app/src/keep.snap',
  'packages/app/fixtures/data.json',
  'packages/app/src/fixtures/data.json',
  'packages/app/cache/x',
  'packages/app/src/cache/deep/y',
  'packages/app/src/important.lock',
  'packages/app/src/other.lock',
  'packages/app/src/local/z.ts',
  'packages/app/local/z.ts',
  'packages/other/a.snap',
  'packages/other/snapshots/home.txt',
  'vendor/lib.js',
  'vendor/kept.txt',
  'we[i]rd*dir/out/a.js',
  'we[i]rd*dir/a.gen',
  'weird-dir/out/a.js',
  'weird-dir/a.gen',
];

describe('parity with git', () => {
  let repo: string;

  before(() => {
    repo = mkdtempSync(join(tmpdir(), 'pr-ignore-parity-'));
    execFileSync('git', ['init', '--quiet', repo]);
    const write = (path: string, content: string) => {
      mkdirSync(dirname(join(repo, path)), { recursive: true });
      writeFileSync(join(repo, path), content);
    };
    for (const [dir, content] of Object.entries(IGNORE_FILES)) {
      write(join(dir, '.gitignore'), `${content}\n`);
    }
    for (const file of FILES) write(file, '');
  });

  after(() => rmSync(repo, { recursive: true, force: true }));

  it('ignores exactly the files Git ignores', () => {
    const listed = execFileSync(
      'git',
      ['ls-files', '--others', '--ignored', '--exclude-standard', '-z'],
      { cwd: repo, encoding: 'utf8' },
    );
    const ignoredByGit = new Set(listed.split('\0').filter(Boolean));

    const sources: PrIgnoreSource[] = Object.entries(IGNORE_FILES).map(([dir, content]) => ({
      path: dir === '' ? '.prignore' : `${dir}/.prignore`,
      content,
    }));
    const prIgnore = new PrIgnore(sources);

    const expected = FILES.filter((file) => ignoredByGit.has(file));
    const actual = FILES.filter((file) => prIgnore.ignores(file));
    assert.deepEqual(actual, expected);
    // Guard against a scenario that proves nothing.
    assert.ok(expected.length > 10 && expected.length < FILES.length - 10);
  });
});

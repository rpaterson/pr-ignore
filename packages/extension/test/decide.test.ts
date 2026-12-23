import assert from 'node:assert/strict';
import { test } from 'node:test';
import { PrIgnore } from '@pr-ignore/core';
import { decide } from '../src/decide.ts';
import type { DiffFile } from '../src/pages/page.ts';

const rules = new PrIgnore([{ path: '.prignore', content: 'generated/\n' }]);

function file(path: string, facts: Partial<DiffFile> = {}): DiffFile {
  return { digest: path, path, previousPathUnknown: false, hasMarkers: false, ...facts };
}

const paths = (files: DiffFile[]) => files.map((each) => each.path);

test('hides the files that match .prignore', () => {
  const files = [file('generated/api.ts'), file('src/main.ts')];
  const { ignored, hidden } = decide(files, rules, { mode: 'hide' });
  assert.deepEqual(paths(ignored), ['generated/api.ts']);
  assert.deepEqual(paths(hidden), ['generated/api.ts']);
});

test('hides nothing when ignored files are to be shown', () => {
  const files = [file('generated/api.ts'), file('src/main.ts')];
  for (const mode of ['show', 'show-once'] as const) {
    const { ignored, hidden } = decide(files, rules, { mode });
    assert.deepEqual(paths(ignored), ['generated/api.ts']);
    assert.deepEqual(hidden, []);
  }
});

test('keeps a file with a conversation or a check annotation visible', () => {
  const files = [file('generated/api.ts', { hasMarkers: true }), file('generated/b.ts')];
  const { ignored, hidden } = decide(files, rules, { mode: 'hide' });
  assert.deepEqual(paths(ignored), ['generated/api.ts', 'generated/b.ts']);
  assert.deepEqual(paths(hidden), ['generated/b.ts']);
});

test('keeps the file the page was opened for visible', () => {
  const files = [file('generated/api.ts'), file('generated/b.ts')];
  const { hidden } = decide(files, rules, { mode: 'hide', target: 'generated/b.ts' });
  assert.deepEqual(paths(hidden), ['generated/api.ts']);
});

test('ignores a rename only if both paths match', () => {
  const files = [
    file('generated/new.ts', { previousPath: 'generated/old.ts' }),
    file('generated/moved.ts', { previousPath: 'src/moved.ts' }),
    file('src/back.ts', { previousPath: 'generated/back.ts' }),
  ];
  const { ignored } = decide(files, rules, { mode: 'hide' });
  assert.deepEqual(paths(ignored), ['generated/new.ts']);
});

test('does not ignore a rename while the old path is unknown', () => {
  const files = [file('generated/new.ts', { previousPathUnknown: true })];
  assert.deepEqual(decide(files, rules, { mode: 'hide' }), { ignored: [], hidden: [] });
});

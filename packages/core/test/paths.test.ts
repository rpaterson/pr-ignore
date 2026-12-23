import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { isPrIgnoreFile, prIgnorePathsFor } from '../src/index.ts';

describe('isPrIgnoreFile', () => {
  it('recognises .prignore in any directory', () => {
    assert.equal(isPrIgnoreFile('.prignore'), true);
    assert.equal(isPrIgnoreFile('packages/app/.prignore'), true);
  });

  it('rejects look-alikes', () => {
    assert.equal(isPrIgnoreFile('.prignore.md'), false);
    assert.equal(isPrIgnoreFile('my.prignore'), false);
    assert.equal(isPrIgnoreFile('.prignore/file'), false);
  });
});

describe('prIgnorePathsFor', () => {
  it('always includes the root file', () => {
    assert.deepEqual([...prIgnorePathsFor([])], ['.prignore']);
    assert.deepEqual([...prIgnorePathsFor(['README.md'])], ['.prignore']);
  });

  it('lists one candidate per directory above each path', () => {
    const candidates = prIgnorePathsFor(['packages/app/src/index.ts', 'packages/lib/a.ts']);
    assert.deepEqual(
      [...candidates].sort(),
      [
        '.prignore',
        'packages/.prignore',
        'packages/app/.prignore',
        'packages/app/src/.prignore',
        'packages/lib/.prignore',
      ].sort(),
    );
  });
});

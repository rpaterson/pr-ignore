import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { PrIgnore } from '../src/index.ts';

const root = (content: string) => new PrIgnore([{ path: '.prignore', content }]);

describe('PrIgnore', () => {
  it('ignores nothing without any .prignore file', () => {
    const prIgnore = new PrIgnore([]);
    assert.equal(prIgnore.ignores('src/main.ts'), false);
  });

  it('applies .gitignore syntax from the root file', () => {
    const prIgnore = root(
      ['# comment', '', 'generated/', '*.lock', 'docs/**/*.md', '!docs/security/**'].join('\n'),
    );
    assert.equal(prIgnore.ignores('generated/api/client.ts'), true);
    assert.equal(prIgnore.ignores('deps.lock'), true);
    assert.equal(prIgnore.ignores('packages/app/yarn.lock'), true);
    assert.equal(prIgnore.ignores('docs/guide/intro.md'), true);
    assert.equal(prIgnore.ignores('docs/security/policy.md'), false);
    assert.equal(prIgnore.ignores('src/main.ts'), false);
    assert.equal(prIgnore.ignores('src/generated'), false, 'generated/ only matches directories');
  });

  it('accepts Windows line endings', () => {
    const prIgnore = root('generated/\r\n*.lock\r\n');
    assert.equal(prIgnore.ignores('generated/a.ts'), true);
    assert.equal(prIgnore.ignores('deps.lock'), true);
  });

  it('matches case-sensitively, like Git', () => {
    const prIgnore = root('Generated/\n');
    assert.equal(prIgnore.ignores('Generated/a.ts'), true);
    assert.equal(prIgnore.ignores('generated/a.ts'), false);
  });

  describe('nested .prignore files', () => {
    it('applies patterns relative to the directory of the file', () => {
      const prIgnore = new PrIgnore([
        { path: 'packages/app/.prignore', content: '/snapshots/\n*.snap\nfixtures/data.json\n' },
      ]);
      assert.equal(prIgnore.ignores('packages/app/snapshots/home.txt'), true);
      assert.equal(prIgnore.ignores('packages/app/src/snapshots/home.txt'), false, 'anchored');
      assert.equal(prIgnore.ignores('packages/app/src/deep/a.snap'), true, 'any depth below');
      assert.equal(prIgnore.ignores('packages/app/fixtures/data.json'), true);
      assert.equal(prIgnore.ignores('packages/app/src/fixtures/data.json'), false, 'anchored');
      assert.equal(prIgnore.ignores('packages/other/a.snap'), false, 'outside the directory');
      assert.equal(prIgnore.ignores('snapshots/home.txt'), false, 'outside the directory');
    });

    it('lets a deeper file override a file higher up', () => {
      const prIgnore = new PrIgnore([
        { path: 'docs/.prignore', content: '!important.md\n' },
        { path: '.prignore', content: '*.md\n' },
      ]);
      assert.equal(prIgnore.ignores('README.md'), true);
      assert.equal(prIgnore.ignores('docs/guide.md'), true);
      assert.equal(prIgnore.ignores('docs/important.md'), false);
      assert.equal(prIgnore.ignores('docs/deep/important.md'), false);
    });

    it('cannot re-include a file below an ignored directory', () => {
      const prIgnore = new PrIgnore([
        { path: '.prignore', content: 'generated/\n' },
        { path: 'generated/.prignore', content: '!keep.ts\n' },
      ]);
      assert.equal(prIgnore.ignores('generated/keep.ts'), true);
    });

    it('treats glob characters in directory names literally', () => {
      const prIgnore = new PrIgnore([{ path: 'app[1]/*/.prignore', content: 'out/\n' }]);
      assert.equal(prIgnore.ignores('app[1]/*/out/a.js'), true);
      assert.equal(prIgnore.ignores('app1/x/out/a.js'), false);
    });

    it('keeps escaped leading # and ! literal', () => {
      const prIgnore = new PrIgnore([{ path: 'a/.prignore', content: '\\#notes\n\\!bang\n' }]);
      assert.equal(prIgnore.ignores('a/#notes'), true);
      assert.equal(prIgnore.ignores('a/b/!bang'), true);
    });
  });

  describe('.prignore files', () => {
    it('are never ignored, whatever the patterns say', () => {
      const prIgnore = root('*\n.prignore\ngenerated/\n');
      assert.equal(prIgnore.ignores('anything.txt'), true);
      assert.equal(prIgnore.ignores('.prignore'), false);
      assert.equal(prIgnore.ignores('generated/.prignore'), false);
      assert.equal(prIgnore.ignores('generated/.prignore.bak'), true, 'only the exact file name');
    });
  });

  it('does not ignore paths that are not repository-relative', () => {
    const prIgnore = root('*\n');
    assert.equal(prIgnore.ignores('../outside'), false);
    assert.equal(prIgnore.ignores('/absolute'), false);
    assert.equal(prIgnore.ignores(''), false);
  });

  describe('ignoresChange', () => {
    const prIgnore = root('generated/\n');

    it('follows the path for added, modified and deleted files', () => {
      assert.equal(prIgnore.ignoresChange({ path: 'generated/a.ts' }), true);
      assert.equal(prIgnore.ignoresChange({ path: 'src/a.ts' }), false);
    });

    it('ignores a rename only when both paths are ignored', () => {
      const change = (previousPath: string, path: string) =>
        prIgnore.ignoresChange({ path, previousPath });
      assert.equal(change('generated/a.ts', 'generated/b.ts'), true);
      assert.equal(change('src/a.ts', 'generated/a.ts'), false, 'moved out of a reviewed path');
      assert.equal(change('generated/a.ts', 'src/a.ts'), false, 'moved into a reviewed path');
    });
  });
});

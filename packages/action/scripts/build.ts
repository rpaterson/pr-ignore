/**
 * Bundles the Action into /dist/index.js at the repository root. GitHub runs that file
 * directly from a checkout of this repository, so it is committed.
 */
import { fileURLToPath } from 'node:url';
import { build } from 'esbuild';

const fromRoot = (path: string) => fileURLToPath(new URL(`../../../${path}`, import.meta.url));

await build({
  entryPoints: [fromRoot('packages/action/src/main.ts')],
  outfile: fromRoot('dist/index.js'),
  bundle: true,
  platform: 'node',
  target: 'node24',
  format: 'esm',
  // Some dependencies are CommonJS and call require() for Node built-ins.
  banner: {
    js: "import { createRequire as __createRequire } from 'node:module';\nconst require = __createRequire(import.meta.url);",
  },
  legalComments: 'none',
  logLevel: 'info',
});

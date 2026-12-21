/**
 * Builds the extension into `dist/chrome` and `dist/firefox`. Both are loadable as they are:
 * as an unpacked extension in Chromium browsers, and as a temporary add-on in Firefox.
 */
import { mkdir, readFile, rm, writeFile } from 'node:fs/promises';
import { build } from 'esbuild';

const root = new URL('../', import.meta.url);
const out = new URL('dist/', root);

async function readJson(path: string): Promise<Record<string, unknown>> {
  return JSON.parse(await readFile(new URL(path, root), 'utf8')) as Record<string, unknown>;
}

const { version } = await readJson('package.json');
const manifest = { ...(await readJson('static/manifest.json')), version };

/** What differs between the browsers; the code is the same. */
const targets: Record<string, Record<string, unknown>> = {
  chrome: {
    // The first version that supports the CSS `:has()` selector the extension hides with.
    minimum_chrome_version: '105',
  },
  firefox: {
    browser_specific_settings: {
      gecko: {
        id: 'pr-ignore@rpaterson.github.io',
        strict_min_version: '121.0',
        data_collection_permissions: { required: ['none'] },
      },
    },
  },
};

await rm(out, { recursive: true, force: true });
for (const [browser, additions] of Object.entries(targets)) {
  const directory = new URL(`${browser}/`, out);
  await mkdir(directory, { recursive: true });
  await build({
    entryPoints: [new URL('src/content.ts', root).pathname],
    outfile: new URL('content.js', directory).pathname,
    bundle: true,
    format: 'iife',
    target: 'es2022',
    legalComments: 'none',
    logLevel: 'warning',
  });
  await writeFile(
    new URL('manifest.json', directory),
    `${JSON.stringify({ ...manifest, ...additions }, null, 2)}\n`,
  );
}

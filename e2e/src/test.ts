import { existsSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { type BrowserContext, test as base, type Cookie, chromium } from '@playwright/test';
import { credentials, signIn, signOut } from './sign-in.ts';

export { expect } from '@playwright/test';

const EXTENSION = fileURLToPath(new URL('../../packages/extension/dist/chrome', import.meta.url));

/** Starts Chromium, with PR Ignore installed unless `extension` is false. */
function launch(
  options: { extension?: boolean } & Parameters<typeof chromium.launchPersistentContext>[1],
) {
  const { extension = true, ...rest } = options;
  if (extension && !existsSync(`${EXTENSION}/manifest.json`)) {
    throw new Error('The extension has not been built. Run "npm run build" first.');
  }
  // Extensions need a persistent context; an empty path makes it a temporary one.
  return chromium.launchPersistentContext('', {
    // The bundled Chromium, whose new headless mode runs extensions.
    channel: 'chromium',
    args: extension
      ? [`--disable-extensions-except=${EXTENSION}`, `--load-extension=${EXTENSION}`]
      : [],
    ...rest,
  });
}

/**
 * Tests that visit github.com without signing in, in a browser with PR Ignore installed.
 * Every test gets a fresh browser profile, so no setting carries over.
 */
export const test = base.extend<{ context: BrowserContext }>({
  context: async ({ viewport, deviceScaleFactor, colorScheme }, use) => {
    const context = await launch({ viewport, deviceScaleFactor, colorScheme });
    await use(context);
    await context.close();
  },
  page: async ({ context }, use, testInfo) => {
    const page = context.pages()[0] ?? (await context.newPage());
    await use(page);
    if (testInfo.status !== testInfo.expectedStatus) {
      await testInfo.attach('page', {
        body: await page.screenshot({ fullPage: true }).catch(() => Buffer.from('')),
        contentType: 'image/png',
      });
    }
  },
});

/**
 * Tests that visit github.com as the service user. It signs in once; every test then gets a
 * fresh browser profile that shares the session.
 */
export const signedInTest = test.extend<object, { session: Cookie[] }>({
  session: [
    // biome-ignore lint/correctness/noEmptyPattern: Playwright requires the destructuring.
    async ({}, use) => {
      const user = credentials();
      if (!user) throw new Error('The credentials of the service user are not set.');
      const context = await launch({ extension: false });
      const page = context.pages()[0] ?? (await context.newPage());
      try {
        await signIn(page, user);
        await use(await context.cookies('https://github.com'));
        await signOut(page).catch(() => {});
      } finally {
        await context.close();
      }
    },
    { scope: 'worker', timeout: 120_000 },
  ],
  context: async ({ session, viewport, deviceScaleFactor, colorScheme }, use) => {
    const context = await launch({ viewport, deviceScaleFactor, colorScheme });
    await context.addCookies(session);
    await use(context);
    await context.close();
  },
});

/** Skips signed-in tests where the service user is not available, such as on a laptop. */
export function requireServiceUser() {
  const required = process.env.E2E_REQUIRE_SIGN_IN === 'true';
  signedInTest.skip(
    !credentials() && !required,
    'Needs the service user, whose credentials are only available in GitHub Actions.',
  );
}

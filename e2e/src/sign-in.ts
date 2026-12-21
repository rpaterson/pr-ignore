import type { Page } from '@playwright/test';
import { totp, totpRemaining } from './totp.ts';

export interface Credentials {
  username: string;
  password: string;
  totpSecret: string;
}

/**
 * The service user the signed-in tests run as. Its credentials are only available to the
 * workflow in GitHub Actions; without them the signed-in tests are skipped.
 */
export function credentials(): Credentials | undefined {
  const {
    E2E_GITHUB_USERNAME: username,
    E2E_GITHUB_PASSWORD: password,
    E2E_GITHUB_TOTP_SECRET: totpSecret,
  } = process.env;
  return username && password && totpSecret ? { username, password, totpSecret } : undefined;
}

const signedInAs = (page: Page) =>
  page.locator('meta[name="user-login"]').getAttribute('content', { timeout: 10_000 });

/** Signs in to github.com with a password and a one-time password. */
export async function signIn(page: Page, { username, password, totpSecret }: Credentials) {
  await page.goto('https://github.com/login');
  await page.locator('input[name="login"]').fill(username);
  await page.locator('input[name="password"]').fill(password);
  await page.locator('input[type="submit"][name="commit"]').click();
  await page.waitForURL((url) => !url.pathname.startsWith('/login'));

  if (new URL(page.url()).pathname.startsWith('/sessions/two-factor')) {
    // A password that is about to expire may be gone by the time GitHub checks it.
    if (totpRemaining() < 5_000) await page.waitForTimeout(totpRemaining() + 1_000);
    // GitHub submits the form by itself once six digits are entered.
    await page.locator('input[name="app_otp"]').fill(totp(totpSecret));
    await page.waitForURL((url) => !url.pathname.startsWith('/sessions/two-factor'));
  }

  // GitHub sometimes puts a page in between, such as a reminder to check recovery settings.
  if ((await signedInAs(page).catch(() => null)) !== username) {
    await page.goto('https://github.com/');
  }
  if ((await signedInAs(page)) !== username) {
    throw new Error(`Could not sign in: ended up at ${new URL(page.url()).pathname}`);
  }
}

/** Ends the session, so that sessions of test runs do not pile up in the account. */
export async function signOut(page: Page) {
  await page.goto('https://github.com/logout');
  await page.locator('form[action="/logout"] [type="submit"]').first().click();
  await page.waitForURL((url) => url.pathname !== '/logout');
}

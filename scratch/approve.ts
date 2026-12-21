// Temporary, scratch branch only: approves fixture pull request 3 as the service user.
import { chromium } from '@playwright/test';
import { credentials, signIn, signOut } from '../e2e/src/sign-in.ts';

const who = credentials();
if (!who) throw new Error('missing credentials');
const browser = await chromium.launch();
const page = await browser.newPage({ viewport: { width: 1400, height: 1000 } });
try {
  await signIn(page, who);
  await page.goto('https://github.com/rpaterson/pr-ignore-fixtures/pull/3/changes');
  await page.locator('[id^="diff-"][role="region"]').first().waitFor();
  await page.waitForTimeout(2000);
  await page.click('button[data-telemetry-action="pull_requests.review.open"]');
  await page.getByRole('radio', { name: /Approve/ }).check({ timeout: 10_000 });
  await page.getByRole('dialog').getByRole('button', { name: /Submit review/ }).click();
  await page.waitForTimeout(5000);
  console.log('approved');
} finally {
  await signOut(page).catch((error) => console.error('sign-out failed', String(error).split('\n')[0]));
  await browser.close();
}

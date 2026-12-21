import path from 'node:path';
import fs from 'node:fs';
import { launch, login, dump, OUT } from './lib.mjs';

const ctx = await launch(path.resolve('ext'));
const page = await ctx.newPage();
const step = async (name, fn) => { try { await fn(); } catch (e) { console.error(`STEP FAILED ${name}:`, e.message.split('\n')[0]); await dump(page, `fail-${name}`).catch(() => {}); process.exitCode = 1; } };
try {
  await login(page);

  await step('pr1', async () => {
    await page.goto('https://github.com/rpaterson/pr-ignore-fixtures/pull/1/changes', { waitUntil: 'domcontentloaded' });
    await page.waitForSelector('[id^="diff-"][role="region"]');
    await page.waitForTimeout(4000);
    await dump(page, 'pr1-changes');
    const data = await page.evaluate(() => document.querySelector('script[data-target="react-app.embeddedData"]')?.textContent);
    fs.writeFileSync(path.join(OUT, 'pr1-embedded.json'), data ?? 'null');
    console.log('probe attr:', await page.evaluate(() => document.documentElement.getAttribute('data-probe')));
    console.log('regions in DOM:', await page.locator('[id^="diff-"][role="region"]').count());
    // scroll to bottom to see lazy rendering
    await page.mouse.wheel(0, 20000); await page.waitForTimeout(2500);
    await dump(page, 'pr1-changes-scrolled');
    await page.mouse.wheel(0, -20000); await page.waitForTimeout(1000);
  });

  await step('gear', async () => {
    await page.click('button[data-telemetry-action="pull_requests.diff_settings.open_menu"]');
    await page.waitForTimeout(1500);
    await dump(page, 'pr1-gear-open');
    const overlays = await page.evaluate(() => [...document.querySelectorAll('[role="menu"], [role="dialog"], [data-component*="Overlay"], [class*="Overlay"]')].map((e) => e.outerHTML.slice(0, 6000)));
    fs.writeFileSync(path.join(OUT, 'pr1-gear-overlays.json'), JSON.stringify(overlays, null, 1));
    await page.keyboard.press('Escape');
  });

  await step('softnav', async () => {
    await page.goto('https://github.com/rpaterson/pr-ignore-fixtures/pull/1', { waitUntil: 'domcontentloaded' });
    await page.waitForTimeout(3000);
    const before = await page.evaluate(() => document.documentElement.getAttribute('data-probe-loaded'));
    await dump(page, 'pr1-conversation');
    await page.getByRole('link', { name: /Files changed/ }).first().click();
    await page.waitForSelector('[id^="diff-"][role="region"]', { timeout: 20000 });
    await page.waitForTimeout(2000);
    const after = await page.evaluate(() => ({ loaded: document.documentElement.getAttribute('data-probe-loaded'), embedded: document.querySelector('script[data-target="react-app.embeddedData"]')?.textContent.length, hasRoute: document.querySelector('script[data-target="react-app.embeddedData"]')?.textContent.includes('pullRequestsChangesRoute'), url: location.pathname }));
    console.log('softnav: content script reloaded?', before !== after.loaded, JSON.stringify(after));
  });

  await step('private', async () => {
    await page.goto('https://github.com/rpaterson/pr-ignore-fixtures-private/pull/1/changes', { waitUntil: 'domcontentloaded' });
    await page.waitForFunction(() => document.documentElement.hasAttribute('data-probe'), null, { timeout: 30000 });
    console.log('private probe attr:', await page.evaluate(() => document.documentElement.getAttribute('data-probe')));
  });

  await step('approve', async () => {
    await page.goto('https://github.com/rpaterson/pr-ignore-fixtures/pull/3/changes', { waitUntil: 'domcontentloaded' });
    await page.waitForSelector('[id^="diff-"][role="region"]');
    await page.waitForTimeout(2000);
    await page.click('button[data-telemetry-action="pull_requests.review.open"]');
    await page.waitForTimeout(1500);
    await dump(page, 'pr3-review-open');
    const overlays = await page.evaluate(() => [...document.querySelectorAll('[role="dialog"], [data-component*="Overlay"], [class*="Overlay"]')].map((e) => e.outerHTML.slice(0, 12000)));
    fs.writeFileSync(path.join(OUT, 'pr3-review-overlays.json'), JSON.stringify(overlays, null, 1));
    await page.getByRole('radio', { name: /Approve/ }).check({ timeout: 5000 });
    await dump(page, 'pr3-review-approve-selected');
    await page.getByRole('dialog').getByRole('button', { name: /Submit review/ }).click({ timeout: 5000 });
    await page.waitForTimeout(4000);
    await dump(page, 'pr3-review-submitted');
  });
} catch (e) {
  console.error('PROBE ERROR', e.message.split('\n')[0]);
  await dump(page, 'error').catch(() => {});
  process.exitCode = 1;
} finally {
  await ctx.close();
}

// Temporary, scratch branch only: records how GitHub builds the "Whitespace changes" submenu.
import { mkdirSync, writeFileSync } from 'node:fs';
import { chromium } from '@playwright/test';
import { credentials, signIn, signOut } from '../e2e/src/sign-in.ts';

const OUT = new URL('./out/', import.meta.url).pathname;
mkdirSync(OUT, { recursive: true });
const who = credentials();
if (!who) throw new Error('missing credentials');
const browser = await chromium.launch();
const page = await browser.newPage({ viewport: { width: 1280, height: 860 } });
const log: Record<string, unknown> = {};

// Everything worth knowing about the open menus: markup, ancestors, geometry, styles.
const snapshot = () =>
  page.evaluate(() => {
    const props = [
      'position', 'top', 'left', 'right', 'bottom', 'width', 'height', 'minWidth', 'maxWidth',
      'maxHeight', 'zIndex', 'overflow', 'overflowY', 'transform', 'animationName', 'contain',
      'willChange', 'filter', 'boxShadow', 'borderRadius', 'backgroundColor', 'padding',
      'margin', 'display', 'border', 'visibility', 'opacity',
    ];
    const describe = (element: Element) => {
      const style = getComputedStyle(element);
      const rect = element.getBoundingClientRect();
      return {
        tag: element.tagName.toLowerCase(),
        id: element.id,
        class: element.getAttribute('class'),
        attributes: Object.fromEntries(
          [...element.attributes]
            .filter((a) => a.name !== 'class' && a.name !== 'id')
            .map((a) => [a.name, a.value.slice(0, 300)]),
        ),
        rect: [rect.x, rect.y, rect.width, rect.height].map((n) => Math.round(n * 10) / 10),
        style: Object.fromEntries(props.map((p) => [p, style[p as never]])),
      };
    };
    return [...document.querySelectorAll('ul[role="menu"]')].map((menu) => {
      const chain = [];
      for (let e: Element | null = menu; e && e !== document.documentElement; e = e.parentElement) {
        chain.push(describe(e));
      }
      return {
        html: menu.outerHTML.replace(/<path[^>]*>(<\/path>)?/g, '<path/>'),
        chain,
        items: [...menu.querySelectorAll('li[role^="menuitem"]')].map(describe),
        active: document.activeElement ? describe(document.activeElement) : null,
      };
    });
  });
const count = () => page.locator('ul[role="menu"]').count();
const shot = (name: string) => page.screenshot({ path: `${OUT}${name}.png` });

try {
  await signIn(page, who);
  await page.goto('https://github.com/rpaterson/pr-ignore-fixtures/pull/1/changes');
  await page.locator('[id^="diff-"][role="region"]').first().waitFor();
  await page.waitForTimeout(3000);
  const dismiss = page.locator('[data-component="Popover"] button', { hasText: /dismiss|got it/i });
  if (await dismiss.count()) await dismiss.first().click().catch(() => {});

  const gear = page.locator('button[data-telemetry-action="pull_requests.diff_settings.open_menu"]');
  await gear.click();
  const item = page.getByRole('menuitem', { name: /Whitespace changes/ });
  await item.waitFor();
  await page.waitForTimeout(800);
  log.mainOnly = await snapshot();

  await item.hover();
  await page.waitForTimeout(1200);
  log.menusAfterHover = await count();

  await item.click();
  await page.waitForTimeout(1200);
  log.menusAfterClick = await count();
  log.submenuOpen = await snapshot();
  log.portal = await page.evaluate(() => {
    const menus = [...document.querySelectorAll('ul[role="menu"]')];
    const tops = menus.map((menu) => {
      let e: Element = menu;
      while (e.parentElement && e.parentElement !== document.body) e = e.parentElement;
      return { id: e.id, tag: e.tagName, class: e.getAttribute('class'), children: e.children.length };
    });
    const root = document.querySelector('#__primerPortalRoot__');
    return {
      tops,
      rootHtml: root ? root.outerHTML.replace(/<path[^>]*>(<\/path>)?/g, '<path/>').slice(0, 30000) : null,
    };
  });
  await shot('submenu-open');

  // Keyboard: what closes what.
  await page.keyboard.press('Escape');
  await page.waitForTimeout(600);
  log.menusAfterEscape = await count();
  log.focusAfterEscape = await page.evaluate(() => document.activeElement?.textContent?.slice(0, 60));
  await page.keyboard.press('ArrowRight');
  await page.waitForTimeout(600);
  log.menusAfterArrowRight = await count();
  log.focusAfterArrowRight = await page.evaluate(() => document.activeElement?.textContent?.slice(0, 60));
  await page.keyboard.press('ArrowDown');
  await page.waitForTimeout(300);
  log.focusAfterArrowDown = await page.evaluate(() => document.activeElement?.textContent?.slice(0, 60));
  await page.keyboard.press('ArrowLeft');
  await page.waitForTimeout(600);
  log.menusAfterArrowLeft = await count();
  log.focusAfterArrowLeft = await page.evaluate(() => document.activeElement?.textContent?.slice(0, 60));
  await page.keyboard.press('Enter');
  await page.waitForTimeout(600);
  log.menusAfterEnter = await count();
  log.focusAfterEnter = await page.evaluate(() => document.activeElement?.textContent?.slice(0, 60));

  // Hovering another item of the main menu while the submenu is open.
  await page.getByRole('menuitemradio', { name: 'Unified' }).hover();
  await page.waitForTimeout(1000);
  log.menusAfterHoverElsewhere = await count();

  // Choosing the option that is selected already changes nothing: does the menu close?
  if ((await count()) < 2) {
    await item.click();
    await page.waitForTimeout(800);
  }
  const selected = page.locator('ul[role="menu"]').last().locator('[aria-checked="true"]').first();
  log.selectedOption = await selected.textContent().catch(() => null);
  await selected.click().catch((error) => (log.selectError = String(error).split('\n')[0]));
  await page.waitForTimeout(1200);
  log.menusAfterSelect = await count();
  log.urlAfterSelect = new URL(page.url()).pathname + new URL(page.url()).search;
  await shot('after-select');

  // The same menu in a narrow window, where there is no room beside it.
  await page.keyboard.press('Escape');
  await page.keyboard.press('Escape');
  await page.setViewportSize({ width: 700, height: 860 });
  await page.waitForTimeout(1500);
  if (await gear.isVisible()) {
    await gear.click();
    await item.click();
    await page.waitForTimeout(1200);
    log.narrow = await snapshot();
    await shot('submenu-narrow');
  } else {
    log.narrow = 'no gear at this width';
    await shot('narrow-no-gear');
  }
} catch (error) {
  log.error = String(error).split('\n').slice(0, 4).join(' | ');
  await shot('error').catch(() => {});
  process.exitCode = 1;
} finally {
  writeFileSync(`${OUT}probe.json`, JSON.stringify(log, null, 1));
  await signOut(page).catch(() => {});
  await browser.close();
}

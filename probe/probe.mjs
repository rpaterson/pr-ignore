import { chromium } from 'playwright';
import { createHmac } from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';

const OUT = path.resolve('out');
fs.mkdirSync(OUT, { recursive: true });
const { E2E_GITHUB_USERNAME: user, E2E_GITHUB_PASSWORD: pass, E2E_GITHUB_TOTP_SECRET: seed } = process.env;
console.log('have username:', !!user, 'password:', !!pass, 'totp:', !!seed);
if (!user || !pass || !seed) { console.error('missing credentials'); process.exit(2); }

function base32Decode(s) {
  const alphabet = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567';
  let bits = '';
  for (const c of s.replace(/[\s=-]/g, '').toUpperCase()) {
    const v = alphabet.indexOf(c);
    if (v < 0) throw new Error('TOTP secret is not base32');
    bits += v.toString(2).padStart(5, '0');
  }
  const bytes = [];
  for (let i = 0; i + 8 <= bits.length; i += 8) bytes.push(parseInt(bits.slice(i, i + 8), 2));
  return Buffer.from(bytes);
}
function totp(secret, t = Date.now()) {
  const buf = Buffer.alloc(8);
  buf.writeBigUInt64BE(BigInt(Math.floor(t / 30000)));
  const h = createHmac('sha1', base32Decode(secret)).update(buf).digest();
  const o = h[h.length - 1] & 0xf;
  return ((h.readUInt32BE(o) & 0x7fffffff) % 1e6).toString().padStart(6, '0');
}
const redact = (html) => html
  .replace(/(<input[^>]*type="hidden"[^>]*value=")[^"]*"/g, '$1REDACTED"')
  .replace(/(<meta[^>]*name="[^"]*(csrf|token|nonce)[^"]*"[^>]*content=")[^"]*"/gi, '$1REDACTED"')
  .replace(/("[A-Za-z_]*(?:token|Token|nonce|Nonce|csrf)[A-Za-z_]*"\s*:\s*")[^"]+"/g, '$1REDACTED"')
  .replace(/(&quot;[A-Za-z_]*(?:token|Token|nonce|Nonce|csrf)[A-Za-z_]*&quot;\s*:\s*&quot;)[^&]+&quot;/g, '$1REDACTED&quot;');

const ext = path.resolve('ext');
const ctx = await chromium.launchPersistentContext(path.resolve('profile'), {
  channel: 'chromium', headless: true,
  args: [`--disable-extensions-except=${ext}`, `--load-extension=${ext}`],
  viewport: { width: 1500, height: 1100 },
});
const page = await ctx.newPage();
const where = () => new URL(page.url()).pathname;
try {
  await page.goto('https://github.com/login', { waitUntil: 'domcontentloaded' });
  console.log('login page:', where(), '| inputs:', await page.evaluate(() => [...document.querySelectorAll('form input')].map(i => `${i.name}#${i.id}[${i.type}]`).join(' ')));
  await page.fill('input[name="login"]', user);
  await page.fill('input[name="password"]', pass);
  await Promise.all([page.waitForURL(u => !u.pathname.startsWith('/login'), { timeout: 30000 }), page.click('input[type="submit"][name="commit"], button[type="submit"]')]);
  console.log('after password:', where(), '|', await page.title());
  if (where().startsWith('/sessions/two-factor')) {
    console.log('2fa inputs:', await page.evaluate(() => [...document.querySelectorAll('form input')].map(i => `${i.name}#${i.id}[${i.type}]`).join(' ')));
    await page.fill('input[name="app_otp"], #app_totp', totp(seed));
    await page.waitForURL(u => !u.pathname.startsWith('/sessions/two-factor'), { timeout: 30000 }).catch(async () => {
      console.log('2fa did not auto-submit; clicking verify');
      await page.click('button[type="submit"]');
      await page.waitForURL(u => !u.pathname.startsWith('/sessions/two-factor'), { timeout: 30000 });
    });
  }
  await page.waitForLoadState('domcontentloaded');
  console.log('after 2fa:', where(), '|', await page.title());
  const login = await page.evaluate(() => document.querySelector('meta[name="user-login"]')?.content);
  console.log('logged in as expected user:', login === user, '| logged in at all:', !!login);
  if (!login) throw new Error('login failed');

  for (const repo of ['pr-ignore-fixtures', 'pr-ignore-fixtures-private']) {
    for (const tab of ['files', 'changes']) {
      const tag = `${repo}-${tab}`;
      const resp = await page.goto(`https://github.com/rpaterson/${repo}/pull/1/${tab}`, { waitUntil: 'domcontentloaded' });
      await page.waitForTimeout(7000);
      console.log(`\n=== ${tag}: status ${resp.status()} -> ${where()}`);
      const info = await page.evaluate(() => {
        const q = (s) => document.querySelectorAll(s).length;
        return {
          title: document.title,
          reactApps: [...document.querySelectorAll('react-app')].map((e) => e.getAttribute('app-name')),
          reactPartials: [...document.querySelectorAll('react-partial')].map((e) => e.getAttribute('partial-name')),
          classicFiles: q('.js-file'),
          embedded: [...document.querySelectorAll('script[type="application/json"]')].map((s) => (s.getAttribute('data-target') || s.id || '') + ':' + s.textContent.length),
          buttons: [...new Set([...document.querySelectorAll('button, summary, [role="menuitemradio"], [role="menuitemcheckbox"]')].map((b) => (b.getAttribute('aria-label') || b.textContent || '').trim().replace(/\s+/g, ' ').slice(0, 60)).filter(Boolean))].slice(0, 120),
          probe: document.documentElement.getAttribute('data-probe'),
        };
      });
      console.log(JSON.stringify(info, null, 1));
      fs.writeFileSync(path.join(OUT, `${tag}.html`), redact(await page.content()));
      await page.screenshot({ path: path.join(OUT, `${tag}.png`), fullPage: true });
    }
  }
} catch (e) {
  console.error('PROBE ERROR at', where(), '-', e.message.split('\n')[0]);
  await page.screenshot({ path: path.join(OUT, 'error.png') }).catch(() => {});
  process.exitCode = 1;
} finally {
  await ctx.close();
}

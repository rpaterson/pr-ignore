import { chromium } from 'playwright';
import { createHmac } from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';

export const OUT = path.resolve('out');
fs.mkdirSync(OUT, { recursive: true });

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
export function totp(secret, t = Date.now()) {
  const buf = Buffer.alloc(8);
  buf.writeBigUInt64BE(BigInt(Math.floor(t / 30000)));
  const h = createHmac('sha1', base32Decode(secret)).update(buf).digest();
  const o = h[h.length - 1] & 0xf;
  return ((h.readUInt32BE(o) & 0x7fffffff) % 1e6).toString().padStart(6, '0');
}
export const redact = (html) => html
  .replace(/(<input[^>]*type="hidden"[^>]*value=")[^"]*"/g, '$1REDACTED"')
  .replace(/(<meta[^>]*name="[^"]*(csrf|token|nonce)[^"]*"[^>]*content=")[^"]*"/gi, '$1REDACTED"')
  .replace(/("[A-Za-z_]*(?:token|Token|nonce|Nonce|csrf)[A-Za-z_]*"\s*:\s*")[^"]+"/g, '$1REDACTED"')
  .replace(/(&quot;[A-Za-z_]*(?:token|Token|nonce|Nonce|csrf)[A-Za-z_]*&quot;\s*:\s*&quot;)[^&]+&quot;/g, '$1REDACTED&quot;');

export async function launch(extDir) {
  const args = extDir ? [`--disable-extensions-except=${extDir}`, `--load-extension=${extDir}`] : [];
  return chromium.launchPersistentContext(path.resolve('profile'), { channel: 'chromium', headless: true, args, viewport: { width: 1500, height: 1100 } });
}

export async function login(page) {
  const { E2E_GITHUB_USERNAME: user, E2E_GITHUB_PASSWORD: pass, E2E_GITHUB_TOTP_SECRET: seed } = process.env;
  if (!user || !pass || !seed) throw new Error('missing credentials');
  await page.goto('https://github.com/login', { waitUntil: 'domcontentloaded' });
  await page.fill('input[name="login"]', user);
  await page.fill('input[name="password"]', pass);
  await Promise.all([page.waitForURL((u) => !u.pathname.startsWith('/login'), { timeout: 30000 }), page.click('input[type="submit"][name="commit"]')]);
  if (new URL(page.url()).pathname.startsWith('/sessions/two-factor')) {
    await page.fill('input[name="app_otp"]', totp(seed));
    await page.waitForURL((u) => !u.pathname.startsWith('/sessions/two-factor'), { timeout: 30000 });
  }
  await page.waitForLoadState('domcontentloaded');
  const login = await page.evaluate(() => document.querySelector('meta[name="user-login"]')?.content);
  if (login !== user) throw new Error('login failed at ' + new URL(page.url()).pathname);
  console.log('logged in');
}

export async function dump(page, name) {
  fs.writeFileSync(path.join(OUT, `${name}.html`), redact(await page.content()));
  await page.screenshot({ path: path.join(OUT, `${name}.png`) });
  console.log('dumped', name, new URL(page.url()).pathname);
}

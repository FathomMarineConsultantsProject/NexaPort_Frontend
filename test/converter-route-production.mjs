import assert from 'node:assert/strict';
import {spawn} from 'node:child_process';
import {createRequire} from 'node:module';
import {dirname,resolve} from 'node:path';
import {fileURLToPath} from 'node:url';
import {chromium} from 'playwright';

const enabled = process.argv[2] === 'enabled';
assert.ok(['enabled', 'disabled'].includes(process.argv[2]));
const root = fileURLToPath(new URL('..', import.meta.url));
const require = createRequire(import.meta.url);
const vite = resolve(dirname(require.resolve('vite/package.json')), 'bin/vite.js');
const base = 'http://127.0.0.1:5193';
const id = '11111111-1111-4111-8111-111111111111';
const server = spawn(process.execPath, [vite, 'preview', '--host', '127.0.0.1', '--port', '5193', '--strictPort', '--outDir', enabled ? 'dist-enabled' : 'dist-disabled'], {
  cwd: root, stdio: 'ignore', windowsHide: true,
});
let browser;
try {
  for (let attempt = 0; attempt < 80; attempt++) {
    try { if ((await fetch(base + '/')).ok) break; } catch { /* Preview is starting. */ }
    if (attempt === 79) throw Error('Preview did not start');
    await new Promise(resolve => setTimeout(resolve, 150));
  }
  browser = await chromium.launch({headless: true, ...(process.env.CHROME_PATH ? {executablePath: process.env.CHROME_PATH} : {})});
  const context = await browser.newContext();
  await context.addInitScript(() => {
    localStorage.setItem('np_token', 'route-smoke-token');
    localStorage.setItem('np_user', JSON.stringify({role_id: 5}));
  });
  const requests = [];
  await context.route('https://nexa-port-backend-beige.vercel.app/api/**', route => {
    const path = new URL(route.request().url()).pathname;
    requests.push(path);
    const data = path.endsWith('/auth/me') ? {role_id: 5}
      : path.endsWith('/procurement/intake') || path.endsWith('/procurement/chat-pilot') || path.endsWith('/procurement/conversion-chat') ? []
      : path.endsWith('/procurement/chat-pilot/' + id) ? {id, title: 'Real case', sources: [], jobs: [], lines: [], pdfs: [], messages: []}
      : {};
    return route.fulfill({status: 200, contentType: 'application/json', body: JSON.stringify({success: true, data})});
  });
  const page = await context.newPage();
  await page.goto(base + '/procurement/requisitions');
  await page.getByRole('heading', {name: 'Procurement'}).waitFor();
  const action = page.getByRole('link', {name: 'Convert a document'});
  assert.equal(await action.count(), enabled ? 1 : 0, 'requisitions landing action');
  if (enabled) {
    await action.click();
    await page.locator('.conversion-workspace').waitFor();
    assert.ok(page.url().endsWith('/procurement/chat-pilot/convert'));
    assert.equal(requests.filter(path => path.endsWith('/procurement/chat-pilot/convert')).length, 0, 'landing action must not fetch a case named convert');
    await page.goto(base + '/procurement/chat-pilot/convert');
    await page.locator('.conversion-workspace').waitFor();
    await page.reload();
    await page.locator('.conversion-workspace').waitFor();
  } else {
    await page.goto(base + '/procurement/chat-pilot/convert');
    await page.getByRole('heading', {name: 'Document converter unavailable'}).waitFor();
    await page.reload();
    await page.getByRole('heading', {name: 'Document converter unavailable'}).waitFor();
    await page.goto(base + '/procurement/chat-pilot/convert/saved-id');
    await page.getByRole('heading', {name: 'Document converter unavailable'}).waitFor();
  }
  assert.equal(requests.filter(path => path.endsWith('/procurement/chat-pilot/convert')).length, 0);
  await page.goto(base + '/procurement/chat-pilot/' + id);
  await page.getByRole('heading', {name: 'Real case'}).waitFor();
  assert.equal(await page.getByRole('link', {name: 'Convert a document'}).count(), enabled ? 1 : 0, 'chat sidebar converter link');
  console.log(`${enabled ? 'enabled' : 'disabled'} production preview passed`);
} finally {
  await browser?.close();
  server.kill();
}

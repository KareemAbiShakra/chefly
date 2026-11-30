// Optional real-browser check: node browser-smoke.mjs (requires local Chrome).
import { spawn } from 'node:child_process';
import { once } from 'node:events';
import { mkdtemp, mkdir, writeFile } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import assert from 'node:assert/strict';
import { createCheflyServer } from './server.js';

const localAI = process.env.CHEFLY_SMOKE_PROVIDER === 'ollama';
const server = createCheflyServer({ provider: localAI ? 'ollama' : 'openai', apiKey: '', usdaApiKey: 'browser-test',
  usdaFetchImpl: async () => Response.json({ foods: [{ fdcId: 123, description: 'Lentils, cooked', dataType: 'Foundation',
    foodNutrients: [{ nutrientId: 1003, unitName: 'G', value: 9 }, { nutrientId: 1008, unitName: 'KCAL', value: 116 }] }] }) });
server.listen(0, '127.0.0.1');
await once(server, 'listening');
const origin = `http://127.0.0.1:${server.address().port}`;
const profile = await mkdtemp(path.join(os.tmpdir(), 'chefly-browser-'));
const browser = spawn(process.env.CHEFLY_TEST_BROWSER || 'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe', [
  '--headless=new', '--disable-gpu', '--no-sandbox', '--no-first-run', '--no-default-browser-check',
  '--remote-debugging-port=0', `--user-data-dir=${profile}`, 'about:blank'
], { windowsHide: true, stdio: ['ignore', 'ignore', 'pipe'] });

let socket;
let nextId = 0;
const pending = new Map();
const errors = [];
function rpc(method, params = {}) {
  const id = ++nextId;
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => { pending.delete(id); reject(new Error(`Timeout: ${method}`)); }, 10000);
    pending.set(id, { resolve: value => { clearTimeout(timer); resolve(value); }, reject: error => { clearTimeout(timer); reject(error); } });
    socket.send(JSON.stringify({ id, method, params }));
  });
}
async function evaluate(expression) {
  const result = await rpc('Runtime.evaluate', { expression, returnByValue: true, awaitPromise: true });
  if (result.exceptionDetails) throw new Error(result.exceptionDetails.text + ': ' + result.exceptionDetails.exception?.description);
  return result.result.value;
}
async function waitFor(expression) {
  const deadline = Date.now() + 10000;
  while (Date.now() < deadline) {
    if (await evaluate(expression)) return;
    await new Promise(resolve => setTimeout(resolve, 80));
  }
  throw new Error(`Browser condition failed: ${expression}`);
}
async function screenshot(name) {
  const { data } = await rpc('Page.captureScreenshot', { format: 'png', captureBeyondViewport: false });
  await writeFile(new URL(`./artifacts/${name}.png`, import.meta.url), Buffer.from(data, 'base64'));
}

try {
  const endpoint = await new Promise((resolve, reject) => {
    let output = '';
    const timer = setTimeout(() => reject(new Error('Chrome did not expose its debugging endpoint.')), 15000);
    browser.stderr.on('data', chunk => {
      output += chunk;
      const match = output.match(/DevTools listening on (ws:\/\/[^\s]+)/);
      if (match) { clearTimeout(timer); resolve(new URL(match[1])); }
    });
    browser.once('error', reject);
    browser.once('exit', code => { clearTimeout(timer); reject(new Error('Chrome exited: ' + code)); });
  });
  const debugOrigin = `http://${endpoint.host}`;
  const page = await (await fetch(`${debugOrigin}/json/new?${encodeURIComponent(origin)}`, { method: 'PUT' })).json();
  socket = new WebSocket(page.webSocketDebuggerUrl);
  await once(socket, 'open');
  socket.addEventListener('message', event => {
    const message = JSON.parse(event.data);
    if (message.method === 'Runtime.exceptionThrown') errors.push(message.params.exceptionDetails);
    const callback = pending.get(message.id);
    if (!callback) return;
    pending.delete(message.id);
    if (message.error) callback.reject(new Error(message.error.message)); else callback.resolve(message.result);
  });
  await rpc('Runtime.enable');
  await rpc('Page.enable');
  await rpc('Emulation.setDeviceMetricsOverride', { width: 1440, height: 1000, deviceScaleFactor: 1, mobile: false });
  await waitFor(`document.querySelector('#backend-status-text')?.textContent.includes('${localAI ? 'Qwen' : 'Local Mode'}') && document.querySelector('#cards article')`);
  if (localAI) {
    assert.equal(await evaluate("getComputedStyle(document.querySelector('#custom-ai-btn')).display"), 'flex');
    await evaluate("document.querySelector('#ingredient').value = 'yuzu kosho'; document.querySelector('#ingredient-form').requestSubmit()");
    await waitFor("document.querySelector('#chips').textContent.includes('yuzu kosho')");
  }
  await evaluate("document.querySelector('#add-recipe').click()");
  await waitFor("document.querySelector('#recipe-editor').open");
  await evaluate(`(() => {
    const set = (selector, value) => document.querySelector(selector).value = value;
    set('#recipe-name', 'Family lemon rice'); set('#recipe-time', '20'); set('#recipe-servings', '2');
    set('.recipe-ingredient-name', 'rice'); set('.recipe-ingredient-amount', '200 g');
    set('#recipe-steps', 'Rinse the rice.\\nCook until tender.');
    document.querySelector('#recipe-form').requestSubmit();
  })()`);
  await waitFor("!document.querySelector('#recipe-editor').open && document.querySelector('#my-recipes-count').textContent === '1'");
  assert.equal(await evaluate("getComputedStyle(document.querySelector('#ai-thinking-indicator')).display"), 'none');
  assert.equal(await evaluate("getComputedStyle(document.querySelector('#ai-insight-banner')).display"), 'none');
  await mkdir(new URL('./artifacts/', import.meta.url), { recursive: true });
  await screenshot('my-recipes-desktop');
  await evaluate("document.querySelector('[data-recipe]').click()");
  await waitFor("document.querySelector('#recipe-dialog').open");
  assert.equal(await evaluate("document.querySelector('#recipe-content').textContent.includes('100 g rice')"), true);
  await evaluate("for (let i = 0; i < 3; i++) document.querySelector('#dialog-servings-inc').click()");
  assert.equal(await evaluate("document.querySelector('#recipe-content').textContent.includes('400 g rice')"), true);
  await evaluate("document.querySelector('#edit-own-recipe').click()");
  assert.equal(await evaluate("document.querySelector('.recipe-ingredient-amount').value"), '200 g');
  await evaluate("document.querySelector('#recipe-name').value = 'Updated family rice'; document.querySelector('#recipe-form').requestSubmit()");
  await waitFor("!document.querySelector('#recipe-editor').open && document.querySelector('#cards').textContent.includes('Updated family rice')");
  await rpc('Page.reload');
  await waitFor("document.querySelector('#my-recipes-count')?.textContent === '1'");
  await evaluate("document.querySelector('#ingredient').value = 'harissa and 200g tomatoes'; document.querySelector('#ingredient-form').requestSubmit()");
  await waitFor("document.querySelector('#chips').textContent.includes('harissa') && document.querySelector('#chips').textContent.includes('tomato')");
  await evaluate("document.querySelector('#ingredient').value = 'laptop'; document.querySelector('#ingredient-form').requestSubmit()");
  await waitFor("document.querySelector('#food-error').textContent.includes('not an edible')");
  assert.equal(await evaluate("document.querySelector('#chips').textContent.includes('laptop')"), false);
  await evaluate("document.querySelector('#ingredient').value = 'tomat'; document.querySelector('#ingredient').dispatchEvent(new Event('input'))");
  assert.equal(await evaluate("Boolean(document.querySelector('[data-suggest=tomato]'))"), true);
  await rpc('Emulation.setDeviceMetricsOverride', { width: 390, height: 844, deviceScaleFactor: 1, mobile: true });
  await evaluate("document.querySelector('#add-recipe').click()");
  await waitFor("document.querySelector('#recipe-editor').open");
  assert.equal(await evaluate("document.documentElement.scrollWidth <= window.innerWidth"), true);
  await screenshot('recipe-editor-mobile');
  await evaluate("document.querySelector('#cancel-recipe').click(); document.querySelector('#show-my-recipes').click(); document.querySelector('[data-recipe]').click()");
  // Override only this isolated test tab's confirmation for its own sample recipe.
  await evaluate("window.confirm = () => true; document.querySelector('#delete-own-recipe').click()");
  await waitFor("document.querySelector('#my-recipes-count').textContent === '0'");
  await evaluate("document.querySelector('#food-search-query').value = 'lentils'; document.querySelector('#food-search-form').requestSubmit()");
  await waitFor("document.querySelector('#food-search-results').textContent.includes('Lentils, cooked')");
  assert.equal(await evaluate("document.querySelector('#food-search-results').textContent.includes('116 kcal')"), true);
  assert.equal(await evaluate("document.querySelector('#food-search-results').textContent.includes('not reported')"), true);
  assert.equal(await evaluate("document.documentElement.scrollWidth <= window.innerWidth"), true);
  assert.deepEqual(errors, []);
  console.log('Browser checks passed: create, reload, edit, portion scaling, ingredient filtering, spelling suggestions, and mobile layout.');
} finally {
  socket?.close();
  browser.kill();
  server.closeAllConnections();
  await new Promise(resolve => server.close(resolve));
}

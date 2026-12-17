// Regenerate the README screenshots in docs/screenshots/.
// Requires Node.js 22+, Python 3.9+, and Google Chrome or Chromium.
// Backend actions are answered from docs/screenshots/sample_data.json; any
// other action is rejected, so no real NA-PORTAL backend is contacted.
//
// Usage: node tools/update_screenshots.mjs [--port 18775]
// Set CHROME to override the browser executable.

import { spawn } from 'node:child_process';
import { once } from 'node:events';
import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import assert from 'node:assert/strict';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const shots = join(root, 'docs', 'screenshots');
const portArg = process.argv.indexOf('--port');
const port = portArg > -1 ? Number(process.argv[portArg + 1]) : 18775;
const chromeBin = process.env.CHROME || 'google-chrome';
const mocks = JSON.parse(await readFile(join(shots, 'sample_data.json'), 'utf8'));
const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

const chromeDir = await mkdtemp(join(tmpdir(), 'na-portal-shots-'));
const server = spawn('python3', ['-u', 'web_ui.py', '--port', String(port)], { cwd: root, stdio: 'ignore' });
let chrome;
let socket;

try {
  let ready = false;
  for (let i = 0; i < 100 && !ready; i++) {
    try { ready = (await fetch(`http://127.0.0.1:${port}/api/operations`)).ok; } catch { await sleep(150); }
  }
  assert.ok(ready, `web_ui.py did not start on port ${port}`);

  chrome = spawn(chromeBin, ['--headless', '--no-first-run', '--disable-background-networking',
    '--remote-debugging-port=0', `--user-data-dir=${chromeDir}`, 'about:blank'], { stdio: 'ignore' });
  let debugPort;
  for (let i = 0; i < 100 && !debugPort; i++) {
    try { debugPort = (await readFile(join(chromeDir, 'DevToolsActivePort'), 'utf8')).split('\n')[0]; } catch { await sleep(100); }
  }
  assert.ok(debugPort, `Could not start ${chromeBin}; set CHROME to the browser executable`);
  const [target] = await (await fetch(`http://127.0.0.1:${debugPort}/json/list`)).json();
  socket = new WebSocket(target.webSocketDebuggerUrl);
  await once(socket, 'open');

  const pending = new Map();
  let nextId = 0;
  const send = (method, params = {}) => new Promise((resolve, reject) => {
    const id = ++nextId;
    pending.set(id, { resolve, reject });
    socket.send(JSON.stringify({ id, method, params }));
  });
  const json = (value) => Buffer.from(JSON.stringify(value)).toString('base64');
  socket.addEventListener('message', ({ data }) => {
    const message = JSON.parse(data);
    if (message.method === 'Fetch.requestPaused') {
      const { requestId, request } = message.params;
      const action = JSON.parse(request.postData || '{}').action;
      const known = Object.hasOwn(mocks, action);
      send('Fetch.fulfillRequest', {
        requestId,
        responseCode: known ? 200 : 503,
        responseHeaders: [{ name: 'Content-Type', value: 'application/json' }],
        body: json(known ? mocks[action] : { error: `No sample data for action "${action}".` }),
      });
      return;
    }
    const call = pending.get(message.id);
    if (!call) return;
    pending.delete(message.id);
    if (message.error) call.reject(new Error(message.error.message));
    else call.resolve(message.result);
  });

  const evaluate = async (code) => {
    const { result, exceptionDetails } = await send('Runtime.evaluate',
      { expression: `(${code})()`, returnByValue: true, awaitPromise: true });
    assert.ok(!exceptionDetails, JSON.stringify(exceptionDetails));
    return result.value;
  };
  const waitFor = async (code, ms = 30000) => {
    const end = Date.now() + ms;
    while (Date.now() < end) {
      if (await evaluate(code)) return;
      await sleep(150);
    }
    throw new Error(`Timed out waiting for: ${code}`);
  };
  const screenshot = async (name) => {
    const { contentSize } = await send('Page.getLayoutMetrics');
    const { data } = await send('Page.captureScreenshot', {
      format: 'png',
      captureBeyondViewport: true,
      clip: { x: 0, y: 0, width: contentSize.width, height: contentSize.height, scale: 1 },
    });
    await writeFile(join(shots, name), Buffer.from(data, 'base64'));
    console.log(`Updated docs/screenshots/${name}`);
  };

  await send('Page.enable');
  await send('Fetch.enable', { patterns: [{ urlPattern: '*/api/action*', requestStage: 'Request' }] });
  await send('Emulation.setDeviceMetricsOverride', { width: 1240, height: 1000, deviceScaleFactor: 1, mobile: false });
  await send('Page.navigate', { url: `http://127.0.0.1:${port}/` });
  await waitFor(() => typeof state !== 'undefined' && state.apiOperationsStatus === 'ready');

  // API Explorer, light theme: Create catalog instance with its example body.
  const api = await evaluate(() => {
    const group = document.getElementById('api-group');
    group.value = 'Data Management';
    group.dispatchEvent(new Event('change'));
    const operation = document.getElementById('api-operation');
    operation.value = 'POST /netwin/nacatalogs';
    operation.dispatchEvent(new Event('change'));
    document.getElementById('load-api-example').click();
    return { operation: operation.value, body: document.getElementById('api-body').value };
  });
  assert.equal(api.operation, 'POST /netwin/nacatalogs');
  assert.ok(api.body, 'Load example did not fill the request body');
  await screenshot('api_explorer.png');

  // Data Management, dark theme: Entries page with the first sample entity.
  await send('Emulation.setEmulatedMedia', { features: [{ name: 'prefers-color-scheme', value: 'dark' }] });
  await evaluate(() => document.querySelector('[data-page="entries"]').click());
  await evaluate(() => document.getElementById('refresh-entities').click());
  await waitFor(() => !state.busy && state.entities.length > 0);
  await evaluate(() => document.querySelector('.entity-button').click());
  await sleep(200);
  await waitFor(() => !state.busy && state.entriesLoaded);
  await evaluate(() => window.scrollTo(0, 0));
  await screenshot('data_management.png');
} finally {
  socket?.close();
  if (chrome && chrome.exitCode === null) { chrome.kill(); await once(chrome, 'exit'); }
  if (server.exitCode === null) { server.kill(); await once(server, 'exit'); }
  await rm(chromeDir, { recursive: true, force: true, maxRetries: 3 });
}

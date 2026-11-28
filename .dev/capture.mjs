// Development driver: opens a page in headless Chrome over the DevTools protocol, waits for the
// game to stage its scene, then either captures a JPEG screenshot or evaluates an expression.
// Not part of the game: game/ never loads this file.
//
//   node .dev/capture.mjs <url> shot <out-path> [width] [height]
//   node .dev/capture.mjs <url> eval '<javascript>'

import { spawn } from 'node:child_process';
import { writeFileSync, mkdirSync } from 'node:fs';
import { dirname } from 'node:path';

const CHROME = 'C:/Program Files/Google/Chrome/Application/chrome.exe';
const PORT = 9333;
const [, , url, mode, outPath, widthArg, heightArg] = process.argv;
const width = Number(widthArg) || 1280;
const height = Number(heightArg) || 720;

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

class Cdp {
  constructor(ws) {
    this.ws = ws;
    this.nextId = 1;
    this.pending = new Map();
    ws.addEventListener('message', (event) => {
      const message = JSON.parse(event.data);
      if (message.id && this.pending.has(message.id)) {
        const { resolve, reject } = this.pending.get(message.id);
        this.pending.delete(message.id);
        if (message.error) reject(new Error(JSON.stringify(message.error)));
        else resolve(message.result);
      }
    });
  }
  send(method, params = {}) {
    const id = this.nextId++;
    this.ws.send(JSON.stringify({ id, method, params }));
    return new Promise((resolve, reject) => {
      this.pending.set(id, { resolve, reject });
      setTimeout(() => {
        if (this.pending.has(id)) {
          this.pending.delete(id);
          reject(new Error(`timeout ${method}`));
        }
      }, 120000);
    });
  }
}

async function endpointUp() {
  try {
    const response = await fetch(`http://127.0.0.1:${PORT}/json/version`);
    return response.ok;
  } catch {
    return false;
  }
}

async function waitForEndpoint() {
  for (let attempt = 0; attempt < 150; attempt++) {
    if (await endpointUp()) return;
    await sleep(200);
  }
  throw new Error('chrome devtools endpoint never came up');
}

async function connect() {
  const response = await fetch(`http://127.0.0.1:${PORT}/json/new?${encodeURIComponent(url)}`, { method: 'PUT' });
  const target = await response.json();
  const ws = new WebSocket(target.webSocketDebuggerUrl);
  await new Promise((resolve, reject) => {
    ws.addEventListener('open', resolve, { once: true });
    ws.addEventListener('error', reject, { once: true });
  });
  return { cdp: new Cdp(ws), target };
}

async function main() {
  const profile = `${process.cwd()}/.dev/profile`.replaceAll('\\', '/');
  const already = await endpointUp();
  let chrome = null;
  if (!already) {
    chrome = spawn(
      CHROME,
      [
        `--remote-debugging-port=${PORT}`,
        '--headless=new',
        '--enable-unsafe-swiftshader',
        '--hide-scrollbars',
        '--disable-extensions',
        '--disable-background-timer-throttling',
        '--disable-renderer-backgrounding',
        '--no-first-run',
        '--no-default-browser-check',
        '--force-device-scale-factor=1',
        `--user-data-dir=${profile}`,
      ],
      { stdio: 'ignore' },
    );
  }
  let exitCode = 0;
  try {
    await waitForEndpoint();
    const { cdp, target } = await connect();
    await cdp.send('Page.enable');
    await cdp.send('Runtime.enable');
    await cdp.send('Emulation.setDeviceMetricsOverride', { width, height, deviceScaleFactor: 1, mobile: false });

    // wait for the staged scene
    let ready = false;
    for (let attempt = 0; attempt < 200; attempt++) {
      const result = await cdp.send('Runtime.evaluate', {
        expression: 'window.__shotReady === true',
        returnByValue: true,
      }).catch(() => ({ result: { value: false } }));
      if (result?.result?.value) {
        ready = true;
        break;
      }
      await sleep(100);
    }
    if (!ready) console.error('warning: shot never reported ready');
    const errors = await cdp.send('Runtime.evaluate', {
      expression: 'JSON.stringify(window.__errors || [])',
      returnByValue: true,
    });
    if (ready) await sleep(mode === 'shot' ? 900 : 300);

    if (mode === 'shot') {
      const shot = await cdp.send('Page.captureScreenshot', { format: 'jpeg', quality: 88, captureBeyondViewport: false });
      mkdirSync(dirname(outPath), { recursive: true });
      writeFileSync(outPath, Buffer.from(shot.data, 'base64'));
      console.log(`saved ${outPath}`);
    } else {
      const expression = outPath;
      const result = await cdp.send('Runtime.evaluate', { expression, returnByValue: true, awaitPromise: true });
      console.log(JSON.stringify(result.result?.value ?? result, null, 2));
    }
    const errorLog = errors?.result?.value;
    if (errorLog && errorLog !== '[]') console.error('page errors:', errorLog);
    await fetch(`http://127.0.0.1:${PORT}/json/close/${target.id}`).catch(() => {});
  } catch (error) {
    console.error('driver failed:', error.message);
    exitCode = 1;
  } finally {
    if (chrome) {
      try {
        const version = await fetch(`http://127.0.0.1:${PORT}/json/version`).then((r) => r.json());
        const browser = new WebSocket(version.webSocketDebuggerUrl);
        await new Promise((resolve) => {
          browser.addEventListener('open', resolve, { once: true });
          browser.addEventListener('error', resolve, { once: true });
        });
        const cdp = new Cdp(browser);
        await cdp.send('Browser.close').catch(() => {});
      } catch {
        /* already gone */
      }
      chrome.kill();
    }
  }
  process.exit(exitCode);
}

main();

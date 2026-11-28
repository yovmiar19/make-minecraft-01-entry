// Development driver. It opens a page in headless Chrome over the DevTools protocol, waits for
// window.__shotReady, then captures a JPEG or evaluates an expression and prints the result. It is
// not part of the game: game/ never loads this file.
//
//   node .dev/capture.mjs <url> shot <out-path> [width] [height]
//   node .dev/capture.mjs <url> eval '<javascript>'

import { spawn } from 'node:child_process';
import { mkdirSync, writeFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';

const CHROME = process.env.CHROME_PATH || 'C:/Program Files/Google/Chrome/Application/chrome.exe';
const PORT = 9333;
const [, , url, mode, output, widthArg, heightArg] = process.argv;
const width = Number(widthArg) || 1280;
const height = Number(heightArg) || 720;
const sleep = (ms) => new Promise((done) => setTimeout(done, ms));

class Cdp {
  constructor(socket) {
    this.socket = socket;
    this.nextId = 1;
    this.pending = new Map();
    socket.addEventListener('message', (event) => {
      const message = JSON.parse(event.data);
      if (!message.id || !this.pending.has(message.id)) return;
      const job = this.pending.get(message.id);
      this.pending.delete(message.id);
      if (message.error) job.reject(new Error(JSON.stringify(message.error)));
      else job.resolve(message.result);
    });
  }

  send(method, params = {}) {
    const id = this.nextId++;
    this.socket.send(JSON.stringify({ id, method, params }));
    return new Promise((resolveJob, reject) => {
      this.pending.set(id, { resolve: resolveJob, reject });
      setTimeout(() => {
        if (!this.pending.has(id)) return;
        this.pending.delete(id);
        reject(new Error(`timeout: ${method}`));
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
  throw new Error('Chrome DevTools endpoint never came up');
}

async function connect(urlToOpen) {
  const response = await fetch(
    `http://127.0.0.1:${PORT}/json/new?${encodeURIComponent(urlToOpen)}`,
    { method: 'PUT' },
  );
  const target = await response.json();
  const socket = new WebSocket(target.webSocketDebuggerUrl);
  await new Promise((resolveJob, reject) => {
    socket.addEventListener('open', resolveJob, { once: true });
    socket.addEventListener('error', reject, { once: true });
  });
  return { cdp: new Cdp(socket), target };
}

async function main() {
  const profile = `${process.cwd()}/.dev/profile`.replaceAll('\\', '/');
  const running = await endpointUp();
  let chrome = null;
  if (!running) {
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
    const { cdp, target } = await connect(url);
    await cdp.send('Page.enable');
    await cdp.send('Runtime.enable');
    await cdp.send('Emulation.setDeviceMetricsOverride', {
      width,
      height,
      deviceScaleFactor: 1,
      mobile: false,
    });

    let ready = false;
    for (let attempt = 0; attempt < 200; attempt++) {
      const probe = await cdp
        .send('Runtime.evaluate', {
          expression: 'window.__shotReady === true',
          returnByValue: true,
        })
        .catch(() => ({ result: { value: false } }));
      if (probe?.result?.value) {
        ready = true;
        break;
      }
      await sleep(100);
    }
    if (!ready) console.error('warning: the page never reported ready');

    const errors = await cdp.send('Runtime.evaluate', {
      expression: 'JSON.stringify(window.__errors || [])',
      returnByValue: true,
    });
    if (ready) await sleep(mode === 'shot' ? 900 : 300);

    if (mode === 'shot') {
      const shot = await cdp.send('Page.captureScreenshot', {
        format: 'jpeg',
        quality: 88,
        captureBeyondViewport: false,
      });
      const file = resolve(output);
      mkdirSync(dirname(file), { recursive: true });
      writeFileSync(file, Buffer.from(shot.data, 'base64'));
      console.log(`saved ${output}`);
    } else {
      const result = await cdp.send('Runtime.evaluate', {
        expression: output,
        returnByValue: true,
        awaitPromise: true,
      });
      console.log(JSON.stringify(result.result?.value ?? result, null, 2));
    }

    const pageErrors = errors?.result?.value;
    if (pageErrors && pageErrors !== '[]') console.error('page errors:', pageErrors);
    await fetch(`http://127.0.0.1:${PORT}/json/close/${target.id}`).catch(() => {});
  } catch (error) {
    console.error('driver failed:', error.message);
    exitCode = 1;
  } finally {
    if (chrome) {
      try {
        const version = await fetch(`http://127.0.0.1:${PORT}/json/version`).then((r) => r.json());
        const socket = new WebSocket(version.webSocketDebuggerUrl);
        await new Promise((resolveJob) => {
          socket.addEventListener('open', resolveJob, { once: true });
          socket.addEventListener('error', resolveJob, { once: true });
        });
        await new Cdp(socket).send('Browser.close').catch(() => {});
      } catch {
        /* already gone */
      }
      chrome.kill();
    }
  }
  process.exit(exitCode);
}

main();

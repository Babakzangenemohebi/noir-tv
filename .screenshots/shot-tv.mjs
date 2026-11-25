// NOIR TV visual verification at 1920x1080: home, D-pad focus, TV grid,
// player (tries channels until one actually plays), movie browse, detail, VOD.
// Drives the cached Playwright chromium over CDP — no packages.
// Usage: node shot-tv.mjs [url] [outdir]
import { execFile } from 'node:child_process';
import { writeFile, mkdir } from 'node:fs/promises';

const CHROME = `${process.env.HOME}/.cache/ms-playwright/chromium-1148/chrome-linux/chrome`;
const URL = process.argv[2] || 'http://127.0.0.1:4173/';
const OUT = process.argv[3] || `${process.env.HOME}/workspace/noir-tv-site/.screenshots`;
const PORT = 9334;

await mkdir(OUT, { recursive: true });
const chrome = execFile(CHROME, [
  '--headless=new', '--no-sandbox', `--remote-debugging-port=${PORT}`,
  '--window-size=1920,1080', '--hide-scrollbars', '--no-first-run',
  '--disable-gpu', '--autoplay-policy=no-user-gesture-required',
  ...(process.env.HTTP_PROXY ? [`--proxy-server=${process.env.HTTP_PROXY}`] : []), URL,
], () => {});
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

let targets;
for (let i = 0; i < 40; i++) {
  await sleep(500);
  try {
    targets = await (await fetch(`http://127.0.0.1:${PORT}/json/list`)).json();
    if (targets?.some((t) => t.type === 'page')) break;
  } catch { /* not up yet */ }
}
const page = targets.find((t) => t.type === 'page');
if (!page) throw new Error('no page target found');
const ws = new WebSocket(page.webSocketDebuggerUrl);
await new Promise((res, rej) => { ws.onopen = res; ws.onerror = rej; });

let id = 0;
const pending = new Map();
const consoleMsgs = [];
ws.onmessage = (ev) => {
  const msg = JSON.parse(ev.data);
  if (msg.id && pending.has(msg.id)) { pending.get(msg.id)(msg); pending.delete(msg.id); }
  if (msg.method === 'Runtime.consoleAPICalled' && ['error', 'warning'].includes(msg.params.type)) {
    consoleMsgs.push(msg.params.type + ': ' + msg.params.args.map((a) => a.value ?? a.description ?? '').join(' '));
  }
  if (msg.method === 'Runtime.exceptionThrown') {
    consoleMsgs.push('EXCEPTION: ' + JSON.stringify(msg.params.exceptionDetails.exception?.description || msg.params.exceptionDetails.text));
  }
};
const send = (method, params = {}) => new Promise((resolve) => {
  const mid = ++id;
  pending.set(mid, resolve);
  ws.send(JSON.stringify({ id: mid, method, params }));
});
const evalJs = async (expr) => {
  const res = await send('Runtime.evaluate', { expression: expr, awaitPromise: true, returnByValue: true });
  if (res.result?.exceptionDetails) return 'JS-ERROR: ' + JSON.stringify(res.result.exceptionDetails.exception?.description || res.result.exceptionDetails.text);
  return res.result?.result?.value;
};
const shot = async (name) => {
  const res = await send('Page.captureScreenshot', { format: 'png' });
  await writeFile(`${OUT}/${name}.png`, Buffer.from(res.result.data, 'base64'));
  console.log('saved', name);
};
const key = async (k, code, keyCode) => {
  await send('Input.dispatchKeyEvent', { type: 'keyDown', key: k, code, windowsVirtualKeyCode: keyCode });
  await send('Input.dispatchKeyEvent', { type: 'keyUp', key: k, code, windowsVirtualKeyCode: keyCode });
  await sleep(350);
};

await send('Page.enable');
await send('Runtime.enable');
await send('Emulation.setDeviceMetricsOverride', { width: 1920, height: 1080, deviceScaleFactor: 1, mobile: false });
await sleep(5000);
console.log('state:', await evalJs(`JSON.stringify({title: document.title, tiles: document.querySelectorAll('.ch-tile').length, cards: document.querySelectorAll('.card').length, hls: typeof window.Hls})`));

await shot('01-home');
await key('ArrowLeft', 'ArrowLeft', 37);
await shot('02-home-focus');

// TV grid
await evalJs(`document.querySelector('[data-view="tv"]').click()`);
await sleep(2000);
await shot('03-tv-grid');
console.log('tv grid:', await evalJs(`document.querySelectorAll('#tvGrid .ch-tile').length + ' tiles'`));

// Player: try channel tiles until one plays
let playing = false;
for (let attempt = 0; attempt < 3 && !playing; attempt++) {
  await evalJs(`(() => { const tiles = document.querySelectorAll('#tvGrid .ch-tile'); if (tiles[${attempt}]) tiles[${attempt}].click(); return true; })()`);
  await sleep(9000);
  const st = await evalJs(`(() => { const v = document.querySelector('#video'); return JSON.stringify({paused: v.paused, ready: v.readyState, vw: v.videoWidth, t: Math.round(v.currentTime), err: !!document.querySelector('#perr.open'), title: document.querySelector('#pTitle').textContent}); })()`);
  console.log('player attempt', attempt, st);
  const parsed = JSON.parse(st);
  playing = !parsed.paused && parsed.ready >= 2;
  if (!playing) await key('Escape', 'Escape', 27);
}
await shot('04-player');
await key('Escape', 'Escape', 27);
await sleep(800);

// Movies
await evalJs(`document.querySelector('[data-view="movies"]').click()`);
await sleep(2000);
await shot('05-movies');
await evalJs(`(() => { const c = document.querySelector('#mvGrid .card'); if (c) c.click(); return true; })()`);
await sleep(1500);
await shot('06-detail');
await key('Escape', 'Escape', 27);
await sleep(600);

// VOD
await evalJs(`document.querySelector('[data-view="vod"]').click()`);
await sleep(2000);
await shot('07-vod');

console.log('console errors/warnings:', consoleMsgs.length ? consoleMsgs.slice(0, 10) : 'none');
ws.close();
chrome.kill();
process.exit(0);

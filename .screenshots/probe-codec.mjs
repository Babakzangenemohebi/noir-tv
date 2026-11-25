import { execFile } from 'node:child_process';
const CHROME = `${process.env.HOME}/.cache/ms-playwright/chromium-1148/chrome-linux/chrome`;
const PORT = 9337;
const chrome = execFile(CHROME, ['--headless=new', '--no-sandbox', `--remote-debugging-port=${PORT}`,
  '--window-size=800,600', '--no-first-run', '--disable-gpu', 'http://127.0.0.1:4175/'], () => {});
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
let targets;
for (let i = 0; i < 40; i++) { await sleep(500); try { targets = await (await fetch(`http://127.0.0.1:${PORT}/json/list`)).json(); if (targets?.some((t) => t.type === 'page')) break; } catch {} }
const page = targets.find((t) => t.type === 'page');
const ws = new WebSocket(page.webSocketDebuggerUrl);
await new Promise((res, rej) => { ws.onopen = res; ws.onerror = rej; });
let id = 0; const pending = new Map();
ws.onmessage = (ev) => { const m = JSON.parse(ev.data); if (m.id && pending.has(m.id)) { pending.get(m.id)(m); pending.delete(m.id); } };
const send = (method, params = {}) => new Promise((resolve) => { const mid = ++id; pending.set(mid, resolve); ws.send(JSON.stringify({ id: mid, method, params })); });
const evalJs = async (e) => (await send('Runtime.evaluate', { expression: e, awaitPromise: true, returnByValue: true })).result?.result?.value;
await send('Page.enable'); await send('Runtime.enable'); await sleep(3000);
console.log(await evalJs(`JSON.stringify({
  h264_mp4: document.createElement('video').canPlayType('video/mp4; codecs="avc1.64001f, mp4a.40.2"'),
  h264_ms: MediaSource.isTypeSupported('video/mp4; codecs="avc1.64001f, mp4a.40.2"'),
  vp9_ms: MediaSource.isTypeSupported('video/mp4; codecs="vp09.00.10.08, opus"'),
  vp8_ms: MediaSource.isTypeSupported('video/webm; codecs="vp8, opus"'),
  av1_ms: MediaSource.isTypeSupported('video/mp4; codecs="av01.0.05M.08"'),
  aac: MediaSource.isTypeSupported('audio/mp4; codecs="mp4a.40.2"'),
  opus: MediaSource.isTypeSupported('audio/webm; codecs="opus"')
}, null, 1)`));
ws.close(); chrome.kill(); process.exit(0);

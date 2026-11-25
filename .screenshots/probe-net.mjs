import { execFile } from 'node:child_process';
const CHROME = `${process.env.HOME}/.cache/ms-playwright/chromium-1148/chrome-linux/chrome`;
const PORT = 9336;
const chrome = execFile(CHROME, ['--headless=new', '--no-sandbox', `--remote-debugging-port=${PORT}`,
  '--window-size=800,600', '--no-first-run', '--disable-gpu',
  ...(process.env.HTTP_PROXY ? [`--proxy-server=${process.env.HTTP_PROXY}`] : []),
  'http://127.0.0.1:4173/'], () => {});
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
for (const u of ['https://example.com/', 'https://noir-hls-proxy.aizangenemohebi.workers.dev/?u=https%3A%2F%2Fhls.247box.live%2Fhls%2Fstream.m3u8', 'https://hls.247box.live/hls/stream.m3u8']) {
  console.log(u.slice(0, 70), '=>', await evalJs(`fetch(${JSON.stringify(u)}, {mode: 'cors'}).then(r => 'HTTP ' + r.status).catch(e => 'FAIL ' + e.name + ': ' + e.message)`));
}
ws.close(); chrome.kill(); process.exit(0);

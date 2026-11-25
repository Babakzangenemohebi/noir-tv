import { execFile } from 'node:child_process';
const CHROME = `${process.env.HOME}/.cache/ms-playwright/chromium-1148/chrome-linux/chrome`;
const PORT = 9338;
const chrome = execFile(CHROME, ['--headless=new', '--no-sandbox', `--remote-debugging-port=${PORT}`,
  '--window-size=1920,1080', '--no-first-run', '--disable-gpu', 'http://127.0.0.1:4175/'], () => {});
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
await send('Page.enable'); await send('Runtime.enable'); await sleep(4000);
const who = () => evalJs(`(() => { const f = document.querySelector('.focused'); return JSON.stringify({ focused: f ? (f.textContent || '').trim().slice(0, 30) + ' [' + f.className + ']' : 'none', scrollY: Math.round(window.scrollY), focusables: document.querySelectorAll('.f').length }); })()`);
console.log('initial:', await who());
for (const k of ['ArrowRight', 'ArrowRight', 'ArrowDown']) {
  await send('Input.dispatchKeyEvent', { type: 'keyDown', key: k, code: k, windowsVirtualKeyCode: { ArrowRight: 39, ArrowDown: 40 }[k] });
  await send('Input.dispatchKeyEvent', { type: 'keyUp', key: k, code: k, windowsVirtualKeyCode: { ArrowRight: 39, ArrowDown: 40 }[k] });
  await sleep(400);
  console.log('after', k, ':', await who());
}
ws.close(); chrome.kill(); process.exit(0);

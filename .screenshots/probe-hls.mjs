// Probe: attach vendored hls.js to a known-good manifest in this browser and
// log every Hls event + the video state, to find why the player stalls.
import { execFile } from 'node:child_process';
import { mkdir } from 'node:fs/promises';

const CHROME = `${process.env.HOME}/.cache/ms-playwright/chromium-1148/chrome-linux/chrome`;
const URL = process.argv[2] || 'http://127.0.0.1:4173/';
const STREAM = process.argv[3] || 'https://hls.247box.live/hls/stream.m3u8';
const PORT = 9335;
const chrome = execFile(CHROME, [
  '--headless=new', '--no-sandbox', `--remote-debugging-port=${PORT}`,
  '--window-size=1280,720', '--no-first-run', '--disable-gpu',
  '--autoplay-policy=no-user-gesture-required',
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
const ws = new WebSocket(page.webSocketDebuggerUrl);
await new Promise((res, rej) => { ws.onopen = res; ws.onerror = rej; });
let id = 0;
const pending = new Map();
ws.onmessage = (ev) => {
  const msg = JSON.parse(ev.data);
  if (msg.id && pending.has(msg.id)) { pending.get(msg.id)(msg); pending.delete(msg.id); }
  if (msg.method === 'Runtime.consoleAPICalled') {
    console.log('[page]', msg.params.args.map((a) => a.value ?? a.description ?? '').join(' '));
  }
  if (msg.method === 'Runtime.exceptionThrown') {
    console.log('[EXC]', msg.params.exceptionDetails.exception?.description || msg.params.exceptionDetails.text);
  }
};
const send = (method, params = {}) => new Promise((resolve) => {
  const mid = ++id;
  pending.set(mid, resolve);
  ws.send(JSON.stringify({ id: mid, method, params }));
});
const evalJs = async (expr) => {
  const res = await send('Runtime.evaluate', { expression: expr, awaitPromise: true, returnByValue: true });
  return res.result?.result?.value;
};
await send('Page.enable');
await send('Runtime.enable');
await sleep(4000);
console.log('Hls supported:', await evalJs(`window.Hls ? Hls.isSupported() : 'no Hls'`));
console.log('MSE:', await evalJs(`!!window.MediaSource`));
await evalJs(`(() => {
  const v = document.createElement('video');
  v.muted = true; v.playsInline = true; v.id = 'probeVideo';
  v.style.cssText = 'position:fixed;left:0;top:0;width:640px;height:360px;z-index:9999;background:#000';
  document.body.appendChild(v);
  const h = new Hls({ debug: false });
  window.__probeHls = h; window.__probeVideo = v;
  h.on(Hls.Events.MANIFEST_PARSED, () => console.log('EV MANIFEST_PARSED levels=' + h.levels.length));
  h.on(Hls.Events.LEVEL_LOADED, (_e, d) => console.log('EV LEVEL_LOADED details=' + JSON.stringify(d.details && { live: d.details.live, target: d.details.targetduration })));
  h.on(Hls.Events.FRAG_LOADED, () => console.log('EV FRAG_LOADED'));
  h.on(Hls.Events.ERROR, (_e, d) => console.log('EV ERROR type=' + d.type + ' details=' + d.details + ' fatal=' + d.fatal + ' reason=' + (d.reason || '') + ' response=' + JSON.stringify(d.response && d.response.code)));
  v.addEventListener('error', () => console.log('VIDEO error code=' + (v.error && v.error.code)));
  v.addEventListener('playing', () => console.log('VIDEO playing'));
  v.addEventListener('stalled', () => console.log('VIDEO stalled'));
  h.loadSource(${JSON.stringify(STREAM)});
  h.attachMedia(v);
  v.play().catch((e) => console.log('play() rejected: ' + e.name + ' ' + e.message));
  return true;
})()`);
for (let i = 0; i < 3; i++) {
  await sleep(5000);
  console.log('state @' + (i + 1) * 5 + 's:', await evalJs(`(() => { const v = window.__probeVideo; return JSON.stringify({ paused: v.paused, ready: v.readyState, vw: v.videoWidth, vh: v.videoHeight, t: +v.currentTime.toFixed(1), err: v.error && v.error.code }); })()`));
}
ws.close();
chrome.kill();
process.exit(0);

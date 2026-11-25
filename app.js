'use strict';
/* NOIR TV — single-user static TV app.
 * No accounts, no login, no server. Favorites + resume live in localStorage
 * on this device only. Streams: HLS via the vendored hls.js; http:// streams
 * go through the NOIR HLS proxy; a channel is retried on its next server
 * when one fails. Movies/series are browse + trailer only — no downloads. */
const $ = (s, r) => (r || document).querySelector(s);
const $$ = (s, r) => [...(r || document).querySelectorAll(s)];
const HLS_PROXY = 'https://noir-hls-proxy.aizangenemohebi.workers.dev';
const WORKER_URL = 'https://api.iptvdark.workers.dev/channels.json';
const CAT_FA = { general: 'سراسری', news: 'خبر', movies: 'فیلم و سریال', music: 'موزیک', entertainment: 'سرگرمی', kids: 'کودک', sports: 'ورزشی', documentary: 'مستند', religious: 'مذهبی', other: 'دیگر' };
const CAT_ALIAS = { general: 'general', national: 'general', local: 'general', regional: 'general', news: 'news', business: 'news', movies: 'movies', 'movies & series': 'movies', series: 'movies', classic: 'movies', 'gem tv networks': 'movies', music: 'music', entertainment: 'entertainment', comedy: 'entertainment', persiana: 'entertainment', turkish: 'entertainment', arabic: 'general', kids: 'kids', children: 'kids', 'kids & teens': 'kids', sports: 'sports', sport: 'sports', documentary: 'documentary', culture: 'documentary', lifestyle: 'entertainment', family: 'entertainment', cooking: 'entertainment', religious: 'religious', education: 'general', 'radio - music': 'music', adult: 'adult', '18+': 'adult', '18 plus': 'adult', xxx: 'adult', erotic: 'adult', mature: 'adult', 'adult movies': 'adult' };
const PREF_HOSTS = ['persiran.online', '5centscdn.com', 'stream.bitaneshan.com', 'stream.behbodin.com', 'cp12.adabmedia.com', 'gemextra.tamashaland.com'];
const STATIC_TOKENS = new Set(['onetv202']);

const faNum = (n) => Number(n).toLocaleString('fa-IR');
const faClock = (s) => { s = Math.max(0, Math.floor(s)); return faNum(String(Math.floor(s / 60)).padStart(2, '0')) + ':' + faNum(String(s % 60).padStart(2, '0')); };
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const proxied = (u) => u.startsWith('http://') ? HLS_PROXY + '/?u=' + encodeURIComponent(u) : u;

/* ---------------- storage (this device only) ---------------- */
const store = {
  get(k, d) { try { const v = localStorage.getItem('noirtv:' + k); return v == null ? d : JSON.parse(v); } catch { return d; } },
  set(k, v) { try { localStorage.setItem('noirtv:' + k, JSON.stringify(v)); } catch { /* private mode */ } },
};
let favs = store.get('favs', { ch: [], mv: [], vod: [] });
let lastCh = store.get('last', null);
let positions = store.get('pos', {});
const saveFavs = () => store.set('favs', favs);
const savePos = () => store.set('pos', positions);

/* ---------------- state ---------------- */
const S = {
  view: 'home',
  channels: [], movies: [], vod: [],
  tvCat: 'all', tvQ: '', mvType: 'all', mvGenre: 'all', mvQ: '', vodSrc: 'all',
  focus: null, player: null, detail: null,
};

/* ---------------- data ---------------- */
function hostRank(u) { const i = PREF_HOSTS.findIndex((h) => u.includes(h)); return i < 0 ? PREF_HOSTS.length : i; }
function playable(u) {
  if (typeof u !== 'string') return false;
  const s = u.trim();
  if (!s.startsWith('http://') && !s.startsWith('https://')) return false;
  const wrapped = /\.php\?/i.test(s) && (() => { try { return /\.m3u8/i.test(decodeURIComponent(s)); } catch { return false; } })();
  if (!/\.m3u8(\?|$)/i.test(s) && !wrapped) return false;
  const t = s.match(/[?&](?:token|wmsAuthSign|authSign)=([^&]*)/i);
  if (t && !STATIC_TOKENS.has(decodeURIComponent(t[1]).toLowerCase())) return false;
  return true;
}
function normCh(raw) {
  if (!raw || typeof raw !== 'object') return null;
  const id = typeof raw.id === 'number' ? 'fa:' + raw.id : (typeof raw.id === 'string' && raw.id ? raw.id : null);
  if (!id) return null;
  const name = String(raw.name || '').trim();
  if (!name) return null;
  const srcs = [];
  const push = (title, url) => { if (playable(url) && !srcs.some((x) => x.url === url)) srcs.push({ title: String(title || '').trim() || ('سرور ' + (srcs.length + 1)), url }); };
  if (raw.url !== undefined) push('', raw.url);
  (Array.isArray(raw.sources) ? raw.sources : []).forEach((x) => typeof x === 'string' ? push('', x) : push(x.title, x.url));
  if (!srcs.length) return null;
  srcs.sort((a, b) => hostRank(a.url) - hostRank(b.url));
  let cats = [];
  if (Array.isArray(raw.categories)) cats = raw.categories.map((c) => CAT_ALIAS[String(c || '').trim().toLowerCase()] || 'other');
  else if (raw.categoryEn !== undefined) cats = [CAT_ALIAS[String(raw.categoryEn).trim().toLowerCase()] || 'other'];
  else if (raw.category !== undefined) cats = [CAT_ALIAS[String(raw.category).trim().toLowerCase()] || 'other'];
  cats = [...new Set(cats)].filter((c) => c !== 'other');
  if (!cats.length) cats = ['other'];
  if (cats.includes('adult')) return null;
  return { id, name, nameEn: String(raw.nameEn || name).trim(), logo: raw.image || raw.logo || '', cats, sources: srcs.slice(0, 4), vpn: raw.vpn === true, fa: raw.origin !== 'world' || !!raw.iran };
}

async function loadData() {
  const [ch, mv, vd] = await Promise.all([
    fetch('data/channels.json').then((r) => r.json()),
    fetch('data/movies.json').then((r) => r.json()),
    fetch('data/vod.json').then((r) => r.json()),
  ]);
  S.channels = ch.channels || [];
  S.movies = mv.items || [];
  S.vod = vd.items || [];
  refreshChannelsLive();
}

/* fresh list when the network allows it; the bundled file stays the fallback */
async function refreshChannelsLive() {
  try {
    const ctl = new AbortController();
    const t = setTimeout(() => ctl.abort(), 6000);
    const r = await fetch(WORKER_URL, { signal: ctl.signal });
    clearTimeout(t);
    if (!r.ok) return;
    const j = await r.json();
    const list = (Array.isArray(j) ? j : j.channels || []).map(normCh).filter(Boolean);
    if (!list.length) return;
    const byId = new Map(S.channels.map((c) => [c.id, c]));
    list.forEach((c) => byId.set(c.id, c));
    S.channels = [...byId.values()].sort((a, b) => ((b.fa ? 1 : 0) - (a.fa ? 1 : 0)) || a.name.localeCompare(b.name, 'fa'));
    if (S.view === 'tv' || S.view === 'home') render();
  } catch { /* offline — the bundled list stays */ }
}

/* ---------------- focus engine (D-pad + mouse) ---------------- */
function scopeRoot() {
  if ($('#playerOverlay').classList.contains('open')) return $('#playerOverlay');
  if ($('#detailOverlay').classList.contains('open')) return $('#detailOverlay');
  return document.body;
}
function focusables() {
  const root = scopeRoot();
  return $$('.f', root).filter((el) => {
    if (el.closest('.view') && !el.closest('.view').classList.contains('active') && root === document.body) return false;
    const r = el.getBoundingClientRect();
    return r.width > 0 && r.height > 0 && getComputedStyle(el).visibility !== 'hidden';
  });
}
function setFocus(el) {
  if (!el) return;
  $$('.focused').forEach((x) => x.classList.remove('focused'));
  el.classList.add('focused');
  S.focus = el;
  el.scrollIntoView({ block: 'nearest', inline: 'nearest' });
}
function moveFocus(dir) {
  const list = focusables();
  if (!list.length) return;
  if (!S.focus || !list.includes(S.focus)) { setFocus(list[0]); return; }
  const r = S.focus.getBoundingClientRect();
  const cx = r.left + r.width / 2, cy = r.top + r.height / 2;
  let best = null, bestScore = Infinity;
  for (const el of list) {
    if (el === S.focus) continue;
    const b = el.getBoundingClientRect();
    const x = b.left + b.width / 2, y = b.top + b.height / 2;
    const dx = x - cx, dy = y - cy;
    let primary, secondary;
    if (dir === 'left') { if (dx >= -8) continue; primary = -dx; secondary = Math.abs(dy); }
    if (dir === 'right') { if (dx <= 8) continue; primary = dx; secondary = Math.abs(dy); }
    if (dir === 'up') { if (dy >= -8) continue; primary = -dy; secondary = Math.abs(dx); }
    if (dir === 'down') { if (dy <= 8) continue; primary = dy; secondary = Math.abs(dx); }
    const score = primary + secondary * 2.2;
    if (score < bestScore) { bestScore = score; best = el; }
  }
  if (best) setFocus(best);
}
document.addEventListener('mouseover', (e) => { const f = e.target.closest('.f'); if (f) setFocus(f); });
document.addEventListener('keydown', (e) => {
  const inInput = S.focus && S.focus.tagName === 'INPUT';
  if (e.key === 'ArrowLeft' && inInput) return; /* text cursor */
  if (e.key === 'ArrowRight' && inInput) return;
  if (e.key === 'ArrowUp' && inInput) { e.preventDefault(); setFocus($('.grid .f, .rail .f') || S.focus); return; }
  if (e.key === 'ArrowDown' && inInput) { e.preventDefault(); moveFocus('down'); return; }
  const map = { ArrowLeft: 'left', ArrowRight: 'right', ArrowUp: 'up', ArrowDown: 'down' };
  if (map[e.key]) {
    e.preventDefault();
    if (S.player && S.player.kind === 'tv' && (e.key === 'ArrowUp' || e.key === 'ArrowDown')) { zap(e.key === 'ArrowUp' ? -1 : 1); return; }
    if (S.player && S.player.kind === 'vod' && (e.key === 'ArrowLeft' || e.key === 'ArrowRight')) { seekBy(e.key === 'ArrowRight' ? 10 : -10); return; }
    moveFocus(map[e.key]);
    return;
  }
  if (e.key === 'Enter' || e.key === ' ') { if (S.focus) { e.preventDefault(); S.focus.click(); } return; }
  if (e.key === 'Escape' || e.key === 'Backspace' || e.key === 'BrowserBack' || e.keyCode === 461) { e.preventDefault(); goBack(); }
});

/* ---------------- navigation ---------------- */
function showView(v) {
  S.view = v;
  $$('.view').forEach((x) => x.classList.remove('active'));
  $('#view-' + v).classList.add('active');
  $$('#mainNav button').forEach((b) => b.classList.toggle('active', b.dataset.view === v));
  render();
  const first = focusables()[0];
  if (first) setFocus(first);
  window.scrollTo(0, 0);
}
function goBack() {
  if (S.player) { closePlayer(); return; }
  if (S.detail) { closeDetail(); return; }
  if (S.view !== 'home') showView('home');
}

/* ---------------- cards ---------------- */
function chCard(c, extra) {
  const fav = favs.ch.includes(c.id);
  const logo = c.logo
    ? `<img src="${esc(c.logo)}" alt="" loading="lazy" onerror="this.outerHTML='<div class=\\'ini\\'>${esc(c.name.trim()[0] || '؟')}</div>'">`
    : `<div class="ini">${esc(c.name.trim()[0] || '؟')}</div>`;
  return `<button class="f ch-tile" data-act="play-ch" data-id="${esc(c.id)}" ${extra || ''}>
    <div class="logo">${logo}</div>
    <div class="nm">${esc(c.name)}${fav ? '<span class="badge fav">★</span>' : ''}${c.vpn ? '<span class="badge vpn">VPN</span>' : ''}</div>
    <div class="cat">${c.cats.map((x) => CAT_FA[x] || x).join(' • ')}</div>
  </button>`;
}
function mvCard(m) {
  const fav = favs.mv.includes(m.id);
  const poster = m.poster ? `<img class="thumb" src="${esc(m.poster)}" alt="" loading="lazy" onerror="this.style.display='none'">` : '';
  return `<button class="f card" data-act="detail" data-id="${esc(m.id)}">
    ${poster}
    <div class="body"><div class="t">${esc(m.titleFa)}${fav ? ' ★' : ''}</div>
    <div class="s">${m.year ? faNum(m.year) + ' • ' : ''}<span class="rate">★ ${faNum((m.rating || 0).toFixed(1))}</span>${m.genres && m.genres.length ? ' • ' + esc(m.genres.slice(0, 2).join('، ')) : ''}</div></div>
  </button>`;
}
function vodCard(v) {
  const pos = positions[v.id] || 0;
  const thumb = v.thumb ? `<img class="thumb" src="${esc(v.thumb)}" alt="" loading="lazy" onerror="this.style.display='none'">` : '';
  return `<button class="f card" data-act="play-vod" data-id="${esc(v.id)}">
    ${thumb}
    <div class="body"><div class="t">${esc(v.title)}</div>
    <div class="s">${v.source === 'archive' ? 'آرشیو — فیلم کلاسیک' : 'TED'}${pos > 30 ? ' • ادامه از ' + faClock(pos) : ''}</div></div>
  </button>`;
}
function rail(title, itemsHtml) {
  if (!itemsHtml) return '';
  return `<h2>${title}</h2><div class="rail">${itemsHtml}</div>`;
}

/* ---------------- views ---------------- */
function render() {
  ({ home: renderHome, tv: renderTv, movies: renderMovies, vod: renderVod, favs: renderFavs })[S.view]();
}
function renderHome() {
  const featured = S.movies.find((m) => m.synopsis && m.poster) || S.movies[0];
  const last = lastCh ? S.channels.find((c) => c.id === lastCh) : null;
  const resume = [];
  if (last) resume.push(chCard(last));
  Object.keys(positions).forEach((id) => {
    if (positions[id] > 30) { const v = S.vod.find((x) => x.id === id); if (v) resume.push(vodCard(v)); }
  });
  const fa = S.channels.filter((c) => c.fa).slice(0, 12);
  const topMv = [...S.movies].filter((m) => m.type === 'movie').sort((a, b) => b.rating - a.rating).slice(0, 12);
  const topTv = [...S.movies].filter((m) => m.type === 'tv').sort((a, b) => b.rating - a.rating).slice(0, 12);
  $('#view-home').innerHTML = `
    <div class="hero">
      ${featured && featured.poster ? `<img class="poster" src="${esc(featured.poster)}" alt="">` : ''}
      <div>
        <h1>${featured ? esc(featured.titleFa) : 'نوار'}</h1>
        <div class="meta">${featured ? faNum(featured.year) + ' • ★ ' + faNum(featured.rating.toFixed(1)) + ' • ' + esc((featured.genres || []).join('، ')) : ''}</div>
        <div class="syn">${featured && featured.synopsis ? esc(featured.synopsis) : 'فیلم و سریال، تلویزیون زنده و تماشای رایگان — همه در یک جا، برای تلویزیون.'}</div>
        <div class="actions">
          ${featured ? `<button class="f btn" data-act="detail" data-id="${esc(featured.id)}">جزئیات و تریلر</button>` : ''}
          <button class="f btn ghost" data-act="goto" data-view="tv">تلویزیون زنده</button>
        </div>
      </div>
    </div>
    ${resume.length ? rail('ادامه تماشا', resume.join('')) : ''}
    ${rail('کانال‌های ایرانی', fa.map((c) => chCard(c)).join(''))}
    ${rail('فیلم‌های برتر', topMv.map(mvCard).join(''))}
    ${rail('سریال‌های برتر', topTv.map(mvCard).join(''))}
    ${rail('تماشای رایگان', S.vod.slice(0, 12).map(vodCard).join(''))}`;
}
function tvList() {
  return S.channels.filter((c) =>
    (S.tvCat === 'all' || c.cats.includes(S.tvCat)) &&
    (!S.tvQ || c.name.includes(S.tvQ) || (c.nameEn || '').toLowerCase().includes(S.tvQ.toLowerCase())));
}
function renderTv() {
  const cats = ['all', ...new Set(S.channels.flatMap((c) => c.cats))].filter((c) => c === 'all' || CAT_FA[c]);
  const list = tvList();
  $('#view-tv').innerHTML = `
    <h2>تلویزیون زنده</h2>
    <div class="hint">با <b>↑ ↓</b> کانال عوض می‌شود؛ اگر یک سرور کار نکرد، خودش سراغ سرور بعدی می‌رود.</div>
    <div class="toolbar">
      <input id="tvSearch" class="f search" type="search" placeholder="جستجوی کانال…" value="${esc(S.tvQ)}">
      <span class="count">${faNum(list.length)} کانال از ${faNum(S.channels.length)}</span>
    </div>
    <div class="chips">${cats.map((c) => `<button class="f chip ${S.tvCat === c ? 'on' : ''}" data-act="cat" data-cat="${c}">${c === 'all' ? 'همه' : CAT_FA[c]}</button>`).join('')}</div>
    <div class="grid" id="tvGrid">${list.map((c) => chCard(c)).join('') || '<div class="empty">کانالی پیدا نشد.</div>'}</div>`;
  const inp = $('#tvSearch');
  inp.addEventListener('input', () => { S.tvQ = inp.value; const l = tvList(); $('#tvGrid').innerHTML = l.map((c) => chCard(c)).join('') || '<div class="empty">کانالی پیدا نشد.</div>'; $('.count').textContent = faNum(l.length) + ' کانال از ' + faNum(S.channels.length); });
}
function mvList() {
  return S.movies.filter((m) =>
    (S.mvType === 'all' || m.type === S.mvType) &&
    (S.mvGenre === 'all' || (m.genres || []).includes(S.mvGenre)) &&
    (!S.mvQ || m.titleFa.includes(S.mvQ) || (m.title || '').toLowerCase().includes(S.mvQ.toLowerCase())));
}
function renderMovies() {
  const genres = [...new Set(S.movies.flatMap((m) => m.genres || []))].slice(0, 14);
  const list = mvList();
  $('#view-movies').innerHTML = `
    <h2>فیلم و سریال</h2>
    <div class="hint">مرور و تریلر — برای تماشای کامل فیلم از بخش «تماشای رایگان» استفاده کنید.</div>
    <div class="toolbar">
      <input id="mvSearch" class="f search" type="search" placeholder="جستجوی فیلم یا سریال…" value="${esc(S.mvQ)}">
      <span class="count">${faNum(list.length)} عنوان</span>
    </div>
    <div class="chips">
      ${['all', 'movie', 'tv'].map((t) => `<button class="f chip ${S.mvType === t ? 'on' : ''}" data-act="mtype" data-v="${t}">${t === 'all' ? 'همه' : t === 'movie' ? 'فیلم' : 'سریال'}</button>`).join('')}
      <button class="f chip ${S.mvGenre === 'all' ? 'on' : ''}" data-act="mgenre" data-v="all">همه ژانرها</button>
      ${genres.map((g) => `<button class="f chip ${S.mvGenre === g ? 'on' : ''}" data-act="mgenre" data-v="${esc(g)}">${esc(g)}</button>`).join('')}
    </div>
    <div class="grid" id="mvGrid">${list.map(mvCard).join('') || '<div class="empty">چیزی پیدا نشد.</div>'}</div>`;
  const inp = $('#mvSearch');
  inp.addEventListener('input', () => { S.mvQ = inp.value; const l = mvList(); $('#mvGrid').innerHTML = l.map(mvCard).join('') || '<div class="empty">چیزی پیدا نشد.</div>'; $('.count').textContent = faNum(l.length) + ' عنوان'; });
}
function renderVod() {
  const list = S.vod.filter((v) => S.vodSrc === 'all' || v.source === S.vodSrc);
  $('#view-vod').innerHTML = `
    <h2>تماشای رایگان</h2>
    <div class="hint">فیلم‌های کلاسیک مالکیت عمومی و سخنرانی‌های TED — قانونی و رایگان، بدون دانلود.</div>
    <div class="chips">
      ${[['all', 'همه'], ['archive', 'فیلم کلاسیک'], ['ted', 'TED']].map(([v, l]) => `<button class="f chip ${S.vodSrc === v ? 'on' : ''}" data-act="vsrc" data-v="${v}">${l}</button>`).join('')}
    </div>
    <div class="grid">${list.map(vodCard).join('') || '<div class="empty">موردی نیست.</div>'}</div>`;
}
function renderFavs() {
  const chs = S.channels.filter((c) => favs.ch.includes(c.id));
  const mvs = S.movies.filter((m) => favs.mv.includes(m.id));
  $('#view-favs').innerHTML = `
    <h2>علاقه‌مندی‌ها</h2>
    ${chs.length ? '<h2>کانال‌ها</h2><div class="grid">' + chs.map((c) => chCard(c)).join('') + '</div>' : '<div class="empty">هنوز کانالی را نشان نکرده‌اید — روی یک کانال Enter بزنید و از دکمه‌ی علاقه‌مندی استفاده کنید.</div>'}
    ${mvs.length ? '<h2>فیلم و سریال</h2><div class="grid">' + mvs.map(mvCard).join('') + '</div>' : ''}`;
}


/* ---------------- detail ---------------- */
function openDetail(id) {
  const m = S.movies.find((x) => x.id === id);
  if (!m) return;
  S.detail = m;
  const fav = favs.mv.includes(m.id);
  $('#detailBody').innerHTML = `
    ${m.poster ? `<img class="poster" src="${esc(m.poster)}" alt="">` : ''}
    <div>
      <h1>${esc(m.titleFa)}</h1>
      <div class="meta">${m.year ? faNum(m.year) + ' • ' : ''}★ ${faNum((m.rating || 0).toFixed(1))}${m.runtime ? ' • ' + faNum(m.runtime) + ' دقیقه' : ''}${m.genres && m.genres.length ? ' • ' + esc(m.genres.join('، ')) : ''}</div>
      ${m.directorFa ? `<div class="meta">کارگردان: ${esc(m.directorFa)}</div>` : ''}
      <div class="syn">${m.synopsis ? esc(m.synopsis) : 'خلاصه‌ای برای این عنوان ثبت نشده است.'}</div>
      <div class="actions">
        <button class="f btn" id="trailerBtn">▶ تریلر در یوتیوب</button>
        <button class="f btn ghost" id="favBtn">${fav ? '★ از علاقه‌مندی‌ها حذف کن' : '☆ به علاقه‌مندی‌ها اضافه کن'}</button>
        <button class="f btn ghost" id="detailBack">بازگشت</button>
      </div>
    </div>`;
  $('#detailOverlay').classList.add('open');
  $('#trailerBtn').onclick = () => window.open(m.trailer, '_blank');
  $('#favBtn').onclick = () => {
    const i = favs.mv.indexOf(m.id);
    if (i >= 0) favs.mv.splice(i, 1); else favs.mv.push(m.id);
    saveFavs(); openDetail(m.id); render();
  };
  $('#detailBack').onclick = closeDetail;
  setFocus($('#trailerBtn'));
}
function closeDetail() {
  S.detail = null;
  $('#detailOverlay').classList.remove('open');
  const f = focusables()[0];
  if (f) setFocus(f);
}

/* ---------------- player ---------------- */
const video = $('#video');
let hls = null;
let saveTimer = null;
function showSpinner(on) { $('#spinner').classList.toggle('open', on); }
function showErr(title, text, canNext) {
  $('#perrTitle').textContent = title;
  $('#perrText').textContent = text;
  $('#perrNext').style.display = canNext ? '' : 'none';
  $('#perr').classList.add('open');
  showSpinner(false);
  setFocus($('#perrRetry'));
}
function hideErr() { $('#perr').classList.remove('open'); }
function setBar() {
  if (!S.player || S.player.kind !== 'vod' || !video.duration) return;
  $('#pfill').style.width = Math.min(100, (video.currentTime / video.duration) * 100) + '%';
  $('#pSub').textContent = faClock(video.currentTime) + ' / ' + faClock(video.duration);
}
function buildPbtns() {
  const p = S.player;
  const fav = p.kind === 'tv' ? favs.ch.includes(p.ch.id) : favs.vod.includes(p.item.id);
  $('#pbtns').innerHTML = `
    <button class="f pbtn" id="ppBtn">${video.paused ? '▶ پخش' : '⏸ توقف'}</button>
    ${p.kind === 'tv' ? '<button class="f pbtn" id="srvBtn">سرور بعدی</button>' : ''}
    <button class="f pbtn" id="pfavBtn">${fav ? '★ علاقه‌مندی' : '☆ علاقه‌مندی'}</button>
    <button class="f pbtn" id="pcloseBtn">بستن</button>`;
  $('#ppBtn').onclick = () => { if (video.paused) video.play().catch(() => {}); else video.pause(); buildPbtns(); setFocus($('#ppBtn')); };
  const srv = $('#srvBtn');
  if (srv) srv.onclick = () => { tryNextSource(true); };
  $('#pfavBtn').onclick = () => {
    if (p.kind === 'tv') { const i = favs.ch.indexOf(p.ch.id); if (i >= 0) favs.ch.splice(i, 1); else favs.ch.push(p.ch.id); }
    else { const i = favs.vod.indexOf(p.item.id); if (i >= 0) favs.vod.splice(i, 1); else favs.vod.push(p.item.id); }
    saveFavs(); buildPbtns(); setFocus($('#pfavBtn'));
  };
  $('#pcloseBtn').onclick = closePlayer;
}
function playUrl(url, isHls) {
  if (hls) { hls.destroy(); hls = null; }
  hideErr();
  showSpinner(true);
  if (isHls && window.Hls && Hls.isSupported()) {
    hls = new Hls({ maxBufferLength: 30, manifestLoadingMaxRetry: 2, levelLoadingMaxRetry: 2 });
    hls.loadSource(url);
    hls.attachMedia(video);
    hls.on(Hls.Events.MANIFEST_PARSED, () => video.play().catch(() => {}));
    hls.on(Hls.Events.ERROR, (_e, d) => { if (d.fatal) tryNextSource(false); });
  } else if (isHls && video.canPlayType('application/vnd.apple.mpegurl')) {
    video.src = url;
    video.play().catch(() => {});
  } else {
    video.src = url;
    video.play().catch(() => {});
  }
}
function tryNextSource(manual) {
  const p = S.player;
  if (!p || p.kind !== 'tv') { showErr('پخش نشد', 'این مورد فعلاً پخش نمی‌شود.', false); return; }
  p.srcIdx++;
  if (p.srcIdx >= p.ch.sources.length) {
    showErr('هیچ سروری جواب نداد', 'هر ' + faNum(p.ch.sources.length) + ' سرور این کانال امتحان شد و هیچ‌کدام پخش نشد. شاید با VPN یا دقایقی دیگر دوباره امتحان کنید.', false);
    return;
  }
  $('#pSub').textContent = 'سرور ' + faNum(p.srcIdx + 1) + ' از ' + faNum(p.ch.sources.length) + ' — ' + p.ch.sources[p.srcIdx].title;
  playUrl(proxied(p.ch.sources[p.srcIdx].url), true);
}
function openChannel(id) {
  const ch = S.channels.find((c) => c.id === id);
  if (!ch) return;
  S.player = { kind: 'tv', ch, srcIdx: 0 };
  lastCh = ch.id; store.set('last', lastCh);
  $('#pTitle').textContent = ch.name;
  $('#pSub').textContent = 'سرور ۱ از ' + faNum(ch.sources.length) + ' — ' + ch.sources[0].title;
  $('#playerOverlay').classList.add('open');
  buildPbtns();
  playUrl(proxied(ch.sources[0].url), true);
  setFocus($('#ppBtn'));
}
function zap(dir) {
  const list = tvList();
  if (!list.length) return;
  const i = list.findIndex((c) => c.id === S.player.ch.id);
  const next = list[(i + dir + list.length) % list.length];
  if (next) openChannel(next.id);
}
function openVod(id) {
  const item = S.vod.find((x) => x.id === id);
  if (!item) return;
  S.player = { kind: 'vod', item };
  $('#pTitle').textContent = item.title;
  $('#pSub').textContent = item.source === 'archive' ? 'آرشیو — فیلم کلاسیک' : 'TED';
  $('#playerOverlay').classList.add('open');
  buildPbtns();
  playUrl(item.url, item.kind === 'hls');
  const saved = positions[item.id] || 0;
  video.onloadedmetadata = () => {
    if (saved > 30 && video.duration && saved < video.duration - 30) video.currentTime = saved;
    setBar();
  };
  setFocus($('#ppBtn'));
}
function seekBy(sec) {
  if (!S.player || S.player.kind !== 'vod' || !video.duration) return;
  video.currentTime = Math.min(Math.max(0, video.currentTime + sec), video.duration);
  setBar();
}
function closePlayer() {
  if (S.player && S.player.kind === 'vod' && video.currentTime > 30) {
    positions[S.player.item.id] = Math.floor(video.currentTime);
    savePos();
  }
  if (hls) { hls.destroy(); hls = null; }
  video.pause();
  video.removeAttribute('src');
  video.load();
  if (saveTimer) { clearInterval(saveTimer); saveTimer = null; }
  S.player = null;
  $('#playerOverlay').classList.remove('open');
  hideErr();
  render();
  const f = focusables()[0];
  if (f) setFocus(f);
}
video.addEventListener('playing', () => { showSpinner(false); hideErr(); if (S.player) buildPbtns(); });
video.addEventListener('waiting', () => showSpinner(true));
video.addEventListener('timeupdate', setBar);
video.addEventListener('error', () => {
  if (!S.player) return;
  if (S.player.kind === 'tv') tryNextSource(false);
  else showErr('پخش نشد', 'این ویدیو فعلاً پخش نمی‌شود.', false);
});
video.addEventListener('pause', () => { if (S.player) buildPbtns(); });
saveTimer = setInterval(() => {
  if (S.player && S.player.kind === 'vod' && video.currentTime > 30) {
    positions[S.player.item.id] = Math.floor(video.currentTime);
    savePos();
  }
}, 5000);
$('#perrRetry').onclick = () => {
  hideErr();
  if (!S.player) return;
  if (S.player.kind === 'tv') { S.player.srcIdx = Math.max(0, S.player.srcIdx - 1); tryNextSource(true); }
  else openVod(S.player.item.id);
};
$('#perrNext').onclick = () => tryNextSource(true);
$('#perrClose').onclick = closePlayer;

/* ---------------- global clicks ---------------- */
document.addEventListener('click', (e) => {
  const t = e.target.closest('[data-act]');
  if (!t) return;
  const act = t.dataset.act;
  if (act === 'goto') showView(t.dataset.view);
  if (act === 'cat') { S.tvCat = t.dataset.cat; renderTv(); setFocus($(`[data-act="cat"][data-cat="${S.tvCat}"]`)); }
  if (act === 'mtype') { S.mvType = t.dataset.v; renderMovies(); }
  if (act === 'mgenre') { S.mvGenre = t.dataset.v; renderMovies(); }
  if (act === 'vsrc') { S.vodSrc = t.dataset.v; renderVod(); }
  if (act === 'play-ch') openChannel(t.dataset.id);
  if (act === 'play-vod') openVod(t.dataset.id);
  if (act === 'detail') openDetail(t.dataset.id);
});
$$('#mainNav button').forEach((b) => b.addEventListener('click', () => showView(b.dataset.view)));

/* ---------------- clock ---------------- */
function tickClock() {
  try {
    const now = new Date();
    $('#clock').textContent = new Intl.DateTimeFormat('fa-IR', { timeZone: 'Asia/Tehran', hour: '2-digit', minute: '2-digit' }).format(now);
    $('#dateLine').textContent = new Intl.DateTimeFormat('fa-IR', { timeZone: 'Asia/Tehran', weekday: 'long', day: 'numeric', month: 'long' }).format(now);
  } catch { /* older TV browser — clock stays blank */ }
}
tickClock();
setInterval(tickClock, 30000);

/* ---------------- init ---------------- */
loadData().then(() => {
  showView('home');
  const heroBtn = $('#view-home .hero .btn');
  if (heroBtn) setFocus(heroBtn);
}).catch(() => {
  $('#view-home').innerHTML = '<div class="empty">داده‌ها بارگذاری نشدند — فایل‌های data را کنار index.html بررسی کنید.</div>';
  showView('home');
});

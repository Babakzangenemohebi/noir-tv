/* ==========================================================================
   NOIR TV (تلویزیون نوار) — Single Page Application Logic
   Zero external images/fonts | Strict local assets | Live API with local fallback
   ========================================================================== */

(function () {
  'use strict';

  /* ------------------------------------------------------------------------
     Constants & Persian Maps
     ------------------------------------------------------------------------ */
  const STORAGE_KEYS = {
    tvAcc: 'noirtv:tvAcc',
    favChannels: 'noirtv:favChannels',
    favMedia: 'noirtv:favMedia',
    continueWatching: 'noirtv:continue',
    recentChannels: 'noirtv:recentChannels',
    hiddenChannels: 'noirtv:hiddenChannels',
    workingSrc: 'noirtv:workingSrc',
    ytAuth: 'noirtv:ytAuth',
    ytRelay: 'noirtv:ytRelay', // YouTube relay pick: -1 = auto race, else relay index
    tvRelay: 'noirtv:tvRelay', // TV relay pick: -1 = auto (direct, then relay race), -2 = direct only, else relay index
    ytLastRelay: 'noirtv:ytLastRelay', // last relay that delivered a YouTube fragment { idx, at }
  };

  const CAT_LABELS = {
    general: 'عمومی',
    movies: 'فیلم و سریال',
    news: 'خبری',
    sports: 'ورزشی',
    entertainment: 'سرگرمی',
    music: 'موسیقی',
    religious: 'مذهبی',
    kids: 'کودک و نوجوان',
    documentary: 'مستند',
    other: 'سایر',
  };

  /* Region lock («قفل منطقه‌ای»): the country (or region) whose IP the channel's
     official stream probably opens with. Set from research (2026-12-11) on the
     official stream, not the mirror — a mirror may play from anywhere even when
     the official stream is locked, and vice versa, so the badge says «احتمالاً».
     Stored as `geo` on the channel (ISO code, or MENA / DE-AT-CH where one
     country does not fit). Only HIGH-confidence rows are badged; MEDIUM rows
     (subscription + geo, or platform inference) are not. */
  const GEO_LABELS = {
    GB: 'فقط بریتانیا',
    DE: 'فقط آلمان',
    'DE-AT-CH': 'فقط آلمان، اتریش، سوئیس',
    IT: 'فقط ایتالیا',
    ES: 'فقط اسپانیا',
    AU: 'فقط استرالیا',
    CA: 'فقط کانادا',
    IE: 'فقط ایرلند',
    PT: 'فقط پرتغال',
    RO: 'فقط رومانی',
    GR: 'فقط یونان',
    CL: 'فقط شیلی',
    FI: 'فقط فنلاند',
    AT: 'فقط اتریش',
    NO: 'فقط نروژ',
    PL: 'فقط لهستان',
    TR: 'فقط ترکیه',
    MX: 'فقط مکزیک',
    MENA: 'فقط خاورمیانه',
    JO: 'فقط اردن',
  };
  function geoLabel(code) {
    return (typeof code === 'string' && GEO_LABELS[code]) || null;
  }

  const CAT_ORDER = [
    'general',
    'movies',
    'entertainment',
    'news',
    'sports',
    'music',
    'documentary',
    'kids',
    'religious',
    'other',
  ];

  const TMDB_GENRE_FA = {
    28: 'اکشن',
    12: 'ماجراجویی',
    16: 'انیمیشن',
    35: 'کمدی',
    80: 'جنایی',
    99: 'مستند',
    18: 'درام',
    10751: 'خانوادگی',
    14: 'فانتزی',
    36: 'تاریخی',
    27: 'ترسناک',
    10402: 'موسیقی',
    9648: 'معمایی',
    10749: 'عاشقانه',
    878: 'علمی-تخیلی',
    10770: 'تلویزیونی',
    53: 'دلهره',
    10752: 'جنگی',
    37: 'وسترن',
    10759: 'اکشن',
    10762: 'کودک',
    10763: 'خبری',
    10764: 'واقع‌نما',
    10765: 'علمی-تخیلی',
    10766: 'درام',
    10767: 'گفتگو',
    10768: 'جنگی',
  };

  const MOODS = [
    { id: 'exciting', label: 'هیجانی', genres: ['اکشن', 'دلهره', 'جنایی', 'ماجراجویی'] },
    { id: 'chill', label: 'آرامش‌بخش', genres: ['عاشقانه', 'موسیقی', 'انیمیشن', 'مستند'] },
    { id: 'mystery', label: 'معمایی و فکری', genres: ['معمایی', 'علمی-تخیلی', 'تاریخی'] },
    { id: 'comedy', label: 'کمدی و سرگرم‌کننده', genres: ['کمدی', 'کمدی سیاه'] },
    { id: 'family', label: 'خانوادگی', genres: ['خانوادگی', 'کودک', 'انیمیشن'] },
    { id: 'iranian', label: 'سینمای ایران', genres: ['ایرانی'] },
  ];

  const PLAYBACK_RATES = [0.5, 0.75, 1, 1.25, 1.5, 2];

  const PAGE_TITLES = {
    home: 'خانه',
    tv: 'تلویزیون زنده',
    movies: 'فیلم‌ها',
    series: 'سریال‌ها',
    favorites: 'علاقه‌مندی‌ها',
    search: 'جستجو',
    youtube: 'یوتیوب',
  };

  /* ------------------------------------------------------------------------
     State
     ------------------------------------------------------------------------ */
  const state = {
    route: 'home',
    channels: [],
    channelsById: new Map(),
    channelGroups: [],
    movies: [],
    moviesById: new Map(),
    trendingAll: [],
    trendingTv: [],
    trendingPosterById: new Map(),
    vod: [],
    heroItems: [],
    heroIndex: 0,
    heroTimer: null,
    heroPaused: false,
    activeMood: null,

    // TV view state
    tvQuery: '',
    tvCountry: '',
    tvCountriesOpen: false,
    tvAccState: {},
    tvExpandedCats: new Set(),

    // Movies & Series view state
    movieGenre: 'all',
    movieSort: 'year',
    movieLimit: 24,
    seriesGenre: 'all',
    seriesSort: 'year',
    seriesLimit: 24,

    // Search view state
    searchQuery: '',
    searchTab: 'all',
    searchLiveResults: [],
    searchDebounce: null,

    // YouTube view state
    ytQuery: '',
    ytResults: [],
    ytChannels: [],
    ytChannel: null, // loaded channel page { channelId, title, handle, avatar, subscribers, videoCount, description, videos, playlists }
    ytPlaylist: null, // loaded playlist page { playlistId, title, owner, videoCount, description, videos }
    ytDebounce: null,
    ytLoading: false,
    ytError: '',
    ytTab: 'search', // 'search' | 'feed'
    ytFeed: null, // { subs: [], liked: [], watchLater: [] }
    ytFeedLoading: false,
    ytAuth: null, // { accessToken, refreshToken, expiresAt, channelTitle }
    ytPlayerRelay: 0, // relay index that answered the last player call
    ytPlayerManifest: '',
    ytPlayerKind: 'hls', // YouTube player mode: 'hls' (relay) | 'embed' (YouTube's own player)
    ytDirect: null, // direct youtube.com reachability { ok, ms } | null (not probed yet)
    ytLastError: '', // last readable YouTube player error (shown in the player)
    ytRelaySel: -1, // YouTube relay pick: -1 = auto race, else pinned relay index
    ytRelayTest: null, // last relay test results [{ idx, searchMs, searchOk, playMs, playOk }] | null
    ytLoadGen: 0, // guards overlapping YouTube player loads (relay switch / quick re-open)
    ytRetryStop: false, // user tapped «توقف» during a YouTube retry loop

    // User persisted sets
    favChannels: new Set(),
    favMedia: new Set(),
    continueWatching: [],
    recentChannels: [],
    hiddenChannels: new Set(),

    // Detail modal state
    detailItem: null,
    detailSource: 'framex',
    detailDirectFiles: [], // playable direct files for the current movie
    detailDirectSeasons: [], // merged direct series tree for the current series
    detailDirectFile: null, // the direct file currently playing
    detailHls: null, // hls.js instance for the detail <video>
    detailSeason: 1,
    detailEpisode: 1,
    detailSeasonsData: null,
    detailEmbedActive: false,

    // Wheel modal state
    wheelMood: 'all',
    wheelPick: null,

    // Video player state
    playerMode: null, // 'tv' | 'vod'
    playerItem: null,
    playerSourceIdx: 0,
    playerTryList: [], // source indices in try order (last working server first)
    playerTryPos: 0,
    workingSources: {}, // channelId -> stream URL that worked last time
    playerChannelList: [],
    playerHls: null,
    playerHlsLoadPromise: null,
    playerHideTimer: null,
    playerRateIdx: 2, // 1x
    playerMini: false,
    playerQuality: -1, // -1 = auto (hls.js), otherwise an hls level index
    playerLevels: [], // [{ level, index }] deduped by height, desc
    playerMenuKind: null, // 'quality' | 'source' | 'relay' | null
    playerTvRelay: -1, // TV relay pick: -1 = auto (direct, then relay race), -2 = direct only, else relay index
  };

  /* ------------------------------------------------------------------------
     Utility Helpers
     ------------------------------------------------------------------------ */
  const FA_DIGITS = ['۰', '۱', '۲', '۳', '۴', '۵', '۶', '۷', '۸', '۹'];

  function toFaDigits(input) {
    if (input === null || input === undefined) return '';
    return String(input).replace(/\d/g, (d) => FA_DIGITS[Number(d)]);
  }

  function formatRating(r) {
    const n = Number(r);
    if (!Number.isFinite(n) || n <= 0) return '';
    return toFaDigits(n.toFixed(1).replace('.', '٫'));
  }

  function formatTime(sec) {
    if (!Number.isFinite(sec) || sec < 0) return '۰۰:۰۰';
    const total = Math.floor(sec);
    const h = Math.floor(total / 3600);
    const m = Math.floor((total % 3600) / 60);
    const s = total % 60;
    const pad = (v) => String(v).padStart(2, '0');
    return toFaDigits(h > 0 ? `${pad(h)}:${pad(m)}:${pad(s)}` : `${pad(m)}:${pad(s)}`);
  }

  function isSafeLocalAsset(path) {
    if (!path || typeof path !== 'string') return false;
    const p = path.trim();
    if (!p || p.startsWith('http://') || p.startsWith('https://') || p.startsWith('//') || p.startsWith('/') || p.startsWith('data:')) {
      return false;
    }
    return p.startsWith('posters/') || p.startsWith('data/logos/') || p.startsWith('data/trending-posters/');
  }

  function getInitialChar(name) {
    const clean = String(name || 'ن').trim();
    return clean ? clean.charAt(0).toUpperCase() : 'ن';
  }

  function escapeHtml(str) {
    return String(str || '')
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#39;');
  }

  function getTmdbId(item) {
    if (!item) return '';
    if (typeof item.tmdbId === 'number' || (typeof item.tmdbId === 'string' && /^\d+$/.test(item.tmdbId))) {
      return String(item.tmdbId);
    }
    const raw = String(item.id || '');
    const m = raw.match(/(\d+)$/);
    return m ? m[1] : '';
  }

  function getMediaType(item) {
    if (!item) return 'movie';
    if (item.type === 'tv' || item.media_type === 'tv') return 'tv';
    if (String(item.id || '').startsWith('tv-')) return 'tv';
    return 'movie';
  }

  function getMediaTitle(item) {
    return (item && (item.titleFa || item.name || item.title || item.original_name || item.original_title)) || 'بدون عنوان';
  }

  function getMediaSynopsis(item) {
    if (!item) return '';
    return item.synopsis || item.overview || item.synopsisEn || item.synopsisKu || item.desc || '';
  }

  function getLocalPoster(item) {
    if (!item) return '';
    if (isSafeLocalAsset(item.poster)) return item.poster;
    if (isSafeLocalAsset(item.thumb)) return item.thumb;
    const key = `${getMediaType(item)}-${getTmdbId(item)}`;
    const localMovie = state.moviesById.get(key);
    if (localMovie && isSafeLocalAsset(localMovie.poster)) return localMovie.poster;
    const trPoster = state.trendingPosterById.get(key);
    if (trPoster && isSafeLocalAsset(trPoster)) return trPoster;
    return '';
  }

  function normalizeTrendingItem(raw) {
    if (!raw || (!raw.id && !raw.title && !raw.name)) return null;
    const type = raw.media_type === 'tv' || raw.first_air_date ? 'tv' : 'movie';
    const tmdbId = String(raw.id);
    const id = `${type}-${tmdbId}`;
    const existing = state.moviesById.get(id);
    const dateStr = raw.release_date || raw.first_air_date || '';
    const year = dateStr ? Number(dateStr.slice(0, 4)) : (existing ? existing.year : 0);
    const genres = Array.isArray(raw.genres)
      ? raw.genres.map((g) => (typeof g === 'string' ? g : g.name)).filter(Boolean)
      : Array.isArray(raw.genre_ids)
        ? raw.genre_ids.map((gid) => TMDB_GENRE_FA[gid]).filter(Boolean)
        : (existing ? existing.genres : []);

    let poster = '';
    if (isSafeLocalAsset(raw.poster)) poster = raw.poster;
    else if (existing && isSafeLocalAsset(existing.poster)) poster = existing.poster;
    else if (state.trendingPosterById.has(id)) poster = state.trendingPosterById.get(id);

    return {
      id,
      tmdbId,
      type,
      titleFa: raw.titleFa || raw.title || raw.name || (existing ? existing.titleFa : 'بدون عنوان'),
      title: raw.original_title || raw.original_name || raw.title || raw.name || (existing ? existing.title : ''),
      year: year || 0,
      rating: Number(raw.vote_average || raw.rating || (existing ? existing.rating : 0)),
      runtime: raw.runtime || (existing ? existing.runtime : 0),
      genres: genres.length ? genres : (existing ? existing.genres : []),
      synopsis: raw.overview || raw.synopsis || (existing ? getMediaSynopsis(existing) : ''),
      directorFa: raw.directorFa || (existing ? existing.directorFa : ''),
      poster,
      trailer: existing ? existing.trailer : '',
    };
  }

  function createMediaImage(src, alt, smallTile) {
    const wrap = document.createDocumentFragment();
    if (isSafeLocalAsset(src)) {
      const img = document.createElement('img');
      img.src = src;
      img.alt = alt || '';
      img.loading = 'lazy';
      img.decoding = 'async';
      img.addEventListener('error', function onErr() {
        img.removeEventListener('error', onErr);
        const tile = document.createElement('div');
        tile.className = smallTile ? 'initial-tile initial-tile-sm' : 'initial-tile';
        tile.textContent = getInitialChar(alt);
        if (img.parentNode) img.parentNode.replaceChild(tile, img);
      });
      wrap.appendChild(img);
    } else {
      const tile = document.createElement('div');
      tile.className = smallTile ? 'initial-tile initial-tile-sm' : 'initial-tile';
      tile.textContent = getInitialChar(alt);
      wrap.appendChild(tile);
    }
    return wrap;
  }

  let toastTimer = null;
  function showToast(msg) {
    const el = document.getElementById('toast');
    if (!el) return;
    el.textContent = msg;
    el.hidden = false;
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => {
      el.hidden = true;
    }, 3200);
  }

  /* ------------------------------------------------------------------------
     LocalStorage Persistence
     ------------------------------------------------------------------------ */
  function readStorage(key, fallback) {
    try {
      const raw = localStorage.getItem(key);
      if (!raw) return fallback;
      return JSON.parse(raw);
    } catch (_) {
      return fallback;
    }
  }

  function writeStorage(key, value) {
    try {
      localStorage.setItem(key, JSON.stringify(value));
    } catch (_) {
      // Ignore storage quota errors
    }
  }

  function loadPersistedState() {
    state.tvAccState = readStorage(STORAGE_KEYS.tvAcc, {});
    state.favChannels = new Set(readStorage(STORAGE_KEYS.favChannels, []));
    state.favMedia = new Set(readStorage(STORAGE_KEYS.favMedia, []));
    state.continueWatching = readStorage(STORAGE_KEYS.continueWatching, []);
    state.recentChannels = readStorage(STORAGE_KEYS.recentChannels, []);
    state.hiddenChannels = new Set(readStorage(STORAGE_KEYS.hiddenChannels, []));
    state.workingSources = readStorage(STORAGE_KEYS.workingSrc, {});
    state.ytAuth = readStorage(STORAGE_KEYS.ytAuth, null);
    state.ytRelaySel = readStorage(STORAGE_KEYS.ytRelay, -1);
    state.playerTvRelay = readStorage(STORAGE_KEYS.tvRelay, -1);
  }

  function saveFavChannels() {
    writeStorage(STORAGE_KEYS.favChannels, Array.from(state.favChannels));
  }

  function saveFavMedia() {
    writeStorage(STORAGE_KEYS.favMedia, Array.from(state.favMedia));
  }

  function saveTvAcc() {
    writeStorage(STORAGE_KEYS.tvAcc, state.tvAccState);
  }

  function saveHiddenChannels() {
    writeStorage(STORAGE_KEYS.hiddenChannels, Array.from(state.hiddenChannels));
  }

  function recordRecentChannel(chId) {
    state.recentChannels = [chId, ...state.recentChannels.filter((id) => id !== chId)].slice(0, 24);
    writeStorage(STORAGE_KEYS.recentChannels, state.recentChannels);
  }

  function recordContinueWatching(entry) {
    state.continueWatching = [
      entry,
      ...state.continueWatching.filter((x) => x.id !== entry.id),
    ].slice(0, 20);
    writeStorage(STORAGE_KEYS.continueWatching, state.continueWatching);
  }

  function toggleFavChannel(chId) {
    if (state.favChannels.has(chId)) {
      state.favChannels.delete(chId);
      showToast('از علاقه‌مندی‌ها حذف شد');
    } else {
      state.favChannels.add(chId);
      showToast('به علاقه‌مندی‌ها اضافه شد');
    }
    saveFavChannels();
  }

  function toggleFavMedia(mediaId) {
    if (state.favMedia.has(mediaId)) {
      state.favMedia.delete(mediaId);
      showToast('از علاقه‌مندی‌ها حذف شد');
    } else {
      state.favMedia.add(mediaId);
      showToast('به علاقه‌مندی‌ها اضافه شد');
    }
    saveFavMedia();
  }

  /* ------------------------------------------------------------------------
     Live Catalog API (Text JSON only, short timeout, silent local fallback)
     ------------------------------------------------------------------------ */
  function getCatalogApiBase() {
    const base = typeof window.NAVAR_CATALOG_API === 'string' ? window.NAVAR_CATALOG_API.trim() : '';
    return base.replace(/\/+$/, '');
  }

  async function fetchJsonWithTimeout(url, timeoutMs) {
    const ctrl = typeof AbortController !== 'undefined' ? new AbortController() : null;
    const timer = ctrl ? setTimeout(() => ctrl.abort(), timeoutMs) : null;
    try {
      const res = await fetch(url, ctrl ? { signal: ctrl.signal } : undefined);
      if (!res.ok) throw new Error('HTTP ' + res.status);
      return await res.json();
    } finally {
      if (timer) clearTimeout(timer);
    }
  }

  async function fetchLiveApi(path, timeoutMs = 3000) {
    const base = getCatalogApiBase();
    if (!base || !navigator.onLine) return null;
    try {
      return await fetchJsonWithTimeout(base + path, timeoutMs);
    } catch (_) {
      return null;
    }
  }

  /* ------------------------------------------------------------------------
     Clock & Network Status
     ------------------------------------------------------------------------ */
  function updateClock() {
    const timeEl = document.getElementById('tehran-time');
    const dateEl = document.getElementById('tehran-date');
    const now = new Date();
    try {
      const timeFmt = new Intl.DateTimeFormat('fa-IR', {
        timeZone: 'Asia/Tehran',
        hour: '2-digit',
        minute: '2-digit',
        hour12: false,
      });
      if (timeEl) timeEl.textContent = toFaDigits(timeFmt.format(now));
    } catch (_) {
      if (timeEl) timeEl.textContent = toFaDigits(now.toTimeString().slice(0, 5));
    }
    try {
      const dateFmt = new Intl.DateTimeFormat('fa-IR-u-ca-persian', {
        timeZone: 'Asia/Tehran',
        weekday: 'short',
        day: 'numeric',
        month: 'long',
      });
      if (dateEl) dateEl.textContent = toFaDigits(dateFmt.format(now));
    } catch (_) {
      if (dateEl) dateEl.textContent = '';
    }
  }

  function updateNetworkStatus() {
    const pill = document.getElementById('network-status');
    if (!pill) return;
    const online = navigator.onLine;
    pill.classList.toggle('is-offline', !online);
    const txt = pill.querySelector('.status-text');
    if (txt) txt.textContent = online ? 'زنده' : 'آفلاین';
  }

  /* ------------------------------------------------------------------------
     Data Bootstrap
     ------------------------------------------------------------------------ */
  async function loadAllLocalData() {
    const [chRes, mvRes, trRes, vodRes] = await Promise.allSettled([
      fetchJsonWithTimeout('data/channels.json', 8000),
      fetchJsonWithTimeout('data/movies.json', 8000),
      fetchJsonWithTimeout('data/trending.json', 5000),
      fetchJsonWithTimeout('data/vod.json', 5000),
    ]);

    if (chRes.status === 'fulfilled' && chRes.value) {
      state.channels = Array.isArray(chRes.value.channels) ? chRes.value.channels : [];
      state.channelGroups = Array.isArray(chRes.value.groups) ? chRes.value.groups : [];
      state.channels.forEach((ch) => state.channelsById.set(ch.id, ch));
    }

    if (mvRes.status === 'fulfilled' && mvRes.value) {
      state.movies = Array.isArray(mvRes.value.items) ? mvRes.value.items : [];
      state.movies.forEach((m) => state.moviesById.set(m.id, m));
    }

    if (trRes.status === 'fulfilled' && trRes.value) {
      const rawAll = Array.isArray(trRes.value.all) ? trRes.value.all : [];
      const rawTv = Array.isArray(trRes.value.tv) ? trRes.value.tv : [];
      [...rawAll, ...rawTv].forEach((r) => {
        if (r && r.id && isSafeLocalAsset(r.poster)) {
          const type = r.media_type === 'tv' || r.first_air_date ? 'tv' : 'movie';
          state.trendingPosterById.set(`${type}-${r.id}`, r.poster);
        }
      });
      state.trendingAll = rawAll.map(normalizeTrendingItem).filter(Boolean);
      state.trendingTv = rawTv.map(normalizeTrendingItem).filter(Boolean);
    }

    if (vodRes.status === 'fulfilled' && vodRes.value) {
      state.vod = Array.isArray(vodRes.value.items) ? vodRes.value.items : [];
    }

    // Build initial Hero list from snapshot or bundled latest movies
    buildHeroList(null);
  }

  function buildHeroList(liveResults) {
    let list = [];
    if (Array.isArray(liveResults) && liveResults.length) {
      list = liveResults.map(normalizeTrendingItem).filter(Boolean);
    }
    if (!list.length && state.trendingAll.length) {
      list = state.trendingAll.slice();
    }
    if (!list.length && state.movies.length) {
      list = state.movies
        .filter((m) => isSafeLocalAsset(m.poster))
        .sort((a, b) => (b.year || 0) - (a.year || 0) || (b.rating || 0) - (a.rating || 0))
        .slice(0, 10);
    }
    // Prefer items with local posters first in Hero
    const withLocal = list.filter((x) => isSafeLocalAsset(getLocalPoster(x)));
    state.heroItems = (withLocal.length >= 3 ? withLocal : list).slice(0, 10);
    state.heroIndex = 0;
  }

  async function refreshLiveTrendingInBackground() {
    const data = await fetchLiveApi('/trending/movie/week?language=fa-IR', 3000);
    if (data && Array.isArray(data.results) && data.results.length) {
      buildHeroList(data.results);
      if (state.route === 'home') {
        const heroEl = document.getElementById('hero-container');
        if (heroEl) renderHeroInto(heroEl);
      }
    }
  }

  /* ------------------------------------------------------------------------
     Navigation & Routing
     ------------------------------------------------------------------------ */
  function navigate(route) {
    if (!PAGE_TITLES[route]) route = 'home';
    state.route = route;
    stopHeroTimer();

    // Update sidebar active state
    document.querySelectorAll('.nav-item').forEach((btn) => {
      const active = btn.dataset.nav === route;
      btn.classList.toggle('is-active', active);
      if (active) btn.setAttribute('aria-current', 'page');
      else btn.removeAttribute('aria-current');
    });

    const heading = document.getElementById('page-heading');
    const stats = document.getElementById('page-stats');
    if (heading) heading.textContent = PAGE_TITLES[route];

    if (stats) {
      if (route === 'tv') {
        stats.textContent = `${toFaDigits(state.channels.length)} کانال زنده`;
      } else if (route === 'movies') {
        const count = state.movies.filter((m) => m.type === 'movie').length;
        stats.textContent = `${toFaDigits(count)} فیلم`;
      } else if (route === 'series') {
        const count = state.movies.filter((m) => m.type === 'tv').length;
        stats.textContent = `${toFaDigits(count)} سریال`;
      } else if (route === 'home') {
        stats.textContent = `${toFaDigits(state.channels.length)} کانال • ${toFaDigits(state.movies.length)} فیلم و سریال`;
      } else if (route === 'youtube') {
        stats.textContent = 'جستجو و پخش از طریق رله';
      } else {
        stats.textContent = '';
      }
    }

    renderCurrentRoute();
    window.scrollTo({ top: 0, behavior: 'instant' });
  }

  function renderCurrentRoute() {
    const main = document.getElementById('main-content');
    if (!main) return;
    main.innerHTML = '';

    if (state.route === 'home') renderHomeView(main);
    else if (state.route === 'tv') renderTvView(main);
    else if (state.route === 'movies') renderCatalogView(main, 'movie');
    else if (state.route === 'series') renderCatalogView(main, 'tv');
    else if (state.route === 'favorites') renderFavoritesView(main);
    else if (state.route === 'search') renderSearchView(main);
    else if (state.route === 'youtube') renderYoutubeView(main);
  }

  /* ------------------------------------------------------------------------
     Shared Card Builders
     ------------------------------------------------------------------------ */
  /* Poster ambient glow (inspired by Zcode's poster-glow cards): once a
     poster's image loads, its dominant color tints the card's shadow, so
     each card glows in its own poster's color. Posters are local S3
     assets (same origin), so the canvas readback is allowed; anything
     that fails just leaves the card plain. Colors are cached per URL
     for the session so re-renders don't recompute. */
  const posterGlowByUrl = new Map();
  function posterGlowColor(img) {
    const src = img.currentSrc || img.src;
    if (posterGlowByUrl.has(src)) return posterGlowByUrl.get(src);
    let color = null;
    try {
      const w = 6, h = 9;
      const canvas = document.createElement('canvas');
      canvas.width = w; canvas.height = h;
      const ctx = canvas.getContext('2d', { willReadFrequently: true });
      ctx.drawImage(img, 0, 0, w, h);
      const data = ctx.getImageData(0, 0, w, h).data;
      let r = 0, g = 0, b = 0, n = 0;
      for (let i = 0; i < data.length; i += 4) {
        if (data[i + 3] < 128) continue;
        r += data[i]; g += data[i + 1]; b += data[i + 2]; n += 1;
      }
      if (n > 0) {
        r = Math.round(r / n); g = Math.round(g / n); b = Math.round(b / n);
        const lum = 0.2126 * r + 0.7152 * g + 0.0722 * b;
        const spread = Math.max(r, g, b) - Math.min(r, g, b);
        // Too dark or too grey to glow: leave the card plain.
        if (lum >= 28 && spread >= 24) color = `${r}, ${g}, ${b}`;
      }
    } catch (_) { color = null; }
    posterGlowByUrl.set(src, color);
    return color;
  }
  function applyPosterGlow(card, img) {
    const paint = () => {
      if (!img.naturalWidth) return;
      const color = posterGlowColor(img);
      if (!color) return;
      card.style.setProperty('--poster-glow', color);
      card.classList.add('has-glow');
    };
    if (img.complete && img.naturalWidth) paint();
    else img.addEventListener('load', paint, { once: true });
  }

  function createPosterCard(item, opts = {}) {
    const card = document.createElement('article');
    card.className = 'poster-card';
    card.tabIndex = 0;
    card.setAttribute('role', 'button');
    const title = getMediaTitle(item);
    card.setAttribute('aria-label', title);

    const thumb = document.createElement('div');
    thumb.className = 'poster-thumb';
    thumb.appendChild(createMediaImage(getLocalPoster(item), title, false));
    const thumbImg = thumb.querySelector('img');
    if (thumbImg) applyPosterGlow(card, thumbImg);

    const badge = document.createElement('span');
    badge.className = 'card-badge-top';
    badge.textContent = opts.badge || (item.kind === 'mp4' ? 'رایگان' : getMediaType(item) === 'tv' ? 'سریال' : 'فیلم');
    thumb.appendChild(badge);

    if (item.kind !== 'mp4') {
      const favBtn = document.createElement('button');
      favBtn.type = 'button';
      const isFav = state.favMedia.has(item.id);
      favBtn.className = 'card-fav-btn' + (isFav ? ' is-fav' : '');
      favBtn.setAttribute('aria-label', isFav ? 'حذف از علاقه‌مندی‌ها' : 'افزودن به علاقه‌مندی‌ها');
      favBtn.innerHTML = `<svg viewBox="0 0 24 24" width="18" height="18" fill="${isFav ? 'currentColor' : 'none'}" stroke="currentColor" stroke-width="2"><polygon points="12 2 15.09 8.26 22 9.27 17 14.14 18.18 21.02 12 17.77 5.82 21.02 7 14.14 2 9.27 8.91 8.26 12 2"/></svg>`;
      favBtn.addEventListener('click', (e) => {
        e.stopPropagation();
        toggleFavMedia(item.id);
        const nowFav = state.favMedia.has(item.id);
        favBtn.classList.toggle('is-fav', nowFav);
        favBtn.querySelector('svg').setAttribute('fill', nowFav ? 'currentColor' : 'none');
        if (state.route === 'favorites') renderCurrentRoute();
      });
      thumb.appendChild(favBtn);
    }

    card.appendChild(thumb);

    if (typeof opts.progress === 'number' && opts.progress > 0) {
      const bar = document.createElement('div');
      bar.className = 'continue-progress';
      const fill = document.createElement('div');
      fill.className = 'continue-progress-fill';
      fill.style.width = `${Math.min(100, Math.max(4, opts.progress))}%`;
      bar.appendChild(fill);
      card.appendChild(bar);
    }

    const body = document.createElement('div');
    body.className = 'poster-body';

    const titleEl = document.createElement('div');
    titleEl.className = 'poster-title';
    titleEl.textContent = title;
    body.appendChild(titleEl);

    const meta = document.createElement('div');
    meta.className = 'poster-meta';
    const parts = [];
    if (opts.metaText) {
      parts.push(`<span>${escapeHtml(opts.metaText)}</span>`);
    } else {
      if (item.year) parts.push(`<span>${toFaDigits(item.year)}</span>`);
      const rateStr = formatRating(item.rating);
      if (rateStr) parts.push(`<span class="poster-rating">★ ${rateStr}</span>`);
      if (Array.isArray(item.genres) && item.genres.length) {
        parts.push(`<span>${escapeHtml(item.genres[0])}</span>`);
      } else if (item.kind === 'mp4') {
        parts.push('<span>آرشیو عمومی</span>');
      }
    }
    meta.innerHTML = parts.join('<span>•</span>');
    body.appendChild(meta);

    card.appendChild(body);

    const activate = () => {
      if (item.kind === 'mp4') {
        openVodPlayer(item);
      } else {
        openDetailModal(item, { autoPlay: false, season: opts.season, episode: opts.episode });
      }
    };

    card.addEventListener('click', activate);
    card.addEventListener('keydown', (e) => {
      if (e.key === 'Enter' || e.key === ' ') {
        e.preventDefault();
        activate();
      }
    });

    return card;
  }

  function createPosterRowSection(title, items, opts = {}) {
    if (!items || !items.length) return null;
    const section = document.createElement('section');
    section.className = 'media-row-section';

    const header = document.createElement('div');
    header.className = 'row-header';

    const h2 = document.createElement('h2');
    h2.className = 'section-title';
    h2.innerHTML = `<span class="section-title-accent" aria-hidden="true"></span><span>${escapeHtml(title)}</span>`;
    header.appendChild(h2);

    const controls = document.createElement('div');
    controls.className = 'row-controls';

    const btnPrev = document.createElement('button');
    btnPrev.type = 'button';
    btnPrev.className = 'row-scroll-btn';
    btnPrev.setAttribute('aria-label', 'اسکرول به راست');
    btnPrev.innerHTML = '&#10094;';

    const btnNext = document.createElement('button');
    btnNext.type = 'button';
    btnNext.className = 'row-scroll-btn';
    btnNext.setAttribute('aria-label', 'اسکرول به چپ');
    btnNext.innerHTML = '&#10095;';

    controls.appendChild(btnPrev);
    controls.appendChild(btnNext);
    header.appendChild(controls);
    section.appendChild(header);

    const row = document.createElement('div');
    row.className = 'poster-row';

    items.forEach((item) => {
      const cardOpts = typeof opts.cardOpts === 'function' ? opts.cardOpts(item) : {};
      row.appendChild(createPosterCard(item, cardOpts));
    });

    btnPrev.addEventListener('click', () => {
      row.scrollBy({ left: 640, behavior: 'smooth' });
    });
    btnNext.addEventListener('click', () => {
      row.scrollBy({ left: -640, behavior: 'smooth' });
    });

    section.appendChild(row);
    return section;
  }

  function createChannelCard(ch, siblingList) {
    const card = document.createElement('article');
    card.className = 'channel-card';
    card.tabIndex = 0;
    card.setAttribute('role', 'button');
    card.setAttribute('aria-label', `پخش کانال ${ch.name}`);

    const logoBox = document.createElement('div');
    logoBox.className = 'channel-logo-box';
    logoBox.appendChild(createMediaImage(ch.logo, ch.name, true));
    card.appendChild(logoBox);

    const info = document.createElement('div');
    info.className = 'channel-info';

    const nameEl = document.createElement('div');
    nameEl.className = 'channel-name';
    nameEl.textContent = ch.name;
    info.appendChild(nameEl);

    const meta = document.createElement('div');
    meta.className = 'channel-meta';
    const primaryCat = (Array.isArray(ch.cats) && ch.cats[0]) ? (CAT_LABELS[ch.cats[0]] || ch.cats[0]) : 'عمومی';
    const catSpan = document.createElement('span');
    catSpan.textContent = ch.countryFa ? `${primaryCat} • ${ch.countryFa}` : primaryCat;
    meta.appendChild(catSpan);

    if (ch.vpn) {
      const vpn = document.createElement('span');
      vpn.className = 'vpn-badge';
      vpn.textContent = 'VPN';
      vpn.title = 'نیازمند فیلترشکن (VPN)';
      meta.appendChild(vpn);
    }
    const geo = geoLabel(ch.geo);
    if (geo) {
      const geoBadge = document.createElement('span');
      geoBadge.className = 'geo-badge';
      geoBadge.textContent = `🔒 ${geo}`;
      geoBadge.title = `قفل منطقه‌ای — احتمالاً با آی‌پی ${geo} باز می‌شود`;
      meta.appendChild(geoBadge);
    }
    info.appendChild(meta);
    card.appendChild(info);

    const actions = document.createElement('div');
    actions.className = 'channel-actions';

    // Favorite star
    const favBtn = document.createElement('button');
    favBtn.type = 'button';
    const isFav = state.favChannels.has(ch.id);
    favBtn.className = 'ch-mini-btn' + (isFav ? ' is-fav' : '');
    favBtn.title = isFav ? 'حذف از علاقه‌مندی‌ها' : 'افزودن به علاقه‌مندی‌ها';
    favBtn.setAttribute('aria-label', favBtn.title);
    favBtn.innerHTML = `<svg viewBox="0 0 24 24" width="18" height="18" fill="${isFav ? 'currentColor' : 'none'}" stroke="currentColor" stroke-width="2"><polygon points="12 2 15.09 8.26 22 9.27 17 14.14 18.18 21.02 12 17.77 5.82 21.02 7 14.14 2 9.27 8.91 8.26 12 2"/></svg>`;
    favBtn.addEventListener('click', (e) => {
      e.stopPropagation();
      toggleFavChannel(ch.id);
      const nowFav = state.favChannels.has(ch.id);
      favBtn.classList.toggle('is-fav', nowFav);
      favBtn.querySelector('svg').setAttribute('fill', nowFav ? 'currentColor' : 'none');
      if (state.route === 'tv' || state.route === 'favorites') {
        renderCurrentRoute();
      }
    });
    actions.appendChild(favBtn);

    // Hide channel button
    const hideBtn = document.createElement('button');
    hideBtn.type = 'button';
    hideBtn.className = 'ch-mini-btn';
    hideBtn.title = 'مخفی کردن کانال';
    hideBtn.setAttribute('aria-label', 'مخفی کردن کانال');
    hideBtn.innerHTML = `<svg viewBox="0 0 24 24" width="17" height="17" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><path d="M17.94 17.94A10.07 10.07 0 0 1 12 20c-7 0-11-8-11-8a18.45 18.45 0 0 1 5.06-5.94"/><path d="M1 1l22 22"/></svg>`;
    hideBtn.addEventListener('click', (e) => {
      e.stopPropagation();
      state.hiddenChannels.add(ch.id);
      saveHiddenChannels();
      showToast(`کانال «${ch.name}» مخفی شد`);
      renderCurrentRoute();
    });
    actions.appendChild(hideBtn);

    card.appendChild(actions);

    const play = () => openTvPlayer(ch, siblingList || state.channels);
    card.addEventListener('click', play);
    card.addEventListener('keydown', (e) => {
      if (e.key === 'Enter' || e.key === ' ') {
        e.preventDefault();
        play();
      }
    });

    return card;
  }

  /* ------------------------------------------------------------------------
     HOME VIEW
     ------------------------------------------------------------------------ */
  function renderHomeView(container) {
    // 1. Hero Showcase
    const heroContainer = document.createElement('div');
    heroContainer.id = 'hero-container';
    renderHeroInto(heroContainer);
    container.appendChild(heroContainer);
    startHeroTimer();

    // 2. Mood Chips + Wheel Button
    const moodSec = document.createElement('section');
    moodSec.className = 'mood-section';

    const moodHead = document.createElement('div');
    moodHead.className = 'mood-header';
    moodHead.innerHTML = `<h2 class="section-title"><span class="section-title-accent" aria-hidden="true"></span><span>بر اساس حال‌وهوا</span></h2>`;

    const wheelBtn = document.createElement('button');
    wheelBtn.type = 'button';
    wheelBtn.className = 'btn-ghost btn-sm';
    wheelBtn.textContent = '✦ چرخ شانس «چی ببینم؟»';
    wheelBtn.addEventListener('click', openWheelModal);
    moodHead.appendChild(wheelBtn);
    moodSec.appendChild(moodHead);

    const moodChips = document.createElement('div');
    moodChips.className = 'chip-bar';

    const moodResultContainer = document.createElement('div');
    moodResultContainer.id = 'mood-result-row';

    MOODS.forEach((m) => {
      const chip = document.createElement('button');
      chip.type = 'button';
      chip.className = 'chip' + (state.activeMood === m.id ? ' is-active' : '');
      chip.textContent = m.label;
      chip.addEventListener('click', () => {
        state.activeMood = state.activeMood === m.id ? null : m.id;
        moodChips.querySelectorAll('.chip').forEach((c) => c.classList.remove('is-active'));
        if (state.activeMood) chip.classList.add('is-active');
        renderMoodResultRow(moodResultContainer);
      });
      moodChips.appendChild(chip);
    });
    moodSec.appendChild(moodChips);
    moodSec.appendChild(moodResultContainer);
    renderMoodResultRow(moodResultContainer);
    container.appendChild(moodSec);

    // 3. Continue Watching Row
    if (state.continueWatching.length) {
      const cwItems = state.continueWatching
        .map((entry) => {
          if (entry.kind === 'mp4') {
            const v = state.vod.find((x) => x.id === entry.id);
            return v ? { item: v, entry } : null;
          }
          const m = state.moviesById.get(entry.id) || entry.snapshot;
          return m ? { item: m, entry } : null;
        })
        .filter(Boolean);

      if (cwItems.length) {
        const cwRow = createPosterRowSection(
          'ادامه تماشا',
          cwItems.map((x) => x.item),
          {
            cardOpts: (it) => {
              const found = cwItems.find((x) => x.item.id === it.id);
              const ent = found ? found.entry : {};
              return {
                progress: ent.progress || 25,
                season: ent.season,
                episode: ent.episode,
                metaText: ent.season ? `فصل ${toFaDigits(ent.season)} • قسمت ${toFaDigits(ent.episode || 1)}` : 'ادامه پخش',
              };
            },
          }
        );
        if (cwRow) container.appendChild(cwRow);
      }
    }

    // 4. Fresh Arrivals Row — «تازه‌ها»: titles added to the catalogue most
    // recently. addedAt is stamped by build-movies-full.py on items that are
    // new vs the previous movies.json; while no item carries one yet, the
    // row falls back to the newest release years.
    const fresh = state.movies
      .filter((m) => isSafeLocalAsset(m.poster) && (m.addedAt || (m.year || 0) >= 2025))
      .sort((a, b) => String(b.addedAt || '').localeCompare(String(a.addedAt || '')) || (b.year || 0) - (a.year || 0) || (b.rating || 0) - (a.rating || 0))
      .slice(0, 20);
    const rFresh = createPosterRowSection('تازه‌ها', fresh);
    if (rFresh) container.appendChild(rFresh);

    // 5. Trending Movies Row
    const trendingMovies = state.trendingAll.filter((x) => getMediaType(x) === 'movie');
    const fallbackMovies = state.movies
      .filter((m) => m.type === 'movie' && isSafeLocalAsset(m.poster))
      .sort((a, b) => (b.rating || 0) - (a.rating || 0))
      .slice(0, 18);
    const r1 = createPosterRowSection('فیلم‌های ترند', trendingMovies.length >= 6 ? trendingMovies : fallbackMovies);
    if (r1) container.appendChild(r1);

    // 6. Trending Series Row
    const trendingSeries = state.trendingTv.length ? state.trendingTv : state.trendingAll.filter((x) => getMediaType(x) === 'tv');
    const fallbackSeries = state.movies
      .filter((m) => m.type === 'tv' && isSafeLocalAsset(m.poster))
      .sort((a, b) => (b.rating || 0) - (a.rating || 0))
      .slice(0, 18);
    const r2 = createPosterRowSection('سریال‌های ترند', trendingSeries.length >= 6 ? trendingSeries : fallbackSeries);
    if (r2) container.appendChild(r2);

    // 7. Iranian Cinema Row
    const iranian = state.movies
      .filter((m) => Array.isArray(m.genres) && m.genres.includes('ایرانی'))
      .sort((a, b) => (b.rating || 0) - (a.rating || 0))
      .slice(0, 18);
    const r4 = createPosterRowSection('سینمای ایران', iranian);
    if (r4) container.appendChild(r4);

    // 8. Public Domain VOD Row (Compact row inside Home only — NOT a separate section)
    if (state.vod.length) {
      const rVod = createPosterRowSection('آرشیو کلاسیک رایگان', state.vod);
      if (rVod) container.appendChild(rVod);
    }
  }

  function renderMoodResultRow(host) {
    host.innerHTML = '';
    if (!state.activeMood) return;
    const moodObj = MOODS.find((m) => m.id === state.activeMood);
    if (!moodObj) return;
    const matches = state.movies
      .filter((m) => Array.isArray(m.genres) && m.genres.some((g) => moodObj.genres.includes(g)))
      .sort((a, b) => (b.rating || 0) - (a.rating || 0))
      .slice(0, 18);
    const row = createPosterRowSection(`پیشنهادهای ${moodObj.label}`, matches);
    if (row) host.appendChild(row);
  }

  function renderHeroInto(container) {
    container.innerHTML = '';
    if (!state.heroItems.length) return;
    const item = state.heroItems[state.heroIndex % state.heroItems.length];
    const title = getMediaTitle(item);
    const poster = getLocalPoster(item);
    const synopsis = getMediaSynopsis(item);
    const isFav = state.favMedia.has(item.id);

    const hero = document.createElement('section');
    hero.className = 'hero';
    hero.setAttribute('aria-label', 'ویترین ویژه');

    hero.addEventListener('mouseenter', () => { state.heroPaused = true; });
    hero.addEventListener('mouseleave', () => { state.heroPaused = false; });

    // Background layer using ONLY local poster
    const bgLayer = document.createElement('div');
    bgLayer.className = 'hero-bg-layer';
    if (isSafeLocalAsset(poster)) {
      const bgImg = document.createElement('img');
      bgImg.className = 'hero-bg-img';
      bgImg.src = poster;
      bgImg.alt = '';
      bgImg.setAttribute('aria-hidden', 'true');
      bgImg.addEventListener('error', () => bgImg.remove());
      bgLayer.appendChild(bgImg);
    }
    const scrim = document.createElement('div');
    scrim.className = 'hero-bg-scrim';
    bgLayer.appendChild(scrim);
    hero.appendChild(bgLayer);

    const inner = document.createElement('div');
    inner.className = 'hero-inner';

    const content = document.createElement('div');
    content.className = 'hero-content';

    const kicker = document.createElement('div');
    kicker.className = 'hero-kicker';
    kicker.textContent = getMediaType(item) === 'tv' ? '✦ سریال منتخب روز' : '✦ فیلم منتخب روز';
    content.appendChild(kicker);

    const h2 = document.createElement('h2');
    h2.className = 'hero-title';
    h2.textContent = title;
    content.appendChild(h2);

    const meta = document.createElement('div');
    meta.className = 'hero-meta';
    const metaParts = [];
    if (item.year) metaParts.push(`<span>${toFaDigits(item.year)}</span>`);
    const rate = formatRating(item.rating);
    if (rate) metaParts.push(`<span class="hero-rating">★ ${rate}</span>`);
    if (Array.isArray(item.genres) && item.genres.length) {
      metaParts.push(`<span>${escapeHtml(item.genres.slice(0, 3).join('، '))}</span>`);
    }
    meta.innerHTML = metaParts.join('<span>•</span>');
    content.appendChild(meta);

    if (synopsis) {
      const p = document.createElement('p');
      p.className = 'hero-synopsis';
      p.textContent = synopsis;
      content.appendChild(p);
    }

    const actions = document.createElement('div');
    actions.className = 'hero-actions';

    const playBtn = document.createElement('button');
    playBtn.type = 'button';
    playBtn.className = 'btn-gold';
    playBtn.innerHTML = `<svg viewBox="0 0 24 24" width="20" height="20" fill="currentColor" aria-hidden="true"><polygon points="6 4 20 12 6 20 6 4"/></svg><span>پخش فوری</span>`;
    playBtn.addEventListener('click', () => openDetailModal(item, { autoPlay: true }));

    const infoBtn = document.createElement('button');
    infoBtn.type = 'button';
    infoBtn.className = 'btn-ghost';
    infoBtn.textContent = 'جزئیات و انتخاب منبع';
    infoBtn.addEventListener('click', () => openDetailModal(item, { autoPlay: false }));

    const favBtn = document.createElement('button');
    favBtn.type = 'button';
    favBtn.className = 'icon-btn';
    favBtn.setAttribute('aria-label', isFav ? 'حذف از علاقه‌مندی‌ها' : 'افزودن به علاقه‌مندی‌ها');
    favBtn.style.color = isFav ? 'var(--gold)' : '';
    favBtn.innerHTML = `<svg viewBox="0 0 24 24" width="20" height="20" fill="${isFav ? 'currentColor' : 'none'}" stroke="currentColor" stroke-width="2"><polygon points="12 2 15.09 8.26 22 9.27 17 14.14 18.18 21.02 12 17.77 5.82 21.02 7 14.14 2 9.27 8.91 8.26 12 2"/></svg>`;
    favBtn.addEventListener('click', () => {
      toggleFavMedia(item.id);
      renderHeroInto(container);
    });

    actions.appendChild(playBtn);
    actions.appendChild(infoBtn);
    actions.appendChild(favBtn);
    content.appendChild(actions);

    inner.appendChild(content);

    // Crisp portrait poster frame
    const posterFrame = document.createElement('div');
    posterFrame.className = 'hero-poster-frame';
    posterFrame.appendChild(createMediaImage(poster, title, false));
    inner.appendChild(posterFrame);

    hero.appendChild(inner);

    // Hero slide navigation
    if (state.heroItems.length > 1) {
      const nav = document.createElement('div');
      nav.className = 'hero-footer-nav';

      const prevBtn = document.createElement('button');
      prevBtn.type = 'button';
      prevBtn.className = 'hero-arrow';
      prevBtn.setAttribute('aria-label', 'اسلاید قبلی');
      prevBtn.innerHTML = '&#10094;';
      prevBtn.addEventListener('click', () => {
        state.heroIndex = (state.heroIndex - 1 + state.heroItems.length) % state.heroItems.length;
        renderHeroInto(container);
      });

      const dots = document.createElement('div');
      dots.className = 'hero-dots';
      state.heroItems.forEach((_, idx) => {
        const dot = document.createElement('button');
        dot.type = 'button';
        dot.className = 'hero-dot' + (idx === state.heroIndex ? ' is-active' : '');
        dot.setAttribute('aria-label', `اسلاید ${toFaDigits(idx + 1)}`);
        dot.addEventListener('click', () => {
          state.heroIndex = idx;
          renderHeroInto(container);
        });
        dots.appendChild(dot);
      });

      const nextBtn = document.createElement('button');
      nextBtn.type = 'button';
      nextBtn.className = 'hero-arrow';
      nextBtn.setAttribute('aria-label', 'اسلاید بعدی');
      nextBtn.innerHTML = '&#10095;';
      nextBtn.addEventListener('click', () => {
        state.heroIndex = (state.heroIndex + 1) % state.heroItems.length;
        renderHeroInto(container);
      });

      nav.appendChild(prevBtn);
      nav.appendChild(dots);
      nav.appendChild(nextBtn);
      hero.appendChild(nav);
    }

    container.appendChild(hero);
  }

  function startHeroTimer() {
    stopHeroTimer();
    state.heroTimer = setInterval(() => {
      if (state.route !== 'home' || state.heroPaused || state.heroItems.length < 2) return;
      if (!document.getElementById('detail-modal').hidden || !document.getElementById('video-player-overlay').hidden) return;
      state.heroIndex = (state.heroIndex + 1) % state.heroItems.length;
      const heroEl = document.getElementById('hero-container');
      if (heroEl) renderHeroInto(heroEl);
    }, 15000);
  }

  function stopHeroTimer() {
    if (state.heroTimer) {
      clearInterval(state.heroTimer);
      state.heroTimer = null;
    }
  }

  /* ------------------------------------------------------------------------
     LIVE TV VIEW
     ------------------------------------------------------------------------ */
  function renderTvView(container) {
    // 1. Toolbar: Search + Countries Toggle + Hidden Restore
    const toolbar = document.createElement('div');
    toolbar.className = 'tv-toolbar';

    const searchWrap = document.createElement('div');
    searchWrap.className = 'search-input-wrap';
    searchWrap.innerHTML = `
      <span class="search-input-icon" aria-hidden="true">
        <svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="2"><circle cx="11" cy="11" r="7"/><path d="M21 21l-4.35-4.35"/></svg>
      </span>
    `;
    const input = document.createElement('input');
    input.type = 'search';
    input.className = 'search-input';
    input.placeholder = 'جستجو در نام کانال، کشور یا دسته‌بندی...';
    input.value = state.tvQuery;
    input.setAttribute('aria-label', 'جستجوی کانال‌های تلویزیون');

    const clearBtn = document.createElement('button');
    clearBtn.type = 'button';
    clearBtn.className = 'search-clear-btn';
    clearBtn.setAttribute('aria-label', 'پاک کردن جستجو');
    clearBtn.textContent = '✕';
    clearBtn.hidden = !state.tvQuery;

    searchWrap.appendChild(input);
    searchWrap.appendChild(clearBtn);
    toolbar.appendChild(searchWrap);

    const countryBtn = document.createElement('button');
    countryBtn.type = 'button';
    countryBtn.className = 'btn-ghost' + (state.tvCountry ? ' is-active' : '');
    countryBtn.setAttribute('aria-expanded', String(state.tvCountriesOpen));
    const activeCountryObj = state.channelGroups.find((g) => g.id === state.tvCountry);
    countryBtn.textContent = activeCountryObj
      ? `کشور: ${activeCountryObj.label} ▾`
      : `کشورها (${toFaDigits(state.channelGroups.length)}) ▾`;
    countryBtn.addEventListener('click', () => {
      state.tvCountriesOpen = !state.tvCountriesOpen;
      renderCurrentRoute();
    });
    toolbar.appendChild(countryBtn);

    if (state.tvCountry) {
      const clearCountryBtn = document.createElement('button');
      clearCountryBtn.type = 'button';
      clearCountryBtn.className = 'btn-ghost btn-sm';
      clearCountryBtn.textContent = 'حذف فیلتر کشور ✕';
      clearCountryBtn.addEventListener('click', () => {
        state.tvCountry = '';
        renderCurrentRoute();
      });
      toolbar.appendChild(clearCountryBtn);
    }

    if (state.hiddenChannels.size > 0) {
      const restoreBtn = document.createElement('button');
      restoreBtn.type = 'button';
      restoreBtn.className = 'btn-ghost btn-sm';
      restoreBtn.textContent = `بازگردانی مخفی‌ها (${toFaDigits(state.hiddenChannels.size)})`;
      restoreBtn.addEventListener('click', () => {
        state.hiddenChannels.clear();
        saveHiddenChannels();
        showToast('همه کانال‌های مخفی بازگردانده شدند');
        renderCurrentRoute();
      });
      toolbar.appendChild(restoreBtn);
    }

    container.appendChild(toolbar);

    // 2. Countries Panel (Collapsed by default)
    if (state.tvCountriesOpen) {
      const panel = document.createElement('section');
      panel.className = 'countries-panel';
      panel.setAttribute('aria-label', 'فهرست کشورها');

      const head = document.createElement('div');
      head.className = 'countries-panel-head';
      head.innerHTML = `<strong>انتخاب کشور / زبان (${toFaDigits(state.channelGroups.length)})</strong>`;
      const allBtn = document.createElement('button');
      allBtn.type = 'button';
      allBtn.className = 'chip' + (!state.tvCountry ? ' is-active' : '');
      allBtn.textContent = 'همه کشورها';
      allBtn.addEventListener('click', () => {
        state.tvCountry = '';
        state.tvCountriesOpen = false;
        renderCurrentRoute();
      });
      head.appendChild(allBtn);
      panel.appendChild(head);

      const grid = document.createElement('div');
      grid.className = 'countries-grid';
      state.channelGroups.forEach((g) => {
        const cBtn = document.createElement('button');
        cBtn.type = 'button';
        cBtn.className = 'chip' + (state.tvCountry === g.id ? ' is-active' : '');
        cBtn.innerHTML = `<span>${escapeHtml(g.label)}</span><span class="chip-count">${toFaDigits(g.count)}</span>`;
        cBtn.addEventListener('click', () => {
          state.tvCountry = g.id;
          state.tvCountriesOpen = false;
          renderCurrentRoute();
        });
        grid.appendChild(cBtn);
      });
      panel.appendChild(grid);
      container.appendChild(panel);
    }

    // 3. Filter Channels & Render Sections Container
    const sectionsHost = document.createElement('div');
    sectionsHost.id = 'tv-sections-host';
    container.appendChild(sectionsHost);

    const renderTvBody = () => {
      sectionsHost.innerHTML = '';
      const q = state.tvQuery.trim().toLowerCase();

      const visibleChannels = state.channels.filter((ch) => {
        if (state.hiddenChannels.has(ch.id)) return false;
        if (state.tvCountry && ch.country !== state.tvCountry) return false;
        if (!q) return true;
        return (
          (ch.name && ch.name.toLowerCase().includes(q)) ||
          (ch.nameEn && ch.nameEn.toLowerCase().includes(q)) ||
          (ch.countryFa && ch.countryFa.toLowerCase().includes(q)) ||
          (Array.isArray(ch.cats) && ch.cats.some((c) => (CAT_LABELS[c] || c).toLowerCase().includes(q)))
        );
      });

      if (!visibleChannels.length) {
        sectionsHost.innerHTML = '<div class="empty-state">هیچ کانالی با این فیلتر پیدا نشد.</div>';
        return;
      }

      // Build ordered sections: Recent -> Favorites -> Categories
      const sections = [];

      const recentList = state.recentChannels
        .map((id) => state.channelsById.get(id))
        .filter((ch) => ch && visibleChannels.includes(ch));
      if (recentList.length) {
        sections.push({ id: 'recent', label: 'اخیر', list: recentList });
      }

      const favList = visibleChannels.filter((ch) => state.favChannels.has(ch.id));
      if (favList.length) {
        sections.push({ id: 'favorites', label: 'علاقه‌مندی‌ها', list: favList });
      }

      const catBuckets = new Map();
      CAT_ORDER.forEach((c) => catBuckets.set(c, []));
      visibleChannels.forEach((ch) => {
        const primary = (Array.isArray(ch.cats) && ch.cats[0]) ? ch.cats[0] : 'other';
        if (!catBuckets.has(primary)) catBuckets.set(primary, []);
        catBuckets.get(primary).push(ch);
      });

      catBuckets.forEach((list, catId) => {
        if (list.length) {
          sections.push({ id: catId, label: CAT_LABELS[catId] || catId, list });
        }
      });

      // Category jump chips
      const chipBar = document.createElement('div');
      chipBar.className = 'chip-bar';
      sections.forEach((sec) => {
        const chip = document.createElement('button');
        chip.type = 'button';
        chip.className = 'chip';
        chip.innerHTML = `<span>${escapeHtml(sec.label)}</span><span class="chip-count">${toFaDigits(sec.list.length)}</span>`;
        chip.addEventListener('click', () => {
          state.tvAccState[sec.id] = true;
          saveTvAcc();
          renderTvBody();
          const target = document.getElementById('tv-acc-' + sec.id);
          if (target) target.scrollIntoView({ behavior: 'smooth', block: 'start' });
        });
        chipBar.appendChild(chip);
      });
      sectionsHost.appendChild(chipBar);

      // Determine if user has saved accordion state yet
      const hasSavedAcc = Object.keys(state.tvAccState).length > 0;

      sections.forEach((sec, index) => {
        const isOpen = q
          ? true
          : (hasSavedAcc ? Boolean(state.tvAccState[sec.id]) : index === 0);

        const acc = document.createElement('section');
        acc.className = 'tv-accordion' + (isOpen ? ' is-open' : '');
        acc.id = 'tv-acc-' + sec.id;

        const header = document.createElement('button');
        header.type = 'button';
        header.className = 'tv-acc-header';
        header.setAttribute('aria-expanded', String(isOpen));
        header.innerHTML = `
          <span class="tv-acc-title-wrap">
            <span>${escapeHtml(sec.label)}</span>
            <span class="tv-acc-count">${toFaDigits(sec.list.length)}</span>
          </span>
          <span class="tv-acc-chevron" aria-hidden="true">
            <svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round"><polyline points="6 9 12 15 18 9"/></svg>
          </span>
        `;

        const body = document.createElement('div');
        body.className = 'tv-acc-body';
        body.hidden = !isOpen;

        const populateBody = () => {
          body.innerHTML = '';
          const grid = document.createElement('div');
          grid.className = 'channel-grid';
          const showAll = state.tvExpandedCats.has(sec.id) || Boolean(q);
          const slice = showAll ? sec.list : sec.list.slice(0, 24);
          slice.forEach((ch) => grid.appendChild(createChannelCard(ch, sec.list)));
          body.appendChild(grid);

          if (!showAll && sec.list.length > 24) {
            const moreWrap = document.createElement('div');
            moreWrap.className = 'load-more-wrap';
            const moreBtn = document.createElement('button');
            moreBtn.type = 'button';
            moreBtn.className = 'btn-ghost';
            moreBtn.textContent = `نمایش همه (${toFaDigits(sec.list.length)})`;
            moreBtn.addEventListener('click', () => {
              state.tvExpandedCats.add(sec.id);
              populateBody();
            });
            moreWrap.appendChild(moreBtn);
            body.appendChild(moreWrap);
          }
        };

        if (isOpen) populateBody();

        header.addEventListener('click', () => {
          const nextOpen = body.hidden;
          body.hidden = !nextOpen;
          acc.classList.toggle('is-open', nextOpen);
          header.setAttribute('aria-expanded', String(nextOpen));
          state.tvAccState[sec.id] = nextOpen;
          saveTvAcc();
          if (nextOpen && !body.childElementCount) populateBody();
        });

        acc.appendChild(header);
        acc.appendChild(body);
        sectionsHost.appendChild(acc);
      });
    };

    input.addEventListener('input', () => {
      state.tvQuery = input.value;
      clearBtn.hidden = !state.tvQuery;
      renderTvBody();
    });
    clearBtn.addEventListener('click', () => {
      state.tvQuery = '';
      input.value = '';
      clearBtn.hidden = true;
      renderTvBody();
      input.focus();
    });

    renderTvBody();
  }

  /* ------------------------------------------------------------------------
     MOVIES & SERIES CATALOG VIEW
     ------------------------------------------------------------------------ */
  function renderCatalogView(container, type) {
    const isMovie = type === 'movie';
    const allItems = state.movies.filter((m) => m.type === type);

    // Count genres
    const genreCounts = new Map();
    allItems.forEach((m) => {
      (m.genres || []).forEach((g) => genreCounts.set(g, (genreCounts.get(g) || 0) + 1));
    });
    const sortedGenres = Array.from(genreCounts.entries())
      .sort((a, b) => b[1] - a[1])
      .slice(0, 16);

    const activeGenre = isMovie ? state.movieGenre : state.seriesGenre;
    const activeSort = isMovie ? state.movieSort : state.seriesSort;

    // Filter Row: Genre Chips + Sort
    const filterRow = document.createElement('div');
    filterRow.className = 'filter-row';

    const chipBar = document.createElement('div');
    chipBar.className = 'chip-bar';
    chipBar.style.marginBottom = '0';

    const makeGenreChip = (gVal, label, count) => {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'chip' + (activeGenre === gVal ? ' is-active' : '');
      btn.innerHTML = count !== undefined
        ? `<span>${escapeHtml(label)}</span><span class="chip-count">${toFaDigits(count)}</span>`
        : `<span>${escapeHtml(label)}</span>`;
      btn.addEventListener('click', () => {
        if (isMovie) {
          state.movieGenre = gVal;
          state.movieLimit = 24;
        } else {
          state.seriesGenre = gVal;
          state.seriesLimit = 24;
        }
        renderCurrentRoute();
      });
      return btn;
    };

    chipBar.appendChild(makeGenreChip('all', 'همه ژانرها', allItems.length));
    sortedGenres.forEach(([g, cnt]) => chipBar.appendChild(makeGenreChip(g, g, cnt)));
    filterRow.appendChild(chipBar);

    const sortSel = document.createElement('select');
    sortSel.className = 'noir-select';
    sortSel.setAttribute('aria-label', 'مرتب‌سازی');
    sortSel.innerHTML = `
      <option value="year">جدیدترین</option>
      <option value="rating">بالاترین امتیاز</option>
      <option value="title">الفبایی</option>
    `;
    sortSel.value = activeSort;
    sortSel.addEventListener('change', () => {
      if (isMovie) state.movieSort = sortSel.value;
      else state.seriesSort = sortSel.value;
      renderCurrentRoute();
    });
    filterRow.appendChild(sortSel);
    container.appendChild(filterRow);

    // Featured Genre Rows when 'all' is selected
    if (activeGenre === 'all') {
      const featuredGenres = sortedGenres.slice(0, 3).map((x) => x[0]);
      featuredGenres.forEach((g) => {
        const rowItems = allItems
          .filter((m) => Array.isArray(m.genres) && m.genres.includes(g))
          .sort((a, b) => (b.rating || 0) - (a.rating || 0))
          .slice(0, 14);
        const sec = createPosterRowSection(`برگزیده ${g}`, rowItems);
        if (sec) container.appendChild(sec);
      });
    }

    // Full Grid Section
    let filtered = activeGenre === 'all'
      ? allItems.slice()
      : allItems.filter((m) => Array.isArray(m.genres) && m.genres.includes(activeGenre));

    if (activeSort === 'year') {
      filtered.sort((a, b) => (b.year || 0) - (a.year || 0) || (b.rating || 0) - (a.rating || 0));
    } else if (activeSort === 'rating') {
      filtered.sort((a, b) => (b.rating || 0) - (a.rating || 0) || (b.year || 0) - (a.year || 0));
    } else {
      filtered.sort((a, b) => getMediaTitle(a).localeCompare(getMediaTitle(b), 'fa'));
    }

    const gridSec = document.createElement('section');
    gridSec.className = 'media-row-section';
    gridSec.innerHTML = `<div class="row-header"><h2 class="section-title"><span class="section-title-accent" aria-hidden="true"></span><span>${activeGenre === 'all' ? (isMovie ? 'همه فیلم‌ها' : 'همه سریال‌ها') : activeGenre} (${toFaDigits(filtered.length)})</span></h2></div>`;

    const grid = document.createElement('div');
    grid.className = 'poster-grid';
    const limit = isMovie ? state.movieLimit : state.seriesLimit;
    filtered.slice(0, limit).forEach((m) => grid.appendChild(createPosterCard(m)));
    gridSec.appendChild(grid);

    if (filtered.length > limit) {
      const moreWrap = document.createElement('div');
      moreWrap.className = 'load-more-wrap';
      const moreBtn = document.createElement('button');
      moreBtn.type = 'button';
      moreBtn.className = 'btn-gold';
      moreBtn.textContent = `نمایش بیشتر (${toFaDigits(filtered.length - limit)} عنوان باقیمانده)`;
      moreBtn.addEventListener('click', () => {
        if (isMovie) state.movieLimit += 36;
        else state.seriesLimit += 36;
        renderCurrentRoute();
      });
      moreWrap.appendChild(moreBtn);
      gridSec.appendChild(moreWrap);
    }

    container.appendChild(gridSec);
  }

  /* ------------------------------------------------------------------------
     FAVORITES & HISTORY VIEW
     ------------------------------------------------------------------------ */
  function renderFavoritesView(container) {
    const favChs = state.channels.filter((ch) => state.favChannels.has(ch.id));
    const favMeds = state.movies.filter((m) => state.favMedia.has(m.id));

    // Favorite Channels
    const chSec = document.createElement('section');
    chSec.className = 'media-row-section';
    chSec.innerHTML = `<div class="row-header"><h2 class="section-title"><span class="section-title-accent" aria-hidden="true"></span><span>کانال‌های محبوب (${toFaDigits(favChs.length)})</span></h2></div>`;
    if (favChs.length) {
      const grid = document.createElement('div');
      grid.className = 'channel-grid';
      favChs.forEach((ch) => grid.appendChild(createChannelCard(ch, favChs)));
      chSec.appendChild(grid);
    } else {
      chSec.innerHTML += '<div class="empty-state">هنوز کانالی را به علاقه‌مندی‌ها اضافه نکرده‌اید.</div>';
    }
    container.appendChild(chSec);

    // Favorite Movies & Series
    const medSec = document.createElement('section');
    medSec.className = 'media-row-section';
    medSec.innerHTML = `<div class="row-header"><h2 class="section-title"><span class="section-title-accent" aria-hidden="true"></span><span>فیلم‌ها و سریال‌های محبوب (${toFaDigits(favMeds.length)})</span></h2></div>`;
    if (favMeds.length) {
      const grid = document.createElement('div');
      grid.className = 'poster-grid';
      favMeds.forEach((m) => grid.appendChild(createPosterCard(m)));
      medSec.appendChild(grid);
    } else {
      medSec.innerHTML += '<div class="empty-state">هنوز فیلم یا سریالی را نشان‌گذاری نکرده‌اید.</div>';
    }
    container.appendChild(medSec);

    // History Management
    const histSec = document.createElement('section');
    histSec.className = 'media-row-section';
    const histHead = document.createElement('div');
    histHead.className = 'row-header';
    histHead.innerHTML = `<h2 class="section-title"><span class="section-title-accent" aria-hidden="true"></span><span>تاریخچه تماشا (${toFaDigits(state.continueWatching.length + state.recentChannels.length)})</span></h2>`;

    if (state.continueWatching.length || state.recentChannels.length) {
      const clearBtn = document.createElement('button');
      clearBtn.type = 'button';
      clearBtn.className = 'btn-danger';
      clearBtn.textContent = 'پاک کردن تاریخچه';
      clearBtn.addEventListener('click', () => {
        state.continueWatching = [];
        state.recentChannels = [];
        writeStorage(STORAGE_KEYS.continueWatching, []);
        writeStorage(STORAGE_KEYS.recentChannels, []);
        showToast('تاریخچه تماشا پاک شد');
        renderCurrentRoute();
      });
      histHead.appendChild(clearBtn);
    }
    histSec.appendChild(histHead);

    if (state.continueWatching.length) {
      const grid = document.createElement('div');
      grid.className = 'poster-grid';
      state.continueWatching.forEach((ent) => {
        const it = ent.kind === 'mp4'
          ? state.vod.find((v) => v.id === ent.id)
          : (state.moviesById.get(ent.id) || ent.snapshot);
        if (it) {
          grid.appendChild(createPosterCard(it, {
            progress: ent.progress || 25,
            season: ent.season,
            episode: ent.episode,
          }));
        }
      });
      histSec.appendChild(grid);
    } else {
      const empty = document.createElement('div');
      empty.className = 'empty-state';
      empty.textContent = 'تاریخچه تماشا خالی است.';
      histSec.appendChild(empty);
    }

    container.appendChild(histSec);
  }

  /* ------------------------------------------------------------------------
     SEARCH VIEW
     ------------------------------------------------------------------------ */
  function renderSearchView(container) {
    const heroBox = document.createElement('div');
    heroBox.className = 'search-hero-box';

    const wrap = document.createElement('div');
    wrap.className = 'search-input-wrap';
    wrap.innerHTML = `
      <span class="search-input-icon" aria-hidden="true">
        <svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" stroke-width="2"><circle cx="11" cy="11" r="7"/><path d="M21 21l-4.35-4.35"/></svg>
      </span>
    `;
    const input = document.createElement('input');
    input.type = 'search';
    input.id = 'global-search-input';
    input.className = 'search-input search-input-lg';
    input.placeholder = 'نام فیلم، سریال، ژانر یا کانال تلویزیون را بنویسید...';
    input.value = state.searchQuery;
    input.setAttribute('aria-label', 'جستجو در کل سایت');

    const clearBtn = document.createElement('button');
    clearBtn.type = 'button';
    clearBtn.className = 'search-clear-btn';
    clearBtn.textContent = '✕';
    clearBtn.setAttribute('aria-label', 'پاک کردن');
    clearBtn.hidden = !state.searchQuery;

    wrap.appendChild(input);
    wrap.appendChild(clearBtn);
    heroBox.appendChild(wrap);
    container.appendChild(heroBox);

    // Tabs
    const tabsBar = document.createElement('div');
    tabsBar.className = 'tabs-bar';
    const tabs = [
      { id: 'all', label: 'همه' },
      { id: 'channels', label: 'کانال‌ها' },
      { id: 'media', label: 'فیلم و سریال' },
    ];
    tabs.forEach((t) => {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'chip' + (state.searchTab === t.id ? ' is-active' : '');
      btn.textContent = t.label;
      btn.addEventListener('click', () => {
        state.searchTab = t.id;
        tabsBar.querySelectorAll('.chip').forEach((c) => c.classList.remove('is-active'));
        btn.classList.add('is-active');
        renderResults();
      });
      tabsBar.appendChild(btn);
    });
    container.appendChild(tabsBar);

    const resultsHost = document.createElement('div');
    resultsHost.id = 'search-results-host';
    container.appendChild(resultsHost);

    const renderResults = () => {
      resultsHost.innerHTML = '';
      const q = state.searchQuery.trim().toLowerCase();

      // Empty query -> Show Trending Grid
      if (!q) {
        const trendList = state.trendingAll.length
          ? state.trendingAll
          : state.movies.slice(0, 20);
        const sec = document.createElement('section');
        sec.className = 'media-row-section';
        sec.innerHTML = `<div class="row-header"><h2 class="section-title"><span class="section-title-accent" aria-hidden="true"></span><span>ترندهای امروز</span></h2></div>`;
        const grid = document.createElement('div');
        grid.className = 'poster-grid';
        trendList.forEach((m) => grid.appendChild(createPosterCard(m)));
        sec.appendChild(grid);
        resultsHost.appendChild(sec);
        return;
      }

      const showCh = state.searchTab === 'all' || state.searchTab === 'channels';
      const showMed = state.searchTab === 'all' || state.searchTab === 'media';

      let matchedChannels = [];
      if (showCh) {
        matchedChannels = state.channels.filter((ch) =>
          !state.hiddenChannels.has(ch.id) && (
            (ch.name && ch.name.toLowerCase().includes(q)) ||
            (ch.nameEn && ch.nameEn.toLowerCase().includes(q)) ||
            (ch.countryFa && ch.countryFa.toLowerCase().includes(q))
          )
        ).slice(0, 48);
      }

      let matchedMedia = [];
      if (showMed) {
        const localMatches = state.movies.filter((m) =>
          (m.titleFa && m.titleFa.toLowerCase().includes(q)) ||
          (m.title && m.title.toLowerCase().includes(q)) ||
          (m.directorFa && m.directorFa.toLowerCase().includes(q)) ||
          (Array.isArray(m.genres) && m.genres.some((g) => g.toLowerCase().includes(q)))
        );
        const seen = new Set(localMatches.map((m) => m.id));
        const merged = localMatches.slice();
        state.searchLiveResults.forEach((liveItem) => {
          if (liveItem && !seen.has(liveItem.id)) {
            seen.add(liveItem.id);
            merged.push(liveItem);
          }
        });
        matchedMedia = merged.slice(0, 48);
      }

      if (!matchedChannels.length && !matchedMedia.length) {
        resultsHost.innerHTML = '<div class="empty-state">نتیجه‌ای برای جستجوی شما پیدا نشد.</div>';
        return;
      }

      if (showCh && matchedChannels.length) {
        const sec = document.createElement('section');
        sec.className = 'media-row-section';
        sec.innerHTML = `<div class="row-header"><h2 class="section-title"><span class="section-title-accent" aria-hidden="true"></span><span>کانال‌ها (${toFaDigits(matchedChannels.length)})</span></h2></div>`;
        const grid = document.createElement('div');
        grid.className = 'channel-grid';
        matchedChannels.forEach((ch) => grid.appendChild(createChannelCard(ch, matchedChannels)));
        sec.appendChild(grid);
        resultsHost.appendChild(sec);
      }

      if (showMed && matchedMedia.length) {
        const sec = document.createElement('section');
        sec.className = 'media-row-section';
        sec.innerHTML = `<div class="row-header"><h2 class="section-title"><span class="section-title-accent" aria-hidden="true"></span><span>فیلم و سریال (${toFaDigits(matchedMedia.length)})</span></h2></div>`;
        const grid = document.createElement('div');
        grid.className = 'poster-grid';
        matchedMedia.forEach((m) => grid.appendChild(createPosterCard(m)));
        sec.appendChild(grid);
        resultsHost.appendChild(sec);
      }
    };

    input.addEventListener('input', () => {
      state.searchQuery = input.value;
      clearBtn.hidden = !state.searchQuery;
      state.searchLiveResults = [];
      renderResults();

      clearTimeout(state.searchDebounce);
      const qVal = state.searchQuery.trim();
      if (qVal.length >= 2) {
        state.searchDebounce = setTimeout(async () => {
          const live = await fetchLiveApi(`/search/multi?query=${encodeURIComponent(qVal)}&language=fa-IR`, 3000);
          if (state.searchQuery.trim() !== qVal) return;
          if (live && Array.isArray(live.results)) {
            state.searchLiveResults = live.results
              .filter((r) => r && (r.media_type === 'movie' || r.media_type === 'tv'))
              .map(normalizeTrendingItem)
              .filter(Boolean);
            renderResults();
          }
        }, 420);
      }
    });

    clearBtn.addEventListener('click', () => {
      state.searchQuery = '';
      state.searchLiveResults = [];
      input.value = '';
      clearBtn.hidden = true;
      renderResults();
      input.focus();
    });

    renderResults();
    setTimeout(() => input.focus(), 50);
  }

  /* ------------------------------------------------------------------------
     YOUTUBE VIEW — search + playback through the HLS relays, no VPN.
     Search/playback need no login (innertube via the relay). The personal
     feed (subscriptions / liked / watch-later) needs Google sign-in with
     PKCE OAuth 2.0 (YouTube Data API v3, youtube.readonly scope).
     Tokens live ONLY in this browser's localStorage — never in a relay,
     never in a file, never in git.
     ------------------------------------------------------------------------ */
  function ytRelays() {
    return (typeof window !== 'undefined' && Array.isArray(window.NAVAR_HLS_RELAYS))
      ? window.NAVAR_HLS_RELAYS
      : [];
  }

  function ytRelayOrigin(idx) {
    const relays = ytRelays();
    const origin = relays[idx];
    return origin ? String(origin).replace(/\/+$/, '') : null;
  }

  /* Friendly name for a relay, derived from its hostname so a config
     reorder never mislabels it. */
  function ytRelayLabel(idx) {
    const origin = ytRelayOrigin(idx);
    if (!origin) return `رله ${toFaDigits(idx + 1)}`;
    let host = origin;
    try { host = new URL(origin).hostname; } catch (_) {}
    if (host.includes('workers.dev')) return 'کلادفلر (مستقیم)';
    if (host.includes('qzz.io')) return 'کلادفلر (دامنه)';
    if (host.includes('enzonic')) return 'انزونیک';
    if (host.includes('altare')) return 'آلتاره';
    return host;
  }

  /* The relay Babak pinned for YouTube (-1 = auto race). A stored
     index that no longer exists falls back to auto. */
  function ytSelectedRelay() {
    const sel = Number(state.ytRelaySel);
    if (!Number.isInteger(sel) || sel < 0) return -1;
    return sel < ytRelays().length ? sel : -1;
  }

  function ytSetRelay(idx) {
    state.ytRelaySel = idx;
    writeStorage(STORAGE_KEYS.ytRelay, idx);
  }

  /* Sticky last-working relay: the relay that last delivered a YouTube
     fragment. A relay can be fast at the manifest and still stall at
     segments (measured 2026-12-08: Enzonic manifest ~15s, first
     segment ~31s), so the proven segment-deliverer is worth
     preferring over the first relay to answer a race. Only trusted
     while recent (10 min) — a stale relay is no better than a race.
     Never overrides a relay the user pinned. */
  const YT_LAST_RELAY_MAX_AGE_MS = 10 * 60 * 1000;
  function ytLastWorkingRelay() {
    try {
      const rec = readStorage(STORAGE_KEYS.ytLastRelay, null);
      if (!rec || !Number.isInteger(rec.idx)) return -1;
      if (rec.idx < 0 || rec.idx >= ytRelays().length) return -1;
      if (typeof rec.at !== 'number' || Date.now() - rec.at > YT_LAST_RELAY_MAX_AGE_MS) return -1;
      return rec.idx;
    } catch (_) {
      return -1;
    }
  }
  function ytNoteWorkingRelay(idx) {
    if (!Number.isInteger(idx) || idx < 0 || idx >= ytRelays().length) return;
    writeStorage(STORAGE_KEYS.ytLastRelay, { idx, at: Date.now() });
  }

  /* Label on the player's relay button. */
  function ytRelayBtnLabel() {
    const sel = ytSelectedRelay();
    return sel >= 0 ? `رله: ${ytRelayLabel(sel)}` : 'رله: خودکار';
  }

  /* Pick a relay from the player menu and restart the current YouTube
     video through it. The generation guard in loadYtPlayer makes the
     in-flight load for the old relay bail out instead of hijacking
     the new one. */
  function pickYtRelay(idx) {
    const changed = ytSelectedRelay() !== idx;
    ytSetRelay(idx);
    const relayBtn = document.getElementById('ctrl-relay');
    if (relayBtn) relayBtn.textContent = ytRelayBtnLabel();
    closePlayerMenu();
    showPlayerControls();
    if (changed && state.playerMode === 'yt' && state.playerItem) {
      openYtPlayer(state.playerItem);
    }
  }

  /* The TV relay pick (-1 = auto, -2 = direct only, else relay index).
     A stored index that no longer exists falls back to auto. */
  function tvSelectedRelay() {
    const sel = Number(state.playerTvRelay);
    if (sel === -2) return -2;
    if (!Number.isInteger(sel) || sel < 0) return -1;
    return sel < ytRelays().length ? sel : -1;
  }

  /* Label on the player's relay button while a TV channel is playing. */
  function tvRelayBtnLabel() {
    const sel = tvSelectedRelay();
    if (sel >= 0) return `رله: ${ytRelayLabel(sel)}`;
    if (sel === -2) return 'رله: مستقیم';
    return 'رله: خودکار';
  }

  /* Pick a relay from the player menu and restart the current TV channel
     through it. -1 = auto (direct first, then relay race), -2 = direct
     only, 0+ = that relay alone («پخش با رله اختصاصی»). */
  function pickTvRelay(idx) {
    const changed = tvSelectedRelay() !== idx;
    state.playerTvRelay = idx;
    writeStorage(STORAGE_KEYS.tvRelay, idx);
    const relayBtn = document.getElementById('ctrl-relay');
    if (relayBtn) relayBtn.textContent = tvRelayBtnLabel();
    closePlayerMenu();
    showPlayerControls();
    if (changed && state.playerMode === 'tv' && state.playerItem) {
      loadTvSource(state.playerSourceIdx);
    }
  }

  async function ytFetchFrom(relayIdx, path, opts = {}) {
    const origin = ytRelayOrigin(relayIdx);
    if (!origin) throw new Error('no relay');
    const timeoutMs = opts.timeoutMs || 15000;
    const headers = { Accept: 'application/json' };
    if (opts.authToken) headers.Authorization = 'Bearer ' + opts.authToken;
    let body;
    if (opts.form) {
      headers['Content-Type'] = 'application/x-www-form-urlencoded';
      body = opts.form;
    } else if (opts.jsonBody) {
      headers['Content-Type'] = 'application/json';
      body = JSON.stringify(opts.jsonBody);
    }
    const res = await fetch(origin + path, {
      method: opts.method || 'GET',
      headers,
      body,
      signal: AbortSignal.timeout(timeoutMs),
    });
    if (!res.ok) {
      const text = await res.text().catch(() => '');
      throw new Error(`relay ${relayIdx} HTTP ${res.status}: ${text.slice(0, 120)}`);
    }
    return res.json();
  }

  /* Race the relays in parallel: a blocked relay hangs instead of
     answering, and trying them one by one makes the dead one block the
     live one for its whole timeout. The first relay that answers wins;
     only if all fail do we throw. */
  async function ytFetchJson(path, opts = {}) {
    const relays = ytRelays();
    if (!relays.length) throw new Error('no relay available');
    const pinned = ytSelectedRelay();
    if (pinned >= 0) {
      // Manual pick: only the chosen relay, no race. If it fails the
      // caller sees the error — the user asked for control, not a
      // silent fallback to another relay.
      const data = await ytFetchFrom(pinned, path, opts);
      return { data, relayIdx: pinned };
    }
    const jobs = relays.map((_, i) =>
      ytFetchFrom(i, path, opts).then((data) => ({ data, relayIdx: i })));
    try {
      return await Promise.any(jobs);
    } catch (_) {
      throw new Error('no relay available');
    }
  }

  function ytThumbSrc(thumbUrl, relayIdx) {
    const origin = ytRelayOrigin(relayIdx);
    if (!origin || !thumbUrl) return thumbUrl || '';
    return origin + '/yt/thumb?url=' + encodeURIComponent(thumbUrl);
  }

  function ytFaDate(iso) {
    if (!iso) return '';
    try {
      return new Intl.DateTimeFormat('fa-IR', { dateStyle: 'medium' }).format(new Date(iso));
    } catch (_) {
      return '';
    }
  }

  function ytMetaLine(v) {
    const parts = [];
    if (v.channel) parts.push(v.channel);
    if (v.views) parts.push(v.views);
    if (v.published) parts.push(v.published);
    return parts.join(' • ');
  }

  function createYtCard(video) {
    const card = document.createElement('article');
    card.className = 'yt-card';
    card.tabIndex = 0;
    card.setAttribute('role', 'button');
    card.setAttribute('aria-label', `پخش ویدیوی ${video.title || 'یوتیوب'}`);

    const thumbBox = document.createElement('div');
    thumbBox.className = 'yt-thumb';
    if (video.thumbnail) {
      const img = document.createElement('img');
      img.alt = video.title || '';
      img.loading = 'lazy';
      img.src = ytThumbSrc(video.thumbnail, 0);
      let triedFallback = false;
      img.addEventListener('error', () => {
        if (!triedFallback && ytRelayOrigin(1)) {
          triedFallback = true;
          img.src = ytThumbSrc(video.thumbnail, 1);
        } else {
          img.remove();
        }
      });
      thumbBox.appendChild(img);
    } else {
      thumbBox.innerHTML = '<span class="yt-thumb-fallback" aria-hidden="true">▶</span>';
    }
    if (video.duration) {
      const dur = document.createElement('span');
      dur.className = 'yt-duration';
      dur.textContent = video.duration;
      thumbBox.appendChild(dur);
    }
    if (video.isLive) {
      const live = document.createElement('span');
      live.className = 'yt-live-badge';
      live.textContent = '● زنده';
      thumbBox.appendChild(live);
    }
    card.appendChild(thumbBox);

    const titleEl = document.createElement('div');
    titleEl.className = 'yt-title';
    titleEl.textContent = video.title || 'ویدیوی یوتیوب';
    card.appendChild(titleEl);

    const meta = document.createElement('div');
    meta.className = 'yt-meta';
    meta.textContent = ytMetaLine(video);
    card.appendChild(meta);

    const play = () => openYtPlayer(video);
    card.addEventListener('click', play);
    card.addEventListener('keydown', (e) => {
      if (e.key === 'Enter' || e.key === ' ') {
        e.preventDefault();
        play();
      }
    });
    return card;
  }

  function createYtChannelCard(ch) {
    const card = document.createElement('article');
    card.className = 'yt-channel-card';
    card.tabIndex = 0;
    card.setAttribute('role', 'button');
    card.setAttribute('aria-label', `مشاهده کانال ${ch.title || 'یوتیوب'}`);
    if (ch.avatar) {
      const img = document.createElement('img');
      img.className = 'yt-channel-avatar';
      img.alt = ch.title || '';
      img.loading = 'lazy';
      img.src = ytThumbSrc(ch.avatar, 0);
      let triedFallback = false;
      img.addEventListener('error', () => {
        if (!triedFallback && ytRelayOrigin(1)) {
          triedFallback = true;
          img.src = ytThumbSrc(ch.avatar, 1);
        } else {
          img.remove();
        }
      });
      card.appendChild(img);
    } else {
      const ph = document.createElement('span');
      ph.className = 'yt-channel-avatar-fallback';
      ph.textContent = (ch.title || '?').slice(0, 1);
      card.appendChild(ph);
    }
    const name = document.createElement('div');
    name.className = 'yt-channel-name';
    name.textContent = (ch.title || 'کانال یوتیوب') + (ch.verified ? ' ✓' : '');
    card.appendChild(name);
    const meta = document.createElement('div');
    meta.className = 'yt-channel-meta';
    meta.textContent = [ch.handle, ch.subscribers].filter(Boolean).join(' • ');
    card.appendChild(meta);
    const open = () => openYtChannel(ch.channelId);
    card.addEventListener('click', open);
    card.addEventListener('keydown', (e) => {
      if (e.key === 'Enter' || e.key === ' ') {
        e.preventDefault();
        open();
      }
    });
    return card;
  }

  function createYtPlaylistCard(pl) {
    const card = document.createElement('article');
    card.className = 'yt-card yt-playlist-card';
    card.tabIndex = 0;
    card.setAttribute('role', 'button');
    card.setAttribute('aria-label', `مشاهده پلی‌لیست ${pl.title || 'یوتیوب'}`);
    const thumbBox = document.createElement('div');
    thumbBox.className = 'yt-thumb';
    if (pl.thumbnail) {
      const img = document.createElement('img');
      img.alt = pl.title || '';
      img.loading = 'lazy';
      img.src = ytThumbSrc(pl.thumbnail, 0);
      let triedFallback = false;
      img.addEventListener('error', () => {
        if (!triedFallback && ytRelayOrigin(1)) {
          triedFallback = true;
          img.src = ytThumbSrc(pl.thumbnail, 1);
        } else {
          img.remove();
        }
      });
      thumbBox.appendChild(img);
    } else {
      thumbBox.innerHTML = '<span class="yt-thumb-fallback" aria-hidden="true">☰</span>';
    }
    if (pl.videoCount) {
      const badge = document.createElement('span');
      badge.className = 'yt-duration';
      badge.textContent = pl.videoCount;
      thumbBox.appendChild(badge);
    }
    card.appendChild(thumbBox);
    const titleEl = document.createElement('div');
    titleEl.className = 'yt-title';
    titleEl.textContent = pl.title || 'پلی‌لیست یوتیوب';
    card.appendChild(titleEl);
    const meta = document.createElement('div');
    meta.className = 'yt-meta';
    meta.textContent = ['پلی‌لیست', pl.channel].filter(Boolean).join(' • ');
    card.appendChild(meta);
    const open = () => openYtPlaylist(pl.playlistId);
    card.addEventListener('click', open);
    card.addEventListener('keydown', (e) => {
      if (e.key === 'Enter' || e.key === ' ') {
        e.preventDefault();
        open();
      }
    });
    return card;
  }

  function renderYtResultsGrid(host, videos, channels) {
    host.innerHTML = '';
    const hasVideos = videos && videos.length;
    const hasChannels = channels && channels.length;
    if (!hasVideos && !hasChannels) {
      host.innerHTML = '<div class="empty-state">نتیجه‌ای پیدا نشد.</div>';
      return;
    }
    if (hasChannels) {
      const sec = document.createElement('section');
      sec.className = 'media-row-section';
      sec.innerHTML = `<h2 class="section-title"><span class="section-title-accent" aria-hidden="true"></span><span>کانال‌ها (${toFaDigits(channels.length)})</span></h2>`;
      const row = document.createElement('div');
      row.className = 'yt-channels-row';
      channels.forEach((c) => row.appendChild(createYtChannelCard(c)));
      sec.appendChild(row);
      host.appendChild(sec);
    }
    if (hasVideos) {
      const sec = document.createElement('section');
      sec.className = 'media-row-section';
      sec.innerHTML = `<h2 class="section-title"><span class="section-title-accent" aria-hidden="true"></span><span>ویدیوها</span></h2>`;
      const grid = document.createElement('div');
      grid.className = 'yt-grid';
      videos.forEach((v) => grid.appendChild(createYtCard(v)));
      sec.appendChild(grid);
      host.appendChild(sec);
    }
  }

  function ytBackButton(label, onBack) {
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'btn-ghost btn-sm yt-back-btn';
    btn.textContent = label;
    btn.addEventListener('click', onBack);
    return btn;
  }

  async function openYtChannel(channelId) {
    if (!channelId) return;
    state.ytChannel = { loading: true, channelId };
    state.ytPlaylist = null;
    renderCurrentRoute();
    try {
      const { data } = await ytFetchJson(`/yt/channel?id=${encodeURIComponent(channelId)}`, { timeoutMs: 45000 });
      if (state.ytChannel && state.ytChannel.channelId === channelId) {
        state.ytChannel = data && data.channelId ? data : { error: true, channelId };
      }
    } catch (e) {
      if (state.ytChannel && state.ytChannel.channelId === channelId) {
        state.ytChannel = { error: true, channelId };
      }
    }
    if (state.route === 'youtube') renderCurrentRoute();
  }

  async function openYtPlaylist(playlistId) {
    if (!playlistId) return;
    state.ytPlaylist = { loading: true, playlistId };
    renderCurrentRoute();
    try {
      const { data } = await ytFetchJson(`/yt/playlist?id=${encodeURIComponent(playlistId)}`, { timeoutMs: 45000 });
      if (state.ytPlaylist && state.ytPlaylist.playlistId === playlistId) {
        state.ytPlaylist = data && data.playlistId ? data : { error: true, playlistId };
      }
    } catch (e) {
      if (state.ytPlaylist && state.ytPlaylist.playlistId === playlistId) {
        state.ytPlaylist = { error: true, playlistId };
      }
    }
    if (state.route === 'youtube') renderCurrentRoute();
  }

  function renderYtChannelView(host) {
    const ch = state.ytChannel;
    host.appendChild(ytBackButton('← بازگشت به نتایج', () => {
      state.ytChannel = null;
      state.ytPlaylist = null;
      renderCurrentRoute();
    }));
    if (!ch || ch.loading) {
      host.innerHTML += '<div class="empty-state">در حال بارگذاری کانال...</div>';
      return;
    }
    if (ch.error || !ch.channelId) {
      host.innerHTML += '<div class="empty-state">بارگذاری کانال انجام نشد. دوباره امتحان کنید.</div>';
      return;
    }
    const head = document.createElement('div');
    head.className = 'yt-channel-header';
    if (ch.avatar) {
      const img = document.createElement('img');
      img.className = 'yt-channel-avatar yt-channel-avatar-lg';
      img.alt = ch.title || '';
      img.src = ytThumbSrc(ch.avatar, 0);
      let triedFallback = false;
      img.addEventListener('error', () => {
        if (!triedFallback && ytRelayOrigin(1)) {
          triedFallback = true;
          img.src = ytThumbSrc(ch.avatar, 1);
        } else {
          img.remove();
        }
      });
      head.appendChild(img);
    }
    const info = document.createElement('div');
    info.className = 'yt-channel-info';
    const name = document.createElement('div');
    name.className = 'yt-channel-header-name';
    name.textContent = ch.title || 'کانال یوتیوب';
    info.appendChild(name);
    const meta = document.createElement('div');
    meta.className = 'yt-channel-header-meta';
    meta.textContent = [ch.handle, ch.subscribers, ch.videoCount].filter(Boolean).join(' • ');
    info.appendChild(meta);
    if (ch.description) {
      const desc = document.createElement('div');
      desc.className = 'yt-channel-desc';
      desc.textContent = ch.description;
      info.appendChild(desc);
    }
    head.appendChild(info);
    host.appendChild(head);
    if (ch.videos && ch.videos.length) {
      const sec = document.createElement('section');
      sec.className = 'media-row-section';
      sec.innerHTML = `<h2 class="section-title"><span class="section-title-accent" aria-hidden="true"></span><span>ویدیوها (${toFaDigits(ch.videos.length)})</span></h2>`;
      const grid = document.createElement('div');
      grid.className = 'yt-grid';
      ch.videos.forEach((v) => grid.appendChild(createYtCard(v)));
      sec.appendChild(grid);
      host.appendChild(sec);
    }
    if (ch.playlists && ch.playlists.length) {
      const sec = document.createElement('section');
      sec.className = 'media-row-section';
      sec.innerHTML = `<h2 class="section-title"><span class="section-title-accent" aria-hidden="true"></span><span>پلی‌لیست‌ها (${toFaDigits(ch.playlists.length)})</span></h2>`;
      const grid = document.createElement('div');
      grid.className = 'yt-grid';
      ch.playlists.forEach((p) => grid.appendChild(createYtPlaylistCard(p)));
      sec.appendChild(grid);
      host.appendChild(sec);
    }
    if ((!ch.videos || !ch.videos.length) && (!ch.playlists || !ch.playlists.length)) {
      host.innerHTML += '<div class="empty-state">این کانال ویدیو یا پلی‌لیستی ندارد.</div>';
    }
  }

  function renderYtPlaylistView(host) {
    const pl = state.ytPlaylist;
    host.appendChild(ytBackButton('← بازگشت به کانال', () => {
      state.ytPlaylist = null;
      renderCurrentRoute();
    }));
    if (!pl || pl.loading) {
      host.innerHTML += '<div class="empty-state">در حال بارگذاری پلی‌لیست...</div>';
      return;
    }
    if (pl.error || !pl.playlistId) {
      host.innerHTML += '<div class="empty-state">بارگذاری پلی‌لیست انجام نشد. دوباره امتحان کنید.</div>';
      return;
    }
    const head = document.createElement('div');
    head.className = 'yt-playlist-header';
    const name = document.createElement('div');
    name.className = 'yt-channel-header-name';
    name.textContent = pl.title || 'پلی‌لیست یوتیوب';
    head.appendChild(name);
    const meta = document.createElement('div');
    meta.className = 'yt-channel-header-meta';
    meta.textContent = [pl.owner, pl.videoCount].filter(Boolean).join(' • ');
    head.appendChild(meta);
    if (pl.description) {
      const desc = document.createElement('div');
      desc.className = 'yt-channel-desc';
      desc.textContent = pl.description;
      head.appendChild(desc);
    }
    host.appendChild(head);
    if (pl.videos && pl.videos.length) {
      const sec = document.createElement('section');
      sec.className = 'media-row-section';
      const grid = document.createElement('div');
      grid.className = 'yt-grid';
      pl.videos.forEach((v) => grid.appendChild(createYtCard(v)));
      sec.appendChild(grid);
      host.appendChild(sec);
    } else {
      host.innerHTML += '<div class="empty-state">این پلی‌لیست ویدیویی ندارد.</div>';
    }
  }

  function renderYoutubeView(container) {
    const heroBox = document.createElement('div');
    heroBox.className = 'search-hero-box';

    const wrap = document.createElement('div');
    wrap.className = 'search-input-wrap';
    wrap.innerHTML = `
      <span class="search-input-icon" aria-hidden="true">
        <svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" stroke-width="2"><circle cx="11" cy="11" r="7"/><path d="M21 21l-4.35-4.35"/></svg>
      </span>
    `;
    const input = document.createElement('input');
    input.type = 'search';
    input.id = 'yt-search-input';
    input.className = 'search-input search-input-lg';
    input.placeholder = 'در یوتیوب جستجو کنید...';
    input.value = state.ytQuery;
    input.setAttribute('aria-label', 'جستجو در یوتیوب');

    const clearBtn = document.createElement('button');
    clearBtn.type = 'button';
    clearBtn.className = 'search-clear-btn';
    clearBtn.textContent = '✕';
    clearBtn.setAttribute('aria-label', 'پاک کردن');
    clearBtn.hidden = !state.ytQuery;

    wrap.appendChild(input);
    wrap.appendChild(clearBtn);
    heroBox.appendChild(wrap);

    // Google sign-in / account chip
    const authBox = document.createElement('div');
    authBox.className = 'yt-auth-box';
    const renderAuthBox = () => {
      authBox.innerHTML = '';
      if (state.ytAuth && state.ytAuth.channelTitle) {
        const chip = document.createElement('span');
        chip.className = 'yt-account-chip';
        chip.textContent = `👤 ${state.ytAuth.channelTitle}`;
        authBox.appendChild(chip);
        const outBtn = document.createElement('button');
        outBtn.type = 'button';
        outBtn.className = 'btn-ghost btn-sm';
        outBtn.textContent = 'خروج از حساب گوگل';
        outBtn.addEventListener('click', () => {
          ytLogout();
          renderAuthBox();
          renderCurrentRoute();
        });
        authBox.appendChild(outBtn);
      } else {
        const loginBtn = document.createElement('button');
        loginBtn.type = 'button';
        loginBtn.className = 'btn-gold';
        loginBtn.textContent = 'ورود با گوگل';
        loginBtn.addEventListener('click', () => startYtLogin());
        authBox.appendChild(loginBtn);
        const hint = document.createElement('span');
        hint.className = 'yt-auth-hint';
        hint.textContent = 'برای فید شخصی (اشتراک‌ها، پسندیده‌ها، بعداً می‌بینم)';
        authBox.appendChild(hint);
      }
    };
    renderAuthBox();
    heroBox.appendChild(authBox);
    container.appendChild(heroBox);

    // Relay picker + simultaneous test (YouTube section only — the TV
    // channels keep their own direct-first + relay-race behaviour).
    // Default is auto: all relays race in parallel, first answer wins.
    // A manual pick pins YouTube search, player and manifest to that
    // one relay, with no silent fallback.
    const relayBar = document.createElement('div');
    relayBar.className = 'yt-relay-bar';
    const relayLabel = document.createElement('span');
    relayLabel.className = 'yt-relay-label';
    relayLabel.textContent = 'رلهٔ یوتیوب:';
    relayBar.appendChild(relayLabel);
    const relaySelect = document.createElement('select');
    relaySelect.className = 'yt-relay-select';
    relaySelect.setAttribute('aria-label', 'انتخاب رلهٔ یوتیوب');
    const autoOpt = document.createElement('option');
    autoOpt.value = '-1';
    autoOpt.textContent = 'خودکار (مسابقهٔ هم‌زمان)';
    relaySelect.appendChild(autoOpt);
    ytRelays().forEach((_, i) => {
      const opt = document.createElement('option');
      opt.value = String(i);
      opt.textContent = ytRelayLabel(i);
      relaySelect.appendChild(opt);
    });
    relaySelect.value = String(ytSelectedRelay());
    relaySelect.addEventListener('change', () => {
      ytSetRelay(Number(relaySelect.value));
      showToast(ytSelectedRelay() >= 0
        ? `رلهٔ یوتیوب: ${ytRelayLabel(ytSelectedRelay())}`
        : 'رلهٔ یوتیوب: خودکار');
      renderRelayResults();
    });
    relayBar.appendChild(relaySelect);
    const testBtn = document.createElement('button');
    testBtn.type = 'button';
    testBtn.className = 'btn-ghost btn-sm';
    testBtn.textContent = 'تست رله‌ها';
    const resultsBox = document.createElement('div');
    resultsBox.className = 'yt-relay-results';
    const renderRelayResults = () => {
      const results = state.ytRelayTest;
      resultsBox.innerHTML = '';
      // Direct youtube.com reachability — decides whether the YouTube
      // embed player can work on this network at all.
      const directRow = document.createElement('div');
      directRow.className = 'yt-relay-row';
      const directName = document.createElement('span');
      directName.className = 'yt-relay-name';
      directName.textContent = 'دسترسی مستقیم به یوتیوب';
      directRow.appendChild(directName);
      const directStatus = document.createElement('span');
      directStatus.className = 'yt-relay-status';
      const d = state.ytDirect;
      directStatus.textContent = !d ? 'در حال بررسی...'
        : d.ok
          ? `✅ در دسترس${d.ms != null ? ` (${toFaDigits((d.ms / 1000).toFixed(1))} ثانیه)` : ''} — پلیر یوتیوب می‌تواند کار کند`
          : '❌ در دسترس نیست — پلیر یوتیوب کار نمی‌کند، فقط پخش با رله';
      directRow.appendChild(directStatus);
      resultsBox.appendChild(directRow);
      if (!results || !results.length) {
        const note0 = document.createElement('div');
        note0.className = 'yt-relay-note';
        note0.textContent = 'تست از همین دستگاه انجام می‌شود؛ نتیجه وضعیت همین لحظهٔ شبکهٔ شماست و ممکن است چند دقیقهٔ دیگر عوض شود.';
        resultsBox.appendChild(note0);
        return;
      }
      const fmtMs = (ms) => (ms == null ? '' : ` ${toFaDigits((ms / 1000).toFixed(1))} ثانیه`);
      results.forEach((r) => {
        const row = document.createElement('div');
        row.className = 'yt-relay-row';
        const name = document.createElement('span');
        name.className = 'yt-relay-name';
        name.textContent = ytRelayLabel(r.idx);
        row.appendChild(name);
        const search = document.createElement('span');
        search.className = 'yt-relay-status';
        search.textContent = r.searchOk === null ? 'جستجو: …' : r.searchOk ? `جستجو: ✅${fmtMs(r.searchMs)}` : 'جستجو: ❌';
        row.appendChild(search);
        const play = document.createElement('span');
        play.className = 'yt-relay-status';
        play.textContent = r.playOk === null ? 'پخش: نامشخص' : r.playOk ? `پخش: ✅${fmtMs(r.playMs)}` : 'پخش: ❌';
        row.appendChild(play);
        const chain = document.createElement('span');
        chain.className = 'yt-relay-status';
        chain.textContent = r.chainOk === null ? 'زنجیرهٔ پخش: نامشخص' : r.chainOk ? `زنجیرهٔ پخش: ✅${fmtMs(r.chainMs)}` : 'زنجیرهٔ پخش: ❌';
        row.appendChild(chain);
        if (r.running) {
          const spin = document.createElement('span');
          spin.className = 'yt-relay-status';
          spin.textContent = 'در حال تست...';
          row.appendChild(spin);
        }
        const pick = document.createElement('button');
        pick.type = 'button';
        pick.className = 'btn-ghost btn-sm';
        pick.textContent = ytSelectedRelay() === r.idx ? '✓ انتخاب شده' : 'استفاده از این رله';
        pick.disabled = ytSelectedRelay() === r.idx;
        pick.addEventListener('click', () => {
          ytSetRelay(r.idx);
          relaySelect.value = String(r.idx);
          renderRelayResults();
          showToast(`رلهٔ یوتیوب: ${ytRelayLabel(r.idx)}`);
        });
        row.appendChild(pick);
        resultsBox.appendChild(row);
      });
      const note = document.createElement('div');
      note.className = 'yt-relay-note';
      note.textContent = 'تست از همین دستگاه انجام می‌شود؛ نتیجه وضعیت همین لحظهٔ شبکهٔ شماست و ممکن است چند دقیقهٔ دیگر عوض شود.';
      resultsBox.appendChild(note);
    };
    testBtn.addEventListener('click', () => {
      testBtn.disabled = true;
      testBtn.textContent = 'در حال تست...';
      probeYtDirect().then(() => { if (state.route === 'youtube') renderRelayResults(); });
      testYtRelays(() => renderRelayResults()).finally(() => {
        testBtn.disabled = false;
        testBtn.textContent = 'تست رله‌ها';
      });
    });
    relayBar.appendChild(testBtn);
    container.appendChild(relayBar);
    container.appendChild(resultsBox);
    renderRelayResults();
    // Direct-reachability probe, once per section visit.
    if (!state.ytDirect && !ytDirectProbeInFlight) {
      ytDirectProbeInFlight = true;
      probeYtDirect().finally(() => {
        ytDirectProbeInFlight = false;
        if (state.route === 'youtube') renderRelayResults();
      });
    }

    // Tabs: search | personal feed
    const tabsBar = document.createElement('div');
    tabsBar.className = 'tabs-bar';
    const tabs = [
      { id: 'search', label: 'جستجو' },
      { id: 'feed', label: 'فید من' },
    ];
    tabs.forEach((t) => {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'chip' + (state.ytTab === t.id ? ' is-active' : '');
      btn.textContent = t.label;
      btn.addEventListener('click', () => {
        state.ytTab = t.id;
        renderCurrentRoute();
      });
      tabsBar.appendChild(btn);
    });
    container.appendChild(tabsBar);

    const host = document.createElement('div');
    host.id = 'yt-results-host';
    container.appendChild(host);

    const renderYtBody = () => {
      host.innerHTML = '';
      if (state.ytTab === 'feed') {
        renderYtFeed(host);
        return;
      }
      if (state.ytLoading) {
        host.innerHTML = '<div class="empty-state">در حال جستجو در یوتیوب...</div>';
        return;
      }
      if (state.ytError) {
        host.innerHTML = `<div class="empty-state">${escapeHtml(state.ytError)}</div>`;
        return;
      }
      if (state.ytPlaylist) {
        renderYtPlaylistView(host);
        return;
      }
      if (state.ytChannel) {
        renderYtChannelView(host);
        return;
      }
      const q = state.ytQuery.trim();
      if (!q) {
        const hint = document.createElement('div');
        hint.className = 'yt-empty-hint';
        hint.innerHTML = '<p>نام ویدیو، کانال یا موضوع را بنویسید — جستجو و پخش از طریق رله انجام می‌شود، بدون فیلترشکن.</p>';
        host.appendChild(hint);
        const chips = document.createElement('div');
        chips.className = 'yt-quick-chips';
        ['موسیقی', 'مستند حیات وحش', 'آشپزی', 'فوتبال', 'تکنولوژی', 'فیلم کوتاه'].forEach((label) => {
          const b = document.createElement('button');
          b.type = 'button';
          b.className = 'chip';
          b.textContent = label;
          b.addEventListener('click', () => {
            state.ytQuery = label;
            input.value = label;
            clearBtn.hidden = false;
            runYtSearch(label);
            renderYtBody();
          });
          chips.appendChild(b);
        });
        host.appendChild(chips);
        return;
      }
      renderYtResultsGrid(host, state.ytResults, state.ytChannels);
    };

    const runYtSearch = async (qVal) => {
      state.ytLoading = true;
      state.ytError = '';
      state.ytChannel = null;
      state.ytPlaylist = null;
      renderYtBody();
      try {
        const { data } = await ytFetchJson(`/yt/search?q=${encodeURIComponent(qVal)}`, { timeoutMs: 20000 });
        if (state.ytQuery.trim() !== qVal) return;
        state.ytResults = Array.isArray(data.videos) ? data.videos : [];
        state.ytChannels = Array.isArray(data.channels) ? data.channels : [];
        if (!state.ytResults.length && !state.ytChannels.length) state.ytError = 'نتیجه‌ای برای این جستجو پیدا نشد.';
      } catch (e) {
        state.ytError = 'اتصال به یوتیوب برقرار نشد — رله‌ها در دسترس نیستند. دوباره امتحان کنید.';
      } finally {
        state.ytLoading = false;
        if (state.route === 'youtube' && state.ytTab === 'search') renderYtBody();
      }
    };

    input.addEventListener('input', () => {
      state.ytQuery = input.value;
      clearBtn.hidden = !state.ytQuery;
      clearTimeout(state.ytDebounce);
      const qVal = state.ytQuery.trim();
      if (qVal.length >= 2) {
        state.ytDebounce = setTimeout(() => runYtSearch(qVal), 500);
      } else {
        state.ytResults = [];
        state.ytChannels = [];
        state.ytChannel = null;
        state.ytPlaylist = null;
        state.ytError = '';
        state.ytLoading = false;
        renderYtBody();
      }
    });

    clearBtn.addEventListener('click', () => {
      state.ytQuery = '';
      state.ytResults = [];
      state.ytChannels = [];
      state.ytChannel = null;
      state.ytPlaylist = null;
      state.ytError = '';
      state.ytLoading = false;
      input.value = '';
      clearBtn.hidden = true;
      renderYtBody();
      input.focus();
    });

    renderYtBody();
    if (state.ytTab === 'search') setTimeout(() => input.focus(), 50);
  }

  function renderYtFeed(host) {
    host.innerHTML = '';
    if (!state.ytAuth) {
      host.innerHTML = `
        <div class="empty-state">
          برای دیدن فید شخصی یوتیوب (اشتراک‌ها، پسندیده‌ها، بعداً می‌بینم) اول با حساب گوگل وارد شوید.
        </div>`;
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'btn-gold';
      btn.textContent = 'ورود با گوگل';
      btn.style.marginTop = '16px';
      btn.addEventListener('click', () => startYtLogin());
      host.appendChild(btn);
      return;
    }
    if (state.ytFeedLoading) {
      host.innerHTML = '<div class="empty-state">در حال گرفتن فید شخصی شما از یوتیوب...</div>';
      return;
    }
    if (!state.ytFeed) {
      // Auto-load the feed the first time the tab is opened.
      loadYtFeed();
      host.innerHTML = '<div class="empty-state">در حال گرفتن فید شخصی شما از یوتیوب...</div>';
      return;
    }
    const feed = state.ytFeed;
    const sections = [
      { title: 'تازه‌ترین از اشتراک‌های شما', items: feed.subs },
      { title: 'پسندیده‌ها', items: feed.liked },
      { title: 'بعداً می‌بینم', items: feed.watchLater },
    ];
    let any = false;
    sections.forEach((sec) => {
      if (!sec.items || !sec.items.length) return;
      any = true;
      const el = document.createElement('section');
      el.className = 'media-row-section';
      el.innerHTML = `<div class="row-header"><h2 class="section-title"><span class="section-title-accent" aria-hidden="true"></span><span>${escapeHtml(sec.title)} (${toFaDigits(sec.items.length)})</span></h2></div>`;
      const grid = document.createElement('div');
      grid.className = 'yt-grid';
      sec.items.forEach((v) => grid.appendChild(createYtCard(v)));
      el.appendChild(grid);
      host.appendChild(el);
    });
    if (!any) {
      host.innerHTML = '<div class="empty-state">فید شما خالی است — هنوز اشتراک یا ویدیوی پسندیده‌ای پیدا نشد.</div>';
    }
  }

  /* ---------------- YouTube player (HLS via relay, hls.js) ---------------- */

  /* Simultaneous relay test (YouTube section only): probes every relay
     at once, FROM THIS BROWSER — so the result reflects the viewer's
     own network, not the sandbox. Three stages per relay:
       1. search — /yt/search (can the relay reach YouTube's innertube?)
       2. play — fetch a real master manifest through the relay's
          /hls?url= (the googlevideo path that actually stalls playback).
       3. chain — fetch one variant playlist AND its first segment
          through the relay: the manifest alone does NOT prove playback
          (2026-12-08: all relays passed stages 1-2 from Babak's
          network while real playback still stalled — the variant
          playlist takes 10-22s and a segment up to ~30s, and hls.js
          gave up on fragments after its 20s default timeout).
     The manifest URL is fetched once (any relay) and shared by all
     relays, so the test measures the relay, not the video. Results
     land in state.ytRelayTest and re-render live as each relay
     settles. A relay can pass search and still fail play — that is
     the normal shape of the flakiness: innertube answers, googlevideo
     hangs. */
  const YT_TEST_VIDEO_ID = 'dQw4w9WgXcQ'; // stable, public, has an HLS manifest
  let ytRelayTestRun = 0; // guards against overlapping test runs
  let ytDirectProbeInFlight = false; // guards the direct-YouTube probe

  // Direct youtube.com reachability, from THIS browser: a no-cors
  // fetch resolves (opaque) when the network path to youtube.com
  // works at all, and rejects when it is filtered/unreachable. This
  // decides whether the YouTube embed player can work on this
  // network — the relay test cannot answer that question.
  async function probeYtDirect() {
    state.ytDirect = null;
    const t0 = performance.now();
    try {
      await fetch('https://www.youtube.com/favicon.ico', {
        mode: 'no-cors',
        cache: 'no-store',
        signal: AbortSignal.timeout(8000),
      });
      state.ytDirect = { ok: true, ms: Math.round(performance.now() - t0) };
    } catch (_) {
      state.ytDirect = { ok: false, ms: null };
    }
    return state.ytDirect;
  }

  // Lowest-bandwidth avc1 variant of a master manifest, as an absolute
  // URL the browser can fetch (resolved against the manifest's own URL).
  // avc1 is the codec every TV browser plays; its segments are the
  // smallest, so this stage measures the chain, not the bitrate.
  function ytTestVariantUrl(masterText, masterPlayUrl) {
    const lines = masterText.split(/\r?\n/);
    let best = null;
    for (let i = 0; i < lines.length; i++) {
      const line = lines[i].trim();
      if (!line.startsWith('#EXT-X-STREAM-INF')) continue;
      const codecs = line.match(/CODECS="([^"]+)"/);
      if (!codecs || !codecs[1].startsWith('avc1')) continue;
      const bw = line.match(/BANDWIDTH=(\d+)/);
      const uri = (lines[i + 1] || '').trim();
      if (!uri || uri.startsWith('#')) continue;
      const entry = { bw: bw ? Number(bw[1]) : Infinity, uri };
      if (!best || entry.bw < best.bw) best = entry;
    }
    if (!best) return null;
    try { return new URL(best.uri, masterPlayUrl).href; } catch (_) { return null; }
  }

  async function testYtRelays(onUpdate) {
    const relays = ytRelays();
    const runId = ++ytRelayTestRun;
    const results = relays.map((_, i) => ({
      idx: i, searchMs: null, searchOk: null, playMs: null, playOk: null,
      chainMs: null, chainOk: null, running: true,
    }));
    state.ytRelayTest = results;
    if (onUpdate) onUpdate();

    // One fresh manifest URL for all relays, from whichever answers first.
    let manifestUrl = null;
    try {
      const data = await Promise.any(
        relays.map((_, i) => ytFetchFrom(i, `/yt/player?videoId=${YT_TEST_VIDEO_ID}`, { timeoutMs: 25000 })),
      );
      manifestUrl = data && data.hlsManifestUrl ? data.hlsManifestUrl : null;
    } catch (_) { /* stage 2 stays unknown */ }

    const probeRelay = async (i) => {
      const r = results[i];
      // Stage 1: search
      try {
        const t0 = performance.now();
        await ytFetchFrom(i, '/yt/search?q=bbc', { timeoutMs: 15000 });
        r.searchMs = Math.round(performance.now() - t0);
        r.searchOk = true;
      } catch (_) {
        r.searchOk = false;
      }
      if (runId !== ytRelayTestRun) return;
      if (onUpdate) onUpdate();
      // Stage 2: real manifest through this relay
      let masterText = null;
      let masterPlayUrl = null;
      if (!manifestUrl) {
        r.playOk = null;
      } else {
        try {
          const url = relayUrlFor(manifestUrl, i);
          const t0 = performance.now();
          const res = await fetch(url, { signal: AbortSignal.timeout(30000) });
          if (!res.ok) throw new Error(`HTTP ${res.status}`);
          const text = await res.text();
          if (!text.trimStart().startsWith('#EXTM3U')) throw new Error('not a playlist');
          masterText = text;
          masterPlayUrl = url;
          r.playMs = Math.round(performance.now() - t0);
          r.playOk = true;
        } catch (_) {
          r.playOk = false;
        }
      }
      if (runId !== ytRelayTestRun) return;
      if (onUpdate) onUpdate();
      // Stage 3: the full playback chain — one variant playlist plus
      // its first segment, through this relay. This is what real
      // playback actually does after the manifest, and it is where
      // playback was stalling while stages 1-2 passed.
      if (!masterText) {
        r.chainOk = null;
      } else {
        try {
          const t0 = performance.now();
          const variantUrl = ytTestVariantUrl(masterText, masterPlayUrl);
          if (!variantUrl) throw new Error('no variant');
          const vres = await fetch(variantUrl, { signal: AbortSignal.timeout(30000) });
          if (!vres.ok) throw new Error(`variant HTTP ${vres.status}`);
          const vtext = await vres.text();
          if (!vtext.trimStart().startsWith('#EXTM3U')) throw new Error('not a playlist');
          const segLine = vtext.split(/\r?\n/).map((l) => l.trim()).find((l) => l && !l.startsWith('#'));
          if (!segLine) throw new Error('no segment');
          const segUrl = new URL(segLine, variantUrl).href;
          const sres = await fetch(segUrl, { signal: AbortSignal.timeout(60000) });
          if (!sres.ok) throw new Error(`segment HTTP ${sres.status}`);
          await sres.arrayBuffer(); // segments are the slow part; wait for the bytes
          r.chainMs = Math.round(performance.now() - t0);
          r.chainOk = true;
        } catch (_) {
          r.chainOk = false;
        }
      }
      r.running = false;
      if (runId !== ytRelayTestRun) return;
      if (onUpdate) onUpdate();
    };
    await Promise.allSettled(relays.map((_, i) => probeRelay(i)));
  }

  // ---- YouTube player error surfacing + embed player ----
  // hls.js errors and video-element errors used to die silently (a
  // toast at most, or nothing at all) — that is why nobody could say
  // WHY playback stalls while the relay test passes. The last error
  // is now shown as readable Persian text in the player, with the
  // host that failed (relay vs googlevideo), so it can be reported.
  function ytErrorHost(url) {
    if (!url || typeof url !== 'string') return '';
    try {
      const u = new URL(url, window.location.href);
      if (url.includes('/hls?url=')) return `رلهٔ ${u.host}`;
      return u.host;
    } catch (_) { return ''; }
  }
  function ytShowError(msg) {
    state.ytLastError = msg;
    const el = document.getElementById('player-error-line');
    if (!el) return;
    el.textContent = msg;
    el.hidden = false;
  }
  function ytHideError() {
    state.ytLastError = '';
    const el = document.getElementById('player-error-line');
    if (el) el.hidden = true;
  }
  function showYtBigPlay(msg) {
    const btn = document.getElementById('player-bigplay');
    if (!btn) return;
    btn.hidden = false;
    if (msg) ytShowError(msg);
  }
  function hideYtBigPlay() {
    const btn = document.getElementById('player-bigplay');
    if (btn) btn.hidden = true;
  }
  // Play after the manifest arrives. On TV browsers the tap that
  // opened the player is long gone by then (10-60s of relay racing),
  // so unmuted play() is often rejected — and the old code swallowed
  // the rejection, leaving a paused video with no message while the
  // first fragment had already loaded. A rejection now shows a big
  // play button: one real tap starts playback.
  function tryYtPlay(video) {
    let p = null;
    try { p = video.play(); } catch (_) { p = null; }
    if (p && typeof p.catch === 'function') {
      p.catch(() => {
        showYtBigPlay('پخش خودکار مسدود شد — دکمهٔ پخش را بزنید');
      });
    }
  }

  // YouTube's own player (iframe embed): bypasses the whole
  // relay/manifest/hls.js chain. It only works when this network can
  // reach youtube.com directly — see the direct probe in the YouTube
  // section («دسترسی مستقیم به یوتیوب»).
  function ytEmbedUrl(videoId) {
    return `https://www.youtube.com/embed/${encodeURIComponent(videoId)}?autoplay=1&rel=0&playsinline=1`;
  }
  function updateYtModeBtn() {
    const btn = document.getElementById('ctrl-yt-mode');
    if (!btn) return;
    btn.hidden = state.playerMode !== 'yt';
    btn.textContent = state.ytPlayerKind === 'embed' ? 'پخش با رله' : 'پلیر یوتیوب';
  }
  function unmountYtEmbed() {
    const host = document.getElementById('yt-embed-host');
    const frame = document.getElementById('yt-embed-frame');
    if (frame) frame.removeAttribute('src');
    if (host) host.hidden = true;
    const stage = document.getElementById('player-stage');
    if (stage) stage.classList.remove('is-embed');
  }
  function mountYtEmbed(video) {
    destroyHlsInstance();
    state.ytLoadGen++; // cancel any in-flight HLS load
    const vEl = document.getElementById('noir-video');
    vEl.pause();
    vEl.removeAttribute('src');
    vEl.load();
    setPlayerStatus(false, '', false, false);
    hideYtBigPlay();
    ytHideError();
    const frame = document.getElementById('yt-embed-frame');
    const host = document.getElementById('yt-embed-host');
    frame.src = ytEmbedUrl(video.videoId);
    host.hidden = false;
    document.getElementById('player-stage').classList.add('is-embed');
    document.getElementById('player-title').textContent = video.title || 'ویدیوی یوتیوب';
    document.getElementById('player-subtitle').textContent = `${video.channel || 'یوتیوب'} • پلیر یوتیوب`;
    document.getElementById('ctrl-relay').hidden = true;
    document.getElementById('ctrl-quality').hidden = true;
    document.getElementById('ctrl-speed').hidden = true;
    document.getElementById('player-progress-wrap').hidden = true;
    updateYtModeBtn();
    showPlayerControls();
  }
  function setYtPlayerKind(kind) {
    if (state.playerMode !== 'yt' || !state.playerItem) return;
    if (kind === state.ytPlayerKind) return;
    // The direct probe decides whether the embed can work at all:
    // when it says youtube.com is unreachable, mounting the iframe
    // only shows a blank frame. Say so instead of mounting a doomed
    // embed — and keep the relay playback that is already running.
    // When the probe never ran (null) the embed is still worth trying.
    if (kind === 'embed' && state.ytDirect && state.ytDirect.ok === false) {
      showToast('یوتیوب مستقیم در دسترس نیست — فقط پخش با رله');
      return;
    }
    state.ytPlayerKind = kind;
    if (kind === 'embed') mountYtEmbed(state.playerItem);
    else {
      unmountYtEmbed();
      updateYtModeBtn();
      openYtPlayer(state.playerItem);
    }
  }

  async function openYtPlayer(video) {
    state.playerMode = 'yt';
    state.playerItem = video;
    state.playerMini = false;
    state.playerRateIdx = 2;
    state.ytPlayerManifest = '';

    destroyHlsInstance();
    const overlay = document.getElementById('video-player-overlay');
    overlay.classList.remove('is-mini');
    overlay.hidden = false;
    document.body.style.overflow = 'hidden';

    document.getElementById('player-title').textContent = video.title || 'ویدیوی یوتیوب';
    document.getElementById('player-subtitle').textContent = video.channel || 'یوتیوب';
    document.getElementById('player-live-badge').hidden = !video.isLive;
    document.getElementById('player-progress-wrap').hidden = false;
    document.getElementById('ctrl-speed').hidden = false;
    document.getElementById('ctrl-speed').textContent = '۱×';
    document.getElementById('ctrl-source').hidden = true;
    document.getElementById('ctrl-quality').hidden = true;
    const relayBtn = document.getElementById('ctrl-relay');
    relayBtn.hidden = false;
    relayBtn.textContent = ytRelayBtnLabel();
    closePlayerMenu();
    document.getElementById('ctrl-prev-ch').hidden = true;
    document.getElementById('ctrl-next-ch').hidden = true;
    updatePlayerFavBtn();

    const vEl = document.getElementById('noir-video');
    vEl.playbackRate = 1;
    vEl.pause();
    vEl.removeAttribute('src');
    vEl.load();

    ytHideError();
    hideYtBigPlay();
    updateYtModeBtn();
    // Make sure the direct-YouTube probe has run, so the «پلیر یوتیوب»
    // button knows whether the embed can work (on a deep link the
    // YouTube section — which runs the probe — was never visited).
    if (!state.ytDirect && !ytDirectProbeInFlight) {
      ytDirectProbeInFlight = true;
      probeYtDirect().finally(() => { ytDirectProbeInFlight = false; });
    }
    if (state.ytPlayerKind === 'embed') {
      mountYtEmbed(video);
      return;
    }

    setPlayerStatus(true, 'در حال گرفتن لینک پخش از طریق رله...', false, false);
    showPlayerControls();
    await loadYtPlayer(video, 0);
  }

  // Race the relays for one /yt/player call; null when none answers.
  // With a pinned relay only that relay is tried.
  async function raceYtPlayer(video, startRelayIdx) {
    const relays = ytRelays();
    const pinned = ytSelectedRelay();
    const jobs = [];
    const from = pinned >= 0 ? pinned : startRelayIdx;
    const to = pinned >= 0 ? pinned + 1 : relays.length;
    // Try the last-known-good relay first: Promise.any returns the
    // first success, so job order only breaks exact ties — but the
    // sticky relay is the proven segment-deliverer, and it costs
    // nothing to list it first. The others still race in parallel
    // as fallback. A pinned relay overrides the sticky one.
    const sticky = pinned >= 0 ? -1 : ytLastWorkingRelay();
    const order = [];
    if (sticky >= from && sticky < to) order.push(sticky);
    for (let i = from; i < to; i++) if (i !== sticky) order.push(i);
    for (const i of order) {
      jobs.push((async () => {
        try {
          const data = await ytFetchFrom(i, `/yt/player?videoId=${encodeURIComponent(video.videoId)}`, { timeoutMs: 25000 });
          if (!data.hlsManifestUrl) {
            // The relay answers player failures as 200 + {error, reason}
            // (a 5xx from the origin is replaced by Cloudflare's generic
            // HTML 502 page on the Node relays, so the reason rides on
            // 200). Keep it for the Persian message instead of the
            // generic 'no hls manifest' below.
            if (data && data.error) state.ytLastPlayerError = String(data.reason || data.error);
            throw new Error('no hls manifest');
          }
          return { data, relayIdx: i };
        } catch (e) {
          // Keep the relay's own reason (recorded above) instead of the
          // generic 'no hls manifest' — but a network/HTTP failure has
          // no reason of its own, so record that message instead.
          const msg = String((e && e.message) || e);
          if (msg !== 'no hls manifest') state.ytLastPlayerError = msg;
          throw e;
        }
      })());
    }
    try {
      return await Promise.any(jobs);
    } catch (_) {
      return null;
    }
  }

  /* «توقف» button shown while a YouTube retry loop is running: it
     cancels the loop and shows the normal failure message, so Babak
     is never stuck watching a spinner with no way out. */
  function setYtStopBtn(visible) {
    const btn = document.getElementById('player-stop-btn');
    if (btn) btn.hidden = !visible;
  }
  function stopYtRetries() {
    if (state.playerMode !== 'yt') return;
    state.ytRetryStop = true;
    state.ytLoadGen++; // cancel the in-flight load (the loop bails on the gen check)
    destroyHlsInstance();
    const vEl = document.getElementById('noir-video');
    vEl.pause();
    vEl.removeAttribute('src');
    vEl.load();
    setYtStopBtn(false);
    setPlayerStatus(false, 'تلاش برای پخش متوقف شد.', true, false);
  }

  // Turn a relay /yt/player failure ("relay 1 HTTP 502: {"error":"video
  // not playable","reason":"..."...}") into a short Persian reason for
  // the final failure message, so a genuinely unplayable video does not
  // look like "the relays didn't answer".
  function ytPlayerErrorFa(raw) {
    if (!raw) return '';
    const m = raw.match(/"reason"\s*:\s*"([^"]*)"/) || raw.match(/"error"\s*:\s*"([^"]*)"/);
    const reason = m ? m[1] : raw;
    if (/This video is unavailable/i.test(reason)) return 'این ویدیو در دسترس نیست';
    if (/player timeout/i.test(reason)) return 'رله‌ها به‌موقع جواب ندادند';
    if (/Precondition check failed|innertube player HTTP 4/i.test(reason)) return 'یوتیوب درخواست را رد کرد';
    if (/video not playable/i.test(reason)) return 'این ویدیو قابل پخش نیست';
    return '';
  }

  async function loadYtPlayer(video, startRelayIdx) {
    // Generation guard: a newer load (relay switch, quick re-open)
    // makes the in-flight loop bail out instead of hijacking it.
    const gen = ++state.ytLoadGen;
    state.ytRetryStop = false;
    state.ytLastPlayerError = '';
    // The manifest fetch from a relay is flaky (googlevideo is slow
    // from datacenter IPs: 10-30s, sometimes never), and each attempt
    // is a fresh draw — Babak saw more videos play on a later try
    // than on the first. So a manifest that never loads is retried
    // with a FRESH one, up to 6 rounds, stopping at the first
    // fragment. 6 is the cap: a video that is blocked (age/region
    // restriction, removed) never plays no matter the retries, and
    // every round burns relay quota (Cloudflare free: 100k req/day).
    setYtStopBtn(true);
    for (let round = 0; round < 6; round++) {
      if (state.playerMode !== 'yt' || gen !== state.ytLoadGen || state.ytRetryStop) { setYtStopBtn(false); return; }
      if (round > 0) setPlayerStatus(true, `در حال تلاش دوباره… تلاش ${toFaDigits(round + 1)} از ۶`, false, false);
      const picked = await raceYtPlayer(video, startRelayIdx);
      if (state.playerMode !== 'yt' || gen !== state.ytLoadGen || state.ytRetryStop) { setYtStopBtn(false); return; }
      // A failed /yt/player race (all relays) is retried like any other
      // failure — it used to `break` here, so a fast relay failure
      // showed the error instantly with no visible retry at all.
      if (!picked) continue;
      const { data, relayIdx } = picked;
      state.ytPlayerRelay = relayIdx;
      state.playerItem = { ...video, title: data.title || video.title, channel: data.author || video.channel };
      document.getElementById('player-title').textContent = state.playerItem.title;
      document.getElementById('player-subtitle').textContent =
        `${state.playerItem.channel || 'یوتیوب'} • رله ${toFaDigits(relayIdx + 1)}`;
      state.ytPlayerManifest = data.hlsManifestUrl;
      const ok = await loadYtHls(data.hlsManifestUrl, relayIdx);
      if (gen !== state.ytLoadGen || state.ytRetryStop) { setYtStopBtn(false); return; }
      if (ok) { setYtStopBtn(false); return; }
      if (state.playerMode !== 'yt') { setYtStopBtn(false); return; }
      if (round < 5) setPlayerStatus(true, `رلهٔ ${ytRelayLabel(relayIdx)} جواب نداد — در حال تلاش دوباره… تلاش ${toFaDigits(round + 2)} از ۶`, false, false);
    }
    setYtStopBtn(false);
    if (state.playerMode !== 'yt' || state.ytRetryStop) return;
    const pinned = ytSelectedRelay();
    const reasonFa = ytPlayerErrorFa(state.ytLastPlayerError || '');
    let msg;
    if (reasonFa) msg = `پخش این ویدیو ممکن نشد — ${reasonFa}.`;
    else if (pinned >= 0) msg = `پخش این ویدیو ممکن نشد — رلهٔ ${ytRelayLabel(pinned)} جواب نداد. رلهٔ دیگری انتخاب کنید یا به «خودکار» برگردید.`;
    else msg = 'پخش این ویدیو ممکن نشد — رله‌ها جواب ندادند. دوباره امتحان کنید.';
    setPlayerStatus(false, msg, true, false);
  }

  // Playlist URLs hls.js will ask for after the master manifest: every
  // variant playlist plus the audio renditions, as absolute URLs
  // resolved against the manifest's own (relay) URL. The relay caches
  // rewritten playlists for 60s, so fetching them now — in parallel,
  // through the winning relay — makes the level loads instant instead
  // of 10-22s cold each (measured 2026-12-08).
  function ytManifestPlaylistUrls(manifestText, manifestPlayUrl) {
    const urls = [];
    const lines = manifestText.split(/\r?\n/);
    for (let i = 0; i < lines.length; i++) {
      const line = lines[i].trim();
      if (!line) continue;
      if (line.startsWith('#EXT-X-STREAM-INF')) {
        const next = (lines[i + 1] || '').trim();
        if (next && !next.startsWith('#')) urls.push(next);
      } else if (line.startsWith('#EXT-X-MEDIA') && line.includes('TYPE=AUDIO')) {
        const m = line.match(/URI="([^"]+)"/);
        if (m) urls.push(m[1]);
      }
    }
    const abs = [];
    for (const u of urls) {
      try { abs.push(new URL(u, manifestPlayUrl).href); } catch (_) { /* skip bad URIs */ }
    }
    return [...new Set(abs)];
  }

  // Loads one YouTube manifest through the relays. Resolves true once
  // the first video fragment actually loads (playback can start),
  // false when every relay failed for this manifest — so the caller
  // can retry with a fresh manifest instead of giving up. (Resolving
  // on MANIFEST_PARSED was wrong: the level playlist and the first
  // fragment still had to load, and their failures were orphaned
  // after the caller had already returned.)
  async function loadYtHls(manifestUrl, relayIdx, tried = null) {
    if (state.playerMode !== 'yt' || !state.playerItem) return false;
    const video = document.getElementById('noir-video');
    const triedSet = tried || new Set();
    // The manifest fetch itself can take 10-30s from a relay
    // (googlevideo is slow from datacenter IPs), so race the relays
    // for it first: the winner's manifest is already cached in that
    // relay, and hls.js then loads it instantly. Relays already tried
    // for this manifest are excluded, so a failed relay is never
    // re-raced. If no relay answers in time, fall back to the
    // /yt/player winner.
    // Pinned relay: race only that one — exclude every other relay.
    const pinned = ytSelectedRelay();
    const raceExclude = new Set(triedSet);
    if (pinned >= 0) {
      ytRelays().forEach((_, i) => { if (i !== pinned) raceExclude.add(i); });
    }
    // Prefer the relay that last delivered a fragment: it is proven
    // at segments, while the manifest race can pick a relay that is
    // fast at the manifest but stalls at segments. Try it alone
    // first (20s — a healthy manifest fetch takes 11-15s); if it
    // does not answer, fall through to the full race below.
    let raced = null;
    const sticky = pinned >= 0 ? -1 : ytLastWorkingRelay();
    if (sticky >= 0 && !raceExclude.has(sticky)) {
      const stickyUrl = relayUrlFor(manifestUrl, sticky);
      if (stickyUrl) {
        try {
          const sres = await fetch(stickyUrl, { signal: AbortSignal.timeout(20000) });
          if (sres.ok) {
            const stext = await sres.text();
            if (stext.trimStart().startsWith('#EXTM3U')) raced = { idx: sticky, url: stickyUrl };
          }
        } catch (_) { /* fall through to the race */ }
      }
    }
    if (state.playerMode !== 'yt' || !state.playerItem || state.ytRetryStop) return false;
    if (!raced) raced = await raceRelaysFor(manifestUrl, 40000, raceExclude);
    if (state.playerMode !== 'yt' || !state.playerItem || state.ytRetryStop) return false;
    let useRelayIdx = relayIdx;
    let usePlayUrl = relayUrlFor(manifestUrl, relayIdx);
    if (raced) {
      useRelayIdx = raced.idx;
      usePlayUrl = raced.url;
    }
    if (!usePlayUrl) {
      setPlayerStatus(false, 'رله‌ای برای پخش در دسترس نیست.', true, false);
      return false;
    }
    triedSet.add(useRelayIdx);
    setPlayerStatus(true, `در حال اتصال از طریق رله ${toFaDigits(useRelayIdx + 1)}...`, false, false);
    destroyHlsInstance();
    video.pause();
    video.removeAttribute('src');
    video.load();

    // Warm the relay's playlist cache before hls.js starts: the master
    // manifest is already cached (the race fetched it), but the variant
    // + audio playlists hls.js asks for next are cold — 10-22s each
    // from googlevideo (measured 2026-12-08). Fetching them all in
    // parallel now makes the level loads instant. Failures here are
    // harmless: the level loads still work, just slower.
    try {
      const mres = await fetch(usePlayUrl, { signal: AbortSignal.timeout(15000) });
      if (mres.ok) {
        const masterText = await mres.text();
        if (masterText.trimStart().startsWith('#EXTM3U')) {
          const warmUrls = ytManifestPlaylistUrls(masterText, usePlayUrl);
          if (warmUrls.length) {
            setPlayerStatus(true, `در حال آماده‌سازی پخش از رله ${toFaDigits(useRelayIdx + 1)}...`, false, false);
            await Promise.allSettled(warmUrls.map((u) =>
              fetch(u, { signal: AbortSignal.timeout(30000) })
                .then((r) => r.text()).catch(() => null)));
          }
        }
      }
    } catch (_) { /* cold level loads still work */ }
    if (state.playerMode !== 'yt' || !state.playerItem || state.ytRetryStop) return false;

    let settled = false;
    let resolveDone;
    const donePromise = new Promise((resolve) => { resolveDone = resolve; });
    // Safety net: never leave the caller waiting forever on a silent
    // stall. It is armed AFTER the manifest race + playlist warm-up
    // (those already take up to ~70s) and re-armed on every relay
    // retry — the old single 120s timer, armed at entry, could fire
    // before the 3rd relay was ever tried (two 60s level timeouts =
    // 120s), so the round restarted from scratch and the last relay
    // never got its turn in one round.
    let watchdog = null;
    const armWatchdog = (ms) => {
      clearTimeout(watchdog);
      watchdog = setTimeout(() => done(false), ms);
    };
    const done = (ok) => {
      if (settled) return;
      settled = true;
      clearTimeout(watchdog);
      resolveDone(ok);
    };

    const tryNextRelay = () => {
      if (state.playerMode !== 'yt' || !state.playerItem || state.ytRetryStop) { done(false); return; }
      // Pinned relay: no fallback to another relay — the user chose
      // this one; failing loudly beats silently switching.
      if (ytSelectedRelay() >= 0) {
        setPlayerStatus(false, `رلهٔ ${ytRelayLabel(ytSelectedRelay())} جواب نداد. رلهٔ دیگری انتخاب کنید یا به «خودکار» برگردید.`, true, false);
        done(false);
        return;
      }
      // Prefer the relay that last delivered a fragment — it is the
      // proven segment-deliverer; the lowest untried index may be a
      // relay that is fast at manifests but stalls at segments.
      const stickyNext = ytLastWorkingRelay();
      const next = stickyNext >= 0 && !triedSet.has(stickyNext)
        ? stickyNext
        : ytRelays().findIndex((_, i) => !triedSet.has(i));
      if (next !== -1) {
        showToast('این رله جواب نداد — تلاش با رلهٔ بعدی...');
        armWatchdog(240000);
        loadYtHls(manifestUrl, next, triedSet).then((ok) => done(ok));
      } else {
        setPlayerStatus(false, 'پخش این ویدیو ممکن نشد. دوباره امتحان کنید.', true, false);
        done(false);
      }
    };

    const HlsLib = await ensureLocalHlsJs();
    if (state.playerMode !== 'yt' || !state.playerItem || state.ytRetryStop) { done(false); return donePromise; }

    if (HlsLib && HlsLib.isSupported()) {
      const hls = new HlsLib({
        enableWorker: true,
        lowLatencyMode: false,
        // googlevideo is slow from datacenter IPs: the variant playlist
        // takes 10-22s and a segment up to ~30s (measured 2026-12-08),
        // so the hls.js defaults (30s level, 20s fragment) gave up
        // while the test — which only fetched the manifest — passed.
        manifestLoadingTimeOut: 60000,
        manifestLoadingMaxRetry: 0,
        levelLoadingTimeOut: 60000,
        levelLoadingMaxRetry: 0,
        fragLoadingTimeOut: 60000,
        fragLoadingMaxRetry: 2,
        fragLoadingRetryDelay: 3000,
      });
      state.playerHls = hls;
      hls.loadSource(usePlayUrl);
      hls.attachMedia(video);
      hls.on(HlsLib.Events.MANIFEST_PARSED, () => {
        setPlayerStatus(false, '', false, false);
        refreshQualityLevels(hls);
        video.play().catch(() => {});
      });
      // Playback has only really started once the first fragment
      // loads — resolving here (not on MANIFEST_PARSED) keeps the
      // relay-switch and fresh-manifest retries working for level
      // and fragment failures too. The relay that delivered it is
      // remembered so the next video prefers it (sticky relay).
      let notedWorking = false;
      hls.on(HlsLib.Events.FRAG_LOADED, () => {
        if (state.ytRetryStop) return;
        if (!notedWorking) { notedWorking = true; ytNoteWorkingRelay(useRelayIdx); }
        done(true);
      });
      hls.on(HlsLib.Events.ERROR, (_, data) => {
        if (data && data.fatal) {
          if (state.ytRetryStop) { done(false); return; }
          destroyHlsInstance();
          tryNextRelay();
        }
      });
    } else if (video.canPlayType('application/vnd.apple.mpegurl')) {
      video.src = usePlayUrl;
      video.onerror = () => tryNextRelay();
      video.onloadedmetadata = () => {
        if (state.ytRetryStop) { done(false); return; }
        ytNoteWorkingRelay(useRelayIdx);
        setPlayerStatus(false, '', false, false);
        video.play().catch(() => {});
        done(true);
      };
    } else {
      setPlayerStatus(
        false,
        'مرورگر شما از پخش HLS پشتیبانی نمی‌کند و فایل محلی vendor/hls.min.js یافت نشد.',
        true,
        false,
      );
      done(false);
    }
    return donePromise;
  }

  /* ---------------- Google sign-in (PKCE) + personal feed ---------------- */
  function ytOauthClientId() {
    return (typeof window.NAVAR_YOUTUBE_OAUTH_CLIENT_ID === 'string'
      ? window.NAVAR_YOUTUBE_OAUTH_CLIENT_ID.trim()
      : '');
  }

  function ytRedirectUri() {
    return window.location.origin + '/';
  }

  function ytB64Url(bytes) {
    let bin = '';
    bytes.forEach((b) => { bin += String.fromCharCode(b); });
    return btoa(bin).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
  }

  function ytRandomString(byteLen) {
    const a = new Uint8Array(byteLen);
    crypto.getRandomValues(a);
    return ytB64Url(a);
  }

  function saveYtAuth(auth) {
    state.ytAuth = auth;
    writeStorage(STORAGE_KEYS.ytAuth, auth);
  }

  function ytLogout() {
    saveYtAuth(null);
    state.ytFeed = null;
    showToast('از حساب گوگل خارج شدید');
  }

  async function startYtLogin() {
    const clientId = ytOauthClientId();
    if (!clientId) {
      showToast('ورود با گوگل هنوز تنظیم نشده — شناسهٔ OAuth در config.js خالی است (YOUTUBE-OAUTH-SETUP.md)');
      return;
    }
    if (!window.crypto || !crypto.subtle || !crypto.getRandomValues) {
      showToast('این مرورگر ورود امن گوگل را پشتیبانی نمی‌کند');
      return;
    }
    const verifier = ytRandomString(48);
    const stateToken = ytRandomString(16);
    const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(verifier));
    const challenge = ytB64Url(new Uint8Array(digest));
    try {
      sessionStorage.setItem('noirtv:ytOAuth', JSON.stringify({ verifier, state: stateToken }));
    } catch (_) {
      showToast('ذخیرهٔ موقت ورود ممکن نشد');
      return;
    }
    const params = new URLSearchParams({
      client_id: clientId,
      redirect_uri: ytRedirectUri(),
      response_type: 'code',
      scope: window.NAVAR_YOUTUBE_OAUTH_SCOPE || 'https://www.googleapis.com/auth/youtube.readonly',
      code_challenge: challenge,
      code_challenge_method: 'S256',
      state: stateToken,
      access_type: 'offline',
      prompt: 'consent',
    });
    window.location.href = 'https://accounts.google.com/o/oauth2/v2/auth?' + params.toString();
  }

  async function ytTokenExchange(formParams) {
    const { data } = await ytFetchJson(
      '/yt/api?url=' + encodeURIComponent('https://oauth2.googleapis.com/token'),
      { method: 'POST', form: formParams.toString(), timeoutMs: 20000 },
    );
    return data;
  }

  async function ytAccessToken() {
    const auth = state.ytAuth;
    if (!auth || !auth.accessToken) return null;
    if (auth.expiresAt && Date.now() < auth.expiresAt - 60000) return auth.accessToken;
    if (!auth.refreshToken) return auth.accessToken;
    try {
      const data = await ytTokenExchange(new URLSearchParams({
        client_id: ytOauthClientId(),
        grant_type: 'refresh_token',
        refresh_token: auth.refreshToken,
      }));
      if (!data.access_token) return auth.accessToken;
      const next = {
        ...auth,
        accessToken: data.access_token,
        expiresAt: Date.now() + (Number(data.expires_in || 3600) * 1000),
      };
      saveYtAuth(next);
      return next.accessToken;
    } catch (_) {
      return auth.accessToken;
    }
  }

  async function ytDataApi(targetUrl) {
    const token = await ytAccessToken();
    if (!token) throw new Error('not logged in');
    const { data } = await ytFetchJson(
      '/yt/api?url=' + encodeURIComponent(targetUrl),
      { authToken: token, timeoutMs: 20000 },
    );
    if (data && data.error) throw new Error(data.error.message || 'YouTube API error');
    return data;
  }

  function ytApiVideo(item) {
    const sn = item.snippet || {};
    const thumbs = (sn.thumbnails && (sn.thumbnails.medium || sn.thumbnails.high || sn.thumbnails.default)) || {};
    return {
      videoId: (sn.resourceId && sn.resourceId.videoId) || item.id || '',
      title: sn.title || '',
      channel: sn.channelTitle || sn.videoOwnerChannelTitle || '',
      channelId: sn.channelId || (sn.resourceId && sn.resourceId.channelId) || '',
      thumbnail: thumbs.url || '',
      duration: '',
      views: '',
      published: ytFaDate(sn.publishedAt),
    };
  }

  async function loadYtFeed() {
    if (!state.ytAuth) return;
    state.ytFeedLoading = true;
    if (state.route === 'youtube' && state.ytTab === 'feed') renderCurrentRoute();
    try {
      const subsData = await ytDataApi(
        'https://www.googleapis.com/youtube/v3/subscriptions?part=snippet&mine=true&maxResults=50&order=alphabetical',
      );
      const subs = (subsData.items || []).slice(0, 12);
      const subVideos = [];
      await Promise.all(subs.map(async (sub) => {
        try {
          const chId = sub.snippet.resourceId.channelId;
          const chData = await ytDataApi(
            `https://www.googleapis.com/youtube/v3/channels?part=contentDetails&id=${encodeURIComponent(chId)}`,
          );
          const uploads = chData.items && chData.items[0]
            && chData.items[0].contentDetails
            && chData.items[0].contentDetails.relatedPlaylists
            && chData.items[0].contentDetails.relatedPlaylists.uploads;
          if (!uploads) return;
          const plData = await ytDataApi(
            `https://www.googleapis.com/youtube/v3/playlistItems?part=snippet&playlistId=${encodeURIComponent(uploads)}&maxResults=2`,
          );
          (plData.items || []).forEach((it) => {
            const v = ytApiVideo(it);
            if (v.videoId && v.title !== 'Private video') subVideos.push(v);
          });
        } catch (_) {
          // one channel failing must not break the whole feed
        }
      }));
      subVideos.sort((a, b) => String(b.published || '').localeCompare(String(a.published || '')));

      const mineData = await ytDataApi(
        'https://www.googleapis.com/youtube/v3/channels?part=contentDetails&mine=true',
      );
      const related = (mineData.items && mineData.items[0] && mineData.items[0].contentDetails
        && mineData.items[0].contentDetails.relatedPlaylists) || {};
      const liked = [];
      const watchLater = [];
      if (related.likes) {
        try {
          const d = await ytDataApi(
            `https://www.googleapis.com/youtube/v3/playlistItems?part=snippet&playlistId=${encodeURIComponent(related.likes)}&maxResults=12`,
          );
          (d.items || []).forEach((it) => {
            const v = ytApiVideo(it);
            if (v.videoId && v.title !== 'Private video') liked.push(v);
          });
        } catch (_) {}
      }
      if (related.watchLater) {
        try {
          const d = await ytDataApi(
            `https://www.googleapis.com/youtube/v3/playlistItems?part=snippet&playlistId=${encodeURIComponent(related.watchLater)}&maxResults=12`,
          );
          (d.items || []).forEach((it) => {
            const v = ytApiVideo(it);
            if (v.videoId && v.title !== 'Private video') watchLater.push(v);
          });
        } catch (_) {}
      }
      state.ytFeed = { subs: subVideos.slice(0, 24), liked, watchLater };
    } catch (e) {
      showToast('گرفتن فید شخصی ممکن نشد — ' + (e && e.message ? e.message : 'خطا'));
      state.ytFeed = { subs: [], liked: [], watchLater: [] };
    } finally {
      state.ytFeedLoading = false;
      if (state.route === 'youtube' && state.ytTab === 'feed') renderCurrentRoute();
    }
  }

  // Runs once at startup: completes a Google sign-in that redirected back
  // to the site with ?code=...&state=... Returns true when a login finished.
  async function handleYtOAuthCallback() {
    const params = new URLSearchParams(window.location.search);
    const code = params.get('code');
    if (!code) return false;
    const returnedState = params.get('state');
    let saved = null;
    try {
      saved = JSON.parse(sessionStorage.getItem('noirtv:ytOAuth') || 'null');
    } catch (_) {
      saved = null;
    }
    // Clean the URL in any case — the code must never stay in the address bar.
    window.history.replaceState({}, '', window.location.pathname);
    if (!saved || !saved.verifier || saved.state !== returnedState) {
      showToast('بازگشت از گوگل نامعتبر بود — لطفاً دوباره وارد شوید');
      return false;
    }
    try {
      const data = await ytTokenExchange(new URLSearchParams({
        code,
        client_id: ytOauthClientId(),
        redirect_uri: ytRedirectUri(),
        grant_type: 'authorization_code',
        code_verifier: saved.verifier,
      }));
      if (!data.access_token) throw new Error('no access token');
      const auth = {
        accessToken: data.access_token,
        refreshToken: data.refresh_token || null,
        expiresAt: Date.now() + (Number(data.expires_in || 3600) * 1000),
        channelTitle: '',
      };
      saveYtAuth(auth);
      try {
        const me = await ytDataApi(
          'https://www.googleapis.com/youtube/v3/channels?part=snippet&mine=true',
        );
        const title = me.items && me.items[0] && me.items[0].snippet && me.items[0].snippet.title;
        if (title) {
          auth.channelTitle = title;
          saveYtAuth(auth);
        }
      } catch (_) {
        // channel name is nice-to-have; login still worked
      }
      showToast(auth.channelTitle ? `وارد یوتیوب شدید: ${auth.channelTitle}` : 'ورود به یوتیوب انجام شد');
      try { sessionStorage.removeItem('noirtv:ytOAuth'); } catch (_) {}
      return true;
    } catch (e) {
      showToast('ورود به گوگل ناموفق بود — دوباره امتحان کنید');
      return false;
    }
  }

  /* ------------------------------------------------------------------------
     MOVIE / SERIES DETAIL MODAL & EMBEDDED PLAYERS (FrameX / ThugTV)
     ------------------------------------------------------------------------ */
  function getEmbedUrl(source, item, season, episode) {
    const tmdbId = getTmdbId(item);
    const type = getMediaType(item);
    const sources = window.NAVAR_STREAM_SOURCES || {};
    const framexBase = (sources.framex || 'https://framextv.cc/embed').replace(/\/+$/, '');
    const thugBase = (sources.thugtv || 'https://embed.thugtv.st').replace(/\/+$/, '');

    if (source === 'thugtv') {
      return type === 'tv'
        ? `${thugBase}/tv/${tmdbId}/${season}/${episode}`
        : `${thugBase}/movie/${tmdbId}`;
    }
    return type === 'tv'
      ? `${framexBase}/${tmdbId}/${season}/${episode}`
      : `${framexBase}/${tmdbId}`;
  }

  function openDetailModal(item, opts = {}) {
    // Merge with local item if available
    const fullItem = state.moviesById.get(item.id) || item;
    state.detailItem = fullItem;
    state.detailSource = 'framex';
    state.detailSeason = opts.season || 1;
    state.detailEpisode = opts.episode || 1;
    state.detailSeasonsData = null;
    state.detailEmbedActive = false;

    const modal = document.getElementById('detail-modal');
    const surface = document.getElementById('detail-surface');
    surface.classList.remove('is-theater');

    const type = getMediaType(fullItem);
    const title = getMediaTitle(fullItem);
    const tmdbId = getTmdbId(fullItem);

    document.getElementById('detail-type-badge').textContent = type === 'tv' ? 'سریال' : 'فیلم';
    document.getElementById('detail-title').textContent = title;
    document.getElementById('detail-orig-title').textContent =
      fullItem.title && fullItem.title !== title ? fullItem.title : '';

    // Poster (strictly local or initial tile)
    const posterWrap = document.getElementById('detail-poster-wrap');
    posterWrap.innerHTML = '';
    posterWrap.appendChild(createMediaImage(getLocalPoster(fullItem), title, false));

    // Facts
    const facts = [];
    if (fullItem.year) facts.push(`سال ${toFaDigits(fullItem.year)}`);
    const r = formatRating(fullItem.rating);
    if (r) facts.push(`★ ${r}`);
    if (fullItem.runtime > 0) facts.push(`${toFaDigits(fullItem.runtime)} دقیقه`);
    document.getElementById('detail-facts').textContent = facts.join('  •  ');

    // Genres
    const genresEl = document.getElementById('detail-genres');
    genresEl.innerHTML = '';
    (fullItem.genres || []).forEach((g) => {
      const pill = document.createElement('span');
      pill.className = 'genre-pill';
      pill.textContent = g;
      genresEl.appendChild(pill);
    });

    // Synopsis & Director
    const synEl = document.getElementById('detail-synopsis');
    const syn = getMediaSynopsis(fullItem);
    synEl.textContent = syn || 'خلاصه‌ای برای این عنوان ثبت نشده است.';

    const dirEl = document.getElementById('detail-director');
    dirEl.textContent = fullItem.directorFa ? `کارگردان: ${fullItem.directorFa}` : '';

    // Favorite Button
    updateDetailFavButton();

    // Trailer & TMDB text link (text only, zero external images)
    const trailerLink = document.getElementById('detail-trailer-link');
    if (fullItem.trailer) {
      trailerLink.href = fullItem.trailer;
      trailerLink.hidden = false;
    } else {
      trailerLink.hidden = true;
    }
    const tmdbLink = document.getElementById('detail-tmdb-link');
    tmdbLink.href = `https://www.themoviedb.org/${type}/${tmdbId}`;

    // Season & Episode Bar
    const epBar = document.getElementById('episode-bar');
    if (type === 'tv') {
      epBar.hidden = false;
      populateSeasonEpisodeSelects(10, 24);
    } else {
      epBar.hidden = true;
    }

    // Reset embed host
    clearDetailEmbed();
    state.directFiles = [];
    state.directSeasons = [];
    state.directExternals = [];
    state.directFile = null;
    renderDirectSources();
    updateDetailSourceUI();

    modal.hidden = false;
    document.body.style.overflow = 'hidden';

    // Update URL deep link silently
    try {
      const url = new URL(window.location.href);
      url.searchParams.set('watch', fullItem.id);
      url.searchParams.delete('tv');
      window.history.replaceState(null, '', url.toString());
    } catch (_) {}

    if (opts.autoPlay) {
      mountDetailEmbed();
    } else {
      setTimeout(() => document.getElementById('embed-start-btn').focus(), 40);
    }

    // Fetch fresh synopsis / seasons from live API if online
    enrichDetailFromLiveApi(fullItem);
    loadDetailDirect(fullItem);
  }

  async function enrichDetailFromLiveApi(item) {
    const tmdbId = getTmdbId(item);
    const type = getMediaType(item);
    if (!tmdbId) return;
    const live = await fetchLiveApi(`/${type}/${tmdbId}?language=fa-IR`, 3500);
    if (!live || !state.detailItem || state.detailItem.id !== item.id) return;

    if (live.overview && (!item.synopsis || item.synopsis.length < 15)) {
      document.getElementById('detail-synopsis').textContent = live.overview;
    }
    if (type === 'tv' && Array.isArray(live.seasons) && live.seasons.length) {
      const validSeasons = live.seasons.filter((s) => s.season_number > 0);
      if (validSeasons.length) {
        state.detailSeasonsData = validSeasons;
        populateSeasonEpisodeSelects(validSeasons.length, validSeasons[0].episode_count || 20);
      }
    }
  }

  /* ------------------------------------------------------------------------
     DIRECT PLAYBACK SOURCES («پخش مستقیم») — added 2026-12-09 (18 Azar),
     download section converted to in-player playback 2026-12-09.
     Three catalogue sources (the same three the mini app uses, see
     tgcloud/endpoints/media.js — the matching rules here mirror it):
       Filmju (filmju) — POST, no key; http-only + no CORS, so it ONLY
         goes through the relays' /fetch route (never direct).
       Donya-ye Serial (donya) — GET, no key; direct browser fetch
         (CORS reflects the origin), relay as fallback.
       Next Movie (nextmovie) — guest token minted at runtime (never
         stored), direct fetch with relay fallback. Its search answers
         with a junk fallback when a title is absent, so a hit is only
         trusted with the same title + year guard as the other sources.
     Their files play in the modal's own <video> as extra servers next
     to FrameX / ThugTV: mp4 plays natively, HLS goes through hls.js
     (manifest via a relay's /fetch, for CORS), mkv is tried natively
     only when the browser claims it can play it, otherwise the file
     opens in a new tab. A source that fails or finds nothing adds no
     button; when no source finds anything nothing is shown (quiet
     failure, like the rest of the site). Filmju links are signed and
     expire within about a day, so they are fetched on demand and
     cached only 30 minutes.
     ------------------------------------------------------------------------ */
  const DL_TTL_MS = 30 * 60 * 1000;
  const DL_SOURCE_TIMEOUT_MS = 25000;
  const dlCache = new Map(); // item id -> { at, results }
  let dlGen = 0;

  const FJ_BASE = 'http://downloadfilesdirectlinktest.ir/app/wiinnap/vv1';
  const FJ_BODY =
    'body=1024x720&font_size=Fdkcdosd54ds12sdiicdsj74212E&apname=Fj&user_name=&token=&langueg=fa';
  const DY_BASE = 'https://donya-api.top';
  const NM_BASE = 'https://mihan-cdn.com/api/';
  const DL_LABELS = { filmju: 'فیلمجو', donya: 'دنیای سریال', nextmovie: 'نکست‌مووی', ccloud: 'CCloud', film2movie: 'film2movie', film2media: 'Film2Media', filmdoon: 'فیلم‌دون', kiwi: 'کیوی' };
  /* Sources whose file hosts only answer Iranian networks (verified
     2026-12-13: CCloud file hosts refuse non-Iran egress). Selecting
     one shows the «turn your VPN off» popup once per session. */
  const DL_IRAN_ONLY = { ccloud: true, film2movie: true, film2media: true, filmdoon: true, kiwi: true };
  let iranAck = false;
  try { iranAck = sessionStorage.getItem('noir-iran-ack') === '1'; } catch (_) {}

  /* «پخش از ایران» popup: shown BEFORE an Iran-only source plays, so
     the reader can drop the VPN first instead of staring at a dead
     player. D-pad friendly: focus lands on confirm, Escape/Back
     cancels, focus returns to the button that opened it. */
  function confirmIranPlay() {
    if (iranAck) return Promise.resolve(true);
    return new Promise((resolve) => {
      const prevFocus = document.activeElement;
      const overlay = document.createElement('div');
      overlay.className = 'iran-popup-overlay';
      overlay.innerHTML =
        '<div class="iran-popup" role="dialog" aria-modal="true">' +
        '<p class="iran-popup-text">این سورس فقط با اینترنت ایران پخش می‌شه. اگه فیلترشکنت روشنه، خاموشش کن و بعد ادامه بده.</p>' +
        '<div class="iran-popup-actions">' +
        '<button type="button" class="iran-popup-ok">خاموش کردم، پخش کن</button>' +
        '<button type="button" class="iran-popup-cancel">انصراف</button>' +
        '</div></div>';
      document.body.appendChild(overlay);
      const okBtn = overlay.querySelector('.iran-popup-ok');
      const cancelBtn = overlay.querySelector('.iran-popup-cancel');
      const done = (v) => {
        overlay.remove();
        document.removeEventListener('keydown', onKey, true);
        if (v) {
          iranAck = true;
          try { sessionStorage.setItem('noir-iran-ack', '1'); } catch (_) {}
        }
        if (prevFocus && prevFocus.focus) prevFocus.focus();
        resolve(v);
      };
      const onKey = (e) => {
        if (e.key === 'Escape' || e.key === 'Backspace' || e.keyCode === 461 || e.keyCode === 10009) {
          e.preventDefault(); e.stopPropagation(); done(false);
        }
        if (e.key === 'ArrowLeft' || e.key === 'ArrowRight') {
          e.preventDefault();
          (document.activeElement === okBtn ? cancelBtn : okBtn).focus();
        }
      };
      document.addEventListener('keydown', onKey, true);
      okBtn.addEventListener('click', () => done(true));
      cancelBtn.addEventListener('click', () => done(false));
      overlay.addEventListener('click', (e) => { if (e.target === overlay) done(false); });
      okBtn.focus();
    });
  }

  /* Normalise a title for matching: lower-case, Persian/Arabic digits
     unified, everything but letters/digits dropped. «جان ویک ۴» is
     «جان ویک 4» — without this the fuzzy tier never fires on digits. */
  function dlNorm(s) {
    return String(s || '')
      .toLowerCase()
      .replace(/[۰-۹]/g, (d) => '۰۱۲۳۴۵۶۷۸۹'.indexOf(d))
      .replace(/[٠-٩]/g, (d) => '٠١٢٣٤٥٦٧٨٩'.indexOf(d))
      .replace(/[^a-z0-9\u0600-\u06FF]+/g, ' ')
      .trim();
  }

  /* Fuzzy title similarity (Levenshtein + token Dice), ported from the
     mini app's lib/titleMatch.js — same 0.8 bar, same year guard. */
  function dlLevenshtein(a, b) {
    if (a === b) return 0;
    if (!a.length) return b.length;
    if (!b.length) return a.length;
    let prev = Array.from({ length: b.length + 1 }, (_, i) => i);
    for (let i = 1; i <= a.length; i++) {
      const cur = [i];
      for (let j = 1; j <= b.length; j++) {
        cur[j] = Math.min(prev[j] + 1, cur[j - 1] + 1, prev[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
      }
      prev = cur;
    }
    return prev[b.length];
  }
  function dlTokenDice(a, b) {
    const setA = new Set(dlNorm(a).split(' ').filter(Boolean));
    const setB = new Set(dlNorm(b).split(' ').filter(Boolean));
    if (!setA.size || !setB.size) return 0;
    let shared = 0;
    for (const w of setA) if (setB.has(w)) shared += 1;
    return (2 * shared) / (setA.size + setB.size);
  }
  function dlTitleSimilarity(a, b) {
    const A = dlNorm(a);
    const B = dlNorm(b);
    if (!A || !B) return 0;
    if (A === B) return 1;
    const edit = 1 - dlLevenshtein(A, B) / Math.max(A.length, B.length);
    return Math.max(dlTokenDice(A, B), edit);
  }

  /* «1080 دوبله پارسی» -> { q: '1080', dubbed: true } */
  function dlQuality(raw) {
    const s = String(raw || '').trim();
    const dubbed = /دوبله/.test(s);
    const subbed = /زیرنویس/.test(s);
    const m = s.match(/(\d{3,4})/);
    return { q: m ? m[1] : '', dubbed, subbed };
  }
  function dlKind(url) {
    const m = String(url).match(/\.(mkv|mp4|webm|m4v|avi|ts)(?:$|\?)/i);
    return m ? m[1].toLowerCase() : '';
  }
  function dlRes(url) {
    const m = String(url).match(/(\d{3,4})p(?:\b|\.)/i);
    return m ? m[1] : '';
  }

  function dlFiles(sources, limit = 12) {
    return (Array.isArray(sources) ? sources : [])
      .filter((s) => s && typeof s.url === 'string' && /^https?:\/\//i.test(s.url))
      .filter((s) => !/تیزر|تریلر|پشت صحنه/.test(String(s.quality || '')))
      .slice(0, limit)
      .map((s) => {
        const q = dlQuality(s.quality);
        return {
          q: q.q || dlRes(s.url),
          dubbed: q.dubbed || /dubbed|doble|دوبله/i.test(s.url),
          subbed: q.subbed,
          kind: String(s.type || '').toLowerCase() || dlKind(s.url),
          url: s.url,
          // Donya's series files quote the size in raw bytes
          // («1097121040»); a bare byte count is shown as GB/MB.
          size: dlHumanSize(s.size),
        };
      });
  }

  /* «1097121040» -> «1.02 GB»; anything already human («2.70 GB»,
     «636 مگابایت») passes through untouched. */
  function dlHumanSize(raw) {
    const s = String(raw || '').trim().slice(0, 40);
    if (!/^\d+$/.test(s)) return s;
    const n = Number(s);
    if (!Number.isFinite(n) || n <= 0) return s;
    if (n >= 1e9) return (n / 1e9).toFixed(2).replace(/\.?0+$/, '') + ' GB';
    if (n >= 1e6) return (n / 1e6).toFixed(0) + ' MB';
    if (n >= 1e3) return (n / 1e3).toFixed(0) + ' KB';
    return n + ' B';
  }

  function dlTagFiles(files, source) {
    return (Array.isArray(files) ? files : []).map((f) => ({ ...f, source }));
  }
  function dlTagSeasons(seasons, source) {
    return (Array.isArray(seasons) ? seasons : []).map((s) => ({
      ...s,
      episodes: (s.episodes || []).map((e) => ({ ...e, files: dlTagFiles(e.files, source) })),
    }));
  }

  /**
   * The best hit, and every other hit that is the same title.
   * A near-match is not enough: a hit needs the exact title, and the
   * year has to agree unless we have no year to compare. Third tier:
   * a fuzzy score >= 0.8 may rescue a title («John Wick 4» vs
   * «John Wick: Chapter 4»), but only with the year agreeing within 1.
   * The score alone never accepts a title; the year rule keeps
   * remakes out.
   */
  function dlPickGroup(hits, ctx) {
    const want = ctx.type === 'tv' ? 'serie' : 'movie';
    const names = [...new Set([dlNorm(ctx.title), dlNorm(ctx.titleFa), dlNorm(ctx.titleEn)].filter(Boolean))];
    if (!names.length) return null;
    const scored = [];
    for (const h of hits) {
      if (h.type && String(h.type) !== want) continue;
      const t = dlNorm(h.title);
      if (!t) continue;
      const exact = names.includes(t);
      const loose = !exact && names.some((n) => n.length > 4 && (t.includes(n) || n.includes(t)));
      let fuzzy = 0;
      if (!exact && !loose) {
        fuzzy = Math.max(...names.map((n) => dlTitleSimilarity(n, t)));
        if (fuzzy < 0.8) continue;
      }
      const dy = ctx.year && Number(h.year) ? Math.abs(Number(h.year) - Number(ctx.year)) : 99;
      if (!exact && dy > 1) continue;
      scored.push({ h, tier: exact ? 3 : loose ? 2 : 1 + fuzzy * 0.5, dy });
    }
    if (!scored.length) return null;
    scored.sort((a, b) => b.tier - a.tier || a.dy - b.dy);
    const best = scored[0];
    const key = dlNorm(best.h.title);
    const group = scored.filter((s) => dlNorm(s.h.title) === key && s.dy <= 1).map((s) => s.h);
    return { best: best.h, group };
  }

  /* Search queries, best first: the English title first (that is what
     the catalogues index), then the display title, then the Persian
     name; punctuation in a query returns zero hits, so a cleaned
     first-two-words form is the last resort. */
  function dlQueries(titleFa, titleEn, title) {
    const out = [];
    const push = (q) => {
      const clean = String(q || '').replace(/[^\p{L}\p{N}\s]+/gu, ' ').replace(/\s+/g, ' ').trim();
      if (clean && !out.includes(clean)) out.push(clean);
    };
    push(titleEn);
    push(title);
    push(titleFa);
    const words = String(titleEn || title || '').replace(/[^\p{L}\p{N}\s]+/gu, ' ').split(/\s+/).filter(Boolean);
    if (words.length > 2) push(words.slice(0, 2).join(' '));
    return out.slice(0, 4);
  }

  /* «فصل 1 زیرنویس - کیفیت 720» -> «فصل ۱»: the quality belongs on the
     file, not the season. Episode keys are normalised so the same
     episode from different sources (or quality groups) merges into
     one row: «قسمت ۱», «Episode 1» and «1» are all key «1». */
  function dlSeasonDisplay(name) {
    const m = /فصل\s*(\d+)/.exec(String(name || ''));
    if (m) return `فصل ${toFaDigits(m[1])}`;
    const s = /Season\s*(\d+)/i.exec(String(name || ''));
    if (s) return `فصل ${toFaDigits(s[1])}`;
    return String(name || '').slice(0, 60) || '—';
  }
  function dlEpKey(name) {
    const s = String(name || '').replace(/^قسمت\s*/, '').replace(/^Episode\s*/i, '').trim();
    return dlNorm(s);
  }
  function dlEpDisplay(name, key) {
    if (/^\d+$/.test(key)) return `قسمت ${toFaDigits(key)}`;
    return String(name || '—').slice(0, 60);
  }

  /* Union season lists by season, then by (normalised) episode; a file
     is kept once — the same url on two sources is the same file. */
  function dlMergeSeasons(lists) {
    const bySeason = new Map();
    for (const seasons of lists) {
      for (const s of Array.isArray(seasons) ? seasons : []) {
        if (!s || typeof s !== 'object') continue;
        const sKey = dlNorm(s.title || s.name || '');
        const season = bySeason.get(sKey) || { name: dlSeasonDisplay(s.title || s.name), map: new Map() };
        for (const e of Array.isArray(s.episodes) ? s.episodes : []) {
          const key = dlEpKey(e.title || e.name);
          const ep = season.map.get(key) || { name: dlEpDisplay(e.title || e.name, key), time: '', files: [], seen: new Set() };
          if (!ep.time && e.time) ep.time = String(e.time).slice(0, 12);
          for (const f of e.files || []) {
            if (!f || !f.url || ep.seen.has(f.url)) continue;
            ep.seen.add(f.url);
            ep.files.push(f);
          }
          if (ep.files.length) season.map.set(key, ep);
        }
        if (season.map.size) bySeason.set(sKey, season);
      }
    }
    return [...bySeason.values()]
      .map((s) => ({
        name: s.name,
        episodes: [...s.map.values()].map(({ seen, ...rest }) => rest),
      }))
      .filter((s) => s.episodes.length)
      .slice(0, 14);
  }

  function dlWithDeadline(promise, ms) {
    return Promise.race([
      promise,
      new Promise((_, reject) => setTimeout(() => reject(new Error('dl timeout')), ms)),
    ]);
  }

  /* fetch JSON with a deadline; a bad status or bad body is a throw. */
  async function dlFetchJson(url, opts = {}) {
    const headers = { Accept: 'application/json', ...(opts.headers || {}) };
    let body;
    if (opts.form) {
      headers['Content-Type'] = 'application/x-www-form-urlencoded';
      body = opts.form;
    } else if (opts.jsonBody) {
      headers['Content-Type'] = 'application/json';
      body = JSON.stringify(opts.jsonBody);
    } else if (opts.body !== undefined) {
      body = opts.body;
    }
    const res = await fetch(url, {
      method: opts.method || 'GET',
      headers,
      body,
      signal: AbortSignal.timeout(opts.timeoutMs || 15000),
    });
    if (!res.ok) throw new Error('HTTP ' + res.status);
    return res.json();
  }

  /* One /fetch call through one relay. */
  async function dlRelayFetch(relayIdx, targetUrl, opts = {}) {
    const origin = ytRelayOrigin(relayIdx);
    if (!origin) throw new Error('no relay');
    const headers = { Accept: 'application/json', ...(opts.headers || {}) };
    let body;
    if (opts.form) {
      headers['Content-Type'] = 'application/x-www-form-urlencoded';
      body = opts.form;
    } else if (opts.jsonBody) {
      headers['Content-Type'] = 'application/json';
      body = JSON.stringify(opts.jsonBody);
    } else if (opts.body !== undefined) {
      body = opts.body;
    }
    const res = await fetch(origin + '/fetch?url=' + encodeURIComponent(targetUrl), {
      method: opts.method || 'GET',
      headers,
      body,
      signal: AbortSignal.timeout(opts.timeoutMs || 20000),
    });
    if (!res.ok) throw new Error('relay HTTP ' + res.status);
    return res.json();
  }

  /* Race all relays in parallel: a blocked relay hangs instead of
     answering, and trying them one by one makes the dead one block
     the live one for its whole timeout. First answer wins. */
  async function dlRelayJson(targetUrl, opts = {}) {
    const relays = ytRelays();
    if (!relays.length) throw new Error('no relay available');
    const jobs = relays.map((_, i) => dlRelayFetch(i, targetUrl, opts));
    return Promise.any(jobs);
  }

  /* Direct browser fetch first (Donya / Next Movie both answer
     CORS), the relay race as fallback when the direct call fails. */
  async function dlDirectOrRelay(url, opts = {}) {
    try {
      return await dlFetchJson(url, opts);
    } catch (_) {
      return dlRelayJson(url, opts);
    }
  }

  /* ---------------- Filmju (relay only) ---------------- */

  async function fjPost(action, extra) {
    return dlRelayJson(FJ_BASE + '?action=' + encodeURIComponent(action), {
      method: 'POST',
      form: FJ_BODY + (extra || ''),
      timeoutMs: 20000,
    });
  }

  async function fjSearch(query) {
    const j = await fjPost('search', '&q=' + encodeURIComponent(query));
    const arr = Array.isArray(j) ? j : Array.isArray(j?.all) ? j.all : Array.isArray(j?.search) ? j.search : [];
    return arr
      .map((it) => ({
        id: String(it?.id || ''),
        title: String(it?.title || '').replace(/\s*\(\d{4}\)\s*$/, '').trim(),
        year: Number(it?.year) || 0,
        imdb: Number(it?.imdb) || 0,
      }))
      .filter((h) => h.id && h.title);
  }

  async function fjDetails(id) {
    // the id goes in the BODY: in the query string it returns empty
    const j = await fjPost('detials', '&id=' + encodeURIComponent(id));
    const det = Array.isArray(j?.detiles) ? j.detiles[0] : null;
    return det || null;
  }

  function fjFiles(det) {
    const links = Array.isArray(det?.download_link) ? det.download_link : [];
    return dlFiles(
      links
        .filter((l) => l && typeof l.link === 'string')
        .map((l) => ({ url: l.link, quality: String(l.name || ''), type: '', size: l.video_size || '' })),
      12
    );
  }

  function fjSeasons(det) {
    const groups = Array.isArray(det?.download_link) ? det.download_link : [];
    const lists = groups
      .filter((g) => g && Array.isArray(g.links))
      .map((g) => ({
        title: dlSeasonDisplay(g.session_title),
        episodes: g.links
          .filter((l) => l && typeof l.link === 'string')
          .map((l) => ({
            // the same episode is named twice: «قسمت 1» in the subtitle
            // group, «قسمت ۱ - کیفیت : 480» in the dubbed one. Strip the
            // quality tail and normalize the digits, or one episode shows
            // as two rows with one file each.
            title: String(l.name || '')
              .replace(/^قسمت\s*/, '')
              .replace(/\s*[-–]\s*کیفیت.*$/, '')
              .trim(),
            duration: '',
            sources: [{ url: l.link, quality: String(g.session_title || ''), type: '', size: l.video_size || '' }],
          })),
      }));
    return dlMergeSeasons([lists.map((s) => ({ ...s, episodes: s.episodes.map((e) => ({ ...e, files: dlFiles(e.sources, 6) })) }))]);
  }

  /* Every name a title is known by, out of the details description.
     The catalogue's Persian name is often not TMDB's Persian name —
     «افسار گسیخته» where TMDB says «بریکینگ بد» — but the description
     lists them all: «نام سریال: افسار گسیخته - بریکینگ بد - Breaking Bad». */
  function fjAliases(description) {
    const out = [];
    for (const line of String(description || '').replace(/\r/g, '').split('\n')) {
      const m = /^(نام اصلی|نام سریال|نام فارسی|نام دیگر|نام فیلم)\s*[:：]\s*(.+)$/.exec(line.trim());
      if (!m) continue;
      for (const part of m[2].split(/[-–،,]/)) {
        const a = part.trim();
        if (a.length > 1 && !out.includes(a)) out.push(a);
      }
    }
    return out.slice(0, 8);
  }

  async function filmjuDl(ctx) {
    let aliasTried = false;
    for (const q of ctx.queries.slice(0, 3)) {
      const hits = await fjSearch(q).catch(() => []);
      if (!hits.length) continue;
      let picked = dlPickGroup(hits, ctx);
      let det = null;
      if (picked) {
        det = await fjDetails(picked.best.id).catch(() => null);
      } else if (!aliasTried) {
        // one bounded attempt: the first two hits' alias lists, no more —
        // a details call per hit is the only way past a renamed title.
        aliasTried = true;
        for (const h of hits.slice(0, 2)) {
          const d = await fjDetails(h.id).catch(() => null);
          if (!d) continue;
          const aliases = fjAliases(d.description);
          if (!aliases.length) continue;
          const p = dlPickGroup(
            aliases.map((a) => ({ ...h, title: a })),
            ctx
          );
          if (p) {
            picked = p;
            det = d;
            break;
          }
        }
      }
      if (!picked || !det) continue;
      if ((ctx.type === 'tv') === (String(det.is_movie) === '1')) {
        return { key: 'filmju', ok: true, found: false };
      }
      const match = {
        title: String(det.title || picked.best.title || '').slice(0, 120),
        year: Number(det.year) || Number(picked.best.year) || 0,
        imdb: Number(det.imdb_rating) || 0,
      };
      if (ctx.type === 'tv') {
        const seasons = dlTagSeasons(fjSeasons(det), 'filmju');
        return { key: 'filmju', ok: true, found: seasons.length > 0, match, files: [], seasons };
      }
      const files = dlTagFiles(fjFiles(det), 'filmju');
      return { key: 'filmju', ok: true, found: files.length > 0, match, files, seasons: [] };
    }
    return { key: 'filmju', ok: false, found: false };
  }

  /* ---------------- Donya-ye Serial ---------------- */

  async function dySearch(query) {
    const j = await dlDirectOrRelay(DY_BASE + '/movies?search=' + encodeURIComponent(query));
    const arr = Array.isArray(j?.data) ? j.data : [];
    const out = [];
    for (const it of arr) {
      const yr = String(it?.release_year || '').match(/(\d{4})/);
      const base = {
        id: String(it?.imdb_id || ''),
        year: yr ? Number(yr[1]) : 0,
        imdb: Number(it?.imdb_rating) || 0,
        type: String(it?.type || '').toLowerCase() === 'series' ? 'serie' : 'movie',
      };
      if (!base.id) continue;
      // Both names are hits: the catalogue is searched in English and in
      // Persian, and the matcher only ever sees one title per hit.
      if (it?.title) out.push({ ...base, title: String(it.title) });
      if (it?.persian_name && it.persian_name !== it?.title) {
        out.push({ ...base, title: String(it.persian_name) });
      }
    }
    return out.filter((h) => h.title);
  }

  async function dyDetails(imdbId) {
    const j = await dlDirectOrRelay(DY_BASE + '/movies?imdb_id=' + encodeURIComponent(imdbId));
    const item = Array.isArray(j?.data) ? j.data[0] : null;
    if (!item) return null;
    let links = null;
    try {
      links = JSON.parse(String(item.download_links || ''));
    } catch {
      links = null;
    }
    return { item, links };
  }

  function dyEpNum(url) {
    const m = /[sS](\d{1,2})[eE](\d{1,3})/.exec(String(url || ''));
    if (m) return Number(m[2]);
    const e = /[eE]pisode[\s._-]*(\d{1,3})/.exec(String(url || ''));
    return e ? Number(e[1]) : null;
  }

  /* Donya's `download_links` has two shapes:
     • movie: {"1": [{file, size, quality, version}...]} — flat version groups
     • series: {"1": {"1": [folder objects]}} — the folder level is a LIST
       of folder objects {folder_episodes: [{file, size}], quality, version,
       season}, NOT a single folder object. */
  function dyFilesAndSeasons(links) {
    const files = [];
    const seasonLists = [];
    if (!links || typeof links !== 'object') return { files, seasons: [] };
    for (const seasonKey of Object.keys(links)) {
      const group = links[seasonKey];
      if (Array.isArray(group)) {
        for (const f of group) {
          if (f && typeof f.file === 'string') {
            files.push({
              url: f.file,
              quality: `${f.quality || ''} ${f.version || ''}`.trim(),
              type: '',
              size: f.size || '',
            });
          }
        }
        continue;
      }
      if (group && typeof group === 'object') {
        const seasonNo = Number(group.season ?? seasonKey) || 0;
        const eps = new Map();
        for (const folderKey of Object.keys(group)) {
          const folders = Array.isArray(group[folderKey]) ? group[folderKey] : [group[folderKey]];
          for (const folder of folders) {
            const epsArr = Array.isArray(folder?.folder_episodes) ? folder.folder_episodes : [];
            epsArr.forEach((ef, i) => {
              if (!ef || typeof ef.file !== 'string') return;
              const no = dyEpNum(ef.file) ?? i + 1;
              const list = eps.get(no) || [];
              list.push({
                url: ef.file,
                quality: `${folder.quality || ''} ${folder.version || ''}`.trim(),
                type: '',
                size: ef.size || '',
              });
              eps.set(no, list);
            });
          }
        }
        if (eps.size) {
          seasonLists.push({
            title: seasonNo ? `فصل ${seasonNo}` : 'فصل ۱',
            episodes: [...eps.entries()]
              .sort((a, b) => a[0] - b[0])
              .map(([no, sources]) => ({ title: String(no), duration: '', sources })),
          });
        }
      }
    }
    return {
      files: dlFiles(files, 12),
      seasons: dlMergeSeasons([
        seasonLists.map((s) => ({ ...s, episodes: s.episodes.map((e) => ({ ...e, files: dlFiles(e.sources, 6) })) })),
      ]),
    };
  }

  async function donyaDl(ctx) {
    for (const q of ctx.queries.slice(0, 3)) {
      const hits = await dySearch(q).catch(() => []);
      if (!hits.length) continue;
      const picked = dlPickGroup(hits, ctx);
      if (!picked) continue;
      const det = await dyDetails(picked.best.id).catch(() => null);
      if (!det || !det.links) return { key: 'donya', ok: true, found: false };
      const { files, seasons } = dyFilesAndSeasons(det.links);
      const match = {
        title: String(det.item?.title || picked.best.title || '').slice(0, 120),
        year: Number(picked.best.year) || 0,
        imdb: Number(det.item?.imdb_rating) || 0,
      };
      if (ctx.type === 'tv') {
        const s = dlTagSeasons(seasons, 'donya');
        return { key: 'donya', ok: true, found: s.length > 0, match, files: [], seasons: s };
      }
      // a film whose links came back in season shape still flattens to files
      const flat = [...files];
      for (const s of seasons) {
        for (const e of s.episodes || []) for (const f of e.files || []) flat.push(f);
      }
      const f = dlTagFiles(flat, 'donya');
      return { key: 'donya', ok: true, found: f.length > 0, match, files: f, seasons: [] };
    }
    return { key: 'donya', ok: false, found: false };
  }

  /* ---------------- Next Movie ---------------- */

  let nmTokenCache = null; // { token, at } — a guest per page lifetime, minted on demand

  async function nmToken() {
    if (nmTokenCache && Date.now() - nmTokenCache.at < 12 * 60 * 60 * 1000) return nmTokenCache.token;
    const deviceId = 'nmx-' + Date.now().toString(36) + Math.random().toString(36).slice(2, 10);
    const j = await dlDirectOrRelay(NM_BASE + 'auth/guest-token', {
      method: 'POST',
      headers: { Platform: 'android/13' },
      jsonBody: {
        device_id: deviceId,
        meta_data: { brand: 'samsung', device: 'SM-G973F', model: 'SM-G973F', os_version: '13' },
      },
      timeoutMs: 20000,
    });
    const token = j?.data?.token || j?.token || '';
    if (!token) throw new Error('no guest token');
    nmTokenCache = { token, at: Date.now() };
    return token;
  }

  /* One call with a guest token; any failure mints a fresh guest once and retries. */
  async function nmFetch(path, init = {}) {
    const call = async (token) =>
      dlDirectOrRelay(NM_BASE + path, {
        ...init,
        headers: { Platform: 'android/13', Authorization: 'Bearer ' + token, ...(init.headers || {}) },
      });
    try {
      return await call(await nmToken());
    } catch (_) {
      nmTokenCache = null;
      return await call(await nmToken());
    }
  }

  async function nmSearch(query) {
    const j = await nmFetch('v3/search?page=1', {
      method: 'POST',
      jsonBody: {
        title: query,
        type: null,
        country_ids: [],
        genre_ids: [],
        start_year: null,
        end_year: null,
        imdb_rating_start: null,
        imdb_rating_end: null,
        is_dubbed: null,
        sub_status: null,
        sort_key: 'created_at',
        sort_order: 'desc',
      },
    });
    const items = Array.isArray(j?.data?.items) ? j.data.items : [];
    return items
      .map((it) => ({
        id: String(it?.id || ''),
        title: String(it?.title || ''),
        year: Number(it?.year) || 0,
        imdb: Number(it?.imdb_rating) || 0,
        type: String(it?.type || '').toLowerCase() === 'series' ? 'serie' : 'movie',
      }))
      .filter((h) => h.id && h.title);
  }

  async function nmLinks(id) {
    const j = await nmFetch('movie/' + encodeURIComponent(id) + '/links');
    const links = Array.isArray(j?.data?.movie_links) ? j.data.movie_links : [];
    return dlFiles(
      links
        .filter((l) => l && typeof l.url === 'string')
        .map((l) => ({ url: l.url, quality: String(l.quality || ''), type: String(l.type || '') })),
      12
    );
  }

  async function nmSeasons(id) {
    const j = await nmFetch('movie/' + encodeURIComponent(id) + '/seasons');
    const seasons = Array.isArray(j?.data?.seasons) ? j.data.seasons : [];
    const lists = seasons.map((s, i) => ({
      title: dlSeasonDisplay(s.title || `فصل ${i + 1}`),
      episodes: (Array.isArray(s.episodes) ? s.episodes : []).map((e, k) => ({
        title: String(e.title || '').replace(/^Episode\s*/i, '').trim() || String(k + 1),
        duration: String(e.duration || ''),
        sources: (Array.isArray(e.links) ? e.links : [])
          .filter((l) => l && typeof l.url === 'string')
          .map((l) => ({ url: l.url, quality: String(l.quality || ''), type: String(l.type || '') })),
      })),
    }));
    return dlMergeSeasons([
      lists.map((s) => ({ ...s, episodes: s.episodes.map((e) => ({ ...e, files: dlFiles(e.sources, 6) })) })),
    ]);
  }

  async function nextmovieDl(ctx) {
    for (const q of ctx.queries.slice(0, 3)) {
      const hits = await nmSearch(q).catch(() => []);
      if (!hits.length) continue;
      // TRAP: search answers with a junk fallback when a title is absent
      // («John Wick» -> «Shahrak») — the title + year guard above is
      // what keeps a wrong name from ever becoming a link.
      const picked = dlPickGroup(hits, ctx);
      if (!picked) continue;
      const match = {
        title: String(picked.best.title || '').slice(0, 120),
        year: Number(picked.best.year) || 0,
        imdb: Number(picked.best.imdb) || 0,
      };
      if (ctx.type === 'tv') {
        const seasons = dlTagSeasons(await nmSeasons(picked.best.id).catch(() => []), 'nextmovie');
        return { key: 'nextmovie', ok: true, found: seasons.length > 0, match, files: [], seasons };
      }
      const files = dlTagFiles(await nmLinks(picked.best.id).catch(() => []), 'nextmovie');
      return { key: 'nextmovie', ok: true, found: files.length > 0, match, files, seasons: [] };
    }
    return { key: 'nextmovie', ok: false, found: false };
  }

  /* ---------------- CCloud (Iran-only files) ---------------- */

  /* Catalogue search goes through the relays' /ccloud route — the
     catalogue key is a Worker secret there, never in this static
     site. The files themselves sit on Iran-only hosts, so playback
     is direct from the reader's network (see confirmIranPlay). */
  async function ccFetch(path) {
    const relays = ytRelays();
    const jobs = relays.map((_, i) => {
      const origin = ytRelayOrigin(i);
      if (!origin) return Promise.reject(new Error('no relay'));
      return dlFetchJson(origin + path);
    });
    return Promise.any(jobs);
  }

  async function ccloudDl(ctx) {
    for (const q of ctx.queries.slice(0, 3)) {
      const j = await ccFetch('/ccloud/search?q=' + encodeURIComponent(q)).catch(() => null);
      const hits = Array.isArray(j?.posters) ? j.posters : [];
      if (!hits.length) continue;
      const picked = dlPickGroup(hits, ctx);
      if (!picked) continue;
      const match = {
        title: String(picked.best.title || '').slice(0, 120),
        year: Number(picked.best.year) || 0,
        imdb: Number(picked.best.imdb) || 0,
      };
      if (ctx.type === 'tv') {
        const lists = await Promise.all(
          picked.group.map((h) => ccFetch('/ccloud/seasons?id=' + (Number(h.id) || 0)).catch(() => []))
        );
        const seasons = dlTagSeasons(
          dlMergeSeasons([
            lists.flatMap((list) =>
              (Array.isArray(list) ? list : [list]).map((season) => ({
                title: season?.title || '',
                episodes: (season?.episodes || []).map((e) => ({
                  title: e?.title || '',
                  time: e?.duration || '',
                  files: dlFiles(e?.sources, 6),
                })),
              }))
            ),
          ]),
          'ccloud'
        );
        return { key: 'ccloud', ok: true, found: seasons.length > 0, match, files: [], seasons };
      }
      const files = [];
      const seen = new Set();
      for (const h of picked.group) {
        for (const f of dlFiles(h.sources, 12)) {
          if (seen.has(f.url)) continue;
          seen.add(f.url);
          files.push(f);
        }
      }
      return { key: 'ccloud', ok: true, found: files.length > 0, match, files: dlTagFiles(files, 'ccloud'), seasons: [] };
    }
    return { key: 'ccloud', ok: false, found: false };
  }

  /* ---------------- film2movie / Film2Media (Iran-only files) ---------------- */

  /* Both are WordPress sites whose REST search reflects CORS, so the
     reader's own browser (Iranian network, VPN off) asks them
     directly — our relays are non-Iran and their file hosts
     (upera.tv / abrtech.top) refuse non-Iran egress, verified
     2026-12-13. Post titles carry the Latin title + year
     («دانلود فیلم Inception 2010 …»), which is what the matcher
     guards on. film2movie keeps its mp4 links in the post body;
     Film2Media's mkv links live only in the rendered page, parsed
     from hrefs (SxxExx in filenames builds the season tree). */
  const WP_SOURCES = {
    film2movie: { base: 'https://www.film2movie.asia', pageParse: false },
    film2media: { base: 'https://www.myf2m.com', pageParse: true },
  };

  function wpHitTitle(raw) {
    const t = String(raw || '');
    const latin = t.match(/[A-Za-z][A-Za-z0-9 :&'.,!\-]{1,80}/g) || [];
    const year = (t.match(/(19|20)\d{2}/) || [])[0] || '';
    const name = (latin.sort((a, b) => b.length - a.length)[0] || '').replace(/\s+(19|20)\d{2}.*$/, '').trim();
    return { title: name, year: Number(year) || 0, type: /سریال/.test(t) ? 'serie' : 'movie' };
  }

  function wpFilesFromHtml(html, source) {
    const files = [];
    const seen = new Set();
    const re = /href="(https?:\/\/[^"]+\.(?:mkv|mp4)(?:\?[^"]*)?)"/gi;
    let m;
    while ((m = re.exec(html)) && files.length < 400) {
      const url = m[1].replace(/&amp;/g, '&');
      if (seen.has(url) || /\.mka/i.test(url)) continue;
      seen.add(url);
      const before = html.slice(Math.max(0, m.index - 600), m.index);
      const dubbed = /dubbed|\/DUB\//i.test(url) || /دوبله/.test(before.slice(-200));
      const subbed = /farsi\.sub|softsub|\/SUB\//i.test(url) || /زیرنویس چسبیده|هاردساب/.test(before.slice(-200));
      const q = (url.match(/(2160|1080|720|480|360)p/i) || url.match(/-(2160|1080|720|480|360)\.mp4/i) || [])[1] || '';
      files.push({ q, dubbed, subbed, kind: dlKind(url), url, source });
    }
    return files;
  }

  function wpSeasons(files) {
    const bySeason = new Map();
    for (const f of files) {
      const m = /[sS](\d{1,2})[eE](\d{1,3})/.exec(f.url);
      if (!m) continue;
      const sName = `فصل ${Number(m[1])}`;
      const season = bySeason.get(sName) || new Map();
      const ep = season.get(String(Number(m[2]))) || { title: String(Number(m[2])), time: '', files: [] };
      ep.files.push(f);
      season.set(String(Number(m[2])), ep);
      bySeason.set(sName, season);
    }
    return [...bySeason.entries()].map(([title, eps]) => ({
      title,
      episodes: [...eps.values()].sort((a, b) => Number(a.title) - Number(b.title)),
    }));
  }

  async function wpDl(key, ctx) {
    const cfg = WP_SOURCES[key];
    for (const q of ctx.queries.slice(0, 2)) {
      const hits = await dlFetchJson(
        `${cfg.base}/wp-json/wp/v2/search?search=${encodeURIComponent(q)}&per_page=10`
      ).catch(() => null);
      if (!Array.isArray(hits) || !hits.length) continue;
      const mapped = hits.map((h) => ({ ...wpHitTitle(h.title), id: h.id, url: h.url }));
      const picked = dlPickGroup(mapped, ctx);
      if (!picked) continue;
      let html = '';
      if (cfg.pageParse) {
        const res = await fetch(picked.best.url, { headers: { Accept: 'text/html' } }).catch(() => null);
        if (!res || !res.ok) continue;
        html = await res.text();
      } else {
        const post = await dlFetchJson(
          `${cfg.base}/wp-json/wp/v2/posts/${picked.best.id}?_fields=content`
        ).catch(() => null);
        html = post?.content?.rendered || '';
      }
      if (!html) continue;
      const files = wpFilesFromHtml(html, key);
      const match = { title: picked.best.title, year: picked.best.year, imdb: 0 };
      if (ctx.type === 'tv') {
        const seasons = dlMergeSeasons([wpSeasons(files)]);
        return { key, ok: true, found: seasons.length > 0, match, files: [], seasons };
      }
      const movieFiles = files.filter((f) => !/[sS]\d{1,2}[eE]\d{1,3}/.test(f.url)).slice(0, 12);
      return { key, ok: true, found: movieFiles.length > 0, match, files: movieFiles, seasons: [] };
    }
    return { key, ok: false, found: false };
  }

  /* ---------------- FilmDoon + Kiwi (deep links, Iran-only files) ----------------

     Added 2 Dey 1405. Their file hosts refuse non-Iran egress
     (verified: cdnzo / karyaabi / cdn123 hang or 522 from the server
     and the relay), so no file is played from here. FilmDoon's
     public search answers through a relay's /hls byte proxy (the
     site sends no CORS headers) and its cards carry the bot's
     numeric id, so a verified title deep-links to /t/<id> with the
     membership/VPN note on the button. Kiwi has no public site/API,
     only @kiwiappsbot, so it is a bot-search button, never a
     claimed match. */
  function filmdoonHitsFromHtml(html) {
    const hits = [];
    const re = /<a class="pcard" href="\/t\/(\d+)(?:\?[^"]*)?">[\s\S]*?<span class="pc-title">([^<]+)<\/span>\s*<span class="pc-meta">([^<]*)<\/span>/g;
    let m;
    while ((m = re.exec(String(html || ''))) && hits.length < 24) {
      hits.push({
        id: m[1],
        title: m[2].replace(/&amp;/g, '&').trim(),
        year: Number((m[3].match(/(19|20)\d{2}/) || [])[0]) || 0,
      });
    }
    return hits;
  }

  async function filmdoonDl(ctx) {
    for (const q of ctx.queries.slice(0, 2)) {
      const query = ctx.year ? `${q} ${ctx.year}` : q;
      const target = 'https://filmdoon.net/search?q=' + encodeURIComponent(query);
      const jobs = ytRelays().map((_, i) => {
        const origin = ytRelayOrigin(i);
        if (!origin) return Promise.reject(new Error('no relay'));
        return fetch(origin + '/hls?url=' + encodeURIComponent(target), {
          signal: AbortSignal.timeout(20000),
        }).then(async (res) => {
          if (!res.ok) throw new Error('relay HTTP ' + res.status);
          return res.text();
        });
      });
      const html = await Promise.any(jobs).catch(() => '');
      if (!html) continue;
      const hits = filmdoonHitsFromHtml(html);
      const names = [dlNorm(ctx.titleEn), dlNorm(ctx.title), dlNorm(ctx.titleFa)].filter(Boolean);
      const hit = hits.find(
        (h) => names.includes(dlNorm(h.title)) && (!ctx.year || !h.year || Math.abs(h.year - ctx.year) <= 1)
      );
      if (!hit) continue;
      return {
        key: 'filmdoon',
        ok: true,
        found: true,
        files: [],
        seasons: [],
        external: {
          key: 'filmdoon',
          label: 'فیلم‌دون',
          url: `https://filmdoon.net/t/${hit.id}`,
          note: 'نیاز به ورود تلگرام و عضویت کانال',
        },
      };
    }
    return { key: 'filmdoon', ok: false, found: false, files: [], seasons: [] };
  }

  /* ---------------- Direct playback sources ---------------- */

  /* The playable direct files for the current movie, or for the
     currently selected episode of a series. The merged tree's
     seasons are named «فصل ۱» — dlNorm unifies the digits, so the
     current season is found by its number; an episode is found by
     its normalised key, which for numbered episodes is the number. */
  function currentDirectFiles() {
    if (!state.detailItem) return [];
    if (getMediaType(state.detailItem) === 'tv') {
      const season = (state.directSeasons || []).find(
        (s) => dlNorm(s.name) === dlNorm(`فصل ${state.detailSeason}`)
      );
      if (!season) return [];
      const ep = (season.episodes || []).find((e) => dlEpKey(e.name) === String(state.detailEpisode));
      return ep ? ep.files || [] : [];
    }
    return state.directFiles || [];
  }

  /* Best file for the new episode when the season/episode changes
     while a direct file is playing: the same source (and quality)
     if it carries this episode, else the first file of the episode. */
  function resolveDirectForEpisode() {
    const files = currentDirectFiles();
    if (!files.length) return null;
    const prev = state.directFile;
    if (prev) {
      const same =
        files.find((f) => f.source === prev.source && f.q === prev.q) ||
        files.find((f) => f.source === prev.source);
      if (same) return same;
    }
    return files[0];
  }

  /* The direct files for the current movie / episode, as server
     buttons in the player toolbar next to FrameX / ThugTV. A button
     shows the source, the quality and the dubbed/subbed badge. */
  function renderDirectSources() {
    const wrap = document.querySelector('.embed-sources');
    if (!wrap) return;
    wrap.querySelectorAll('.direct-src-btn').forEach((b) => b.remove());
    const files = currentDirectFiles();
    const externals = state.directExternals || [];
    if (!files.length && !externals.length) {
      if (state.detailSource === 'direct') {
        state.detailSource = 'framex';
        state.directFile = null;
        if (state.detailEmbedActive) mountDetailEmbed();
      }
      updateDetailSourceUI();
      return;
    }
    for (const f of files.slice(0, 10)) {
      const b = document.createElement('button');
      b.type = 'button';
      b.className = 'source-btn direct-src-btn';
      b.dataset.url = f.url;
      const label = document.createElement('span');
      label.textContent = (DL_LABELS[f.source] || f.source) + (f.q ? ' ' + toFaDigits(f.q) : '');
      b.appendChild(label);
      if (f.dubbed) {
        const badge = document.createElement('span');
        badge.className = 'ds-badge ds-dubbed';
        badge.textContent = 'دوبله';
        b.appendChild(badge);
      } else if (f.subbed) {
        const badge = document.createElement('span');
        badge.className = 'ds-badge ds-subbed';
        badge.textContent = 'زیرنویس';
        b.appendChild(badge);
      }
      if (f.kind) {
        const k = document.createElement('span');
        k.className = 'ds-kind';
        k.textContent = f.kind;
        b.appendChild(k);
      }
      b.addEventListener('click', async () => {
        if (DL_IRAN_ONLY[f.source] && !(await confirmIranPlay())) return;
        state.detailSource = 'direct';
        state.directFile = f;
        mountDetailEmbed();
      });
      wrap.appendChild(b);
    }
    for (const x of externals) {
      const b = document.createElement('button');
      b.type = 'button';
      b.className = 'source-btn direct-src-btn direct-ext-btn';
      b.dataset.url = x.url;
      b.title = x.note || '';
      const label = document.createElement('span');
      label.textContent = x.label;
      b.appendChild(label);
      if (x.note) {
        const badge = document.createElement('span');
        badge.className = 'ds-badge ds-subbed';
        badge.textContent = x.note;
        b.appendChild(badge);
      }
      b.addEventListener('click', async () => {
        if (!(await confirmIranPlay())) return;
        window.open(x.url, '_blank', 'noopener');
      });
      wrap.appendChild(b);
    }
    updateDetailSourceUI();
  }

  function applyDirectResults(results, type) {
    if (type === 'tv') {
      state.directSeasons = dlMergeSeasons(results.filter((r) => r && r.found).map((r) => r.seasons || []));
      state.directFiles = [];
    } else {
      const files = [];
      const seen = new Set();
      for (const r of results) {
        if (!r || !r.found) continue;
        for (const f of r.files || []) {
          if (!f || !f.url || seen.has(f.url)) continue;
          seen.add(f.url);
          files.push(f);
        }
      }
      state.directFiles = files;
      state.directSeasons = [];
    }
    state.directExternals = [
      ...results.filter((r) => r && r.external).map((r) => r.external),
      {
        key: 'kiwi',
        label: 'کیوی',
        url: 'https://t.me/kiwiappsbot',
        note: 'جست‌وجو در ربات؛ عنوان انگلیسی را بفرستید',
      },
    ];
    renderDirectSources();
  }

  async function loadDetailDirect(item) {
    const gen = ++dlGen;
    const stillCurrent = () => state.detailItem && state.detailItem.id === item.id && dlGen === gen;

    const type = getMediaType(item);
    const ctx = {
      title: getMediaTitle(item),
      titleFa: item.titleFa || '',
      titleEn: item.title || '',
      year: Number(item.year) || 0,
      type,
    };
    const queries = dlQueries(ctx.titleFa, ctx.titleEn, ctx.title);
    if (!queries.length) {
      state.directFiles = [];
      state.directSeasons = [];
      state.directExternals = [];
      renderDirectSources();
      return;
    }
    ctx.queries = queries;

    // cached answer for this title (30 min)
    const cached = dlCache.get(item.id);
    if (cached && Date.now() - cached.at < DL_TTL_MS) {
      applyDirectResults(cached.results, type);
      return;
    }

    const results = await Promise.all([
      dlWithDeadline(filmjuDl(ctx), DL_SOURCE_TIMEOUT_MS).catch(() => null),
      dlWithDeadline(donyaDl(ctx), DL_SOURCE_TIMEOUT_MS).catch(() => null),
      dlWithDeadline(nextmovieDl(ctx), DL_SOURCE_TIMEOUT_MS).catch(() => null),
      dlWithDeadline(ccloudDl(ctx), DL_SOURCE_TIMEOUT_MS).catch(() => null),
      dlWithDeadline(wpDl('film2movie', ctx), DL_SOURCE_TIMEOUT_MS).catch(() => null),
      dlWithDeadline(wpDl('film2media', ctx), DL_SOURCE_TIMEOUT_MS).catch(() => null),
      dlWithDeadline(filmdoonDl(ctx), DL_SOURCE_TIMEOUT_MS).catch(() => null),
    ]);
    if (!stillCurrent()) return;
    if (dlCache.size > 200) dlCache.clear();
    dlCache.set(item.id, { at: Date.now(), results });
    applyDirectResults(results, type);
  }

  /* Play a direct file in the modal's own <video> (not an embed):
     mp4/webm play natively; HLS goes through hls.js with the
     manifest routed via the first relay's /fetch (for CORS); mkv is
     tried natively only when the browser claims it can play it —
     otherwise the file opens in a new tab, which is the download
     path for mkv. An unplayable file also falls back to a new tab,
     with a toast saying so. */
  async function mountDirectVideo(f) {
    if (!f || !f.url) return;
    const url = f.url;
    const kind = String(f.kind || dlKind(url) || '').toLowerCase();
    const isHls = /\.m3u8(?:$|\?)/i.test(url) || kind === 'm3u8';
    const probe = document.createElement('video');

    if (kind === 'mkv' && !probe.canPlayType('video/x-matroska')) {
      showToast('مرورگر mkv را پخش نمی‌کند — فایل در تب جدید باز شد');
      window.open(url, '_blank', 'noopener');
      return;
    }
    let playUrl = url;
    let HlsLib = null;
    if (isHls) {
      const relay = ytRelayOrigin(0);
      playUrl = relay ? relay + '/fetch?url=' + encodeURIComponent(url) : url;
      HlsLib = await ensureLocalHlsJs();
      if (!HlsLib && !probe.canPlayType('application/vnd.apple.mpegurl')) {
        showToast('مرورگر شما HLS را پخش نمی‌کند — فایل در تب جدید باز شد');
        window.open(url, '_blank', 'noopener');
        return;
      }
    }

    destroyDetailHls();
    const host = document.getElementById('embed-frame-host');
    const placeholder = document.getElementById('embed-placeholder');
    placeholder.hidden = true;
    host.innerHTML = '';
    const video = document.createElement('video');
    video.controls = true;
    video.autoplay = true;
    video.playsInline = true;
    video.preload = 'metadata';
    video.className = 'detail-video';

    const openExternally = () => {
      showToast('پخش این فایل ممکن نشد — فایل در تب جدید باز می‌شود');
      window.open(url, '_blank', 'noopener');
    };

    if (isHls && HlsLib && HlsLib.isSupported()) {
      const hls = new HlsLib({
        enableWorker: true,
        lowLatencyMode: false,
        manifestLoadingTimeOut: 60000,
        manifestLoadingMaxRetry: 0,
        levelLoadingTimeOut: 60000,
        levelLoadingMaxRetry: 0,
        fragLoadingTimeOut: 60000,
        fragLoadingMaxRetry: 2,
        fragLoadingRetryDelay: 3000,
      });
      state.detailHls = hls;
      hls.loadSource(playUrl);
      hls.attachMedia(video);
      hls.on(HlsLib.Events.MANIFEST_PARSED, () => video.play().catch(() => {}));
      hls.on(HlsLib.Events.ERROR, (_, data) => {
        if (data && data.fatal) {
          destroyDetailHls();
          openExternally();
        }
      });
    } else {
      video.src = playUrl;
      video.onerror = openExternally;
      video.onloadedmetadata = () => video.play().catch(() => {});
    }
    host.appendChild(video);

    state.detailEmbedActive = true;
    updateDetailSourceUI();
    recordContinueWatching({
      id: state.detailItem.id,
      type: getMediaType(state.detailItem),
      season: getMediaType(state.detailItem) === 'tv' ? state.detailSeason : undefined,
      episode: getMediaType(state.detailItem) === 'tv' ? state.detailEpisode : undefined,
      progress: 30,
      updatedAt: Date.now(),
      snapshot: state.detailItem,
    });
  }

  function populateSeasonEpisodeSelects(seasonCount, defaultEpisodes) {
    const sSel = document.getElementById('season-select');
    const eSel = document.getElementById('episode-select');
    sSel.innerHTML = '';

    if (state.detailSeasonsData) {
      state.detailSeasonsData.forEach((s) => {
        const opt = document.createElement('option');
        opt.value = String(s.season_number);
        opt.textContent = `فصل ${toFaDigits(s.season_number)}`;
        sSel.appendChild(opt);
      });
    } else {
      for (let i = 1; i <= seasonCount; i++) {
        const opt = document.createElement('option');
        opt.value = String(i);
        opt.textContent = `فصل ${toFaDigits(i)}`;
        sSel.appendChild(opt);
      }
    }
    sSel.value = String(state.detailSeason);

    const fillEpisodes = () => {
      eSel.innerHTML = '';
      let epCount = defaultEpisodes;
      if (state.detailSeasonsData) {
        const found = state.detailSeasonsData.find((s) => String(s.season_number) === sSel.value);
        if (found && found.episode_count) epCount = found.episode_count;
      }
      for (let e = 1; e <= epCount; e++) {
        const opt = document.createElement('option');
        opt.value = String(e);
        opt.textContent = `قسمت ${toFaDigits(e)}`;
        eSel.appendChild(opt);
      }
      if (state.detailEpisode > epCount) state.detailEpisode = 1;
      eSel.value = String(state.detailEpisode);
    };

    fillEpisodes();
  }

  function updateDetailFavButton() {
    if (!state.detailItem) return;
    const btn = document.getElementById('detail-fav-btn');
    const isFav = state.favMedia.has(state.detailItem.id);
    btn.textContent = isFav ? '★ در علاقه‌مندی‌ها' : '☆ افزودن به علاقه‌مندی‌ها';
  }

  function updateDetailSourceUI() {
    document.getElementById('src-framex').classList.toggle('is-active', state.detailSource === 'framex');
    document.getElementById('src-thugtv').classList.toggle('is-active', state.detailSource === 'thugtv');
    document.querySelectorAll('.direct-src-btn').forEach((b) => {
      b.classList.toggle(
        'is-active',
        state.detailSource === 'direct' && !!state.directFile && b.dataset.url === state.directFile.url
      );
    });
    if (state.detailItem) {
      const url =
        state.detailSource === 'direct' && state.directFile
          ? state.directFile.url
          : getEmbedUrl(state.detailSource, state.detailItem, state.detailSeason, state.detailEpisode);
      document.getElementById('embed-newtab-btn').href = url;
    }
  }

  function destroyDetailHls() {
    if (state.detailHls) {
      try { state.detailHls.destroy(); } catch (_) {}
      state.detailHls = null;
    }
  }

  function clearDetailEmbed() {
    destroyDetailHls();
    const host = document.getElementById('embed-frame-host');
    host.innerHTML = '';
    document.getElementById('embed-placeholder').hidden = false;
    state.detailEmbedActive = false;
  }

  function mountDetailEmbed() {
    if (!state.detailItem) return;
    if (state.detailSource === 'direct') {
      mountDirectVideo(state.directFile);
      return;
    }
    destroyDetailHls();
    const url = getEmbedUrl(state.detailSource, state.detailItem, state.detailSeason, state.detailEpisode);
    const host = document.getElementById('embed-frame-host');
    const placeholder = document.getElementById('embed-placeholder');
    placeholder.hidden = true;
    host.innerHTML = '';

    // CRITICAL ThugTV rule: NEVER sandbox, block, cover, or hide the
    // ThugTV iframe — it refuses to play when sandboxed. FrameX is
    // different: it recently started opening a new ad tab on play and
    // on EVERY click inside the player. Sandboxing ONLY the FrameX
    // iframe stops that without touching the video itself: scripts
    // still run and the player keeps its own origin (cookies/storage),
    // but window.open / target=_blank popups and top-page navigation
    // are blocked — the ads simply have nowhere to open. If FrameX
    // ever refuses to play sandboxed, remove the sandbox line below
    // (one-line revert) — the source itself stays enabled either way.
    const iframe = document.createElement('iframe');
    iframe.src = url;
    iframe.title = getMediaTitle(state.detailItem);
    iframe.allow = 'autoplay; fullscreen; encrypted-media; picture-in-picture';
    iframe.setAttribute('allowfullscreen', '');
    iframe.setAttribute('referrerpolicy', 'origin');
    if (state.detailSource === 'framex') {
      iframe.setAttribute('sandbox', 'allow-scripts allow-same-origin allow-forms allow-presentation');
    }
    host.appendChild(iframe);

    state.detailEmbedActive = true;
    updateDetailSourceUI();

    recordContinueWatching({
      id: state.detailItem.id,
      type: getMediaType(state.detailItem),
      season: getMediaType(state.detailItem) === 'tv' ? state.detailSeason : undefined,
      episode: getMediaType(state.detailItem) === 'tv' ? state.detailEpisode : undefined,
      progress: 30,
      updatedAt: Date.now(),
      snapshot: state.detailItem,
    });
  }

  /* After a season/episode change while a direct file is playing:
     pick the same source's file for the new episode, or fall back to
     FrameX when this episode has no direct file. */
  function remountDetailEmbed() {
    if (state.detailSource === 'direct') {
      const f = resolveDirectForEpisode();
      if (!f) {
        showToast('برای این قسمت فایل مستقیم نیست — فریم‌ایکس');
        state.detailSource = 'framex';
        state.directFile = null;
      } else {
        state.directFile = f;
      }
    }
    if (state.detailEmbedActive) mountDetailEmbed();
    else updateDetailSourceUI();
  }

  function closeDetailModal() {
    clearDetailEmbed();
    document.getElementById('detail-modal').hidden = true;
    document.body.style.overflow = '';
    state.detailItem = null;
    try {
      const url = new URL(window.location.href);
      url.searchParams.delete('watch');
      window.history.replaceState(null, '', url.toString());
    } catch (_) {}
  }

  // ThugTV postMessage event handler
  window.addEventListener('message', (event) => {
    if (!state.detailItem || !state.detailEmbedActive || state.detailSource !== 'thugtv') return;
    const data = event.data;
    if (!data) return;
    const evType = typeof data === 'string' ? data : (data.type || data.event || data.status || '');
    const lower = String(evType).toLowerCase();

    if (lower.includes('unavailable') || lower === 'not_found' || lower === 'error') {
      showToast('این عنوان در تاگ‌تی‌وی در دسترس نیست — انتقال خودکار به فریم‌ایکس');
      state.detailSource = 'framex';
      mountDetailEmbed();
    } else if (lower === 'episode' && typeof data === 'object') {
      if (data.season) state.detailSeason = Number(data.season) || state.detailSeason;
      if (data.episode) state.detailEpisode = Number(data.episode) || state.detailEpisode;
      const sSel = document.getElementById('season-select');
      const eSel = document.getElementById('episode-select');
      if (sSel) sSel.value = String(state.detailSeason);
      if (eSel) eSel.value = String(state.detailEpisode);
    }
  });

  /* ------------------------------------------------------------------------
     WHEEL OF FORTUNE ("چی ببینم؟")
     ------------------------------------------------------------------------ */
  function openWheelModal() {
    const modal = document.getElementById('wheel-modal');
    const filters = document.getElementById('wheel-filters');
    filters.innerHTML = '';

    const options = [{ id: 'all', label: 'همه' }, ...MOODS];
    options.forEach((opt) => {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'chip' + (state.wheelMood === opt.id ? ' is-active' : '');
      btn.textContent = opt.label;
      btn.addEventListener('click', () => {
        state.wheelMood = opt.id;
        openWheelModal();
      });
      filters.appendChild(btn);
    });

    modal.hidden = false;
    document.body.style.overflow = 'hidden';
    setTimeout(() => document.getElementById('wheel-spin-btn').focus(), 40);
  }

  function spinWheel() {
    let pool = state.movies.filter((m) => (m.rating || 0) >= 6.5);
    if (state.wheelMood !== 'all') {
      const mObj = MOODS.find((x) => x.id === state.wheelMood);
      if (mObj) {
        const sub = pool.filter((m) => Array.isArray(m.genres) && m.genres.some((g) => mObj.genres.includes(g)));
        if (sub.length) pool = sub;
      }
    }
    if (!pool.length) pool = state.movies;
    if (!pool.length) return;

    const pick = pool[Math.floor(Math.random() * pool.length)];
    state.wheelPick = pick;
    const resEl = document.getElementById('wheel-result');
    resEl.innerHTML = '';

    const wrap = document.createElement('div');
    wrap.className = 'wheel-pick';

    const pBox = document.createElement('div');
    pBox.className = 'wheel-pick-poster';
    pBox.appendChild(createMediaImage(getLocalPoster(pick), getMediaTitle(pick), false));
    wrap.appendChild(pBox);

    const info = document.createElement('div');
    info.className = 'wheel-pick-info';
    const title = getMediaTitle(pick);
    const meta = [
      pick.type === 'tv' ? 'سریال' : 'فیلم',
      pick.year ? toFaDigits(pick.year) : '',
      formatRating(pick.rating) ? `★ ${formatRating(pick.rating)}` : '',
      (pick.genres || []).slice(0, 2).join('، '),
    ].filter(Boolean).join(' • ');

    info.innerHTML = `<h3>${escapeHtml(title)}</h3><p>${escapeHtml(meta)}</p>`;

    const openBtn = document.createElement('button');
    openBtn.type = 'button';
    openBtn.className = 'btn-gold btn-sm';
    openBtn.textContent = 'تماشا و جزئیات';
    openBtn.addEventListener('click', () => {
      closeWheelModal();
      openDetailModal(pick, { autoPlay: false });
    });
    info.appendChild(openBtn);
    wrap.appendChild(info);
    resEl.appendChild(wrap);
  }

  function closeWheelModal() {
    document.getElementById('wheel-modal').hidden = true;
    document.body.style.overflow = '';
  }

  /* ------------------------------------------------------------------------
     HLS & VOD VIDEO PLAYER
     ------------------------------------------------------------------------ */
  function ensureLocalHlsJs() {
    if (typeof window.Hls !== 'undefined') return Promise.resolve(window.Hls);
    if (state.playerHlsLoadPromise) return state.playerHlsLoadPromise;

    state.playerHlsLoadPromise = new Promise((resolve) => {
      const script = document.createElement('script');
      script.src = 'vendor/hls.min.js';
      script.async = true;
      script.onload = () => resolve(window.Hls || null);
      script.onerror = () => resolve(null);
      document.head.appendChild(script);
    });
    return state.playerHlsLoadPromise;
  }

  function destroyHlsInstance() {
    if (state.playerHls) {
      try { state.playerHls.destroy(); } catch (_) {}
      state.playerHls = null;
    }
    state.playerLevels = [];
    state.playerQuality = -1;
    const qBtn = document.getElementById('ctrl-quality');
    if (qBtn) { qBtn.hidden = true; qBtn.textContent = 'خودکار'; }
  }

  function setPlayerStatus(loading, message, showRetry, showNextSrc) {
    const overlay = document.getElementById('player-status-overlay');
    const spinner = document.getElementById('player-spinner');
    const msgEl = document.getElementById('player-status-msg');
    const btns = document.getElementById('player-status-btns');
    const nextBtn = document.getElementById('player-next-src-err-btn');

    if (!loading && !message) {
      overlay.hidden = true;
      return;
    }
    overlay.hidden = false;
    spinner.hidden = !loading;
    msgEl.textContent = message || '';
    btns.hidden = !showRetry;
    nextBtn.hidden = !showNextSrc;
  }

  function showPlayerControls() {
    const stage = document.getElementById('player-stage');
    stage.classList.remove('controls-hidden');
    clearTimeout(state.playerHideTimer);
    const video = document.getElementById('noir-video');
    if (video && !video.paused && !state.playerMini) {
      state.playerHideTimer = setTimeout(() => {
        if (!video.paused) stage.classList.add('controls-hidden');
      }, 3000);
    }
  }

  function updatePlayPauseIcons() {
    const video = document.getElementById('noir-video');
    const isPaused = !video || video.paused;
    document.getElementById('icon-play').hidden = !isPaused;
    document.getElementById('icon-pause').hidden = isPaused;
  }

  function updatePlayerFavBtn() {
    const btn = document.getElementById('ctrl-fav');
    if (state.playerMode !== 'tv' || !state.playerItem) {
      btn.hidden = true;
      return;
    }
    btn.hidden = false;
    const isFav = state.favChannels.has(state.playerItem.id);
    btn.classList.toggle('is-fav', isFav);
    btn.querySelector('svg').setAttribute('fill', isFav ? 'currentColor' : 'none');
  }

  /* Stream quality + server menus (player) */
  function closePlayerMenu() {
    const menu = document.getElementById('player-menu');
    if (menu) menu.hidden = true;
    state.playerMenuKind = null;
  }

  function qualityLabelForLevel(level) {
    const h = level && level.height ? level.height : 0;
    return h ? `${toFaDigits(h)}p` : '—';
  }

  function refreshQualityLevels(hls) {
    const btn = document.getElementById('ctrl-quality');
    state.playerLevels = [];
    state.playerQuality = -1;
    if (!hls || !Array.isArray(hls.levels) || !hls.levels.length) {
      btn.hidden = true;
      btn.textContent = 'خودکار';
      closePlayerMenu();
      return;
    }
    // Dedupe by height (keep the highest bitrate per height), sort desc.
    const byHeight = new Map();
    hls.levels.forEach((lv, idx) => {
      const h = lv.height || 0;
      if (!h) return;
      const prev = byHeight.get(h);
      if (!prev || (lv.bitrate || 0) > (prev.level.bitrate || 0)) {
        byHeight.set(h, { level: lv, index: idx });
      }
    });
    state.playerLevels = [...byHeight.values()]
      .sort((a, b) => b.level.height - a.level.height);
    if (state.playerLevels.length < 2) {
      btn.hidden = true;
      btn.textContent = 'خودکار';
      return;
    }
    btn.hidden = false;
    btn.textContent = 'خودکار';
  }

  function setQualityLevel(idx) {
    const hls = state.playerHls;
    state.playerQuality = idx;
    const btn = document.getElementById('ctrl-quality');
    if (idx === -1) {
      if (hls) hls.nextLevel = -1;
      btn.textContent = 'خودکار';
    } else {
      const entry = state.playerLevels.find((e) => e.index === idx);
      if (hls) hls.nextLevel = idx;
      btn.textContent = entry ? qualityLabelForLevel(entry.level) : 'خودکار';
    }
    closePlayerMenu();
    showPlayerControls();
  }

  function openPlayerMenu(kind) {
    const menu = document.getElementById('player-menu');
    const titleEl = document.getElementById('player-menu-title');
    const itemsEl = document.getElementById('player-menu-items');
    if (state.playerMenuKind === kind && !menu.hidden) {
      closePlayerMenu();
      return;
    }
    itemsEl.innerHTML = '';
    if (kind === 'relay') {
      if (state.playerMode === 'tv') {
        // «پخش با رله اختصاصی»: auto (direct, then relay race), direct
        // only, or one pinned relay for a channel that will not play direct.
        titleEl.textContent = 'پخش با رله اختصاصی';
        const autoBtn = document.createElement('button');
        autoBtn.type = 'button';
        autoBtn.className = 'player-menu-item' + (tvSelectedRelay() === -1 ? ' is-active' : '');
        autoBtn.innerHTML = '<span>خودکار</span><span class="player-menu-sub">اول مستقیم، بعد مسابقهٔ رله‌ها</span>';
        autoBtn.addEventListener('click', () => pickTvRelay(-1));
        itemsEl.appendChild(autoBtn);
        const directBtn = document.createElement('button');
        directBtn.type = 'button';
        directBtn.className = 'player-menu-item' + (tvSelectedRelay() === -2 ? ' is-active' : '');
        directBtn.innerHTML = '<span>مستقیم (بدون رله)</span><span class="player-menu-sub">فقط اتصال مستقیم به سرور</span>';
        directBtn.addEventListener('click', () => pickTvRelay(-2));
        itemsEl.appendChild(directBtn);
        ytRelays().forEach((_, i) => {
          const b = document.createElement('button');
          b.type = 'button';
          b.className = 'player-menu-item' + (tvSelectedRelay() === i ? ' is-active' : '');
          b.innerHTML = `<span>${escapeHtml(ytRelayLabel(i))}</span><span class="player-menu-sub">فقط از طریق این رله</span>`;
          b.addEventListener('click', () => pickTvRelay(i));
          itemsEl.appendChild(b);
        });
        state.playerMenuKind = kind;
        menu.hidden = false;
        showPlayerControls();
        return;
      }
      titleEl.textContent = 'انتخاب رلهٔ یوتیوب';
      const autoBtn = document.createElement('button');
      autoBtn.type = 'button';
      autoBtn.className = 'player-menu-item' + (ytSelectedRelay() === -1 ? ' is-active' : '');
      autoBtn.innerHTML = '<span>خودکار (مسابقهٔ هم‌زمان)</span><span class="player-menu-sub">همهٔ رله‌ها با هم تست می‌شوند</span>';
      autoBtn.addEventListener('click', () => pickYtRelay(-1));
      itemsEl.appendChild(autoBtn);
      ytRelays().forEach((_, i) => {
        const b = document.createElement('button');
        b.type = 'button';
        b.className = 'player-menu-item' + (ytSelectedRelay() === i ? ' is-active' : '');
        const sub = i === state.ytPlayerRelay ? 'در حال پخش' : '';
        b.innerHTML = `<span>${escapeHtml(ytRelayLabel(i))}</span><span class="player-menu-sub">${sub}</span>`;
        b.addEventListener('click', () => pickYtRelay(i));
        itemsEl.appendChild(b);
      });
    } else if (kind === 'quality') {
      titleEl.textContent = 'کیفیت استریم';
      const autoBtn = document.createElement('button');
      autoBtn.type = 'button';
      autoBtn.className = 'player-menu-item' + (state.playerQuality === -1 ? ' is-active' : '');
      autoBtn.innerHTML = '<span>خودکار</span><span class="player-menu-sub">بهترین کیفیت ممکن</span>';
      autoBtn.addEventListener('click', () => setQualityLevel(-1));
      itemsEl.appendChild(autoBtn);
      state.playerLevels.forEach((entry) => {
        const b = document.createElement('button');
        b.type = 'button';
        b.className = 'player-menu-item' + (state.playerQuality === entry.index ? ' is-active' : '');
        const mbps = entry.level.bitrate
          ? `≈ ${(entry.level.bitrate / 1000000).toFixed(1).replace('.', '٫')} مگابیت`
          : '';
        b.innerHTML = `<span>${qualityLabelForLevel(entry.level)}</span><span class="player-menu-sub">${mbps}</span>`;
        b.addEventListener('click', () => setQualityLevel(entry.index));
        itemsEl.appendChild(b);
      });
    } else {
      titleEl.textContent = 'انتخاب سرور';
      const ch = state.playerItem;
      if (!ch || !Array.isArray(ch.sources)) return;
      ch.sources.forEach((src, i) => {
        const b = document.createElement('button');
        b.type = 'button';
        b.className = 'player-menu-item' + (i === state.playerSourceIdx ? ' is-active' : '');
        const sub = i === state.playerSourceIdx ? 'در حال پخش' : '';
        b.innerHTML = `<span>${(src.title || 'سرور') + ' ' + toFaDigits(i + 1)}</span><span class="player-menu-sub">${sub}</span>`;
        b.addEventListener('click', () => {
          closePlayerMenu();
          if (i !== state.playerSourceIdx) loadTvSource(i);
        });
        itemsEl.appendChild(b);
      });
    }
    state.playerMenuKind = kind;
    menu.hidden = false;
    showPlayerControls();
  }

  /* Servers most likely to answer go first: the stream URL that worked
     last time for this channel is tried first, then the rest in file order.
     The remembered value is the URL (not the index) so it survives the
     channels.json refresh reordering or adding servers. */
  /* HLS relays (fallback-only): when a channel's stream host is filtered,
     the direct load fails and the player retries the SAME source URL
     through a relay. Relays are tried only after the direct attempt
     fails, so their small free tiers are not spent on streams that play
     directly — and when they are tried, they are RACED in parallel:
     a blocked relay hangs instead of answering, so trying them one by
     one would make the dead one block the live one for its whole
     timeout. Origins live in window.NAVAR_HLS_RELAYS (config.js). */
  function relayUrlFor(streamUrl, relayIdx) {
    const relays = (typeof window !== 'undefined' && Array.isArray(window.NAVAR_HLS_RELAYS))
      ? window.NAVAR_HLS_RELAYS : [];
    const origin = relays[relayIdx];
    if (!origin || typeof streamUrl !== 'string' || !streamUrl) return null;
    return origin.replace(/\/+$/, '') + '/hls?url=' + encodeURIComponent(streamUrl);
  }

  /* Race the relays for one stream URL: probe each relay's playlist
     URL (a few KB) with a short timeout and take the first relay that
     answers with a real playlist. The probe budget matches the
     manifest timeout below (8s) — a relay that cannot answer a
     playlist in that time is effectively dead for playback. Returns
     { idx, url } of the winner, or null when no relay answers. */
  async function raceRelaysFor(streamUrl, timeoutMs = 8000, exclude = null) {
    const relays = (typeof window !== 'undefined' && Array.isArray(window.NAVAR_HLS_RELAYS))
      ? window.NAVAR_HLS_RELAYS : [];
    if (!relays.length || typeof streamUrl !== 'string' || !streamUrl) return null;
    const probe = async (idx) => {
      if (exclude && exclude.has(idx)) throw new Error('relay already tried');
      const url = relayUrlFor(streamUrl, idx);
      if (!url) throw new Error('no relay url');
      const res = await fetch(url, { signal: AbortSignal.timeout(timeoutMs) });
      if (!res.ok) throw new Error(`relay ${idx} HTTP ${res.status}`);
      const text = await res.text();
      if (!text.trimStart().startsWith('#EXTM3U')) throw new Error(`relay ${idx} not a playlist`);
      return { idx, url };
    };
    try {
      return await Promise.any(relays.map((_, i) => probe(i)));
    } catch (_) {
      return null;
    }
  }

  /* Attempt order for one source: normally direct first, then the relays
     (raced in parallel — see raceRelaysFor). Channels flagged vpn
     (their hosts are known to be filtered in Iran — 201 channels, e.g.
     Afghanistan International) start from the relay race instead:
     trying the direct URL first would only waste ~10s before the same
     failure.
     A pinned TV relay (playerTvRelay >= 0, set from the «پخش با رله
     اختصاصی» menu) plays ONLY through that relay — no direct attempt,
     no race. -2 means direct only, no relay at all. */
  function attemptListFor(ch) {
    const relays = (typeof window !== 'undefined' && Array.isArray(window.NAVAR_HLS_RELAYS))
      ? window.NAVAR_HLS_RELAYS : [];
    const pinned = Number(state.playerTvRelay);
    if (Number.isInteger(pinned) && pinned >= 0 && pinned < relays.length) {
      return [{ kind: 'relay', idx: pinned }];
    }
    if (pinned === -2) return [{ kind: 'direct' }];
    const attempts = [{ kind: 'direct' }];
    if (relays.length) attempts.push({ kind: 'relayRace' });
    if (ch && ch.vpn && attempts.length > 1) attempts.push(attempts.shift());
    return attempts;
  }

  function buildTryList(channel) {
    const n = (channel.sources || []).length;
    const order = Array.from({ length: n }, (_, i) => i);
    const savedUrl = (state.workingSources || {})[channel.id];
    if (savedUrl) {
      const idx = (channel.sources || []).findIndex((s) => s.url === savedUrl);
      if (idx > 0) {
        order.splice(idx, 1);
        order.unshift(idx);
      }
    }
    return order;
  }

  function rememberWorkingSource(chId, url) {
    if (!chId || !url) return;
    state.workingSources = state.workingSources || {};
    if (state.workingSources[chId] === url) return;
    state.workingSources[chId] = url;
    writeStorage(STORAGE_KEYS.workingSrc, state.workingSources);
  }

  async function openTvPlayer(channel, list) {
    state.playerMode = 'tv';
    state.playerItem = channel;
    state.playerTryList = buildTryList(channel);
    state.playerTryPos = 0;
    state.playerSourceIdx = state.playerTryList[0] ?? 0;
    state.playerChannelList = Array.isArray(list) && list.length ? list : state.channels;
    state.playerMini = false;

    recordRecentChannel(channel.id);

    const overlay = document.getElementById('video-player-overlay');
    overlay.classList.remove('is-mini');
    overlay.hidden = false;
    document.body.style.overflow = 'hidden';

    document.getElementById('player-live-badge').hidden = false;
    document.getElementById('player-progress-wrap').hidden = true;
    document.getElementById('ctrl-speed').hidden = true;
    document.getElementById('ctrl-prev-ch').hidden = false;
    document.getElementById('ctrl-next-ch').hidden = false;
    document.getElementById('ctrl-time').textContent = 'زنده';

    const hasMulti = Array.isArray(channel.sources) && channel.sources.length > 1;
    document.getElementById('ctrl-source').hidden = !hasMulti;
    document.getElementById('ctrl-quality').hidden = true;
    // The relay button is an option in TV mode too («پخش با رله اختصاصی»):
    // auto by default, or one pinned relay for a channel that will not play direct.
    const tvRelayBtn = document.getElementById('ctrl-relay');
    tvRelayBtn.hidden = false;
    tvRelayBtn.textContent = tvRelayBtnLabel();
    closePlayerMenu();

    updatePlayerFavBtn();
    showPlayerControls();
    await loadTvSource(state.playerSourceIdx);
  }

  async function loadTvSource(idx, attemptPos = 0) {
    const ch = state.playerItem;
    if (!ch || !Array.isArray(ch.sources) || !ch.sources.length) {
      setPlayerStatus(false, 'هیچ سروری برای این کانال ثبت نشده است.', true, false);
      return;
    }
    state.playerSourceIdx = idx;
    const tryPos = state.playerTryList.indexOf(idx);
    state.playerTryPos = tryPos >= 0 ? tryPos : 0;
    const src = ch.sources[idx];
    const attempts = attemptListFor(ch);

    const tryNextOrFail = () => {
      if (state.playerMode !== 'tv' || state.playerItem !== ch) return;
      const next = attempts[attemptPos + 1];
      if (next) {
        showToast(next.kind === 'relay' || next.kind === 'relayRace'
          ? 'اتصال مستقیم نشد — تلاش از طریق رله...'
          : 'رله‌ها جواب ندادند — تلاش مستقیم...');
        loadTvSource(idx, attemptPos + 1);
        return;
      }
      const nextPos = state.playerTryPos + 1;
      if (nextPos < state.playerTryList.length) {
        const nextIdx = state.playerTryList[nextPos];
        showToast(`سرور ${toFaDigits(idx + 1)} پاسخ نداد — آزمایش سرور بعدی...`);
        loadTvSource(nextIdx);
      } else {
        setPlayerStatus(
          false,
          ch.vpn
            ? 'پخش کانال ناموفق بود. این کانال ممکن است به VPN نیاز داشته باشد یا سرور موقتاً آفلاین باشد.'
            : 'امکان اتصال به سرورهای این کانال وجود ندارد. لطفاً دوباره امتحان کنید.',
          true,
          ch.sources.length > 1
        );
      }
    };

    const attempt = attempts[attemptPos] || attempts[0];
    const isRelay = attempt.kind === 'relay' || attempt.kind === 'relayRace';
    // Direct attempt, or the same source URL through the relays —
    // raced in parallel, so a dead relay never blocks a live one.
    let playUrl = null;
    let relayIdx = attempt.kind === 'relay' ? attempt.idx : -1;
    if (attempt.kind === 'relayRace') {
      const winner = await raceRelaysFor(src.url);
      if (state.playerMode !== 'tv' || state.playerItem !== ch) return;
      if (!winner) { tryNextOrFail(); return; }
      playUrl = winner.url;
      relayIdx = winner.idx;
    } else if (attempt.kind === 'relay') {
      playUrl = relayUrlFor(src.url, attempt.idx);
    } else {
      playUrl = src.url;
    }
    if (!playUrl) {
      setPlayerStatus(false, 'امکان اتصال به سرورهای این کانال وجود ندارد. لطفاً دوباره امتحان کنید.', true, ch.sources.length > 1);
      return;
    }
    document.getElementById('player-title').textContent = ch.name;
    const geo = geoLabel(ch.geo);
    document.getElementById('player-subtitle').textContent =
      `${src.title || 'سرور اصلی'} (${toFaDigits(idx + 1)} از ${toFaDigits(ch.sources.length)})${isRelay ? ' • رله' + (relayIdx >= 0 ? ' ' + toFaDigits(relayIdx + 1) : '') : ''}${ch.vpn ? ' • نیازمند VPN' : ''}${geo ? ` • 🔒 ${geo}` : ''}`;

    destroyHlsInstance();
    const video = document.getElementById('noir-video');
    video.pause();
    video.removeAttribute('src');
    video.load();

    setPlayerStatus(true, isRelay ? 'در حال اتصال از طریق رله...' : 'در حال اتصال به استریم زنده...', false, false);

    const HlsLib = await ensureLocalHlsJs();
    if (state.playerMode !== 'tv' || state.playerItem !== ch) return;

    if (HlsLib && HlsLib.isSupported()) {
      /* Fail fast on a dead host: a filtered stream host hangs instead of
         answering, and every second spent waiting on it delays the relay
         fallback. No retries on manifest/level loads — the relay or the
         next server is the retry. */
      const hls = new HlsLib({
        enableWorker: true,
        lowLatencyMode: true,
        manifestLoadingTimeOut: 8000,
        manifestLoadingMaxRetry: 0,
        levelLoadingTimeOut: 8000,
        levelLoadingMaxRetry: 0,
      });
      state.playerHls = hls;
      hls.loadSource(playUrl);
      hls.attachMedia(video);
      hls.on(HlsLib.Events.MANIFEST_PARSED, () => {
        setPlayerStatus(false, '', false, false);
        refreshQualityLevels(hls);
        rememberWorkingSource(ch.id, src.url);
        video.play().catch(() => {});
      });
      hls.on(HlsLib.Events.ERROR, (_, data) => {
        if (data && data.fatal) {
          destroyHlsInstance();
          tryNextOrFail();
        }
      });
    } else if (video.canPlayType('application/vnd.apple.mpegurl')) {
      video.src = playUrl;
      video.onerror = () => tryNextOrFail();
      video.onloadedmetadata = () => {
        setPlayerStatus(false, '', false, false);
        rememberWorkingSource(ch.id, src.url);
        video.play().catch(() => {});
      };
    } else {
      setPlayerStatus(
        false,
        'مرورگر شما از پخش مستقیم HLS پشتیبانی نمی‌کند و فایل محلی vendor/hls.min.js یافت نشد.',
        true,
        false
      );
    }
  }

  function openVodPlayer(vodItem) {
    state.playerMode = 'vod';
    state.playerItem = vodItem;
    state.playerMini = false;
    state.playerRateIdx = 2;

    destroyHlsInstance();
    const overlay = document.getElementById('video-player-overlay');
    overlay.classList.remove('is-mini');
    overlay.hidden = false;
    document.body.style.overflow = 'hidden';

    document.getElementById('player-title').textContent = vodItem.title;
    document.getElementById('player-subtitle').textContent = vodItem.desc || 'آرشیو عمومی';
    document.getElementById('player-live-badge').hidden = true;
    document.getElementById('player-progress-wrap').hidden = false;
    document.getElementById('ctrl-speed').hidden = false;
    document.getElementById('ctrl-speed').textContent = '۱×';
    document.getElementById('ctrl-source').hidden = true;
    document.getElementById('ctrl-quality').hidden = true;
    document.getElementById('ctrl-relay').hidden = true;
    closePlayerMenu();
    document.getElementById('ctrl-prev-ch').hidden = true;
    document.getElementById('ctrl-next-ch').hidden = true;
    updatePlayerFavBtn();

    const video = document.getElementById('noir-video');
    video.playbackRate = 1;
    video.src = vodItem.url;
    setPlayerStatus(true, 'در حال بارگذاری ویدیو...', false, false);

    video.onloadedmetadata = () => {
      setPlayerStatus(false, '', false, false);
      video.play().catch(() => {});
    };
    video.onerror = () => {
      setPlayerStatus(false, 'خطا در بارگذاری فایل ویدیو. لطفاً اتصال اینترنت را بررسی کنید.', true, false);
    };

    recordContinueWatching({
      id: vodItem.id,
      kind: 'mp4',
      progress: 15,
      updatedAt: Date.now(),
    });
    showPlayerControls();
  }

  function switchChannelRelative(delta) {
    if (state.playerMode !== 'tv' || !state.playerItem) return;
    const list = state.playerChannelList;
    if (!list.length) return;
    const curIdx = list.findIndex((c) => c.id === state.playerItem.id);
    const nextIdx = (curIdx + delta + list.length) % list.length;
    openTvPlayer(list[nextIdx], list);
  }

  function closeVideoPlayer() {
    state.ytRetryStop = false;
    setYtStopBtn(false);
    destroyHlsInstance();
    closePlayerMenu();
    document.getElementById('ctrl-quality').hidden = true;
    const video = document.getElementById('noir-video');
    video.pause();
    video.removeAttribute('src');
    video.load();
    document.getElementById('video-player-overlay').hidden = true;
    document.getElementById('video-player-overlay').classList.remove('is-mini');
    document.body.style.overflow = '';
    clearTimeout(state.playerHideTimer);
    state.playerMode = null;
    state.playerItem = null;
    state.playerMini = false;
  }

  /* ------------------------------------------------------------------------
     D-Pad / Arrow Key Spatial Navigation
     ------------------------------------------------------------------------ */
  function getVisibleFocusables() {
    const scope = !document.getElementById('video-player-overlay').hidden && !state.playerMini
      ? document.getElementById('video-player-overlay')
      : !document.getElementById('detail-modal').hidden
        ? document.getElementById('detail-modal')
        : !document.getElementById('wheel-modal').hidden
          ? document.getElementById('wheel-modal')
          : document.getElementById('app');

    const selector = 'button:not([disabled]), a[href], input:not([disabled]), select:not([disabled]), [tabindex="0"]';
    return Array.from(scope.querySelectorAll(selector)).filter((el) => {
      if (el.hidden) return false;
      const rect = el.getBoundingClientRect();
      return rect.width > 0 && rect.height > 0;
    });
  }

  function moveSpatialFocus(direction) {
    const focusables = getVisibleFocusables();
    if (!focusables.length) return;

    const current = document.activeElement;
    if (!current || !focusables.includes(current)) {
      focusables[0].focus();
      return;
    }

    const curRect = current.getBoundingClientRect();
    const curX = curRect.left + curRect.width / 2;
    const curY = curRect.top + curRect.height / 2;

    let best = null;
    let bestScore = Infinity;

    for (const el of focusables) {
      if (el === current) continue;
      const r = el.getBoundingClientRect();
      const x = r.left + r.width / 2;
      const y = r.top + r.height / 2;
      const dx = x - curX;
      const dy = y - curY;

      let primary = 0;
      let secondary = 0;
      if (direction === 'ArrowRight') {
        if (dx <= 6) continue;
        primary = dx;
        secondary = Math.abs(dy);
      } else if (direction === 'ArrowLeft') {
        if (dx >= -6) continue;
        primary = -dx;
        secondary = Math.abs(dy);
      } else if (direction === 'ArrowDown') {
        if (dy <= 6) continue;
        primary = dy;
        secondary = Math.abs(dx);
      } else if (direction === 'ArrowUp') {
        if (dy >= -6) continue;
        primary = -dy;
        secondary = Math.abs(dx);
      }

      const score = primary + secondary * 2.4;
      if (score < bestScore) {
        bestScore = score;
        best = el;
      }
    }

    if (best) {
      best.focus({ preventScroll: false });
      best.scrollIntoView({ behavior: 'smooth', block: 'nearest', inline: 'nearest' });
    }
  }

  /* ------------------------------------------------------------------------
     Global Event Wiring
     ------------------------------------------------------------------------ */
  function bindStaticEvents() {
    // Sidebar navigation & brand click
    document.querySelectorAll('[data-nav]').forEach((el) => {
      el.addEventListener('click', () => navigate(el.dataset.nav));
    });

    document.getElementById('btn-quick-search').addEventListener('click', () => navigate('search'));
    document.getElementById('btn-wheel-sidebar').addEventListener('click', openWheelModal);

    // Detail Modal controls
    document.getElementById('detail-close-btn').addEventListener('click', closeDetailModal);
    document.getElementById('detail-modal').addEventListener('click', (e) => {
      if (e.target.id === 'detail-modal') closeDetailModal();
    });
    document.getElementById('embed-start-btn').addEventListener('click', mountDetailEmbed);
    document.getElementById('detail-play-btn').addEventListener('click', () => {
      mountDetailEmbed();
      document.getElementById('embed-section').scrollIntoView({ behavior: 'smooth', block: 'start' });
    });

    document.getElementById('src-framex').addEventListener('click', () => {
      state.detailSource = 'framex';
      remountDetailEmbed();
    });
    document.getElementById('src-thugtv').addEventListener('click', () => {
      state.detailSource = 'thugtv';
      remountDetailEmbed();
    });

    document.getElementById('embed-theater-btn').addEventListener('click', () => {
      document.getElementById('detail-surface').classList.toggle('is-theater');
    });
    document.getElementById('embed-fullscreen-btn').addEventListener('click', () => {
      const stage = document.getElementById('embed-stage');
      if (document.fullscreenElement) document.exitFullscreen().catch(() => {});
      else if (stage.requestFullscreen) stage.requestFullscreen().catch(() => {});
    });

    document.getElementById('detail-fav-btn').addEventListener('click', () => {
      if (!state.detailItem) return;
      toggleFavMedia(state.detailItem.id);
      updateDetailFavButton();
      if (state.route === 'favorites') renderCurrentRoute();
    });

    // Series season/episode controls
    document.getElementById('season-select').addEventListener('change', (e) => {
      state.detailSeason = Number(e.target.value) || 1;
      state.detailEpisode = 1;
      populateSeasonEpisodeSelects(10, 24);
      remountDetailEmbed();
    });
    document.getElementById('episode-select').addEventListener('change', (e) => {
      state.detailEpisode = Number(e.target.value) || 1;
      remountDetailEmbed();
    });
    document.getElementById('prev-ep-btn').addEventListener('click', () => {
      if (state.detailEpisode > 1) {
        state.detailEpisode -= 1;
        document.getElementById('episode-select').value = String(state.detailEpisode);
        remountDetailEmbed();
      }
    });
    document.getElementById('next-ep-btn').addEventListener('click', () => {
      const eSel = document.getElementById('episode-select');
      if (state.detailEpisode < eSel.options.length) {
        state.detailEpisode += 1;
        eSel.value = String(state.detailEpisode);
        remountDetailEmbed();
      }
    });

    // Wheel Modal controls
    document.getElementById('wheel-close-btn').addEventListener('click', closeWheelModal);
    document.getElementById('wheel-spin-btn').addEventListener('click', spinWheel);
    document.getElementById('wheel-modal').addEventListener('click', (e) => {
      if (e.target.id === 'wheel-modal') closeWheelModal();
    });

    // Video Player controls
    const video = document.getElementById('noir-video');
    const stage = document.getElementById('player-stage');

    stage.addEventListener('mousemove', showPlayerControls);
    stage.addEventListener('click', (e) => {
      if (e.target === video) {
        if (state.playerMini) {
          state.playerMini = false;
          document.getElementById('video-player-overlay').classList.remove('is-mini');
          document.body.style.overflow = 'hidden';
        } else if (video.paused) {
          video.play().catch(() => {});
        } else {
          video.pause();
        }
        showPlayerControls();
      }
    });

    video.addEventListener('play', () => {
      updatePlayPauseIcons();
      showPlayerControls();
    });
    video.addEventListener('pause', () => {
      updatePlayPauseIcons();
      showPlayerControls();
    });
    video.addEventListener('timeupdate', () => {
      if (state.playerMode !== 'vod' || !video.duration) return;
      const pct = (video.currentTime / video.duration) * 100;
      document.getElementById('player-progress-fill').style.width = `${pct}%`;
      document.getElementById('player-progress-thumb').style.right = `${pct}%`;
      document.getElementById('player-progress-track').setAttribute('aria-valuenow', String(Math.round(pct)));
      document.getElementById('ctrl-time').textContent = `${formatTime(video.currentTime)} / ${formatTime(video.duration)}`;
    });

    // RTL seekable progress bar (Right edge = 0%, Left edge = 100%)
    const track = document.getElementById('player-progress-track');
    track.addEventListener('click', (e) => {
      if (state.playerMode !== 'vod' || !video.duration) return;
      const rect = track.getBoundingClientRect();
      const ratioFromRight = Math.min(1, Math.max(0, (rect.right - e.clientX) / rect.width));
      video.currentTime = ratioFromRight * video.duration;
      showPlayerControls();
    });

    document.getElementById('ctrl-play').addEventListener('click', () => {
      if (video.paused) video.play().catch(() => {});
      else video.pause();
    });
    document.getElementById('ctrl-prev-ch').addEventListener('click', () => switchChannelRelative(-1));
    document.getElementById('ctrl-next-ch').addEventListener('click', () => switchChannelRelative(1));

    const volSlider = document.getElementById('ctrl-volume');
    const syncMuteUI = () => {
      const muted = video.muted || video.volume === 0;
      document.getElementById('icon-vol').hidden = muted;
      document.getElementById('icon-muted').hidden = !muted;
      volSlider.value = muted ? '0' : String(video.volume);
    };

    document.getElementById('ctrl-mute').addEventListener('click', () => {
      video.muted = !video.muted;
      syncMuteUI();
    });
    volSlider.addEventListener('input', () => {
      video.volume = Number(volSlider.value);
      video.muted = video.volume === 0;
      syncMuteUI();
    });

    document.getElementById('ctrl-speed').addEventListener('click', () => {
      state.playerRateIdx = (state.playerRateIdx + 1) % PLAYBACK_RATES.length;
      const rate = PLAYBACK_RATES[state.playerRateIdx];
      video.playbackRate = rate;
      document.getElementById('ctrl-speed').textContent = `${toFaDigits(String(rate).replace('.', '٫'))}×`;
    });

    document.getElementById('ctrl-source').addEventListener('click', () => {
      if (state.playerMode !== 'tv' || !state.playerItem) return;
      openPlayerMenu('source');
    });

    document.getElementById('ctrl-relay').addEventListener('click', () => {
      if (!state.playerItem) return;
      if (state.playerMode === 'yt' || state.playerMode === 'tv') openPlayerMenu('relay');
    });

    // YouTube player switch: relay HLS ⇄ YouTube's own player.
    // (This handler was missing in ?v=20261209c, so the button did
    // nothing when tapped — the embed was never actually reached.)
    document.getElementById('ctrl-yt-mode').addEventListener('click', () => {
      if (state.playerMode !== 'yt' || !state.playerItem) return;
      setYtPlayerKind(state.ytPlayerKind === 'embed' ? 'hls' : 'embed');
    });

    document.getElementById('ctrl-quality').addEventListener('click', () => {
      if (state.playerMode !== 'tv' || !state.playerHls) return;
      openPlayerMenu('quality');
    });

    // Clicking outside the open player menu closes it.
    document.addEventListener('click', (e) => {
      if (!state.playerMenuKind) return;
      const t = e.target;
      if (t.closest && (t.closest('#player-menu') || t.closest('#ctrl-quality') || t.closest('#ctrl-source') || t.closest('#ctrl-relay'))) return;
      closePlayerMenu();
    });

    document.getElementById('ctrl-fav').addEventListener('click', () => {
      if (state.playerMode === 'tv' && state.playerItem) {
        toggleFavChannel(state.playerItem.id);
        updatePlayerFavBtn();
      }
    });

    document.getElementById('ctrl-pip').addEventListener('click', async () => {
      try {
        if (document.pictureInPictureElement) await document.exitPictureInPicture();
        else if (video.requestPictureInPicture) await video.requestPictureInPicture();
      } catch (_) {
        showToast('تصویر در تصویر در این مرورگر پشتیبانی نمی‌شود');
      }
    });

    document.getElementById('ctrl-fullscreen').addEventListener('click', () => {
      if (document.fullscreenElement) document.exitFullscreen().catch(() => {});
      else if (stage.requestFullscreen) stage.requestFullscreen().catch(() => {});
    });

    document.getElementById('player-mini-btn').addEventListener('click', () => {
      state.playerMini = !state.playerMini;
      document.getElementById('video-player-overlay').classList.toggle('is-mini', state.playerMini);
      document.body.style.overflow = state.playerMini ? '' : 'hidden';
    });

    document.getElementById('player-close-btn').addEventListener('click', closeVideoPlayer);
    document.getElementById('player-retry-btn').addEventListener('click', () => {
      if (state.playerMode === 'tv') loadTvSource(state.playerSourceIdx);
      else if (state.playerMode === 'vod' && state.playerItem) openVodPlayer(state.playerItem);
      else if (state.playerMode === 'yt' && state.playerItem) openYtPlayer(state.playerItem);
    });
    document.getElementById('player-stop-btn').addEventListener('click', stopYtRetries);
    document.getElementById('player-next-src-err-btn').addEventListener('click', () => {
      if (state.playerMode === 'tv' && state.playerItem) {
        const list = state.playerTryList.length
          ? state.playerTryList
          : state.playerItem.sources.map((_, i) => i);
        const nextPos = (state.playerTryPos + 1) % list.length;
        loadTvSource(list[nextPos]);
      }
    });

    // Global Keyboard & TV Remote D-pad Handler
    document.addEventListener('keydown', (e) => {
      const tag = document.activeElement ? document.activeElement.tagName : '';
      const inInput = tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT';

      const playerOpen = !document.getElementById('video-player-overlay').hidden && !state.playerMini;
      const detailOpen = !document.getElementById('detail-modal').hidden;
      const wheelOpen = !document.getElementById('wheel-modal').hidden;

      if (e.key === 'Escape') {
        if (state.playerMenuKind) { e.preventDefault(); closePlayerMenu(); return; }
        if (playerOpen) { e.preventDefault(); closeVideoPlayer(); return; }
        if (detailOpen) { e.preventDefault(); closeDetailModal(); return; }
        if (wheelOpen) { e.preventDefault(); closeWheelModal(); return; }
      }

      // Active Video Player Shortcuts
      if (playerOpen && !inInput) {
        showPlayerControls();
        const k = e.key.toLowerCase();
        if (k === 'f') {
          e.preventDefault();
          document.getElementById('ctrl-fullscreen').click();
          return;
        }
        if (k === 'm') {
          e.preventDefault();
          document.getElementById('ctrl-mute').click();
          return;
        }
        if (e.key === ' ') {
          e.preventDefault();
          document.getElementById('ctrl-play').click();
          return;
        }
        if (e.key === 'ArrowUp') {
          e.preventDefault();
          video.volume = Math.min(1, video.volume + 0.1);
          video.muted = false;
          syncMuteUI();
          return;
        }
        if (e.key === 'ArrowDown') {
          e.preventDefault();
          video.volume = Math.max(0, video.volume - 0.1);
          syncMuteUI();
          return;
        }
        if (e.key === 'ArrowLeft' || e.key === 'ArrowRight') {
          e.preventDefault();
          if ((state.playerMode === 'vod' || state.playerMode === 'yt') && video.duration) {
            // RTL: ArrowLeft moves forward, ArrowRight moves backward
            const delta = e.key === 'ArrowLeft' ? 10 : -10;
            video.currentTime = Math.min(video.duration, Math.max(0, video.currentTime + delta));
          } else if (state.playerMode === 'tv') {
            switchChannelRelative(e.key === 'ArrowLeft' ? 1 : -1);
          }
          return;
        }
      }

      // General D-pad Spatial Navigation
      if (!inInput && (e.key === 'ArrowUp' || e.key === 'ArrowDown' || e.key === 'ArrowLeft' || e.key === 'ArrowRight')) {
        e.preventDefault();
        moveSpatialFocus(e.key);
      }
    });

    window.addEventListener('online', updateNetworkStatus);
    window.addEventListener('offline', updateNetworkStatus);
  }

  /* ------------------------------------------------------------------------
     Deep Links (?watch= and ?tv=1)
     ------------------------------------------------------------------------ */
  function handleDeepLinks() {
    const params = new URLSearchParams(window.location.search);
    if (params.get('tv') === '1') {
      navigate('tv');
      return;
    }
    const watch = params.get('watch');
    if (watch) {
      const media = state.moviesById.get(watch);
      if (media) {
        navigate(media.type === 'tv' ? 'series' : 'movies');
        openDetailModal(media, { autoPlay: true });
        return;
      }
      const ch = state.channelsById.get(watch);
      if (ch) {
        navigate('tv');
        openTvPlayer(ch, state.channels);
        return;
      }
      const vod = state.vod.find((v) => v.id === watch);
      if (vod) {
        navigate('home');
        openVodPlayer(vod);
        return;
      }
    }
    const yt = params.get('yt');
    if (yt && /^[A-Za-z0-9_-]{6,20}$/.test(yt)) {
      navigate('youtube');
      openYtPlayer({ videoId: yt, title: 'ویدیوی یوتیوب', channel: '' });
      return;
    }
    // No deep link: only render home when the user hasn't already
    // navigated elsewhere while the catalogue was loading (init awaits
    // loadAllLocalData before this runs — forcing home here would yank
    // the user out of a section they already opened).
    if (state.route === 'home') navigate('home');
  }

  /* ------------------------------------------------------------------------
     Init
     ------------------------------------------------------------------------ */
  async function init() {
    loadPersistedState();
    bindStaticEvents();
    updateClock();
    setInterval(updateClock, 15000);
    updateNetworkStatus();

    await loadAllLocalData();
    await handleYtOAuthCallback();
    handleDeepLinks();
    refreshLiveTrendingInBackground();
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', init);
  } else {
    init();
  }
})();

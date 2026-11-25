#!/usr/bin/env python3
"""NOIR TV — build script.

Builds the data for the TV site from the NOIR project's sources:
- live TV worker catalogue (fetched at build time) merged with the bundled
  snapshots (tv-channels.json, tv-extra.json) plus the Iranian playlist
  (tv-iran.json) and extra servers (tv-sources.json), normalised with the
  same rules as NOIR's src/lib/tv.ts (HLS only, no signed token URLs,
  preferred-host ordering, max 4 servers per channel, adult excluded);
- the movie/series shelf from the NOIR offline catalogue (~2200 titles) plus
  the hand-written curated entries (films/series/films-2026) that carry the
  Persian synopses;
- the free legal VOD shelf: archive.org public-domain films and TED talks,
  each stream probed live before it is wired in. Arte is LEFT OUT: its
  manifests answer HTTP 403 from this network (geo-blocked), so it did not
  verify — see build-manifest.json.

No secrets are read, copied or embedded here. Token-bearing URLs are dropped
by the playability rule and never printed.
"""
import json
import os
import re
import html
import hashlib
import urllib.request
import urllib.error
from concurrent.futures import ThreadPoolExecutor, as_completed

NOIR = os.path.expanduser('~/workspace/noir')
SITE = os.path.expanduser('~/workspace/noir-tv-site')
WORKER_PATH = '/tmp/worker-channels.json'
UA = {'User-Agent': 'Mozilla/5.0 (X11; Linux x86_64) NOIR-TV-build/1.0'}

# --- category aliases (same mapping as NOIR src/lib/tv.ts) ---------------
CATEGORY_ALIASES = {
    'general': 'general', 'national': 'general', 'local': 'general',
    'regional': 'general', 'news': 'news', 'business': 'news',
    'movies': 'movies', 'movies & series': 'movies', 'series': 'movies',
    'classic': 'movies', 'gem tv networks': 'movies', 'music': 'music',
    'entertainment': 'entertainment', 'comedy': 'entertainment',
    'persiana': 'entertainment', 'turkish': 'entertainment',
    'arabic': 'general', 'kids': 'kids', 'children': 'kids',
    'kids & teens': 'kids', 'sports': 'sports', 'sport': 'sports',
    'documentary': 'documentary', 'culture': 'documentary',
    'lifestyle': 'entertainment', 'family': 'entertainment',
    'cooking': 'entertainment', 'religious': 'religious',
    'education': 'general', 'radio - music': 'music',
    'adult': 'adult', '18+': 'adult', '18 plus': 'adult',
    'xxx': 'adult', 'erotic': 'adult', 'mature': 'adult',
    'adult movies': 'adult',
}
PREFERRED_HOSTS = ['persiran.online', '5centscdn.com', 'stream.bitaneshan.com',
                   'stream.behbodin.com', 'cp12.adabmedia.com',
                   'gemextra.tamashaland.com']
STATIC_TOKENS = {'onetv202'}
HLS_PROXY = 'https://noir-hls-proxy.aizangenemohebi.workers.dev'


def normalize_category(value):
    return CATEGORY_ALIASES.get(str(value or '').strip().lower(), 'other')


def host_rank(url):
    for i, h in enumerate(PREFERRED_HOSTS):
        if h in url:
            return i
    return len(PREFERRED_HOSTS)


def is_playable_url(url):
    if not isinstance(url, str):
        return False
    u = url.strip()
    if not (u.startswith('http://') or u.startswith('https://')):
        return False
    wrapped = bool(re.search(r'\.php\?', u, re.I))
    if wrapped:
        try:
            wrapped = bool(re.search(r'\.m3u8', urllib.request.unquote(u), re.I))
        except Exception:
            wrapped = False
    if not re.search(r'\.m3u8(\?|$)', u, re.I) and not wrapped:
        return False
    m = re.search(r'[?&](?:token|wmsAuthSign|authSign)=([^&]*)', u, re.I)
    if m and urllib.request.unquote(m.group(1)).lower() not in STATIC_TOKENS:
        return False
    return True


def as_sources(raw):
    out, seen = [], set()

    def push(title, url):
        if not is_playable_url(url) or url in seen:
            return
        seen.add(url)
        out.append({'title': str(title or '').strip() or f'سرور {len(out) + 1}',
                    'url': url})

    if isinstance(raw, str):
        push('', raw)
    elif isinstance(raw, list):
        for item in raw:
            if isinstance(item, str):
                push('', item)
            elif isinstance(item, dict):
                push(item.get('title'), item.get('url'))
    out.sort(key=lambda s: host_rank(s['url']))
    return out[:4]


def normalize_channel(raw):
    if not isinstance(raw, dict):
        return None
    wid = raw.get('id')
    if isinstance(wid, (int, float)):
        cid = f'fa:{int(wid)}'
    elif isinstance(raw.get('id'), str) and raw.get('id'):
        cid = raw['id']
    else:
        return None
    name = str(raw.get('name') or '').strip()
    if not name:
        return None
    src = raw.get('url')
    sources = as_sources(
        ([{'title': '', 'url': src}] + list(raw.get('sources') or []))
        if src is not None else raw.get('sources'))
    if not sources:
        return None
    cats = []
    if isinstance(raw.get('categories'), list):
        cats = [normalize_category(c) for c in raw['categories']]
    elif raw.get('categoryEn') is not None:
        cats = [normalize_category(raw.get('categoryEn'))]
    elif raw.get('category') is not None:
        cats = [normalize_category(raw.get('category'))]
    cats = [c for c in dict.fromkeys(cats) if c != 'other'] or ['other']
    return {
        'id': cid,
        'name': name,
        'nameEn': str(raw.get('nameEn') or name).strip(),
        'logo': raw.get('image') or raw.get('logo') or '',
        'cats': cats,
        'sources': sources,
        'vpn': raw.get('vpn') is True,
        'fa': (raw.get('origin') in ('fa', None)) or bool(raw.get('iran')),
    }


def proxied(url):
    return f'{HLS_PROXY}/?u={urllib.request.quote(url, safe="")}' if url.startswith('http://') else url


def fetch_bytes(url, timeout=25):
    req = urllib.request.Request(url, headers=UA)
    with urllib.request.urlopen(req, timeout=timeout) as r:
        return r.read()


def download(url, dest, timeout=30):
    try:
        data = fetch_bytes(url, timeout)
        if len(data) < 500:
            return False
        with open(dest, 'wb') as f:
            f.write(data)
        return True
    except Exception:
        return False


def build_channels():
    worker = json.load(open(WORKER_PATH))
    generated = worker.get('generatedAt', '')
    raw_list = worker.get('channels', [])
    chans, seen = {}, []

    def add(ch):
        if not ch or ch['id'] in chans:
            return
        chans[ch['id']] = ch
        seen.append(ch['id'])

    for item in raw_list:
        add(normalize_channel(item))
    n_worker = len(seen)
    bundled = json.load(open(f'{NOIR}/src/data/tv-channels.json'))
    for item in bundled:
        add(normalize_channel(item))
    n_bundled = len(seen) - n_worker
    extra = json.load(open(f'{NOIR}/src/data/tv-extra.json'))
    for item in extra:
        add(normalize_channel(item))
    n_extra = len(seen) - n_worker - n_bundled

    # extra servers: Iranian playlist (by Persian or English name) + extra servers (by id)
    by_name = {}
    for c in chans.values():
        by_name[c['name']] = c
        by_name[c['name'].lower()] = c
        by_name[(c.get('nameEn') or '').lower()] = c
    iran = json.load(open(f'{NOIR}/src/data/tv-iran.json'))
    n_iran_added = 0
    for name, urls in iran.items():
        ch = by_name.get(name) or by_name.get(name.lower())
        if not ch:
            continue
        for u in urls:
            if is_playable_url(u) and all(s['url'] != u for s in ch['sources']):
                ch['sources'].append({'title': 'سرور ایران', 'url': u})
                n_iran_added += 1
    extra_src = json.load(open(f'{NOIR}/src/data/tv-sources.json'))
    for cid, urls in extra_src.items():
        ch = chans.get(cid)
        if not ch:
            continue
        for u in urls:
            if is_playable_url(u) and all(s['url'] != u for s in ch['sources']):
                ch['sources'].append({'title': 'سرور اضافه', 'url': u})
    for ch in chans.values():
        ch['sources'] = sorted(ch['sources'], key=lambda s: host_rank(s['url']))[:4]

    # exclude adult (catalogue tag, or the adult shelf file)
    adult_ids = set()
    try:
        for item in json.load(open(f'{NOIR}/src/data/tv-adult.json')):
            if isinstance(item, dict) and item.get('id'):
                adult_ids.add(item['id'])
    except FileNotFoundError:
        pass
    final = [c for c in chans.values()
             if 'adult' not in c['cats'] and c['id'] not in adult_ids]
    final.sort(key=lambda c: (not c['fa'], c['name']))
    print(f'channels: worker {n_worker} + bundled {n_bundled} + extra {n_extra} '
          f'= {len(chans)}; after adult exclusion {len(final)}; '
          f'iran servers added {n_iran_added}')

    # logos: download locally, keep the remote URL when a download fails
    os.makedirs(f'{SITE}/data/logos', exist_ok=True)

    def logo_job(ch):
        url = ch.get('logo') or ''
        if not url:
            return
        ext = '.png' if '.png' in url.lower() else '.jpg'
        safe = re.sub(r'[^A-Za-z0-9_-]', '_', ch['id'])
        dest = f'{SITE}/data/logos/{safe}{ext}'
        if os.path.exists(dest) and os.path.getsize(dest) > 500:
            ch['logo'] = f'data/logos/{safe}{ext}'
            return
        if download(url, dest):
            ch['logo'] = f'data/logos/{safe}{ext}'

    with ThreadPoolExecutor(max_workers=8) as ex:
        list(ex.map(logo_job, final))
    n_local = sum(1 for c in final if c.get('logo', '').startswith('data/logos/'))
    print(f'logos local: {n_local}/{len(final)}')
    return {'generatedAt': generated, 'count': len(final), 'channels': final}


# --- movies / series -------------------------------------------------------
def _strip_comments(text):
    """Remove // and /* */ comments, string-aware (URLs inside strings survive)."""
    out = []
    i, n = 0, len(text)
    sq = dq = bt = esc = False
    while i < n:
        ch = text[i]
        if esc:
            out.append(ch)
            esc = False
            i += 1
            continue
        if ch == '\\' and (sq or dq or bt):
            out.append(ch)
            esc = True
            i += 1
            continue
        if ch == "'" and not dq and not bt:
            sq = not sq
            out.append(ch)
            i += 1
            continue
        if ch == '"' and not sq and not bt:
            dq = not dq
            out.append(ch)
            i += 1
            continue
        if ch == '`' and not sq and not dq:
            bt = not bt
            out.append(ch)
            i += 1
            continue
        if not sq and not dq and not bt and ch == '/' and i + 1 < n and text[i + 1] == '/':
            while i < n and text[i] != '\n':
                i += 1
            continue
        if not sq and not dq and not bt and ch == '/' and i + 1 < n and text[i + 1] == '*':
            j = text.find('*/', i + 2)
            i = n if j < 0 else j + 2
            continue
        out.append(ch)
        i += 1
    return ''.join(out)


def split_blocks(text, array_name):
    """Top-level {...} blocks of the `export const <array_name> = [...]` array."""
    text = _strip_comments(text)
    # NB: `MediaItem[]` contains a '[' — anchor on the `= [` that opens the array.
    m = re.search(r'export const ' + re.escape(array_name) + r'\b[^=]*=\s*\[', text)
    if not m:
        return []
    blocks, depth, cur = [], 0, None
    i, n = m.end() - 1, len(text)
    sq = dq = bt = esc = False
    while i < n:
        ch = text[i]
        if esc:
            esc = False
        elif ch == '\\' and (sq or dq or bt):
            esc = True
        elif ch == "'" and not dq and not bt:
            sq = not sq
        elif ch == '"' and not sq and not bt:
            dq = not dq
        elif ch == '`' and not sq and not dq:
            bt = not bt
        elif not sq and not dq and not bt:
            if ch == '{':
                if depth == 0:
                    cur = i
                depth += 1
            elif ch == '}':
                depth -= 1
                if depth == 0 and cur is not None:
                    blocks.append(text[cur:i + 1])
                    cur = None
            elif ch == ']' and depth == 0:
                break
        i += 1
    return blocks


def _str_field(block, name):
    m = re.search(name + r":\s*'((?:[^'\\]|\\.)*)'", block, re.S)
    return m.group(1).replace("\\'", "'") if m else ''


def _num_field(block, name):
    m = re.search(name + r":\s*([\d.]+)", block)
    return float(m.group(1)) if m else 0


def parse_curated(path, typ, array_name):
    text = open(path, encoding='utf-8').read()
    out = []
    for block in split_blocks(text, array_name):
        tmdb = _num_field(block, 'tmdbId')
        if not tmdb:
            continue
        title_fa = _str_field(block, 'titleFa')
        title = _str_field(block, 'title')
        genres = []
        gm = re.search(r"genres:\s*\[([^\]]*)\]", block, re.S)
        if gm:
            genres = re.findall(r"'([^']+)'", gm.group(1))
        dm = re.search(r"director:\s*\{([^}]*)\}", block, re.S)
        director_fa = ''
        if dm:
            dm2 = re.search(r"nameFa:\s*'([^']*)'", dm.group(1))
            director_fa = dm2.group(1) if dm2 else ''
        out.append({
            'tmdbId': int(tmdb),
            'type': typ,
            'titleFa': title_fa or title,
            'title': title or title_fa,
            'year': int(_num_field(block, 'year') or 0),
            'rating': _num_field(block, 'imdb'),
            'runtime': int(_num_field(block, 'runtime') or 0),
            'genres': genres,
            'synopsis': _str_field(block, 'synopsis'),
            'directorFa': director_fa,
            'posterSlug': _str_field(block, 'posterSlug'),
        })
    return out


def yt_search(title):
    from urllib.parse import quote_plus
    return ('https://www.youtube.com/results?search_query=' +
            quote_plus(f'{title} trailer'))


def build_movies():
    os.makedirs(f'{SITE}/posters', exist_ok=True)
    curated = (parse_curated(f'{NOIR}/src/data/films.ts', 'movie', 'FILMS') +
               parse_curated(f'{NOIR}/src/data/films-2026.ts', 'movie', 'FILMS_2026') +
               parse_curated(f'{NOIR}/src/data/series.ts', 'tv', 'SERIES'))
    offline = json.load(open(f'{NOIR}/src/data/offline-catalog.json'))
    off_by_id = {row['i']: row for row in offline if isinstance(row, dict)}
    items, seen = [], set()

    def poster_for(tmdb, slug):
        # 1) the curated local poster (NOIR public/posters/<slug>)
        if slug:
            for cand in (f'{NOIR}/public/posters/{slug}.jpg',
                         f'{NOIR}/public/posters/{slug}-342.webp'):
                if os.path.exists(cand):
                    ext = '.jpg' if cand.endswith('.jpg') else '.webp'
                    dest = f'{SITE}/posters/{tmdb}{ext}'
                    if not os.path.exists(dest):
                        import shutil
                        shutil.copyfile(cand, dest)
                    return f'posters/{tmdb}{ext}'
        # 2) TMDB w342 download
        row = off_by_id.get(tmdb)
        if row and row.get('p'):
            dest = f'{SITE}/posters/{tmdb}.jpg'
            if not os.path.exists(dest):
                download(f'https://image.tmdb.org/t/p/w342{row["p"]}', dest)
            if os.path.exists(dest) and os.path.getsize(dest) > 500:
                return f'posters/{tmdb}.jpg'
            return f'https://image.tmdb.org/t/p/w342{row["p"]}'
        return ''

    for c in curated:
        if c['tmdbId'] in seen:
            continue
        seen.add(c['tmdbId'])
        items.append({
            'id': f"{c['type']}-{c['tmdbId']}", 'type': c['type'],
            'titleFa': c['titleFa'], 'title': c['title'], 'year': c['year'],
            'rating': c['rating'], 'runtime': c['runtime'],
            'genres': c['genres'], 'synopsis': c['synopsis'],
            'directorFa': c['directorFa'],
            'poster': poster_for(c['tmdbId'], c['posterSlug']),
            'trailer': yt_search(c['title']),
        })
    n_curated = len(items)

    ranked = sorted((r for r in offline if isinstance(r, dict) and r.get('p')),
                    key=lambda r: (-(r.get('r') or 0), -(r.get('y') or 0)))
    want = {'movie': 150, 'tv': 70}
    got = {'movie': 0, 'tv': 0}
    jobs = []
    for row in ranked:
        ty = row.get('ty')
        if ty not in want or got[ty] >= want[ty]:
            continue
        if row['i'] in seen or (row.get('r') or 0) < 7.0:
            continue
        seen.add(row['i'])
        got[ty] += 1
        jobs.append(row)
    print(f'movies: curated {n_curated}, offline picks {len(jobs)} '
          f'(movie {got["movie"]}, tv {got["tv"]}) — downloading posters…')

    def poster_job(row):
        dest = f"{SITE}/posters/{row['i']}.jpg"
        if not (os.path.exists(dest) and os.path.getsize(dest) > 500):
            download(f"https://image.tmdb.org/t/p/w342{row['p']}", dest)
        ok = os.path.exists(dest) and os.path.getsize(dest) > 500
        return row, (f"posters/{row['i']}.jpg" if ok else
                     f"https://image.tmdb.org/t/p/w342{row['p']}")

    with ThreadPoolExecutor(max_workers=8) as ex:
        for row, poster in ex.map(poster_job, jobs):
            items.append({
                'id': f"{row.get('ty')}-{row['i']}", 'type': row.get('ty'),
                'titleFa': row.get('t') or '', 'title': row.get('o') or row.get('t') or '',
                'year': row.get('y') or 0, 'rating': row.get('r') or 0,
                'runtime': 0, 'genres': row.get('g') or [], 'synopsis': '',
                'directorFa': '', 'poster': poster,
                'trailer': yt_search(row.get('o') or row.get('t') or ''),
            })
    items.sort(key=lambda m: (-(m['rating'] or 0), -(m['year'] or 0)))
    print(f'movies total: {len(items)} '
          f'({sum(1 for m in items if m["type"] == "movie")} movies, '
          f'{sum(1 for m in items if m["type"] == "tv")} series)')
    return {'count': len(items), 'items': items}


# --- free legal VOD --------------------------------------------------------
ARCHIVE_CANDIDATES = [
    'Night_of_the_Living_Dead', 'his_girl_friday', 'house_on_haunted_hill_ipod',
    'TheFastandtheFuriousJohnIreland1954goofyrip', 'charlie_chaplin_film_fest',
    'VoyagetothePlanetofPrehistoricWomen', 'Nosferatu', 'Metropolis1927',
    'The_General_1926', 'Sherlock_Jr_1924', 'SafetyLast', 'TheKid',
    'AtriptoTheMoon', 'BattleshipPotemkin', 'ManwithaMovieCamera',
    'SteamboatBillJr', 'TheCabinetofDrCaligari', 'ThePhantomOfTheOpera1925',
]


def head_ok(url, timeout=25):
    try:
        req = urllib.request.Request(url, headers={**UA, 'Range': 'bytes=0-1023'})
        with urllib.request.urlopen(req, timeout=timeout) as r:
            return r.status in (200, 206)
    except Exception:
        return False


def build_archive():
    out = []
    for ident in ARCHIVE_CANDIDATES:
        if len(out) >= 12:
            break
        try:
            meta = json.loads(fetch_bytes(f'https://archive.org/metadata/{ident}').decode('utf-8'))
        except Exception:
            continue
        files = meta.get('files', [])
        mp4s = [f for f in files if f.get('name', '').lower().endswith('.mp4')]
        if not mp4s:
            continue
        pref = [f for f in mp4s if '512kb' in f['name']]
        chosen = pref[0] if pref else min(mp4s, key=lambda f: f.get('size', 1 << 62))
        url = f"https://archive.org/download/{ident}/{urllib.request.quote(chosen['name'])}"
        if not head_ok(url):
            continue
        thumb = ''
        for f in files:
            if f.get('format') == 'Thumbnail' or f['name'].endswith('_thumb.jpg'):
                dest = f'{SITE}/posters/arch-{ident}.jpg'
                if download(f"https://archive.org/download/{ident}/{urllib.request.quote(f['name'])}", dest):
                    thumb = f'posters/arch-{ident}.jpg'
                break
        if not thumb:
            thumb = f'https://archive.org/services/img/{ident}'
        title = (meta.get('metadata') or {}).get('title') or ident
        if isinstance(title, list):
            title = title[0]
        out.append({'source': 'archive', 'id': f'arch-{ident}', 'title': str(title),
                    'desc': 'فیلم کلاسیک — مالکیت عمومی (public domain)',
                    'thumb': thumb, 'url': url, 'kind': 'mp4'})
    print(f'archive.org films verified: {len(out)}')
    return out


def build_ted():
    lines = open('/tmp/ted.m3u', encoding='utf-8').read().splitlines()
    entries = []
    pending = None
    for line in lines:
        if line.startswith('#EXTINF'):
            m = re.search(r'tvg-logo="([^"]*)"', line)
            title = line.rsplit(',', 1)[-1].strip()
            pending = {'logo': m.group(1) if m else '',
                       'title': html.unescape(title)}
        elif line.startswith('https://hls.ted.com') and pending:
            pending['url'] = line.strip()
            entries.append(pending)
            pending = None
    step = max(1, len(entries) // 12)
    picks, seen_topics = [], set()
    for e in entries[::step]:
        if len(picks) >= 12:
            break
        picks.append(e)
    out = []
    for i, e in enumerate(picks):
        try:
            req = urllib.request.Request(e['url'], headers=UA)
            with urllib.request.urlopen(req, timeout=20) as r:
                if r.status != 200 or b'#EXTM3U' not in r.read(300):
                    continue
        except Exception:
            continue
        thumb = ''
        if e.get('logo'):
            dest = f'{SITE}/posters/ted-{i}.jpg'
            if download(e['logo'], dest):
                thumb = f'posters/ted-{i}.jpg'
        out.append({'source': 'ted', 'id': f'ted-{i}', 'title': e['title'],
                    'desc': 'سخنرانی TED', 'thumb': thumb,
                    'url': e['url'], 'kind': 'hls'})
    print(f'TED talks verified: {len(out)} (from {len(entries)} in the list)')
    return out


def thumb_bright(path, threshold=10):
    """True if a downloaded thumbnail is not (near-)black. archive.org's own
    __ia_thumb.jpg is a black frame for some items — those look broken on a TV."""
    try:
        from PIL import Image
        im = Image.open(path).convert('L').resize((8, 8))
        return sum(im.getdata()) / 64 > threshold
    except Exception:
        return True


def make_placeholder():
    """Generic dark/gold thumbnail for items whose own artwork is unusable."""
    dest = f'{SITE}/posters/arch-placeholder.jpg'
    if os.path.exists(dest):
        return dest
    from PIL import Image, ImageDraw
    im = Image.new('RGB', (360, 540), (22, 22, 28))
    d = ImageDraw.Draw(im)
    d.rectangle([10, 10, 350, 530], outline=(201, 162, 39), width=6)
    d.polygon([(150, 210), (150, 330), (250, 270)], fill=(201, 162, 39))
    im.save(dest, quality=85)
    return dest


def build_vod():
    items = build_archive() + build_ted()
    make_placeholder()
    for it in items:
        if it['source'] == 'archive' and it.get('thumb', '').startswith('posters/arch-'):
            p = f"{SITE}/{it['thumb']}"
            if os.path.exists(p) and not thumb_bright(p):
                it['thumb'] = 'posters/arch-placeholder.jpg'
    return {'count': len(items), 'items': items}


# --- main ------------------------------------------------------------------
def main():
    os.makedirs(f'{SITE}/data', exist_ok=True)
    os.makedirs(f'{SITE}/posters', exist_ok=True)
    os.makedirs(f'{SITE}/vendor', exist_ok=True)
    if not os.path.exists(WORKER_PATH):
        try:
            data = fetch_bytes('https://api.iptvdark.workers.dev/channels.json', 30)
            open(WORKER_PATH, 'wb').write(data)
        except Exception as e:
            print('WARNING: live worker catalogue unreachable, bundled only:', e)
            json.dump({'generatedAt': '', 'channels': []}, open(WORKER_PATH, 'w'))
    channels = build_channels()
    json.dump(channels, open(f'{SITE}/data/channels.json', 'w', encoding='utf-8'),
              ensure_ascii=False, indent=1)
    movies = build_movies()
    json.dump(movies, open(f'{SITE}/data/movies.json', 'w', encoding='utf-8'),
              ensure_ascii=False, indent=1)
    vod = build_vod()
    json.dump(vod, open(f'{SITE}/data/vod.json', 'w', encoding='utf-8'),
              ensure_ascii=False, indent=1)
    import shutil
    shutil.copyfile('/tmp/hls.min.js', f'{SITE}/vendor/hls.min.js')
    hls_head = open('/tmp/hls.min.js', encoding='utf-8', errors='replace').read()
    m = re.search(r'version\s+(\d+\.\d+\.\d+)', hls_head)
    manifest = {
        'built': '2026-11-25',
        'channels': channels['count'],
        'channelsGeneratedAt': channels.get('generatedAt'),
        'movies': movies['count'],
        'vod': vod['count'],
        'hlsJs': m.group(1) if m else 'vendored (version string not found in header)',
        'leftOut': [
            'Arte: its HLS manifests (manifest-arte.akamaized.net) answer HTTP 403 '
            'from this network, so Arte did not verify live and was left out.',
            'Adult channels (tv-adult.json, 13 channels): excluded from the TV grid.',
            'Any stream with a signed token URL: dropped by the playability rule.',
        ],
    }
    json.dump(manifest, open(f'{SITE}/build-manifest.json', 'w', encoding='utf-8'),
              ensure_ascii=False, indent=1)
    print(json.dumps(manifest, ensure_ascii=False, indent=1))


if __name__ == '__main__':
    main()

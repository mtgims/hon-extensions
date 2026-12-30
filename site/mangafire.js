// @ts-check
// MangaFire (mangafire.to), through the API its own pages use. Every API address carries a
// signature, an HMAC under a key the site's script brings, and most answers come encrypted
// (AES-GCM over deflated JSON) under a second one. Both change with the site's daily rebuild, so
// they're read from its script in a hidden page (host.browser.run). Cloudflare checks every
// request, and the site sometimes asks for its own picture captcha, which Hon shows.
// Based on Keiyoushi's MangaFire extension for Mihon
// (https://github.com/keiyoushi/extensions-source, src/all/mangafire), Apache-2.0; rewritten for Hon.

const VERSION = '1.2.1';
const SITE = 'https://mangafire.to';
const LIMIT = 50;
const LANGUAGES = [['en', 'English'], ['es', 'Español'], ['es-la', 'Español (Latinoamérica)'], ['fr', 'Français'], ['ja', '日本語'], ['pt', 'Português'], ['pt-br', 'Português (Brasil)']];
const TYPES = ['manga', 'manhwa', 'manhua', 'other'];
const STATUSES = [['ongoing', 'releasing'], ['completed', 'finished'], ['hiatus', 'on_hiatus'], ['cancelled', 'discontinued'], ['upcoming', 'not_yet_released']];
const RATINGS = ['safe', 'suggestive', 'erotica', 'pornographic'];
// The site's ids, from its /api/v2/filter-options.
/** @type {Record<string, string>} */
const GENRES = {
  action: '1', adult: '268929', adventure: '78', 'boys love': '4', comedy: '5', crime: '268921', drama: '6', ecchi: '7', fantasy: '79',
  'girls love': '9', hentai: '268930', historical: '268922', horror: '530', isekai: '13', 'magical girls': '268923', mature: '268931',
  mecha: '19', medical: '268924', mystery: '22', philosophical: '268925', psychological: '536', romance: '26', 'sci-fi': '28',
  'slice of life': '538', smut: '268932', sports: '34', superhero: '268926', thriller: '38', tragedy: '268927', wuxia: '268928',
};
/** @type {Record<string, string>} */
const DEMOGRAPHICS = { josei: '268919', kodomo: '340652', seinen: '268920', shoujo: '268917', shounen: '268918' };
/** @type {Record<string, string>} */
const THEMES = {
  aliens: '268933', animals: '268934', cooking: '268935', crossdressing: '268936', delinquents: '268937', demons: '268938', genderswap: '268939',
  ghosts: '268940', gyaru: '268941', harem: '268942', incest: '268943', loli: '268944', mafia: '268945', magic: '268946', 'martial arts': '268947',
  military: '268948', 'monster girls': '268949', monsters: '268950', music: '268951', ninja: '268952', 'office workers': '268953', police: '268954',
  'post-apocalyptic': '268955', reincarnation: '268956', 'reverse harem': '268957', samurai: '268958', 'school life': '268959', shota: '268960',
  supernatural: '268961', survival: '268962', 'time travel': '268963', 'traditional games': '268964', vampires: '268965', 'video games': '268966',
  villainess: '268967', 'virtual reality': '268968', zombies: '268969',
};

/** @typedef {{ prefix: string, sign: string, data: string }} Keys */

// The page Hon loads in place of the site's: it catches the keys as the site's script hands
// them to WebCrypto, then has that script sign one address to learn the signature's prefix.
// It must be a page of its own, since on the site's pages the script has already run.
/** @param {string} script */
const keysPage = (script) => `<script type="module">
const keys = {};
const importKey = SubtleCrypto.prototype.importKey;
SubtleCrypto.prototype.importKey = function (format, key, algorithm) {
  keys[algorithm.name ?? algorithm] = Array.from(new Uint8Array(key), (b) => b.toString(16).padStart(2, '0')).join('');
  return importKey.apply(this, arguments);
};
try {
  const site = await import(${JSON.stringify(script)});
  const sign = Object.values(site).find((v) => typeof v === 'function' && v.length === 2);
  if (!sign) throw new Error('no signing function in the script');
  const { url } = await sign({ url: location.origin + '/api/v2/me' }, (c) => c.url);
  const prefix = new URL(url).searchParams.get('vrf').split('.')[0];
  window.__honKeys = keys.HMAC && keys['AES-GCM'] ? { prefix, sign: keys.HMAC, data: keys['AES-GCM'] } : { error: 'the script gave no keys' };
} catch (e) {
  window.__honKeys = { error: String(e && e.message || e) };
}
</script>`;

// Kept on disk too, so a new start of the app doesn't need the hidden page again; keys the
// site retired meanwhile are noticed at the first call and replaced.
const KEYS_TIME = 86400;

/** @type {Promise<Keys> | null} */
let reading = null;

// How far the site's clock is from the device's, once it said a signature's period was off.
let skew = 0;

/** @returns {Promise<Keys>} */
async function siteKeys() {
  /** @type {Keys | null} */
  const kept = await host.cache.get('keys');
  if (kept) return kept;
  /** @type {{ keys: Keys, until: number } | null} */
  const saved = await host.storage.get('keys');
  const left = saved ? Math.floor((saved.until - Date.now()) / 1000) : 0;
  if (saved && left > 60) {
    await host.cache.set('keys', /** @type {any} */ (saved.keys), left);
    return saved.keys;
  }
  /** @type {string | null} */
  const failed = await host.cache.get('keysFailed');
  if (typeof failed === 'string') throw host.error('site', failed + ' Try again in a minute.');
  if (!reading) reading = readKeys().finally(() => { reading = null; });
  return reading;
}

/** @returns {Promise<Keys>} */
async function readKeys() {
  try {
    const home = await host.fetch(SITE + '/', { headers: { Accept: 'text/html' } });
    if (!home.ok) throw new Error('the home page answered ' + home.status);
    const script = /https:[^"'\s]+\/polyfill-[^"'\s]+\.js/.exec(await home.text())?.[0];
    if (!script) throw new Error('no script on the home page');
    /** @type {any} */
    const got = await host.browser.run({ url: SITE + '/', html: keysPage(script), expression: 'window.__honKeys', timeout: 30000 });
    if (!got) throw new Error('the page gave no keys in time');
    if (got.error) throw new Error(String(got.error));
    if (!/^[0-9a-f]{64}$/.test(got.sign) || !/^[0-9a-f]{64}$/.test(got.data) || !/^[0-9a-z]+$/.test(got.prefix)) throw new Error('the keys look wrong');
    /** @type {Keys} */
    const keys = { prefix: got.prefix, sign: got.sign, data: got.data };
    await host.cache.set('keys', /** @type {any} */ (keys), KEYS_TIME);
    await host.storage.set('keys', /** @type {any} */ ({ keys, until: Date.now() + KEYS_TIME * 1000 }));
    return keys;
  } catch (e) {
    const err = /** @type {ExtensionHost.HostError} */ (e);
    // These say more than ours, and may change at once (a check passed).
    if (err.code === 'browser' || err.code === 'browserCheck' || err.code === 'blocked') throw e;
    const why = "Couldn't read MangaFire's keys (" + err.message + ').';
    await host.cache.set('keysFailed', why, 60);
    throw host.error('site', why);
  }
}

async function forgetKeys() {
  await host.cache.set('keys', null, 1);
  await host.storage.remove('keys');
}

/** A query string, encoded as it's sent and signed. @param {Array<[string, string | number]>} params */
const queryOf = (params) => params.map(([k, v]) => encodeURIComponent(k) + '=' + encodeURIComponent(String(v))).join('&');

/**
 * The vrf the site's script would add: the prefix, the 10-minute period since the epoch in base
 * 36, and the start of an HMAC-SHA256 of both over the address.
 * @param {Keys} keys @param {string} target path and query, as sent @param {number} now ms
 */
async function vrf(keys, target, now) {
  const period = Math.floor(now / 600000).toString(36);
  const mac = String(await host.crypto.hmac('sha256', { hex: keys.sign }, period + '\n' + target, 'base64url'));
  return keys.prefix + '.' + period + '.' + mac.slice(0, 16);
}

/** 12 bytes of IV, then AES-GCM over raw deflate. @param {Keys} keys @param {Uint8Array} body */
async function decode(keys, body) {
  const plain = await host.crypto.decrypt({ algorithm: 'aes-gcm', key: { hex: keys.data }, iv: body.subarray(0, 12), data: body.subarray(12), output: 'uint8array' });
  return host.crypto.inflate(plain, 'raw', 'utf8');
}

/**
 * A signed API call, decoded.
 * @param {string} path below /api/v2 @param {Array<[string, string | number]>} [params]
 * @param {{ keys?: boolean, captcha?: boolean, clock?: boolean }} [retried] @returns {Promise<any>}
 */
async function api(path, params = [], retried = {}) {
  const keys = await siteKeys();
  const query = queryOf(params);
  const target = '/api/v2' + path + (query ? '?' + query : '');
  const sig = await vrf(keys, target, Date.now() + skew);
  const r = await host.fetch(SITE + target + (query ? '&' : '?') + 'vrf=' + encodeURIComponent(sig), { headers: { Accept: 'application/json', Referer: SITE + '/' } });
  if (r.ok) {
    const text = r.headers['x-enc'] === '1' ? await decode(keys, await r.bytes('uint8array')) : await r.text();
    try {
      return JSON.parse(String(text));
    } catch (_) {
      throw host.error('site', 'MangaFire sent something that is not JSON.');
    }
  }
  /** @type {{ error?: string, code?: string, message?: string } | null} */
  let refusal = null;
  if ((r.headers['content-type'] || '').includes('json')) refusal = await r.json().catch(() => null);
  const why = refusal?.code || refusal?.error || '';
  if (r.status === 403 && why === 'captcha_required' && !retried.captcha) {
    // The site's own picture captcha, for you to answer; it leaves a waf_pass cookie.
    await host.browser.check(SITE + '/', { cookies: ['waf_pass'] });
    return api(path, params, { ...retried, captcha: true });
  }
  const said = Date.parse(r.headers.date || '');
  if (r.status === 403 && why === 'token_expired' && !retried.clock && Number.isFinite(said)) {
    skew = said - Date.now();
    return api(path, params, { ...retried, clock: true });
  }
  if (r.status === 403 && (why === 'key_retired' || why === 'invalid_token' || why === 'missing_token') && !retried.keys) {
    await forgetKeys();
    return api(path, params, { ...retried, keys: true });
  }
  if (r.status === 404) throw host.error('notFound', 'Not on MangaFire (removed, or a wrong link).');
  if (r.status === 429) throw host.error('limit', 'MangaFire asks to slow down. Try again in a minute.');
  if (r.status === 403) throw host.error('site', 'MangaFire refused (403' + (why ? ', ' + why : '') + "). If it asked for its captcha, answer it from the extension's page.");
  throw host.error('site', 'MangaFire answered ' + r.status + '.');
}

/** The language the user picked. */
function lang() {
  const l = String(host.settings.language || 'en');
  return LANGUAGES.some(([k]) => k === l) ? l : 'en';
}

/** @param {any} m @returns {Hon.Item} */
function toItem(m) {
  /** @type {string[]} */
  const tags = [];
  if (m.type) tags.push('type:' + String(m.type).toLowerCase());
  if (m.content_rating) tags.push('rating:' + String(m.content_rating).toLowerCase());
  const st = STATUSES.find(([, v]) => v === m.status);
  if (st) tags.push('status:' + st[0]);
  return {
    id: String(m.id),
    title: String(m.title || ''),
    thumb: m.poster?.large || m.poster?.medium || m.poster?.small || undefined,
    url: SITE + '/title/' + m.id + (m.slug ? '-' + m.slug : ''),
    kind: 'series',
    tags,
    category: m.type ? String(m.type)[0].toUpperCase() + String(m.type).slice(1) : undefined,
    posted: m.year ? m.year + '-01-01' : undefined,
  };
}

/** The parameters for the people known by this name. @param {string} name */
async function people(name) {
  const key = 'people:' + name;
  /** @type {Array<[string, string]> | null} */
  const known = await host.cache.get(key);
  if (known) return known;
  const j = await api('/tags', [['keyword', name]]);
  const all = (j.data || []).filter((/** @type {any} */ t) => t.type === 'author' || t.type === 'artist');
  const exact = all.filter((/** @type {any} */ t) => String(t.name).toLowerCase().replace(/\s*\(.*\)$/, '') === name);
  /** @type {Array<[string, string]>} */
  const ids = (exact.length ? exact : all.slice(0, 1)).map((/** @type {any} */ t) => [t.type === 'artist' ? 'artists[]' : 'authors[]', String(t.id)]);
  await host.cache.set(key, ids, 86400);
  return ids;
}

/** @param {any} c */
const chapterLabel = (c) => {
  const n = String(c.number).replace(/\.0$/, '');
  return 'Ch. ' + n + (c.name ? ' – ' + c.name : '');
};

/** @type {Hon.Extension<number>} */
var extension = {
  manifest: {
    id: 'to.mangafire',
    name: 'MangaFire',
    version: VERSION,
    support: 'https://github.com/mtgims/hon-extensions',
    api: 1,
    description: 'Search, read and download manga, manhwa and manhua from mangafire.to, in seven languages. On Linux it needs WebKitGTK (webkit2gtk-4.1) for the browser page it reads its keys from',
    requires: ['uint8array'],
    icon: 'data:image/webp;base64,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',
    site: SITE + '/',
    languages: LANGUAGES.map(([k]) => k),
    hosts: ['mangafire.to'],
    browserCheck: true,
    images: [{ host: 'mfcdn2.xyz', headers: { Referer: SITE + '/' } }, { host: 'mfcdn3.xyz', headers: { Referer: SITE + '/' } }],
    // Not documented; Mihon's extension keeps to two requests a second.
    rateLimits: [{ host: 'mangafire.to', path: '^/api/', requests: 2, seconds: 1 }],
    links: [
      { match: '^https?://(?:www\\.)?mangafire\\.to/title/([a-z0-9]+)(?:[-/?#]|$)', id: '$1' },
      { match: '^https?://(?:www\\.)?mangafire\\.to/(?:manga|read)/[^/?#]*\\.([a-z0-9]+)(?:[/?#]|$)', id: '$1' },
    ],
    settings: [
      { key: 'language', type: 'select', label: 'Language', default: 'en', help: 'The translations to list and read', options: LANGUAGES.map(([value, label]) => ({ value, label })) },
      {
        key: 'volumes', type: 'toggle', label: 'Volumes instead of chapters', default: false,
        help: 'For series the site has as volumes; others keep their chapters',
      },
    ],
    sorts: [
      { key: 'relevance:desc', label: 'Best match' },
      { key: 'chapter_updated_at:desc', label: 'Latest update' },
      { key: 'created_at:desc', label: 'Recently added' },
      { key: 'score:desc', label: 'Top rated' },
      { key: 'trending:desc', label: 'Trending' },
      { key: 'rank:asc', label: 'Rank' },
      { key: 'views_7d:desc', label: 'Most viewed this week' },
      { key: 'views_30d:desc', label: 'Most viewed this month' },
      { key: 'views_total:desc', label: 'Most viewed' },
      { key: 'follows_total:desc', label: 'Most followed' },
      { key: 'year:desc', label: 'Newest' },
      { key: 'title:asc', label: 'Title' },
    ],
    feeds: [
      { key: 'latest', label: 'Latest updates' },
      { key: 'week', label: 'Popular this week' },
      { key: 'month', label: 'Popular this month' },
      { key: 'new', label: 'Recently added' },
      { key: 'top', label: 'Top rated' },
    ],
    filters: [
      {
        key: 'ratings', type: 'multiselect', label: 'Content rating', default: [],
        help: 'None picked = every rating, adult titles included',
        options: RATINGS.map((r) => ({ value: r, label: r[0].toUpperCase() + r.slice(1) })),
      },
      { key: 'types', type: 'multiselect', label: 'Type', default: [], help: 'None picked = any', options: TYPES.map((t) => ({ value: t, label: t[0].toUpperCase() + t.slice(1) })) },
      { key: 'statuses', type: 'multiselect', label: 'Status', default: [], help: 'None picked = any', options: STATUSES.map(([k]) => ({ value: k, label: k[0].toUpperCase() + k.slice(1) })) },
      { key: 'matchAll', type: 'toggle', label: 'Every genre and theme', default: true, help: 'Off: titles with any of them' },
      { key: 'minChapters', type: 'number', label: 'Fewest chapters', help: 'Empty = any' },
      { key: 'yearFrom', type: 'number', label: 'Released in or after', help: 'Empty = any' },
      { key: 'yearTo', type: 'number', label: 'Released in or before', help: 'Empty = any' },
    ],
    capabilities: ['suggest'],
  },

  /** @param {Hon.Query} q @param {number | null} cursor @returns {Promise<Hon.Page<number>>} */
  async search(q, cursor) {
    const page = cursor || 1;
    const f = q.filters || {};
    /** @param {ExtensionHost.Json | undefined} v @returns {string[]} */
    const list = (v) => (Array.isArray(v) ? v.map(String) : []);
    let ratings = list(f.ratings), types = list(f.types), statuses = list(f.statuses);
    /** @type {Array<[string, string | number]>} */
    const params = [['languages[]', lang()], ['page', page], ['limit', LIMIT]];
    const text = q.text.trim();
    if (text) params.push(['keyword', text]);
    for (const [given, on] of /** @type {const} */ ([[q.include, true], [q.exclude, false]])) {
      for (const t of given) {
        const i = t.indexOf(':'), ns = i < 0 ? '' : t.slice(0, i), name = (i < 0 ? t : t.slice(i + 1)).trim().toLowerCase();
        if ((ns === 'genre' || !ns || (ns === 'theme' && !THEMES[name])) && GENRES[name]) params.push([on ? 'genres_in[]' : 'genres_ex[]', GENRES[name]]);
        else if ((ns === 'genre' || ns === 'demographic' || !ns) && DEMOGRAPHICS[name] && on) params.push(['demographics[]', DEMOGRAPHICS[name]]);
        else if ((ns === 'theme' || !ns) && THEMES[name] && on) params.push(['theme_ids[]', THEMES[name]]);
        else if ((ns === 'author' || ns === 'artist') && on) {
          const ids = await people(name);
          if (!ids.length) throw host.error('site', 'MangaFire knows nobody called "' + name + '".');
          for (const [k, id] of ids) params.push([k, id]);
        } else if (ns === 'type' && on) types = TYPES.filter((x) => x === name);
        else if (ns === 'status' && on) statuses = STATUSES.filter(([k]) => k === name).map(([k]) => k);
        else if (ns === 'rating' && on) ratings = RATINGS.filter((x) => x === name);
        // Leaving out a theme, a demographic, an author or a status is up to the user's own rules in Hon.
        else if (on) throw host.error('site', 'MangaFire has no tag "' + t + '".');
      }
    }
    if (params.some(([k]) => k.startsWith('genres_') || k === 'theme_ids[]')) {
      const mode = f.matchAll === false ? 'or' : 'and';
      params.push(['genres_mode', mode], ['theme_mode', mode]);
    }
    for (const r of ratings) params.push(['content_ratings[]', r]);
    for (const t of types) params.push(['types[]', t]);
    for (const s of statuses) {
      const v = STATUSES.find(([k]) => k === s)?.[1];
      if (v) params.push(['statuses[]', v]);
    }
    if (f.minChapters) params.push(['min_chap', Number(f.minChapters)]);
    if (f.yearFrom) params.push(['year_from', Number(f.yearFrom)]);
    if (f.yearTo) params.push(['year_to', Number(f.yearTo)]);
    const feedSort = /** @type {Record<string, string>} */ ({
      latest: 'chapter_updated_at:desc', week: 'views_7d:desc', month: 'views_30d:desc', new: 'created_at:desc', top: 'score:desc',
    })[q.feed];
    const sort = feedSort || q.sort || (text ? 'relevance:desc' : 'chapter_updated_at:desc');
    const [key, dir] = sort.split(':');
    params.push(['order[' + key + ']', dir || 'desc']);
    const j = await api('/titles', params);
    return { items: (j.data || []).map(toItem), next: j.meta?.has_more ? page + 1 : null, total: Number(j.meta?.total) || undefined };
  },

  /** @param {string} id @returns {Promise<Hon.Item>} */
  async item(id) {
    if (!/^[a-z0-9]+$/.test(id)) throw host.error('notFound', 'Not a MangaFire series.');
    const l = lang();
    const d = (await api('/titles/' + id)).data;
    /** @type {string[]} */
    const tags = [];
    for (const g of d.genres || []) tags.push('genre:' + String(g.name).toLowerCase());
    for (const g of d.demographics || []) tags.push('genre:' + String(g.name).toLowerCase());
    for (const g of d.themes || []) tags.push('theme:' + String(g.name).toLowerCase());
    for (const a of d.authors || []) tags.push('author:' + String(a.name).toLowerCase());
    for (const a of d.artists || []) tags.push('artist:' + String(a.name).toLowerCase());
    if (d.type) tags.push('type:' + String(d.type).toLowerCase());
    const st = STATUSES.find(([, v]) => v === d.status);
    if (st) tags.push('status:' + st[0]);
    if (d.content_rating) tags.push('rating:' + String(d.content_rating).toLowerCase());

    /** @type {Hon.Chapter[]} */
    let chapters = [];
    /** @param {string} what @returns {Promise<any[]>} */
    const all = async (what) => {
      /** @param {number} page */
      const listed = (page) => api('/titles/' + id + '/' + what, [['language', l], ['order', 'asc'], ['page', page], ['limit', 200], ['with_total', 1]]);
      const first = await listed(1);
      /** @type {any[]} */
      let rows = first.data || [];
      for (let p = 2; p <= Number(first.meta?.last_page || 1); p++) rows = rows.concat((await listed(p)).data || []);
      return rows;
    };
    if (host.settings.volumes && d.has_volumes) {
      chapters = (await all('volumes')).map((/** @type {any} */ x) => ({
        id: 'v' + x.id,
        title: 'Vol. ' + x.number + (x.name ? ' – ' + x.name : ''),
        number: Number(x.number),
        language: l,
      }));
    }
    if (!chapters.length) {
      chapters = (await all('chapters')).map((c) => ({
        id: String(c.id),
        title: chapterLabel(c),
        number: Number.isFinite(Number(c.number)) ? Number(c.number) : undefined,
        posted: c.created_at ? Number(c.created_at) * 1000 : undefined,
        language: c.language || l,
        groups: c.type ? [c.type === 'official' ? 'Official' : 'Unofficial'] : [],
      }));
    }
    const alts = (d.alt_titles || []).filter((/** @type {string} */ t) => t && t !== d.title);
    const synopsis = String(d.synopsis_html || '').replace(/<br\s*\/?>/gi, '\n').replace(/<\/p>\s*<p[^>]*>/gi, '\n\n').replace(/<[^>]+>/g, '')
      .replace(/&amp;/g, '&').replace(/&quot;/g, '"').replace(/&#0?39;/g, "'").replace(/&lt;/g, '<').replace(/&gt;/g, '>').trim();
    return {
      id: String(d.id),
      title: String(d.title || ''),
      altTitle: alts[0],
      altTitles: alts,
      thumb: d.poster?.large || d.poster?.medium || undefined,
      url: SITE + '/title/' + d.id + (d.slug ? '-' + d.slug : ''),
      kind: 'series',
      tags: [...new Set(tags)],
      category: d.type ? String(d.type)[0].toUpperCase() + String(d.type).slice(1) : undefined,
      // Out of 10.
      rating: Number(d.rating?.count) > 0 ? Math.round(Number(d.rating.average) * 5) / 10 : undefined,
      posted: d.year ? d.year + '-01-01' : undefined,
      description: [synopsis, alts.length ? 'Also known as: ' + alts.join(' · ') : ''].filter(Boolean).join('\n\n') || undefined,
      chapters,
    };
  },

  /** @param {{ id: string, chapter: string | null }} req @returns {Promise<Hon.Image[]>} */
  async pages(req) {
    if (!req.chapter) throw host.error('site', 'Pick a chapter of this series.');
    const path = req.chapter.startsWith('v') ? '/volumes/' + req.chapter.slice(1) : '/chapters/' + req.chapter;
    const pages = (await api(path)).data?.pages?.items || [];
    if (!pages.length) throw host.error('site', 'MangaFire has no pages for this chapter.');
    // The image servers (mfcdn1, mfcdn2, …) change; each wants the site as Referer.
    return pages.map((/** @type {any} */ p) => ({ url: String(p.url), headers: { Referer: SITE + '/' } }));
  },

  /** @param {string} text */
  async suggest(text) {
    const t = text.trim().toLowerCase();
    if (!t) return [];
    return [
      ...Object.keys(GENRES).map((g) => 'genre:' + g), ...Object.keys(DEMOGRAPHICS).map((g) => 'genre:' + g), ...Object.keys(THEMES).map((g) => 'theme:' + g), ...TYPES.map((x) => 'type:' + x),
      ...STATUSES.map(([k]) => 'status:' + k), ...RATINGS.map((r) => 'rating:' + r),
    ]
      .filter((k) => k.includes(t))
      .sort((a, b) => Number(!a.split(':')[1].startsWith(t)) - Number(!b.split(':')[1].startsWith(t)) || a.length - b.length || a.localeCompare(b))
      .slice(0, 20)
      .map((tag) => ({ tag }));
  },

  tests: {
    async 'latest updates list series with covers'() {
      /** @type {Hon.Page} */
      const r = await this.search({ text: '', include: [], exclude: [], sort: '', feed: 'latest', minPages: 0, maxPages: 0, filters: {} }, null);
      if (r.items.length < LIMIT) throw new Error('only ' + r.items.length + ' listed');
      if (!r.items.every((i) => i.thumb)) throw new Error('no covers');
    },
    async 'a series opens with chapters, and a chapter has pages'() {
      /** @type {Hon.Page} */
      const r = await this.search({ text: '', include: [], exclude: [], sort: '', feed: 'month', minPages: 0, maxPages: 0, filters: {} }, null);
      // A title can be listed before its first chapter: take the first of five that has some.
      let item;
      for (const i of r.items.slice(0, 5)) {
        item = await this.item(i.id);
        if (item.chapters?.length) break;
      }
      if (!item?.chapters?.length) throw new Error('no chapters');
      const pages = await this.pages({ id: item.id, chapter: item.chapters[0].id });
      if (!pages.length || !String(pages[0].url).startsWith('https://')) throw new Error('bad pages');
    },
  },
};

// For the offline tests.
var mangafireInternals = { vrf, decode, queryOf, keysPage, toItem };

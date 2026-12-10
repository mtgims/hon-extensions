// @ts-check
// Comix (comix.ws, formerly comix.to).
// Based on Keiyoushi's Comix extension for Mihon (https://github.com/keiyoushi/extensions-source,
// src/en/comix), Apache-2.0; rewritten in JavaScript for Hon.
// Its API wants every request signed with a key that only the site's own script gives out, in
// a browser, and answers in a scrambled, deflated form. The key comes from a hidden page
// (host.browser.run); the site's own check (Turnstile) is shown to the user when it asks.

const VERSION = '1.1.4';
// comix.to now only sends people to these (its /user/domain-move page, December 2026).
const MIRRORS = ['comix.ws', 'comix.li', 'comix.st'];
const RATINGS = ['safe', 'suggestive', 'erotica', 'pornographic'];
const TYPES = ['manga', 'manhwa', 'manhua', 'other'];
const STATUSES = [['releasing', 'Releasing'], ['finished', 'Finished'], ['on_hiatus', 'On hiatus'], ['discontinued', 'Discontinued'], ['not_yet_released', 'Not yet released']];

// The site's term ids, from its browse page (as in Mihon's Filters.kt).
/** @type {Record<string, string>} */
const GENRES = {
  action: '6', adult: '87264', adventure: '7', 'boys love': '8', comedy: '9', crime: '10', drama: '11', ecchi: '87265',
  fantasy: '12', 'girls love': '13', harem: '40', hentai: '87266', historical: '14', horror: '15', isekai: '16',
  'magical girls': '17', mature: '87267', mecha: '18', medical: '19', mystery: '20', philosophical: '21',
  psychological: '22', romance: '23', 'sci-fi': '24', 'slice of life': '25', smut: '87268', sports: '26',
  superhero: '27', thriller: '28', tragedy: '29', wuxia: '30',
};
/** @type {Record<string, string>} */
const FORMATS = {
  '4-koma': '93164', adaptation: '93167', anthology: '93165', 'award winning': '93166', doujinshi: '93168',
  'full color': '93172', 'long strip': '93170', oneshot: '93169', 'web comic': '93171',
};
/** @type {Record<string, string>} */
const DEMOGRAPHICS = { shoujo: '1', shounen: '2', josei: '3', seinen: '4' };

const BROWSE_LIMIT = 28;
const CHAPTER_LIMIT = 100;
const MASK_SIZE = 1024;
const WAF_CHALLENGE = '/@waf/challenge';
const WAF_COOKIE = 'waf_pass';
const MOVED = '/user/domain-move';

function site() {
  const m = String(host.settings.mirror || MIRRORS[0]);
  return 'https://' + (MIRRORS.includes(m) ? m : MIRRORS[0]);
}
const api = () => site() + '/api/v1';

// ---- The site key: SHA-256 states for an HMAC, and a mask for the answers ----

const K = [
  0x428a2f98, 0x71374491, 0xb5c0fbcf, 0xe9b5dba5, 0x3956c25b, 0x59f111f1, 0x923f82a4, 0xab1c5ed5,
  0xd807aa98, 0x12835b01, 0x243185be, 0x550c7dc3, 0x72be5d74, 0x80deb1fe, 0x9bdc06a7, 0xc19bf174,
  0xe49b69c1, 0xefbe4786, 0x0fc19dc6, 0x240ca1cc, 0x2de92c6f, 0x4a7484aa, 0x5cb0a9dc, 0x76f988da,
  0x983e5152, 0xa831c66d, 0xb00327c8, 0xbf597fc7, 0xc6e00bf3, 0xd5a79147, 0x06ca6351, 0x14292967,
  0x27b70a85, 0x2e1b2138, 0x4d2c6dfc, 0x53380d13, 0x650a7354, 0x766a0abb, 0x81c2c92e, 0x92722c85,
  0xa2bfe8a1, 0xa81a664b, 0xc24b8b70, 0xc76c51a3, 0xd192e819, 0xd6990624, 0xf40e3585, 0x106aa070,
  0x19a4c116, 0x1e376c08, 0x2748774c, 0x34b0bcb5, 0x391c0cb3, 0x4ed8aa4a, 0x5b9cca4f, 0x682e6ff3,
  0x748f82ee, 0x78a5636f, 0x84c87814, 0x8cc70208, 0x90befffa, 0xa4506ceb, 0xbef9a3f7, 0xc67178f2,
];

/** @param {number} x @param {number} n */
const ror = (x, n) => (x >>> n) | (x << (32 - n));

/**
 * SHA-256 of message, started from state iv as if one 64-byte block had gone before it
 * (the key's inner or outer pad, which only the site's script knows).
 * @param {number[]} iv @param {number[]} message @returns {number[]}
 */
function compress(iv, message) {
  const blocks = Math.floor((message.length + 8) / 64) + 1;
  const padded = new Array(blocks * 64).fill(0);
  for (let i = 0; i < message.length; i++) padded[i] = message[i];
  padded[message.length] = 0x80;
  const bits = (message.length + 64) * 8;
  for (let i = 0; i < 8; i++) padded[padded.length - 1 - i] = Math.floor(bits / 2 ** (8 * i)) & 0xff;
  const h = iv.slice();
  const w = new Array(64);
  for (let b = 0; b < blocks; b++) {
    const o = b * 64;
    for (let i = 0; i < 16; i++) w[i] = (padded[o + i * 4] << 24) | (padded[o + i * 4 + 1] << 16) | (padded[o + i * 4 + 2] << 8) | padded[o + i * 4 + 3];
    for (let i = 16; i < 64; i++) {
      const s0 = ror(w[i - 15], 7) ^ ror(w[i - 15], 18) ^ (w[i - 15] >>> 3);
      const s1 = ror(w[i - 2], 17) ^ ror(w[i - 2], 19) ^ (w[i - 2] >>> 10);
      w[i] = (w[i - 16] + s0 + w[i - 7] + s1) | 0;
    }
    let [a, bb, c, d, e, f, g, hh] = h;
    for (let i = 0; i < 64; i++) {
      const t1 = (hh + (ror(e, 6) ^ ror(e, 11) ^ ror(e, 25)) + ((e & f) ^ (~e & g)) + K[i] + w[i]) | 0;
      const t2 = ((ror(a, 2) ^ ror(a, 13) ^ ror(a, 22)) + ((a & bb) ^ (a & c) ^ (bb & c))) | 0;
      hh = g; g = f; f = e; e = (d + t1) | 0; d = c; c = bb; bb = a; a = (t1 + t2) | 0;
    }
    h[0] = (h[0] + a) | 0; h[1] = (h[1] + bb) | 0; h[2] = (h[2] + c) | 0; h[3] = (h[3] + d) | 0;
    h[4] = (h[4] + e) | 0; h[5] = (h[5] + f) | 0; h[6] = (h[6] + g) | 0; h[7] = (h[7] + hh) | 0;
  }
  const out = [];
  for (let i = 0; i < 32; i++) out.push((h[i >> 2] >>> (24 - 8 * (i % 4))) & 0xff);
  return out;
}

/** @param {string} s */
function utf8(s) {
  /** @type {number[]} */
  const out = [];
  for (const ch of s) {
    const c = /** @type {number} */ (ch.codePointAt(0));
    if (c < 0x80) out.push(c);
    else if (c < 0x800) out.push(0xc0 | (c >> 6), 0x80 | (c & 63));
    else if (c < 0x10000) out.push(0xe0 | (c >> 12), 0x80 | ((c >> 6) & 63), 0x80 | (c & 63));
    else out.push(0xf0 | (c >> 18), 0x80 | ((c >> 12) & 63), 0x80 | ((c >> 6) & 63), 0x80 | (c & 63));
  }
  return out;
}

// No URL class in the engine: just what this needs.
/** @param {string} url */
const pathOf = (url) => /^[a-z]+:\/\/[^/?#]*([^?#]*)/i.exec(url)?.[1] || '/';

/** @param {string} ref @param {string} base */
function resolve(ref, base) {
  if (/^[a-z]+:\/\//i.test(ref)) return ref;
  const origin = /** @type {string} */ (/^[a-z]+:\/\/[^/?#]*/i.exec(base)?.[0]);
  if (ref.startsWith('//')) return origin.split('//')[0] + ref;
  if (ref.startsWith('/')) return origin + ref;
  const dir = pathOf(base).replace(/[^/]*$/, '');
  /** @type {string[]} */
  const out = [];
  for (const seg of (dir + ref).split('/')) {
    if (seg === '..') out.pop();
    else if (seg !== '.') out.push(seg);
  }
  return origin + out.join('/');
}

const B64 = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-_';

/** @param {number[]} bytes */
function base64url(bytes) {
  let s = '';
  for (let i = 0; i < bytes.length; i += 3) {
    const n = (bytes[i] << 16) | ((bytes[i + 1] ?? 0) << 8) | (bytes[i + 2] ?? 0);
    s += B64[(n >> 18) & 63] + B64[(n >> 12) & 63] + (i + 1 < bytes.length ? B64[(n >> 6) & 63] : '') + (i + 2 < bytes.length ? B64[n & 63] : '');
  }
  return s;
}

/** @typedef {{ kid: string, inner: number[], outer: number[], mask: number[], build: string }} SiteKey */

/** @param {number[]} m @param {number} from */
const words = (m, from) => Array.from({ length: 8 }, (_, i) => ((m[from + i * 4] << 24) | (m[from + i * 4 + 1] << 16) | (m[from + i * 4 + 2] << 8) | m[from + i * 4 + 3]) | 0);

/**
 * The API path and query as the site signs them: params sorted by name, `x[]` numbered in
 * order, the signature's own `_` left out.
 * @param {string} path @param {Array<[string, string]>} params
 */
function canonical(path, params) {
  /** @type {Record<string, number>} */
  const indexes = {};
  const list = params
    .filter(([name]) => name !== '_')
    .map(([name, value], order) => {
      const base = name.split('[')[0];
      if (name.endsWith('[]')) {
        const index = indexes[base] ?? 0;
        indexes[base] = index + 1;
        return { base, nested: '', index, order, text: base + '[' + index + ']=' + value };
      }
      return { base, nested: name.slice(base.length), index: 0, order, text: name + '=' + value };
    })
    .sort((a, b) => (a.base < b.base ? -1 : a.base > b.base ? 1 : a.nested < b.nested ? -1 : a.nested > b.nested ? 1 : a.index - b.index || a.order - b.order));
  return list.length ? path + '?' + list.map((p) => p.text).join('&') : path;
}

/** @param {SiteKey} key @param {string} path @param {Array<[string, string]>} params */
function sign(key, path, params) {
  const digest = compress(key.outer, compress(key.inner, utf8('z|' + canonical(path, params))));
  return key.kid + '~' + base64url(digest.slice(0, 12));
}

/** @param {SiteKey} key @param {number[]} data */
async function unmask(key, data) {
  if (data.length < 2) throw host.error('site', 'Comix sent an empty answer.');
  const rotation = ((data[0] << 8) | data[1]) % MASK_SIZE;
  const out = new Array(data.length - 2);
  for (let i = 0; i < out.length; i++) out[i] = data[i + 2] ^ key.mask[(rotation + i) % MASK_SIZE];
  return host.crypto.inflate(out, 'raw', 'utf8');
}

// What Mihon runs in its hidden page: find the object the script left with `kid` and a
// `material()` of 1088 bytes (two hash states, then the mask).
const FIND_KEY = `(() => {
  for (const name of Object.getOwnPropertyNames(globalThis)) {
    let holder;
    try { holder = globalThis[name]; } catch (e) { continue; }
    if (!holder || typeof holder !== 'object') continue;
    const proto = Object.getPrototypeOf(holder);
    if (proto !== null && proto !== Object.prototype) continue;
    for (const key of Object.getOwnPropertyNames(holder)) {
      let value;
      try { value = holder[key]; } catch (e) { continue; }
      if (!value || typeof value !== 'object' || typeof value.kid !== 'string' || typeof value.material !== 'function') continue;
      const material = value.material();
      if (material && material.length === 1088) return { kid: value.kid, material: Array.from(material) };
    }
  }
  return null;
})()`;

/** @type {Promise<SiteKey> | null} */
let reading = null;

/** The site's current key: kept while the app runs, read again when the site retires it. */
async function siteKey() {
  /** @type {SiteKey | null} */
  const kept = await host.cache.get('key:' + site());
  if (kept) return kept;
  /** @type {string | null} */
  const failed = await host.cache.get('keyFailed:' + site());
  if (typeof failed === 'string') throw host.error('site', failed + ' Try again in a minute.');
  if (!reading) {
    reading = readKey().finally(() => { reading = null; });
  }
  return reading;
}

async function readKey() {
  const home = site() + '/';
  try {
    const page = await sitePage(home);
    const src = (await host.select(page, 'script[src*="/dist/main-"]', { src: '@src' }))[0]?.src;
    if (!src) throw new Error('no main script');
    const mainUrl = resolve(src, home);
    const build = /\/main-([a-z0-9]+)-[^/]*$/.exec(mainUrl)?.[1];
    if (!build) throw new Error('no build id');
    const secure = /\.\/(secure-[\w-]+\.js)/.exec(await sitePage(mainUrl))?.[1];
    if (!secure) throw new Error('no key script');
    const code = await sitePage(resolve(secure, mainUrl));
    /** @type {{ kid: string, material: number[] } | null} */
    const got = await host.browser.run({
      url: home,
      html: '<script type="module">' + code.replace(/<\/script/gi, '<\\/script') + '</script>',
      expression: FIND_KEY,
      timeout: 20000,
    });
    if (!got || got.material?.length !== 64 + MASK_SIZE) throw new Error('the page gave no key');
    const m = got.material;
    /** @type {SiteKey} */
    const key = { kid: got.kid, inner: words(m, 0), outer: words(m, 32), mask: m.slice(64, 64 + MASK_SIZE), build };
    await host.cache.set('key:' + site(), /** @type {any} */ (key), 86400);
    return key;
  } catch (e) {
    const err = /** @type {ExtensionHost.HostError} */ (e);
    // These say more than ours, and may change at once (a check passed, the VPN off).
    if (err.code === 'browser' || err.code === 'browserCheck' || err.code === 'blocked') throw e;
    const why = "Couldn't read Comix's key (" + err.message + ').';
    await host.cache.set('keyFailed:' + site(), why, 60);
    throw host.error('site', why + ' Try again later.');
  }
}

async function forgetKey() {
  await host.cache.set('key:' + site(), null, 1);
}

/** A page of the site, passing its check first when it sends us there. @param {string} url */
async function sitePage(url, retried = false) {
  const r = await host.fetch(url, { headers: { Referer: site() + '/' } });
  if (pathOf(r.url) === MOVED) throw host.error('site', 'Comix left ' + site().slice('https://'.length) + '. Pick another address in its settings.');
  if (pathOf(r.url) !== WAF_CHALLENGE) {
    if (r.status === 403) throw host.error('blocked', BLOCKED);
    if (!r.ok) throw host.error('site', 'Comix answered ' + r.status + '.');
    return r.text();
  }
  if (retried) throw host.error('browserCheck', "Comix still asks to check the browser after it was passed.");
  await passCheck();
  return sitePage(url, true);
}

// Cloudflare's block page, or the site's own refusal: nothing to pass, so say why.
const BLOCKED = 'Comix refuses connections from this network. That often happens with VPNs: try without one, or another server.';

async function passCheck() {
  await host.browser.check(site() + WAF_CHALLENGE, { cookies: [WAF_COOKIE] });
}

/**
 * A signed API call, decoded. `from` is the site page that would make it, for the Referer.
 * @param {string} path @param {Array<[string, string | number]>} [query] @param {string} [from]
 * @returns {Promise<any>}
 */
async function call(path, query = [], from = '/browse', retried = false) {
  const key = await siteKey();
  /** @type {Array<[string, string]>} */
  const params = query.map(([k, v]) => [k, String(v)]);
  const signature = sign(key, path, params);
  const qs = [...params, ['_', signature]].map(([k, v]) => encodeURIComponent(k) + '=' + encodeURIComponent(v)).join('&');
  const r = await host.fetch(api() + path + '?' + qs, {
    headers: {
      Accept: 'application/json',
      'X-Requested-With': 'XMLHttpRequest',
      'X-Rt': '0',
      Referer: site() + from,
    },
  });
  if (r.ok) {
    const build = r.headers['x-build-id'];
    if (build && build !== key.build && parseInt(build, 36) > parseInt(key.build, 36)) await forgetKey();
    const text = r.headers['x-enc'] === '3' ? await unmask(key, await r.bytes()) : await r.text();
    try {
      return JSON.parse(text).result;
    } catch (e) {
      throw host.error('site', 'Comix sent something that is not JSON.');
    }
  }
  /** @type {{ error?: string, code?: string | number, message?: string } | null} */
  let refusal = null;
  if ((r.headers['content-type'] || '').includes('json')) refusal = await r.json().catch(() => null);
  if (refusal?.error === 'captcha_required') {
    if (retried) throw host.error('browserCheck', "Comix still asks to check the browser after it was passed.");
    await passCheck();
    return call(path, query, from, true);
  }
  if (!retried && (refusal?.code === 'key_retired' || refusal?.code === 'invalid_token' || refusal?.code === 'missing_token')) {
    await forgetKey();
    return call(path, query, from, true);
  }
  if (r.status === 502 && !retried) {
    await host.sleep(5000);
    return call(path, query, from, true);
  }
  if (r.status === 403 && !refusal) throw host.error('blocked', BLOCKED);
  if (r.status === 404) throw host.error('notFound', 'Not on Comix (removed, or a wrong link).');
  if (r.status === 429) throw host.error('limit', 'Comix asks to slow down. Try again in a minute.');
  throw host.error('site', 'Comix answered ' + r.status + (refusal?.message ? ': ' + refusal.message : '.'));
}

// ---- Items ----

/** @param {any} m */
const slugOf = (m) => String(m.url || '').replace(/^\/title\//, '').replace(/^\//, '');

/** @param {string} slug */
const idOf = (slug) => slug.split('-')[0];

/** @param {string | null | undefined} path */
const abs = (path) => (path ? resolve(path, site() + '/') : undefined);

/** @param {string} s */
const lower = (s) => String(s).trim().toLowerCase();

/** @param {string} type */
const category = (type) => ({ manga: 'Manga', manhwa: 'Manhwa', manhua: 'Manhua' })[type] || 'Other';

/** @param {any} m @param {boolean} [full] @returns {Hon.Item} */
function toItem(m, full = false) {
  const slug = slugOf(m);
  /** @type {string[]} */
  const tags = [];
  /** @param {string} ns @param {any[] | null | undefined} terms */
  const add = (ns, terms) => { for (const t of terms || []) if (t?.title) tags.push(ns + ':' + lower(t.title)); };
  add('genre', m.genres);
  add('format', m.formats);
  add('demographic', m.demographics);
  add('tag', m.tags);
  add('author', m.authors);
  add('artist', m.artists);
  add('publisher', m.publishers);
  if (m.type) tags.push('type:' + lower(m.type));
  if (m.contentRating) tags.push('rating:' + lower(m.contentRating));
  if (m.status) tags.push('status:' + lower(m.status));
  if (m.originalLanguage) tags.push('language:' + lower(m.originalLanguage));
  const alt = (m.altTitles || []).find((/** @type {string} */ t) => t && t !== m.title);
  /** @type {Hon.Item} */
  const item = {
    id: idOf(slug),
    title: m.title,
    altTitle: alt || undefined,
    thumb: abs(full ? m.poster?.large || m.poster?.medium : m.poster?.medium || m.poster?.large),
    url: site() + '/title/' + slug,
    kind: 'series',
    tags: [...new Set(tags)],
    category: category(m.type),
    rating: m.ratedAvg > 0 ? Math.round(m.ratedAvg * 5) / 10 : undefined,
    favorites: m.followsTotal || undefined,
  };
  if (full) {
    const extra = [
      m.year > 0 ? 'Year: ' + m.year : '',
      m.rank > 0 ? 'Rank: #' + m.rank : '',
      m.ratedCount > 0 ? 'Rated by ' + m.ratedCount : '',
      (m.altTitles || []).length > 1 ? 'Also known as: ' + m.altTitles.join(' · ') : '',
    ].filter(Boolean).join('\n');
    item.description = [m.synopsis, extra].filter(Boolean).join('\n\n') || undefined;
  }
  return item;
}

/** "3d ago", "8mos ago", "1yr ago" → ms since 1970. @param {string} s */
function ago(s) {
  const m = /^(\d+)\s*([a-z]+)$/.exec(lower(s || '').replace(/ ago$/, ''));
  if (!m) return undefined;
  const n = Number(m[1]), unit = m[2], d = new Date();
  if (/^(s|sec|secs)$/.test(unit)) d.setSeconds(d.getSeconds() - n);
  else if (/^(m|min|mins)$/.test(unit)) d.setMinutes(d.getMinutes() - n);
  else if (/^(h|hr|hrs)$/.test(unit)) d.setHours(d.getHours() - n);
  else if (/^(d|day|days)$/.test(unit)) d.setDate(d.getDate() - n);
  else if (/^(w|week|weeks)$/.test(unit)) d.setDate(d.getDate() - 7 * n);
  else if (/^(mo|mos|month|months)$/.test(unit)) d.setMonth(d.getMonth() - n);
  else if (/^(y|yr|yrs|year|years)$/.test(unit)) d.setFullYear(d.getFullYear() - n);
  else return undefined;
  return d.getTime();
}

/** @param {any} c @returns {Hon.Chapter & { group: string, groupId: number | null, votes: number, official: boolean }} */
function toChapter(c) {
  const number = Number(c.number);
  const group = c.group?.name || c.creator?.name || (c.isOfficial ? 'Official' : '');
  const title = (c.volume > 0 ? 'Vol. ' + c.volume + ' ' : '') + 'Chapter ' + String(c.number).replace(/\.0$/, '') + (c.name ? ': ' + c.name : '');
  return {
    id: String(c.id),
    title,
    number: Number.isFinite(number) ? number : undefined,
    posted: ago(c.createdAtFormatted),
    group,
    groupId: c.group?.id ?? null,
    votes: c.votes || 0,
    official: !!c.isOfficial,
  };
}

const OFFICIAL_GROUP = 10702;

/** One chapter per number: official first, then the official group, most votes, newest. @param {ReturnType<typeof toChapter>[]} list */
function deduplicate(list) {
  /** @type {Map<number | undefined, ReturnType<typeof toChapter>>} */
  const best = new Map();
  for (const c of list) {
    const cur = best.get(c.number);
    if (!cur) { best.set(c.number, c); continue; }
    const better =
      c.official !== cur.official ? c.official
        : (c.groupId === OFFICIAL_GROUP) !== (cur.groupId === OFFICIAL_GROUP) ? c.groupId === OFFICIAL_GROUP
          : c.votes !== cur.votes ? c.votes > cur.votes
            : Number(c.id) > Number(cur.id);
    if (better) best.set(c.number, c);
  }
  return [...best.values()];
}

/** Every chapter of a series, oldest first. @param {string} id @param {string} from */
async function chapters(id, from) {
  /** @type {any[]} */
  const all = [];
  for (let page = 1; page <= 200; page++) {
    const r = await call('/manga/' + id + '/chapters', [['page', page], ['limit', CHAPTER_LIMIT], ['order[number]', 'desc'], ['v', 0], ['w', 0]], from);
    all.push(...r.items);
    if (page >= (r.meta?.lastPage ?? 1)) break;
  }
  const seen = new Set();
  let list = all.filter((c) => !seen.has(c.id) && seen.add(c.id)).map(toChapter);
  if (host.settings.deduplicate) list = deduplicate(list);
  list.sort((a, b) => (a.number ?? -1) - (b.number ?? -1) || Number(a.id) - Number(b.id));
  return list.map(({ id, title, number, posted, group }) => ({ id, title, number, posted, groups: group ? [group] : [] }));
}

/** @param {any} r */
const pageOf = (r) => ({ items: r.items.map((/** @type {any} */ m) => toItem(m)), next: r.meta.page < r.meta.lastPage ? r.meta.page + 1 : null });

/** Ids for author:, artist: and tag: names, looked up and kept a day. @param {string} type @param {string} name */
async function termIds(type, name) {
  const key = 'term:' + type + ':' + name;
  /** @type {string[] | null} */
  let ids = await host.cache.get(key);
  if (ids) return ids;
  const hits = await call('/tags/search', [['type', type], ['q', name], ['limit', 20]]);
  if (!hits?.length) throw host.error('notFound', 'Comix knows no ' + type + ' called "' + name + '".');
  const exact = hits.filter((/** @type {any} */ h) => lower(h.label) === name);
  ids = (exact.length ? exact : hits).map((/** @type {any} */ h) => String(h.id));
  await host.cache.set(key, /** @type {string[]} */ (ids), 86400);
  return /** @type {string[]} */ (ids);
}

/** @param {ExtensionHost.Json | undefined} v @returns {string[]} */
const list = (v) => (Array.isArray(v) ? v.map(String) : []);

/** @type {Hon.Extension<number>} */
var extension = {
  manifest: {
    id: 'to.comix',
    name: 'Comix',
    version: VERSION,
    support: 'https://github.com/mtgims/hon-extensions',
    api: 1,
    description: 'Search, read and download manga, manhwa and manhua from Comix, chapter by chapter. On Linux it needs WebKitGTK (webkit2gtk-4.1) for the browser page it reads its key from',
    icon: 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAQAAAAEACAYAAABccqhmAACAAElEQVR42u2dd4AkRb34P9Xds3n3bu82Xc6RIysoBoJiFiOKomAWkCAKYnzq7z19TyVHEVFQEVExB0RQJGeOu+PyHZfT5rwz3V31+6Mn9Mx093TPzIaD+x7D7k53V32rqr/f+uYSSqk6skEkP75/K6WcX4QIujf3+xRo5EPqugJsQO3dt1/869//rlvzwtq2np7eKdt37mjt7u6ZPDQ0VGvZdo2maYJDEA2UwpYSkus3Ol0opJRjNJxUX6M3nrAghJBKqR6gG9ivoB3YL6ADGBBC2FIpUAqHbBzYsn7t+OKtlGohn2g193dKqTTRCiE0v/vIJm6dbMJP3Z/LAGxAdnR0VD386GOtTz719PQX1q6d39nVtSSRSLSNjMRnKyXrhdAqgJhC6XgzkaBhIkaNXbgbHk3CKrL9nOeUymklgBkov/6UQ3z+uIbH07k3qK1Cz8sC18eUOViACSSAERzi3wa8KIR4QSr1PEpt1oToUs57nwXjwQzcDMCPkN0MQCQZQArCMIPc7wQgAbl9x47KX//27hlPPPnUkQcOtB/XP9C/fHh4pFWhajQhNE3TEEI4HLMIChZloXo38yimPYVSDvpFE7G7tWJf6JznshjBuDOBQkQceLVseIwy2EAPsB14EvgP8ASwCzCFEGlcx5IRpBhA7s7tvh6G+N0En/vTfd0G5F2/vXva3+/5xyvXrV9/Um9v3xEI0SKEMIQQ6LmS/ZgRforQx1KzUCUxhcgvdxAT8Lieg6nXlxOCCRSWIiYME3DDCI508DDwFyG0h6SSXZB5A8eCEeQyADdRkyR+hyzCif6536d+ykTC1K+69rr5991//yntHR1vGonH5ytFha7ryV3eg/QiEnI0wi91Zy83KNdLHu2FLYURKHKIa9yYgCp4bzATmFCqQFQYAJ4Cfqfgr1LKFzVNGxNGIJRSrWSL50Ag8eeK936/A0jbtsUPrrhq3r333//uPXv2vlUpOUPXDYSWERDyiH9MCH8iEL0/FNrVvO+P1EHen0WrBGViAqXZAw4aVSAILGAd8EsFvxKwTQiBlDZCaKPCCIRSqo0cvd9N/GSL/n4En8sgFGDd9vNfzPzZL+54/759+06TUs1I6fRuAi+F+MMT/sFB9P5QeHdM31kMI0gaKEphAipPnygOr1KYwEGqCniBBJ4HbhFC+41SskMlB791w7qydiSUUtMIZ/TLNQ6miD73Y6154YWqb/33d960afOWj42MjCxPifnJFjMdjQHx53sqS5ywCDiW+4XzfsFz8SmNAFI2Ce9bFSiHv0dlAmOjCrwkpAA3JED8G9TVUqn7NSHM1IVySQNCKTWdbNE/bQQUQrgNgl42APcHwPzGt//f0n/ed/853d3dp+i6XpVlN3QRT54XPxJBF7yr5B2/PB4Efyj1Zcx9POVlyKBd2PsQGoccmwEpOlfebSq8GcF4SwEHIQNIQSfwY+AGEDtT7+bmdWtKbjiLAYQ0+nkRv9yzd69+0Re++La169afY9tyvq7rOT2VvvMXJsriCH+0iT0MhHk53XhGfZlLJgw/m4HPsykmkMsMwjOBYr0CLzkpIDMweBDEt6ur6x8YHu5XoEqWBNIMIIf4wxj6Uvdbf/rzXyZdcfW1n9i7f99Hdd2o1XIJyo/4yyjyFyPqTwTCLxWivdD+xBGVCWR5D4KYQPLm6IygECGX8uxBywTAiRv4DnAbjisRKF4lcDOA1JYdxehnXn7VNfPuvOuuywYGBk8yDCM/Qi9JZIIcei/Trh+V8MtJ9F5thXq53AyRDF0EYVZYLy49+m5UmUD2l1l9BTOlQ6qABwwCNwH/B3SmgoiKYQJCKTVTKZWmohCif5r4v/Cly1bcd/+//ysejx9lGIZH66NJ/NHE/WIIP/WMyonfjgpZr1shhuZ06N/WKIfgFs0EAgKaPA2GMlelUN5PHpIC/MAG7gK+qmC7hjP7UZmAkFLOorDLz633a0DinM9dcNSDDz/8P1KqJXn6vtNS+ldtVIh/dAi/nBKCyhlvrqxSyNMvRpkRlI0JhLEHeExOOHWkeCYQZEd4CTCAFNyj4GJgfTGBQ24GEOTyS1G4Q/znX3DMgw89/N9SqSW6pvu0LNI/our8QUQYVuQfLQYRBlRa8slOQhIEWORzfubhWYTuHu4l9yawgs8WYxT06iN07ECQ/SLa2KLNz0EB/wHOVbBOi6gOuLP8CqXvaoB5zvkXHP2fsMRPFO08jUfAtaxgxaLaKOY+N6SIWwnh+xEINOF83P9SkosQWh4j8/KpevUbbb7CuUy9eiz4bJ6h1+f79GUR6jt/HMJLfflIveThRAXXotQCpRSGURH6QfeOLwJ+F4D1tf/61pKHHn7kW1LKJVoY4o8o+vsvsCA7D8n/+TBGwzD3+RF36ppXu7oQ6EJLE34BbF3MQEvj49az8kJ8XDiEm7dwTMBPqorCBLLWOyyhirBG3uw5i0bYpTLIgwMEvFEI8T0hRKttmyxYujzUc5oQQsvZ/XOZggDkrT+9bdrf7rnnv2xbHqbruve0jhrxhyPqUu7xInSfiU7v6KldXtc09DRjIe+TmoJgFPMlgyBGEGV8Y8oEgkfoPaGRwM3AU1JVoXG9bOA9SqmvKqVqAOYvWVbwAbdxD7KXI/W9euLJpyp/dOtPLhwaGjpO07XCu1uZiD8sYRe6Hobwg4aSIkQti+jdYn6h8WX/HswMMpJBECOIKg2EZwKlQSEpQBTBZLyvZxhBmACxlwlowGeAzymlDCFEQUlAKKXmkv2e4/pdxONx9c73vO9T23fsvEg39Jhz0YuTO99FtfgHv7DFi2+FiN7zmZyfme8zFDuaG0pYY5ZnRkBIQ164fID8HqIaBaWibF6B8HhL3xyGl4kxMAXtwCeVUn9O0YGfUTC3aEfu7+a5F1x4/M5duz6p6VpB4i+Xwa8U4g/cETx2TeHxSQv5qZ14DIg/uH2Rpxr42QeyxqdpmU96DIV3zkwgaOqTuTdobnPnNYoUUFCojJADkn9rMebogxqagW8KIZYWujE3rt/9nfz5Hb+c9sxzKy9S0FhwxyWa3j9axO8HSoisfSef8HMs9CKjXwqRSzhaiE/G6h/l5fNXEbIJVxMafsqYp4TjQ/D+65DdN2hZTED49JH3axSuWSKNeqla3uMJNwcHORwLXArUAL6qQK4NgNTvXd3d4paf/PQjw8PDR2vJ4h1Bu38UvT/I4Fdu4s/dFT13e5FPqEIINE3kEXT4t1RkMYFi2ii0m4m0mzGv5+S1bLVG5ez+uQSd/z1ZP3Px9mUCyU8g0RXhFgwz5/k4pvB/2UkBAB8EPhik4vgZAa2vfP0br2hvb/+AruvJ6QsW/UXOd35Q7A5eLPFn3Ucu4WsBhD8aL0yuFBGuj6Ap1TRHGnA8EVrGDSm0PJdiigmEmbsMnhkcPN2WYdalsOUze4EKtVfEXKXwf5lBLXChEGIewMJlK/Ju0Dz+Vo89/kT908889ymlVEHRH8qhGwf7+aMSv9eunyaCLOLLbmf0CD9o3PkqhacZMmuH9nAxkr8OuW1FZQLB17wliILPZ0kIHjv2KM690613MNlLmDkcCXzSMCo0UHmqgJcR0L7q2utO7u/ve5WWjPEPbfgrSe+P/owf8bsHlP7kuNbcKI894QdDPlPIZQD+EZH59JYj4VBeJlBILXDPr69dw91GyVJA4XUUYmKt9yiDAM6yrMQxSkFu3k4uA5B3//4PUzdu2vRhTTeqw7QclnGWm/i9IIj4/bh+2PDiUiGM9T1qe6UwAf82o10La1hMieCa8O4/K2i6xDkKNvi5eizTWhwEMAv4lFKywrazzyPJTfFVd9z5q1OGhoePSJ28VS7DnxcEv8Thv3eL/F7ivtculdn1RxEKiMZ+nyjzF86Knz/XGkQOKw7AJOq0OIzAx1OQZgI+3KIcUkBWbyLb1fkShdOEEMdCtkcgyz70z/vur9u0efM7hBD+2QRlM/xFF8HCivyZe70swqWJf3kE6+7X/b27ArKbYab6L9HY5Z7HaEwgewVURIYTpp/AMeSuVwFPQYoRRCXOqLRcTulsgsI0EKe7a35CdoSp+cu77jrONM2j9CDdPwUlzlPpWWx+xO+v63sZ/8LiGuj7dhu1fKzdwq0HpxiRFkS8UV7G4phAMfYAv/4jGdZycPBE1KOL0SdOZxwvXSag3imEWAQZKSBtA9izd2/Vxk2b34YQtWGaCv1q+u7+Ue7P/96f+P12/WjniUbaEfyIPoz3S2SYQ3HibqahsEE9pTCBKFJAWAj9qIvPlBL/H8ZG8BJlAvMUvFW64gJSVCFv+9kv5nR0dL4i7dopg+U/+ktUCvETQPzl0as958Onz4zlOywTYUyZQCkiXFByTnHtBY7I9+9Cc1uqPeMlyAR0Ae/UhGhMfZFiAPZDDz98vFSyLXLIb2QoUe8PFPuzn4tSQCQ6oean/vq7u8J7AfyMX+EZU7j7Rk8VIFwbHowz1IvlwbuC3ZShug81Ty8ROAo4Bhw1QANYveaF6vaOjtdqvlU+iGz5j7pLhHUnuSvo+ov94Ymg4H1eOrvbrpdsQ9OKUzGiXg/PBLyiHHPbygQeuZlAllcllB6TO2HRIaLZs6g+isXmJWYcbAROTg3SAOw///Wvi4ZHRo4IY/wrZRr8N4PijH5ez0Yh/oLXC1nRQ+yYhVJNU8943iectci9lhViq4LSdkXyFuV61utUIeGcIuSdqJul+qXa8sPbq/2AwfsfcZQ9imzMBHn50M4YvDr2uLkItIL7OOjgBGAy0K0BvLB23Qrbtht9by+L7h9N7yyk93vdE9a37y+WJg1yLhHcS2yPsiNEEv09dQeS+Hh8CqxDpu3CqpCXgBfGRZiPsyA3xST0XIW6y/9mvwCk6FBuu8KEgxXAIgCtu6cntnPXrmOUVP75/oXnpSCUsvt7RvjlibeFGUxw4Ew4Ii/1BQhruMrHJ9zkhjECet8SgFNy13MKnoYZY6q9FDMISYhFGgO95i+70fJ6Ll4CTKBRCHGEEALtwYcfru7p6ZlXaGXD7t+jsfvnt5K9u4TZ+QMJP8foFhS5Vy7Ib8+biMvHBILtAc53Wt5KpZlvSvQteg5CSEGpvsMaA0PObbmlgFQfBzEYSqljlVIx48knn56RMM3ZkYxYEQcfZfcPEv2Td/jukv79B+wWIQg/06/7BN5C/RY+nTefMab01XydP6N7B+jYroteOrqXUTC3/JcQWrp9lTomPMcckqsLF9aNA/Tw3AFFUdmjq/ehIYwtI9B+M/FhOYgGbdOWzW1KyjonrNVzW0j+zPk7EhTHLb1F/xQaJRB/Wq/2vy9bdy+mwk9uQZD0CAq4KL3bz93R/D+FDZOFrmeWPFP0NFv1yreNeMVgZI8poM9IXoasGQ45ttHdrQ9SaWAWqBlG+4H2I4TQqgIHSKnif7h7w4r+Xi96aHxELjEFifvlXNj8+IDUOJRSObtNqm/putcbl7zdJyWdlGuHDnE91b4bx3ypJ8R2nWQ2Klt0cs9gQW+Af9PO6Xnhd+to4sVB6CFoBOZqtpTzFEoPvLVoOiheb/YT/UeT+FP+/LFKEXb36w4gyuzmWt4uG2aHj8q7vO0B/tfDMO/I4QNefZd9Z/Uq/VbG1g8uSaAKmGlYlt2maVqg+F+02SfSSxhkHHITSJE7c0HiLy5RKMp4gnaI1Ni8UAgTS+AVKxBeT091Wuz1YLzc61boyO9MfzlGx7LtrsIlXETAI+KYDwKoBDFfi8dHmkNHVkX2/ZfhXsjbHSO3H0D82Tp+6RDF1RhuPsLt+r6TFxrvcN+VY34KSYbemqRIqgj5a1ssHoXtI6WMccKDADVDsyy7dvSyfsM97Wf5F5AscOlurwijlstl6OXrL2bBcgN8Sg0OKsQEChnSgsYddE92H0E4h5jn0OPPn4fQILLHFd4Q6N3YaBHrQcIEJmuWbdX5jCD5s9jBlj4BXgQbFY+Utd8/ZLh4ok3NU/q7Qote4L7CAUIRxx/ZFhCNCRXfZvHMI2MOTkoDJb9mQUygxO1v4jOBOkMpFRgAkNl8ow0miu/fDdmuvyzvc/ThuXaaXByiEr/XAEXOQLP+ViorcSn3PpW8x6svPx0yz2UeQt/MtZwL4RyQkra2502Yf2x/GN94uUDTvLwj3uNznB7FI+Ze3nKPb4LbBOo1KCxGAUXMTAnERa7oX6w12d+3Hwa/IJ294I5fQDIoZCvwm9PICUmCbJO8yKy2t1chyAOSL/2MJuR6RwrdVyxkM9X8MZdjHBMUfMrkeFn/yzCIKDqyJnJ3/6jib7ZunR0UUrgt312/WN+Wd0cIzW8JgsTSzBiclzfXtVWaoawUVSCqKB9iipIBSYVx9iuxFpUAs3ncSyoVOA+C439L8P8XAypJ+HpgVJlHbx7En7uIvvcWasv1fSHiL8WgGPV+d2RhLlPIu7+o/gtb6QXRiop6tRFqHpJf+5UUz723FIL3/q5I13OYsY0zeDOATDB4UQMrZqxZ+nIpkOUyLN2ImN6lQxB+6qNpWjRmUEDV8GdKIISfvSCAiYbAK1jS9/ba+Pdd4qrm5goU3BGI+CL5z2+EKSvcywRkAoEqQDmD4QqKZsndvySPgoeLr6h2XO2FYRp+EXqR3FwF7vOfl3CG0uh2qJAietRmi3kyy0oXtvXMM+Uwwvk2oVSkyZ1oTEALVf0nMtL59wctghIpp0504heZ7d77+6jtuP4uRJCpnb5Qu5GYQIg2cx7xlQJy7wv6otwvZtmlgHRDpeMS7dnsn1mgFHqsgsqGyZECBicSEzDK32Q0y3ZK7xchxDD/LkXWr17EH2Z3TSWhCCGQSqGkzLsv5dJLp+fmjicATcetFfJN8bk3/zvnPoVI+RazsFBKZTv3VPazyf+yLmZycbJxULnPuntTCkHOvSq3Za/vVNb3+RG6Kut3pdz3pByayWu58yQV6cChgi9Svgs0/3o2vpqmMfmwIxjcuT0Hl8IwUdyDvgwgHN0Vr/+nCMkRYgtZncODtzjufa+UEpkkck3TqK6uxojF0ISgrr6eiorsA5LyVZQcq5QHlTl0kHlpvGwdKueaF/Gr1Aue884oKZOMK9lqTqx9UMi7UgoppdOyz8voFTPvPKdyBpEiYOXbn0zhmt9L8r/8Z1OtSikztEcQJJmEytRjiI+MYCYSWJZFPJHANBPomp5VyDVMjINDtICSCE2j5bUnM7x3NyPt+0EPzqebqJDPAEZB//eClOFIy9m9c5AJbCPXKq8V8hXhvBipAxLr6uqYPn0ai5csYcb06cyfN4/6hnpihkFNTS1GLJbpx4WkCGGNziZ8kkSde08uYflcU95tp9rPJVJPEvN4u2Uap+RuGVKOVR7EqtJtysDn/PpwNmx/CclfEvGb/QyYiQTxeJy+3l7a29vZv38fDz3wb7Zv25Z3Wm4hEMn+Z7ztNFTCpG/juqKJfyJIAfkMIFPypkiIYPkmePcPjrOJQvwCKSWWZVFXW8vCRQt55SuP48gjD2fWzJlUV1ej63qWFSJdDSeJR0bAC2YAeWKoe1pzr7vy0/Ny3XPbVfkEl8sw0vh64OTVtreK4d+/Cni20Huc+7xfv5735DCVPCWoIBFlPEO6bvDoIw9z79//Fl0XVwpl28x857upam5h6+23Fu0GTWM2zkzAXwKIptIUHGRuHyV7Vn3ce3mJRQps26Surp7jjz+ON77hDSxduoT6+vq0NKCUwrKsdNqxb5fJ9pX7Cy9wqQKywNoG7ZhZ98lgYi1EYKX0E6aPQmG7YRmA97Vg3Au1DSnVUOO+f/6Nm2+4nt6eHgwjmglM2TbT3/xWphz9SjZceznStiDieRB+uI0XE/CfgdFSAXLCUYtrItfol7nmrkxjWRYVFRWcdNJJvOMdb2fZksUYsRi2bWOaZmC7XtMhXFt/EP7p4DzlRLDJgMUttPO7xxlYQr+AEhu2n8hIZM2QKvLZcDq4/7PBBJSyC/3p93dz+09uZWhoKI/4C0owZoIZb3kHM9/1LtZe/j3iPV0II1aQOU10KMkImFsGKvp9pUXN+UWTpXb2pUuX8oHTT+f444+jsrIS27axLKuoicrqt+C9+fHlxdJN6BsLZ82MWgHN0Yfikdc0DdO0+O1dd/LrO39JPB731PuD1kiZJi2vPZF5Z36UjTffQP/WLQgjYx8qx+49XlJASW7AKLH9rj+8fo3cjvD4DsC2bQzD4O1vfzsfOuODNDc3hyL8graI5DsYOtLd9UIF7b6lSADRbjh4odihaZpGPJ7g57f9hD/+7m6kkui6HnCCEOR5PEyTlte8jmWXfokdv76LAw8/iIhVZD2XcpmWPs6xZwKjEAcQOMJIt/vaI10GhFyRf+rUqZz10Y9y6qmnous6pmmWJ/CimHUZw133oN7gRwF03aB/oJ9bbrqB+/7xj2SCWSF9PYf4Ewmajj+Bw77+DdofeYQdd/8a4Wk38GYeBwOMLQOICL65IR5GP8uymD1rFp87/3yOPfpoLNtGShkhHj/okgjEJ6jJg++VOPhB1w06Otq55aYbefCBf+dFbIbZaVXCZPJRx7D0K19ncNduNt10A3bCRPi4/NIxAiWu+FhLAWPGAFJuu4glFrOfz/4qDZZpMn/BAr74xS+wZPESTwNf4Z7GLzyzLAa6QwCAYRjs3bOba6+6kmefedox9nlMbRChqYTJ5COP5vBv/jdoOhuu+AHxro603u8H5dLCxpIJjDoDKFfcc0rUzyVUM2Eyf/58Lr3kEhYsXFgU8YcbyOjN0SHiD4awtGAYMbZu3sQ1V13OhvXricVimQhDD8gnNIEyE0xafhiHfeNbVDS18sK3v07v+rWIWCwEBiLZ5sHjGRgTCSA31j48BAcj2LbNtGltXHjhhSxYuAjLNIuOYXKi6UXka4cgJBSRMSdS4c1ZgVfZipWSEju5ObywZjXXX30lW7dsIVbhEGwh5upmAsoyqV+8lGVf+SY1c+az9Zab2PfAfT56f2CrHCyqwJjaAEQkFSA7VCjNRJLEKKWktraWc849l8MOO8wh/lHGPyr/esnt64EvZIG6BKngr6w0aZI7tPOLE9CjsC0LK2GSME1GEgkS8TjxkWGGhoYZGhpicHCQ/r4+BgYHGB4cZDD5WbN6Fe0HDqSJH8KpV0IIbDNBw+KlrPjat6lfcTh7//Zntt1xexr3KFAue8BYwLgaAYMIyreiDw5n1ITGBz94Bq86/njspIvPW14IGdIYdJuK3FrWzYGp0BHi7wt1NZqQsuFkEzGkd7tUPpFwoglt20ZKm0TCwrJtEok48XicRCLByNAwQ0MDDA4OMjQ4xODQMINDg/T2dNPX28fw8BDxkTgj8RGGh4YYGhoikYhj23bapWuaVjqnIwW6pjn5GyqdOhVqfqVpUjtrDsu/9HUaDjucntWr2HzzDdjDQwjDKEqvL4c9YCykAF8GEOZFLxQIlBeWW1QvuU84YbsnnnQSp73rtMDQVQfHcAw8WAVw/p+6Hm5uyNDGKK1hVruhOER2tST3z9TvqTRemdzBpFKgJNI2MU0bM5lRNzw8zNDgACPDI4yMjDA4OEhvfz+9PT0MDQ0Rj8cZHhqiv7+PgYFBBgcHME0Ty7RIJBLE4yMkEgmUkpnMPTIEm8oWTWdg5hCDpmkEnWid3vkLRviZ1M6azWFf+RaTjziGkb172Hj1DxjauT2k3h+AQRniA0abCfhLACHe8si115QqOXnCtmymTZvGR888k6rKSizLzikg6jGUcjABBYhsJoDHFGWlqavgMOCshkJglzefLl1ZKZFDMC68k+m0UkqkLTEtk5F4nJF4gvhIPE2QAwMD9Pf1MTg4wNDwCPF4nN7eXnp7uunt6cE0LUzTJJFIMDg0xPDQYDqXIpUibNtWHtaeoRxCYBiGb32DUKtVMPhRBEpg0jKpnTGTFV/+Jo3HHIc5NMiWH99E18pnIhG/k+Ys0fVccpr48QH+2YAlKtThmYOP4O4iWrekoes673v/+5kzZy5moOhfuI+ot6WIKc0kgsQ8VTgRKNVG7slFmanLIKOkQibnQkmJZdtYloll2VimRdw0GRoaYqC/j6GBAUzbYmQkTn//AJ1dXXR3dWGaCUzTdL4f6Gegf4BEIoGUjlidSJgk4vEsIs5KaU4q7W493lknx16jaQIhMq+UTI0gKyuyPMQgsuSFwvOb26+0LKqaWlj6hctoPOY4pDTZ+ftfseevf4pk9LNtm2nTZ9DS0syq51eiadlxAhNdFfDPBiwawhFbepOMYFgzLZNXvuIVnPqGN2DLKK6WcB2kRMYg5pXKhRcChPJKDhJpIVYTpAk6c4pN8rqS2JaFTO6gUimGRuIMDQ8zPDiIaZqYtsXQ4BBdXd10dXWRMJOGseFhenp66O7qZHh4OJncZDEy4ujM8Xg8M54UzknXVEq0dn4Il0Tj3KsbOrqho3K4V6b2QKZuQJi1K/Q2FP1yp6YzV8r3aiuHCSjboqq5hcO+9HWaXv16lILOxx7mxdtudYLH0uHChdRLha7rfPijZzF/wQK+/uUv0dPdnaOalC9UeDTAXwIoIR24HL7//LReRXVVNae9+93U1NZimpb7YvpN9H4pww8mpQa4dWQ3EaelkuR580LJ5O6sME2LeDzBSCKOZTm7tBmP09/XS1dXZ5KoJSPxOF1dXXS0dzDQ3+cYtmybwcEhBgYHGRwYSBfHkEmjl2VbSXuCv7XdUZUdQ1gh0TrvuvL53dW+WxJz5jmEGF4o4s7zdKJ8JPzwzXgSCkCK+ZomscmNLP/il2k64fWAoH/bRjZcfxWJvl60rCQfn8lIgmVZnPqWt3DiySdTWVnFG059E7++85cetonSVYHRkgLKbAQsnOWfbwfI9JTWPjwYiG3bvPqEV3P0kUdhWdnW30K4pkX3AMakCYGWDPM0E3Fsy8ayJba0GRgYpL+vl+HhYaTtEHZPXx/tnZ309fYm77UcQ1hPDz29vUhbIpXEsmxGhh33lbMLi0zxDnfFkSQOXluqoy8nrdvZulHohc6tHRB4b8HiIZldLVvEdTGY0Jh54RmCYFyu9tBitrSINTSw7KIv0vzak1E2WEM9bL7pOvq3bEbLKQEXRHSWZTFz9iw+/NGziVVUYkvJqW9+Kw/8634629vT71KmrYmZq1VmN6B74YL9e/535DMRpRSVlRW86dRTqaquyt79C/eYbMM/fdgwdPr7B9m0eTNr165jw4b19PT0YNuO4SzlZ3ZHGSolPUtYuQuHur/TDR3Q07j4gQxSbXJqEkbbEZSrmQL58x6+8/xn3O1lngzCKxq+JaY/595u28TqJ7HsokuY9qa3Y9uAMtl624858PB/8og/CA+lFBUVFZz50Y8xY8bMtC1q1pw5nPyGU/nNr+7waQcmmhRgFHJ/hRfm3S9mNrFliY6e7Qf3ZFkWy5cv44gjDs/b/b069SP23O91XWdoaIhHHnmUf9x7L1tf3MbQ0BAolTxmyhHlNJFdrjslaut4qypBUKhqTmgokvi9+vEqQFp890kmVWo4bLrQadTReVy3bfSqapZccDHT3vQ2pAWaIdj9tz+z8w+/cU6Q9huNyGdqlmXxxje/ldefdDKWKxZBCI0TTz6Ff/z9r/T39eWpAhNRCvCWAHLtACEtdWFU/3wVILPj+4n/uq7x+hNPoqa2zpcBRFVZDMPgxRe3cfvPf86TTzyBLR03jrtSTP7JQt5thoWCJbOitFVgnGH7Ddu4l02hEKQkoUgSgZSga2iVVcj4cDR8vWoc2tIh/nMvYPqb34G0BCKm0/3802y6+UZkfAS04KKebiZg2xbzFyzgQ2d+BN0wsoKRbNti7rx5HHnU0Tzwr/vzqkqXwyBYbimg5JOBMsgUZ/jzNthlQEpJS2srxxx7bOGgnyy8/PB1dv6nnn6G//6f/+HRRx8DoWEYMc/d3BHJVVHOEZEjFYWZx1AHiaho0UXZTRW20+BjiygWgk5PcoM0TYxJk2g98Q3E6hvyzmWIOFCUtNErK1ly3oXMfPfpKKkhdMHQvu2sv+4KRtrbCxJ/VntKUllZyYfPOptpM2bkRSIqpdANg9e87vVUVlbizSQnVk5J6RUNU8MKcTqN1xTk7Ss5XzilvZYxfVobtrQD2w2z8+m6ztPPPMtVV1/Nrl27iRlGiGhGEZXmgEzZ7bISP2H23qC+IlwPKLZa7CGonjYMpZCWxaSly1l41seJd3USP7DP9+Tk/IbzkVdSIowYiz75GWa96/0o6ZzvaI0Msvnmm+h9YQ1apEg/ZzM49S1v44TXvM63wpSUkmXLD6Nt2rQAe05pTKCcJwuFPxw0ROnl0JDyx7p+z4wp3/h07LHHpF1bhfTToKuGYbBp82auv+56Oto7MpFoga61XKkg++M1tCjMIkUE7qIVaXUg+cn9O6jxsKcJlQ5BkkRw++4EIWXboGnMeee7OfL88+l84jG6nnmSgueBB3WnFJphsPDjn2bO6WcipebYdbDZ/utfsPeff0dLqnphicmyLBYtXsIHP3wmmm9ZMYcBNLe2snT5Ydi2NwPInOw8/mA48+dtCMzSq30mym8wuS5Cv7wBnzhASGb8TW6czOLFS5ApcatgtF5uvw7qmibo7evjp7fdxu49e7L0s9TxWV5jLJTvEJwglzrNR2YCa5QrTSXlv3a79RwdBb2iAs0wEMmYd6FpWPEE1tBg2rgUNmQ26O/ANiJG8Lk2dN+1SYHAEfmrZ8xk6Sc+RdOKFay++kr2P/4YWqwCJ44woG+XRS17n3JO7Vnw8U8y70NnAYbDEGI6e//1D7b98hfkHhVWSK+WUlJdXcOHzzqbltY2EolE4Dzous4RRx7JP//xd997SjUIlssWUNANmKa3AENgaRKJyHs+1ZWUkhkzZtLS0pKO/MskiwQRZT7RaprGPffcw7NPP+MUivB6xjXmDKFmJjz7hcvgocDRJZPegdScCCHQqqoR1dVUVFWhx2Jouu54FDRB7dQmjIYGYnUNGBUxYrpOzDCI1VRT0TAJo7Yao6ISvaICoyJG9+49PHnTjYzs3+9bmip/XO7fBW7CKh2KewGVlCig7XUnsfTTn6W2pZnnrric3Y88jB7Ld8f5vuy5VKQUQtOY88EzmfvBsxAihpQSzdDp27yWjTddizXQHzm/XynFW9/xTo47/tWhCs5IKVmwcDEN9ZMYGOj3SVoq4OYcIwhIBooSEVg8B/BmHk6nSinmL1hAZXVVlkGo4K6cxD91j6bp7N69h7/99W95vnQ3pFw6sZoatMpKiFVgaAKh6RiaRqyhAaO2lor6evRYjFiSoPWKCqpb2qisraGiphpd14jpOhWGgV5Ti15bi1FTg67HMAyBhkADJ+pM11FCz7K7KpyTunLja6bMngeWxaNXX4XV35/HBLxFff8Qv0CbScHdJSCOIG03yWc2tmkSa5zC4jM+zLzT3ofQBM9d9QN23/cPF/GHl1Iyc+S8r3M++BEWfeIzaHpl2qMQ79zP+muvZGjPrrToH7p9paiuqeakU96IbhihGIBt27S0ttI6rY2+DT2+WYvjfSoQRJEAfAYQ+GwBNSB1JLiXcKGUxDB05s6Zg67pWDL3eKjgKj1ZvgkBD/znP+zfvx89qffn6fZCY8m7TmPmYcupapiEUVePXlWNbhgYukGFrqPFYghDR4sZCF3DEFqyZLiGpqUYT7ZNyi0W52xWDnkmz+RzvwZSKU/BXdkw74TXMtTTw7O3/AgZj6cNZYWO+XJ2//K9bIXf23xvjpKSpqOOYfHHPkXL0a/AHBpizQ9vYPe9f09HzkWnhySjUZK5p5/Joo9/Fl2vdDYMTYAdZ8vtt9L1zFPJtfdoIYAQpZRMmjSZyZMnBwdpZc2NoqqqilmzZrNx/fpA3L3mKvTIy8BAospCPlt2lFj7zJ2FPF0VFTFmzpqJVx2hMIeSKOUc4dzb08Ojjz4a+LyyLTo3beLo97ybqTNnInNSDfKQUxkiBuUrWHstj6+OjH/6cOZ0YMHyt74Na3iYlbf9FGXbAdby3N0/aKcLnsdCI8sL1Xd9IS0Lrbqauae9l0Wnn0F1cwtWfISNt/2IF3//G+egjnSuQTQmoJQEKZn59tNY+PFPoxuVGWlRU+z63W/Z/Zc/ODu/T+JAIf2/ccoU6hsaQjMAgFgsxqzZswu+o+MdHJR+czyt6x5GFi+IOgAlhJMkooLaUFRUVNLQ0ODbfxjup+saW7ZuYcf2HXnx2e7gG03T6Fi9iv9cfTU9+w4gActW2LZCyYwlPnUOXdiPe3xZEoHreup3P+KXrtVx8NVZ8e73suT9H0AK4ekvz078EYHXoy9oaBcHtmnSsGAhx37l6xz2qXOpnNKCNTLC+tt+zJa7f+2siaeLMTisONW+kopZ734/y87/AkZVXXouRIVBx1OPsem2HyMt02VoDYe6e56am1uoqq6KvNu2trZ52puyYXxdguEcrRHFvawruZPmcgEFgZQ2U6ZMCRS9wpXTEqxdu46RkRHfyUrhqMdi7H3mGR659VbiQ4PpEFFF5NgbV9s5ojj5hJ9KB/aaUekxSqUUQo9x1Ic+xLw3vyVpIM212CeZd1r0L273D3O/pzvUlqDrzHzL23jlt7/D9Ne9AdBRdpwtv72Tzb+6w/HVR/QuuTuVlsW0U9/C0s+ej17tIn5DY3D7ZjbccA1mb09og6lPR0yfOTNt3I0CU5ub0ypnEJTTrx8VQqkA4QT88GpA9jOQ4fYZviClora2hprq6mARTUnfE1+EEFhWgs2bN2eSxwvgqBsG2/59P081TeVVZ53t6JNuD0GR4pqfKc7rZNsg4k+P21YYFTW88hOfJNHfz64HH0BP160PFv2j7P6FDYv5YCcSVLdNY8nZH2P2G96EMKqRlkITNpt+exfrb/tJ2mIfhFOq5qDXNduyaDvlTSy74GKH+JM+d6FpmIN9rL/xWvo3bUS4CoQWo2oLoTFt+nSivtsKmDRpErFYDLOA27BUj0AptoAsBhAqMcjHDhCULpClbydvFCGei8ViGCG4t589QAgYGhyhp6cXIbRkX/lMIPfsQh1Y9/u7qayt4dj3nwGaNxcPimj0m8MUvl7PZJNtAPGrpFXEllTWTeb4c87FHhxg79NPpfPZnX68M9lKgUDeIW1A0PKa17L8Y5+kceFSlK2QtgRN8uI9f2H9z25DmYlQx2qn+sp+wRXSdIj/8M9fQqxhKnYqP0QIbGmy+Wc/5cCjD2UTP94SYyEPQE1NDc1NzUSt9e/YsCqprKxkcGAgxC4/Pm7B8KtQghoQ5bmM1dyptqJpIY5x8iEXITT6+vvp7OpMM4BQSTdCgGWz6s47Wf/QA6B573teuj4B9+TaEIJmryDxp+6zJbVTWznugouYevgRyKwQ1cK7tefkp/8Mb/yTloVRV8/ij32CV37lGzQuXIa0nIKfwoBd/76XNTdehxwaDCmSZ+OeIiBpWjS96gSWX3gxsclNSFdymBbT2Puve9j5u7u8Ca4I/b+mtpapTU3R8xJQxCpiVFZWhmK646UFhFZs0kMIjIoLMcOp8Nasr6T/vSFXzStMWOCEcJqJzAGhSqXi+lNJPj46qKYh43GevOVHbH3mSbSYSBOvVBEMgUn9XqXmTginoq2uoRsaWkxDVGhoFRqaAQgLieWZoppL/CmwLZv6abM47vwLqJ87F2lZacNfKiAp+JO8TwuQjLLfAtdXEts0mbzicF75rf/H0g+fRay6Pk2YWkyw6z/3s+aGKMTvLWlI06T5Va/h8Eu+QlVjK8qSaYy0mE7nqmfZ9KObkIkEIkKST9A7Nbmxkbr6hsLFXT2eNYxYukx5YRif8OA8G0Chyrh+ef6ppwtWBHLdmfW3yi43VQw41XIyUYIKSJhmOqMvu2ZBdmqmpwqhaSQ6Onji+uup/eqXaVm0HGnJzGT44ZH7t7SxpYltmti2wk7EGRkcYKSznfiwUx473tfPSGcH8QP7MRUsPe00Zhx+VJqQ/Ig/zWgsm6nzF3PcBZ/nscu/z9DePWiGnjPmAhPr4yPPfjYjqkrLQq+uYc573s7iD3yImuY27ISdvq7FdPY9+Sirrr2KRHdXOginUD0CL2SkadJ83KtYccllVLfMzNr5haExvH8XG66/ipH9e51QYqWyC5v4DD3wjEClaGlpoaamhuIg2otcikuwWDtAuDiAJOWXxRjoK0H4PBfRtpjLBPr7+zEtk2yRUuT89LcjaIbB4O5dPHLdDZzyla8yqW0G0pahl1bTNfZs28JzP7+d4fYDTqmwRIL4yAj2QD/StBy8ZIaxKGnTtXULr7/sy7QuXoZlSl/id+9M0rSZdsRRvOJz5/P4FT/A7OlO77hhcvILe1Uyp/nYZoK6OXNZ+vFPMvO1JwKxJPEnxx3T2f/U4zx3xfcwXcRfDMiEyeQVR3DYxZdS3ToLadrp8QshsEeG2HDLzckMv5yyXqkSbEWoqEopmltaqayqGr0zJ8cZtOh6Ue7fwQEhfiA8dOFs33XyZxGDSqkDQsD+fXuJp12AGeHcr7iHl41AMww616/j4R/exEBvF0IP7z2VUjF1xgxqm5ro3riRge3bGNq3F9nbgyYlhq6h6zq6YTifWAyjsorBnTt57OqraN+6Cc3QvNv2tI5LZh73Ko7+3PlodfVOtl1oCHaTAk57QjDjjW/iVf/vO8x+/RtBGZlkLUAYOp1rnuf5ay5neP/ektxw0rRoPPIojvjy16iZOT9N/JnFkWz/zS/Z+8+/B8f4B7xIfmqgpgmmz5gxhvr52McEeL7JQUFBhcHbyOZpRc9zgXno/EX7351su47OLqw87l24wVx8dcNgz2OP8PitP8aMD4ImQgUBKaWIVVbzirPOZuZrXutEJyYTgtL9eAxQMwy6N23k8euvo3f3DjQX0wkKGlKAtGHea0/iiI+ehVZRGcqAlZHw/YuBSMskNnUqy885j2MvuYyGmfMdlci1jlpMp2fjCzz7g+/Sv2tnllfCa179Q5gF0rSYtGQpR1z6FWrnLMojfmFo7H/kQV781S+ckRdRLDVo/TVNY/r06SW3FQXGOiZAUzkReeWBiAYT9+95gUMhLfceYEtJX19f2hiXbjIpDaSOpfLDN7dfQzfY9s97efbXd6Gk6eCWDgb2/2dLSU3DZF712c8ydekybNN0MuIKjEkzYrSvWsWjN93AQHc7QteQHkFDqTmUyVLWUiqUFCx+x7tYdsaHkD6+9Eyt/0ILJJG2TdNxx/Pqb/8Pi95zOppe7bj3yDAjLabTu20TK6/6Af3bt6GXJPYnqFuwkMMv+xo1s72IX6d/8zo23HA1Zn9/oNEvcyaDP3hVg6qtraOltW2MQ3XHmAGAj3/UhyjC1sULWwfOSxXwIsiUCy88CGzLZM/u3QVwcov9wYxAJSds7a9/zeo//5HU2Tfe85f907Ylk6bP4rjzz6Nm2rQcd513f+BEJ+5/8kme/NHNDPd3e6ofCtJ1FrMO8BAGy97/QRa9533JPAKV1UcAAulfbdNEr6llyUfP5lVf+QZTlqxAmhmpJTVrmqHTv3sbz13xfXrWr/OsthN2/aRlUr94CUdc9g0mLVyeZfADxzg70nWAdTddx9CuHQXTexWF80a85kABe/fuSUsDYwdjxwT0pta2bwC6F5fM9QY4lXILV1DN/J0ZTMGSUq7gICEEti2ZOWMGp5xyCioLDxFKJxNCkEgk+POf/0x3V1c6DyBMya3A68kqNu1r11I9bRpT588LXQBXSkVdSws1bW3sfW4l9shwVoipH4Homkbvli0M9/cx7Zij0YyKbAL0qFybuqjpMZoPP4yhzk56Nm3KSxzyTHRK/rQti4YlSznywouZ/+a3o1XUoOx8EV4zNAb27eL5Ky+na+WzTtZkiPnwGq80TWpmzOLIr/4XU5YdgTTtbPYqBEom2HDLTey/7x/5jKaE7TorU1UTJOJxnnnySeIjI8xfsJCamurQCUFCCOIjI9x37z/o7emJxEBK0QIiMrr9aQaAT0Ve9zl4hYgn/1puVV2f38lUkBXJPm3pxwBS7QaPTNM0+gYG+cc999DXnynR7HUqbv4YCjMIOx7nwLr1TFm8mEnTp+cdpeX5HICEKbNmodfVsufZZ6CAkS59LLcQdG/ZQnxkhNYjj0DTndRWJUSwdKQUeqyC5hXL6duzm94XX3TZH7wfkZaFqKxkzttP46jzL2TKomXkpBskn1ega4z0tLPyqsvpePLxrEM13e9LGN1fmibVM2dzxGXfYMphR6FMOy/LUhiC7X/6Ddt+cZtvFenAuQzJH1JeoXg8zurnn2fdC2tobmll2vQZaJoWKr6/WAYwhuBiABRiAM5Zd4UoL/ekoCCCy8/Jz/wtAxlA4YXXdZ29e3bz17/+DdM0s4JewrTjll68QNN1zIEB2jduoHn5UuqmNoWIWHTiD6QSNM6fh2lbtK9Z41uOLIt4kr93bViPBJoPX4HQjHCqkVIYVTU0LVtK95bNDO7Z7W2ZlxJpW9TMnMVhnz2PJe/7IBV1k9O6fh5+hs5wbycrr7mSA48+HLHIZk7XlkXNjJkccenXaDr6WFRy53ePTIvpdD7zOOuuuQJ7aDAjzQQkauQHh4WSTbLWQNMEe/fu4aknHmdwcIB58+ZTW1sbKA2UxgDGLCw4mwGkEM9HJ4d4QksByf1cFNpxXcNOSgG2bTFj5kxfBpCyFPuhYug6W7du4d57701PvhbiAIicXkgtROZyhqFpmsZIZyddW7fSduSRVDVMckqXiyShI1A5nxRomk7L8qUMdHbStWmjxyES+Ya7FI4d69ahV1fTtGQJhYI5UyOwFVTUT2LKsiV0rFvHyIEDWUxA2Q7BTX/9SRz9+S/QdvQrQWn+pdg1QXy4jzU33cDef92XtPaHU89yQVoWlU3NHHHpV2k+9vgsg1/aOaFrDO7exqrvfYdhn8o+oSCAtoKMorquE4/HWbPqedauWU1zcwszZs1K1zHI6+ZglABSiOfPWUoMzRqh/xynr2XXxwu+N9Ou48qymTlzJif7MIDANgBdN9iwYQOPPvJIlp4dLDloIURKlSXVCE1jYP9+ejs6mH7MMRhVNeFsAgoMo4KmZYvp3L6NgZ07Q/nLhRBgWXS8sIbKyZNoXLQIlPDrwplLV2599eSpTF68iPa1a4h3dTkhz4kElVObWHrW2Rz2sU9S09SajOP3myYNKz7I6huvZ+c//p6V0+/3jN+RZsq2qGpp4fCLL6PluNdkIi1xEb+mYQ31sO6ay+l67ul84o+6WRa43+8VSDH9A/v289QTj9Pf38fsOXOpb2jwZNalMIAxsgN4MAAfY6CIwAAySLjj0cFPpM7NxgOnrtrMAAmg0KA1XePRRx9j5cqVyZLbYSdJZH28bssvOCro3baNkeERZhx9JJoWThSWShGrqWPKwgXsX/sCwx0deUVLsiF5qKhw9OV9q1ZR3dbKlAULspiO2wORG9gtlWOIrJ07h/3PPIPZ30fTUUdx9EVfZM5Jb0DTYs5px77EL7ATI6y7/Sds+/MfnFTs9Hx4+HPy3K+ua7ZFbHIjh1/yZVpfcyLSzAwibXIQArDYfMdt7PzzH/KLuqTuCyH+Z01OIASL4JqukUg40sALq1fROGUqM2bMzCoXXroEMCZqQD4DcLrOZgLpMsq5vKGgFCCybgtlQHQzgBkzOOUN4RiAoya7RWzBfffdx+ZNm9A1LVzfTkuuiRfkMwTNY9gCTQi6Nm3ERjHt8MNBeBNyOkEo9btUVDdOZfL8eexb9XzSp+3h6stxUwohUIk47avXUD9rJpPnzHEqF6X7yagcKX+BTDIDKRW106ZR09pC3Zx5HPmZc2iYPQ9pJWP8/d47IZDKZO3PfsKW39yVU147fKyGSHpSjPoGDjv/80w78Y2Oa9EFKVYgYhq7//k3Nt96M3gVEIkcyRrOPR1mDLqu095+gCcff4ze3h7mzptPw6RJyCSepasA48QAcj0CaRUAilADsnfRQoSYMoilGMDJp5xCNL+o059l2fzngf84pcA0LTAYxB+nXLEuQJJJZnJ0bdxIrLGRpkWLkpmHKq0nehjSnV6koqGtlcrGRvY9+wzSNF04JXd9ryc1DWtwgI5162hYsICG6TOSTEBksTGVWcX0iy4lNMyeS8uRR6FX1KJc+Q2er50QSJVg450/Z/OvfglK5rgww6+Qc1JvA4edfxEzTn0b0s6RDMjEFnSve561V34fq7c7E+zjVid8EI6a+18saJqGaVqsW7uGNatXUVdfz8yZMzEqKhgeGprwNgCfk4G8vvMI2AlVOy5M5ld2t7mvQ+ggZJdFfGR4hI6O9mxLegHjT/AYMgE2TgRh9gdIpxCvvPXHbHv0IURMZKUPB4FtSua+7kRWnH02JMtIBQUopUKINcNgaN8+nrr+Gg5sXocw9OzISsgj7PRPCcpOVuxNz58HexMChMXW3/+GjXf8HGw7p0RWAI45fytpo1VWsuzc85l56tsd4lf5u7/QNUY6drP+uqsZ2bcHoXuV83b3H+YFCXdbashhQdOEc+rUhvVc/r/f4Yc3XEf7vn3EYrHMuRFFwFjYAfSpLa3fEMJDXnWJ1G5XYPKLgqpAtvsvpBsv5fNWKm0EPOWUN6Rr5IcdlBAa3T09/PlPf2ZocDCb+6rUEILDQ8O4LfMmLBmPbg8P075hA1MWL6G+bVrBGIG0ris0GhcvIj48Quea1c60eoSo5uGlacQ7u+jauJGpK5ZTPWWqEw6cuu56zi/eMbduYeqnEAJN2Gz549288JMfOzECecFEIXdbKdEqq1ny2XOZ/bZ3Oef1edVCFALbGmHdDdfS/siDvu5FP90/eKK9xu51oYjEGk1DSpsN69exauVzVFRWsW7tGvo8jgoPB6NuB9gfiJVSOSakolL0imBjfskoIXZS53HB0NAQiUTCtzJMoRyIrCrAEUVHzTAY3rePx6+7ls4XN6Pr/oKWEsL54OjmmohxxIc/zMxT3pDnfw/CQ48Z9G7YwNPXXMXA3uzkoaz+PL7zw00AQpO8eN89rP3pT5xzCPLqL4abGyUlWmUVSz9zDnNPex9SeZ+vpwQoTbLt7l+x596/+7r7gmW2Yo1/2VDMDiyEIw1s3bKZH914Hfv373PKnk9QcHIBfKPIPCZTUYQq4NF0QI29jPXX+7lCvQkh6OruYmhoKJD/pDIGw6KfzxBSaoGHsVA36Nu8iaduuI7+9r0IXUsTvEx+lBCOdKOUs2Mrp35erKqeoz71GZqOPsZJHArBhJRSiJhB56rneeraaxjp2o+mawXLkOWOP8sEagi2//ufrL7x+mTgjZ7XQpjdX0mJpuks+djHmXPa+1BS95x0iRNcdODxh3nxF7c7OorvexBuzVKDKs74V7wMrus6lmVl6hUWDaObF1CEXJIJlghiAllJKX4teTwjlCoo+BRiAkIIujo6GBkeChn5lSGEaMwgdb/ykBgc/fzAyud48uYfEh/qA11PEnw20ef2KW1J3ZRmXnHOuUyavwDbDJc4BCCMGPufepInb7yB4YGeDOPxXEX/70RMsOPxh1nzwxux+vudsw8LrJ/nmkqJpussOvtjzHnvGSjlf7KuZmj0b17H+huuxRoc8D3wJDCPaWwi6EKBV+Rp9DZGF8fMwSCRdKlwqkCKEKIyAVRhx59XLX039Pb2Zd0bZXxuZpCKOAy4O/Cj6wa7HnqQ5+/4BZY54sInGAdpSRrnLeLYcz5HVXOLZziuXzEWTdfZ++ADrP7JrZjxobwKvH47f+qnZugcePZp1lx9BYnODs8ApXCnBUvQNBZ89GPMO+MsEDF/e4imkejtZP0Pr2No+9bAoCjf3Zxo30Pk5JmXHGS9GV65+L6QEitV9ndZj4f0EfsxgTAgPYhbKcneffs8qxcVV1ughF1FOFbiTb+7mxd+cxdgh2brtmnTetSxHH3OORjV1ena97ljyJuuZMTa9r/+iTW33Yq0R7IOOfEaXdr1FtNpf/4ZVl75feLtB3ys7yGs/k6mEnNO/xDzz/goYPiGFSshsGWCzT+/jY6nnkSrqMAP8pauwFyWXu9ifBnEaNciCFQBCorPBewB2YTmZ3/2G3iEe8lWC2zLYv++vYH9pdsPyWzcRBdu98vcK4QAKdlw151svu8ehBZ+bLatmPWaE1n6oQ+DpuVV9ymEypbf3836O3+BtBLJWAXvnR8c4u9av5qV11zO4O5dnsQfxuWXinmYffoZLDn7k2haRaAnRBiw+54/seOPd3tWQ87vPwKUSEDjLSCMtiswjwF4FYn0F6Ey9oAwCBQquuHdQ0grc6oNIUgkTIaHhol0nFO+3J8cgzeeuTq/l9cg66cmsIaHeP7Ht7DrqSfQYgGRgsmPjcBWoDBY8p7TmfvOd2EnfaK+fMt1IRVYteHOO9jyp9+CsrIyLpXrEc3Q6d28lud+8H8MbN+GHot5vHyFjX4p28ac932ApZ/4NLpRFVhEVcR0Op97ik0/uQXlPsPPc2g+qpMo3vJfmJmPt4pQfP9hNqpwqWQEEGJuBlUYkSwEE8icJBTNOCeEoH9wkL7+vtL0uzQzKL6JPNx0HbO3h2dvuI729avTTCA1IxKR9XHPizCqWPHRs5n+2tdhWz4Van2y0oSUrPvZ7Wy55y8IXSUJJj29aDGNvh2bee7qK+nf9iJ6zMnsc573Xh/v7hVKSua87e0sO+sTGEZVVoRhHm6GxuCebay/4RriPraGAsMLvr9sizfeTKBIrIuRACCiQdB5IN8eENBOVEkgit6uCUFfbw/d3d3JU4X8AnBDivJltiprhsHQ7p08fe019Ox8MW2ld4je3W82kUrpHAN29GfOYeqKw1HuQqeFOKTQsIdHWPuTW9n+0AOQrDKscBJbBvft5LmrrqB77VrPtF7n9wJzmCT+2W99B8vPuwC9ut4pge6LkkZiaID1N99E38b1BWsJBJcw8/muTEs30S35pYCvBJCecPcOEBw5U14m4OUnlmGO9YL+vn5sF4Fkwnfz+ywY8KNw4utzPwECkd8nPemxGN0bN/D0jTcw1N2enZfvmmeHMWRwlrakpnUmR51/EbWz5zh1BcMm4Og6dn8fq2+4lt2PP4JeoaPpGsMde1l57dV0r16V3PmTK51vbfNR6ZJrY1lMe8ObWH7u+ehVDc7O77v1C5SwePHXd7D/wX9l1fTz2rUC+ZvfOoSg/tHIDRgdGD0OEjkOIJgJeOtpRTEBvy58+nA/2NHZiWXbnkdbBfWZwimsxBFE5IHt40gC+598gudu+RGJ4QFwH0Wejh9Xru8cj4dt2TQuWspR532OikmTsurxFwKh65idHay5/hr2P/8sw70dPHvdNRx48glXxJ0KWK/ctXNAmiZtJ57MivMuQK+ZlBb7/UV/wa5/3cv239yZk1HoO2vRroXY/aO6hccTRlOCCHE4qNdXhYyCUZkAvtf87Vz+TGDfvn1YBaruhoHR3iF0Q2fH/f9k9S9/jm0n8rPccOr9uUUrBdgJm9ZXHM/yT34arbo69MGVzpkEBsN797Dyqst55vv/S/tjj7jKd/sZ+fzblJZF60mncPjnv0jFpKY08fu6+2M63evXsPFHN2ENDaYZn9+ch4mZcGZK+LZRKoy3CD+ar2FBBlC8dV6Fb8tn9wxjdJI54rgtJb09PSGelQWlgUAjSpCs7ykaZPveHPuio2tv/d1v2fjHu1FYmXG7pBAJeanE0hbMe/PbWHzGh5EiBCN1XdcMg6FdO+l86sl0gQ0/qcf9Ve58SNOk6ZXHc/gFF1Mxqbkg8aNrDLXvYf2N1zCyf18oo1/gMoaIRPSbj2gwvhxgfCUAiuWo/rH8/v0UNwj3y2uaJl1dXen2gtvMDt3NZQhR/P6FkXTZErKoSkNZFutuv41t998LOk5CDNlEn1eyRClQOovf+wHmvvUdvlKAH+5C03LODczdeYPtOdI0aXrFcRzxhUupamwpTPyaQCaG2fTTH9P1/MrkwaWFcA22OXnN8QSKBC4jFM8BCnkCwh9yF0kVAAro2f7Xihto6oVNJBLs37/P81oQrm4mkJEOvP3+ZQdNwx4ZYfWPf8S+Z5/Ky+lPzWbuMkip0CqqOeyTn6blhNdmGT4LzXNm3PleEn9pLCmRmCZNr3glKy65jJrWmekw5UBDvZBs++NvnQy/ENlxYUX/Q1AaaJH04QhMIEwsv7sVjxsiD0YIwfDQEAMDA57tRoknCMPAQiXDhLMMJnP6O1l53TV0b16bFSiUS/jucUhbUlE3mSM+81mmLFuGDJk9GEXfzyX+ySuOYMXFl1DXOitdxFMq/xnTKnT2P/4IW35xu2O0FH59BOMR7mKhqT7EVdyQlADCGegi2wNC6PCZ/mXWY8VIc5om6OvvZ2hoKF1WO0i8jcYQvHH3iwAsGDrsgYBmGAzs2M5z11zDwO5tmUw+lf1ILkhLUj9jLodfcBHV06ejbH8DqBu/MMuVRfyWxaQVR3D4pZdRO2Ne+siuIOIXhkbflg1svPkGrP5e31Df0EFbh4i/rKAFucY8fbI+q106EwA8quaFLQICoAmNnq5OBvr78xKRgox+fu68oJJcowXCMOhas5rnbrieeH934Ck+brXAMm0al6zg8PMuwJg0GSW93IPeIr9v+zk7f/3ipRxx6WXUz16IMkMQv66RGOhm3Q+vY+DFLSUdEz7+MIGjeUqAotKB/dUB79+jcW2vHTtT1CIIhICenl4sy/I96CO8ypPBxV0HcDSYQa7EoBkG+594nFU/vgVzZDArL17lfNwgTUnb8Sew9OyPo8ViOYbBcP797HuTEoxlUbtgESu+cGlo4kcIpJ1g889vp+PJJ9BiBQ7wzA4yCFqUcG1EuBYGXqrRgMHpwAHgRY4i+4acB6LI28rzm0JMQCHo6Owqi+PUb8FK9VT4JQ7ldq5pGtv/9mfW/+rnSGskXTYsPRcefUilsG3BnLe+k/mnnwHJOvVuo2buWAoRv7RtauYt4PBLv8yUJYeFI36cDL8d//gLO37/m4IZfmHtJIGXizQ6v9whxwuQm2ceZNb1cdukfNj4rJmP4SyKMVL63a8k+/bt8b+ebqNwDEDQwL2qAgd/iuhHOGcNbPn979i3ZhVC86nsk5yPdHEUpRB6BQve8z4a5s5FeiQOBcVdZK2/bVMzey6HX/oV51jwRDjiR9dof/oJtvzkFqf/Ahl+echFX5HknPlN5QTdficAeLgBIxBGDhPwdF2FZALO1wU8AzlX3fYBIQSmZdHT3e3TXn4LwTkCpU1sPrbRQVoWTUcexeQFCz39/F4SkRACZcXZ+qc/MLBzR/5JOr7StcccSEnD3HlMWrAgfSx4IeJPKk0M7thBvLsrkPhCE3/IxQhb/u0QZCAgGzA6E8irIBxREsj0HV5sS0sEwMjwcI4B0NtK7zUIt54/Grp+mPJoblykaVK/YAGHf+YcqhumpOcrazy5jwqBEjZb/vAbNt3xc+x4POvMPu+u/Q2DmmHQ/uhDvPibX6GwkoedBmGeNONKmPG2dzLzne/xzVUILRVFEP0nUj3AgwUCsgFTP8PoZ6ndyNvd5ezWHq9YQUkgwoIKwcDgEJ2dXYE12FOEE4bFud1vpYOXR8E7AEnZFsbkyRx2zueomz0f27LTYr4f7kIIUBZbfvdrNt7+U5RtBXoQsvv3n1Np22z5xe3sue/viAA7ntuRq5QToLTkE5+l9aQ3oqxgt2TBBfDHPh+JQxAJyhcKHERR6d0rPBMI3W8SBDAw0M/g4EBBnc9NRBJv1HOJ38tVGOWT3bbbNpDDGJRC6AaLP3IWrcceh52wCzMrIUBXvPjXP7Dhtlux43HHZlBg1w+Ta4EQ2CMjrL/lZg4886RnJSM38ae/syVGQyNLz7uASSuOQCay07MLQglGv0MQHgIYQL4rriRwM4FRWDshBL29vSQSiYK4CqWyPm5mkEm8SRLmGMcB2JbFrLe9g3lvfxcqzMYpBEJTbLv3b6y/7SfIRMLJLwjQ9aMmzAhdJ97ZwdprrqBnU36Uol8uorQkVc0zWHbxZdQuWJiOUizc95hNd2go0+s/4UALRiwaE/BVA9yz4LILhJmTKPPW2d7ByMhIThRgYXAzgzSeyd4VXvaB0QFpmkw9+liWfPRsNKMy2JOB4/ZEU2y/7++svekGp36/bx1Ef10/6y6fedMMg+Gd21h37RUM7d2O0LU0s/THTyEtm/oFS1l60aVUNLei/OoXZG0Q5d39y+MGnKAUXCIkTwbyGbJvdFgwFFygEEwg2x0ZjoN2dHZgeiTERFIlVPJMgjFm2dKyqJo+kxXnfI7qZHad57yQqR1ITGPng/9i9fXXYvX3+0TahRP3U3MVODdGjO7Vz7P2xuswB3vyzhtw45i1fqbF1KOOZcnnLsKorQusX1Bu4j8EweCKBPS6HMZd5w1hmEDqR9jMr6B7pFJ0dXf7OoJCBeCEhGzXYf4nV2LwIkC3fUDaEr26huWf/gyNi5elY+zdq6BcxUIVoBmC3Q/+izXXX4M90J8kxnwDY7mKn6SjFGMxDjzyEBtu/RHKHMkL8lE+bSlLMv2kN7Dwk59xjhiThQ86ybt+iPjLDjmRgOEfLBsTUCoyE/C6T0qb/Xv3RnpFSmMGQZF9XsFOPkZBpVBCsOCMDzPzdScjE66kKNyVgjOtaobGnsceZPU17pN7cj0KhW0XSkqkbSMLVBTKnh+nNuDOP/+eF+/+JYjMQSd+xJ+6KG2NGae9nzlnfMSRYNIqV/j1D1iOQ+ABhd5tj3MBytc4pLXo0O1FidVPfYQQmPE43V1dpMpoRSXq0GG6RYO73Qw5S8ti2utPYsH7PoBUOjbJ8wBcu70b9JjOgWeeYNXVV2B2d+Wdnhs2hkPaNkbDJOa+/wwqm1uQHhmEXnPgeAYAKdn689vYlSw1Hkj8SYxspUDEmPuRjzPtzW/HTroHZQjiD1OLcvRgvLnL6PXvEwgUAbXc8NGo2YIefUsZbcBCCAYHhxgYHEiWmMsOmikFSqkKlKscZP2mFLaZYPKy5Sz/1GfQK+sKjlvoGvuffpznr/w+ifYDiHSsfzSGJS0Lo76Bwy64iGXnns+Sz56HUd+QZaDzr3WQ7EcT2CPDbPzRjbQ/9RgiFnCWH5lXQkmJXlnDos98juYTXocdT5Ts8hvtPIDxtuCPZv8FA4HCI6myfy+BCUTtX2gaPX299PX2omnO2cK5+BTDDIKqAuUGFHl90gPx0FuUbVPR1MLycz5H7bTZnod/Zo0xptP+/NOs/MH/Mrx3V5r4o45HWhZGwySWX3gxbSeeijQF01//Bhad/QmEYaCkLEz8KZx0HbO7i3XXXEnv+jXeZb7IT/JWtiQ2uYnF51/MpOUrAgOFChJ/WHdSCTDeqQTjVhMwqigdlgmEYwQqKU0Uvlcg6O3uZmR42PdIaTdeZRPxI0YAuRmJiMVY/vFPMvXwo7HNfNeYm5GImE7XC8+z+uofMLx/r8+Zfdnj8xqvtCz0hkmsuOgLzDj5TUgryRRswex3vJd5Z3zYWRmP53OJPz33hsHQjm2sv+YHjOzbgTDCxQgoy6Z6xlyWffEyqmfP8SxiUtiGxPhL52MAoywBFGq9+FkOIrKwjCBXdPa7q7e3N6evaHYHL8IZFVDOCTrz3vVeZp36Ftx1O/KkBxyDX9fa51l5+f/Sv31bns5faFwpkJZFZVMzh33+EtpOfCO2qdw3I7QK5n/obKa/+W1O/L7r+ULMUquI0f3CatZdfzXx3k7QtcAVS+0N0rSpW3w4Sy+4hIopTdkqSAjiH6s03/EPAhpFG0Bh9094w5If7sHGIe9d3i1AeBnPskFwYP9+7Jwgk2JScVWEF78YsE2T5uNexcKPnI3SKrNUibxRxXR6Nq9j5fe+w8CLW131+wvj78ZdWhaVzS0c9oXLmH7SG5EeEreSElFRw5LPnEvTq16DNBNECR7SDIP9D/+HzT+9BduMI4V34lCuYChNi6nHn8DCcz6HVlXlqCBhNoYxVcxL62u8VIgwc6SFvTEsE/DO0w/W1VQEKcPL3SalpL29HZlKpski3NyU3/J4B6L411P32qZJ3Zx5LP/seVTUNWb5wvPaNzR6t21i1ZU/YGDbi4E7fxBOtmlS0dTM4V+4jNZXvTbLzehaHieqz5YYDU0sPf8iGpYdhjRNCoG7T03X2f3n3/PinbcjXO7BzL3esy9taD317cz92KcQulbYKFim2IZwMN5GxOIfjnA4aJT48NIkgSA/cfiZcuukikQiQW9vT14QUK5K4JYkymMdVgU/KZC2TWzyZJafcz71cxdhW3badZaX5RfT6d++mVXf/y49L6zxPTizECOSlkVlSyuHf/Eymo9/DdLMJ/7cQ0eUZVM7fS7LL76M6pmznfMHA8afBUKAkmz/5c/Y84+/ZEUlB9rqlEIonTmnn8mM93wgrYL49vky0PtdU1PCsyElgOTthIlzD7P7BV5X5B+OkTviiKOOx0fobO+IKGuliDTQbpdGqSRINrDwwx+l5VUnYJt2MkU6X9jVDJ3B3dtYffn/OcRfEXM1E14CkZZJzey5HPnlb9By3GuziD+149v47MiWzaQlh7H8gi9S0Tg1L34/qH+hachEnE0/vIGOJx5FxIzCFYRSc6RVMO/jn2HaqW/1ZDzjQfzj7QIcbfXBIxAopIU+BBMoyAhcC5qf2x1OKhFCMDI8THdPdxHD99tlchlCibEEts3Mt76DOae9D2X7r6hzVPcOVl/1A7pWPZ8W+6PaImzTpGb2PA6/9Gs0HXN8unZ/aiSFtHoF2KbN1ONPYNE556NVVadzE0Ktia5j9naz8YYr6Vu/2tM96NWnkgqjdhILz72QKcce52Q2ptdkvHb+UuNIxgPn8OBZEixcRZyw9wU2UUAtCMcA+vr7HRdgUewyjOrjrWeHIQaZSNB4xFEs/cSnMSqq/XdOQ2PowC6e/8H/0fH0k05V35B9uME2TWrnzuOIL32NKSuORCaS0XY4O34hGS/Vp+M2VMw49a3M/8jHQNNCH0IKIHSDwW0vsv7K7zGydzvC0IL7TCpwypJUNE1jyRcuo36Jc9BJMY6osTUSBsxDiTv4aA8jIBAoitGvVD+JdxOFqsk692j09vQwNDjoc7Z8GDenJLcaQC5S7ma8PAVeH2lZVM+YxWHnXUjVlFbfDD+hawx3t7PmuqvpfPpJNMNb5/eb/3R/iQS1c+ZxxKVJ4jftQFE/bxZymbFSKKkx+/QPM/M9pwfq5l44iViM3nVr2HD91Vi9XY6Bz6NflWO9kZakes4iFl/8ZaqmzQhljBwdGG8DYHlwCIICgUDhmUA5Qm6LyfYSQtDd3cVIfMRXAoiOn5sBuBlDlPFItKoqlnzy00xetiIvwy+Nv64R72lnzVU/YN/DD6JVVISfL7eR0TSpW7KUI7/+LRoPOxIrYRcU9bNGGyCFaUYlC8/+JG2nvMk/nz+FR85pzcKIceDhB9jy45uQ5nBWCrEX8acNowmLSYcfzZILL6Fi8uSC/ebOTTmg1GakLI+xeTQh1PHg4cbgbUSMNAE5t+a+TN74QWdnF1KmjgoPiDko0pXni2ABvOZ98Eymn3QqdkKilFMX0XZ9lKYx0tvJ81ddzv4HH0AzDP/AqQC8ZSJB/ZJlHP7lb9CwaDlW0sgYZjSFSqgDYEuMukks+dyFNB51bJZu7h6vXy6Dphvs/usf2Xbnz1BYTvFSRD7x5zK1hM3U157E/M+ch1ZREcpIXV4onnhtW9LaNo36+oYSmMDoM49Qh4NGSdUsxcXmjg5MOcYkykMgz+qQ/fv2ptl16kV0W/gLjy0jzgffG24c0jSZduLJLPjAh1EYTkHPHPyFrmEO9rD2puvY/+C/s4p5RGFUMpGgfukyDr/sazTMX4I0g3fK9DzqGnZiJNx4ANuSVEydxtKLL6F+0ZIssbwgMxUCJSU77ridvX//I8LIX8tUQFRe3xZMe/t7mHfWJxCifDEChaH4dkzTZPmKFVx8yZeY0jQ1L0AtNAaj7AKE0IFAKb976O6LC6v18Qh4JeGkQEqL9gP7PV4o93PhJyw4NNgrqCj5cUXdNSxZxpJPn4tR7V39Ruga5kAPL9x4Dbv+8VdHN45oLFLKYTSTDlvh7PwLlhYmfqUcq5QmaX/2UVb+99foXPU0wufYrlyPgbRsaucuYclFX6KydRrSssLNr3JOP7biI2y5+UbaH30wyyjoR/zpgRJj1hlnM+Od741kiCwFiiU+07Q45thXcumXv8q8BQuwbbuE0wrGQALIDDjc7hfeTV9kRl6Iy6ngGYRgaGiE/v5+tAIHUBS7oN6hwR5GPxTSMqlonMKyc86ndvqcLPdbCoSmYceHWHfz9ez6+1/SJcwLzU1evIKZYOoxx3LkN74duPO750sYOtZwL1t+/hNWf/sbtD/0bzZcfyUD2zZ6JvF42RCkaTH5iKNZfP7nidXVF9bNlUpLdkLXSfR0sfGay+nbuBoR04OJP9WElAijivmfPpe2k05Jhil7r1X5IHpbpmnxmte9ni9e9hWmzZhFYtyMl+Eh9NmAufQVzS6Qv6P7PpHy94Z0AQ4MDrjSgINQUdlcrNygFCJWweKPfYKmo1/pSZBC17DNYdbfejO7/v5nh/izJtaLweSqVAplJphy7Cs47NKvUDN9bl5fabkkxVSEQMQ0ejetZdX/fJMtt92C1d+HXlnJwJZNrL/uKka69mcV+vSbIYVjpW953SnM/9Q5iFgF+OnmHoZdYRgM797Fxiu/x/CurVmMJ3B6pUSvb2TB5y6m8ahjUaNIXMXkj9i2zalvfgsXfuGLTG1uxrLMEs8pKv4djYK/ZyCQVwOlRMh5PxuQKRhyxxZCMDgwQF9fn6MfBuGQi0yh8L/A8eTfL22bme98D7Pe/m48T+bWNKzEMOtv/SHb7r7LeTkCTzB2Wz0yHgmZJP4VX/oq1dPm5BN/jqokdA0p4+z6y+957utfov3Rh5yU6aTkocVidD71OBtvuQkzMexb6DN3yqQtmP7O9zLnQx9JGvM8Arl8XmIRM+hds4qN11yB1dfh6R707N+SVLbOYskXL6N23vxRZAJRjL3OvW9752mce+FFNEyajFXsQSjZ01c0RImHKRAHUHhSwtFPYct8sdDb04OZskoXUmMCL0ZnBCmQpknTca9m4VkfR2kVWbH9ElCaQKoEm37+E7b/9lcIoYqIEJHOWYHHn8CKS79CddtslCWzA3fc4rQQaBU6g3u2s/oH32XdNZcTP7DPM69AMwz2/uNvvPjL29NW+typyQvnVQpBjLkf+hjT3/LOTOhuSmopQERaRQUdjz3MlptvQCaGCtZxSM+CZVM7fzmLL/4ylS2t6ToC4+Fuk1IhhMZ7T/8gnzn3fKqqqos2+OXDOEkAwQ0F66ilDKiYBRRAZ2cHpmWCyHgOikQhEqRTbU2TmllzWXreBVRObkLaMkuHRhNIO8HWO37Ktrt+gSCfQ4fJNpSmRfNrT2TFl7+e3vmla6fP9TCAzb7//JOV//Vl9v3jr2BbPmXDcVQEFNvvuoM9//wbQnfjFqAOSIlWWcPCz55H8wmvQybi4WM5lIPnnr/8gZ133gaYoZmiNC0aX3E8iy+8GKOmNlKMQCjEwuAgJYZhcOZZH+Osj38SIxYrWFy13DiUAwommCul0i+sKrBxpd7ZYsMfUy99WBFGAR3tzlkARipdVqX/l7+TuXFMfSlyDPCFBum+1bbR6xpYfO4F1M9fkj4+Ow3J8/pevPN2Nt/+U5S0HRE7JLNz5/O3vv5kDvv8JVQ0tnhWEEqBFjMY6drPtl/dwc4//Q45POSbTZiFqqah4iNs/uENVE1tZeorX42dKCzKKlsSm9TE4ou+SKK7i94XViMK9JeJ63cmf/sdP6NiShPTTzvds1aBF0hT0XzSm4h3drD5hmudKMUyZM6E2Yhs26aqqppPfPqzvO2dpzlnKJbROzGWwkzoswGjhPyWYi9I9RcGbFvS1dWZ7W1w45ir42fdl2EIMiXipu2P7ixB5TMehUQw/8yP0nbC67yJX1i8ePedbP75bRnijwJKIU2LlteeyPLPX0rFlDZPzwI4BIwOHc89wfPf+hrbf30HMj6CCFlBCJwknkRXBxuuu4KBzes8zwH0RNOyqZo2l8Vf/DI1c+b56+bKTfyZebLjcbb++Id0PvYgWiwkvkqhbI0Z7z6DWR/8iGNsLkM0aiGwbZv6hkmce8FFvP1d7wYoK/GXClEl6YhvJERhAtm4RI+6KxigZlt0tLeHnZlsxLwMnVmX3cFEKh1pmP6YFm1vfAvz3nsGSuVMoxCAxbbf/ZpNt/4IZZnFEb9t0/amt3LYJV+morHFP5zY0LHiA7z4q5/x/De/SvfKZxG6HlqvTk2LlM7BpINbN7Ph2iuId+wNZaBTCKRpU7/kcBZfeGleea/U5Ppl9AldJ9GddA+uXRmaCTgejhhzz/400996WhlUgeAXzrIspkxt4oKLv8ib3vo2pJSOO7rsMHYiQGQGENVol01rUZ/zV0CFEFiWRXv7AWc3cFmpwuuhyv8T9JhpMvmIo1j62XMRFTUo22WMA4Qu2f7H37LpRzciE/GiiN+2bWa+7TRH7J/U7JlIJIRAi+n0bV7Hqv/+Bpt/dCNWX49DQKHVDPJCqEUsRtdzT7P55huRI4O+jMSxdWRKf6mEzZTjTmDR5y5Cr6pOB+2EeWcc9+AONl79PYZ3bw3MHszCIWWHOO9Cml/zOpRPjECIlgKvmqZF27TpXHzpl3jdiSdhhjzotNx4lBsivZnZZbbCqwTOs8UZ+vxCeoUQDA0OMjAwgEilkiYZQbGJRXkIe31t21S1TWfJuRdR1TQdaWcq+yghELpi5z1/YfOPf+iI4EKEJsZUv9KWzHjLO1h83kUYNZO8iV/XkDLBrr//gZXfuIz2h/+D0IRDrJ7SjjsoC1Qqd0JKTzVJ6AZ77/0bL97xU5TKNtA5reXH8gNIS9Hyxrcy96xPZFKIQw5fGDH6XljDpqsvx+rtDO8etCXGpGYWXXgJkw8/sgj3YDCDsiyL2XPmcsmXv8orj3913vmT5YSxdmYUJQEkfyuBCUT3u6fE8BRD0DSNvr4+hgYG8neolAjv+lcU5K6GlBiVlSz57LnJdFu3xUogNMmuf/yF9ddeiTU4kG11D7GyqYCSaW95B0sv+AJGrQ/xVxgM7d/Jmiu/x9rL/4/hPbsLG/qSRK+kzNT+z8UplwkI2HHXHey9549pc3GK8L38Q2mvhNSZ9YGPMPM9H0i6B8PPv4jFaH/sIbbeclPy7MGwMQI21TPns/gLX6Zm9pzAswaigGlaLFy8hK9845usOOJIEoliJYxQo4g0V3lPF8E9irAB5HcazUCoIj+T/XxK9xP09fY4EoCX9TeneYU3QwjPHBycZ5/+Iaad/KY8Y5xWIdjzr3+w/torsXOJ3428X+vSyRice/qHWXbBxcRqGsDOruSDroGu2P/Qv3jua5ex569/cKzfup4xYuZoTV42jdAgNKSZYPPNN9H5xCNQYXjOlmfehFbJvI99lumnvhVlRiNGoens+sOv2Xbbj1BWPJJ7sH7x4Sz94lepbGr2PGvAc+59JsU0TY46+hgu++rXmb9w4aju/OMFRTEAr/iA6ARdbEpu+nE6OzuxLCuwDkBA71mZh77SQsoVlzBpef1JzDvzbJSIZRNzTLD3wX+x4fprMAf6/f3t5HsYpHREfqkUs977QRZ9+jyMmgbnO0ieFQgYOom+Tjb++CZWf+eb9G9ajzBiHqK5K3AnK66gmClWoGnEe7rYeO2V9G96ITuJJzUer2elRK9rYMHnPk/jK47z182VQkkbZVlIy0RJG72qitrZcxneu5tEV0ekyDZp2TS+8tUsOvd8jOqagslDfu+IlIrjXnUCF3/pMmbNmTsmxF+K+F8sHYX3EYVGQpE6QTZooJnLbiYgIi12Z2dn4YE76EQbR27ugmlRv2gJS845n1hNPcq1+2sxjb0P/YsXfvC/mN1dCMMpglkYqdSvzs4/54NnsvAT54BRhe3a+YUmELqgZ81KNt1yI93PPo3QNYf4/SY3v5eixw5OpODQ9q1suOJ7HP7t7xBrmomyCtccUJYkNnUaSy6+jBf+39fo27geTU8ePyad6kLCiFHZOJXq6TOpnb+Q+sVLqZ0/j+ppM4lNmoQiFjkDUFqKlje9g0RPN5tuut5JJvJUJbw3Ldu2mTFzNuddeBFt06aP0c5fmvhfLJSVAbgHkyHyqJV6U8+p5KMeceZJ6O/rK8gAlFKOkbDY4CTbpmLKVJZccDE1M+djJ8VZgXNwx4GnHmfd1ZdjdndmiFL5cR0P6ULXmfO+M1j48XPQKqqydH5h6NhDA+z6y+/YfucvGOloz9f1y2g1ClKHRCxGz+qVbL7pehZ/4Sto1Q1Z5xr4tmnZ1MxdzOLPX8YL//11zJ5uqppbqJ45i4bFS6lduIiaWfOpaGrFqKtF6DEHE1t52ylCDUSB0pn5vjMZae9gx113eAZ4+TWtlKK+oYGGhknYIdUIjxlLxqSFCywbh0hmoAQG4I4Q9LnDFRkYnQkopbAt5+x6IUR+aKxU9PT0hMY1JQmkPAahGIJSaLrB/I99gqnHHJcmfnCIv/O5p1jz/f9hZP8+p4JvTtZecNvOrjTvox9n3pkfR+gVGeIXAqFrDG7bxJaf3sL+B+4HyBB/md+WsHYQzYix9757qGhuYcFnzkeJcO5GaVo0rDiaFd/8P+yRIWpmzaZiyhSH4SktKREkPThhQwELjUkmjzv75LmY3d3s+fufc8qt+e+4SilqamqoqIgVPdVCQCIeJx6Ph9x7xocDjJIEkD0wpVJqAYTdioUQDA8PE48nqKyszLtmmgn6+/qiopJ52T3cirmoKcti1vvOYNY73puV4adVGHQ+/QRr/u//MbJ3d+jz+tLtSolm6Mw/+1PM+dDZoFekxVyhayg7wd5772XzT29heNeOTJHQMdrtfUE4EYc7776LqrY2Zrz7g6FDd5WtqF9+pBMdnXTX2onotRYjz3NVHQvPu5BEVwedTz7mpC8XcPsppZgypZFYRWXR4n8qTiURD2PEHP0IRj8oyQsQtdCm21BY6FFNaAwNDTEy4l3sMxGPMzDQ7ygIZSCM3DaUaTLl2OOY/7FPIYzKjGvMMOhdu4p1V/4vw3t2FUf8us7cj3ycOR86G6FVpEVpEdMZbt/D+muvYO33v8vwrp2RKgSHXIWi3aIpRi4TqdDdh9Aqwo9f2TbSsh1JZ4xkXmU7pcwWf+EyGpYsQ5qJEF0LZs+dV2SZ+VQLguGhYUcCKNDOeIn/UAY3YFQIO1ihCQb6+5xy3zkGHCEE8UScvt6+NHctrdhnErekGCpNi5pZc1hy/sXEJmei8LSYQf+G1az+zjcZ3PYieogkm+z2bbRYjAWf+DTzPvIJEE4GmRKOe6/jiYd5/quXsvN3v0ZZZmTm4ttvifEQqR07nWOl6Zi9vWy67goGQh78MT7gGJWVVNTOX8yyr/wXtXPmOwbIgLFWV1ezcNGiEjcWRXd3Z4jaAONj/EvBmDMA94CDbDxOpN8Q3d1d+UqDEIwMjzA40I/fBOYyg7CLqaTEqK1l0WfPp37xcqRlO1Z9Q6d3wxpWf/dbDGzdjIgZee7DoH/SthCVVSw893xmf+hsEDGUUmgxHWuwhy0/uZnV3/oafRvWOjX6ypHZVlIQVD7hZy2BYTC4Yzsbr/4e8f07Qofujg6ItN1Ei+loFTG0Cg2kiT3Qx8iu7XQ9/jCDmzdQNbUpUAmVUjJz1mzmzJ2PXUowkYD2AwcwLbOgR6wUKFX6LXmLKWwM9HsmOUuuSXA3k9Lz9+7ezRFHHJn1vAD6+nqJx+Pp54PTlLOZgC++yYbmnnk2zSeegp3M8BMxncHtm1h7+Xfp37QBEauING4lJXpFFQs/ex6z33sG0k5W4zE0+tY+z+af3EznE48iNC2dvZciXBHBfVFy+LPTiNNOiKa0WIyeVSvZcuM1LP7SN9CrJ4160U4hBGgiueBOHQNlx5HxOInuLuKd+xjes5+hndsZ2rmDkb27SXR2kOjvwxx0okaD4zTg6Fe8gsmNjSUV95BSsXfPHqRto/kyx7GP/MuFMTACBiGfHTPgHo8QYJkWO3Zsx0pmXaXKaAkh6O/rc+lXKfdhabumNE2mvfltzP3AmSB1QKLFdAZe3MAL3/02vWvXJI1IpHfIQqcXKdtGr6xi0bnnM/NdH0DammPoGxli5x9+z4t33E68/YB/ZV53kk5efYMyio5F5mqIWIy9/76fipZpLDjnAsgNkioWkussNIfghVAo28QaimP1djNyYD8j+/YysmcXg9u3MrxnF4nOTuK9PahEwgkuIslAkwbeQuHSUkrqGxp4/Yknl/YuCYGZSLBzx/bgKR9H3T8F48YAXNOQ/Ol1lrzixa1bSSQSGKlDM5Kz1tvrSAB6OmEkfMSPWxJI7eQymeG36Jzz0xl+wtAZ2v0ia7//nWShiwrPtvziDJRtE6tvYOGnz2PGO98LGAhdMLhjMy/e9mP2//s+lLQddcJxGqf2NM+NIUvqKMepsRF2e39wEpB2/e4uqtpamPHeDwcegJr/uEgmMQlSMR/SNJEjI9gD/cTb9zCyfx/Du3czuGMbI/v3M7J/H4n+XuTwkEPs6Xb0dL1DoWnpKQobpWpZFq878SQWLFxY0u6vCUFvfz+7du0ieKHGnwOUhQEUowZkP+8twgsh2LVzB7093TQ1t2REeRQ9Pd3YtoWuV7jaiYaHu+JOZVMziz53MdXTZiMTFpqhM3xgB2t/8F16nl/pSfxJZFDkMwFl2xi1dSy+8ItMf9PbUUoHmWD/v+9ny49vZmDbFmdHEpqjZ6ebKxzYlJ6fYgOcykL42eskTZOtP76ZqpZpNJ14qmeBFMfVKjJSk0wgEwnM/n7iHfsY3r2P4d07GNy9k5HdO4m3HyDR04M1NADJlGtHItDTbltRUVlgCsIRv23bzJw1i3e/933OEeclMABd19m9aycdBw6g+6gb5ThKrxwwASQA8BPhNU2no72dHdu309o2LV15RSno6uz0bMeBCFShJHplBYvO+RyNRxyNTFjOzr9/B2v/77/pfPJxtFjh8/rctQuUbRFrmMTSiy6h7U1vR2kGIwf2sv2O29n9599hx0dCtVlgyrKJWBRgCGUm+lwQuo41MMDG66+ioqmFSSuOzryk0sIeHsEaHCDesZ/hvTsZ2buPoe1bGd6zm3hnJ/GuTmR8xMkHcNtqhIbQDdCL4XXhPEJSKoxYjA995Gxmz51XcuivEIL169YyMjJCzEPtKDYRbjSgbAygVCnAS4QXQpBIxFm18jmOe9Wrs/rq7OhIexHc3YaMvMzcLyUz3/tB2t78TqSl0HSNRPd+Nlz5fToefxStojJ8Y2SIf8mFX6TtLe9EKUX3M4+x+eYb6FmzCk1PvtDlBjeBi2zj4WgSvhuEYTC8ayebrv0BC8/9HPbwCEMvbmdw53ZG9u8jvn8f8Z4uzL6+zOEewlEhhKYnLflGWbSbsMSfIsZ3v/f9nPyGN5Rc0lsIwcjwMKtWrgx4DyfG7g8TRgJID418JqCxZtXz9Pf2Ul1T4+Sd2xbd3V2uCcltI5xBUCYStL7+ZOad9SkUMYQG8Z4DrL/8fznw8H/SxB+WuUnLpHJqM8su+TItp7yJRE8Pu357Jzt+/UsSvb1l8+uHmcayGggjgFZRQe/aF1h56RecKsGW5ag4QqQ/QhORGWvUCQi780spOe097+XMsz6G0PSS6/tpmsaLO7azZfNGNM1L/J8YO38Kyp4NWJotINs9CI4+tWP7drZu3cKKI48CKRkaGnaOA/MrVVXI3YdDrPULF7Hwcxdh1E8GBWZPO+uv+F/2P3B/3i5daGzSMqlqaWXZpV+j+fWn0LtmFS/eehMdjz/q+PvHivgnAAhNwx4ZcQheN7LKjI8+hCN+0zSpq2/g/R/4IO9+/+nEKirKUtxTCMGzTz9Nd1d3plK1G7uJYPp3wYR7K3NFeCEE/f39PPn44xx+xJGQPA3ItxBIuh1/JqCkTcWkRhad93lq5ixC2Qp7qI9NN1zNvn/901c/92MCKSPi8su+QeNxr2LX737Fttt/wtCe3WgVFWUSaQ8eUFH1sPL1HEhgUkqklOi6zoojjuQDHzqTVx7/qmRdhtKJX9M0BgcHeOyRhzzxGI2Q9VJhwjEAL0OeEIInHn+U953+AaY2NzM8PMzQwEDB8wCzYw2cNpVysgvnf/xTTHnVa5G2wh7sYdO1l7Pnnr8UjL3PZQLSNKlqbeOwr3yD6tmzWffdb7P/vnuQluWcaU/pHjuvRS815qHcMN47m/tMxRShu3EyjBiTJk1mwaJFvP7kU3j1Ca+lrr6+LMd4pfvQdVavXMmWTZs8d/+JJv7DKDCA0o2B+VKAYRjs3rmTp59+kre/4zR6e3qSUYDh8qyFUGk/u7IsZr7nA0w/7XQUOnJkkM03XM3uv/4hr8JO0BjB2fnr5s1n6cWXYg8Ps/JLX6R/0wZH3Nd0l9vSgaDKRe5r4Y1Xwe2ONowH0WfqQzpHmKZQMAwdwzCorKqiccpUJk2aREtrK5Mbp1BXW8e06dOZMXMm02fMpKa2Fsuyykr8QgiGhoe5956/peNWyj1XozHfoyIBlMcjAG4Ct22b+++9lxNPOpnu7u50nYBw+CQP6TFNph7zCuZ/8rNolTXI+BBbb7me3X/+XTI8NLc6UX4bKZykZVI3bz6LzzmP7ueeZvuvfok9PBwYbVbwVOQS5jsXys0UxpLYs49jl0iZUec0XaO2ro66+nqmTJlCS0srrW1ttLa10dzcwtSmJhomTaauro5YRUX2miUlg9Eo7GkYBs898zTPPP2Uh++/dLffaM3/BFQBMgN2L56u67ywehUrn32W/v5+bCnRI9Tbl5ZF7cw5LLzgEiqmTsMaGmDrj69nx913umLLszDwKZqrULZN3byFTH/L29l+1510PfeM46+eQIa+UpjCWBF7aje3bTvLZlNRUUF1dTU1dbU0Nk5h6tQmWlpaaZs+jba2aUyeMoXGyZOpqa3DiMWIxWIkI8Iz1YmlLOsOHwRCCOIjI/zlj79nZHiYWI4NaYLZ/bJg1N7YcqsCQgji8Th/+v3vaJs+PdqsSolRXcPCc8+nYfmRyMQw2352Mzt+9Qsf4g9GqqZtBnVz5rHj7rsY3rcHLRYreDz5RIDxFNndlaCF0NB1nVjMoK6unobJk2lsnMKMmTNpbWujqbmFpqYmpkydSm1NTZrQU+DW8ZVSY0bofmDoOg8+8C+effppjDwb0sQJ+vHEfbwRCIZsVSAWi7Hq+ZVs3LjBN8TSuw3F3DM/RsvJb0Ymhtn+s1vYfufPoxM/OKG7lkn7Yw9hJ+JpkT9lXCxPkP7BBWmbiIswU8y/qqqKuvp66usbaG5poanZ2c1bp02jtaWVSZMbmTSpgcrqGnRdRxMiU204GemlUKNcj7940HWd9vYD/PqXd3jo/iVUvfaY39GAUWUA5ZECslUBy7IY6O8LveMq02T6m97GnA+fDUqy/Re3svX2W51z5KIe2eW0yHBXh1MUNOd5rziGlxKkiNvtMtN1nYqKCqqqqqifNInGxkamTm1K7ubTmNLUxJTGRiZNnkxVVTUVlZUYup5m7U57NlI6qkA5D/oebRDJU4F/e9eveHHrlrzdf6ITP4yBBDAaqkDorD/LZNJhh7PgvIvQq6vZfuftbP3pLUjbjnRwZi4Ujj9QB600kCuyK6XQNA2hCaqrqx0in9xIS2sLLa1ttLa20dTcTHNLKw2TGqirq6eyqspJ5U1mW6YkA3CYSGICnaZbCsRiMf593z+5569/QdfLb/UfC5jgKkAKouf7K9uicmozSy68lOoZM9l51y/Y8qMbnaOqND1yzkBkjENEI44XuF1p7t3ciBnU1NRSW1vL5MYpTJ06leaWFtra2mibPoOpU6cyafJk6usbMGKxLJE91a4cQ+PbeEIsFmPTxg3cduuPiMdHchhAefT+sWAiY8IAyiEFRMr0UxK9ooKFnzmPxmOOYedv7mDjjddgj8SzqsGMfsCaco19bBlBtr88OX9CYOgGsViMmtpaJjc20tjYSEtrG9NnzEi70aZOnUpNbS3V1dVUVlWnJ0viJE+lVIGDTWQvFxiGwYH9+/jhddewZ/eenIy/8uj9YzaW8UYgCoTVsZVlMfuMjzDjXe9m71/+yKYbr0PG456loMYiajUjDRTGvZh2U4TuljqMmEFD/SRq6+pobmqmpbWV5tZW2tqm0dLaSmNjI/UNk6irq0PT9TSDTrnQSB75NVGNb+MFuq4z0N/PTdddy6rnn89L9y0X7Y8VExkzBlAeKSBE/T8zQfMJr2Pexz7B/n/8nfVXfR9zaKhgHbjRl9TdB6VAFEbgFd4qNI3qqioqq6qor2+gccoUmpqaaG1ro23aNJpbWmhsdET26urqpL88dcSvU3Uo1d7LQWQvBxiGQX9/Hzdddw2PPfKQB/EfPKJ/ekxj1hPlUwX87AHSMqmfv5ClX7iEriefYN3l/0diYCCQ+DO4jVX+ivexaW5x3e0v13SNyspK6hsm0TBpEi1JnbylzSHyqU1NNE5upKa2lpra2mSGpNOHTB0FnmzTjHhK7yHIgGEYdHZ08KMbr+c//74fI6+mw8T29/uOa7wRKA7y7QFK2lQ2TGbphRcztGMH66/8PomB/kjFN8bKMJjZzZ0haEKjpraGurp6Jk2aRHNLC80trTQ1NzNt+gxaWlpomDSZhoYGKior0TSRdoO6rfWHdvJRACGoiMXYtnULN153Dc8980xSknK/KOXT+8fafjDmDKB8qoDLHqAUmqaz4BOfQpomL3zvO4x0dhR1qk6pTMBtfHPnFRgxg4rKSqqqqmhsnMLkxik0NzczY+ZMWlrbmDJ1KlOmTqU+6UZLu9JIhrdmGd8Uo3mk1iFwQNd1UIpHHnqQn95yMzu2b/Mo8XXwEj+MkwRQXiYgULbF7Pd9kJqZs3jhe98l3tlZ0pFaUc4ZyBC6U+nG0HXq6uupq29gypQptLa1Jf3lrbS2ttE4ZWraXx5L1QpIBpS4mcah3Xz8QAiBYRh0d3Xy+7t/y59+/ztGhoc8wnzLR7Tj5Tk4SFWADMhEnNYTXkvjsa9g3TVXMNy+vyzn6aUTfzz85RUVlVTXVFNXV8/UpiamTJlKS2sr06ZPp60tReRORppuGBhJK3tqiVOEPjbnzh+CsCCEIBaLMTw0xKMPPchv7rqTTRs2IITIC/Q52Nx9fjCuB4OUHCFoW9TNmc/UV7+WzTffwNCO7ZGr7Xonqwg0zckvr61zgmKmTJnCtGnTaZs+g9a2VqZOdfzltbV1VNXUuERDla41l9bNSygxfQhGH1IBTcPDwzz79FP89U9/5Llnnvat6gvlzfAbT0YyrhJASUxASiobJjPt1Ley609/oH/bi0WV2jZiMWpqaqitq0sGxTiielvbNNqmTaNxqlNcora2Dj3lL0+K7G7GcchffnBA6n3TdR1N07Btm/179/LsM0/x4AMPsO6FNYyMjGAYRgDxl8/iP95SxLirAEUxAaXQjBhTjnoF7Q//m/4tGxHJk4PCt6XQdYNjX3kcrzzuOJYsXcbUpibq6huorq5OG9/cer5K9g34FiQ9BBMQkotp2zaJeJzBgX4OtLfz4pYtPL/yWTat38D+/fuwLCuQ8GFi1fQvy9QsWLo8DpR4SkWJSERkAEIp6ufMR9oWA9tfhKwUTBGpPSFEWsxvbW1lalMzkydPprK62n+dJ154/yGAALpUDA0O0tfbS2dnJ3v37qG7s5P+/n5QCt3QfUp457RSZuIf790fWDUhGABEYwICiFXXYA4Nojyfi8YE3OJ8pohogeeLPJXrEJQfVPp/AffkrK1j5wkvxb0EiR9g1birACmIdNw2kBgaDPDVeUfb+UEp4vwETPZ7WcFY0NFLlPgBmFCKbKSJKUh5Y+OmmUBr+bKDQ8RfOkwoBgDln6CxYgITbF1f0jBW8/1SM/h5wYRjAFBuoh27gI1DjGB0YSzndzSIf6Lt/jAB3IBjA2NbmCM77fcQlApjTTdKlT/PYiISPzBxa1mPxoSNtUh3SCIoDcZ+/kZHWpygxA9ga8CEDWEbrcUY6wU5xAiiwfjMl3rZiP0u6NWA3vHGIghGZwJHZ7ELj+UQM/CD8Zyb0doUJjjxAwxqQPt4Y1EIXkpMIDOmQ4xg/Odh9N6Bg4D4UdCjAfvHG5FQyI7ShI63q+flKhWM/5hf3sQP2AJ2GMDe8cYkLJSrkIhXuzD+Nfxf6t6DiUIXo8n0DxLiB4gDWwxgA2ACpVfRGAMYLSYwnjX888eY/ffByhAmHi2kKjO/7IkfHAawxwC2ACMcJAwARpMJTBxpIBun/O8mEHq+OE4kGG1V7yAjfoBOIcQWTQixEegcb2yiwuhOuEoGg0zcRXXbDnKnYjSmxqvNg8N+MfrG3oOQ+AG2K8UBTSl2AtvGG5tiYLR9+tkpwhMbcokxl0GEJdSg56K2Nd4wFut3kBI/QogXlLL7NFA9wLPjjVApMPrSwMHDCAqORgV/XgrgrNfoSnDjEVBWRkgoxVNCaLaGU2D+MWB4vLEqBUZ/MV46TOClC2OzRgcx4SdBdAjBKiEEWrI6yioOInegH4xN6u/Etw+8/MBZk0PEH3oUq0iq/alkoB3Ao+ONVlmGNmapv4ckgvEHNaai+EuD+FHAg0CfUgotWQ9vBLifCZwYFGmEY/ZSqEMSwbjA2NplDnJ9PwdEuxDigdRfmsvf/RCwdbzRKyeM5aKlGMFL50WZeJA9x4d2/SJH9CSwGmDL+rVoW9avTV3ZDvxzvNEr+3DHnHuP/Uv60gZnHscne/Mlt34m8Eel1ECq6Im7IIgF/AnoHm8sRwPGfjFfWu7DsYf8I9vGrOeXlMifBRsU3JeMdQXyawI+gWMgeEnC+Cxq7kv8knyxygSZ3X68GOdLlPBT8AcNtgsc8R+SDMClBvQDPwcGxhvT0YLx4+7jt6NNfJgYc/MSJ/7NwJ0qZ3K9agL+E/jXeGM72jC+i61cBq2Xo71gYo3/JSzyu+FOYB1kbfgZBpD6UkEfcAvQM94YjzZMnIXP3v3GmyBGa3zjLd7nYTVh1n/UYS1wBx6T7lkVWDkxAb8bb6zHCibOS5BLKOO/O5Y6FvcYJtJYJs6ajzpYCn6csKwNkL37A2Qdidrd0U71pMnEdN3CiQ48FZgy3iMYa5hItQAyoHI+KVxh/AqYpAps+OM30eBlRPgpeEDAt3VNGwCHxt2QdyZyS2sbAIau77eVigk4yeu+lzpMTCbgBxmiG220MxV1Di5CehkSPiA6hRBfEkI8J4TI2/3Bg7C7O9qZ0tSMVArhGA1WAEvHeyjjBQcXIzgEufDyJHwAbOBqTdN/AkoqpfJ2f/DZ2VNMAKdU2GbgZGDqeI9oPOEQIzj44GVM/AD/Vkp9BVSvEBpb1r/geZOvaJ9kAFiWtUfTtEHgFKByvEc13nCIEUx8eJkTPsAm4AIhxHohBJvXveB7oy8DSEkBmqaB40aoBV7FBD1ReKzhECOYWHCI6NPQq5T6slLqb6l31Ev0T0Ggcc+lCtjAShAzgCPHe4QTCQ4xgvGFQ4SfBXHge8DNQtNsd8ivHxS07ruYwDCIZ4DDgAXjPdKJBocYwdjCIcLPAwu4EfiuEGIYYGsB4oeQ7j2HASiEEL3A08ByYN54j3giwyGGUH44RPS+YAO3Ad8gedhvGOKHkAzAkQJaUn92AE/huAfnjvfIJzIcYgLlgUOEHwgp4v8KyfM9Con9bggd4ONSBVAOE3gCWCJg/njPwCYI/I8AAALSSURBVMEChxhCODhE8KEhAfwE+CoOTQLBRr9ciBThl2ICAkCpDuBRIUQrsIxD3oHQcIgReMMhwo8EQ8CVwLdwFfGJsvtDESG+bvegUqo7WWBQx/EOVIz3rByM8HJlCIcIvmjYr+DbAq4CBlNfRiV+KDLGv7ujncam5tSLO4RTUPQADhOYNN6z81KAlxpTOETsZYOVwOdR6g4hhAkO4UcR+91QdJJPd0e7yy4grKqqumcsy3wGxzA4h/E+Y/slBClmMJqnIpcL3DgeIvqywjDwK+BipdSjQgillGLrhnUlNVpyll93RztTm1uxbRMh0pWF4yCW4UQPHoJRBCHEuDKGQ0Q+JrBeCPFNnCCfPam1LpX4oUxpvl0dB2hsakr92a/rxoOgngEmA7OB2NjP2SE4BAc9dIG4TQhxSSxW+Q/bttIH9xSj73tB2beNRctXpHPGlVKTgPcCnwBeyaFkokNwCMLAAHC/gptQ6gEhRDx1oVyEn4JRkRsXLF2e/j0pnrYA78BhBMcCVaPR7yE4BAc59OEY1G/Fqd/fDw4NaT4FPUqFUVUcPRhBG/AG4P3A63iZ1xg4BIcAkMBOnErcd+MwgD73DaNB+CkYE8uRmxEAKKgTjiRwKvBGnIpDh9yHh+DlAhJox3Hp3Qvin0KIjUrJuPum0ST8FIyp6XjB0uWI5OgFoMwhtIraNqXUEcAJwHEKlgloBmrGGr9DcAhGCSROwM5+4FkhxBNKqYeB9UBfyqovpY1TvWf0CT8F40ZgKakg5cZqb++gubmpTik1TQixHFiMk3U4A5iOoy5UAEbyI1w/D8EhGC9QOIduKpyUXAvHZ98O7AF2CCHWK6U2gNggBPuEECNSyqxGxpLo3TDuxJOnHiR92smflUC1UqoRIVqE41ZsAOpwmEHDRBjDIXhZg42Tgmvh6O49TjVeOpVSfcCwEMJ04iUEQmRiJ8aL6N3w/wH/CcExCsLXagAAAABJRU5ErkJggg==',
    site: 'https://comix.ws/',
    languages: ['en'],
    hosts: MIRRORS,
    settings: [
      {
        key: 'mirror', type: 'select', label: 'Address', default: MIRRORS[0],
        help: 'The same site under another name, for when one does not load',
        options: MIRRORS.map((m) => ({ value: m, label: m })),
      },
      {
        key: 'deduplicate', type: 'toggle', label: 'One copy of each chapter', default: false,
        help: "When several groups upload the same chapter, keep one: Comix's official one first, then the most voted, then the newest",
      },
    ],
    // As Mihon's extension paces it: 2 a second for the site's pages and API, 5 a second in all.
    rateLimits: [
      ...MIRRORS.map((m) => ({ host: m, requests: 2, seconds: 1, path: '^/(?!images/|assets/)' })),
      ...MIRRORS.map((m) => ({ host: m, requests: 5, seconds: 1 })),
    ],
    links: [{ match: '^https?://(?:www\\.)?comix\\.(?:to|ws|li|st)/title/([a-z0-9]+)(?:-|/|$)', id: '$1' }],
    sorts: [
      { key: 'chapter_updated_at', label: 'Latest update' },
      { key: 'relevance', label: 'Relevance' },
      { key: 'created_at', label: 'Recently added' },
      { key: 'score', label: 'Highest rated' },
      { key: 'follows_total', label: 'Most followed' },
      { key: 'views_7d', label: 'Most viewed, 7 days' },
      { key: 'views_30d', label: 'Most viewed, 30 days' },
      { key: 'views_90d', label: 'Most viewed, 90 days' },
      { key: 'views_total', label: 'Most viewed, all time' },
      { key: 'title', label: 'Title' },
      { key: 'year', label: 'Year' },
    ],
    feeds: [
      { key: 'latest', label: 'Latest updates' },
      { key: 'popular', label: 'Popular' },
      { key: 'new', label: 'Recently added' },
    ],
    filters: [
      {
        key: 'ratings', type: 'multiselect', label: 'Content ratings', default: RATINGS,
        help: 'All of them by default: what to leave out is up to you',
        options: RATINGS.map((r) => ({ value: r, label: r[0].toUpperCase() + r.slice(1) })),
      },
      {
        key: 'types', type: 'multiselect', label: 'Type', default: [],
        help: 'None picked = any',
        options: TYPES.map((t) => ({ value: t, label: t[0].toUpperCase() + t.slice(1) })),
      },
      {
        key: 'status', type: 'multiselect', label: 'Status', default: [],
        help: 'None picked = any',
        options: STATUSES.map(([value, label]) => ({ value, label })),
      },
      {
        key: 'match', type: 'select', label: 'Genres and tags', default: 'and',
        options: [{ value: 'and', label: 'Every one picked' }, { value: 'or', label: 'Any one picked' }],
      },
      { key: 'yearFrom', type: 'number', label: 'From year', help: 'Empty = any' },
      { key: 'yearTo', type: 'number', label: 'To year', help: 'Empty = any' },
      { key: 'minChapters', type: 'number', label: 'At least this many chapters', help: 'Empty = any' },
      { key: 'maxChapters', type: 'number', label: 'At most this many chapters', help: 'Empty = any' },
    ],
    capabilities: ['suggest'],
  },

  /** @param {Hon.Query} q @param {number | null} cursor @returns {Promise<Hon.Page<number>>} */
  async search(q, cursor) {
    const page = cursor || 1;
    const f = q.filters || {};
    /** @type {Array<[string, string | number]>} */
    const query = [];
    let ratings = list(f.ratings).length ? list(f.ratings) : RATINGS;
    let types = list(f.types), statuses = list(f.status);
    /** @type {string[]} */ const genresIn = [];
    /** @type {string[]} */ const genresEx = [];
    /** @type {string[]} */ const demographics = [];
    /** @type {string[]} */ const authors = [];
    /** @type {string[]} */ const artists = [];
    for (const [tags, on] of /** @type {const} */ ([[q.include, true], [q.exclude, false]])) {
      for (const t of tags) {
        const at = t.indexOf(':'), ns = at < 0 ? '' : t.slice(0, at), name = lower(at < 0 ? t : t.slice(at + 1));
        if (ns === 'rating') ratings = on ? ratings.filter((r) => r === name) : ratings.filter((r) => r !== name);
        else if (ns === 'type') types = on ? [name] : (types.length ? types : TYPES).filter((x) => x !== name);
        else if (ns === 'status') statuses = on ? [name] : (statuses.length ? statuses : STATUSES.map((s) => s[0])).filter((x) => x !== name);
        else if (ns === 'demographic' && DEMOGRAPHICS[name]) (on ? demographics : genresEx).push(DEMOGRAPHICS[name]);
        else if ((ns === 'genre' || ns === '') && GENRES[name]) (on ? genresIn : genresEx).push(GENRES[name]);
        else if ((ns === 'format' || ns === '') && FORMATS[name]) (on ? genresIn : genresEx).push(FORMATS[name]);
        else if ((ns === 'author' || ns === 'artist') && on) (ns === 'author' ? authors : artists).push(...(await termIds(ns, name)));
        else if (ns === 'tag' || ns === '') (on ? genresIn : genresEx).push(...(await termIds('tag', name)));
        // Anything else (an author left out, a language) is for the user's own rules in Hon.
      }
    }
    if (!ratings.length || (types.length === 0 && list(f.types).length > 0)) return { items: [], next: null };
    const sort = q.feed === 'popular' ? 'score' : q.feed === 'new' ? 'created_at' : q.feed === 'latest' ? 'chapter_updated_at'
      : q.sort || (q.text.trim() ? 'relevance' : 'chapter_updated_at');
    query.push(['order[' + (sort === 'relevance' && !q.text.trim() ? 'chapter_updated_at' : sort) + ']', sort === 'title' ? 'asc' : 'desc']);
    for (const r of ratings) query.push(['content_rating[]', r]);
    if (types.length && types.length < TYPES.length) for (const t of types) query.push(['types[]', t]);
    for (const s of statuses) query.push(['statuses[]', s]);
    for (const d of demographics) query.push(['demographics[]', d]);
    for (const id of genresIn) query.push(['genres_in[]', id]);
    for (const id of genresEx) query.push(['genres_ex[]', id]);
    if (genresIn.length || genresEx.length) query.push(['genres_mode', f.match === 'or' ? 'or' : 'and']);
    for (const id of authors) query.push(['authors[]', id]);
    for (const id of artists) query.push(['artists[]', id]);
    if (Number(f.yearFrom) > 0) query.push(['year_from', Number(f.yearFrom)]);
    if (Number(f.yearTo) > 0) query.push(['year_to', Number(f.yearTo)]);
    if (Number(f.minChapters) > 0) query.push(['min_chap', Math.floor(Number(f.minChapters))]);
    if (Number(f.maxChapters) > 0) query.push(['max_chap', Math.floor(Number(f.maxChapters))]);
    if (q.text.trim()) query.push(['keyword', q.text.trim()]);
    query.push(['page', page], ['limit', BROWSE_LIMIT]);
    return pageOf(await call('/manga', query));
  },

  /** @param {string} id @returns {Promise<Hon.Item>} */
  async item(id) {
    const m = await call('/manga/' + id, [], '/title/' + id);
    const item = toItem(m, true);
    item.chapters = await chapters(id, '/title/' + slugOf(m));
    return item;
  },

  /** @param {{ id: string, chapter: string | null }} req @returns {Promise<Hon.Image[]>} */
  async pages(req) {
    if (!req.chapter) throw host.error('site', 'Pick a chapter of this series.');
    const r = await call('/chapters/' + req.chapter, [['v', 0], ['w', 0]], '/title/' + req.id);
    const p = r.pages;
    const items = p?.items || [];
    if (!items.length) throw host.error('site', 'Comix has no pages for this chapter.');
    // Hon asks again when a page fails to load: each time within a while, use the next server.
    const triesKey = 'tries:' + req.chapter;
    const tries = Number((await host.cache.get(triesKey)) || 0);
    await host.cache.set(triesKey, tries + 1, 600);
    /** @type {string[]} */
    const alt = (p.alt || []).map(String);
    return items.map((/** @type {{ url: string }} */ image, /** @type {number} */ index) => {
      if (!tries) return image.url;
      const [, scheme, hostname, rest] = /^([a-z]+:\/\/)([^/?#:]+)(.*)$/i.exec(image.url) || [];
      if (!hostname) return image.url;
      const label = hostname.split('.')[0], domain = hostname.slice(label.length + 1);
      const domains = [...new Set([domain, alt.length ? alt[index % alt.length] : null, p.alt2 == null ? null : String(p.alt2)].filter(Boolean))];
      const labels = [...new Set([label, p.alt_node == null ? null : String(p.alt_node)].filter(Boolean))];
      const hosts = labels.flatMap((l) => domains.map((d) => l + '.' + d));
      return scheme + hosts[tries % hosts.length] + rest;
    });
  },

  /** @param {string} text */
  async suggest(text) {
    const t = lower(text);
    if (!t) return [];
    const local = [
      ...Object.keys(GENRES).map((g) => 'genre:' + g),
      ...Object.keys(FORMATS).map((g) => 'format:' + g),
      ...Object.keys(DEMOGRAPHICS).map((g) => 'demographic:' + g),
      ...RATINGS.map((r) => 'rating:' + r),
      ...TYPES.map((x) => 'type:' + x),
      ...STATUSES.map((s) => 'status:' + s[0]),
    ].filter((k) => k.includes(t));
    /** @type {string[]} */
    let found = [];
    if (t.length >= 3) {
      found = await call('/tags/search', [['type', 'tag'], ['q', t], ['limit', 10]])
        .then((hits) => (hits || []).map((/** @type {any} */ h) => 'tag:' + lower(h.label)))
        .catch(() => []);
    }
    return [...new Set([...local, ...found])].slice(0, 20).map((tag) => ({ tag }));
  },

  tests: {
    async 'the key signs a request the site accepts'() {
      /** @type {Hon.Page} */
      const r = await this.search({ text: '', include: [], exclude: [], sort: '', feed: 'latest', minPages: 0, maxPages: 0, filters: {} }, null);
      if (!r.items.length) throw new Error('nothing listed');
      if (!r.items.some((i) => i.thumb)) throw new Error('no covers');
    },
    async 'a series opens with chapters, and a chapter has pages'() {
      /** @type {Hon.Page} */
      const r = await this.search({ text: '', include: [], exclude: [], sort: '', feed: 'popular', minPages: 0, maxPages: 0, filters: {} }, null);
      const item = await this.item(r.items[0].id);
      if (!item.chapters?.length) throw new Error('no chapters');
      const pages = await this.pages({ id: item.id, chapter: item.chapters[item.chapters.length - 1].id });
      if (!pages.length || !String(pages[0]).startsWith('https://')) throw new Error('bad pages');
    },
  },
};

// For the offline tests: the signing and unmasking, without the site.
var comixInternals = { compress, canonical, sign, unmask, words, base64url, ago, deduplicate, resolve, pathOf, utf8 };

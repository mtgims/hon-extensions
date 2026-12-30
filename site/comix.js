// @ts-check
// Comix (comix.ws, formerly comix.to).
// Based on Keiyoushi's Comix extension for Mihon (https://github.com/keiyoushi/extensions-source,
// src/en/comix), Apache-2.0; rewritten in JavaScript for Hon.
// Its API wants every request signed with a key that only the site's own script gives out, in
// a browser, and answers in a scrambled, deflated form. The key comes from a hidden page
// (host.browser.run); the site's own check (Turnstile) is shown to the user when it asks.

const VERSION = '1.2.2';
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

// The site's script keeps the key on objects made with {"__proto__":null} inside its module,
// out of FIND_KEY's sight from globalThis. Their names change with every build, so they're
// found by that shape and handed to globalThis at the module's end.
/** @param {string} code */
function exposeHolders(code) {
  const names = [...new Set([...code.matchAll(/([\w$]+)=\{"__proto__":null\}/g)].map((m) => m[1]))];
  return names.length ? '\n;' + names.map((n, i) => 'globalThis.__honHolder' + i + '=' + n + ';').join('') : '';
}

/** @type {Promise<SiteKey> | null} */
let reading = null;

// A key is good for a day. It's kept on disk too, so a new start of the app doesn't need the
// hidden page again; one the site retired meanwhile is noticed at the first call and replaced.
const KEY_DAY = 86400;

/** The site's current key: kept for a day, read again when the site retires it. */
async function siteKey() {
  /** @type {SiteKey | null} */
  const kept = await host.cache.get('key:' + site());
  if (kept) return kept;
  /** @type {{ key: SiteKey, until: number } | null} */
  const saved = await host.storage.get('key:' + site());
  const left = saved ? Math.floor((saved.until - Date.now()) / 1000) : 0;
  if (saved && left > 60) {
    await host.cache.set('key:' + site(), /** @type {any} */ (saved.key), left);
    return saved.key;
  }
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
      html: '<script type="module">' + code.replace(/<\/script/gi, '<\\/script') + exposeHolders(code) + '</script>',
      expression: FIND_KEY,
      timeout: 20000,
    });
    if (!got || got.material?.length !== 64 + MASK_SIZE) throw new Error('the page gave no key');
    const m = got.material;
    /** @type {SiteKey} */
    const key = { kid: got.kid, inner: words(m, 0), outer: words(m, 32), mask: m.slice(64, 64 + MASK_SIZE), build };
    await host.cache.set('key:' + site(), /** @type {any} */ (key), KEY_DAY);
    await host.storage.set('key:' + site(), /** @type {any} */ ({ key, until: Date.now() + KEY_DAY * 1000 }));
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
  await host.storage.remove('key:' + site());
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
    altTitles: m.altTitles,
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
    icon: 'data:image/webp;base64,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',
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
      // A title can be listed before its first chapter: take the first of five that has some.
      let item;
      for (const i of r.items.slice(0, 5)) {
        item = await this.item(i.id);
        if (item.chapters?.length) break;
      }
      if (!item?.chapters?.length) throw new Error('no chapters');
      const pages = await this.pages({ id: item.id, chapter: item.chapters[item.chapters.length - 1].id });
      if (!pages.length || !String(pages[0]).startsWith('https://')) throw new Error('bad pages');
    },
  },
};

// For the offline tests: the signing and unmasking, without the site.
var comixInternals = { compress, canonical, sign, unmask, words, base64url, ago, deduplicate, resolve, pathOf, utf8, siteKey, forgetKey, exposeHolders };

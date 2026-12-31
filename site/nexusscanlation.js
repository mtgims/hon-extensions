// @ts-check
// Helpers every theme shares; tool/build.sh puts this file first in each themed extension.

const MONTHS = {
  jan: 0, january: 0, ene: 0, enero: 0,
  feb: 1, february: 1, febrero: 1,
  mar: 2, march: 2, marzo: 2,
  apr: 3, april: 3, abr: 3, abril: 3,
  may: 4, mayo: 4,
  jun: 5, june: 5, junio: 5,
  jul: 6, july: 6, julio: 6,
  aug: 7, august: 7, ago: 7, agosto: 7,
  sep: 8, sept: 8, september: 8, set: 8, septiembre: 8, setiembre: 8,
  oct: 9, october: 9, octubre: 9,
  nov: 10, november: 10, noviembre: 10,
  dec: 11, december: 11, dic: 11, diciembre: 11,
};

/** @type {Array<[RegExp, number]>} */
const UNITS = [
  [/^(?:sec|second|segundo)s?$/, 1000],
  [/^(?:min|mins|minute|minuto)s?$/, 60000],
  [/^(?:h|hr|hrs|hour|hora)s?$/, 3600000],
  [/^(?:d|day|dia|día)s?$/, 86400000],
  [/^(?:w|week|semana)s?$/, 604800000],
  [/^(?:mes|meses|month|months)$/, 2592000000],
  [/^(?:year|años?|anos?)s?$/, 31536000000],
];

/** @param {string} s */
const plain = (s) => String(s || '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();

/** @param {unknown} s */
const clean = (s) => String(s ?? '').replace(/\s+/g, ' ').trim();

/** "Ciencia Ficción" → "ciencia-ficcion". @param {string} s */
const slugify = (s) => plain(clean(s)).replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');

/** @param {string} s */
const tagName = (s) => clean(s).toLowerCase();

/** @param {string} html */
const textOf = (html) => clean(String(html || '').replace(/<br\s*\/?>/gi, '\n').replace(/<[^>]+>/g, ' ').replace(/&nbsp;/g, ' ').replace(/&amp;/g, '&').replace(/&#0?39;|&apos;/g, "'").replace(/&quot;/g, '"').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&#(\d+);/g, (_, n) => String.fromCharCode(Number(n))));

/**
 * A chapter's date as YYYY-MM-DD, from what sites write: "December 5, 2025", "5 diciembre, 2025",
 * "05/12/2025", "2025-12-05", "2 hours ago", "hace 3 días", "yesterday", "hoy".
 * @param {string | null | undefined} text @param {'mdy' | 'dmy'} [order] for 05/12/2025
 * @returns {string | undefined}
 */
function parseDate(text, order = 'mdy') {
  const s = plain(clean(text)).replace(/[,]/g, ' ').replace(/\s+/g, ' ').trim();
  if (!s) return undefined;
  const day = (/** @type {number} */ ms) => new Date(ms).toISOString().slice(0, 10);
  const now = Date.now();
  if (/^(?:today|hoy|just now|ahora|now)\b/.test(s)) return day(now);
  if (/^(?:yesterday|ayer)\b/.test(s)) return day(now - 86400000);
  const rel = /(\d+|an?|un|una)\s+([a-z]+)\s*(?:ago)?/.exec(s.replace(/^hace\s+/, ''));
  if (rel && (/ago\b/.test(s) || /^hace\b/.test(s))) {
    const n = /^\d+$/.test(rel[1]) ? Number(rel[1]) : 1;
    const unit = UNITS.find(([re]) => re.test(rel[2]));
    if (unit) return day(now - n * unit[1]);
  }
  let m = /(\d{4})[-/.](\d{1,2})[-/.](\d{1,2})/.exec(s);
  if (m) return ymd(+m[1], +m[2] - 1, +m[3]);
  m = /(\d{1,2})[-/.](\d{1,2})[-/.](\d{2,4})/.exec(s);
  if (m) {
    const year = +m[3] < 100 ? 2000 + +m[3] : +m[3];
    const [a, b] = [+m[1], +m[2]];
    const [mo, d] = order === 'dmy' || a > 12 ? [b, a] : [a, b];
    return ymd(year, mo - 1, d);
  }
  const words = s.replace(/\bde(?:l)?\b/g, ' ').replace(/(\d)(?:st|nd|rd|th)\b/g, '$1').split(/[\s.]+/).filter(Boolean);
  let mo = -1, d = 0, y = 0;
  for (const w of words) {
    if (/^\d{4}$/.test(w)) y = +w;
    else if (/^\d{1,2}$/.test(w)) d = d || +w;
    else if (mo < 0 && w in MONTHS) mo = MONTHS[/** @type {keyof typeof MONTHS} */ (w)];
  }
  if (mo >= 0 && d && y) return ymd(y, mo, d);
  return undefined;
}

/** @param {number} y @param {number} m @param {number} d */
function ymd(y, m, d) {
  const t = Date.UTC(y, m, d);
  if (!Number.isFinite(t) || m < 0 || m > 11 || d < 1 || d > 31 || y < 1990 || y > 2100) return undefined;
  return new Date(t).toISOString().slice(0, 10);
}

/**
 * The chapter number in a name or a link: "Chapter 12.5", "Capítulo 3", "Ep. 7", ".../chapter-12-5/".
 * @param {string} name @param {string} [slug]
 * @returns {number | undefined}
 */
function chapterNumber(name, slug) {
  const n = plain(name);
  let m = /(?:chapter|chap|cap[a-z]*|ch|ep[a-z]*|episodio|#)\.?\s*(\d+(?:[.,]\d+)?)/.exec(n);
  if (!m && slug) m = /(?:chapter|capitulo|cap|ch|episode|episodio|ep)[-_]?(\d+(?:[-.]\d+)?)/.exec(plain(slug));
  if (!m) m = /^\s*(\d+(?:[.,]\d+)?)\s*(?:$|[-:–])/.exec(n);
  if (!m) return undefined;
  const v = Number(m[1].replace(',', '.').replace('-', '.'));
  return Number.isFinite(v) ? v : undefined;
}

/**
 * The best picture of an <img>: the widest srcset entry up to `max` px, or its lazy-load
 * attributes, or src. Placeholders (data: links, "lazy" GIFs) are skipped.
 * @param {Record<string, string | null | undefined>} img fields named src, data, lazy, srcset, datasrcset
 * @param {string} base for relative links
 * @param {number} [max]
 */
function bestImage(img, base, max = 600) {
  /** @param {string | null | undefined} u */
  const ok = (u) => !!u && !/^data:|dflazy|lazy[-_]?load|placeholder|loading\.(?:gif|svg)|blank\.(?:gif|png)/i.test(u);
  const sets = [img.datasrcset, img.srcset].filter((s) => s && /\s\d+w/.test(String(s)));
  for (const set of sets) {
    const list = String(set).split(/,\s+(?=\S)/).map((p) => {
      const [u, w] = p.trim().split(/\s+/);
      return { u, w: parseInt(w, 10) || 0 };
    }).filter((p) => ok(p.u)).sort((a, b) => a.w - b.w);
    const fit = list.filter((p) => p.w <= max);
    const pick = fit[fit.length - 1] || list[0];
    if (pick) return resolveUrl(pick.u, base);
  }
  for (const u of [img.data, img.lazy, img.src]) if (ok(u)) return resolveUrl(clean(u), base);
  return undefined;
}

/** @param {string} url @param {string} base */
function resolveUrl(url, base) {
  const u = clean(url);
  if (/^https?:\/\//i.test(u)) return u;
  if (u.startsWith('//')) return 'https:' + u;
  const origin = /^https?:\/\/[^/]+/i.exec(base)?.[0] || '';
  if (u.startsWith('/')) return origin + u;
  return base.replace(/[^/]*$/, '') + u;
}

/**
 * The fields bestImage reads, for host.select.
 * @param {string} sel
 * @returns {{ src: string, data: string, lazy: string, srcset: string, datasrcset: string }}
 */
const imgFields = (sel) => ({
  src: sel + '@src', data: sel + '@data-src', lazy: sel + '@data-lazy-src', srcset: sel + '@srcset', datasrcset: sel + '@data-srcset',
});

/** A blank query, for self-tests. @param {Partial<Hon.Query>} [q] @returns {Hon.Query} */
const query = (q) => ({ text: '', include: [], exclude: [], sort: '', feed: '', minPages: 0, maxPages: 0, filters: {}, ...q });

/**
 * Some sites pin a chapter on top of their list: put chapters in number order when the list goes
 * back by more than a chapter, but leave small steps back (5.4, then 5.11) as the site has them.
 * @param {Hon.Chapter[]} out oldest first
 */
function readingOrder(out) {
  const numbered = out.filter((ch) => ch.number != null);
  const jumpsBack = numbered.some((ch, i) => i > 0 && /** @type {number} */ (ch.number) < /** @type {number} */ (numbered[i - 1].number) - 1);
  if (!jumpsBack || numbered.length < out.length * 0.9) return;
  const at = new Map(out.map((ch, i) => [ch, i]));
  out.sort((a, b) => (a.number ?? Infinity) - (b.number ?? Infinity) || /** @type {number} */ (at.get(a)) - /** @type {number} */ (at.get(b)));
}

// @ts-check
// For themes' self-tests; tool/themes.py puts it only in the themes that call it.

/**
 * A site can list a title before its first chapter, or lock all of one's chapters: one of the
 * first five must open.
 * @param {any} source the extension @param {Hon.Item[]} items @param {'first' | 'last'} [which] of a title's chapters
 */
async function opensOne(source, items, which = 'first') {
  for (const listed of items.slice(0, 5)) {
    const item = await source.item(listed.id);
    const free = (item.chapters || []).filter((/** @type {Hon.Chapter} */ ch) => !ch.title.startsWith('Locked'));
    if (!free.length) continue;
    const ch = free[which === 'last' ? free.length - 1 : 0];
    if (!(await source.pages({ id: item.id, chapter: ch.id })).length) throw new Error('no pages');
    return;
  }
  throw new Error('no chapters to open in the first five titles');
}

// @ts-check
// Nexus Scanlation (nexusscanlation.com): a JSON API for the lists and series. A chapter's answer
// carries the keys to its pages, wrapped for a P-256 key sent with the request; the pages are
// encrypted (aes128gcm), shuffled in tiles, or both.
// How the keys are wrapped, the order of the tiles and the chapter limit: from Keiyoushi's Nexus
// Scanlation extension (https://github.com/keiyoushi/extensions-source, Apache License 2.0).

const NEXUSSCANLATION_REVISION = 1;

const P = 0xffffffff00000001000000000000000000000000ffffffffffffffffffffffffn;
const BASE = [0x6b17d1f2e12c4247f8bce6e563a440f277037d812deb33a0f4a13945d898c296n, 0x4fe342e2fe1a7f9b8ee7eb4a7c0f9e162bce33576b315ececbb6406837bf51f5n];
const mod = (/** @type {bigint} */ x) => { const r = x % P; return r < 0n ? r + P : r; };

/** On P-256, in Jacobian coordinates. @typedef {[bigint, bigint, bigint]} Point @param {Point} p @returns {Point} */
function twice([x, y, z]) {
  const yy = (y * y) % P;
  const s = (4n * x * yy) % P;
  const zz = (z * z) % P;
  const m = mod(3n * (x - zz) * (x + zz));
  const x3 = mod(m * m - 2n * s);
  return [x3, mod(m * (s - x3) - 8n * yy * yy), (2n * y * z) % P];
}

/** `p` and an affine point, never the same one here. @param {Point} p @param {bigint[]} q @returns {Point} */
function plus([x, y, z], [qx, qy]) {
  const zz = (z * z) % P;
  const h = mod(qx * zz - x);
  const r = mod(((qy * zz) % P) * z - y);
  const hh = (h * h) % P;
  const hhh = (hh * h) % P;
  const v = (x * hh) % P;
  const x3 = mod(r * r - hhh - 2n * v);
  return [x3, mod(r * (v - x3) - y * hhh), (h * z) % P];
}

/** @param {bigint} k @param {bigint[]} p @returns {bigint[]} */
function times(k, p) {
  /** @type {Point | null} */
  let out = null;
  for (let i = BigInt(k.toString(2).length - 1); i >= 0n; i--) {
    if (out) out = twice(out);
    if ((k >> i) & 1n) out = out ? plus(out, p) : [p[0], p[1], 1n];
  }
  const [x, y, z] = /** @type {Point} */ (out);
  let inverse = 1n;
  let base = z;
  for (let e = P - 2n; e; e >>= 1n) {
    if (e & 1n) inverse = (inverse * base) % P;
    base = (base * base) % P;
  }
  const zz = (inverse * inverse) % P;
  return [(x * zz) % P, (((y * zz) % P) * inverse) % P];
}

const hex32 = (/** @type {bigint} */ n) => n.toString(16).padStart(64, '0');
const onCurve = (/** @type {bigint[]} */ [x, y]) => x < P && y < P && mod(y * y - x * x * x + 3n * x) === 0x5ac635d8aa3a93e7b3ebbd55769886bc651d06b0cc53b0f63bce3c3e27d2604bn;

/** Where the tiles of a page go: [from, to, mirrored], as the reader deals them from `seed`. @param {number} count @param {number} seed @param {number} version */
function deal(count, seed, version) {
  let state = seed >>> 0;
  const next = () => {
    state = (state + 0x6d2b79f5) >>> 0;
    let t = Math.imul(state ^ (state >>> 15), 1 | state);
    t ^= t + Math.imul(t ^ (t >>> 7), 61 | t);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
  const to = Array.from({ length: count }, (_, i) => i);
  for (let i = count - 1; i > 0; i--) {
    const j = Math.floor(next() * (i + 1));
    [to[i], to[j]] = [to[j], to[i]];
  }
  return to.map((at, i) => [i, at, version >= 2 ? Math.floor(next() * 4) : 0]);
}

/** @param {{ file: string, id: string, name: string, site: string, languages: string[], about: string, icon?: string, rev?: number }} c @returns {Hon.Extension<number>} */
function nexusscanlation(c) {
  const SITE = c.site;
  const BARE = SITE.replace(/^https?:\/\/(?:www\.)?/, '');
  const API = 'https://api.' + BARE + '/api/v1';
  const HEADERS = { Referer: SITE + '/' };
  const gone = () => host.error('notFound', 'Not on ' + c.name + ' (removed, or a wrong link).');
  /** @param {Array<[string, string]>} list */
  const options = (list) => list.map(([value, label]) => ({ value, label }));

  /** @param {ExtensionHost.Response} r */
  function checked(r) {
    if (r.ok) return r;
    if (r.status === 404) throw gone();
    if (r.status === 429) throw host.error('limit', c.name + ' asks to slow down. Try again in a few minutes.');
    throw host.error('site', c.name + ' answered ' + r.status + '.');
  }
  /** @param {string} path @param {ExtensionHost.FetchOptions['query']} [q] */
  const get = async (path, q) => checked(await host.fetch(API + path, { query: q, headers: HEADERS })).json();

  /** @returns {Promise<Array<{ slug: string, nombre: string }>>} */
  async function genres() {
    const kept = await host.cache.get('genres');
    if (kept) return /** @type {any} */ (kept);
    const list = (await get('/catalog/genres', { has_series: 'true' })).data || [];
    if (list.length) await host.cache.set('genres', list, 86400);
    return list;
  }

  /** Its novels are text. @param {any[]} list @param {string} [at] what comes before each name in the answer */
  const listed = (list, at = '') => list.filter((m) => m.tipo !== 'novel').map((m) => ({
    id: String(m[at + 'slug']), title: clean(m[at + 'titulo']), url: SITE + '/series/' + m[at + 'slug'], kind: /** @type {const} */ ('series'),
    thumb: m.portada_url ? { url: m.portada_url, headers: HEADERS } : undefined, tags: tagsOf(m),
  }));
  const tagsOf = (/** @type {any} */ m) => {
    const tags = (m.generos || []).map((/** @type {any} */ g) => 'genre:' + tagName(g.nombre));
    if (m.tipo) tags.push('type:' + tagName(m.tipo));
    if (m.clasificacion) tags.push('rating:' + tagName(m.clasificacion));
    if (m.estado) tags.push('status:' + tagName(m.estado).replace(/_/g, ' '));
    for (const a of m.autores || []) for (const [ns, roles] of [['author', 'autor ambos'], ['artist', 'artista ambos']]) if (roles.split(' ').includes(a.rol) && clean(a.nombre)) tags.push(ns + ':' + tagName(a.nombre));
    return [...new Set(tags)];
  };

  /** @type {{ secret: bigint, open: string } | null} */
  let pair = null;
  /** This engine's key pair; its open half in hex. */
  async function keys() {
    if (!pair) {
      const secret = BigInt('0x' + (await host.crypto.random(31, 'hex'))) + 1n;
      const [x, y] = times(secret, BASE);
      pair = { secret, open: '04' + hex32(x) + hex32(y) };
    }
    return pair;
  }

  /** The keys and seeds of a chapter's pages. @param {string} wrapped @param {string} id @returns {Promise<{ k?: Record<string, string>, s?: Record<string, number> }>} */
  async function unwrap(wrapped, id) {
    const mine = await keys();
    const all = await host.crypto.encode({ base64: wrapped.replace(/-/g, '+').replace(/_/g, '/') }, 'hex');
    const theirs = all.slice(-130);
    const point = [BigInt('0x' + theirs.slice(2, 66)), BigInt('0x' + theirs.slice(66))];
    if (!theirs.startsWith('04') || !onCurve(point)) throw host.error('site', c.name + ' changed how its pages are locked.');
    const shared = hex32(times(mine.secret, point)[0]);
    const prk = await host.crypto.hmac('sha256', { hex: theirs + mine.open }, { hex: shared });
    const info = await host.crypto.encode('nexus:lector:v2:' + id, 'hex');
    const key = (await host.crypto.hmac('sha256', { hex: prk }, { hex: info + '01' }));
    return JSON.parse(await host.crypto.decrypt({ algorithm: 'aes-gcm', data: { hex: all.slice(0, -130) }, key: { hex: key.slice(0, 32) }, iv: { hex: key.slice(32, 56) }, output: 'utf8' }));
  }

  return {
    manifest: {
      id: c.id,
      name: c.name,
      version: '1.' + NEXUSSCANLATION_REVISION + '.' + (c.rev || 0),
      support: 'https://github.com/mtgims/hon-extensions',
      api: 1,
      requires: ['sealedPages'],
      description: c.about + ' from ' + BARE,
      icon: c.icon,
      site: SITE + '/',
      languages: c.languages,
      hosts: [BARE],
      // It suspends an address that opens more than 25 chapters in 5 minutes.
      rateLimits: [
        { host: 'api.' + BARE, requests: 8, seconds: 105, path: '/capitulos/' },
        { host: 'api.' + BARE, requests: 3, seconds: 1 },
      ],
      links: [{ match: '^https?://(?:www\\.)?nexusscanlation\\.com/series/([^/?#]+)', id: '$1' }],
      sorts: [
        { key: 'popular', label: 'Popular' },
        { key: 'nuevo', label: 'Newest' },
        { key: 'rating', label: 'Rating' },
        { key: 'az', label: 'A–Z' },
      ],
      feeds: [
        { key: 'latest', label: 'Latest updates' },
        { key: 'popular', label: 'Popular' },
        { key: 'nuevo', label: 'Newest' },
      ],
      filters: [
        { key: 'estado', type: 'select', label: 'Status', default: '', options: options([['', 'Any'], ['en_emision', 'Ongoing'], ['finalizado', 'Completed'], ['pausado', 'Hiatus'], ['cancelado', 'Cancelled'], ['proximamente', 'Upcoming']]) },
        { key: 'tipo', type: 'select', label: 'Type', default: '', options: options([['', 'Any'], ['manhwa', 'Manhwa'], ['manga', 'Manga'], ['manhua', 'Manhua'], ['manfra', 'Manfra'], ['doujinshi', 'Doujinshi']]) },
        { key: 'clasificacion', type: 'select', label: 'Age rating', default: '', options: options([['', 'Any'], ['+15', '+15'], ['+18', '+18']]) },
      ],
      capabilities: ['suggest'],
    },

    async search(q, cursor) {
      const page = cursor || 1;
      const text = q.text.trim();
      const set = ['estado', 'tipo', 'clasificacion'].filter((k) => q.filters[k]);
      if (text && (q.include.length || set.length)) throw host.error('site', c.name + ' searches by name alone, or by genre, author and filters without a name.');
      if (q.feed === 'latest') {
        /** @type {Map<string, Hon.Item>} */
        const seen = new Map();
        for (const i of listed((await get('/public/landing')).latest_updates || [], 'serie_')) if (!seen.has(i.id)) seen.set(i.id, i);
        return { items: [...seen.values()], next: null };
      }
      /** @type {Record<string, string | number>} */
      const p = { page };
      if (text) p.q = text;
      else {
        p.orden = q.feed || q.sort || 'popular';
        for (const k of set) p[k] = String(q.filters[k]);
        for (const t of q.include) {
          const [, ns, name] = /^(?:([^:]+):)?(.*)$/.exec(t) || [];
          if (ns === 'author' && !p.autor) p.autor = name;
          else {
            const g = (!ns || ns === 'genre' || ns === 'tag') && (await genres()).find((x) => slugify(x.nombre) === slugify(name) || x.slug === slugify(name));
            if (!g) throw host.error('site', c.name + ' has no genre "' + t + '".');
            if (p.genero) throw host.error('site', c.name + ' searches one genre at a time.');
            p.genero = g.slug;
          }
        }
      }
      const d = await get(text ? '/catalog/search' : '/catalog', p);
      return { items: listed(d.data || []), next: d.meta?.has_next ? page + 1 : null };
    },

    async item(id) {
      const d = await get('/series/' + encodeURIComponent(id));
      const { serie: m, capitulos } = d.data || d;
      if (!m?.slug) throw gone();
      if (m.tipo === 'novel') throw host.error('site', 'This is a novel: Hon reads pictures only.');
      /** @type {Hon.Chapter[]} */
      const chapters = (capitulos || []).map((/** @type {any} */ ch) => {
        const name = clean(ch.titulo);
        const label = 'Capítulo ' + ch.numero + (name ? ': ' + name : '');
        const group = clean(ch.grupo_nombre || m.grupo_nombre);
        return { id: String(ch.slug), title: ch.es_premium ? 'Locked: ' + label : label, number: Number.isFinite(ch.numero) ? ch.numero : undefined, posted: ch.published_at || undefined, language: 'es', groups: group ? [group] : undefined, pages: ch.total_paginas || undefined };
      });
      chapters.sort((a, b) => (a.number ?? Infinity) - (b.number ?? Infinity));
      return { ...listed([m])[0], altTitles: (m.titulos_alt || []).map(clean).filter(Boolean), chapters, description: clean(m.descripcion) || undefined };
    },

    async pages(req) {
      if (!req.chapter) throw host.error('site', 'Pick a chapter of this series.');
      const open = await host.crypto.encode({ hex: (await keys()).open }, 'base64url');
      const r = await host.fetch(API + '/series/' + encodeURIComponent(req.id) + '/capitulos/' + encodeURIComponent(req.chapter), {
        // A request that names no language is refused.
        headers: { ...HEADERS, 'Accept-Language': 'es', 'X-Rs': open.replace(/=+$/, '') },
      });
      if (r.status === 403) {
        const why = await r.json().catch(() => null);
        if (why?.captcha_required) throw host.error('limit', c.name + ' wants to check that a person is reading, which it only does on its own site. Try again later.');
        throw host.error('site', c.name + ' refused this chapter' + (why?.message ? ' (' + clean(why.message) + ').' : '.'));
      }
      const d = (await checked(r).json()).data || {};
      const list = (d.paginas || []).slice().sort((/** @type {any} */ a, /** @type {any} */ b) => a.orden - b.orden);
      if (!list.length) throw host.error('site', c.name + ' has no pages for this chapter.');
      const { k = {}, s = {} } = d.r ? await unwrap(d.r, d.id) : {};
      return Promise.all(list.map(async (/** @type {any} */ p) => {
        /** @type {any} */
        const image = { url: p.url, headers: HEADERS };
        if (p.w && p.h) [image.width, image.height] = p.sc ? [p.w - (p.w % p.sc.c), p.h - (p.h % p.sc.r)] : [p.w, p.h];
        if (p.e != null && k[p.orden]) image.seal = { aes128gcm: await host.crypto.encode({ base64: k[p.orden].replace(/-/g, '+').replace(/_/g, '/') }, 'hex') };
        if (p.sc && s[p.orden] != null) image.scramble = { c: p.sc.c, r: p.sc.r, v: p.sc.v, seed: s[p.orden] };
        return image;
      }));
    },

    unscramble({ scramble, width, height }) {
      const { c: across, r: down, v, seed } = /** @type {{ c: number, r: number, v: number, seed: number }} */ (scramble);
      const [w, h] = [Math.floor(width / across), Math.floor(height / down)];
      const at = (/** @type {number} */ i) => [(i % across) * w, Math.floor(i / across) * h];
      return {
        width: w * across,
        height: h * down,
        pieces: deal(across * down, seed, v).map(([from, to, mirrored]) => /** @type {[number, number, number, number, number, number, number]} */ ([...at(from), w, h, ...at(to), mirrored])),
      };
    },

    async suggest(text) {
      const t = slugify(text);
      return (await genres()).filter((g) => slugify(g.nombre).includes(t)).slice(0, 20).map((g) => ({ tag: 'genre:' + tagName(g.nombre) }));
    },

    tests: {
      async 'the popular list has covers, and a series opens with chapters and pages'() {
        const r = await this.search(query({ feed: 'popular' }), null);
        if (r.items.length < 10) throw new Error('only ' + r.items.length + ' listed');
        await opensOne(this, r.items, 'last');
      },
    },
  };
}

var extension = nexusscanlation({"file": "nexusscanlation", "id": "com.nexusscanlation", "name": "Nexus Scanlation", "site": "https://nexusscanlation.com", "languages": ["es"], "about": "Manhwa and manga in Spanish", "icon": "data:image/webp;base64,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", "version": "1.1.0"});

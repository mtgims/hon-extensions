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

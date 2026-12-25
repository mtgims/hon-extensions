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
// Ritto (ritto.cc), a Next.js site: the catalogue, a series' chapters and a chapter's pages are
// in the page's flight data (self.__next_f). Built with what Keiyoushi's Ritto extension for
// Mihon (src/es/ritto) learned about the site.

// Raised when this file changes in a way users should get: the version is
// 1.<RITTO_REVISION>.<its own rev>.
const RITTO_REVISION = 2;

/**
 * @typedef {object} RittoSite
 * @property {string} file
 * @property {string} id
 * @property {string} name
 * @property {string} site  https://host, no trailing slash
 * @property {string[]} languages
 * @property {number} [rev]
 * @property {string} [icon]  a file in icons/, built in by tool/themes.py
 * @property {string[]} [moreHosts]  image hosts
 */

/** @param {RittoSite} c @returns {Hon.Extension<number>} */
function ritto(c) {
  const SITE = c.site.replace(/\/+$/, '');
  const BARE = SITE.replace(/^https?:\/\//, '').replace(/^www\./, '');
  const REF = { Referer: SITE + '/' };
  const seriesUrl = (/** @type {string} */ id) => SITE + '/obra/' + id;
  const STATUS = /** @type {Record<string, string>} */ ({ 'en emisión': 'ongoing', finalizado: 'completed', pausado: 'hiatus', cancelado: 'cancelled' });

  /** @param {string} url @param {ExtensionHost.FetchOptions['query']} [query] */
  async function get(url, query) {
    const r = await host.fetch(url, { query, headers: REF });
    if (r.status === 404) throw host.error('notFound', 'Not on ' + c.name + ' (removed, or a wrong link).');
    if (r.status === 429) throw host.error('limit', c.name + ' asks to slow down. Try again in a minute.');
    if (!r.ok) throw host.error('site', c.name + ' answered ' + r.status + '.');
    return r;
  }

  /** The page's Next.js flight data as one text. @param {string} html */
  function flight(html) {
    let out = '';
    for (const m of html.matchAll(/self\.__next_f\.push\(\[1,("(?:[^"\\]|\\.)*")\]\)/g)) {
      try { out += JSON.parse(m[1]); } catch { /* a broken chunk: skip it */ }
    }
    return out;
  }

  /** The JSON value right after `"key":` in a text. @param {string} text @param {string} key */
  function jsonAt(text, key) {
    const at = text.indexOf('"' + key + '":');
    if (at < 0) return undefined;
    const start = at + key.length + 3;
    const open = text[start], close = open === '[' ? ']' : open === '{' ? '}' : '';
    if (!close) return undefined;
    let depth = 0, inString = false;
    for (let i = start; i < text.length; i++) {
      const ch = text[i];
      if (inString) {
        if (ch === '\\') i++;
        else if (ch === '"') inString = false;
      } else if (ch === '"') inString = true;
      else if (ch === open) depth++;
      else if (ch === close && --depth === 0) {
        try { return JSON.parse(text.slice(start, i + 1)); } catch { return undefined; }
      }
    }
    return undefined;
  }

  /** The catalogue's genres, categories and labels. @returns {Promise<Array<{ ns: string, slug: string, name: string }>>} */
  async function options() {
    /** @type {any} */
    const kept = await host.cache.get('options');
    if (kept) return kept;
    const t = flight(await (await get(SITE + '/catalogo')).text());
    /** @type {Array<{ ns: string, slug: string, name: string }>} */
    const out = [];
    // Each title carries "generos" too; the filters' lists come after the titles.
    const lists = t.slice(Math.max(0, t.indexOf('"porTanda":')));
    for (const [key, ns] of [['generos', 'genre'], ['categorias', 'category'], ['etiquetas', 'label']]) {
      /** @type {any} */
      const list = jsonAt(lists, key);
      for (const o of Array.isArray(list) ? list : []) if (o?.slug && o.slug !== 'novela-original') out.push({ ns, slug: String(o.slug), name: clean(o.nombre) });
    }
    if (out.length) await host.cache.set('options', /** @type {any} */ (out), 86400);
    return out;
  }

  /** @param {string | null | undefined} src */
  const thumb = (src) => (src ? { url: String(src), headers: REF } : undefined);
  const rev = c.rev || 0;

  return {
    manifest: {
      id: c.id,
      name: c.name,
      version: '1.' + RITTO_REVISION + '.' + rev,
      support: 'https://github.com/mtgims/hon-extensions',
      api: 1,
      description: 'Manga, manhwa and manhua in Spanish from ' + BARE,
      icon: c.icon,
      site: SITE + '/',
      languages: c.languages,
      hosts: [BARE, ...(c.moreHosts || [])],
      rateLimits: [{ host: BARE, requests: 2, seconds: 1 }],
      links: [{ match: '^https?://(?:www\\.)?' + BARE.replace(/\./g, '\\.') + '/obra/([^/?#]+)', id: '$1' }],
      sorts: [
        { key: 'reciente', label: 'Latest update' },
        { key: 'vistas', label: 'Most viewed' },
        { key: 'nuevas', label: 'Recently added' },
        { key: 'favoritos', label: 'Most favorited' },
        { key: 'titulo', label: 'A–Z' },
      ],
      feeds: [
        { key: 'latest', label: 'Latest updates' },
        { key: 'popular', label: 'Popular' },
      ],
      filters: [
        {
          key: 'tipo', type: 'select', label: 'Type', default: '',
          options: [['', 'Any'], ['MANGA', 'Manga'], ['MANHWA', 'Manhwa'], ['MANHUA', 'Manhua'], ['ONE_SHOT', 'One-shot'], ['DOUJINSHI', 'Doujinshi'], ['OEL', 'OEL'], ['OTRO', 'Other']].map(([value, label]) => ({ value, label })),
        },
        {
          key: 'estado', type: 'select', label: 'Status', default: '',
          options: [['', 'Any'], ['EN_EMISION', 'Ongoing'], ['FINALIZADO', 'Completed'], ['PAUSADO', 'Hiatus'], ['CANCELADO', 'Cancelled']].map(([value, label]) => ({ value, label })),
        },
        { key: 'soloConCapitulos', type: 'toggle', label: 'Only with chapters', default: false },
      ],
      capabilities: ['suggest'],
    },

    async search(q, cursor) {
      const page = cursor || 1;
      /** @type {Record<string, string | number>} */
      const p = { pagina: page, orden: q.feed === 'popular' ? 'vistas' : q.feed === 'latest' ? 'reciente' : q.sort || 'reciente' };
      if (q.text.trim()) p.busqueda = q.text.trim();
      if (q.filters.tipo) p.tipo = String(q.filters.tipo);
      if (q.filters.estado) p.estado = String(q.filters.estado);
      if (q.filters.soloConCapitulos === true) p.soloConCapitulos = 'true';
      const PARAM = /** @type {Record<string, string>} */ ({ genre: 'genero', category: 'categoria', label: 'etiqueta' });
      for (const t of q.include) {
        const at = t.indexOf(':'), ns0 = at < 0 ? 'genre' : t.slice(0, at), name = tagName(at < 0 ? t : t.slice(at + 1));
        const ns = ns0 === 'tag' ? 'genre' : ns0;
        if (!PARAM[ns]) throw host.error('site', c.name + ' searches by genre, category or label, not "' + t + '".');
        if (p[PARAM[ns]]) throw host.error('site', c.name + ' searches one ' + ns + ' at a time.');
        const o = (await options()).find((x) => x.ns === ns && tagName(x.name) === name);
        if (!o) throw host.error('site', c.name + ' has no ' + ns + ' "' + name + '".');
        p[PARAM[ns]] = o.slug;
      }
      const t = flight(await (await get(SITE + '/catalogo', p)).text());
      /** @type {any[] | undefined} */
      const all = jsonAt(t, 'obras');
      const count = /"total":(\d+),"porTanda":(\d+)/.exec(t);
      if (!all || !count) throw host.error('site', c.name + ' changed how it lists its titles.');
      // Page 3 holds pages 1 and 2 as well.
      const total = Number(count[1]), size = Number(count[2]);
      const rows = all.slice((page - 1) * size, page * size);
      /** @type {Hon.Item[]} */
      const items = [];
      for (const row of rows) {
        const id = /\/obra\/([^/?#]+)/.exec(String(row.href || ''))?.[1];
        if (id && row.tipo !== 'NOVELA') items.push({ id, title: clean(row.titulo), url: seriesUrl(id), kind: 'series', thumb: thumb(row.portada) });
      }
      return { items, next: rows.length && page * size < total ? page + 1 : null };
    },

    async item(id) {
      const url = seriesUrl(id);
      const r = await get(url);
      const html = await r.text();
      const t = flight(html);
      const [m] = await r.select('html', {
        title: '.v-fi-t h1', ogTitle: 'meta[property="og:title"]@content', facts: '.v-fi-t > p', by: '.v-fi-aut', alt: '.v-fi-aut .v-solo-e',
        cover: '.v-fi-d img@src', desc: '.v-sino', og: 'meta[property="og:description"]@content',
      });
      const title = clean(m?.title || m?.ogTitle);
      if (!title) throw host.error('notFound', 'Not on ' + c.name + ' (removed, or a wrong link).');
      // "Manga · En emisión · 2014"
      const [type, state] = clean(m?.facts).split(' · ');
      const tags = [];
      for (const g of await r.select('a.v-tag', { href: '@href', name: '' })) {
        const by = /\/catalogo\?(genero|categoria|etiqueta)=/.exec(String(g.href || ''))?.[1];
        if (by) tags.push((by === 'genero' ? 'genre:' : by === 'categoria' ? 'category:' : 'label:') + tagName(String(g.name)));
      }
      if (type) tags.push('type:' + tagName(type));
      const st = STATUS[(state || '').toLowerCase()];
      if (st) tags.push('status:' + st);
      // "Other title · Author, arte de Artist"
      const alt = clean(m?.alt).replace(/ ·$/, '');
      const author = clean(clean(m?.by).slice(clean(m?.alt).length)).split(/, arte de /)[0];
      if (author) tags.push('author:' + tagName(author));
      /** @type {any[]} */
      const rows = jsonAt(t, 'filas') || [];
      /** @type {Hon.Chapter[]} */
      const chapters = [];
      for (const row of rows) {
        const name = [clean(row.etiqueta), clean(row.titulo)].filter(Boolean).join(' - ');
        for (const v of row.versiones || []) {
          const mm = /\/capitulo\/([^/?#]+)(?:\?scan=([^&#]+))?/.exec(String(v.href || ''));
          if (!mm) continue;
          chapters.push({
            id: mm[1] + (mm[2] ? '@' + mm[2] : ''),
            title: v.bloqueo != null ? 'Locked: ' + name : name,
            number: Number.isFinite(Number(row.numero)) ? Number(row.numero) : chapterNumber(name, mm[1]),
            posted: v.iso ? String(v.iso).slice(0, 10) : undefined,
            language: c.languages[0],
            groups: [v.scan, ...(v.con || [])].filter((g) => typeof g === 'string' && g),
          });
        }
      }
      chapters.sort((a, b) => (a.number ?? 0) - (b.number ?? 0));
      return {
        id,
        title,
        altTitle: alt || undefined,
        thumb: thumb(m?.cover),
        url,
        kind: 'series',
        category: type || undefined,
        tags: [...new Set(tags)],
        description: clean(m?.desc || m?.og) || undefined,
        chapters,
      };
    },

    async pages(req) {
      if (!req.chapter) throw host.error('site', 'Pick a chapter of this series.');
      const [ch, scan] = req.chapter.split('@');
      const url = seriesUrl(req.id) + '/capitulo/' + ch + (scan ? '?scan=' + scan : '');
      const r = await get(url);
      const html = await r.text();
      const t = flight(html);
      /** @type {any[]} */
      const servers = jsonAt(t, 'servidores') || [];
      /** @type {string[]} */
      const urls = (servers[0]?.paginas || []).map(String).filter((/** @type {string} */ u) => /^https?:/.test(u));
      if (!urls.length) {
        const why = clean((await r.select('.puerta-scan .aviso-scan__txt > span'))[0]?.text);
        throw host.error('site', why ? 'This chapter is locked on ' + c.name + ': ' + why : c.name + ' has no pages for this chapter.');
      }
      return urls.map((u) => ({ url: u, headers: REF }));
    },

    async suggest(text) {
      const t = tagName(text);
      return (await options()).filter((o) => tagName(o.name).includes(t)).slice(0, 20).map((o) => ({ tag: o.ns + ':' + tagName(o.name) }));
    },

    tests: {
      async 'the latest list has covers, and a series opens with a free chapter'() {
        const r = await this.search(query({ feed: 'latest' }), null);
        if (r.items.length < 10) throw new Error('only ' + r.items.length + ' listed');
        // A group can lock every chapter of a series: one of the first five must have a free one.
        for (const listed of r.items.slice(0, 5)) {
          const item = await this.item(listed.id);
          const free = (item.chapters || []).find((/** @type {Hon.Chapter} */ ch) => !ch.title.startsWith('Locked'));
          if (!free) continue;
          if (!(await this.pages({ id: item.id, chapter: free.id })).length) throw new Error('no pages');
          return;
        }
        throw new Error('no free chapters');
      },
      async 'the second page goes on from the first, and every genre is offered'() {
        const first = await this.search(query({}), null);
        const second = await this.search(query({}), first.next ?? null);
        const ids = new Set(first.items.map((/** @type {Hon.Item} */ i) => i.id));
        if (!second.items.length || second.items.some((/** @type {Hon.Item} */ i) => ids.has(i.id))) throw new Error('the second page repeats the first');
        const all = await options();
        for (const ns of ['genre', 'category', 'label']) if (!all.some((o) => o.ns === ns)) throw new Error('no ' + ns + ' to search by');
        if (all.filter((o) => o.ns === 'genre').length < 10) throw new Error('only a few genres');
      },
    },
  };
}

var extension = ritto({"file": "ritto", "id": "cc.ritto", "name": "Ritto", "site": "https://ritto.cc", "languages": ["es"], "moreHosts": ["somosrit.top"], "icon": "data:image/webp;base64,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", "version": "1.2.0"});

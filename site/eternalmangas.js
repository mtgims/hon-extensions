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
// EternalMangas, from its HTML pages: the catalogue at /series, each series' chapters in a JSON
// payload on its page. Built with what Keiyoushi's EternalMangas extension for Mihon
// (src/es/eternalmangas) learned about the site.

// Raised when this file changes in a way users should get: the version is
// 1.<ETERNAL_REVISION>.<its own rev>.
const ETERNAL_REVISION = 1;

/**
 * @typedef {object} EternalSite
 * @property {string} file
 * @property {string} id
 * @property {string} name
 * @property {string} site  https://host, no trailing slash
 * @property {string[]} languages
 * @property {number} [rev]
 * @property {string} [icon]  a file in icons/, built in by tool/themes.py
 */

/** @param {EternalSite} c @returns {Hon.Extension<number>} */
function eternalmangas(c) {
  const SITE = c.site.replace(/\/+$/, '');
  const BARE = SITE.replace(/^https?:\/\//, '').replace(/^www\./, '');
  const REF = { Referer: SITE + '/' };
  const seriesUrl = (/** @type {string} */ id) => SITE + '/series/' + id;
  const STATUS = /** @type {Record<string, string>} */ ({ 'en emisión': 'ongoing', finalizado: 'completed', pausado: 'hiatus', cancelado: 'cancelled', abandonado: 'dropped' });

  /** @param {string} url @param {ExtensionHost.FetchOptions['query']} [query] */
  async function get(url, query) {
    const r = await host.fetch(url, { query, headers: REF });
    if (r.status === 404) throw host.error('notFound', 'Not on ' + c.name + ' (removed, or a wrong link).');
    if (r.status === 429) throw host.error('limit', c.name + ' asks to slow down. Try again in a minute.');
    if (!r.ok) throw host.error('site', c.name + ' answered ' + r.status + '.');
    return r;
  }

  /** @param {string | null | undefined} href */
  const idOf = (href) => /\/series\/([^/?#]+)/.exec(String(href || ''))?.[1];

  /** The catalogue's own search options, from its form. @returns {Promise<Record<string, Array<{ value: string, name: string }>>>} */
  async function options() {
    /** @type {any} */
    const kept = await host.cache.get('options');
    if (kept) return kept;
    const r = await get(SITE + '/series');
    /** @type {Record<string, Array<{ value: string, name: string }>>} */
    const out = {};
    for (const name of ['type', 'status', 'genre']) {
      out[name] = (await r.select('form select[name="' + name + '"] option', { value: '@value', text: '' })).filter((o) => o.value && o.value !== 'novel').map((o) => ({ value: String(o.value), name: clean(o.text) }));
    }
    await host.cache.set('options', /** @type {any} */ (out), 86400);
    return out;
  }

  const rev = c.rev || 0;

  return {
    manifest: {
      id: c.id,
      name: c.name,
      version: '1.' + ETERNAL_REVISION + '.' + rev,
      support: 'https://github.com/mtgims/hon-extensions',
      api: 1,
      description: 'Manga, manhwa and manhua in Spanish from ' + BARE,
      icon: c.icon,
      site: SITE + '/',
      languages: c.languages,
      hosts: [BARE, 'storage.' + BARE],
      rateLimits: [{ host: BARE, requests: 2, seconds: 1 }, { host: 'storage.' + BARE, requests: 3, seconds: 1 }],
      links: [{ match: '^https?://(?:www\\.)?' + BARE.replace(/\./g, '\\.') + '/series/([^/?#]+)', id: '$1' }],
      feeds: [
        { key: 'latest', label: 'Latest updates' },
        { key: 'popular', label: 'Popular' },
      ],
      filters: [
        {
          key: 'type', type: 'select', label: 'Type', default: '',
          options: [['', 'Any'], ['manga', 'Manga'], ['manhwa', 'Manhwa'], ['manhua', 'Manhua'], ['bl_manhwa', 'BL manhwa'], ['manhwa_bl', 'Manhwa BL'], ['manhua_bl', 'Manhua BL'], ['bl_sin_censura', 'BL sin censura']].map(([value, label]) => ({ value, label })),
        },
        {
          key: 'status', type: 'select', label: 'Status', default: '',
          options: [['', 'Any'], ['ongoing', 'Ongoing'], ['completed', 'Completed'], ['hiatus', 'Hiatus'], ['cancelled', 'Cancelled'], ['dropped', 'Dropped'], ['coming_soon', 'Coming soon']].map(([value, label]) => ({ value, label })),
        },
      ],
      capabilities: ['suggest'],
    },

    async search(q, cursor) {
      const page = cursor || 1;
      if (q.feed === 'popular') {
        if (page > 1) return { items: [] };
        const r = await get(SITE + '/');
        const rows = await r.select('a.em-popular-card', { href: '@href', alt: 'img@alt', src: 'img@src' });
        /** @type {Map<string, Hon.Item>} */
        const seen = new Map();
        for (const row of rows) {
          const id = idOf(row.href);
          if (id && !seen.has(id)) seen.set(id, { id, title: clean(row.alt), url: seriesUrl(id), kind: 'series', thumb: row.src ? { url: String(row.src), headers: REF } : undefined });
        }
        return { items: [...seen.values()] };
      }
      /** @type {Record<string, string | number>} */
      const p = { page };
      if (q.text.trim()) p.search = q.text.trim();
      if (q.filters.type) p.type = String(q.filters.type);
      if (q.filters.status) p.status = String(q.filters.status);
      if (q.include.length > 1) throw host.error('site', c.name + ' searches one genre at a time.');
      for (const t of q.include) {
        const at = t.indexOf(':'), ns = at < 0 ? 'genre' : t.slice(0, at), name = tagName(at < 0 ? t : t.slice(at + 1));
        if (ns !== 'genre' && ns !== 'tag') throw host.error('site', c.name + ' searches by genre only, not "' + t + '".');
        const g = (await options()).genre.find((x) => tagName(x.name) === name);
        if (!g) throw host.error('site', c.name + ' has no genre "' + name + '".');
        p.genre = g.value;
      }
      const r = await get(SITE + '/series', p);
      const rows = await r.select('a.em-series-catalog-card', { href: '@href', alt: 'img@alt', src: 'img@src', type: '.em-series-type-badge' });
      const items = rows.filter((row) => clean(row.type) !== 'Novela' && idOf(row.href)).map((row) => ({
        id: /** @type {string} */ (idOf(row.href)), title: clean(row.alt), url: seriesUrl(/** @type {string} */ (idOf(row.href))), kind: /** @type {const} */ ('series'),
        thumb: row.src ? { url: String(row.src), headers: REF } : undefined,
      }));
      const more = (await r.select('a[rel=next]')).length > 0;
      return { items, next: more && rows.length ? page + 1 : null };
    },

    async item(id) {
      const url = seriesUrl(id);
      const r = await get(url);
      const html = await r.text();
      const [d] = await r.select('html', { title: 'h1', cover: 'img.em-cover-lg@src', og: 'meta[property="og:image"]@content' });
      const title = clean(d?.title);
      if (!title) throw host.error('notFound', 'Not on ' + c.name + ' (removed, or a wrong link).');
      const tags = [];
      for (const g of await r.select('#tab-sinopsis .em-badge')) tags.push('genre:' + tagName(g.text));
      const type = textOf(/<strong[^>]*>\s*Tipo:\s*<\/strong>([\s\S]*?)<\/li>/i.exec(html)?.[1] || '');
      const status = textOf(/<strong[^>]*>\s*Estado:\s*<\/strong>([\s\S]*?)<\/li>/i.exec(html)?.[1] || '').toLowerCase();
      if (type) tags.push('type:' + tagName(type));
      if (STATUS[status]) tags.push('status:' + STATUS[status]);
      /** @type {string[]} */
      const teams = [];
      for (const a of await r.select('#tab-sinopsis a[href*="/teams/"]')) if (clean(a.text)) teams.push(clean(a.text));
      const payload = /<script[^>]*id="em-v2-payload"[^>]*>([\s\S]*?)<\/script>/.exec(html)?.[1];
      /** @type {any[]} */
      const raw = payload ? JSON.parse(payload).content?.chapters || [] : [];
      const now = Date.now();
      /** @type {Hon.Chapter[]} */
      const chapters = [];
      for (const ch of raw) {
        const href = String(ch.url?.url || '');
        const slug = /\/series\/[^/]+\/([^/?#]+)/.exec(href)?.[1];
        if (!slug) continue;
        const name = clean(ch.title);
        const locked = ch.is_locked === true || (ch.unlock_at && Date.parse(ch.unlock_at) > now);
        const n = Number(ch.number);
        chapters.push({
          id: slug,
          title: locked ? 'Locked: ' + name : name,
          number: Number.isFinite(n) ? n : chapterNumber(name, slug),
          posted: ch.published_at ? String(ch.published_at).slice(0, 10) : undefined,
          language: c.languages[0],
          groups: teams.length ? teams : undefined,
        });
      }
      chapters.sort((a, b) => (a.number ?? 0) - (b.number ?? 0));
      const cover = d?.cover || d?.og;
      const alt = textOf(/<p[^>]*>([^<]*)<\/p>\s*<h1/.exec(html)?.[1] || '');
      const desc = textOf((await r.select('#resume-content'))[0]?.html || '');
      return {
        id,
        title,
        altTitle: alt || undefined,
        thumb: cover ? { url: String(cover), headers: REF } : undefined,
        url,
        kind: 'series',
        category: type || undefined,
        tags: [...new Set(tags)],
        description: desc || undefined,
        chapters,
      };
    },

    async pages(req) {
      if (!req.chapter) throw host.error('site', 'Pick a chapter of this series.');
      const url = seriesUrl(req.id) + '/' + req.chapter;
      const r = await get(url);
      const urls = (await r.select('#em-reader-pages img.em-reader-img, img.em-reader-img', { src: '@src', data: '@data-src' })).map((i) => String(i.data || i.src || '')).filter((u) => /^https?:/.test(u));
      if (!urls.length) throw host.error('site', 'This chapter is locked on ' + c.name + ', or has no pages.');
      return [...new Set(urls)].map((u) => ({ url: u, headers: { Referer: url } }));
    },

    async suggest(text) {
      const t = tagName(text);
      return (await options()).genre.filter((g) => tagName(g.name).includes(t)).slice(0, 20).map((g) => ({ tag: 'genre:' + tagName(g.name) }));
    },

    tests: {
      async 'the catalogue has covers, and a series opens with chapters and pages'() {
        const r = await this.search(query({ feed: 'latest' }), null);
        if (r.items.length < 10) throw new Error('only ' + r.items.length + ' listed');
        await opensOne(this, r.items);
      },
    },
  };
}

var extension = eternalmangas({"file": "eternalmangas", "id": "org.eternalmangas", "name": "EternalMangas", "site": "https://eternalmangas.org", "languages": ["es"], "icon": "data:image/webp;base64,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", "version": "1.1.0"});

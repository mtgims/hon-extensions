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
// MHScans (mhscans.com), from its HTML pages: /library (search, sort, filters), chapters from
// /comics/<slug>/chapters?page (X-Pages says how many), pages at /leer/<id>. Built with what
// Keiyoushi's MHScans extension for Mihon (src/es/mhscans) learned about the site.

// Raised when this file changes in a way users should get: the version is
// 1.<MHSCANS_REVISION>.<its own rev>.
const MHSCANS_REVISION = 2;

/**
 * @typedef {object} MHScansSite
 * @property {string} file
 * @property {string} id
 * @property {string} name
 * @property {string} site  https://host, no trailing slash
 * @property {string[]} languages
 * @property {number} [rev]
 * @property {string} [icon]  a file in icons/, built in by tool/themes.py
 */

/** @param {MHScansSite} c @returns {Hon.Extension<number>} */
function mhscans(c) {
  const SITE = c.site.replace(/\/+$/, '');
  const BARE = SITE.replace(/^https?:\/\//, '').replace(/^www\./, '');
  const REF = { Referer: SITE + '/' };
  const seriesUrl = (/** @type {string} */ id) => SITE + '/comics/' + id;
  const STATUS = /** @type {Record<string, string>} */ ({ 'en emisión': 'ongoing', completado: 'completed', 'en hiato': 'hiatus', cancelado: 'cancelled', cancelled: 'cancelled' });

  /** @param {string} url @param {ExtensionHost.FetchOptions['query']} [query] @param {Record<string, string>} [headers] */
  async function get(url, query, headers) {
    const r = await host.fetch(url, { query, headers: { ...REF, ...headers } });
    if (r.status === 404) throw host.error('notFound', 'Not on ' + c.name + ' (removed, or a wrong link).');
    if (r.status === 429) throw host.error('limit', c.name + ' asks to slow down. Try again in a minute.');
    if (!r.ok) throw host.error('site', c.name + ' answered ' + r.status + '.');
    return r;
  }

  /** @returns {Promise<string[]>} */
  async function genres() {
    /** @type {any} */
    const kept = await host.cache.get('genres');
    if (kept) return kept;
    const r = await get(SITE + '/library');
    const out = [...new Set((await r.select('a.dd-opt[href*="genre="]', { href: '@href' })).map((a) => {
      const v = /[?&]genre=([^&#]+)/.exec(String(a.href || ''))?.[1];
      return v ? decodeURIComponent(v.replace(/\+/g, ' ')) : '';
    }).filter(Boolean))];
    if (out.length) await host.cache.set('genres', out, 86400);
    return out;
  }

  /** @param {string | null | undefined} src */
  const thumb = (src) => (src ? { url: resolveUrl(String(src), SITE + '/'), headers: REF } : undefined);
  const rev = c.rev || 0;

  return {
    manifest: {
      id: c.id,
      name: c.name,
      version: '1.' + MHSCANS_REVISION + '.' + rev,
      support: 'https://github.com/mtgims/hon-extensions',
      api: 1,
      description: 'Manhwa and manhua in Spanish from ' + BARE,
      icon: c.icon,
      site: SITE + '/',
      languages: c.languages,
      hosts: [BARE],
      rateLimits: [{ host: BARE, requests: 3, seconds: 1, path: '^/(?!uploads/|wp-content/)' }],
      links: [{ match: '^https?://(?:www\\.)?' + BARE.replace(/\./g, '\\.') + '/comics/([^/?#]+)', id: '$1' }],
      sorts: [
        { key: 'updated', label: 'Latest update' },
        { key: 'views', label: 'Most viewed' },
        { key: 'latest', label: 'Newest' },
        { key: 'rating', label: 'Top rated' },
        { key: 'title', label: 'A–Z' },
      ],
      feeds: [
        { key: 'latest', label: 'Latest updates' },
        { key: 'popular', label: 'Popular' },
      ],
      filters: [
        {
          key: 'type', type: 'select', label: 'Type', default: '',
          options: [['', 'Any'], ['Manhwa', 'Manhwa'], ['Manhua', 'Manhua'], ['Manga', 'Manga']].map(([value, label]) => ({ value, label })),
        },
      ],
      capabilities: ['suggest'],
    },

    async search(q, cursor) {
      const page = cursor || 1;
      /** @type {Record<string, string | number>} */
      const p = { page, sort: q.feed === 'popular' ? 'views' : q.feed === 'latest' ? 'updated' : q.sort || 'updated' };
      if (q.text.trim()) p.q = q.text.trim();
      if (q.filters.type) p.type = String(q.filters.type);
      if (q.include.length > 1) throw host.error('site', c.name + ' searches one genre at a time.');
      for (const t of q.include) {
        const at = t.indexOf(':'), ns = at < 0 ? 'genre' : t.slice(0, at), name = tagName(at < 0 ? t : t.slice(at + 1));
        if (ns !== 'genre' && ns !== 'tag') throw host.error('site', c.name + ' searches by genre only, not "' + t + '".');
        const g = (await genres()).find((x) => tagName(x) === name);
        if (!g) throw host.error('site', c.name + ' has no genre "' + name + '".');
        p.genre = g;
      }
      const r = await get(SITE + '/library', p);
      const rows = await r.select('div.lib-grid > a[href^="/comics/"]', { href: '@href', title: 'p', src: 'img@src', badge: 'div.comic-cover ~ span' });
      /** @type {Hon.Item[]} */
      const items = [];
      for (const row of rows) {
        const id = /\/comics\/([^/?#]+)/.exec(String(row.href || ''))?.[1];
        if (id && clean(row.badge) !== 'Novel') items.push({ id, title: clean(row.title), url: seriesUrl(id), kind: 'series', thumb: thumb(row.src) });
      }
      const more = (await r.select('nav.lib-pagination a[aria-label="Siguiente"]')).length > 0;
      return { items, next: more ? page + 1 : null };
    },

    async item(id) {
      const url = seriesUrl(id);
      const r = await get(url);
      const [d] = await r.select('html', { title: 'h1', desc: '#comic-description', status: '.comic-meta__status' });
      const title = clean(d?.title);
      if (!title) throw host.error('notFound', 'Not on ' + c.name + ' (removed, or a wrong link).');
      // Other series' covers share the class further down: the one named after this series.
      const covers = await r.select('img.comic-cover__img', { src: '@src', alt: '@alt' });
      const cover = (covers.find((i) => clean(i.alt) === title) || covers[0])?.src;
      const tags = (await r.select('.comic-chips li')).map((g) => 'genre:' + tagName(g.text));
      const st = STATUS[clean(d?.status).toLowerCase()];
      if (st) tags.push('status:' + st);
      /** @type {Hon.Chapter[]} */
      const chapters = [];
      const XHR = { 'X-Requested-With': 'XMLHttpRequest', Referer: url };
      /** @param {ExtensionHost.Response} cr @returns {Promise<Hon.Chapter[]>} */
      const rowsOf = async (cr) => (await cr.select('a[data-chapter-num]', { href: '@href', num: '@data-chapter-num', label: '@data-chapter-label', name: '[data-cl-title]', date: '[data-cl-title] + div > span' })).map((row) => {
        const name = clean(row.name || row.label);
        const free = /\/leer\/([^/?#]+)/.exec(String(row.href || ''))?.[1];
        const n = Number(row.num);
        return {
          id: free || 'locked-' + row.num,
          title: free ? name : 'Locked: ' + name,
          number: Number.isFinite(n) ? n : chapterNumber(name, ''),
          posted: parseDate(row.date, 'mdy'),
          language: c.languages[0],
        };
      });
      const first = await get(url + '/chapters', { page: 1 }, XHR);
      const pages = Math.min(100, Number(first.headers['x-pages'] || 1) || 1);
      chapters.push(...await rowsOf(first));
      const rest = await Promise.all(Array.from({ length: pages - 1 }, async (_, i) => rowsOf(await get(url + '/chapters', { page: i + 2 }, XHR))));
      for (const list of rest) chapters.push(...list);
      chapters.sort((a, b) => (a.number ?? 0) - (b.number ?? 0));
      return {
        id,
        title,
        thumb: thumb(cover),
        url,
        kind: 'series',
        tags: [...new Set(tags)],
        description: clean(d?.desc) || undefined,
        chapters,
      };
    },

    async pages(req) {
      if (!req.chapter) throw host.error('site', 'Pick a chapter of this series.');
      if (req.chapter.startsWith('locked-')) throw host.error('site', 'This chapter is locked on ' + c.name + ' (sign-in or early access on the site).');
      const url = SITE + '/leer/' + req.chapter;
      const r = await get(url);
      const urls = (await r.select('img.page-img', { src: '@src', data: '@data-src' })).map((i) => resolveUrl(String(i.data || i.src || ''), url)).filter((u) => /^https?:/.test(u));
      if (!urls.length) throw host.error('site', c.name + ' has no pages for this chapter.');
      return urls.map((u) => ({ url: u, headers: REF }));
    },

    async suggest(text) {
      const t = tagName(text);
      return (await genres()).filter((g) => tagName(g).includes(t)).slice(0, 20).map((g) => ({ tag: 'genre:' + tagName(g) }));
    },

    tests: {
      async 'the latest list has covers, and a series opens with a free chapter'() {
        const r = await this.search(query({ feed: 'latest' }), null);
        if (r.items.length < 10) throw new Error('only ' + r.items.length + ' listed');
        await opensOne(this, r.items);
      },
    },
  };
}

var extension = mhscans({"file": "mhscans", "id": "com.mhscans", "name": "MHScans", "site": "https://mhscans.com", "languages": ["es"], "icon": "data:image/webp;base64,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", "version": "1.2.0"});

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
// SkyMangas (skymangas.com), from its JSON API at api.skymangas.com/api/v1: /manhuas/search,
// /manhuas/<slug>, /chapters/manhua/<id>, /chapters/<slug>/<number>. Page images carry a token
// from the chapter's answer. Built with what Keiyoushi's SkyMangas extension for Mihon
// (src/es/skymangas) learned about the site.

// Raised when this file changes in a way users should get: the version is
// 1.<SKYMANGAS_REVISION>.<its own rev>.
const SKYMANGAS_REVISION = 1;

/**
 * @typedef {object} SkyMangasSite
 * @property {string} file
 * @property {string} id
 * @property {string} name
 * @property {string} site  https://host, no trailing slash
 * @property {string} api  https://api.<host>
 * @property {string[]} languages
 * @property {number} [rev]
 * @property {string} [icon]  a file in icons/, built in by tool/themes.py
 */

/** @param {SkyMangasSite} c @returns {Hon.Extension<number>} */
function skymangas(c) {
  const SITE = c.site.replace(/\/+$/, '');
  const BARE = SITE.replace(/^https?:\/\//, '').replace(/^www\./, '');
  const ROOT = c.api.replace(/\/+$/, '');
  const API = ROOT + '/api/v1';
  const API_HOST = ROOT.replace(/^https?:\/\//, '');
  const REF = { Referer: SITE + '/' };
  const seriesUrl = (/** @type {string} */ id) => SITE + '/manhua/' + id;
  const STATUS = /** @type {Record<number, string>} */ ({ 1: 'ongoing', 2: 'completed', 3: 'hiatus', 4: 'cancelled' });

  /** @param {string} path @param {ExtensionHost.FetchOptions['query']} [query] */
  async function api(path, query) {
    const r = await host.fetch(API + path, { query, headers: { ...REF, Accept: 'application/json' } });
    if (r.status === 404) throw host.error('notFound', 'Not on ' + c.name + ' (removed, or a wrong link).');
    if (r.status === 429) throw host.error('limit', c.name + ' asks to slow down. Try again in a minute.');
    if (!r.ok) throw host.error('site', c.name + ' answered ' + r.status + '.');
    return r.json();
  }

  /** @returns {Promise<{ genres: any[], tags: any[] }>} */
  async function options() {
    /** @type {any} */
    const kept = await host.cache.get('options');
    if (kept) return kept;
    const d = (await api('/manhuas/filters')).data || {};
    const out = { genres: d.genres || [], tags: d.tags || [] };
    await host.cache.set('options', out, 86400);
    return out;
  }

  /** @param {string | null | undefined} u */
  const img = (u) => (u ? { url: resolveUrl(String(u), ROOT + '/'), headers: REF } : undefined);
  const rev = c.rev || 0;

  return {
    manifest: {
      id: c.id,
      name: c.name,
      version: '1.' + SKYMANGAS_REVISION + '.' + rev,
      support: 'https://github.com/mtgims/hon-extensions',
      api: 1,
      description: 'Manhua, manhwa and manga in Spanish from ' + BARE,
      icon: c.icon,
      site: SITE + '/',
      languages: c.languages,
      hosts: [BARE, API_HOST],
      rateLimits: [{ host: API_HOST, requests: 3, seconds: 1, path: '^/api/v1/(?!images/)' }],
      links: [{ match: '^https?://(?:www\\.)?' + BARE.replace(/\./g, '\\.') + '/(?:manhua|leer)/([^/?#]+)', id: '$1' }],
      sorts: [
        { key: 'updated', label: 'Latest update' },
        { key: 'popular', label: 'Popular' },
        { key: 'latest', label: 'Newest' },
        { key: 'rating', label: 'Top rated' },
        { key: 'follows', label: 'Most followed' },
        { key: 'chapters', label: 'Most chapters' },
        { key: 'alpha', label: 'A–Z' },
      ],
      feeds: [
        { key: 'latest', label: 'Latest updates' },
        { key: 'popular', label: 'Popular' },
      ],
      filters: [
        {
          key: 'availability', type: 'select', label: 'Availability', default: 'readable',
          options: [['readable', 'With chapters'], ['all', 'All'], ['catalog_only', 'Without chapters']].map(([value, label]) => ({ value, label })),
        },
        {
          key: 'statusId', type: 'select', label: 'Status', default: '',
          options: [['', 'Any'], ['1', 'Ongoing'], ['2', 'Completed'], ['3', 'Hiatus'], ['4', 'Cancelled']].map(([value, label]) => ({ value, label })),
        },
        {
          key: 'originationId', type: 'select', label: 'Type', default: '',
          options: [['', 'Any'], ['1', 'Manhua'], ['2', 'Manhwa'], ['3', 'Manga']].map(([value, label]) => ({ value, label })),
        },
      ],
      capabilities: ['suggest'],
    },

    async search(q, cursor) {
      const page = cursor || 1;
      /** @type {Record<string, string | number>} */
      const p = { page, perPage: 24, sort: q.feed === 'popular' ? 'popular' : q.feed === 'latest' ? 'updated' : q.sort || 'updated' };
      if (q.text.trim()) p.q = q.text.trim();
      for (const k of ['availability', 'statusId', 'originationId']) if (q.filters[k]) p[k] = String(q.filters[k]);
      if (q.include.length) {
        const o = await options();
        /** @type {string[]} */
        const genres = [], tags = [];
        for (const t of q.include) {
          const at = t.indexOf(':'), ns = at < 0 ? 'genre' : t.slice(0, at), name = tagName(at < 0 ? t : t.slice(at + 1));
          const g = ns === 'genre' ? o.genres.find((x) => tagName(x.name) === name) : undefined;
          const tg = ns === 'tag' || (ns === 'genre' && !g) ? o.tags.find((x) => tagName(x.name) === name) : undefined;
          if (g) genres.push(String(g.id));
          else if (tg) tags.push(String(tg.id));
          else throw host.error('site', c.name + ' has no genre or tag "' + t + '".');
        }
        if (genres.length) p.genres = genres.join(',');
        if (tags.length) p.tags = tags.join(',');
      }
      const d = await api('/manhuas/search', p);
      const items = (d.data || []).map((/** @type {any} */ m) => ({
        id: String(m.slug), title: clean(m.title), url: seriesUrl(m.slug), kind: /** @type {const} */ ('series'), thumb: img(m.coverThumbUrl || m.coverUrl),
      }));
      return { items, next: page < Number(d.meta?.totalPages || 0) ? page + 1 : null };
    },

    async item(id) {
      const m = (await api('/manhuas/' + encodeURIComponent(id))).data;
      if (!m?.id) throw host.error('notFound', 'Not on ' + c.name + ' (removed, or a wrong link).');
      const tags = [];
      for (const g of m.genres || []) tags.push('genre:' + tagName(g.name));
      for (const t of m.tags || []) tags.push('tag:' + tagName(t.name));
      if (m.author) for (const a of String(m.author).split(/\s*,\s*/).filter(Boolean)) tags.push('author:' + tagName(a));
      if (m.artist) for (const a of String(m.artist).split(/\s*,\s*/).filter(Boolean)) tags.push('artist:' + tagName(a));
      if (m.originationName) tags.push('type:' + tagName(m.originationName));
      if (STATUS[m.statusId]) tags.push('status:' + STATUS[m.statusId]);
      /** @type {any[]} */
      const raw = [];
      for (let page = 1; page <= 100; page++) {
        const d = await api('/chapters/manhua/' + m.id, { page, perPage: 100, sort: 'asc' });
        raw.push(...(d.data || []));
        if (page >= Number(d.meta?.totalPages || 1)) break;
      }
      /** @type {Hon.Chapter[]} */
      const chapters = raw.map((ch) => {
        const num = String(ch.chapterNumber).replace(/\.0$/, '');
        const name = 'Capítulo ' + num + (clean(ch.title) ? ': ' + clean(ch.title) : '');
        const locked = ch.isPremium === true && ch.isUnlocked === false;
        return {
          id: num,
          title: locked ? 'Locked: ' + name : name,
          number: Number(ch.chapterNumber),
          posted: ch.publishedAt ? String(ch.publishedAt).slice(0, 10) : undefined,
          pages: Number(ch.pageCount) || undefined,
          language: c.languages[0],
          groups: clean(ch.groupNames) ? String(ch.groupNames).split(/\s*,\s*/).filter(Boolean) : undefined,
        };
      });
      chapters.sort((a, b) => (a.number ?? 0) - (b.number ?? 0));
      return {
        id,
        title: clean(m.title),
        altTitle: clean(m.titleAlt || m.titleOriginal) || undefined,
        thumb: img(m.coverUrl),
        url: seriesUrl(id),
        kind: 'series',
        category: m.originationName || undefined,
        tags: [...new Set(tags)],
        description: textOf(String(m.synopsis || '')) || undefined,
        chapters,
      };
    },

    async pages(req) {
      if (!req.chapter) throw host.error('site', 'Pick a chapter of this series.');
      const d = (await api('/chapters/' + encodeURIComponent(req.id) + '/' + encodeURIComponent(req.chapter))).data || {};
      /** @type {any[]} */
      const pages = (d.pages || []).slice().sort((/** @type {any} */ a, /** @type {any} */ b) => a.pageNumber - b.pageNumber);
      if (!pages.length) throw host.error('site', d.isUnlocked === false ? 'This chapter is locked on ' + c.name + ' (premium).' : c.name + ' has no pages for this chapter.');
      return pages.map((p) => ({ url: resolveUrl(String(p.imageUrl), ROOT + '/'), headers: REF }));
    },

    async suggest(text) {
      const t = tagName(text);
      const o = await options();
      return [...o.genres.map((g) => 'genre:' + tagName(g.name)), ...o.tags.map((g) => 'tag:' + tagName(g.name))]
        .filter((k) => k.slice(k.indexOf(':') + 1).includes(t)).slice(0, 20).map((tag) => ({ tag }));
    },

    tests: {
      async 'the latest list has covers, and a series opens with chapters and pages'() {
        const r = await this.search(query({ feed: 'latest' }), null);
        if (r.items.length < 10) throw new Error('only ' + r.items.length + ' listed');
        await opensOne(this, r.items);
      },
    },
  };
}

var extension = skymangas({"file": "skymangas", "id": "com.skymangas", "name": "SkyMangas", "site": "https://skymangas.com", "api": "https://api.skymangas.com", "languages": ["es"], "icon": "data:image/webp;base64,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", "version": "1.1.0"});

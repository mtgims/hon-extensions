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
// ManhuaTop (manhuatop.org): lists, chapters and pages from the JSON its own pages ask for; only a
// title's details are read from HTML.

// Raised when this file changes in a way users should get: every site's version is
// 1.<MANHUATOP_REVISION>.<its own rev>.
const MANHUATOP_REVISION = 0;

/** @param {string[][]} pairs */
const manhuatopOptions = (pairs) => pairs.map(([value, label]) => ({ value, label }));

/**
 * @typedef {object} ManhuaTopSite
 * @property {string} file
 * @property {string} id
 * @property {string} name
 * @property {string} site  https://host, no trailing slash
 * @property {string[]} languages
 * @property {number} [rev]
 * @property {string} [icon]  a file in icons/, built in by tool/themes.py
 * @property {string} [about]
 */

/** @param {ManhuaTopSite} c @returns {Hon.Extension<number>} */
function manhuatop(c) {
  const SITE = c.site.replace(/\/+$/, '');
  const BARE = SITE.replace(/^https?:\/\//, '').replace(/^www\./, '');
  const REF = { Referer: SITE + '/' };
  const gone = () => host.error('notFound', 'Not on ' + c.name + ' (removed, or a wrong link).');

  /** @param {string} path @param {ExtensionHost.FetchOptions['query']} [q] */
  async function get(path, q) {
    const r = await host.fetch(SITE + path, { query: q, headers: REF });
    if (r.status === 404) throw gone();
    if (r.status === 429) throw host.error('limit', c.name + ' asks to slow down. Try again in a minute.');
    if (!r.ok) throw host.error('site', c.name + ' answered ' + r.status + '.');
    return r;
  }

  /** @param {string | null | undefined} src */
  const picture = (src) => (src ? { url: resolveUrl(src, SITE + '/'), headers: REF } : undefined);
  /** @param {string} id */
  const pathOf = (id) => '/manhua/' + id + '/';
  /** The site refuses an address its own forms wouldn't make, like one with a bare apostrophe. @param {string} path @param {Record<string, string | number>} q */
  const withQuery = (path, q) => path + '?' + Object.entries(q).map(([k, v]) => k + '=' + encodeURIComponent(v).replace(/[!'()~]/g, (x) => '%' + x.charCodeAt(0).toString(16).toUpperCase())).join('&');

  /** The site's genres, most used first, a page at a time. @param {number} page @returns {Promise<{ terms: Array<{ id: string, name: string }>, more: boolean }>} */
  async function genres(page) {
    /** @type {{ terms: Array<{ id: string, name: string }>, more: boolean } | null} */
    const kept = await host.cache.get('genres' + page);
    if (kept) return kept;
    const d = await (await get('/api/genres', { page })).json();
    const out = { terms: (d.terms || []).map((/** @type {any} */ t) => ({ id: String(t.id), name: tagName(t.name) })), more: !!d.hasMore };
    await host.cache.set('genres' + page, out, 86400);
    return out;
  }

  /** @param {string} name */
  async function genreId(name) {
    for (let page = 1; page <= 40; page++) {
      const { terms, more } = await genres(page);
      const g = terms.find((t) => t.name === name);
      if (g) return g.id;
      if (!more) break;
    }
    throw host.error('site', c.name + ' has no genre "' + name + '".');
  }

  return {
    manifest: {
      id: c.id,
      name: c.name,
      version: '1.' + MANHUATOP_REVISION + '.' + (c.rev || 0),
      support: 'https://github.com/mtgims/hon-extensions',
      api: 1,
      description: (c.about || 'Manhua, manhwa and manga') + ' from ' + BARE,
      icon: c.icon,
      site: SITE + '/',
      languages: c.languages,
      hosts: [BARE],
      rateLimits: [{ host: BARE, requests: 3, seconds: 1 }],
      links: [{ match: '^https?://(?:www\\.)?' + BARE.replace(/\./g, '\\.') + '/manhua/([^/?#]+)', id: '$1' }],
      requires: ['chapterPages'],
      sorts: [
        { key: 'latest_update', label: 'Latest update' },
        { key: 'trending-week', label: 'Popular this week' },
        { key: 'trending-month', label: 'Popular this month' },
        { key: 'trending-year', label: 'Popular this year' },
        { key: 'views', label: 'Most viewed' },
        { key: 'rating', label: 'Rating' },
        { key: 'newest', label: 'Recently added' },
        { key: 'title', label: 'Name' },
      ],
      feeds: [
        { key: 'latest_update', label: 'Latest updates' },
        { key: 'trending-week', label: 'Popular this week' },
        { key: 'newest', label: 'Recently added' },
      ],
      filters: [
        { key: 'type', type: 'select', label: 'Type', default: '', options: manhuatopOptions([['', 'Any'], ['Manhua', 'Manhua'], ['Manhwa', 'Manhwa'], ['Manga', 'Manga'], ['Webtoons', 'Webtoons']]) },
        { key: 'status', type: 'select', label: 'Status', default: '', options: manhuatopOptions([['', 'Any'], ['on-going', 'Ongoing'], ['end', 'Completed'], ['on-hold', 'On hold'], ['canceled', 'Canceled']]) },
      ],
      capabilities: ['suggest'],
    },

    async search(q, cursor) {
      const page = cursor || 1;
      const text = q.text.trim();
      /** @type {Record<string, string | number>} */
      const p = { sort: q.feed || q.sort || (text ? 'views' : 'latest_update') };
      if (!q.feed) {
        if (q.exclude.length) throw host.error('site', c.name + ' can’t leave genres out of a search.');
        if (q.include.length > 1) throw host.error('site', c.name + ' searches by one genre at a time.');
        for (const t of q.include) {
          const at = t.indexOf(':'), ns = at < 0 ? 'genre' : t.slice(0, at), name = tagName(at < 0 ? t : t.slice(at + 1));
          if (ns !== 'genre' && ns !== 'tag') throw host.error('site', c.name + ' searches by genre only, not "' + t + '".');
          p.genre = await genreId(name);
        }
        if (text) p.q = text;
        if (q.filters.type) p.manga_type = String(q.filters.type);
        if (q.filters.status) p.status = String(q.filters.status);
      }
      if (page > 1) p.page = page;
      const d = await (await get('/api/discovery', { path: withQuery('/series/', p) })).json();
      const items = (d.items || []).map((/** @type {any} */ x) => ({
        id: x.slug, title: clean(x.title), url: SITE + pathOf(x.slug), kind: 'series', thumb: picture(x.thumbnail), rating: x.rating > 0 ? x.rating : undefined, posted: x.latestChapters?.[0]?.updatedAt || undefined,
        tags: [...(x.mangaType ? ['type:' + tagName(x.mangaType)] : []), ...(x.status ? ['status:' + tagName(x.status)] : [])],
      }));
      return { items, next: items.length && d.hasMore ? page + 1 : null };
    },

    async item(id) {
      const [r, first] = await Promise.all([get(pathOf(id)), /** @type {any} */ (this).chapters({ id, cursor: 1 })]);
      const [d] = await r.select('html', { title: 'h1#manga-title', alt: 'h1#manga-title + p', cover: 'meta[property="og:image"]@content', about: '#detail-panel-synopsis' });
      const title = clean(d?.title);
      if (!title) throw gone();
      const names = clean(d?.alt).split(/\s+\/\s+|\s*;\s*/).filter((n) => n && n !== title);
      const tags = [];
      for (const [ns, path] of [['author', 'author'], ['artist', 'artist'], ['genre', 'genre'], ['tag', 'tag']]) {
        for (const a of await r.select('dl a[href^="/manhua-' + path + '/"]')) tags.push(ns + ':' + tagName(a.text || '').replace(/\s*,$/, ''));
      }
      for (const x of await r.select('dl > div', { label: 'dt', value: 'dd' })) if (clean(x.label) === 'Type' && x.value) tags.push('type:' + tagName(x.value));
      return {
        id, title, altTitle: names[0], altTitles: names.length ? names : undefined, thumb: picture(d?.cover), url: SITE + pathOf(id), kind: 'series', tags: [...new Set(tags)],
        description: clean(d?.about) || undefined, chapters: first.chapters, ...(first.next ? { moreChapters: first.next } : {}),
      };
    },

    async chapters({ id, cursor }) {
      const page = Number(cursor) || 1;
      const d = await (await get('/api/reader', { resource: 'chapters', path: page > 1 ? withQuery(pathOf(id), { chapter_page: page }) : pathOf(id) })).json();
      const chapters = (d.items || []).map((/** @type {any} */ x) => ({
        id: x.slug, title: clean(x.title) + (clean(x.extra) ? ': ' + clean(x.extra) : ''), number: chapterNumber(clean(x.title), x.slug), posted: x.date || undefined, language: c.languages[0],
      })).reverse();
      return { chapters, next: d.hasMore ? page + 1 : null };
    },

    async pages(req) {
      if (!req.chapter) throw host.error('site', 'Pick a chapter of this series.');
      const d = await (await get('/api/reader', { resource: 'content', path: pathOf(req.id) + req.chapter + '/' })).json();
      const urls = (d.images || []).map((/** @type {any} */ i) => picture(i.url)).filter(Boolean);
      if (!urls.length) throw host.error('site', c.name + ' has no pages for this chapter.');
      return urls;
    },

    async suggest(text) {
      const t = tagName(text);
      return (await genres(1)).terms.filter((g) => g.name.includes(t)).map((g) => ({ tag: 'genre:' + g.name }));
    },

    tests: {
      async 'the latest list has covers, and a series opens with chapters and pages'() {
        const r = await this.search(query({ feed: 'latest_update' }), null);
        if (r.items.length < 10) throw new Error('only ' + r.items.length + ' listed');
        await opensOne(this, r.items, 'last');
      },
    },
  };
}

var extension = manhuatop({"file": "manhuatop", "id": "org.manhuatop", "name": "ManhuaTop", "site": "https://manhuatop.org", "languages": ["en"], "icon": "data:image/webp;base64,UklGRrgCAABXRUJQVlA4IKwCAAAwDwCdASpAAEAAPlEgjkSjoiEXCSY4OAUEtgBl7AKnM9r5XfbzwflF/OF+c6VfiR9IDzAboB+zPWAegB5X/7YfBP+137de0iUzTx0OM3sAJBRJlvRCCo4PFy4psl8enVysanLalKtLbirRWV0SWY22EYqmlxY3y/bbLMpTAQcmGx8AAP7/ObNEPFRW/AGlsczvkhvRoRN4IOvSb6jW6+eT4gY+XQxRc6pAuPiLeyAMeV/hf0kW8//BFUy8Ib/9mybnLAzBu/uHeXlJuGBrLgqqkl95MPb7RgwmrbizNb5tCgwP1W1BuLq+Weg+Y/uvxxxBQ05DIzqmSFQOwuc9Udp6HuCT/m8PiU5VoFmi/5lpAX7Lya1cK2GQ9Oef+Ao+OkWMtShe9FU+d7f0WzrQw8w0mB2dLiRUya/u4JYDKkZH/gywqfgPoHRu53p4AIC07CVn/ia0/JHLap556QhAbKvrguWEjgWNSgmnvDHN4X5hxzvc6a4xluV4GxFPKX/ocrO3OTCRgiBNMA48LP8PUcyo1SsJ0reQQvq2CJgBsHvlaPW+FLMlSTvodsm+yOIwFJ8hf5/z4HYH1Eea2YKRU1/JPO3p5H7/erY2scnh7UcFj/JXtB4HZ7nXtuURquP2/G1Wq2kaJJN1GFfBjnO1z28/FMID8IEnbCCDGNC261s+DEeyC0LOktmLjIbn79kt6PXEBzns+UkGDfGuzO7jxGPu8V06mW+1CcDnwdNbdtqcd3k6jvbyh3B7KaO82vZd+f6f56vtrFaP0rJsWc43SEekvSETsj76b4rWj+STk+brwJgVGAl8J8uu0QNC2oZRAxlmAAFJsx5Rj1YiSDpLZh8j27OhyicfPnAb2XzCUOoIDr1p+jYb1h6N5GED6xQ3josBUuRhEI09m0AAAAA=", "version": "1.0.0"});

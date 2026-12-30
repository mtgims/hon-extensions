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
// Sites built on Yii that copy Madara's look: lists at /<directory>/<n>, chapters on the series
// page, pages in .read-content. Each site is a line in yiimadara.sites.json. Built with what
// Keiyoushi's YiiMadara theme for Mihon (lib-multisrc/yiimadara) learned about these sites.

// Raised when this file changes in a way users should get: every site's version is
// 1.<YIIMADARA_REVISION>.<its own rev>.
const YIIMADARA_REVISION = 3;

/**
 * @typedef {object} YiiMadaraSite
 * @property {string} file
 * @property {string} id
 * @property {string} name
 * @property {string} site  https://host, no trailing slash
 * @property {string[]} languages
 * @property {boolean} [adult]  everything on the site is
 * @property {number} [rev]
 * @property {string} [icon]  a file in icons/, built in by tool/themes.py
 * @property {string} [about]
 * @property {string} [path]  where series live, default 'manga'
 * @property {string} [directory]  the list of every series, default 'manga'
 * @property {boolean} [pageSegment]  lists page as /<dir>/page/<n>
 * @property {boolean} [slash]  URLs end in /
 * @property {string} [searchParam]  default 'q'
 * @property {string[]} [moreHosts]  image hosts
 */

/** @param {YiiMadaraSite} c @returns {Hon.Extension<number>} */
function yiimadara(c) {
  const SITE = c.site.replace(/\/+$/, '');
  const BARE = SITE.replace(/^https?:\/\//, '').replace(/^www\./, '');
  const PATH = c.path || 'manga';
  const DIR = c.directory || 'manga';
  const END = c.slash ? '/' : '';
  const REF = { Referer: SITE + '/' };
  const seriesUrl = (/** @type {string} */ id) => SITE + '/' + PATH + '/' + id + END;

  /** @param {string} url @param {ExtensionHost.FetchOptions['query']} [query] */
  async function get(url, query) {
    const r = await host.fetch(url, { query, headers: REF });
    if (r.status === 404) throw host.error('notFound', 'Not on ' + c.name + ' (removed, or a wrong link).');
    if (r.status === 429) throw host.error('limit', c.name + ' asks to slow down. Try again in a minute.');
    if (!r.ok) throw host.error('site', c.name + ' answered ' + r.status + '.');
    return r;
  }

  /** @param {string} path @param {number} page */
  const listUrl = (path, page) => SITE + '/' + path + (c.pageSegment ? '/page/' : '/') + page + END;

  const idRe = new RegExp('/' + PATH + '/([^/?#]+)');

  /** @param {ExtensionHost.Response} r */
  async function cards(r) {
    const rows = await r.select('div.page-item, div.page-item-detail, div.home-item, div.manga-item', { href: 'h3 a@href', title: 'h3 a', ...imgFields('img') });
    /** @type {Map<string, Hon.Item>} */
    const seen = new Map();
    for (const row of rows) {
      const id = idRe.exec(String(row.href || ''))?.[1];
      if (!id || seen.has(id)) continue;
      const src = row.data || row.src;
      seen.set(id, { id, title: clean(row.title), url: seriesUrl(id), kind: 'series', thumb: src ? { url: resolveUrl(src, SITE + '/'), headers: REF } : undefined });
    }
    const more = (await r.select('#blog-pager li.next a')).length > 0;
    return { items: [...seen.values()], more };
  }

  /** @returns {Promise<Array<{ name: string, path: string }>>} */
  async function genres() {
    /** @type {Array<{ name: string, path: string }> | null} */
    const kept = await host.cache.get('genres');
    if (kept) return kept;
    const r = await get(SITE + '/');
    /** @type {Map<string, string>} */
    const seen = new Map();
    for (const a of await r.select('a[href*="genre/"]', { href: '@href', text: '' })) {
      const path = String(a.href || '').replace(/^https?:\/\/[^/]+/, '').replace(/^\/+|\/+$/g, '');
      const name = clean(a.text);
      if (path && name && !seen.has(path)) seen.set(path, name);
    }
    const list = [...seen].map(([path, name]) => ({ name, path }));
    await host.cache.set('genres', list, 86400);
    return list;
  }

  const rev = c.rev || 0;

  return {
    manifest: {
      id: c.id,
      name: c.name,
      version: '1.' + YIIMADARA_REVISION + '.' + rev,
      support: 'https://github.com/mtgims/hon-extensions',
      api: 1,
      description: (c.about || 'Manhwa and manga') + ' from ' + BARE,
      icon: c.icon,
      site: SITE + '/',
      languages: c.languages,
      ...(c.adult ? { adult: true } : {}),
      hosts: [BARE, ...(c.moreHosts || [])],
      rateLimits: [{ host: BARE, requests: 2, seconds: 1 }],
      links: [{ match: '^https?://(?:www\\.)?' + BARE.replace(/\./g, '\\.') + '/' + PATH + '/([^/?#]+)', id: '$1' }],
      sorts: [
        { key: '', label: 'Latest update' },
        { key: 'trending', label: 'Trending' },
        { key: 'latest', label: 'Newest' },
        { key: 'rating', label: 'Rating' },
        { key: 'alphabet', label: 'A–Z' },
      ],
      feeds: [
        { key: 'latest', label: 'Latest updates' },
        { key: 'popular', label: 'Trending' },
      ],
      capabilities: ['suggest'],
    },

    async search(q, cursor) {
      const page = cursor || 1;
      const text = q.text.trim();
      if (text) {
        if (q.include.length) throw host.error('site', c.name + ' can’t search a title and a genre together.');
        // Plain apostrophes make its search fail.
        const r = await get(SITE + '/search' + END, { [c.searchParam || 'q']: text.replace(/'/g, '’'), page });
        const { items, more } = await cards(r);
        return { items, next: more && items.length ? page + 1 : null };
      }
      if (q.include.length > 1) throw host.error('site', c.name + ' lists one genre at a time.');
      let path = DIR;
      for (const t of q.include) {
        const at = t.indexOf(':'), ns = at < 0 ? 'genre' : t.slice(0, at), name = tagName(at < 0 ? t : t.slice(at + 1));
        if (ns !== 'genre' && ns !== 'tag') throw host.error('site', c.name + ' lists by genre only, not "' + t + '".');
        const g = (await genres()).find((x) => tagName(x.name) === name);
        if (!g) throw host.error('site', c.name + ' has no genre "' + name + '".');
        path = g.path;
      }
      const sort = q.feed === 'popular' ? 'trending' : q.feed === 'latest' ? '' : q.sort || '';
      const r = await get(listUrl(path, page), sort ? { orderby: sort } : undefined);
      const { items, more } = await cards(r);
      return { items, next: more && items.length ? page + 1 : null };
    },

    async item(id) {
      const url = seriesUrl(id);
      const r = await get(url);
      const head = (await r.select('.post-title h1'))[0]?.html || '';
      const title = textOf(head.replace(/<span[^>]*>[\s\S]*?<\/span>/gi, ''));
      if (!title) throw host.error('notFound', 'Not on ' + c.name + ' (removed, or a wrong link).');
      const [d] = await r.select('html', imgFields('.summary_image img'));
      /** @type {Map<string, string>} */
      const facts = new Map();
      for (const f of await r.select('.post-content_item', { k: '.summary-heading, b', v: '.summary-content' })) {
        const k = clean(f.k).replace(/[:(].*$/, '').trim().toLowerCase();
        if (k && !facts.has(k)) facts.set(k, clean(f.v));
      }
      /** @param {string} k */
      const fact = (k) => {
        const v = facts.get(k) || '';
        return /^(updating|n\/a|-)$/i.test(v) ? '' : v;
      };
      const tags = [];
      for (const g of fact('genre').split(/\s*,\s*/).filter(Boolean)) tags.push('genre:' + tagName(g));
      for (const a of fact('author').split(/\s*,\s*/).filter(Boolean)) tags.push('author:' + tagName(a));
      for (const a of fact('artist').split(/\s*,\s*/).filter(Boolean)) tags.push('artist:' + tagName(a));
      if (fact('type')) tags.push('type:' + tagName(fact('type')));
      if (fact('status')) tags.push('status:' + tagName(fact('status')));
      const alt = fact('alternative');
      const descHtml = (await r.select('.dsct, .ss-manga, .post-content_item .entry-content'))[0]?.html || '';
      const rows = await r.select('ul.row-content-chapter li', { href: 'a@href', name: 'a', time: '.chapter-time' });
      const chRe = new RegExp('/' + PATH + '/[^/]+/([^/?#]+)');
      /** @type {Hon.Chapter[]} */
      const chapters = [];
      for (const row of rows) {
        const ch = chRe.exec(String(row.href || ''))?.[1];
        if (!ch) continue;
        const name = clean(row.name);
        chapters.push({ id: ch, title: name, number: chapterNumber(name, ch), posted: parseDate(row.time, 'dmy'), language: c.languages[0] });
      }
      chapters.reverse();
      readingOrder(chapters);
      const cover = d?.data || d?.src;
      return {
        id,
        title,
        altTitle: alt ? alt.split(/\s*[,;]\s*/)[0] : undefined,
        altTitles: alt ? alt.split(/\s*[,;]\s*/).filter(Boolean) : undefined,
        thumb: cover ? { url: resolveUrl(cover, url), headers: REF } : undefined,
        url,
        kind: 'series',
        tags: [...new Set(tags)],
        description: [textOf(descHtml.replace(/<\/p>\s*<p[^>]*>/gi, '\n\n')), alt ? 'Also known as: ' + alt : ''].filter(Boolean).join('\n\n') || undefined,
        chapters,
      };
    },

    async pages(req) {
      if (!req.chapter) throw host.error('site', 'Pick a chapter of this series.');
      const url = SITE + '/' + PATH + '/' + req.id + '/' + req.chapter + END;
      const r = await get(url);
      const urls = (await r.select('.read-content img', imgFields(''))).map((i) => String(i.data || i.src || '')).filter((u) => u && !u.startsWith('data:'));
      if (!urls.length) throw host.error('site', c.name + ' has no pages for this chapter.');
      return urls.map((u) => ({ url: resolveUrl(u, url), headers: REF }));
    },

    async suggest(text) {
      const t = tagName(text);
      return (await genres()).filter((g) => tagName(g.name).includes(t)).slice(0, 20).map((g) => ({ tag: 'genre:' + tagName(g.name) }));
    },

    tests: {
      async 'the latest list has covers, and a series opens with chapters and pages'() {
        const r = await this.search(query({ feed: 'latest' }), null);
        if (r.items.length < 10) throw new Error('only ' + r.items.length + ' listed');
        await opensOne(this, r.items, 'last');
      },
    },
  };
}

var theme = { manifest: {"id": "yiimadara", "name": "YiiMadara", "version": "1.3.0", "fields": []}, extension: yiimadara };

;var extension = theme.extension({"id":"cc.manhwa18","name":"Manhwa18.cc","site":"https://manhwa18.cc","languages":["en"],"adult":true,"about":"Adult manhwa","path":"webtoon","directory":"webtoons","icon":"data:image/webp;base64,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","version":"1.3.0"});

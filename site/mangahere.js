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
// MangaFox (fanfox.net) and its sister MangaHere, from their HTML pages: /directory (popular, ?latest), /search (title,
// genres in and out), chapters on the series page, pages from the mobile site's scrolling reader
// (m.<site>/roll_manga). Built with what Keiyoushi's MangaFox extension for Mihon
// (src/en/mangafox) learned about the site.

// Raised when this file changes in a way users should get: the version is
// 1.<MANGAFOX_REVISION>.<its own rev>.
const MANGAFOX_REVISION = 2;

/**
 * @typedef {object} MangaFoxSite
 * @property {string} file
 * @property {string} id
 * @property {string} name
 * @property {string} site  https://host, no trailing slash
 * @property {string[]} languages
 * @property {string[]} [moreHosts]
 * @property {string} [pageExt]  of the directory's pages, '.html' by default
 * @property {string[]} [alsoOn]  extensions with the same series under the same ids
 * @property {number} [rev]
 * @property {string} [icon]
 */

/** @param {MangaFoxSite} c @returns {Hon.Extension<number>} */
function mangafox(c) {
  const SITE = c.site.replace(/\/+$/, '');
  const BARE = SITE.replace(/^https?:\/\//, '').replace(/^www\./, '');
  const MOBILE = 'https://m.' + BARE;
  const REF = { Referer: SITE + '/' };
  const seriesUrl = (/** @type {string} */ id) => SITE + '/manga/' + id + '/';
  const GENRES = /** @type {Array<[string, number]>} */ ([
    ['Action', 1], ['Adventure', 2], ['Comedy', 3], ['Drama', 4], ['Fantasy', 5], ['Martial Arts', 6], ['Shounen', 7], ['Horror', 8],
    ['Supernatural', 9], ['Harem', 10], ['Psychological', 11], ['Romance', 12], ['School Life', 13], ['Shoujo', 14], ['Mystery', 15],
    ['Sci-fi', 16], ['Seinen', 17], ['Tragedy', 18], ['Ecchi', 19], ['Sports', 20], ['Slice of Life', 21], ['Mature', 22],
    ['Shoujo Ai', 23], ['Webtoons', 24], ['Doujinshi', 25], ['One Shot', 26], ['Smut', 27], ['Yaoi', 28], ['Josei', 29],
    ['Historical', 30], ['Shounen Ai', 31], ['Gender Bender', 32], ['Adult', 33], ['Yuri', 34], ['Mecha', 35], ['Lolicon', 36],
    ['Shotacon', 37],
  ]);

  // The site asks once whether to show adult titles; readway=2 makes the mobile reader list every page.
  let cookied = false;
  async function cookies() {
    if (cookied) return;
    await host.cookies.set(SITE + '/', { name: 'isAdult', value: '1' });
    await host.cookies.set(MOBILE + '/', { name: 'isAdult', value: '1' });
    await host.cookies.set(MOBILE + '/', { name: 'readway', value: '2' });
    cookied = true;
  }

  /** @param {string} url @param {Record<string, string>} [headers] */
  async function get(url, headers) {
    await cookies();
    const r = await host.fetch(url, { headers: { ...REF, ...headers } });
    if (r.status === 404) throw host.error('notFound', 'Not on ' + c.name + ' (removed, or a wrong link).');
    if (r.status === 429) throw host.error('limit', c.name + ' asks to slow down. Try again in a minute.');
    if (!r.ok) throw host.error('site', c.name + ' answered ' + r.status + '.');
    return r;
  }

  /** @param {string | null | undefined} src */
  const thumb = (src) => (src ? { url: resolveUrl(String(src), SITE + '/').replace(/^http:/, 'https:'), headers: REF } : undefined);
  /** @param {string | null | undefined} href */
  const idOf = (href) => /\/manga\/([^/?#]+)/.exec(String(href || ''))?.[1];

  /** @param {ExtensionHost.Response} r @param {string} sel */
  async function cards(r, sel) {
    const rows = await r.select(sel, { href: 'a@href', title: 'a@title', src: 'img@src' });
    /** @type {Map<string, Hon.Item>} */
    const seen = new Map();
    for (const row of rows) {
      const id = idOf(row.href);
      if (id && !seen.has(id)) seen.set(id, { id, title: clean(row.title), url: seriesUrl(id), kind: 'series', thumb: thumb(row.src) });
    }
    return [...seen.values()];
  }

  const rev = c.rev || 0;

  return {
    manifest: {
      id: c.id,
      name: c.name,
      version: '1.' + MANGAFOX_REVISION + '.' + rev,
      support: 'https://github.com/mtgims/hon-extensions',
      api: 1,
      description: 'Manga in English from ' + BARE,
      icon: c.icon,
      site: SITE + '/',
      languages: c.languages,
      hosts: [BARE, ...(c.moreHosts || [])],
      alsoOn: c.alsoOn,
      rateLimits: [{ host: BARE, requests: 1, seconds: 1 }],
      links: [{ match: '^https?://(?:www\\.|m\\.)?' + BARE.replace(/\./g, '\\.') + '/(?:roll_)?manga/([^/?#]+)', id: '$1' }],
      feeds: [
        { key: 'latest', label: 'Latest updates' },
        { key: 'popular', label: 'Popular' },
      ],
      capabilities: ['suggest'],
    },

    async search(q, cursor) {
      const page = cursor || 1;
      const text = q.text.trim();
      if (!text && !q.include.length && !q.exclude.length) {
        const r = await get(SITE + '/directory/' + (page > 1 ? page + (c.pageExt || '.html') : '') + (q.feed === 'popular' ? '' : '?latest'));
        const items = await cards(r, 'ul.manga-list-1-list li');
        return { items, next: (await r.select('.pager-list-left a.active + a + a')).length ? page + 1 : null };
      }
      /** @param {string} t */
      const idFor = (t) => {
        const at = t.indexOf(':'), ns = at < 0 ? 'genre' : t.slice(0, at), name = tagName(at < 0 ? t : t.slice(at + 1));
        if (ns !== 'genre' && ns !== 'tag') throw host.error('site', c.name + ' searches by genre only, not "' + t + '".');
        const g = GENRES.find(([n]) => tagName(n) === name);
        if (!g) throw host.error('site', c.name + ' has no genre "' + name + '".');
        return g[1];
      };
      const qs = ['title=' + encodeURIComponent(text), 'genres=' + q.include.map(idFor).join('%2C'), 'nogenres=' + q.exclude.map(idFor).join('%2C'), 'sort=', 'stype=1', 'page=' + page];
      const r = await get(SITE + '/search?' + qs.join('&'));
      const items = await cards(r, 'ul.manga-list-4-list li');
      return { items, next: (await r.select('.pager-list-left a.active + a + a')).length ? page + 1 : null };
    },

    async item(id) {
      const url = seriesUrl(id);
      const r = await get(url);
      const [d] = await r.select('html', { title: '.detail-info-right-title-font', tip: '.detail-info-right-title-tip', desc: 'p.fullcontent', cover: '.detail-info-cover-img@src' });
      const title = clean(d?.title);
      if (!title) throw host.error('notFound', 'Not on ' + c.name + ' (removed, or a wrong link).');
      const tags = [];
      for (const g of await r.select('.detail-info-right-tag-list a')) tags.push('genre:' + tagName(g.text));
      for (const a of await r.select('.detail-info-right-say a')) if (clean(a.text)) tags.push('author:' + tagName(a.text));
      const tip = clean(d?.tip).toLowerCase();
      if (tip.includes('ongoing')) tags.push('status:ongoing');
      else if (tip.includes('completed')) tags.push('status:completed');
      const rows = await r.select('ul.detail-main-list li a', { href: '@href', name: '.detail-main-list-main p', title: '@title', date: '.detail-main-list-main p.title2' });
      /** @type {Hon.Chapter[]} */
      const chapters = [];
      /** @type {Set<string>} */
      const seen = new Set();
      for (const row of rows) {
        const ch = new RegExp('/manga/' + id.replace(/[.*+?^${}()|[\]\\]/g, '\\$&') + '/(.+)/\\d+\\.html').exec(String(row.href || ''))?.[1];
        if (!ch || seen.has(ch)) continue;
        seen.add(ch);
        const name = clean(row.name);
        const n = Number(/c(\d+(?:\.\d+)?)$/.exec(ch)?.[1]);
        const vol = /^v(\w+)\//.exec(ch)?.[1];
        const date = clean(row.date);
        chapters.push({
          id: ch,
          title: (vol && vol !== 'TBD' && !/vol/i.test(name) ? 'Vol.' + vol.replace(/^0+(?=\d)/, '') + ' ' : '') + name,
          number: Number.isFinite(n) ? n : chapterNumber(name, ch),
          posted: /ago|today|yesterday/i.test(date) ? undefined : parseDate(date.replace(/,(\d{4})$/, ' $1'), 'mdy'),
          language: c.languages[0],
        });
      }
      chapters.reverse();
      readingOrder(chapters);
      return {
        id,
        title,
        thumb: thumb(d?.cover),
        url,
        kind: 'series',
        tags: [...new Set(tags)],
        description: clean(d?.desc) || undefined,
        chapters,
      };
    },

    async pages(req) {
      if (!req.chapter) throw host.error('site', 'Pick a chapter of this series.');
      const r = await get(MOBILE + '/roll_manga/' + req.id + '/' + req.chapter + '/1.html', { Referer: MOBILE + '/' });
      const urls = (await r.select('#viewer img', { src: '@data-original' })).map((i) => resolveUrl(String(i.src || ''), MOBILE + '/')).filter((u) => /^https?:/.test(u));
      if (!urls.length) throw host.error('site', c.name + ' has no pages for this chapter (it may be licensed and taken down).');
      return urls.map((u) => ({ url: u, headers: { Referer: MOBILE + '/' } }));
    },

    async suggest(text) {
      const t = tagName(text);
      return GENRES.filter(([n]) => tagName(n).includes(t)).slice(0, 20).map(([n]) => ({ tag: 'genre:' + tagName(n) }));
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

var extension = mangafox({"file": "mangahere", "id": "cc.mangahere", "name": "MangaHere", "site": "https://www.mangahere.cc", "languages": ["en"], "pageExt": ".htm", "icon": "data:image/webp;base64,UklGRsoDAABXRUJQVlA4WAoAAAAQAAAAHwAAHwAAQUxQSGgBAAABkCvbtmlbNa5tG5GtZ9u2bdu27di2bds2Ir93MIKFvfcfRMQEwOwmrWBt4OX93tZ04Ps0jSZD8gz5X6Sjj8ZRPl9QxVuvk4M87K66S/Lr/jbhGqFnSX6voDrsoHh9VIaiG8UZqrztEvL1hkahAHxPSo4HKpDxXEb+ur2oRnQDG/nrBz8WqDBARfLX+dukbcQyspuG/34d6U3PGj+4RAPlvkt+2RRTkPiUB3UwT/JyyWvJ9xz4H+RtrdiHgm1Kzn5hqzfcV/C1Fvo5SPJ7ieeQt2Q7ABP4US/yssDNnsjbfT0RQD++10Mvm/CnGhCc4wqgG+8aiLwqcI075D241QDGOISXqYoJ7GUk673wp53M/fDDaCPeWwUukNV6Xg+Gu0k2uwqRk5rBeN5n4bC/EBgJE0OP6pi8QtjsasEYYRws7EPyfY4Vw0jOcrViE7k9FBZW+PFnTTTMdy25frWZO0x3Da02p0c4zARWUDggPAIAAPAMAJ0BKiAAIAA+SRqLRCKhoRv9VAAoBISgDA6iAN4yrDXPJdYvWLJVPMvxS0TP83+W7LjtIm34Hmp/4foLf1Xka+U/9z7gX8U/mH+L/OD+58hf+wCaZLs74xmHBipg3QJXLivi+54WrAjQba78EAAA/v9UDXV1PQQR5ytsRkbZb8fLciH+Pe/mcxc1AbfXkFwzv1DxgpvUafzsV6fXyaBbRIzH5JvnJ+bqinv+SmoKLH2sqwRkTIq75jcsIt6TKXpfCoD3Wsr/vbe8IImaKBHvMJVjANLw9cNGuUqE3GW3f4+4/ZtFBkLvaCQEdDw3goAniUmwm/k6403Tn3/H++v4TpOKDJ46eN5QOEyRE7uvL1a6DJMPV7aMmZVYVLv7Mcm0psVKd/wp/pPzR/Q+IuoAzFb+/ZuXPhm1+VvqdibLf5uyr+/5i6SKxmY9ACiGIvw6G+igklzcOd+UgpIfIM7cGL2KyG0TpGq05a1H/t6Gv9OhdVQ+BrMux1wRoCYQJmS+7/Mv7bL9P5rd/xZjA20VUs9pL6l41FDXnH+Ty14JtVh/8M3Dq7lUZZfX+PAuJu78Ps34okWa+mTxKzot8L/iIGUxlhS5Dk2p5uYulfbvklv13Uhz3Px/Hj/9DtQP/4XkSaAWIP+W0TtcqxCN0x/7nw6GdurvdHk89jrIfZrSX0iQfmUfO8U/gSLpkjH+GvqsIg4iy6yd57VZGkMIAOmHpVfY/fF8b//IMDashHLZSayvnY0SrCXb8AAA", "alsoOn": ["net.fanfox", "com.mangahome"], "version": "1.2.0"});

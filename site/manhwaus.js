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

;var extension = theme.extension({"id":"net.manhwaus","name":"ManhwaUS","site":"https://manhwaus.net","languages":["en"],"adult":true,"about":"Adult manhwa","path":"webtoon","directory":"webtoons","pageSegment":true,"slash":true,"searchParam":"s","icon":"data:image/webp;base64,UklGRpQEAABXRUJQVlA4IIgEAABQGQCdASpgAGAAPk0gjUQioiEZWwyIKATEtABo3Nve7/b/x29mivf1z7+/jp8Se6i4B8Ufin6f/g/tV7QHmAfqh+pHWA8wHm1/6r+3ezf0AP0j62b0Cf2N9MP9gPhS/Z39pfbWinlSG/jKTYI6RdpE9tokg2+Nif/F5857/Zo5dTxls+aFExAkWTPMo8grIczKB8iSSSIpMwnkKdotFHfPW/2zxsMJxa81On4o44GKbY6loIg57dNXrGyA44YMNU5jmsd/7sZ/jSMjg4XRo8r5ZYXcAP7+R4BPhQGPwDR/MTp44VuK6RAfFFFtt8EG1o8VeV8j4TtSj+HFbeaW3r5v/Eu6/N1tpG+5cnffGOJo4OZAhfAyh+nuTdSQYEYDWgAHebHkR8dr1Wpr3IzG09B+htan0fMPAlTb4cJ2jitXcBulvt32FeJPji20sxGbvE/V09dlR0qwPnDM5UVt5jofdZxFXIDwthZ/j4SfgueYO0kw7Db/4lP58PF95k57BjvvarjynC+8/9/u+f9IDySNaMyathWLoJMoSOk/8PulrBrA4L/Kq6X+FANGJw5nZG17t49Sg3sduy3U2KibpMJIbpRk7t6td5UYAOROUPfSRWsERv4JH6oo5mEykjRvnfqXwfaGcjxf81rGsEHL3M7QOwp5HeArJUfVfkk8GpbkhMJAfN2dQ3oMUaB5HdtbZaWDLRx7lBMjop0dvLdKpjd47EVL84dAXx896f90+g0/GacBUxGogVaO5fn2Ut0Q1T6Ph+LvI7Pcd2hHwBhoRwewfM300cWYmPOCzdMoezUYFvKSMSQrYzAnAILxa7RqeIU65nPqgZb6+KnxVQZOAeFKxTziDhx9nZkuAnBwGZKDCdzOc+vqNQgV6rkSHMbotrCbH594okrUmAxgvyWOSe9Ln5lv7/qVshsaHkARI4KeWGcA+rEXBgIwnmubMrCwD07PSAdOyjYtGSxJJmb5KyOrj6Y/GUluIq1Hf7BUyBXsRC1kZ/xxNON69xHAFtErl9rRGILVvARULW7cTwcVofU7c+5aWJxvfM9/GS323PHllZa7wTDTtSGBnc8fUfvALiHkHA7SPEpvMTj6ymyKIBnYQ210ZdSNqYRUDVjvNNsGOof3DAqAqNDutix8ZfkmSdnLLiFCHB2Hxxp6ICpxjy5IDBq6YS94gzVmVhUpKEYnsoU/dN/qfEcwC0Q4Z7xqq9TBKq3JcZ+r/2oMwb/rMZ/pT/8lv99uiczi5SAubFEWjpRwl5cgo1XlKbylYtfA3IkC/9GIOlKeRsa2hp47wnoznuGpyCDXcNUwZFbjP8vFt/fW/sbrBRsRrwI9vybzvk51GN4U+U8+wpWyvSDW5nv88uxLMTJlZkQ6HDsG+r/u2o61vH3MVsTsgV8brhgOi654QTi26JCkJJB0IiUHPugIaABUDqtur1ZS1ZVy1XQ/mzOMQ/i987YgmsxfEU0P6ia3G/Eidqx/MYynhqxw5B7KAJEQHpX16lkX3S2AN5zMSf2F++EwIhXIQjiV3r6XcuDLg9wAAAAAAA==","version":"1.3.0"});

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
// MgeKo (mgeko.cc, once Manga Raw Club): lists and search from the JSON its browse page loads,
// series and chapters from the HTML pages.

// Raised when this file changes in a way users should get: every site's version is
// 1.<MGEKO_REVISION>.<its own rev>.
const MGEKO_REVISION = 0;

const MGEKO_GENRES = [
  'Action', 'Adventure', 'Comedy', 'Cooking', 'Drama', 'Fantasy', 'Gender Bender', 'Harem', 'Historical', 'Horror', 'Isekai', 'Josei', 'Ladies',
  'Manga', 'Manhua', 'Manhwa', 'Martial Arts', 'Mature', 'Mecha', 'Medical', 'Mystery', 'One Shot', 'Psychological', 'Romance', 'School Life',
  'Sci Fi', 'Seinen', 'Shoujo', 'Shounen', 'Slice Of Life', 'Sports', 'Supernatural', 'Tragedy', 'Webtoons',
];

/** @param {string[][]} pairs */
const mgekoOptions = (pairs) => pairs.map(([value, label]) => ({ value, label }));

/**
 * @typedef {object} MgekoSite
 * @property {string} file
 * @property {string} id
 * @property {string} name
 * @property {string} site  https://host, no trailing slash
 * @property {string[]} languages
 * @property {number} [rev]
 * @property {string} [icon]  a file in icons/, built in by tool/themes.py
 * @property {string} [about]
 */

/** @param {MgekoSite} c @returns {Hon.Extension<number>} */
function mgeko(c) {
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
  const pathOf = (id) => '/manga/' + encodeURIComponent(id) + '/';

  return {
    manifest: {
      id: c.id,
      name: c.name,
      version: '1.' + MGEKO_REVISION + '.' + (c.rev || 0),
      support: 'https://github.com/mtgims/hon-extensions',
      api: 1,
      description: (c.about || 'Manhwa, manhua and manga') + ' from ' + BARE,
      icon: c.icon,
      site: SITE + '/',
      languages: c.languages,
      hosts: [BARE],
      rateLimits: [{ host: BARE, requests: 3, seconds: 1 }],
      links: [{ match: '^https?://(?:www\\.)?' + BARE.replace(/\./g, '\\.') + '/manga/([^/?#]+)', id: '$1' }],
      sorts: [
        { key: 'latest', label: 'Latest update' },
        { key: 'popular_daily', label: 'Popular today' },
        { key: 'popular_weekly', label: 'Popular this week' },
        { key: 'popular_monthly', label: 'Popular this month' },
        { key: 'popular_all_time', label: 'Popular of all time' },
        { key: 'rating', label: 'Rating' },
        { key: 'reviewed', label: 'Most reviewed' },
        { key: 'recently_added', label: 'Recently added' },
        { key: 'az', label: 'Name' },
        { key: 'za', label: 'Name, Z to A' },
      ],
      feeds: [
        { key: 'latest', label: 'Latest updates' },
        { key: 'popular_weekly', label: 'Popular this week' },
        { key: 'recently_added', label: 'Recently added' },
      ],
      filters: [
        { key: 'type', type: 'select', label: 'Type', default: '', options: mgekoOptions([['', 'Any'], ['Manga', 'Manga'], ['Manhwa', 'Manhwa'], ['Manhua', 'Manhua'], ['Webtoon', 'Webtoon']]) },
        { key: 'status', type: 'select', label: 'Status', default: '', options: mgekoOptions([['', 'Any'], ['Ongoing', 'Ongoing'], ['Completed', 'Completed'], ['Hiatus', 'Hiatus']]) },
        { key: 'min', type: 'number', label: 'At least this many chapters' },
        { key: 'max', type: 'number', label: 'At most this many chapters' },
        { key: 'safe', type: 'toggle', label: 'The site’s safe mode', default: false },
      ],
      capabilities: ['suggest'],
    },

    async search(q, cursor) {
      const page = cursor || 1;
      const f = q.filters;
      /** @type {Record<string, string | number>} */
      const p = { page, sort: q.sort || q.feed || 'latest', safe_mode: f.safe && !q.feed ? 1 : 0 };
      /** @type {string[]} */
      const wanted = [];
      /** @type {string[]} */
      const unwanted = [];
      for (const [list, out] of /** @type {Array<[string[], string[]]>} */ ([[q.include, wanted], [q.exclude, unwanted]])) {
        for (const t of list) {
          const at = t.indexOf(':'), ns = at < 0 ? 'genre' : t.slice(0, at), name = tagName(at < 0 ? t : t.slice(at + 1));
          const g = ns === 'genre' || ns === 'tag' || ns === 'type' ? MGEKO_GENRES.find((x) => tagName(x) === name) : undefined;
          if (!g) throw host.error('site', c.name + ' has no genre "' + t + '" to search for.');
          out.push(g);
        }
      }
      if (wanted.length) p.include_genres = wanted.join(',');
      if (unwanted.length) p.exclude_genres = unwanted.join(',');
      if (q.text.trim()) p.q = q.text.trim();
      if (!q.feed) {
        if (f.type) p.type = String(f.type);
        if (f.status) p.status = String(f.status);
        if (Number(f.min) > 0) p.min_chapters = Number(f.min);
        if (Number(f.max) > 0) p.max_chapters = Number(f.max);
      }
      const d = await (await get('/browse-comics/ink/', p)).json();
      /** @type {Hon.Item[]} */
      const items = [];
      for (const x of d.results || []) {
        const id = /\/manga\/([^/?#]+)/.exec(String(x.url || ''))?.[1];
        const genres = (x.genres || []).map(tagName);
        // The site answers with titles that have any of the genres asked for, not all.
        if (!id || !wanted.every((g) => genres.includes(tagName(g)))) continue;
        items.push({
          id, title: clean(x.title), url: SITE + pathOf(id), kind: 'series', thumb: picture(x.cover),
          tags: [...genres.map((/** @type {string} */ g) => 'genre:' + g), ...(x.status ? ['status:' + tagName(x.status)] : [])],
          rating: x.rating > 0 ? x.rating : undefined,
        });
      }
      return { items, next: page < Number(d.pages) ? page + 1 : null, ...(wanted.length > 1 ? {} : { total: Number(d.total) || undefined }) };
    },

    async item(id) {
      const [r, all] = await Promise.all([get(pathOf(id)), get(pathOf(id) + 'all-chapters/')]);
      const [d] = await r.select('html', {
        title: 'h1.novel-title', alt: 'h2.alternative-title', cover: '.novel-header figure.cover img@data-src', author: '.novel-header .author [itemprop="author"]', about: 'p.description',
      });
      const title = clean(d?.title);
      if (!title) throw gone();
      const names = clean(d?.alt).split(/\s*•\s*/).filter((n) => n && n !== title);
      const tags = (await r.select('.novel-header .categories a')).map((g) => 'genre:' + tagName(g.text));
      for (const a of clean(d?.author).split(/\s*,\s*/)) if (a && !/^updating$/i.test(a)) tags.push('author:' + tagName(a));
      for (const s of await r.select('.header-stats span', { label: 'small', value: 'strong' })) if (tagName(s.label || '') === 'status' && s.value) tags.push('status:' + tagName(s.value));
      /** @type {Hon.Chapter[]} */
      const chapters = [];
      for (const x of await all.select('ul.chapter-list > li', { href: 'a@href', name: '.chapter-title', time: 'time@datetime' })) {
        const ch = /\/reader\/en\/([^/?#]+)/.exec(String(x.href || ''))?.[1];
        if (!ch) continue;
        // "24-5-eng-li" is chapter 24.5.
        const name = clean(x.name).replace(/-eng(?:-[a-z]+)?$/i, '');
        const m = /^(\d+)(?:-(\d+))?(?![\d-])(.*)$/.exec(name);
        const number = m ? Number(m[1] + (m[2] ? '.' + m[2] : '')) : undefined;
        const rest = m ? clean(m[3].replace(/[._]+/g, ' ')) : '';
        chapters.push({ id: ch, title: m ? 'Chapter ' + number + (rest ? ' (' + rest + ')' : '') : name, number, posted: parseDate(x.time), language: c.languages[0] });
      }
      chapters.reverse();
      readingOrder(chapters);
      return {
        id, title, altTitle: names[0], altTitles: names.length ? names : undefined, thumb: picture(d?.cover), url: SITE + pathOf(id), kind: 'series',
        tags: [...new Set(tags)], description: clean(d?.about).replace(/^.*?\bThe Summary is\s*/, '') || undefined, chapters,
      };
    },

    async pages(req) {
      if (!req.chapter) throw host.error('site', 'Pick a chapter of this series.');
      const r = await get('/reader/en/' + encodeURIComponent(req.chapter) + '/');
      const urls = (await r.select('img.mgr-page', { src: '@src', data: '@data-src' })).map((i) => picture(i.data || i.src)).filter((i) => !!i);
      if (!urls.length) throw host.error('site', c.name + ' has no pages for this chapter.');
      return urls;
    },

    async suggest(text) {
      const t = tagName(text);
      return MGEKO_GENRES.map(tagName).filter((g) => g.includes(t)).map((g) => ({ tag: 'genre:' + g }));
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

var extension = mgeko({"file": "mgeko", "id": "cc.mgeko", "name": "MgeKo", "site": "https://www.mgeko.cc", "languages": ["en"], "icon": "data:image/webp;base64,UklGRtICAABXRUJQVlA4IMYCAABQDgCdASpAAEAAPlEijUSjoiEUBlQ4BQS0AGZ8ke2KK5CP2wHP/+kDeAOfM9kryd9WqiLHr/5/OO4sbbNZlXju+ofRdMS1l3y/cdDEhW4Ch9nf35aftrP1ZmLxDSRkT37Q26lA5EOCFok+swtvnytmQ+HTjOYih3/EAmAA/v/md9Cli6Uivyn1v1v9/x/qJ6Zt7eDOqezFUIkDQaSOX/Sjv3Z4iJQyOeciQH9MxlvP30+1/3JoIwP8HuWyLkSTM3cOxO/wj9STeLlBZlVozCvyvW2V8w3sX8fxz/CCUXhSRVuVQzpbAe6xAGDrsWYhq6mpHrX0W9OYs5uy8gu//eReZNNDrzb7tlbc3c9/+T+hHPP/zKHR2Kx//hr8zy8A1eVwT+D6TPPtoe/XOIBIFiHsfKD+NyPAN75jn/4CINFvah6M1ADuy2zj3M6+wTE7L25pGE8Wf1B0xYDHkz+is9g9qDvTXmCwdKv+anhY6N10ah/2n5K/iWEoEhZiV1HMKDpSpd2v+DX5NNfbYrd0T/NL1ItoO5HdNyJyME9g93WIDuDHfRZXs8UwwjRnnRk/SXXxUF5KR3s9ZeCqqOfuchaoejz33pAGgXW/rJLWS9Wu2hRcHF9fntfsvpb0AwzMf5V4uy03+F3knDmjo1Xej33m43Ft3eZEij7ND9Y12IgVbwNIU81v8TVzpcT4stQXV8+rWdP68MJMDGcRyCIgFWp0s0nnwdb/2+UfQaLigvWky8BboTi0XUlmTTsbPyYN0XBcv/ih26X70aFtGMSe7bcdFuwetK47/uDik1P72Hz8at7U9ZdLT2eoTpMPyXGuiMjlenv7cXCpXNBt5Z7agBezkXwMWreSZeVhifz7Al7A9gQ25aBCMnz87GBATeklvumXU6M83mqCzAWDzQL3z3J5+Q6DaOJcaczDXKyXvTo+nsZgAAAAAA==", "version": "1.0.0"});

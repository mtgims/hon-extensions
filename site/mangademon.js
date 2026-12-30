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
// Manga Demon (demonicscans.org), from its HTML pages: lastupdates.php, advanced.php (genres,
// status, sort), search.php, chapters on the series page, pages at chaptered.php. Built with what
// Keiyoushi's Manga Demon extension for Mihon (src/en/mangademon) learned about the site.

// Raised when this file changes in a way users should get: the version is
// 1.<MANGADEMON_REVISION>.<its own rev>.
const MANGADEMON_REVISION = 1;

/**
 * @typedef {object} MangaDemonSite
 * @property {string} file
 * @property {string} id
 * @property {string} name
 * @property {string} site  https://host, no trailing slash
 * @property {string[]} languages
 * @property {string[]} [moreHosts]
 * @property {number} [rev]
 * @property {string} [icon]
 */

/** @param {MangaDemonSite} c @returns {Hon.Extension<number>} */
function mangademon(c) {
  const SITE = c.site.replace(/\/+$/, '');
  const BARE = SITE.replace(/^https?:\/\//, '').replace(/^www\./, '');
  const REF = { Referer: SITE + '/' };
  // Ids are the site's own (already encoded) path part.
  const seriesUrl = (/** @type {string} */ id) => SITE + '/manga/' + id;
  const GENRES = /** @type {Array<[string, string]>} */ ([
    ['Action', '1'], ['Adventure', '2'], ['Comedy', '3'], ['Cooking', '34'], ['Doujinshi', '25'], ['Drama', '4'], ['Ecchi', '19'],
    ['Fantasy', '5'], ['Gender Bender', '30'], ['Harem', '10'], ['Historical', '28'], ['Horror', '8'], ['Isekai', '33'], ['Josei', '31'],
    ['Martial Arts', '6'], ['Mature', '22'], ['Mecha', '32'], ['Mystery', '15'], ['One Shot', '26'], ['Psychological', '11'],
    ['Romance', '12'], ['School Life', '13'], ['Sci-fi', '16'], ['Seinen', '17'], ['Shoujo', '14'], ['Shoujo Ai', '23'], ['Shounen', '7'],
    ['Shounen Ai', '29'], ['Slice of Life', '21'], ['Smut', '27'], ['Sports', '20'], ['Supernatural', '9'], ['Tragedy', '18'], ['Webtoons', '24'],
  ]);

  /** @param {string} url */
  async function get(url) {
    const r = await host.fetch(url, { headers: REF });
    if (r.status === 404) throw host.error('notFound', 'Not on ' + c.name + ' (removed, or a wrong link).');
    if (r.status === 429) throw host.error('limit', c.name + ' asks to slow down. Try again in a minute.');
    if (!r.ok) throw host.error('site', c.name + ' answered ' + r.status + '.');
    return r;
  }

  /** @param {string | null | undefined} href */
  const idOf = (href) => /\/manga\/([^/?#]+)/.exec(String(href || ''))?.[1];
  /** @param {string | null | undefined} src */
  const thumb = (src) => (src ? { url: encodeURI(resolveUrl(String(src), SITE + '/')).replace(/%25/g, '%'), headers: REF } : undefined);

  /** @param {Array<Record<string, any>>} rows @returns {Hon.Item[]} */
  function items(rows) {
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
      version: '1.' + MANGADEMON_REVISION + '.' + rev,
      support: 'https://github.com/mtgims/hon-extensions',
      api: 1,
      description: 'Manga, manhwa and manhua in English from ' + BARE,
      icon: c.icon,
      site: SITE + '/',
      languages: c.languages,
      hosts: [BARE, ...(c.moreHosts || [])],
      rateLimits: [{ host: BARE, requests: 2, seconds: 1 }],
      links: [{ match: '^https?://(?:www\\.)?' + BARE.replace(/\./g, '\\.') + '/manga/([^/?#]+)', id: '$1' }],
      sorts: [
        { key: 'VIEWS DESC', label: 'Most viewed' },
        { key: 'NAME ASC', label: 'A–Z' },
      ],
      feeds: [
        { key: 'latest', label: 'Latest updates' },
        { key: 'popular', label: 'Popular' },
      ],
      filters: [
        {
          key: 'status', type: 'select', label: 'Status', default: 'all',
          options: [['all', 'Any'], ['ongoing', 'Ongoing'], ['completed', 'Completed']].map(([value, label]) => ({ value, label })),
        },
      ],
      capabilities: ['suggest'],
    },

    async search(q, cursor) {
      const page = cursor || 1;
      const text = q.text.trim();
      if (text) {
        if (q.include.length) throw host.error('site', c.name + ' searches by title or by genres, not both.');
        if (page > 1) return { items: [] };
        const r = await get(SITE + '/search.php?manga=' + encodeURIComponent(text));
        return { items: items(await r.select('a[href*="/manga/"]', { href: '@href', title: 'div.seach-right > div', src: 'img@src' })) };
      }
      if (q.feed === 'latest' && !q.include.length) {
        const r = await get(SITE + '/lastupdates.php?list=' + page);
        const rows = await r.select('div#updates-container > div.updates-element', { href: 'div.updates-element-info a@href', title: 'div.updates-element-info h2 a', src: 'div.thumb img@src' });
        return { items: items(rows), next: (await r.select('div.pagination a')).some((a) => /next/i.test(clean(a.text))) ? page + 1 : null };
      }
      const parts = ['list=' + page, 'status=' + encodeURIComponent(String(q.filters.status || 'all')), 'orderby=' + encodeURIComponent(q.feed === 'popular' ? 'VIEWS DESC' : q.sort || 'VIEWS DESC')];
      for (const t of q.include) {
        const at = t.indexOf(':'), ns = at < 0 ? 'genre' : t.slice(0, at), name = tagName(at < 0 ? t : t.slice(at + 1));
        if (ns !== 'genre' && ns !== 'tag') throw host.error('site', c.name + ' searches by genre only, not "' + t + '".');
        const g = GENRES.find(([n]) => tagName(n) === name);
        if (!g) throw host.error('site', c.name + ' has no genre "' + name + '".');
        parts.push('genre%5B%5D=' + g[1]);
      }
      const r = await get(SITE + '/advanced.php?' + parts.join('&'));
      const rows = await r.select('div#advanced-content > div.advanced-element', { href: 'a@href', title: 'h1', src: 'img@src' });
      return { items: items(rows), next: (await r.select('div.pagination a')).some((a) => /next/i.test(clean(a.text))) ? page + 1 : null };
    },

    async item(id) {
      const url = seriesUrl(id);
      const r = await get(url);
      const [d] = await r.select('div#manga-info-container, body', { title: 'h1.big-fat-titles', cover: 'div#manga-page img@src', desc: 'div#manga-info-rightColumn > div > div.white-font' });
      const title = clean(d?.title);
      if (!title) throw host.error('notFound', 'Not on ' + c.name + ' (removed, or a wrong link).');
      const tags = (await r.select('div.genres-list > li')).map((g) => 'genre:' + tagName(g.text));
      for (const row of await r.select('div#manga-info-stats > div', { k: 'li:first-child', v: 'li:last-child' })) {
        const k = clean(row.k).toLowerCase(), v = clean(row.v);
        if (!v || /updating/i.test(v)) continue;
        if (k === 'author') for (const a of v.split(/\s*,\s*/)) tags.push('author:' + tagName(a));
        if (k === 'status') tags.push('status:' + tagName(v));
      }
      const rows = await r.select('div#chapters-list a.chplinks', { href: '@href', text: '', date: 'span' });
      /** @type {Hon.Chapter[]} */
      const chapters = [];
      for (const row of rows) {
        const m = /chaptered\.php\?manga=(\d+)&(?:amp;)?chapter=([^&#]+)/.exec(String(row.href || ''));
        if (!m) continue;
        const date = clean(row.date);
        const name = clean(String(row.text || '').replace(date, ''));
        chapters.push({ id: m[1] + '/' + m[2], title: name, number: chapterNumber(name, m[2]), posted: /^\d{4}-\d{2}-\d{2}$/.test(date) ? date : undefined, language: c.languages[0] });
      }
      chapters.sort((a, b) => (a.number ?? 0) - (b.number ?? 0));
      return { id, title, thumb: thumb(d?.cover), url, kind: 'series', tags: [...new Set(tags)], description: clean(d?.desc) || undefined, chapters };
    },

    async pages(req) {
      if (!req.chapter) throw host.error('site', 'Pick a chapter of this series.');
      const [manga, ch] = req.chapter.split('/');
      const url = SITE + '/chaptered.php?manga=' + manga + '&chapter=' + ch;
      const r = await get(url);
      const urls = (await r.select('div > img.imgholder', { src: '@src' })).map((i) => resolveUrl(String(i.src || ''), SITE + '/'))
        .filter((u) => /^https?:/.test(u) && !/\/img\/free_ads/.test(u)).map((u) => encodeURI(u).replace(/%25/g, '%'));
      if (!urls.length) throw host.error('site', c.name + ' has no pages for this chapter.');
      return urls.map((u) => ({ url: u, headers: REF }));
    },

    async suggest(text) {
      const t = tagName(text);
      return GENRES.filter(([n]) => tagName(n).includes(t)).slice(0, 20).map(([n]) => ({ tag: 'genre:' + tagName(n) }));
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

var extension = mangademon({"file": "mangademon", "id": "org.demonicscans", "name": "Manga Demon", "site": "https://demonicscans.org", "languages": ["en"], "moreHosts": ["readermc.org", "demoniclibs.com"], "icon": "data:image/webp;base64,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", "version": "1.1.0"});

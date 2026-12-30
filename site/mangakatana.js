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
// MangaKatana (mangakatana.com), from its HTML pages: latest at /page/N, the filtered catalogue at
// /manga/page/N, title search at /page/N?search=, pages from the reader's image array. Built with
// what Keiyoushi's MangaKatana extension for Mihon (src/en/mangakatana) learned about the site.

// Raised when this file changes in a way users should get: the version is
// 1.<MANGAKATANA_REVISION>.<its own rev>.
const MANGAKATANA_REVISION = 3;
const SITE = 'https://mangakatana.com';
const REF = { Referer: SITE + '/' };
const GENRES = [
  '4-koma', 'action', 'adult', 'adventure', 'artbook', 'award-winning', 'comedy', 'cooking', 'doujinshi', 'drama', 'ecchi',
  'erotica', 'fantasy', 'gender-bender', 'gore', 'harem', 'historical', 'horror', 'isekai', 'josei', 'loli', 'manhua', 'manhwa',
  'martial-arts', 'mecha', 'medical', 'music', 'mystery', 'one-shot', 'overpowered-mc', 'psychological', 'reincarnation',
  'romance', 'school-life', 'sci-fi', 'seinen', 'sexual-violence', 'shota', 'shoujo', 'shoujo-ai', 'shounen', 'shounen-ai',
  'slice-of-life', 'sports', 'super-power', 'supernatural', 'survival', 'time-travel', 'tragedy', 'webtoon', 'yaoi', 'yuri',
];

/** @param {string} url @param {ExtensionHost.FetchOptions['query']} [query] */
async function get(url, query) {
  const r = await host.fetch(url, { query, headers: REF });
  if (r.status === 404) throw host.error('notFound', 'Not on MangaKatana (removed, or a wrong link).');
  if (r.status === 429) throw host.error('limit', 'MangaKatana asks to slow down. Try again in a minute.');
  if (!r.ok) throw host.error('site', 'MangaKatana answered ' + r.status + '.');
  return r;
}

/** @param {string | null | undefined} href */
const idOf = (href) => /\/manga\/([^/?#]+\.\d+)/.exec(String(href || ''))?.[1];
/** @param {string} t */
const genreSlug = (t) => slugify(t);

/** The site keeps its larger covers as AVIF only. @param {string | null | undefined} src @returns {{ thumb?: Hon.Image, cover?: Hon.Image }} */
function pictures(src) {
  if (!src) return {};
  const large = src.replace(/(\/imgs\/cover\/.+)\.(?:jpg|webp)$/, '$1.avif');
  return { thumb: { url: src, headers: REF }, cover: large !== src ? { url: large, headers: REF } : undefined };
}

/** @param {ExtensionHost.Response} r @returns {Promise<Hon.Item[]>} */
async function cards(r) {
  const rows = await r.select('div#book_list > div.item', { href: 'div.text > h3 > a@href', title: 'div.text > h3 > a', src: 'img@src' });
  /** @type {Hon.Item[]} */
  const items = [];
  for (const row of rows) {
    const id = idOf(row.href);
    if (id) items.push({ id, title: clean(row.title), url: SITE + '/manga/' + id, kind: 'series', ...pictures(row.src) });
  }
  return items;
}

/**
 * @typedef {object} MangaKatanaSite
 * @property {string} file
 * @property {string} id
 * @property {string} name
 * @property {string[]} languages
 * @property {number} [rev]
 * @property {string} [icon]
 */

/** @param {MangaKatanaSite} c @returns {Hon.Extension<number>} */
function mangakatana(c) {
  return {
    manifest: {
      id: 'com.mangakatana',
      name: 'MangaKatana',
      version: '1.' + MANGAKATANA_REVISION + '.' + (c.rev || 0),
      icon: c.icon,
      support: 'https://github.com/mtgims/hon-extensions',
      api: 1,
      description: 'Manga, manhwa and manhua in English from mangakatana.com',
      site: SITE + '/',
      languages: ['en'],
      hosts: ['mangakatana.com'],
      images: [{ host: 'mangakatana.com', headers: REF }],
      rateLimits: [{ host: 'mangakatana.com', requests: 2, seconds: 1, path: '^/(?!imgs/)' }],
      links: [{ match: '^https?://(?:www\\.)?mangakatana\\.com/manga/([^/?#]+\\.\\d+)', id: '$1' }],
      sorts: [
        { key: 'latest', label: 'Latest update' },
        { key: 'new', label: 'Newest' },
        { key: 'az', label: 'A–Z' },
        { key: 'numc', label: 'Most chapters' },
      ],
      feeds: [
        { key: 'latest', label: 'Latest updates' },
        { key: 'catalogue', label: 'Catalogue' },
      ],
      filters: [
        {
          key: 'status', type: 'select', label: 'Status', default: '',
          options: [['', 'Any'], ['0', 'Cancelled'], ['1', 'Ongoing'], ['2', 'Completed']].map(([value, label]) => ({ value, label })),
        },
        {
          key: 'mode', type: 'select', label: 'Genres must', default: 'and',
          options: [['and', 'All match'], ['or', 'Any match']].map(([value, label]) => ({ value, label })),
        },
        { key: 'author', type: 'toggle', label: 'Text searches authors', default: false },
      ],
      capabilities: ['suggest'],
    },

    async search(q, cursor) {
      const page = cursor || 1;
      const text = q.text.trim();
      if (text) {
        if (q.include.length || q.exclude.length) throw host.error('site', 'MangaKatana searches by text or by genres, not both.');
        const r = await get(SITE + '/page/' + page, { search: text, search_by: q.filters.author === true ? 'author' : 'book_name' });
        // One match: the site goes straight to its page.
        const one = idOf(r.url);
        if (one) {
          if (page > 1) return { items: [] };
          const [d] = await r.select('html', { title: 'h1.heading', cover: 'div.media div.cover img@src' });
          return { items: [{ id: one, title: clean(d?.title), url: SITE + '/manga/' + one, kind: 'series', ...pictures(d?.cover) }] };
        }
        const items = await cards(r);
        return { items, next: (await r.select('a.next.page-numbers')).length ? page + 1 : null };
      }
      if (q.feed === 'latest' && !q.include.length && !q.exclude.length) {
        const r = await get(SITE + '/page/' + page);
        return { items: await cards(r), next: (await r.select('a.next.page-numbers')).length ? page + 1 : null };
      }
      /** @param {string} t */
      const slugOf = (t) => {
        const at = t.indexOf(':'), ns = at < 0 ? 'genre' : t.slice(0, at), name = genreSlug(at < 0 ? t : t.slice(at + 1));
        if (ns !== 'genre' && ns !== 'tag') throw host.error('site', 'MangaKatana searches by genre only, not "' + t + '".');
        if (!GENRES.includes(name)) throw host.error('site', 'MangaKatana has no genre "' + name + '".');
        return name;
      };
      /** @type {Record<string, string>} */
      const p = { filter: '1', order: q.sort || 'latest', include_mode: String(q.filters.mode || 'and'), chapters: '1' };
      if (q.include.length) p.include = q.include.map(slugOf).join('_');
      if (q.exclude.length) p.exclude = q.exclude.map(slugOf).join('_');
      if (q.filters.status) p.status = String(q.filters.status);
      const r = await get(SITE + '/manga/page/' + page, p);
      return { items: await cards(r), next: (await r.select('a.next.page-numbers')).length ? page + 1 : null };
    },

    async item(id) {
      const url = SITE + '/manga/' + id;
      const r = await get(url);
      const [d] = await r.select('html', { title: 'h1.heading', cover: 'div.media div.cover img@src', status: '.value.status', alt: '.alt_name' });
      const title = clean(d?.title);
      if (!title) throw host.error('notFound', 'Not on MangaKatana (removed, or a wrong link).');
      const tags = [];
      for (const g of await r.select('.genres > a')) tags.push('genre:' + tagName(g.text));
      for (const a of await r.select('a.author')) if (clean(a.text)) tags.push('author:' + tagName(a.text));
      const st = clean(d?.status).toLowerCase();
      if (st.includes('ongoing')) tags.push('status:ongoing');
      else if (st.includes('completed')) tags.push('status:completed');
      const summary = (await r.select('.summary > p')).map((p) => clean(p.text)).filter(Boolean).join('\n\n');
      const rows = await r.select('tr', { href: '.chapter a@href', name: '.chapter a', date: '.update_time' });
      /** @type {Hon.Chapter[]} */
      const chapters = [];
      for (const row of rows) {
        const ch = /\/manga\/[^/]+\/(c[^/?#]+)/.exec(String(row.href || ''))?.[1];
        if (!ch) continue;
        const name = clean(row.name);
        chapters.push({ id: ch, title: name, number: chapterNumber(name, ch.slice(1)), posted: parseDate(String(row.date || '').replace(/-/g, ' '), 'mdy'), language: 'en' });
      }
      chapters.reverse();
      readingOrder(chapters);
      const alts = clean(d?.alt).split(/\s*;\s*/).filter(Boolean);
      return {
        id,
        title,
        altTitle: alts[0],
        altTitles: alts,
        ...pictures(d?.cover),
        url,
        kind: 'series',
        tags: [...new Set(tags)],
        description: [summary, alts.length ? 'Also known as: ' + alts.join(' · ') : ''].filter(Boolean).join('\n\n') || undefined,
        chapters,
      };
    },

    async pages(req) {
      if (!req.chapter) throw host.error('site', 'Pick a chapter of this series.');
      const url = SITE + '/manga/' + req.id + '/' + req.chapter;
      const html = await (await get(url)).text();
      const name = /data-src['"],\s*(\w+)/.exec(html)?.[1];
      const list = name ? new RegExp('var\\s+' + name + '\\s*=\\s*\\[([^\\[\\]]*)\\]').exec(html)?.[1] : undefined;
      const urls = [...String(list || '').matchAll(/'([^']*)'/g)].map((m) => m[1]).filter((u) => /^https?:/.test(u));
      if (!urls.length) throw host.error('site', 'MangaKatana has no pages for this chapter.');
      return urls.map((u) => ({ url: u, headers: { Referer: url } }));
    },

    async suggest(text) {
      const t = genreSlug(text);
      return GENRES.filter((g) => g.includes(t)).slice(0, 20).map((g) => ({ tag: 'genre:' + g.replace(/-/g, ' ') }));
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

var extension = mangakatana({"file": "mangakatana", "id": "com.mangakatana", "name": "MangaKatana", "languages": ["en"], "icon": "data:image/webp;base64,UklGRv4BAABXRUJQVlA4WAoAAAAQAAAAHwAAHwAAQUxQSDwAAAABYFNr25L3FzwFQehGAgp4BGqw08E3d+ZfJqaImIBP+7eo0yvEhBZYI6ICgFpECSC4REw+4vUTOkbf7x1WUDggnAEAAPAHAJ0BKiAAIAA+TRyMRCKhoRv6rAAoBMS2AE6Zcbgb0D8cqmi7Z7gDeAN4mJUb40PoNWPIqPyrdpe01kVgA2C0U9z/O3xOgAD8xmaJjhUNxXtg/vkuZ2tQX+a8/+BZ9Nizv5IFbmsf/Ir4f+DHsBr/frO+Z//qmcq5akyC3R+rVchtYX830R5bf/4Ut3YCtA/msh/F/rkFgM8U//10U6cE5t/PmiX4gJHvf/JN5lrPxN71gLhPrn+3SmVm9IbILDhwEhqbaSCX4TxLiroD0junk2OYEfNar1D9acDAm895EGTdaqkf7TZot6/zs6Qm3Lyw7I3G/HZA4Q3YP1c4ZtJhnPYf7xeCitG+8hsxK9XqD+i/0cVdQ6wQ3uP/7/l88xt5PPWMd/5vPZerBzk4bnG19b9U9Hwia9BT8UN4fEOIsPZpNkrL/AzZtPki48Ziu+zqcE9GWExXlynf4tTnz/8Bu4IBwoyWrXSlEudOYHtOhP9OR2jWzlCMLcWdUUKU00Q8BxrW4kKSq3cLYBiSP9dXS97L7mpSiQAAAAA=", "version": "1.3.0"});

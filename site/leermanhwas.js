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
// Sites built on Yii with their latest chapters at /page/<n>/, a search at /search/ and a page per
// genre, author and artist. Each site is a line in yiimanga.sites.json.

// Raised when this file changes in a way users should get: every site's version is
// 1.<YIIMANGA_REVISION>.<its own rev>.
const YIIMANGA_REVISION = 1;

/**
 * @typedef {object} YiiMangaSite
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
 * @property {Record<string, string>} [words]  its folders for genre, author and artist pages, when not in English
 */

/** @param {YiiMangaSite} c @returns {Hon.Extension<number>} */
function yiimanga(c) {
  const SITE = c.site.replace(/\/+$/, '');
  const BARE = SITE.replace(/^https?:\/\//, '').replace(/^www\./, '');
  const PATH = c.path || 'manga';
  const REF = { Referer: SITE + '/' };
  /** @type {Record<string, string>} */
  const WORDS = { genre: 'genre', author: 'author', artist: 'artist', ...c.words };
  /** Its fact headings, in both languages. @type {Array<[RegExp, string]>} */
  const FACTS = [[/^g[eé]n/i, 'genre'], [/^aut/i, 'author'], [/^art/i, 'artist'], [/^t[iy]p/i, 'type'], [/^(?:status|estado)/i, 'status'], [/^alt/i, 'alt']];
  const seriesUrl = (/** @type {string} */ id) => SITE + '/' + PATH + '/' + id + '/';
  const idRe = new RegExp('/' + PATH + '/([^/?#]+)');
  const gone = () => host.error('notFound', 'Not on ' + c.name + ' (removed, or a wrong link).');

  /** @param {string} url @param {ExtensionHost.FetchOptions['query']} [query] */
  async function get(url, query) {
    const r = await host.fetch(url, { query, headers: REF });
    if (r.status === 404) throw gone();
    if (r.status === 429) throw host.error('limit', c.name + ' asks to slow down. Try again in a minute.');
    if (!r.ok) throw host.error('site', c.name + ' answered ' + r.status + '.');
    return r;
  }

  /** @param {ExtensionHost.Response} r @param {number} page @returns {Promise<Hon.Page<number>>} */
  async function cards(r, page) {
    /** @type {Map<string, Hon.Item>} */
    const seen = new Map();
    for (const row of await r.select('div.latest-item', { href: '.latest-left a@href', title: '.title-smaller', ...imgFields('.latest-left img') })) {
      const id = idRe.exec(String(row.href || ''))?.[1];
      const title = clean(row.title);
      if (!id || !title || seen.has(id)) continue;
      const src = bestImage(row, SITE + '/');
      seen.set(id, { id, title, url: seriesUrl(id), kind: 'series', thumb: src ? { url: src, headers: REF } : undefined });
    }
    const more = (await r.select('ul.pagination li.next a')).length > 0;
    return { items: [...seen.values()], next: more && seen.size ? page + 1 : null };
  }

  return {
    manifest: {
      id: c.id,
      name: c.name,
      version: '1.' + YIIMANGA_REVISION + '.' + (c.rev || 0),
      support: 'https://github.com/mtgims/hon-extensions',
      api: 1,
      description: (c.about || 'Manhwa and manga') + ' from ' + BARE,
      icon: c.icon,
      site: SITE + '/',
      languages: c.languages,
      ...(c.adult ? { adult: true } : {}),
      hosts: [BARE],
      rateLimits: [{ host: BARE, requests: 2, seconds: 1 }],
      links: [{ match: '^https?://(?:www\\.)?' + BARE.replace(/\./g, '\\.') + '/' + PATH + '/([^/?#]+)', id: '$1' }],
      sorts: [
        { key: '', label: 'Latest update' },
        { key: 'views', label: 'Popular (of a genre)' },
        { key: 'rating', label: 'Rating (of a genre)' },
        { key: 'alphabet', label: 'A–Z (of a genre)' },
      ],
      feeds: [{ key: 'latest', label: 'Latest updates' }],
    },

    async search(q, cursor) {
      const page = cursor || 1;
      const text = q.text.trim();
      if (text) {
        if (q.include.length) throw host.error('site', c.name + ' can’t search a title and a genre together.');
        return cards(await get(SITE + '/search/', { s: text, ...(page > 1 ? { page } : {}) }), page);
      }
      if (q.include.length > 1) throw host.error('site', c.name + ' lists one genre, author or artist at a time.');
      let path = '';
      if (q.include.length) {
        const t = q.include[0], at = t.indexOf(':');
        const word = WORDS[at < 0 || t.startsWith('tag:') ? 'genre' : t.slice(0, at)];
        if (!word) throw host.error('site', c.name + ' lists by genre, author or artist, not "' + t + '".');
        path = word + '/' + slugify(t.slice(at + 1)) + '/';
      }
      const sort = path && q.feed !== 'latest' ? q.sort : '';
      const r = await get(SITE + '/' + path + (page > 1 ? 'page/' + page + '/' : ''), sort ? { order: sort } : undefined);
      // One it doesn't have sends to the home page.
      if (path && !r.url.includes('/' + path)) return { items: [], next: null };
      return cards(r, page);
    },

    async item(id) {
      const url = seriesUrl(id);
      const r = await get(url);
      const [d] = await r.select('html', { title: 'h1.main-info-title', heading: '.main-info-list h4', ...imgFields('img.img-cover') });
      const title = clean(d?.title);
      if (!title) throw gone();
      const tags = [];
      let other = clean(d.heading);
      for (const row of await r.select('.main-info-list li', { k: 'h5', v: 'span', text: 'div' })) {
        const kind = FACTS.find(([re]) => re.test(clean(row.k)))?.[1];
        if (kind === 'alt') other = clean(row.text);
        if ((kind === 'type' || kind === 'status') && row.v) tags.push(kind + ':' + tagName(row.v));
      }
      for (const [kind, word] of Object.entries(WORDS)) {
        for (const a of await r.select('.main-info-list a[href*="/' + word + '/"]')) if (clean(a.text)) tags.push(kind + ':' + tagName(a.text));
      }
      const altTitles = other.split(/\s*\/\s*/).filter((x) => x && x !== title);
      const chRe = new RegExp('/' + PATH + '/[^/]+/([^/?#]+)');
      /** @type {Hon.Chapter[]} */
      const chapters = [];
      for (const row of await r.select('ul.chapter-list li', { href: 'a@href', name: '.chapter-name', time: '.ct-update' })) {
        const ch = chRe.exec(String(row.href || ''))?.[1];
        if (!ch) continue;
        const name = clean(row.name);
        chapters.push({ id: ch, title: name, number: chapterNumber(name, ch), posted: parseDate(row.time), language: c.languages[0] });
      }
      chapters.reverse();
      readingOrder(chapters);
      const cover = bestImage(d, url);
      return {
        id, title, url, kind: 'series', chapters,
        altTitle: altTitles[0],
        altTitles: altTitles.length ? altTitles : undefined,
        thumb: cover ? { url: cover, headers: REF } : undefined,
        tags: [...new Set(tags)],
        description: textOf((await r.select('.short-desc-content'))[0]?.html || '') || undefined,
      };
    },

    async pages(req) {
      if (!req.chapter) throw host.error('site', 'Pick a chapter of this series.');
      const url = seriesUrl(req.id) + req.chapter + '/';
      const r = await get(url);
      const urls = (await r.select('img[alt*="Page "]', imgFields(''))).map((i) => bestImage(i, url, 5000)).filter((u) => !!u);
      if (!urls.length) throw host.error('site', c.name + ' has no pages for this chapter.');
      return [...new Set(urls)].map((u) => ({ url: /** @type {string} */ (u), headers: REF }));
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

var extension = yiimanga({"file": "leermanhwas", "id": "com.leermanhwas", "name": "LeerManhwas", "site": "https://leermanhwas.com", "languages": ["es"], "about": "Manhwa in Spanish", "path": "manhwa", "words": {"genre": "genero", "author": "autor", "artist": "artista"}, "icon": "data:image/webp;base64,UklGRq4DAABXRUJQVlA4IKIDAAAwFACdASpAAEAAPlEejUQjoaEY+q20OAUEsQBiDhCJ59G+iQHehrbKc0h0OXqq+qT6IHlpfsd8J37RfsB7NX//pHv48ZPf7n+Rmfy3tC1XjA7xv87/1XGtRnf73+l/ir8X3+v5mPp//p+lSip/vnm5c4l97BV4t44cNq41CMdKbF3lkEsXOTu55wYhfvFtW92LNfysyu2WNei98RqJ7WPR/G+sV38tZ8PcAAD+/xsbaiSK/P/2Gbn/ms/N48rvxmMH91eoJY3y0X5DCKnhIZmqkCbD6HoRrSfM1T2XQubaFPNF5CRzmNpBMND4QWP3hHoUNn+XMHHMinQ9X3HPlTW0d1PYXDp5NLPj4HAuKa0SsYIdZ0VIAo199X+56Qv1sTBLEr9SJeCo1EDgGXZJ//kLLwfg4MxQSBqEJQI7dcCR+Yaonx/CywRSoMM2/0mL/UcUNBHjJIjVdB5/hBqDLWqrfLyhVrF2Fd6o3R2wwjDd6XGz9sOlE+2I3iQshrsvWKNDN07CYfLQ8QAOBwRJl8uKT8ebywj4aVgLIf03qXJf7sgVd9xVZ101k97sHAyuy5sPWhcbdq5KVuwsPSO8cLSRSR4N/ouz5/YNu/8jBX6X1/JC8kCzR7M3j7RF4/axTHweHejGOgRgFFuE+BmNMRB4fKN/u13xYrjBq6HSOq+1+tnwb4vCBWGEw/bojZcUKfV5edoD0pEocgii2LnE6cZ7JnxPeiwPj0rhNq59eB8dguUffsWMdR5EzS8evJLBFTJo+Vf/h59n2QXlnCPmGwgsAiYsn4SuAIaLSJ/6o+PPaKNP+WO8e9OosX1edPeESlq/A+kguMA60MQ6BHz5ecsVwo1ISDa9pB0Y5uaIaQuEwLLhtmhJRWNZ6OZvvX1v7eV/tYfaxiNSNQcpEz7scmXg7Gwz3f4qnzZo1gyX4s90ccl02OBIqa+tmN/ZwPveFelD6r3rVbnBQzd9ZHxy39tc1VH6j7oMw9dpiMbm/mET+NNx7EEy8eWvnQyQCOYyPo06/0TZlhiBjH1cKplYp5MfI8f3WvGp4SL6TiZoaQj8Y/8LcphqjV8xeO1cO2p/p8gY/6Ekl8DzvfrmuHae/oGOwmbt/MwFwTjAB2PW2QUqgA5aXmPD5mNkzx/omxd0I5oQQ+I+iUPAMQlxe22n8jvFC2/77Nk9omB56uxc0yoNM4hRwF9ZEbgESg/eGBco/OEa/Pu++1PkuJk3P6wtBtrAAAA=", "version": "1.1.0"});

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
// MangaFreak (mangafreak.me), from its HTML pages: /Latest_Releases, /Genre/All (popular), /Find
// (title, genres in and out as a 0/1/2 string, status, type), chapters on the series page, pages
// at /Read1_<slug>_<chapter>. Built with what Keiyoushi's Mangafreak extension for Mihon
// (src/en/mangafreak) learned about the site.

// Raised when this file changes in a way users should get: the version is
// 1.<MANGAFREAK_REVISION>.<its own rev>.
const MANGAFREAK_REVISION = 2;

/**
 * @typedef {object} MangaFreakSite
 * @property {string} file
 * @property {string} id
 * @property {string} name
 * @property {string} site  https://host, no trailing slash
 * @property {string[]} languages
 * @property {string[]} [moreHosts]
 * @property {number} [rev]
 * @property {string} [icon]
 */

/** @param {MangaFreakSite} c @returns {Hon.Extension<number>} */
function mangafreak(c) {
  const SITE = c.site.replace(/\/+$/, '');
  const BARE = SITE.replace(/^https?:\/\//, '').replace(/^(www|ww\d)\./, '');
  const REF = { Referer: SITE + '/' };
  const seriesUrl = (/** @type {string} */ id) => SITE + '/Manga/' + id;
  // The order the site's genre string uses.
  const GENRES = [
    'Act', 'Adult', 'Adventure', 'Ancients', 'Animated', 'Comedy', 'Demons', 'Drama', 'Ecchi', 'Fantasy', 'Gender Bender', 'Harem',
    'Horror', 'Josei', 'Magic', 'Martial Arts', 'Mature', 'Mecha', 'Military', 'Mystery', 'One Shot', 'Psychological', 'Romance',
    'School Life', 'Sci Fi', 'Seinen', 'Shoujo', 'Shoujoai', 'Shounen', 'Shounenai', 'Slice Of Life', 'Smut', 'Sports', 'Super Power',
    'Supernatural', 'Tragedy', 'Vampire', 'Yaoi', 'Yuri',
  ];

  /** @param {string} url */
  async function get(url) {
    const r = await host.fetch(url, { headers: REF, timeout: 60000 });
    if (r.status === 404) throw host.error('notFound', 'Not on ' + c.name + ' (removed, or a wrong link).');
    if (r.status === 429) throw host.error('limit', c.name + ' asks to slow down. Try again in a minute.');
    if (!r.ok) throw host.error('site', c.name + ' answered ' + r.status + '.');
    return r;
  }

  /** @param {string | null | undefined} href */
  const idOf = (href) => /\/Manga\/([^/?#]+)/.exec(String(href || ''))?.[1];
  /** Covers by slug: the lists show 55×85 minis. @param {string} id */
  const cover = (id) => ({ url: 'https://images.' + BARE + '/manga_images/' + id.toLowerCase() + '.jpg', headers: REF });

  /** @param {ExtensionHost.Response} r @param {string} sel @param {string} link */
  async function cards(r, sel, link) {
    const rows = await r.select(sel, { href: link + '@href', title: link });
    /** @type {Map<string, Hon.Item>} */
    const seen = new Map();
    for (const row of rows) {
      const id = idOf(row.href);
      if (id && !seen.has(id)) seen.set(id, { id, title: clean(row.title), url: seriesUrl(id), kind: 'series', thumb: cover(id) });
    }
    return { items: [...seen.values()], more: (await r.select('a.next_p')).length > 0 };
  }

  const rev = c.rev || 0;

  return {
    manifest: {
      id: c.id,
      name: c.name,
      version: '1.' + MANGAFREAK_REVISION + '.' + rev,
      support: 'https://github.com/mtgims/hon-extensions',
      api: 1,
      description: 'Manga and manhwa in English from ' + BARE,
      icon: c.icon,
      site: SITE + '/',
      languages: c.languages,
      hosts: [BARE, ...(c.moreHosts || [])],
      rateLimits: [{ host: SITE.replace(/^https?:\/\//, ''), requests: 2, seconds: 1 }],
      links: [{ match: '^https?://(?:\\w+\\.)?' + BARE.replace(/\./g, '\\.') + '/Manga/([^/?#]+)', id: '$1' }],
      feeds: [
        { key: 'latest', label: 'Latest releases' },
        { key: 'popular', label: 'Popular' },
      ],
      filters: [
        {
          key: 'status', type: 'select', label: 'Status', default: '0',
          options: [['0', 'Any'], ['2', 'Ongoing'], ['1', 'Completed']].map(([value, label]) => ({ value, label })),
        },
        {
          key: 'type', type: 'select', label: 'Type', default: '0',
          options: [['0', 'Any'], ['2', 'Manga'], ['1', 'Manhwa']].map(([value, label]) => ({ value, label })),
        },
      ],
      capabilities: ['suggest'],
    },

    async search(q, cursor) {
      const page = cursor || 1;
      const text = q.text.trim();
      const filtered = text || q.include.length || q.exclude.length || (q.filters.status && q.filters.status !== '0') || (q.filters.type && q.filters.type !== '0');
      if (!filtered) {
        if (q.feed === 'popular') {
          const r = await get(SITE + '/Genre/All/' + page);
          const { items, more } = await cards(r, 'div.ranking_item', 'a');
          return { items, next: more ? page + 1 : null };
        }
        const r = await get(SITE + '/Latest_Releases' + (page > 1 ? '/' + page : ''));
        const { items, more } = await cards(r, 'div.latest_releases_item', 'a');
        return { items, next: more ? page + 1 : null };
      }
      if (page > 1) return { items: [] };
      const marks = GENRES.map(() => '0');
      /** @param {string} t @param {string} v */
      const mark = (t, v) => {
        const at = t.indexOf(':'), ns = at < 0 ? 'genre' : t.slice(0, at), name = tagName(at < 0 ? t : t.slice(at + 1));
        if (ns !== 'genre' && ns !== 'tag') throw host.error('site', c.name + ' searches by genre only, not "' + t + '".');
        const i = GENRES.findIndex((g) => tagName(g) === name);
        if (i < 0) throw host.error('site', c.name + ' has no genre "' + name + '".');
        marks[i] = v;
      };
      for (const t of q.include) mark(t, '1');
      for (const t of q.exclude) mark(t, '2');
      const path = (text ? '/Find/' + encodeURIComponent(text) : '/Find') + '/Genre/' + marks.join('') + '/Status/' + String(q.filters.status || '0') + '/Type/' + String(q.filters.type || '0');
      const r = await get(SITE + path);
      const { items } = await cards(r, 'div.manga_search_item, div.mangaka_search_item', 'h3 a, h5 a');
      return { items };
    },

    async item(id) {
      const url = seriesUrl(id);
      const r = await get(url);
      const [d] = await r.select('html', { title: 'div.manga_series_data h1, div.manga_series_data h5', img: 'div.manga_series_image img@src', desc: 'div.manga_series_description p' });
      const title = clean(d?.title);
      if (!title) throw host.error('notFound', 'Not on ' + c.name + ' (removed, or a wrong link).');
      const tags = (await r.select('div.series_sub_genre_list a')).map((g) => 'genre:' + tagName(g.text));
      let alt;
      for (const row of await r.select('div.manga_series_data > div')) {
        const t = clean(row.text);
        if (/^Alternative Title:/i.test(t)) alt = t.replace(/^Alternative Title:\s*/i, '').replace(/,\s*$/, '');
        else if (/ON-GOING|ONGOING/i.test(t)) tags.push('status:ongoing');
        else if (/COMPLETED/i.test(t)) tags.push('status:completed');
        else if (/^Written By:/i.test(t)) for (const a of t.replace(/^Written By:\s*/i, '').split(/\s*,\s*/).filter(Boolean)) tags.push('author:' + tagName(a));
        else if (/^Illustrated By:/i.test(t)) for (const a of t.replace(/^Illustrated By:\s*/i, '').split(/\s*,\s*/).filter(Boolean)) tags.push('artist:' + tagName(a));
      }
      const rows = await r.select('div.manga_series_list tr', { href: 'a@href', name: 'td:first-child', date: 'td:nth-child(2)' });
      /** @type {Hon.Chapter[]} */
      const chapters = [];
      for (const row of rows) {
        const ch = /\/(Read1_[^/?#]+)/.exec(String(row.href || ''))?.[1];
        if (!ch) continue;
        const name = clean(row.name);
        const m = /(\d+)(\.\d+|[a-i]+\b)?/.exec(name);
        const n = m ? Number(m[1]) + (m[2]?.startsWith('.') ? Number(m[2]) : m[2] ? (m[2].charCodeAt(0) - 96) / 10 : 0) : undefined;
        const date = /^(\d{4})\/(\d{1,2})\/(\d{1,2})$/.exec(clean(row.date));
        chapters.push({ id: ch, title: name, number: n, posted: date ? date[1] + '-' + date[2].padStart(2, '0') + '-' + date[3].padStart(2, '0') : undefined, language: c.languages[0] });
      }
      readingOrder(chapters);
      const alts = String(alt || '').split(/\s*,\s*/).filter(Boolean);
      return {
        id,
        title,
        altTitle: alts[0],
        altTitles: alts,
        thumb: d?.img ? { url: String(d.img), headers: REF } : cover(id),
        url,
        kind: 'series',
        tags: [...new Set(tags)],
        description: [clean(d?.desc), alts.length ? 'Also known as: ' + alts.join(' · ') : ''].filter(Boolean).join('\n\n') || undefined,
        chapters,
      };
    },

    async pages(req) {
      if (!req.chapter) throw host.error('site', 'Pick a chapter of this series.');
      const r = await get(SITE + '/' + req.chapter);
      const urls = (await r.select('img#gohere', { src: '@src' })).map((i) => String(i.src || '')).filter((u) => /^https?:/.test(u));
      if (!urls.length) throw host.error('site', c.name + ' has no pages for this chapter.');
      return urls.map((u) => ({ url: u, headers: REF }));
    },

    async suggest(text) {
      const t = tagName(text);
      return GENRES.filter((g) => tagName(g).includes(t)).slice(0, 20).map((g) => ({ tag: 'genre:' + tagName(g) }));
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

var extension = mangafreak({"file": "mangafreak", "id": "me.mangafreak", "name": "Mangafreak", "site": "https://ww3.mangafreak.me", "languages": ["en"], "icon": "data:image/webp;base64,UklGRgIFAABXRUJQVlA4WAoAAAAQAAAAXwAAXwAAQUxQSCMAAAABHyAkIPjfDLYjIgIPhBoYSiqppO9NAIvof3ouXJz7UCzsOQBWUDgguAQAAHAaAJ0BKmAAYAA+USCMRCOiIRY7bog4BQSxAGrz7z178gOYu4c77cL6TLs0/Ufcz7AHsY/Nf+S9wD9TOkB5gP2F9Wb/Afsd7gPQA/lX+K9C/2JP2Z9gD9hvTH/bf4TP2+/ar2m80Y/pvZ//h+hP8zn0P5PwSfDmUD9c8zdJf7w6CHQoDI+XeLtGKmLTVxTVbHXqePK5IgW9xDYs7lphnUjY3kioQX5m1+rcXZEKT389dQC4uv7gxw+CdSJjGmj+qCpETdNoEyjzfjwsjCFjWWNZl5XJVlw5qoaJhCAA8Xv/o//Mk//BsHgzlYe4A5xO+NLY+7nNwtWGAzCfv/4do6WZvU+JeAeCHHS3bdqrT/oO7Z0td7HP1n0y4fkN1scsp+i0TkDGsBetuFIEr99yu0YBYsnJeOtUqluIRIiFVfCy29hjVOy//+IarUDPe+HDdT3/xm/wiJCaAQfTgZ/EyJguyJyN9UManV/yq9cDrBrxsh2W917k/ZgcaqJRl2QIf/tO+0MWvwqj2WqnvYcL30T7bHg6GLg0IcOOZ914Uk2o9UNEyBQdPgs3D99ULFADalMgMoJdJL+3XOWxrG8n4iUVClfO+iysPSE/B/vn7KIs+dFdOqmjloIjelbu3AmH+faVgKD2fwHHYmQZZZApwh9L/ld/fT9iGGaffNW8TMdvLDvn+euZAKCpz8ad3x6FI3hl21wQYbLkJcsTlhGGTUpBYuu3rjIR/LLTrnYtdQX/ihKXRF9DnfyAZ8Gjl2h5uZORQskoheR6iB0slTXkWKFVXKN4oRBblMMbi9AbfwWPN3pFYam239TcYid2mbRYF4J/VV6LQmske3iNSMwPBlgK7uAQJvUAag1Rj6hWn0gGqNeMdsuveyygYnWDz1zCihP9zRK/XdHiM2Z4RtDlNgM39A0tM3g13OuR+6BxDNhturQjfUC96keXAM/mWfbRXoZi6/nIkVjiBT4Ebhkopd4cAQGFpox0MIDWtuvPYCqpWrYoynh+JyOuO8QrUxI0h5Jsqm72U0z54cZqeOHc0+UUwMKcK85J+2i354yy5he9+NVON2k/do5/Pw+iq9eqUPuWGovqJOuvhMB0efJnfA56hBDvvT5glEdtdC/eS1osZN9eODbskRQzBXcebXJji5i99KQ2EsXnBOf2MpcyZRxQY7Dhv32o9zoC6kns8RNGWXTiSLEyW1+ZiSbWw3wmD5oTISzdGe+BJl0Fn3CLa+iBGegKbYbkPL8wagobctpFOy3IJqTVZ0Sg5KG1Sdb69kpZMnvO4UYBJdePi+7tPn202nqgnwVmUrtE++UG+xHMZXgYhTq95qezY/4Jtwuk3GI0ImIcdim1GZPNmnx8nFvCss++w9/86qyvlSpZM+2kPyMal/Yq/1HfNrQMIEmhyfJuvTpMaPkcZR5bn/AzVWmSfbWGy1DLIkYaZMuZSNm1C9+sW11x0B6suWNAmrv91cjRpKoIGFw5GpSqQ6s79cDTeeCXTWjh3YWLLyZfZCVW9CBxP0ek8auqn4LSo0VTwLrIDhAYgTzrJHVpHBy38KmPTDj/+ePlhOv8+BW9bk7Jir6Xy9IV9p8UhI2h//pR/Mk//AAAAAAA", "version": "1.2.0"});

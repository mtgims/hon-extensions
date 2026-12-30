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
// ComicHubFree (comichubfree.com), from its HTML pages: /new-comic, /popular-comic, /search-comic,
// a comic's issues on its (paged) page, every page of an issue at <issue>/all. Built with what
// Keiyoushi's ComicHubFree extension for Mihon (src/en/comichubfree) learned about the site.

// Raised when this file changes in a way users should get: the version is
// 1.<COMICHUBFREE_REVISION>.<its own rev>.
const COMICHUBFREE_REVISION = 2;

/**
 * @typedef {object} ComicHubFreeSite
 * @property {string} file
 * @property {string} id
 * @property {string} name
 * @property {string} site  https://host, no trailing slash
 * @property {string[]} languages
 * @property {string[]} [moreHosts]
 * @property {number} [rev]
 * @property {string} [icon]
 */

/** @param {ComicHubFreeSite} c @returns {Hon.Extension<number>} */
function comichubfree(c) {
  const SITE = c.site.replace(/\/+$/, '');
  const BARE = SITE.replace(/^https?:\/\//, '').replace(/^www\./, '');
  const REF = { Referer: SITE + '/' };
  const comicUrl = (/** @type {string} */ id) => SITE + '/comic/' + id;

  /** @param {string} url @param {ExtensionHost.FetchOptions['query']} [query] */
  async function get(url, query) {
    const r = await host.fetch(url, { query, headers: REF });
    if (r.status === 404) throw host.error('notFound', 'Not on ' + c.name + ' (removed, or a wrong link).');
    if (r.status === 429) throw host.error('limit', c.name + ' asks to slow down. Try again in a minute.');
    if (!r.ok) throw host.error('site', c.name + ' answered ' + r.status + '.');
    return r;
  }

  /** @param {any} src @param {any} data */
  const real = (src, data) => String(data || (String(src || '').startsWith('data:') ? '' : src || ''));

  /** @param {string} url @param {ExtensionHost.FetchOptions['query']} query @param {number} page */
  async function list(url, query, page) {
    const r = await get(url, query);
    const rows = await r.select('.movie-list-index > .cartoon-box', { href: 'a@href', title: 'h3', src: 'img@src', data: 'img@data-src' });
    /** @type {Hon.Item[]} */
    const items = [];
    for (const row of rows) {
      const id = /\/comic\/([^/?#]+)/.exec(String(row.href || ''))?.[1];
      const img = real(row.src, row.data);
      if (id && row.title) items.push({ id, title: clean(row.title), url: comicUrl(id), kind: 'series', thumb: img ? { url: img, headers: REF } : undefined });
    }
    return { items, next: (await r.select('ul.pagination a[rel=next]')).length ? page + 1 : null };
  }

  const rev = c.rev || 0;

  return {
    manifest: {
      id: c.id,
      name: c.name,
      version: '1.' + COMICHUBFREE_REVISION + '.' + rev,
      support: 'https://github.com/mtgims/hon-extensions',
      api: 1,
      description: 'Western comics in English from ' + BARE,
      icon: c.icon,
      site: SITE + '/',
      languages: c.languages,
      hosts: [BARE, ...(c.moreHosts || [])],
      rateLimits: [{ host: BARE, requests: 2, seconds: 1 }],
      links: [{ match: '^https?://(?:www\\.)?' + BARE.replace(/\./g, '\\.') + '/comic/([^/?#]+)', id: '$1' }],
      feeds: [
        { key: 'latest', label: 'New comics' },
        { key: 'popular', label: 'Popular' },
      ],
    },

    async search(q, cursor) {
      const page = cursor || 1;
      const text = q.text.trim();
      if (q.include.length || q.exclude.length) throw host.error('site', c.name + ' searches by title only.');
      if (text) return list(SITE + '/search-comic', { key: text, page }, page);
      return list(SITE + (q.feed === 'popular' ? '/popular-comic' : '/new-comic'), { page }, page);
    },

    async item(id) {
      const url = comicUrl(id);
      let r = await get(url);
      const [d] = await r.select('body', {
        title: 'h1', alias: '.m-hero__alias', src: '.m-hero__cover img@src', data: '.m-hero__cover img@data-src', desc: 'div#film-content',
        status: '.m-status', genres: ['.m-chips a'], keys: ['dl.m-meta dt'], values: ['dl.m-meta dd'],
      });
      const alias = clean(d?.alias).replace(/^Alternate name:\s*/i, '');
      const title = clean(d?.title).replace(/^Read\s+/i, '').replace(/\s+Comics? Online( for Free)?$/i, '') || alias;
      if (!title) throw host.error('notFound', 'Not on ' + c.name + ' (removed, or a wrong link).');
      const author = d.values[d.keys.findIndex((k) => clean(k) === 'Author')];
      const tags = [];
      for (const g of d.genres) tags.push('genre:' + tagName(g));
      for (const a of clean(author).split(/\s*,\s*/).filter((x) => x && !/updating/i.test(x))) tags.push('author:' + tagName(a));
      if (clean(d.status)) tags.push('status:' + tagName(String(d.status)));
      /** @type {Hon.Chapter[]} */
      const chapters = [];
      for (let page = 1; page <= 50; page++) {
        for (const row of await r.select('#chapter-list li', { href: 'a@href', name: '.m-chapters__title', date: 'time@datetime' })) {
          const ch = new RegExp('^' + SITE.replace(/[.*+?^${}()|[\]\\]/g, '\\$&') + '/([^?#]+)$').exec(String(row.href || ''))?.[1];
          if (!ch) continue;
          const name = clean(row.name);
          const n = Number(/#\s*(\d+(?:\.\d+)?)/.exec(name)?.[1]);
          chapters.push({ id: ch, title: name, number: Number.isFinite(n) ? n : chapterNumber(name, ch), posted: /^\d{4}-\d{2}-\d{2}$/.test(String(row.date || '')) ? String(row.date) : undefined, language: c.languages[0] });
        }
        const next = (await r.select('ul.pagination a[rel=next]', { href: '@href' }))[0]?.href;
        if (!next) break;
        r = await get(resolveUrl(String(next), url));
      }
      const seen = new Set();
      const unique = chapters.filter((ch) => !seen.has(ch.id) && seen.add(ch.id));
      unique.reverse();
      readingOrder(unique);
      const img = real(d?.src, d?.data);
      return {
        id,
        title,
        altTitle: alias || undefined,
        thumb: img ? { url: img, headers: REF } : undefined,
        url,
        kind: 'series',
        tags: [...new Set(tags)],
        description: clean(d?.desc) || undefined,
        chapters: unique,
      };
    },

    async pages(req) {
      if (!req.chapter) throw host.error('site', 'Pick an issue of this comic.');
      const r = await get(SITE + '/' + req.chapter + '/all');
      const urls = [...new Set((await r.select('img.chapter_img', { src: '@src', data: '@data-src' })).map((i) => real(i.src, i.data)).filter((u) => /^https?:/.test(u)))];
      if (!urls.length) throw host.error('site', c.name + ' has no pages for this issue.');
      return urls.map((u) => ({ url: u, headers: REF }));
    },

    tests: {
      async 'the new list has covers, and a comic opens with issues and pages'() {
        const r = await this.search(query({ feed: 'latest' }), null);
        if (r.items.length < 10) throw new Error('only ' + r.items.length + ' listed');
        await opensOne(this, r.items);
      },
    },
  };
}

var extension = comichubfree({"file": "comichubfree", "id": "com.comichubfree", "name": "ComicHubFree", "site": "https://comichubfree.com", "languages": ["en"], "moreHosts": ["blogger.googleusercontent.com"], "icon": "data:image/webp;base64,UklGRqQBAABXRUJQVlA4WAoAAAAQAAAADwAADwAAQUxQSPMAAAABgHNt2yFX/rO7cdLZtm0nlZOpNlPFtrWoYtu27cqqWNnpp4o5ETEBoNeOKi/TBa1cAilFFMd4ZdbSiJRwFtYnM8jA3EmRfxYZTuRZAiAxf5SoD8A7KQqFM2ISDTvB3XwC8O7Vhs9L7xjlD8vUVDbcJqXgRX1/P5sDhMOkRdvj2vTVS2Hr53E5EVU7uVYTFdJ69cWp+7xc3rlrMJqz8Aa8qK+vJ3NozRkhIypDDSEvw8uUOSz7HSAWUlRHHBaJKe1ECSamOgCCNpzzXkGgcMPfIVcLAKTWEvzZmTO7gxwO/osNhngmlfkrJSVK0sC+rSpCG/QAVlA4IIoAAACQAwCdASoQABAAAQAcJbACdLoB+AChAN4O/aT0cgcrZeA+jdsoAP79g0w3eAGiUUEvHcQOUxCIfEsxdVUrYPJQ+KJ/3JTZv/+O0sJ9PjLOmmvuB+1N63S3DV435InLPn/j70i/CL/39/PHHv/CdN//+O0SDEO+A3LGOmT/3NDH9wHr9pfYT3OAAAA=", "version": "1.2.0"});

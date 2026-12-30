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
// Sites on MangaTaro's WordPress engine: lists from /wp-json/manga/v1/load, series with new
// chapters from /wp-json/manga/v1/latest-chapters, a series from /wp-json/wp/v2/manga, chapters
// from /auth/manga-chapters, pages from /auth/chapter-content. Each site is a line in mangataro.sites.json. Built with what Keiyoushi's
// MangaTaro theme for Mihon (lib-multisrc/mangataro) learned about these sites.

// Raised when this file changes in a way users should get: every site's version is
// 1.<MANGATARO_REVISION>.<its own rev>.
const MANGATARO_REVISION = 2;

/**
 * @typedef {object} MangaTaroSite
 * @property {string} file
 * @property {string} id
 * @property {string} name
 * @property {string} site  https://host, no trailing slash
 * @property {string[]} languages
 * @property {number} [rev]
 * @property {string} [icon]  a file in icons/, built in by tool/themes.py
 * @property {string} [about]
 * @property {string[]} [moreHosts]  image hosts
 */

/** @param {MangaTaroSite} c @returns {Hon.Extension<number>} */
function mangataro(c) {
  const SITE = c.site.replace(/\/+$/, '');
  const BARE = SITE.replace(/^https?:\/\//, '').replace(/^www\./, '');
  const REF = { Referer: SITE + '/' };
  const XHR = { ...REF, Accept: 'application/json', 'X-Requested-With': 'XMLHttpRequest' };
  const seriesUrl = (/** @type {string} */ id) => SITE + '/manga/' + id + '/';

  /** @param {ExtensionHost.Response} r */
  function check(r) {
    if (r.status === 404) throw host.error('notFound', 'Not on ' + c.name + ' (removed, or a wrong link).');
    if (r.status === 429) throw host.error('limit', c.name + ' asks to slow down. Try again in a minute.');
    if (!r.ok) throw host.error('site', c.name + ' answered ' + r.status + '.');
    return r;
  }

  /** @param {string | null | undefined} href */
  const slugOf = (href) => /\/manga\/([^/?#]+)/.exec(String(href || ''))?.[1] || '';

  /** @param {string} s */
  const unescape = (s) => textOf(String(s || ''));

  const rev = c.rev || 0;

  return {
    manifest: {
      id: c.id,
      name: c.name,
      version: '1.' + MANGATARO_REVISION + '.' + rev,
      support: 'https://github.com/mtgims/hon-extensions',
      api: 1,
      description: (c.about || 'Manga, manhwa and manhua') + ' from ' + BARE,
      icon: c.icon,
      site: SITE + '/',
      languages: c.languages,
      hosts: [BARE, ...(c.moreHosts || [])],
      rateLimits: [{ host: BARE, requests: 2, seconds: 1 }],
      links: [{ match: '^https?://(?:www\\.)?' + BARE.replace(/\./g, '\\.') + '/manga/([^/?#]+)', id: '$1' }],
      sorts: [
        { key: 'update', label: 'Latest update' },
        { key: 'post', label: 'Recently added' },
        { key: 'popular', label: 'Popular' },
        { key: 'release', label: 'Release date' },
        { key: 'title', label: 'A–Z' },
      ],
      feeds: [
        { key: 'latest', label: 'Latest updates' },
        { key: 'popular', label: 'Popular' },
      ],
      filters: [
        {
          key: 'type', type: 'multiselect', label: 'Type', default: [], help: 'None picked = any',
          options: ['Manga', 'Manhwa', 'Manhua'].map((v) => ({ value: v, label: v })),
        },
        {
          key: 'status', type: 'multiselect', label: 'Status', default: [], help: 'None picked = any',
          options: ['Ongoing', 'Completed'].map((v) => ({ value: v, label: v })),
        },
      ],
    },

    async search(q, cursor) {
      const page = cursor || 1;
      if (q.include.length) throw host.error('site', c.name + ' searches by title, type and status only.');
      const filtered = q.text.trim() || [q.filters.type, q.filters.status].some((v) => Array.isArray(v) && v.length);
      const wanted = q.feed === 'popular' ? 'popular' : q.feed === 'latest' ? 'update' : q.sort || 'update';
      // The site's own "Latest update" sorts by when a series was added, so new series with no
      // chapters yet come first; its home page lists series by their newest chapter, but can't
      // narrow that list, so a search falls back to the newest series.
      if (wanted === 'update' && !filtered) {
        const r = check(await host.fetch(SITE + '/wp-json/manga/v1/latest-chapters', { method: 'POST', query: { page }, json: {}, headers: XHR }));
        const d = (await r.json()) || {};
        const rows = Array.isArray(d.data) ? d.data : [];
        const items = rows.filter((/** @type {any} */ m) => m.manga_type !== 'Novel' && slugOf(m.manga_permalink)).map((/** @type {any} */ m) => ({
          id: slugOf(m.manga_permalink), title: unescape(m.title), url: seriesUrl(slugOf(m.manga_permalink)), kind: /** @type {const} */ ('series'),
          thumb: m.cover ? { url: String(m.cover), headers: REF } : undefined,
        }));
        return { items, next: d.has_more && rows.length ? page + 1 : null };
      }
      const sort = wanted === 'update' ? 'post' : wanted;
      /** @param {unknown} v */
      const arr = (v) => JSON.stringify(Array.isArray(v) ? v.map(String) : []);
      const body = {
        page, search: q.text.trim(), years: '[]', genres: '[]', types: arr(q.filters.type), statuses: arr(q.filters.status),
        sort: sort + (sort === 'title' ? '_asc' : '_desc'), genreMatchMode: 'any',
      };
      const r = check(await host.fetch(SITE + '/wp-json/manga/v1/load', { method: 'POST', json: body, headers: XHR }));
      const rows = (await r.json()) || [];
      const items = rows.filter((/** @type {any} */ m) => m.type !== 'Novel' && slugOf(m.url)).map((/** @type {any} */ m) => ({
        id: slugOf(m.url), title: unescape(m.title), url: seriesUrl(slugOf(m.url)), kind: /** @type {const} */ ('series'),
        thumb: m.cover ? { url: String(m.cover), headers: REF } : undefined,
      }));
      return { items, next: rows.length ? page + 1 : null };
    },

    async item(id) {
      const r = check(await host.fetch(SITE + '/wp-json/wp/v2/manga', { query: { slug: id, _embed: '' }, headers: XHR }));
      const m = ((await r.json()) || [])[0];
      if (!m?.id) throw host.error('notFound', 'Not on ' + c.name + ' (removed, or a wrong link).');
      /** @type {any[][]} */
      const terms = m._embedded?.['wp:term'] || [];
      /** @param {string} tax */
      const termsOf = (tax) => (terms.find((g) => g[0]?.taxonomy === tax) || []).map((t) => unescape(t.name));
      const tags = [];
      for (const g of termsOf('post_tag')) tags.push('genre:' + tagName(g));
      for (const a of termsOf('manga_author')) tags.push('author:' + tagName(a));
      if (m.type && m.type !== 'manga') tags.push('type:' + tagName(m.type));
      /** @type {any[]} */
      const raw = [];
      for (let offset = 0; offset < 10000; offset += 500) {
        const cr = check(await host.fetch(SITE + '/auth/manga-chapters', { query: { manga_id: m.id, offset, limit: 500, order: 'DESC' }, headers: { ...XHR, Referer: seriesUrl(id) } }));
        const d = await cr.json();
        raw.push(...(d.chapters || []));
        if (!d.has_more) break;
      }
      /** @type {Hon.Chapter[]} */
      const chapters = raw.map((ch) => {
        const t = clean(ch.title);
        const name = 'Chapter ' + ch.chapter + (t && !/^(n\/a|—|-)$/i.test(t) ? ': ' + unescape(t) : '');
        const n = Number(ch.chapter);
        return {
          id: String(ch.id),
          title: name,
          number: Number.isFinite(n) ? n : undefined,
          posted: parseDate(ch.date),
          language: ch.language || c.languages[0],
          groups: ch.group_name ? [clean(ch.group_name)] : undefined,
        };
      });
      chapters.reverse();
      readingOrder(chapters);
      const cover = m._embedded?.['wp:featuredmedia']?.[0]?.source_url;
      return {
        id,
        title: unescape(m.title?.rendered),
        thumb: cover ? { url: String(cover), headers: REF } : undefined,
        url: seriesUrl(id),
        kind: 'series',
        category: m.type ? String(m.type) : undefined,
        tags: [...new Set(tags)],
        description: textOf(String(m.content?.rendered || '').replace(/<\/p>\s*<p[^>]*>/gi, '\n\n')) || undefined,
        chapters,
      };
    },

    async pages(req) {
      if (!req.chapter) throw host.error('site', 'Pick a chapter of this series.');
      const r = check(await host.fetch(SITE + '/auth/chapter-content', { query: { chapter_id: req.chapter }, headers: { ...XHR, Referer: seriesUrl(req.id) } }));
      /** @type {string[]} */
      const images = (await r.json()).images || [];
      if (!images.length) throw host.error('site', c.name + ' has no pages for this chapter.');
      return images.map((u) => ({ url: String(u), headers: REF }));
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

var extension = mangataro({"file": "roliascan", "id": "com.roliascan", "name": "Rolia Scan", "site": "https://roliascan.com", "languages": ["en"], "moreHosts": ["roliascan.org"], "icon": "data:image/webp;base64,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", "version": "1.2.0"});

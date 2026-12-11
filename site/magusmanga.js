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
// Sites on Iken, a scanlation-group engine with a JSON API at api.<site> (/api/query, /api/post,
// /api/chapter). Each site is a line in iken.sites.json. Built with what Keiyoushi's Iken theme
// for Mihon (lib-multisrc/iken) learned about these sites.

// Raised when this file changes in a way users should get: every site's version is
// 1.<IKEN_REVISION>.<its own rev>.
const IKEN_REVISION = 0;

/**
 * @typedef {object} IkenSite
 * @property {string} file
 * @property {string} id
 * @property {string} name
 * @property {string} site  https://host, no trailing slash
 * @property {string[]} languages
 * @property {number} [rev]
 * @property {string} [icon]  a file in icons/, built in by tool/themes.py
 * @property {string} [about]
 * @property {string} [api]  default https://api.<host>
 * @property {string[]} [moreHosts]  image hosts and the like
 */

/** @param {IkenSite} c @returns {Hon.Extension<number>} */
function iken(c) {
  const SITE = c.site.replace(/\/+$/, '');
  const HOST = SITE.replace(/^https?:\/\//, '');
  const BARE = HOST.replace(/^www\./, '');
  const API = (c.api || SITE.replace('://', '://api.')) + '/api';
  const PER_PAGE = 18;
  const REF = { Referer: SITE + '/' };
  const seriesUrl = (/** @type {string} */ id) => SITE + '/series/' + id;

  /** @param {string} path @param {ExtensionHost.FetchOptions['query']} [query] */
  async function api(path, query) {
    const r = await host.fetch(API + path, { query, headers: { ...REF, Accept: 'application/json' } });
    if (r.status === 404) throw host.error('notFound', 'Not on ' + c.name + ' (removed, or a wrong link).');
    if (r.status === 429) throw host.error('limit', c.name + ' asks to slow down. Try again in a minute.');
    if (!r.ok) throw host.error('site', c.name + ' answered ' + r.status + '.');
    return r.json();
  }

  /** @returns {Promise<Array<{ id: number, name: string }>>} */
  async function genres() {
    /** @type {Array<{ id: number, name: string }> | null} */
    const kept = await host.cache.get('genres');
    if (kept) return kept;
    const g = await api('/genres');
    const list = (Array.isArray(g) ? g : g?.genres || []).map((/** @type {any} */ x) => ({ id: Number(x.id), name: String(x.name) }));
    await host.cache.set('genres', list, 86400);
    return list;
  }

  /** @param {any} p @returns {Hon.Item} */
  function card(p) {
    return {
      id: String(p.slug),
      title: clean(p.postTitle),
      url: seriesUrl(p.slug),
      kind: 'series',
      thumb: p.featuredImage ? { url: String(p.featuredImage).replace(/ /g, '%20'), headers: REF } : undefined,
    };
  }

  /** @param {string} type */
  const isNovel = (type) => /novel/i.test(type || '');

  const rev = c.rev || 0;
  const hosts = [BARE, 'api.' + BARE, ...(c.moreHosts || [])];

  return {
    manifest: {
      id: c.id,
      name: c.name,
      version: '1.' + IKEN_REVISION + '.' + rev,
      support: 'https://github.com/mtgims/hon-extensions',
      api: 1,
      description: (c.about || 'Manhwa and manhua') + ' from ' + BARE,
      icon: c.icon,
      site: SITE + '/',
      languages: c.languages,
      hosts,
      rateLimits: [{ host: 'api.' + BARE, requests: 3, seconds: 1 }],
      links: [{ match: '^https?://(?:www\\.)?' + BARE.replace(/\./g, '\\.') + '/series/([^/?#]+)', id: '$1' }],
      sorts: [
        { key: 'lastChapterAddedAt', label: 'Latest update' },
        { key: 'totalViews', label: 'Most viewed' },
        { key: 'createdAt', label: 'Newest' },
        { key: 'chaptersCount', label: 'Most chapters' },
        { key: 'postTitle', label: 'A–Z' },
      ],
      feeds: [
        { key: 'latest', label: 'Latest updates' },
        { key: 'popular', label: 'Popular' },
        { key: 'new', label: 'Recently added' },
      ],
      filters: [
        {
          key: 'status', type: 'select', label: 'Status', default: '',
          options: [['', 'Any'], ['ONGOING', 'Ongoing'], ['COMPLETED', 'Completed'], ['CANCELLED', 'Cancelled'], ['DROPPED', 'Dropped'], ['COMING_SOON', 'Coming soon'], ['MASS_RELEASED', 'Mass released']].map(([value, label]) => ({ value, label })),
        },
        {
          key: 'type', type: 'select', label: 'Type', default: '',
          options: [['', 'Any'], ['MANGA', 'Manga'], ['MANHWA', 'Manhwa'], ['MANHUA', 'Manhua']].map(([value, label]) => ({ value, label })),
        },
      ],
      capabilities: ['suggest'],
    },

    async search(q, cursor) {
      const page = cursor || 1;
      const order = q.feed === 'popular' ? 'totalViews' : q.feed === 'new' ? 'createdAt' : q.feed === 'latest' ? 'lastChapterAddedAt' : q.sort || 'lastChapterAddedAt';
      /** @type {Record<string, string | number>} */
      const p = { page, perPage: PER_PAGE, searchTerm: q.text.trim(), orderBy: order, orderDirection: order === 'postTitle' ? 'asc' : 'desc' };
      if (q.filters.status) p.seriesStatus = String(q.filters.status);
      if (q.filters.type) p.seriesType = String(q.filters.type);
      /** @type {number[]} */
      const ids = [];
      for (const t of q.include) {
        const at = t.indexOf(':'), ns = at < 0 ? 'genre' : t.slice(0, at), name = tagName(at < 0 ? t : t.slice(at + 1));
        if (ns !== 'genre' && ns !== 'tag') throw host.error('site', c.name + ' searches by genre only, not "' + t + '".');
        const g = (await genres()).find((x) => tagName(x.name) === name);
        if (!g) throw host.error('site', c.name + ' has no genre "' + name + '".');
        ids.push(g.id);
      }
      if (ids.length) p.genreIds = ids.join(',');
      const d = await api('/query', p);
      const posts = (d.posts || []).filter((/** @type {any} */ x) => !x.isNovel && !isNovel(x.seriesType));
      const total = Number(d.totalCount) || 0;
      return { items: posts.map(card), next: page * PER_PAGE < total ? page + 1 : null, total };
    },

    async item(id) {
      const d = await api('/post', { postSlug: id });
      const p = d.post;
      if (!p) throw host.error('notFound', 'Not on ' + c.name + ' (removed, or a wrong link).');
      if (p.isNovel || isNovel(p.seriesType)) throw host.error('site', 'This is a novel: Hon reads pictures only.');
      const tags = [];
      for (const g of p.genres || []) tags.push('genre:' + tagName(g.name));
      for (const a of String(p.author || '').split(/\s*,\s*/).filter(Boolean)) tags.push('author:' + tagName(a));
      for (const a of String(p.artist || '').split(/\s*,\s*/).filter(Boolean)) tags.push('artist:' + tagName(a));
      if (p.seriesType) tags.push('type:' + tagName(p.seriesType));
      if (p.seriesStatus) tags.push('status:' + tagName(String(p.seriesStatus).replace(/_/g, ' ')));
      const alt = clean(p.alternativeTitles);
      // The post carried its chapters once; now they come from /chapters, a page at a time.
      /** @type {any[]} */
      let raw = p.chapters || [];
      if (!raw.length) {
        for (let skip = 0; skip < 5000; skip += 500) {
          const page = await api('/chapters', { postId: p.id, skip, take: 500, order: 'asc' });
          const got = page.post?.chapters || page.chapters || [];
          raw.push(...got);
          if (got.length < 500 || raw.length >= Number(page.totalChapterCount || 0)) break;
        }
      }
      const now = Date.now();
      /** @type {Hon.Chapter[]} */
      const chapters = raw.map((/** @type {any} */ ch) => {
        const locked = ch.isLocked === true || ch.isTimeLocked === true || ch.isPermanentlyLocked === true || ch.isShortLinkLocked === true
          || (ch.chapterPurchased !== true && Number(ch.price) > 0) || (ch.unlockAt && Date.parse(ch.unlockAt) > now);
        const n = Number(ch.number);
        const name = clean(ch.title);
        return {
          id: String(ch.id),
          title: locked ? (name ? 'Locked: ' + name : 'Locked') : name,
          number: Number.isFinite(n) ? n : undefined,
          posted: ch.createdAt ? String(ch.createdAt).slice(0, 10) : undefined,
          language: c.languages[0],
        };
      });
      chapters.sort((a, b) => (a.number ?? 0) - (b.number ?? 0));
      return {
        id,
        title: clean(p.postTitle),
        altTitle: alt ? alt.split(/\s*[,|\n]\s*/)[0] : undefined,
        thumb: p.featuredImage ? { url: String(p.featuredImage).replace(/ /g, '%20'), headers: REF } : undefined,
        url: seriesUrl(id),
        kind: 'series',
        category: p.seriesType ? String(p.seriesType) : undefined,
        tags: [...new Set(tags)],
        description: textOf(String(p.postContent || '').replace(/<\/p>\s*<p[^>]*>/gi, '\n\n')) || undefined,
        chapters,
      };
    },

    async pages(req) {
      if (!req.chapter) throw host.error('site', 'Pick a chapter of this series.');
      const d = await api('/chapter', { chapterId: req.chapter });
      const ch = d.chapter || {};
      if (ch.isLockedByCoins || ch.isPermanentlyLocked || ch.isShortLinkLocked) throw host.error('site', 'This chapter is locked on ' + c.name + ' (paid, or not out for everyone yet).');
      /** @type {Array<{ url: string, order?: number }>} */
      const images = ch.images || [];
      if (!images.length) throw host.error('site', c.name + ' has no pages for this chapter (it may be locked).');
      return images.slice().sort((a, b) => (a.order ?? 1e9) - (b.order ?? 1e9)).map((i) => ({ url: String(i.url).replace(/ /g, '%20'), headers: REF }));
    },

    async suggest(text) {
      const t = tagName(text);
      return (await genres()).filter((g) => tagName(g.name).includes(t)).slice(0, 20).map((g) => ({ tag: 'genre:' + tagName(g.name) }));
    },

    tests: {
      async 'the latest list has covers, and a series opens with a free chapter'() {
        const r = await this.search(query({ feed: 'latest' }), null);
        if (r.items.length < 5) throw new Error('only ' + r.items.length + ' listed');
        const item = await this.item(r.items[0].id);
        const free = (item.chapters || []).filter((/** @type {Hon.Chapter} */ ch) => !ch.title.startsWith('Locked'));
        if (!free.length) throw new Error('no free chapters');
        if (!(await this.pages({ id: item.id, chapter: free[0].id })).length) throw new Error('no pages');
      },
    },
  };
}

var theme = { manifest: {"id": "iken", "name": "Iken", "version": "1.0.0", "fields": []}, extension: iken };

;var extension = theme.extension({"id":"org.magustoon","name":"Magus Manga","site":"https://magustoon.org","languages":["en"],"icon":"data:image/webp;base64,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","version":"1.0.0"});

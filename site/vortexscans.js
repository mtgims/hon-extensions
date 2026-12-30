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
// Sites on Iken, a scanlation-group engine with a JSON API at api.<site> (/api/query, /api/post,
// /api/chapter). Each site is a line in iken.sites.json. Built with what Keiyoushi's Iken theme
// for Mihon (lib-multisrc/iken) learned about these sites.

// Raised when this file changes in a way users should get: every site's version is
// 1.<IKEN_REVISION>.<its own rev>.
const IKEN_REVISION = 5;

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
  // An id is the slug as it stands in the series' address, so a pasted link gives the same one:
  // some slugs hold characters an address can't ("the-knight-%22bond%22"). The API wants the
  // slug itself, which older versions gave as the id.
  const idOf = (/** @type {string} */ slug) => encodeURI(slug);
  const slugOf = (/** @type {string} */ id) => {
    try {
      return decodeURI(id);
    } catch (_) {
      return id;
    }
  };
  const seriesUrl = (/** @type {string} */ id) => SITE + '/series/' + idOf(slugOf(id));

  /** @param {ExtensionHost.Response} r */
  function checked(r) {
    if (r.status === 404) throw host.error('notFound', 'Not on ' + c.name + ' (removed, or a wrong link).');
    if (r.status === 429) throw host.error('limit', c.name + ' asks to slow down. Try again in a minute.');
    if (!r.ok) throw host.error('site', c.name + ' answered ' + r.status + '.');
    return r;
  }

  /** @param {string} path @param {ExtensionHost.FetchOptions['query']} [query] */
  async function api(path, query) {
    return checked(await host.fetch(API + path, { query, headers: { ...REF, Accept: 'application/json' } })).json();
  }

  /** A series' chapters as the API lists them. @param {any} p the post */
  async function chapterList(p) {
    // The post carried its chapters once; now they come from /chapters, a page at a time.
    /** @type {any[]} */
    const raw = p.chapters || [];
    if (!raw.length) {
      for (let skip = 0; skip < 5000; skip += 500) {
        const page = await api('/chapters', { postId: p.id, skip, take: 500, order: 'asc' });
        const got = page.post?.chapters || page.chapters || [];
        raw.push(...got);
        if (got.length < 500 || raw.length >= Number(page.totalChapterCount || 0)) break;
      }
    }
    return raw;
  }

  /** @param {any} ch a chapter from chapterList */
  const isLocked = (ch) => ch.isLocked === true || ch.isTimeLocked === true || ch.isPermanentlyLocked === true || ch.isShortLinkLocked === true
    || (ch.chapterPurchased !== true && Number(ch.price) > 0) || (ch.unlockAt && Date.parse(ch.unlockAt) > Date.now());

  /**
   * The pages from the chapter's page on the site, for a site whose API gives them only to
   * signed-in readers (it answers 401 with "open the chapter on the website").
   * @param {string} id @param {string} chapter
   */
  async function pagesFromSite(id, chapter) {
    const d = await api('/post', { postSlug: slugOf(id) });
    if (!d.post) throw host.error('notFound', 'Not on ' + c.name + ' (removed, or a wrong link).');
    const ch = (await chapterList(d.post)).find((x) => String(x.id) === chapter);
    if (!ch?.slug) throw host.error('notFound', 'This chapter is no longer on ' + c.name + '.');
    if (isLocked(ch)) throw host.error('site', 'This chapter is locked on ' + c.name + ' (paid, or not out for everyone yet).');
    const page = checked(await host.fetch(seriesUrl(id) + '/' + encodeURIComponent(ch.slug)));
    const pages = (await host.select(page, 'img[src][alt*=" Page "]', { src: '@src', alt: '@alt' }))
      .map((i) => ({ url: String(i.src), n: Number(/ Page (\d+)$/.exec(String(i.alt))?.[1]) }))
      .filter((i) => i.n > 0)
      .sort((a, b) => a.n - b.n);
    if (!pages.length) throw host.error('site', c.name + ' has no pages for this chapter (it may be locked).');
    return pages.map((i) => ({ url: i.url.replace(/ /g, '%20'), headers: REF }));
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
      id: idOf(String(p.slug)),
      title: clean(p.postTitle),
      url: seriesUrl(String(p.slug)),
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
      // Novels share the listing; on a site that posts many, a page could hold only a few
      // series once they're left out. The site takes a comma-separated list of types.
      p.seriesType = q.filters.type ? String(q.filters.type) : 'MANGA,MANHWA,MANHUA';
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
      const d = await api('/post', { postSlug: slugOf(id) });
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
      /** @type {Hon.Chapter[]} */
      const chapters = (await chapterList(p)).map((/** @type {any} */ ch) => {
        const locked = isLocked(ch);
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
        altTitles: alt ? alt.split(/\s*[,|\n]\s*/).filter(Boolean) : undefined,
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
      const r = await host.fetch(API + '/chapter', { query: { chapterId: req.chapter }, headers: { ...REF, Accept: 'application/json' } });
      if (r.status === 401) return pagesFromSite(req.id, req.chapter);
      const d = await checked(r).json();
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
        await opensOne(this, r.items);
      },
    },
  };
}

var theme = { manifest: {"id": "iken", "name": "Iken", "version": "1.5.0", "fields": []}, extension: iken };

;var extension = theme.extension({"id":"org.vortexscans","name":"Vortex Scans","site":"https://vortexscans.org","languages":["en"],"icon":"data:image/webp;base64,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","version":"1.5.0"});

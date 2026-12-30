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

;var extension = theme.extension({"id":"org.hivetoons","name":"Hive Scans","site":"https://hivetoons.org","languages":["en"],"icon":"data:image/webp;base64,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","version":"1.5.0"});

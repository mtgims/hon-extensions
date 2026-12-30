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

;var extension = theme.extension({"id":"com.sanascans","name":"Sana Scans","site":"https://sanascans.com","languages":["en"],"icon":"data:image/webp;base64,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","version":"1.5.0"});

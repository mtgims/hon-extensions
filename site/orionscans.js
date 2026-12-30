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

;var extension = theme.extension({"id":"com.orion-scans","name":"Orion Scans","site":"https://orion-scans.com","languages":["en"],"icon":"data:image/webp;base64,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","version":"1.5.0"});

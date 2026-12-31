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
// Sites on the Madara WordPress theme (WP Manga). Each site is a line in madara.sites.json;
// tool/build.sh writes one extension per line from common.js, this file and that line.
// Listing, chapter and page handling follow what Keiyoushi's Madara theme for Mihon learned
// about these sites (lib-multisrc/madara), written anew for Hon.

// Raised when this file changes in a way users should get: every Madara site's version is
// 1.<MADARA_REVISION>.<its own rev>.
const MADARA_REVISION = 9;

/**
 * @typedef {object} MadaraSite
 * @property {string} file  extension file name, without .js
 * @property {string} id
 * @property {string} name
 * @property {string} site  https://host, no trailing slash
 * @property {string[]} languages
 * @property {boolean} [adult]  everything on the site is
 * @property {number} [rev]
 * @property {string} [icon]  a file in icons/, built in by tool/themes.py
 * @property {string} [about]  what the site has, for the description: "Manhwa", "Adult manhwa"…
 * @property {string} [path]  where series live: 'manga' (default), 'manhwa', 'series'…
 * @property {'ajax' | 'search'} [listing]  how lists load; found by trying when not given
 * @property {'mdy' | 'dmy'} [dateOrder]  for dates like 05/12/2025; 'dmy' for Spanish sites by default
 * @property {number} [requests]  a second, default 2
 * @property {string[]} [moreHosts]  other hosts it fetches from (images, a CDN)
 * @property {boolean} [pagedChapters]  its AJAX chapter list comes in pages (?t=2…)
 * @property {string} [searchPath]  where its search page is, under the site (e.g. /home)
 * @property {boolean} [labelled]  its AJAX lists want the Sec-Fetch-* headers a page's own requests have
 * @property {boolean} [chapterApi]  chapters come from /api/comics/<slug>/chapters (ZinManga's sites)
 */

/**
 * The upload WordPress made a smaller copy from ("cover-193x278.jpg", or its image server's
 * "?resize=193,278"); nothing when `url` isn't such a copy.
 * @param {string | undefined} url
 */
function fullSize(url) {
  const u = String(url || '');
  let full = u.replace(/-\d{2,4}x\d{2,4}(?=\.[a-z]+(?:[?#]|$))/i, '');
  if (/^https?:\/\/i\d\.wp\.com\//i.test(full)) full = full.replace(/\?.*$/, '');
  return full && full !== u ? full : undefined;
}

/** @param {MadaraSite} c @returns {Hon.Extension<number>} */
function madara(c) {
  const SITE = c.site.replace(/\/+$/, '');
  const HOST = SITE.replace(/^https?:\/\//, '').replace(/\/.*$/, '');
  const BARE = HOST.replace(/^www\./, '');
  // A site under a folder (https://host/en) keeps it in its links.
  const FOLDER = SITE.replace(/^https?:\/\/[^/]+/, '');
  const SEARCH = (c.searchPath || '') + '/';
  const PATH = c.path || 'manga';
  const ES = c.languages[0] === 'es';
  const ORDER = c.dateOrder || (ES ? 'dmy' : 'mdy');
  const PER_PAGE = 24;
  const AJAX = SITE + '/wp-admin/admin-ajax.php';
  const XHR = {
    'X-Requested-With': 'XMLHttpRequest', Referer: SITE + '/',
    ...(c.labelled ? { 'Sec-Fetch-Dest': 'empty', 'Sec-Fetch-Mode': 'cors', 'Sec-Fetch-Site': 'same-origin' } : {}),
  };
  const TITLE = 'div.post-title h1, div.post-title h3, #manga-title > h1, h1.post-title';
  const seriesUrl = (/** @type {string} */ id) => SITE + '/' + PATH + '/' + id + '/';

  /** @param {ExtensionHost.Response} r */
  function checked(r) {
    if (r.ok) return r;
    if (r.status === 404) throw host.error('notFound', 'Not on ' + c.name + ' (removed, or a wrong link).');
    if (r.status === 429) throw host.error('limit', c.name + ' asks to slow down. Try again in a minute.');
    throw host.error('site', c.name + ' answered ' + r.status + '.');
  }

  /** @param {string} url @param {ExtensionHost.FetchOptions} [o] */
  async function get(url, o) {
    return checked(await host.fetch(url, { ...o, headers: { Referer: SITE + '/', ...o?.headers } }));
  }

  /** @param {string | null | undefined} href */
  function idOf(href) {
    const u = String(href || '');
    const m = new RegExp('^(?:https?://[^/]+)?' + FOLDER + '/' + PATH + '/([^/?#]+)').exec(u);
    return m ? upperEscapes(m[1]) : undefined;
  }

  /** @param {string | undefined} src @returns {{ thumb?: Hon.Image, cover?: Hon.Image }} */
  function pictures(src) {
    const headers = { Referer: SITE + '/' }, full = fullSize(src);
    return { thumb: src ? { url: src, headers } : undefined, cover: full ? { url: full, headers } : undefined };
  }

  /**
   * Cards from either list: the AJAX one's tiles or the search page's rows.
   * @param {ExtensionHost.Response} r @param {Map<string, string | undefined>} [dates] gets each newest chapter's date
   */
  async function cards(r, dates) {
    const base = SITE + '/';
    const rows = await r.select('div.page-item-detail, div.manga__item, div.c-tabs-item__content', {
      href: '.post-title a@href', title: '.post-title a', href2: 'a@href', title2: 'a@title', ...imgFields('img'),
      posted: '.post-on', ago: '.post-on a@title',
    });
    /** @type {Map<string, Hon.Item>} */
    const seen = new Map();
    for (const row of rows) {
      const id = idOf(row.href) || idOf(row.href2);
      if (!id || seen.has(id)) continue;
      const title = clean(row.title || row.title2);
      if (!title) continue;
      const thumb = bestImage(row, base);
      if (dates) dates.set(id, parseDate(row.ago || row.posted, ORDER));
      seen.set(id, { id, title, url: seriesUrl(id), kind: 'series', ...pictures(thumb) });
    }
    return [...seen.values()];
  }

  /**
   * @param {Hon.Query} q @param {number} page @param {Map<string, string | undefined>} [dates]
   * @returns {Promise<Hon.Page<number>>}
   */
  async function list(q, page, dates) {
    /** @type {string | null} */
    let how = c.listing || (await host.cache.get('listing'));
    if (!how || how === 'ajax') {
      const items = await ajaxList(q, page, dates);
      if (items.length || how === 'ajax') {
        if (!how) await host.cache.set('listing', 'ajax', 86400);
        return { items, next: items.length >= PER_PAGE ? page + 1 : null };
      }
      // An empty first page can mean the site's AJAX list is off: try the search page once.
      if (page > 1) return { items, next: null };
    }
    const found = await searchPage(q, page, dates);
    if (!how && found.items.length) await host.cache.set('listing', 'search', 86400);
    return found;
  }

  /** @param {Hon.Query} q */
  function sortOf(q) {
    if (q.feed === 'popular') return 'views';
    if (q.feed === 'new') return 'new-manga';
    if (q.feed === 'latest') return 'latest';
    return q.sort || (q.text.trim() ? '' : 'latest');
  }

  /** @param {Hon.Query} q @param {number} page @param {Map<string, string | undefined>} [dates] */
  async function ajaxList(q, page, dates) {
    /** @type {Record<string, string | number>} */
    const f = {
      action: 'madara_load_more', page: page - 1, template: 'madara-core/content/content-archive',
      'vars[paged]': 1, 'vars[template]': 'archive', 'vars[posts_per_page]': PER_PAGE,
      'vars[post_type]': 'wp-manga', 'vars[post_status]': 'publish', 'vars[manga_archives_item_layout]': 'big_thumbnail',
    };
    const sort = sortOf(q);
    /** @param {string} key */
    const byMeta = (key) => Object.assign(f, { 'vars[orderby]': 'meta_value_num', 'vars[meta_key]': key, 'vars[order]': 'DESC' });
    if (sort === 'latest') byMeta('_latest_update');
    else if (sort === 'views') byMeta('_wp_manga_views');
    else if (sort === 'trending') byMeta('_wp_manga_week_views_value');
    else if (sort === 'alphabet') Object.assign(f, { 'vars[orderby]': 'post_title', 'vars[order]': 'ASC' });
    else if (sort === 'new-manga') Object.assign(f, { 'vars[orderby]': 'date', 'vars[order]': 'DESC' });
    else if (sort === 'rating') Object.assign(f, {
      'vars[meta_query][query_average_reviews][key]': '_manga_avarage_reviews', 'vars[meta_query][query_average_reviews][compare]': 'EXISTS',
      'vars[orderby][query_average_reviews]': 'DESC',
    });
    if (q.text.trim()) f['vars[s]'] = q.text.trim();
    let meta = 0, tax = 0;
    const statuses = list_(q.filters.status);
    if (statuses.length) {
      f[`vars[meta_query][${meta}][key]`] = '_wp_manga_status';
      f[`vars[meta_query][${meta}][compare]`] = 'IN';
      statuses.forEach((s, i) => { f[`vars[meta_query][${meta}][value][${i}]`] = s; });
      meta++;
    }
    const adult = String(q.filters.adult ?? '');
    if (adult) {
      f[`vars[meta_query][${meta}][key]`] = 'manga_adult_content';
      f[`vars[meta_query][${meta}][compare]`] = adult === '1' ? 'exists' : 'not exists';
      meta++;
    }
    const { genres, people } = await terms(q);
    for (const [taxonomy, name] of people) {
      f[`vars[tax_query][${tax}][taxonomy]`] = taxonomy;
      f[`vars[tax_query][${tax}][field]`] = 'name';
      f[`vars[tax_query][${tax}][terms]`] = name;
      tax++;
    }
    if (genres.length) {
      f[`vars[tax_query][${tax}][taxonomy]`] = 'wp-manga-genre';
      f[`vars[tax_query][${tax}][field]`] = 'slug';
      genres.forEach((g, i) => { f[`vars[tax_query][${tax}][terms][${i}]`] = g; });
      if (genres.length > 1) f[`vars[tax_query][${tax}][operator]`] = 'AND';
    }
    const r = await host.fetch(AJAX, { method: 'POST', form: f, headers: XHR });
    if (!r.ok) {
      if (r.status === 400 || r.status === 404 || r.status === 403) return [];
      checked(r);
    }
    return cards(r, dates);
  }

  /** A series page's title (empty when it isn't one) and cover. @param {ExtensionHost.Response} r */
  async function seriesHead(r) {
    const [d] = await r.select('html', {
      title: TITLE,
      ogImage: 'meta[property="og:image"]@content',
      ...imgFields('div.summary_image img'),
      description: 'div.description-summary div.summary__content, div.summary_content div.post-content_item > h5 + div, div.summary_content div.manga-excerpt, div.manga-summary',
    });
    const titleHtml = (await r.select(TITLE))[0]?.html || '';
    const ogTitle = (await r.select('meta[property="og:title"]', { v: '@content' }))[0]?.v;
    const h1 = (await r.select('.profile-manga h1, .summary_content h1, h1'))[0]?.html || '';
    const title = textOf(titleHtml.replace(/<span[^>]*>[\s\S]*?<\/span>/gi, '')) || clean(d?.title) || textOf(h1.replace(/<span[^>]*>[\s\S]*?<\/span>/gi, ''))
      || clean(String(ogTitle || '').replace(/\s+[-–|]\s+[^-–|]*$/, ''));
    const cover = bestImage(d || {}, SITE + '/', 1000) || d?.ogImage || undefined;
    return { d, title, cover };
  }

  /** @param {Hon.Query} q @param {number} page @param {Map<string, string | undefined>} [dates] @returns {Promise<Hon.Page<number>>} */
  async function searchPage(q, page, dates) {
    /** @type {Record<string, string | string[]>} */
    const p = { s: q.text.trim(), post_type: 'wp-manga' };
    const sort = sortOf(q);
    if (sort) p.m_orderby = sort;
    const statuses = list_(q.filters.status);
    if (statuses.length) p['status[]'] = statuses;
    const adult = String(q.filters.adult ?? '');
    if (adult) p.adult = adult;
    const { genres, people } = await terms(q);
    if (genres.length) { p['genre[]'] = genres; p.op = '1'; }
    for (const [taxonomy, name] of people) p[taxonomy === 'wp-manga-author' ? 'author' : 'artist'] = name;
    const at = SITE + SEARCH + (page > 1 ? 'page/' + page + '/' : '');
    const r = await get(at, { query: p });
    // Some sites send a search with one match straight to that series' page.
    const only = r.url.replace(/[?#].*$/, '') !== at ? idOf(r.url) : undefined;
    if (only) {
      const { title, cover } = await seriesHead(r);
      const items = title ? [{ id: only, title, url: seriesUrl(only), kind: /** @type {const} */ ('series'), ...pictures(cover) }] : [];
      return { items, next: null };
    }
    const items = await cards(r, dates);
    const more = (await r.select('.wp-pagenavi a.nextpostslink, a.next.page-numbers, .nav-previous a, .navigation-ajax #navigation-ajax')).length > 0;
    return { items, next: more && items.length ? page + 1 : null };
  }

  /** The site's genres, name → slug, from its search form. @returns {Promise<Record<string, string>>} */
  async function genreList() {
    /** @type {Record<string, string> | null} */
    const kept = await host.cache.get('genres');
    if (kept) return kept;
    const r = await get(SITE + SEARCH, { query: { s: '', post_type: 'wp-manga' } });
    const boxes = await r.select('.checkbox-group .checkbox, .genres .checkbox', { value: 'input@value', label: 'label' });
    /** @type {Record<string, string>} */
    const out = {};
    for (const b of boxes) if (b.value && b.label) out[tagName(b.label.replace(/\(\d+\)\s*$/, ''))] = b.value;
    if (!Object.keys(out).length) {
      for (const a of await r.select('a[href*="/manga-genre/"]', { href: '@href', name: '' })) {
        const slug = /\/manga-genre\/([^/?#]+)/.exec(String(a.href))?.[1];
        if (slug && a.name) out[tagName(a.name.replace(/\(\d+\)\s*$/, ''))] = slug;
      }
    }
    await host.cache.set('genres', out, 86400);
    return out;
  }

  /** Included tags as the site's terms. Hon applies left-out tags through the user's own rules. @param {Hon.Query} q */
  async function terms(q) {
    /** @type {string[]} */
    const genres = [];
    /** @type {Array<[string, string]>} */
    const people = [];
    for (const t of q.include) {
      const at = t.indexOf(':'), ns = at < 0 ? 'genre' : t.slice(0, at), name = at < 0 ? t : t.slice(at + 1);
      if (ns === 'author') people.push(['wp-manga-author', name]);
      else if (ns === 'artist') people.push(['wp-manga-artist', name]);
      else if (ns === 'genre' || ns === 'tag') genres.push((await genreList())[tagName(name)] || slugify(name));
      else throw host.error('site', c.name + ' searches by genre, author or artist, not "' + t + '".');
    }
    return { genres, people };
  }

  /** Chapters newest first, as the site lists them. @param {ExtensionHost.Response | string} from */
  async function chapterRows(from) {
    return host.select(from, 'li.wp-manga-chapter, li.novel-chap-item', {
      href: 'a@href', name: 'a', short: '.novel-chap-name', day: '.novel-chap-date', date: 'span.chapter-release-date', ago: 'span.chapter-release-date a@title', alt: 'img:not(.thumb)@alt',
    });
  }

  /**
   * Chapters a site shows only after a round of ad links (the "velnio" plugin): the series page
   * lists their addresses for its own script. Their slugs, for this series.
   * @param {ExtensionHost.Response} page @param {string} id
   */
  async function adGated(page, id) {
    const m = /window\.VelnioChaptersUI\s*=\s*(\{.*?\});/.exec(await page.text());
    /** @type {Set<string>} */
    const out = new Set();
    if (!m) return out;
    try {
      for (const u of JSON.parse(m[1]).chapters || []) {
        const at = String(u).indexOf('/' + id + '/');
        const slug = at < 0 ? '' : String(u).slice(at + id.length + 2).replace(/[/?#].*$/, '');
        if (slug) out.add(upperEscapes(slug));
      }
    } catch {
      // Not the shape it had: nothing marked.
    }
    return out;
  }

  /** @param {string} id @param {ExtensionHost.Response} page */
  async function chapterList(id, page) {
    if (c.chapterApi) return apiChapters(id);
    const gated = await adGated(page, id);
    // The AJAX list is the whole one where a site has it; a series page may show only a few.
    /** @type {Awaited<ReturnType<typeof chapterRows>>} */
    let rows = [];
    let refused = false;
    for (let t = 1; t <= (c.pagedChapters ? 100 : 1); t++) {
      const r = await host.fetch(seriesUrl(id) + 'ajax/chapters/' + (c.pagedChapters ? '?t=' + t : ''), { method: 'POST', headers: XHR, body: '' });
      // The IP2Location Country Blocker plugin's page.
      if (r.status === 403 && /<title>Error 403: Access Denied<\/title>/.test(await r.text())) refused = true;
      const more = r.ok ? await chapterRows(r) : [];
      if (!more.length || (rows.length && more[more.length - 1].href === rows[rows.length - 1].href)) break;
      rows.push(...more);
    }
    if (!rows.length) rows = await chapterRows(page);
    if (!rows.length) {
      const [p] = await page.select('#manga-chapters-holder, .rating-post-id, [data-post-id]', { a: '@data-id', b: '@value', c: '@data-post-id' });
      const post = p && (p.a || p.b || p.c);
      if (post) {
        const r = await host.fetch(AJAX, { method: 'POST', headers: XHR, form: { action: 'manga_get_chapters', manga: post } });
        if (r.ok) rows = await chapterRows(r);
      }
    }
    if (!rows.length && refused) throw host.error('blocked', c.name + ' refuses its chapter lists to your country or network. If you use a VPN, try another country or turn it off.');
    /** @type {Hon.Chapter[]} */
    const out = [];
    const seen = new Set();
    for (const row of rows) {
      const href = String(row.href || '').trim();
      if (!href || href.startsWith('#') || href.startsWith('javascript:')) continue;
      // One in a volume is addressed through it, as each volume can count from 1.
      const slug = (row.short ? /\/([^/?#]+\/[^/?#]+)\/?$/ : /\/([^/?#]+)\/?(?:[?#].*)?$/).exec(href)?.[1];
      if (!slug || seen.has(slug)) continue;
      seen.add(slug);
      const volume = row.short ? /^volumen-0*(\d+)\//.exec(slug)?.[1] : undefined;
      const name = row.short ? (volume ? 'Volumen ' + volume + ', ' : '') + clean(row.short) : clean(row.name);
      const ads = gated.has(upperEscapes(slug));
      out.push({
        id: upperEscapes(slug),
        title: ads ? (name ? name + ' · Behind ads' : 'Behind ads') : name,
        number: chapterNumber(name, slug),
        posted: parseDate(row.ago || row.date || row.day || row.alt, ORDER),
        language: c.languages[0],
      });
    }
    out.reverse();
    readingOrder(out);
    return out;
  }

  /** ZinManga's sites: /api/comics/<slug>/chapters, 100 a page, newest first. @param {string} id */
  async function apiChapters(id) {
    /** @type {any[]} */
    const raw = [];
    for (let page = 1, last = 1; page <= last && page <= 100; page++) {
      const r = await host.fetch(SITE + '/api/comics/' + id + '/chapters', { query: { per_page: 100, order: 'desc', page }, headers: { ...XHR, Accept: 'application/json' } });
      if (!r.ok) throw host.error('site', c.name + ' answered ' + r.status + ' for the chapter list.');
      const d = (await r.json()).data || {};
      raw.push(...(d.chapters || []));
      last = Number(d.last_page) || 1;
    }
    /** @type {Hon.Chapter[]} */
    const out = raw.map((ch) => {
      const name = clean(ch.chapter_name);
      const n = Number(ch.chapter_num);
      return {
        id: String(ch.chapter_slug),
        title: name,
        number: ch.chapter_num != null && Number.isFinite(n) ? n : chapterNumber(name, String(ch.chapter_slug)),
        posted: ch.updated_at ? String(ch.updated_at).slice(0, 10) : undefined,
        language: c.languages[0],
      };
    });
    out.reverse();
    readingOrder(out);
    return out;
  }

  /** Madara's "chapter protector": the page list, AES-encrypted with a passphrase on the page. @param {string} html */
  async function unprotect(html) {
    const data = /chapter_data\s*=\s*'([^']+)'/.exec(html)?.[1] || /chapter_data\s*=\s*"((?:[^"\\]|\\.)+)"/.exec(html)?.[1];
    const pass = /wpmangaprotectornonce\s*=\s*['"]([^'"]+)['"]/.exec(html)?.[1];
    if (!data || !pass) return [];
    /** @type {{ ct: string, iv: string, s: string }} */
    const enc = JSON.parse(data.replace(/\\\//g, '/'));
    const salted = [...(await host.crypto.encode('Salted__', 'bytes')), ...(await host.crypto.encode({ hex: enc.s }, 'bytes')), ...(await host.crypto.encode({ base64: enc.ct }, 'bytes'))];
    const plainText = await host.crypto.decrypt({ data: salted, passphrase: pass, output: 'utf8' });
    const urls = JSON.parse(plainText);
    return (Array.isArray(urls) ? urls : JSON.parse(urls)).map(String);
  }

  const rev = c.rev || 0;
  const hosts = [BARE, ...(c.moreHosts || [])];
  const requests = c.requests || 2;
  const sorts = [
    { key: 'latest', label: 'Latest update' },
    { key: '', label: 'Relevance' },
    { key: 'views', label: 'Most viewed' },
    { key: 'trending', label: 'Trending' },
    { key: 'rating', label: 'Rating' },
    { key: 'new-manga', label: 'Newest' },
    { key: 'alphabet', label: 'A–Z' },
  ];

  return {
    manifest: {
      id: c.id,
      name: c.name,
      version: '1.' + MADARA_REVISION + '.' + rev,
      support: 'https://github.com/mtgims/hon-extensions',
      api: 1,
      description: (c.about || (ES ? 'Manga, manhwa and manhua in Spanish' : 'Manga, manhwa and manhua')) + ' from ' + BARE,
      icon: c.icon,
      site: SITE + '/',
      languages: c.languages,
      ...(c.adult ? { adult: true } : {}),
      hosts,
      rateLimits: hosts.map((h) => ({ host: h, requests, seconds: 1, path: '^/(?!wp-content/)' })),
      links: [{ match: '^https?://(?:www\\.)?' + BARE.replace(/\./g, '\\.') + FOLDER + '/' + PATH + '/([^/?#]+)', id: '$1' }],
      sorts,
      feeds: [
        { key: 'latest', label: 'Latest updates' },
        { key: 'popular', label: 'Popular' },
        { key: 'new', label: 'Recently added' },
      ],
      filters: [
        {
          key: 'status', type: 'multiselect', label: 'Status', default: [], help: 'None picked = any',
          options: [['on-going', 'Ongoing'], ['end', 'Completed'], ['on-hold', 'On hold'], ['canceled', 'Canceled'], ['upcoming', 'Upcoming']].map(([value, label]) => ({ value, label })),
        },
        {
          key: 'adult', type: 'select', label: 'Adult content', default: '',
          options: [{ value: '', label: 'Any' }, { value: '0', label: 'Leave out' }, { value: '1', label: 'Only' }],
        },
      ],
      capabilities: ['suggest'],
    },

    async search(q, cursor) {
      const found = await list(q, cursor || 1);
      // Titles show curled quotes. Sites that keep them straight find nothing with those, and
      // others keep them curled: the straight ones only after nothing was found.
      const straight = q.text.replace(/[‘’]/g, "'").replace(/[“”]/g, '"');
      if (found.items.length || cursor || straight === q.text) return found;
      return list({ ...q, text: straight }, 1);
    },

    async item(id) {
      // Some sites answer 404 with the series page in it.
      const r = await host.fetch(seriesUrl(id), { headers: { Referer: SITE + '/' } });
      if (!r.ok && !(r.status === 404 && (await r.select('div.post-title, h1.post-title, li.wp-manga-chapter, #manga-chapters-holder')).length)) checked(r);
      const { d, title, cover } = await seriesHead(r);
      if (!title) throw host.error('notFound', 'Not on ' + c.name + ' (removed, or a wrong link).');
      const facts = await r.select('div.post-content_item', { k: '.summary-heading', v: '.summary-content', links: ['.summary-content a'] });
      /** @param {RegExp} re */
      const fact = (re) => facts.find((f) => re.test(plain(clean(f.k))));
      const tags = [];
      for (const g of await r.select('div.genres-content a')) tags.push('genre:' + tagName(g.text));
      for (const g of await r.select('div.tags-content a')) tags.push('tag:' + tagName(g.text));
      const updating = /^(?:updating|actualizando|n\/a|-)$/i;
      for (const a of await r.select('div.author-content a, div.manga-authors a')) if (!updating.test(clean(a.text))) tags.push('author:' + tagName(a.text));
      for (const a of await r.select('div.artist-content a')) if (!updating.test(clean(a.text))) tags.push('artist:' + tagName(a.text));
      const type = clean(fact(/^(?:type|tipo)/)?.v);
      const status = clean(fact(/^(?:status|estado)/)?.v);
      if (type && !updating.test(type)) tags.push('type:' + tagName(type));
      if (status && !updating.test(status)) tags.push('status:' + tagName(status));
      const alt = clean(fact(/^(?:alt|otros nombres|nombres? alternativos?)/)?.v);
      const descHtml = (await r.select('div.description-summary div.summary__content, div.summary_content div.post-content_item > h5 + div, div.summary_content div.manga-excerpt, div.manga-summary'))[0]?.html || '';
      const description = textOf(descHtml.replace(/<\/p>\s*<p[^>]*>/gi, '\n\n'));
      return {
        id,
        title,
        altTitle: alt && alt !== title && !updating.test(alt) ? alt : undefined,
        ...pictures(cover),
        url: seriesUrl(id),
        kind: 'series',
        category: type && !updating.test(type) ? type : undefined,
        tags: [...new Set(tags)],
        description: description || undefined,
        chapters: await chapterList(id, r),
      };
    },

    async pages(req) {
      if (!req.chapter) throw host.error('site', 'Pick a chapter of this series.');
      const url = seriesUrl(req.id) + req.chapter + '/';
      let r = await get(url);
      if ((await r.select('#single-pager')).length) r = await get(url, { query: { style: 'list' } });
      const imgs = await r.select('div.page-break img, li.blocks-gallery-item img, .reading-content .text-left img, .reading-content img, img.wp-manga-chapter-img, img.manga-img, img.mc-rpage__img', {
        src: '@src', data: '@data-src', lazy: '@data-lazy-src', srcset: '@srcset', datasrcset: '@data-srcset',
      });
      /** @type {string[]} */
      let urls = [];
      for (const i of imgs) {
        const u = bestImage({ src: i.src, data: i.data, lazy: i.lazy }, url, 100000);
        if (u && !urls.includes(u)) urls.push(u);
      }
      if (!urls.length) {
        const html = await r.text();
        // A plugin that shows a chapter only after a round of ad links, in a browser, on every visit.
        if (/class="velnio-gate"/.test(html)) throw host.error('site', c.name + ' shows this chapter only after its ad steps, in a browser.');
        urls = await unprotect(html);
      }
      if (!urls.length) throw host.error('site', c.name + ' has no pages for this chapter.');
      return urls.map((u) => ({ url: u.trim(), headers: { Referer: SITE + '/' } }));
    },

    // The latest list is newest update first, and its cards show the newest chapter's date.
    async updates(_, cursor) {
      /** @type {Map<string, string | undefined>} */
      const dates = new Map();
      const r = await list(query({ feed: 'latest' }), cursor || 1, dates);
      return { items: r.items.map((i) => ({ id: i.id, updated: dates.get(i.id) })), next: r.next };
    },

    async suggest(text) {
      const t = tagName(text);
      const all = Object.keys(await genreList());
      return all.filter((g) => g.includes(t)).slice(0, 20).map((g) => ({ tag: 'genre:' + g }));
    },

    tests: {
      async 'the latest list has covers, and a series opens with chapters and pages'() {
        const r = await this.search(query({ feed: 'latest' }), null);
        if (r.items.length < 5) throw new Error('only ' + r.items.length + ' listed');
        if (!r.items.some((/** @type {Hon.Item} */ i) => i.thumb)) throw new Error('no covers');
        // Some series or chapters can be paid or empty: one of the first, a middle and the newest
        // chapter of one of three series must open. Series wholly behind ads don't count, nor do
        // ones the site still lists after removing them.
        let last = 'no chapters', tried = 0;
        for (const listed of r.items.slice(0, 8)) {
          /** @type {Hon.Chapter[]} */
          let all;
          try {
            all = (await this.item(listed.id)).chapters || [];
          } catch (e) {
            const err = /** @type {{ code?: string, message?: string }} */ (e);
            if (err.code !== 'notFound') throw e;
            if (!tried) last = String(err.message);
            continue;
          }
          const ch = all.filter((/** @type {Hon.Chapter} */ x) => !x.title.endsWith('Behind ads'));
          if (all.length && !ch.length) {
            if (!tried) last = 'every chapter is behind ads';
            continue;
          }
          if (++tried > 3) break;
          if (!ch.length) continue;
          for (const c of new Set([ch[0], ch[ch.length >> 1], ch[ch.length - 1]])) {
            try {
              if ((await this.pages({ id: listed.id, chapter: c.id })).length) return;
            } catch (e) {
              last = 'no chapter opens: ' + (e instanceof Error ? e.message : String(e));
            }
          }
        }
        throw new Error(last);
      },
    },
  };
}

/** Links write escapes in either case; Hon reads them in capitals. @param {string} s */
const upperEscapes = (s) => s.replace(/%[0-9a-f]{2}/gi, (e) => e.toUpperCase());

/** @param {unknown} v @returns {string[]} */
const list_ = (v) => (Array.isArray(v) ? v.map(String).filter(Boolean) : []);

var theme = { manifest: {"id": "madara", "name": "Madara", "version": "1.9.0", "fields": [{"key": "path", "type": "text", "label": "Series folder", "default": "manga"}, {"key": "dateOrder", "type": "select", "label": "Dates like 05/12/2026", "default": "", "options": [{"value": "", "label": "By language"}, {"value": "mdy", "label": "Month first"}, {"value": "dmy", "label": "Day first"}]}]}, extension: madara };

;var extension = theme.extension({"id":"com.archiviumbar","name":"Bar Manga","site":"https://archiviumbar.com","languages":["es"],"listing":"ajax","labelled":true,"icon":"data:image/webp;base64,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","version":"1.9.0"});

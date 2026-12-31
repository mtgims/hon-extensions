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

;var extension = theme.extension({"id":"com.fastestmanga","dateOrder":"dmy","name":"Fastest Manga","site":"https://www.fastestmanga.com/en","languages":["en"],"icon":"data:image/webp;base64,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","version":"1.9.0"});

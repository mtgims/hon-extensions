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

;var extension = theme.extension({"id":"com.doujindistrict","name":"HM2D","site":"https://doujindistrict.com","languages":["en"],"adult":true,"about":"Adult manhwa","icon":"data:image/webp;base64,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","path":"read","version":"1.9.0"});

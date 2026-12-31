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

;var extension = theme.extension({"id":"com.manhwaden","name":"ManhwaDen","site":"https://www.manhwaden.com","languages":["en"],"adult":true,"about":"Adult manhwa","icon":"data:image/webp;base64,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","version":"1.9.0"});

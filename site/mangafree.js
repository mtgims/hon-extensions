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
const MADARA_REVISION = 3;

/**
 * @typedef {object} MadaraSite
 * @property {string} file  extension file name, without .js
 * @property {string} id
 * @property {string} name
 * @property {string} site  https://host, no trailing slash
 * @property {string[]} languages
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
 * @property {boolean} [chapterApi]  chapters come from /api/comics/<slug>/chapters (ZinManga's sites)
 */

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
  const XHR = { 'X-Requested-With': 'XMLHttpRequest', Referer: SITE + '/' };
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
      seen.set(id, { id, title, url: seriesUrl(id), kind: 'series', thumb: thumb ? { url: thumb, headers: { Referer: base } } : undefined });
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
      const items = title ? [{ id: only, title, url: seriesUrl(only), kind: /** @type {const} */ ('series'), thumb: cover ? { url: cover, headers: { Referer: SITE + '/' } } : undefined }] : [];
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
    return host.select(from, 'li.wp-manga-chapter', {
      href: 'a@href', name: 'a', date: 'span.chapter-release-date', ago: 'span.chapter-release-date a@title', alt: 'img:not(.thumb)@alt',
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
    for (let t = 1; t <= (c.pagedChapters ? 100 : 1); t++) {
      const r = await host.fetch(seriesUrl(id) + 'ajax/chapters/' + (c.pagedChapters ? '?t=' + t : ''), { method: 'POST', headers: XHR, body: '' });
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
    /** @type {Hon.Chapter[]} */
    const out = [];
    const seen = new Set();
    for (const row of rows) {
      const href = String(row.href || '').trim();
      if (!href || href.startsWith('#') || href.startsWith('javascript:')) continue;
      const slug = /\/([^/?#]+)\/?(?:[?#].*)?$/.exec(href)?.[1];
      if (!slug || seen.has(slug)) continue;
      seen.add(slug);
      const name = clean(row.name);
      const ads = gated.has(upperEscapes(slug));
      out.push({
        id: upperEscapes(slug),
        title: ads ? (name ? name + ' · Behind ads' : 'Behind ads') : name,
        number: chapterNumber(name, slug),
        posted: parseDate(row.ago || row.date || row.alt, ORDER),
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
        thumb: cover ? { url: cover, headers: { Referer: SITE + '/' } } : undefined,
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
        // Some series or chapters can be paid, behind ads or empty: one of the first, a middle
        // and the newest chapter of one of the three latest series must open.
        let last = 'no chapters';
        for (const listed of r.items.slice(0, 3)) {
          const item = await this.item(listed.id);
          const ch = item.chapters || [];
          if (!ch.length) continue;
          for (const c of new Set([ch[0], ch[ch.length >> 1], ch[ch.length - 1]])) {
            try {
              if ((await this.pages({ id: item.id, chapter: c.id })).length) return;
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

var theme = { manifest: {"id": "madara", "name": "Madara", "version": "1.3.0", "fields": [{"key": "path", "type": "text", "label": "Series folder", "default": "manga"}, {"key": "dateOrder", "type": "select", "label": "Dates like 05/12/2026", "default": "", "options": [{"value": "", "label": "By language"}, {"value": "mdy", "label": "Month first"}, {"value": "dmy", "label": "Day first"}]}]}, extension: madara };

;var extension = theme.extension({"id":"info.mangafree","name":"Mangafree","site":"https://mangafree.info","languages":["en"],"about":"Adult manhwa","icon":"data:image/webp;base64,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","version":"1.3.0"});

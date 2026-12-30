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
// Sites on MangaK (mangak.io, once MangaBuddy, and its sisters): everything comes from the JSON
// API at api.<site>. Each site is a line in mangak.sites.json.

// Raised when this file changes in a way users should get: every site's version is
// 1.<MANGAK_REVISION>.<its own rev>.
const MANGAK_REVISION = 0;

const MANGAK_RATINGS = ['safe', 'suggestive', 'erotica', 'pornographic'];

/**
 * @typedef {object} MangaKSite
 * @property {string} file
 * @property {string} id
 * @property {string} name
 * @property {string} site  https://host, no trailing slash
 * @property {string[]} languages
 * @property {boolean} [namedLinks]  its links have only the title's name: /solo-leveling
 * @property {number} [rev]
 * @property {string} [icon]  a file in icons/, built in by tool/themes.py
 * @property {string} [about]
 * @property {boolean} [adult]
 */

/** @param {MangaKSite} c @returns {Hon.Extension<number>} */
function mangak(c) {
  const SITE = c.site.replace(/\/+$/, '');
  const BARE = SITE.replace(/^https?:\/\//, '').replace(/^www\./, '');
  const API = 'https://api.' + BARE;
  const HERE = '^https?://(?:www\\.)?' + BARE.replace(/\./g, '\\.');
  const REF = { Referer: SITE + '/' };

  /** @param {string} path @param {ExtensionHost.FetchOptions['query']} [q] */
  async function get(path, q) {
    const r = await host.fetch(API + path, { query: q, headers: { ...REF, Accept: 'application/json' } });
    if (r.status === 404) throw host.error('notFound', 'Not on ' + c.name + ' (removed, or a wrong link).');
    if (r.status === 429) throw host.error('limit', c.name + ' asks to slow down. Try again in a minute.');
    if (!r.ok) throw host.error('site', c.name + ' answered ' + r.status + '.');
    return (await r.json()).data || {};
  }

  /** @returns {Promise<Array<{ name: string, slug: string }>>} */
  async function genres() {
    /** @type {Array<{ name: string, slug: string }> | null} */
    const kept = await host.cache.get('genres');
    if (kept) return kept;
    const list = ((await get('/genres')).items || []).map((/** @type {any} */ g) => ({ name: clean(g.name), slug: String(g.slug) }));
    await host.cache.set('genres', list, 86400);
    return list;
  }

  /** @param {string | null | undefined} u */
  const picture = (u) => (u ? { url: resolveUrl(u, SITE + '/'), headers: REF } : undefined);

  /** @param {any} t @returns {Hon.Item} */
  function itemOf(t) {
    const names = [...new Set((t.alt_names || []).map((/** @type {any} */ a) => clean(a.name)))].filter((n) => n && n !== clean(t.name));
    const tags = [];
    for (const [ns, list] of [['genre', t.genres], ['theme', t.themes], ['demographic', t.demographics], ['format', t.formats], ['tag', t.tags], ['author', t.authors], ['artist', t.artists]]) {
      for (const x of list || []) if (x?.name) tags.push(ns + ':' + tagName(x.name));
    }
    if (t.type?.name) tags.push('type:' + tagName(t.type.name));
    if (t.status) tags.push('status:' + tagName(t.status));
    if (t.content_rating) tags.push('rating:' + tagName(t.content_rating));
    return {
      id: String(t.id),
      title: clean(t.name),
      altTitle: names[0],
      altTitles: names.length ? names : undefined,
      thumb: picture(t.cover),
      // Named links get the id too, so one from Hon opens exactly that title.
      url: SITE + (t.url || '/titles/' + t.id) + (c.namedLinks && t.url ? '#' + t.id : ''),
      kind: 'series',
      tags: [...new Set(tags)],
      rating: t.rating > 0 ? t.rating : undefined,
      favorites: t.stats?.bookmarks_count || undefined,
      posted: t.updated_at || undefined,
      description: String(t.summary || '').trim() || undefined,
    };
  }

  return {
    manifest: {
      id: c.id,
      name: c.name,
      version: '1.' + MANGAK_REVISION + '.' + (c.rev || 0),
      support: 'https://github.com/mtgims/hon-extensions',
      api: 1,
      description: (c.about || 'Manga, manhwa and manhua') + ' from ' + BARE,
      icon: c.icon,
      site: SITE + '/',
      languages: c.languages,
      ...(c.adult ? { adult: true } : {}),
      hosts: [BARE],
      rateLimits: [{ host: 'api.' + BARE, requests: 3, seconds: 1 }],
      links: c.namedLinks
        ? [{ match: HERE + '/[a-z0-9-]+/?#([A-Za-z0-9]+)$', id: '$1' }, { match: HERE + '(/[a-z0-9-]+)/?(?:[?#]|$)', id: '$1' }]
        : [{ match: HERE + '/titles/([A-Za-z0-9]+)(?:[-/?#]|$)', id: '$1' }],
      sorts: [
        { key: 'latest', label: 'Latest update' },
        { key: 'popular', label: 'Popular' },
        { key: 'views', label: 'Most viewed' },
        { key: 'views_today', label: 'Most viewed today' },
        { key: 'views_7days', label: 'Most viewed this week' },
        { key: 'views_30days', label: 'Most viewed this month' },
        { key: 'rating', label: 'Rating' },
        { key: 'bookmarks', label: 'Most bookmarked' },
        { key: 'chapters', label: 'Most chapters' },
        { key: 'newest', label: 'Recently added' },
      ],
      feeds: [
        { key: 'latest', label: 'Latest updates' },
        { key: 'views_7days', label: 'Popular this week' },
        { key: 'newest', label: 'Recently added' },
      ],
      filters: [
        {
          key: 'type', type: 'select', label: 'Type', default: '',
          options: [['', 'Any'], ['manga', 'Manga'], ['manhwa', 'Manhwa'], ['manhua', 'Manhua']].map(([value, label]) => ({ value, label })),
        },
        {
          key: 'status', type: 'select', label: 'Status', default: '',
          options: [['', 'Any'], ['ongoing', 'Ongoing'], ['completed', 'Completed']].map(([value, label]) => ({ value, label })),
        },
        {
          key: 'ratings', type: 'multiselect', label: 'Content rating', help: 'None: everything, unrated titles too', default: [],
          options: MANGAK_RATINGS.map((value) => ({ value, label: value[0].toUpperCase() + value.slice(1) })),
        },
        {
          key: 'match', type: 'select', label: 'Genres must', default: 'and',
          options: [['and', 'All match'], ['or', 'Any match']].map(([value, label]) => ({ value, label })),
        },
        { key: 'min', type: 'number', label: 'At least this many chapters' },
        { key: 'max', type: 'number', label: 'At most this many chapters' },
      ],
      capabilities: ['suggest'],
    },

    async search(q, cursor) {
      const page = cursor || 1;
      const text = q.text.trim();
      /** @type {Record<string, string | number>} */
      const p = { page, limit: 30 };
      if (text) p.q = text;
      const sort = q.sort || q.feed;
      if (sort) p.sort = sort;
      /** @type {string[]} */
      const wanted = [];
      /** @type {string[]} */
      const unwanted = [];
      for (const [list, out] of /** @type {Array<[string[], string[]]>} */ ([[q.include, wanted], [q.exclude, unwanted]])) {
        for (const t of list) {
          const at = t.indexOf(':'), ns = at < 0 ? 'genre' : t.slice(0, at), name = tagName(at < 0 ? t : t.slice(at + 1));
          if (ns === 'genre') {
            const g = (await genres()).find((x) => tagName(x.name) === name || x.slug === slugify(name));
            if (!g) throw host.error('site', c.name + ' has no genre "' + name + '".');
            out.push(g.slug);
          } else if (out === wanted && (ns === 'author' || ns === 'artist') && !p.author) {
            p.author = slugify(name) || name;
          } else if (out === wanted && ns === 'tag' && !p.tag) {
            p.tag = slugify(name) || name;
          } else if (out === wanted && ns === 'demographic' && !p.demographic) {
            p.demographic = slugify(name);
          } else {
            throw host.error('site', c.name + ' can’t search for "' + (out === wanted ? '' : '-') + t + '" here.');
          }
        }
      }
      if (wanted.length) p.genres = wanted.join(',');
      if (unwanted.length) p.exclude = unwanted.join(',');
      if (wanted.length > 1 && q.filters.match === 'or') p.genre_match = 'or';
      if (q.filters.type) p.type = String(q.filters.type);
      if (q.filters.status) p.status = String(q.filters.status);
      const ratings = /** @type {string[]} */ (Array.isArray(q.filters.ratings) ? q.filters.ratings : []);
      if (ratings.length && ratings.length < MANGAK_RATINGS.length) p.content_rating = ratings.join(',');
      if (Number(q.filters.min) > 0) p.min_ch = Number(q.filters.min);
      if (Number(q.filters.max) > 0) p.max_ch = Number(q.filters.max);
      const d = await get('/titles/search', p);
      return { items: (d.items || []).map(itemOf), next: d.pagination?.has_next ? page + 1 : null, total: d.pagination?.total };
    },

    async item(id) {
      if (id.startsWith('/')) {
        // From a link with no id in it: the search gives the title with that address.
        const found = ((await get('/titles/search', { q: id.slice(1).replace(/-/g, ' '), limit: 30 })).items || []).find((/** @type {any} */ t) => t.url === id);
        if (!found) throw host.error('notFound', 'Not on ' + c.name + ' (removed, or a wrong link).');
        id = String(found.id);
      }
      const path = '/titles/' + encodeURIComponent(id);
      const [d, list] = await Promise.all([get(path), get(path + '/chapters')]);
      if (!d.title) throw host.error('notFound', 'Not on ' + c.name + ' (removed, or a wrong link).');
      // Newest first. The API's own `number` only counts the list ("Chapter 202" has 270).
      const chapters = (list.chapters || []).map((/** @type {any} */ ch) => ({
        id: String(ch.id),
        title: clean(ch.name),
        number: chapterNumber(clean(ch.name).replace(/^chapter\s*:/i, ''), ch.slug),
        posted: ch.updated_at || undefined,
        language: c.languages[0],
      })).reverse();
      readingOrder(chapters);
      return { ...itemOf(d.title), chapters };
    },

    async pages(req) {
      if (!req.chapter) throw host.error('site', 'Pick a chapter of this series.');
      const d = await get('/titles/' + encodeURIComponent(req.id) + '/chapters/' + encodeURIComponent(req.chapter));
      const urls = (d.chapter?.images || []).filter((/** @type {any} */ u) => typeof u === 'string' && u);
      if (!urls.length) throw host.error('site', c.name + ' has no pages for this chapter.');
      return urls.map((/** @type {string} */ u) => ({ url: resolveUrl(u, SITE + '/'), headers: REF }));
    },

    async suggest(text) {
      const t = tagName(text);
      return (await genres()).filter((g) => tagName(g.name).includes(t)).slice(0, 20).map((g) => ({ tag: 'genre:' + tagName(g.name) }));
    },

    tests: {
      // Not the latest: a title added a moment ago can still answer 404.
      async 'the popular list has covers, and a series opens with chapters and pages'() {
        const r = await this.search(query({ feed: 'views_7days' }), null);
        if (r.items.length < 10) throw new Error('only ' + r.items.length + ' listed');
        await opensOne(this, r.items, 'last');
      },
    },
  };
}

var theme = { manifest: {"id": "mangak", "name": "MangaK", "version": "1.0.0", "fields": []}, extension: mangak };

;var extension = theme.extension({"id":"io.mangak","name":"MangaBuddy","site":"https://mangak.io","languages":["en"],"icon":"data:image/webp;base64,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","version":"1.0.0"});

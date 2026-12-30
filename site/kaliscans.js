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
// KaliScans (kaliscans.org), from its HTML pages: each card in a list carries the title's details as
// JSON, and a series page lists all its chapters.

// Raised when this file changes in a way users should get: every site's version is
// 1.<KALISCANS_REVISION>.<its own rev>.
const KALISCANS_REVISION = 0;

/** @param {string[][]} pairs */
const kaliscansOptions = (pairs) => pairs.map(([value, label]) => ({ value, label }));

/**
 * @typedef {object} KaliScansSite
 * @property {string} file
 * @property {string} id
 * @property {string} name
 * @property {string} site  https://host, no trailing slash
 * @property {string[]} languages
 * @property {number} [rev]
 * @property {string} [icon]  a file in icons/, built in by tool/themes.py
 * @property {string} [about]
 */

/** @param {KaliScansSite} c @returns {Hon.Extension<number>} */
function kaliscans(c) {
  const SITE = c.site.replace(/\/+$/, '');
  const BARE = SITE.replace(/^https?:\/\//, '').replace(/^www\./, '');
  const REF = { Referer: SITE + '/' };
  const gone = () => host.error('notFound', 'Not on ' + c.name + ' (removed, or a wrong link).');

  /** @param {string} path @param {ExtensionHost.FetchOptions['query']} [q] */
  async function get(path, q) {
    const r = await host.fetch(SITE + path, { query: q, headers: REF });
    if (r.status === 404) throw gone();
    if (r.status === 429) throw host.error('limit', c.name + ' asks to slow down. Try again in a minute.');
    if (!r.ok) throw host.error('site', c.name + ' answered ' + r.status + '.');
    return r;
  }

  /** @param {string | null | undefined} src */
  const picture = (src) => (src ? { url: resolveUrl(src, SITE + '/'), headers: REF } : undefined);
  /** @param {string} id */
  const pathOf = (id) => '/series/' + encodeURIComponent(id);

  /** @param {ExtensionHost.Response} r @param {number} page @returns {Promise<Hon.Page<number>>} */
  async function listed(r, page) {
    /** @type {Map<string, Hon.Item>} */
    const items = new Map();
    for (const x of await r.select('.book-item', { href: 'a[href*="/series/"]@href', src: 'img@data-src', alt: 'img@alt', json: 'script[type="application/json"]' })) {
      const id = /\/series\/([^/?#]+)/.exec(String(x.href || ''))?.[1];
      if (!id || items.has(id)) continue;
      /** @type {any} */
      let d = {};
      try {
        d = JSON.parse(String(x.json || '{}'));
      } catch {
        // The link and the picture are enough for the list.
      }
      const names = String(d.alt_name || '').split(/\s*[;|]\s*/).map(clean).filter(Boolean);
      items.set(id, {
        id,
        title: clean(d.name) || clean(x.alt).replace(/^Read /, ''),
        altTitle: names[0],
        altTitles: names.length ? names : undefined,
        thumb: picture(x.src),
        url: SITE + pathOf(id),
        kind: 'series',
        tags: [...(d.genre_names || []).map((/** @type {string} */ g) => 'genre:' + tagName(g)), ...(d.author_names || []).map((/** @type {string} */ a) => 'author:' + tagName(a)), ...(d.status ? ['status:' + tagName(d.status)] : [])],
        rating: Number(d.rating) > 0 ? Number(d.rating) : undefined,
      });
    }
    const last = Math.max(0, ...(await r.select('.paginator a[href*="page="]', { href: '@href' })).map((a) => Number(/[?&]page=(\d+)/.exec(String(a.href))?.[1]) || 0));
    return { items: [...items.values()], next: items.size && last > page ? page + 1 : null };
  }

  /** The search form's genres, name to value. @returns {Promise<Array<[string, string]>>} */
  async function genres() {
    /** @type {Array<[string, string]> | null} */
    const kept = await host.cache.get('genres');
    if (kept) return kept;
    /** @type {Array<[string, string]>} */
    const list = (await (await get('/search', { q: 'a' })).select('label:has(input[name="genre[]"])', { value: 'input@value', name: '.radio__label' })).map((g) => [tagName(g.name || ''), String(g.value)]);
    await host.cache.set('genres', list, 86400);
    return list;
  }

  return {
    manifest: {
      id: c.id,
      name: c.name,
      version: '1.' + KALISCANS_REVISION + '.' + (c.rev || 0),
      support: 'https://github.com/mtgims/hon-extensions',
      api: 1,
      description: (c.about || 'Manhwa, manga and manhua') + ' from ' + BARE,
      icon: c.icon,
      site: SITE + '/',
      languages: c.languages,
      hosts: [BARE],
      rateLimits: [{ host: BARE, requests: 3, seconds: 1 }],
      links: [{ match: '^https?://(?:www\\.)?' + BARE.replace(/\./g, '\\.') + '/series/([^/?#]+)', id: '$1' }],
      sorts: [
        { key: 'updated_at', label: 'Latest update' },
        { key: 'views', label: 'Most viewed' },
        { key: 'created_at', label: 'Recently added' },
        { key: 'rating', label: 'Rating' },
        { key: 'name', label: 'Name' },
      ],
      feeds: [
        { key: 'latest', label: 'Latest updates' },
        { key: 'popular', label: 'Popular' },
        { key: 'top/day', label: 'Top today' },
        { key: 'top/week', label: 'Top this week' },
        { key: 'top/month', label: 'Top this month' },
      ],
      filters: [
        { key: 'status', type: 'select', label: 'Status', default: '', options: kaliscansOptions([['', 'Any'], ['ongoing', 'Ongoing'], ['completed', 'Completed']]) },
      ],
      capabilities: ['suggest'],
    },

    async search(q, cursor) {
      const page = cursor || 1;
      if (q.feed) return listed(await get('/' + q.feed, { page }), page);
      const text = q.text.trim();
      /** @type {string[]} */
      const genre = [];
      for (const t of q.include) {
        const at = t.indexOf(':'), ns = at < 0 ? 'genre' : t.slice(0, at), name = tagName(at < 0 ? t : t.slice(at + 1));
        const g = ns === 'genre' || ns === 'tag' ? (await genres()).find(([n, v]) => n === name || v === slugify(name)) : undefined;
        if (!g) throw host.error('site', c.name + ' has no genre "' + t + '" to search for.');
        genre.push(g[1]);
      }
      if (q.exclude.length) throw host.error('site', c.name + ' can’t leave genres out of a search.');
      const status = String(q.filters.status || '');
      if (!text && !genre.length && !status) {
        // Its search answers nothing when nothing is asked; two orders have a list of their own.
        const list = { updated_at: '/latest', views: '/popular' }[q.sort || 'updated_at'];
        if (!list) throw host.error('site', c.name + ' sorts this way only with a name, a genre or a status.');
        return listed(await get(list, { page }), page);
      }
      return listed(await get('/search', { q: text, ...(genre.length ? { 'genre[]': genre } : {}), ...(status ? { status } : {}), ...(q.sort ? { sort: q.sort } : {}), page }), page);
    },

    async item(id) {
      const r = await get(pathOf(id));
      const [d] = await r.select('html', { title: '.detail h1', alt: '.detail h2', cover: '#cover img@data-src', about: '.section-body.summary .content' });
      const title = clean(d?.title);
      if (!title) throw gone();
      const tags = (await r.select('.detail .meta a[href*="/genres/"]')).map((g) => 'genre:' + tagName(g.text).replace(/\s*,$/, ''));
      for (const p of await r.select('.detail .meta p', { label: 'strong', text: '' })) {
        const label = tagName(p.label || ''), value = clean(p.text).slice(clean(p.label).length).trim();
        if (/^authors?/.test(label)) for (const a of value.split(/\s*,\s*/)) if (a) tags.push('author:' + tagName(a));
        if (/^status/.test(label) && value) tags.push('status:' + tagName(value));
      }
      const names = clean(d?.alt).split(/\s*[;|]\s*/).filter(Boolean);
      /** @type {Hon.Chapter[]} */
      const chapters = [];
      for (const x of await r.select('#chapter-list > li', { href: 'a@href', name: '.chapter-title', time: '.chapter-update' })) {
        const ch = /\/series\/[^/]+\/([^/?#]+)/.exec(String(x.href || ''))?.[1];
        if (ch) chapters.push({ id: ch, title: clean(x.name), number: chapterNumber(clean(x.name), 'chapter-' + ch), posted: parseDate(x.time), language: c.languages[0] });
      }
      chapters.reverse();
      readingOrder(chapters);
      return {
        id, title, altTitle: names[0], altTitles: names.length ? names : undefined, thumb: picture(d?.cover), url: SITE + pathOf(id), kind: 'series',
        tags: [...new Set(tags)], description: clean(d?.about) || undefined, chapters,
      };
    },

    async pages(req) {
      if (!req.chapter) throw host.error('site', 'Pick a chapter of this series.');
      const r = await get(pathOf(req.id) + '/' + encodeURIComponent(req.chapter));
      const urls = (await r.select('#chapter-images .chapter-image img', { src: '@src', data: '@data-src' })).map((i) => i.data || i.src).filter(Boolean);
      if (!urls.length) throw host.error('site', c.name + ' has no pages for this chapter.');
      return urls.map((u) => ({ url: resolveUrl(String(u), SITE + '/'), headers: REF }));
    },

    async suggest(text) {
      const t = tagName(text);
      return (await genres()).filter(([n]) => n.includes(t)).slice(0, 20).map(([n]) => ({ tag: 'genre:' + n }));
    },

    tests: {
      async 'the latest list has covers, and a series opens with chapters and pages'() {
        const r = await this.search(query({ feed: 'latest' }), null);
        if (r.items.length < 10) throw new Error('only ' + r.items.length + ' listed');
        await opensOne(this, r.items, 'last');
      },
    },
  };
}

var extension = kaliscans({"file": "kaliscans", "id": "org.kaliscans", "name": "KaliScans", "site": "https://kaliscans.org", "languages": ["en"], "icon": "data:image/webp;base64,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", "version": "1.0.0"});

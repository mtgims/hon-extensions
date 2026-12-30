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
// Sites on the Init Manga theme for WordPress (MgRead). Search and genres come from WordPress's own
// JSON API, chapters from the theme's; the update list and the ranking are HTML pages.

// Raised when this file changes in a way users should get: every site's version is
// 1.<INITMANGA_REVISION>.<its own rev>.
const INITMANGA_REVISION = 0;

/**
 * @typedef {object} InitMangaSite
 * @property {string} file
 * @property {string} id
 * @property {string} name
 * @property {string} site  https://host, no trailing slash
 * @property {string[]} languages
 * @property {number} [rev]
 * @property {string} [icon]  a file in icons/, built in by tool/themes.py
 * @property {string} [about]
 */

/** @param {InitMangaSite} c @returns {Hon.Extension<number>} */
function initmanga(c) {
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

  /** @returns {Promise<Array<{ id: number, name: string, slug: string }>>} */
  async function genres() {
    /** @type {Array<{ id: number, name: string, slug: string }> | null} */
    const kept = await host.cache.get('genres');
    if (kept) return kept;
    const list = (await (await get('/wp-json/wp/v2/genre', { per_page: 100, _fields: 'id,name,slug' })).json()).map((/** @type {any} */ g) => ({ id: g.id, name: textOf(g.name), slug: g.slug }));
    await host.cache.set('genres', list, 86400);
    return list;
  }

  /** The update list and the ranking. @param {string} path @param {number} page @returns {Promise<Hon.Page<number>>} */
  async function listed(path, page) {
    const r = await get('/' + path + '/' + (page > 1 ? 'page/' + page + '/' : ''));
    /** @type {Map<string, Hon.Item>} */
    const items = new Map();
    for (const x of await r.select('.manga-hoverable', { href: 'a[href*="/manga/"]@href', title: 'a.uk-link-heading', src: 'img.image-3-4@src' })) {
      const id = /\/manga\/([^/?#]+)/.exec(String(x.href || ''))?.[1];
      if (id && !items.has(id)) items.set(id, { id, title: clean(x.title), url: SITE + '/manga/' + id + '/', kind: 'series', thumb: picture(x.src) });
    }
    const last = Math.max(0, ...(await r.select('a[href*="/' + path + '/page/"]', { href: '@href' })).map((a) => Number(/\/page\/(\d+)/.exec(String(a.href))?.[1]) || 0));
    return { items: [...items.values()], next: items.size && last > page ? page + 1 : null };
  }

  return {
    manifest: {
      id: c.id,
      name: c.name,
      version: '1.' + INITMANGA_REVISION + '.' + (c.rev || 0),
      support: 'https://github.com/mtgims/hon-extensions',
      api: 1,
      description: (c.about || 'Manga, manhwa and manhua') + ' from ' + BARE,
      icon: c.icon,
      site: SITE + '/',
      languages: c.languages,
      hosts: [BARE],
      rateLimits: [{ host: BARE, requests: 3, seconds: 1 }],
      links: [{ match: '^https?://(?:www\\.)?' + BARE.replace(/\./g, '\\.') + '/manga/([^/?#]+)', id: '$1' }],
      requires: ['chapterPages'],
      sorts: [
        { key: 'updated', label: 'Latest update' },
        { key: 'ranking', label: 'Ranking' },
        { key: 'date', label: 'Recently added' },
        { key: 'title', label: 'Name' },
        { key: 'relevance', label: 'Best match' },
      ],
      feeds: [
        { key: 'updated', label: 'Latest updates' },
        { key: 'ranking', label: 'Ranking' },
        { key: 'date', label: 'Recently added' },
      ],
      filters: [
        {
          key: 'match', type: 'select', label: 'Genres must', default: 'AND',
          options: [['AND', 'All match'], ['IN', 'Any match']].map(([value, label]) => ({ value, label })),
        },
      ],
      capabilities: ['suggest'],
    },

    async search(q, cursor) {
      const page = cursor || 1;
      const text = q.text.trim();
      const asked = text || q.include.length || q.exclude.length;
      const sort = q.feed || q.sort || (asked ? '' : 'updated');
      if (!asked && sort === 'updated') return listed('recently-updated', page);
      if (!asked && sort === 'ranking') return listed('manga-ranking', page);
      /** @type {number[]} */
      const wanted = [];
      /** @type {number[]} */
      const unwanted = [];
      for (const [list, out] of /** @type {Array<[string[], number[]]>} */ ([[q.include, wanted], [q.exclude, unwanted]])) {
        for (const t of list) {
          const at = t.indexOf(':'), ns = at < 0 ? 'genre' : t.slice(0, at), name = tagName(at < 0 ? t : t.slice(at + 1));
          const g = ns === 'genre' || ns === 'tag' ? (await genres()).find((x) => tagName(x.name) === name || x.slug === slugify(name)) : undefined;
          if (!g) throw host.error('site', c.name + ' has no genre "' + t + '" to search for.');
          out.push(g.id);
        }
      }
      // A search can't be put in the order of the update list or the ranking.
      const by = sort === 'date' || sort === 'title' ? sort : text ? 'relevance' : 'date';
      const r = await get('/wp-json/wp/v2/manga', {
        page, per_page: 24, orderby: by, order: by === 'title' ? 'asc' : 'desc', _embed: 'wp:featuredmedia,wp:term', _fields: 'id,slug,title,_links,_embedded',
        ...(text ? { search: text } : {}),
        ...(wanted.length ? { 'genre[terms]': wanted.join(','), 'genre[operator]': q.filters.match === 'IN' ? 'IN' : 'AND' } : {}),
        ...(unwanted.length ? { genre_exclude: unwanted.join(',') } : {}),
      });
      const items = (await r.json()).map((/** @type {any} */ x) => {
        const media = x._embedded?.['wp:featuredmedia']?.[0];
        const terms = (x._embedded?.['wp:term'] || []).flat();
        return {
          id: x.slug, title: textOf(x.title?.rendered), url: SITE + '/manga/' + x.slug + '/', kind: 'series', thumb: picture(media?.media_details?.sizes?.medium?.source_url || media?.source_url),
          tags: terms.filter((/** @type {any} */ t) => t?.taxonomy === 'genre').map((/** @type {any} */ t) => 'genre:' + tagName(textOf(t.name))),
        };
      });
      return { items, next: page < Number(r.headers['x-wp-totalpages']) ? page + 1 : null, total: Number(r.headers['x-wp-total']) || undefined };
    },

    async item(id) {
      const r = await get('/manga/' + encodeURIComponent(id) + '/');
      const [d] = await r.select('html', { title: 'h1#manga-title', number: 'h1#manga-title@data-id', cover: 'a.story-cover@href', thumb: 'a.story-cover img@src', status: '#manga-status', about: '#manga-description' });
      const title = clean(d?.title);
      if (!title || !d?.number) throw gone();
      const names = (/id="?comic-othername"?[^>]*>([^<]*)/.exec(await r.text())?.[1] || '').split(/\n|\s*;\s*|\s+\/\s+/).map(textOf).filter((n) => n && n !== title);
      const tags = (await r.select('.manga-info-details ~ * a[href*="/genre/"], a.genre-tag[href*="/genre/"]')).map((g) => 'genre:' + tagName(g.text || '')).filter((t) => t !== 'genre:');
      if (d.status) tags.push('status:' + tagName(d.status));
      const first = await /** @type {any} */ (this).chapters({ id, cursor: { manga: d.number, page: 1 } });
      return {
        id, title, altTitle: names[0], altTitles: names.length ? names : undefined, thumb: picture(d.thumb), cover: picture(d.cover), url: SITE + '/manga/' + id + '/', kind: 'series',
        tags: [...new Set(tags)], description: clean(d.about) || undefined, chapters: first.chapters, ...(first.next ? { moreChapters: first.next } : {}),
      };
    },

    async chapters({ cursor }) {
      const at = /** @type {{ manga: string, page: number }} */ (cursor);
      const d = await (await get('/wp-json/initmanga/v1/chapters', { manga_id: at.manga, paged: at.page, per_page: 50 })).json();
      const chapters = (d.items || []).map((/** @type {any} */ x) => {
        const name = 'Chapter ' + x.number + (clean(x.title) ? ': ' + textOf(x.title) : '');
        const locked = x.lock_type && x.lock_type !== 'none' && !x.is_purchased;
        return {
          id: x.slug, title: (locked ? 'Locked: ' : '') + name, number: Number.isFinite(Number(x.number)) ? Number(x.number) : undefined,
          posted: String(x.created_at || '').slice(0, 10) || undefined, language: c.languages[0],
        };
      }).reverse();
      return { chapters, next: at.page < Number(d.total_pages) ? { manga: at.manga, page: at.page + 1 } : null };
    },

    async pages(req) {
      if (!req.chapter) throw host.error('site', 'Pick a chapter of this series.');
      const r = await get('/manga/' + encodeURIComponent(req.id) + '/' + encodeURIComponent(req.chapter) + '/');
      const urls = (await r.select('#chapter-content img', { src: '@src', data: '@data-original-src' })).map((i) => picture(i.data || (/^data:/.test(String(i.src)) ? '' : i.src))).filter((i) => !!i);
      if (!urls.length) throw host.error('site', c.name + ' has no pages for this chapter, or keeps it for members.');
      return urls;
    },

    async suggest(text) {
      const t = tagName(text);
      return (await genres()).filter((g) => tagName(g.name).includes(t)).map((g) => ({ tag: 'genre:' + tagName(g.name) }));
    },

    tests: {
      async 'the latest list has covers, and a series opens with chapters and pages'() {
        const r = await this.search(query({ feed: 'updated' }), null);
        if (r.items.length < 10) throw new Error('only ' + r.items.length + ' listed');
        await opensOne(this, r.items, 'last');
      },
    },
  };
}

var extension = initmanga({"file": "mgread", "id": "io.mgread", "name": "MgRead", "site": "https://mgread.io", "languages": ["en"], "icon": "data:image/webp;base64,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", "version": "1.0.0"});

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
// ComicK (comick.live): the JSON API its own pages use, and the JSON inside its series and chapter
// pages. Its search can be behind a Cloudflare check; its lists aren't.

// Raised when this file changes in a way users should get: every site's version is
// 1.<COMICK_REVISION>.<its own rev>.
const COMICK_REVISION = 0;

/** @param {string[][]} pairs */
const comickOptions = (pairs) => pairs.map(([value, label]) => ({ value, label }));

/**
 * @typedef {object} ComicKSite
 * @property {string} file
 * @property {string} id
 * @property {string} name
 * @property {string} site  https://host, no trailing slash
 * @property {string[]} languages
 * @property {number} [rev]
 * @property {string} [icon]  a file in icons/, built in by tool/themes.py
 * @property {string} [about]
 */

/** @param {ComicKSite} c @returns {Hon.Extension<string | number>} */
function comick(c) {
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
  const pathOf = (id) => '/comic/' + encodeURIComponent(id);

  /** @returns {Promise<{ genres: Array<{ name: string, slug: string, group: string }>, tags: Array<{ name: string, slug: string }> }>} */
  async function metadata() {
    /** @type {{ genres: Array<{ name: string, slug: string, group: string }>, tags: Array<{ name: string, slug: string }> } | null} */
    const kept = await host.cache.get('metadata');
    if (kept) return kept;
    const d = await (await get('/api/metadata')).json();
    const out = {
      genres: (d.genres || []).map((/** @type {any} */ g) => ({ name: tagName(g.name), slug: g.slug, group: tagName(g.group) })),
      tags: (d.tags || []).map((/** @type {any} */ t) => ({ name: tagName(t.name), slug: t.slug })),
    };
    await host.cache.set('metadata', out, 86400);
    return out;
  }

  /** The JSON a page keeps in one of its scripts. @param {string} path @param {string} name */
  async function inside(path, name) {
    const r = await get(path);
    const json = (await r.select('script#' + name))[0]?.text;
    if (!json) throw gone();
    return JSON.parse(json);
  }

  /** @param {any} x @returns {Hon.Item} */
  const itemOf = (x) => ({
    id: x.slug, title: clean(x.title), url: SITE + pathOf(x.slug), kind: 'series', thumb: picture(x.default_thumbnail), posted: x.created_at || undefined,
    tags: [...(x.genres || []).filter((/** @type {any} */ g) => g.slug).map((/** @type {any} */ g) => 'genre:' + tagName(g.name || g.slug.replace(/-/g, ' '))), ...(x.content_rating ? ['rating:' + tagName(x.content_rating)] : [])],
  });

  return {
    manifest: {
      id: c.id,
      name: c.name,
      version: '1.' + COMICK_REVISION + '.' + (c.rev || 0),
      support: 'https://github.com/mtgims/hon-extensions',
      api: 1,
      description: (c.about || 'Manga, manhwa and manhua in many languages') + ' from ' + BARE,
      icon: c.icon,
      site: SITE + '/',
      languages: c.languages,
      hosts: [BARE],
      rateLimits: [{ host: BARE, requests: 3, seconds: 1 }],
      links: [{ match: '^https?://(?:www\\.)?' + BARE.replace(/\./g, '\\.') + '/comic/([^/?#]+)', id: '$1' }],
      requires: ['chapterPages'],
      sorts: [
        { key: 'uploaded', label: 'Latest update' },
        { key: 'created_at', label: 'Recently added' },
        { key: 'user_follow_count', label: 'Most followed' },
        { key: 'rating', label: 'Rating' },
      ],
      feeds: [
        { key: 'latest', label: 'Latest updates' },
        { key: 'follow7', label: 'Most followed this week' },
        { key: 'follow30', label: 'Most followed this month' },
      ],
      filters: [
        { key: 'country', type: 'multiselect', label: 'Type', default: [], options: comickOptions([['jp', 'Manga'], ['kr', 'Manhwa'], ['cn', 'Manhua'], ['others', 'Others']]) },
        { key: 'demographic', type: 'multiselect', label: 'Demographic', default: [], options: comickOptions([['1', 'Shounen'], ['4', 'Shoujo'], ['3', 'Seinen'], ['2', 'Josei'], ['0', 'None']]) },
        { key: 'status', type: 'select', label: 'Status', default: '', options: comickOptions([['', 'Any'], ['1', 'Ongoing'], ['2', 'Completed'], ['3', 'Cancelled'], ['4', 'Hiatus']]) },
        { key: 'rating', type: 'select', label: 'Content rating', default: '', options: comickOptions([['', 'Any'], ['safe', 'Safe'], ['suggestive', 'Suggestive'], ['erotica', 'Erotica']]) },
        { key: 'minimum', type: 'number', label: 'At least this many chapters' },
        { key: 'from', type: 'number', label: 'From year' },
        { key: 'to', type: 'number', label: 'To year' },
      ],
      capabilities: ['suggest'],
    },

    async search(q, cursor) {
      const f = q.filters;
      const text = q.text.trim();
      /** @param {unknown} v @returns {string[]} */
      const many = (v) => (Array.isArray(v) ? v.map(String) : []);
      const asked = text || q.include.length || q.exclude.length || q.sort || many(f.country).length || many(f.demographic).length || f.status || f.rating || f.minimum || f.from || f.to;
      if (q.feed.startsWith('follow')) {
        const d = await (await get('/api/comics/top', { day: Number(q.feed.slice(6)), type: 'follow' })).json();
        return { items: (d.data || []).map(itemOf) };
      }
      /** @type {Map<string, Hon.Item>} */
      const items = new Map();
      if (q.feed === 'latest' || !asked) {
        const d = await (await get('/api/chapters/latest', cursor ? { cursor } : {})).json();
        for (const x of d.data || []) if (!items.has(x.slug)) items.set(x.slug, itemOf(x));
        return { items: [...items.values()], next: d.next_cursor || null };
      }
      /** @type {Record<string, string | number | string[]>} */
      const p = { type: 'comic', order_by: q.sort || (text ? 'user_follow_count' : 'uploaded'), order_direction: 'desc' };
      if (text) p.q = text;
      /** @type {Record<string, string[]>} */
      const lists = { 'genres[]': [], 'excludes[]': [], 'tags[]': [], 'excluded_tags[]': [], 'country[]': many(f.country), 'demographic[]': many(f.demographic) };
      for (const [list, out] of /** @type {Array<[string[], boolean]>} */ ([[q.include, false], [q.exclude, true]])) {
        for (const t of list) {
          const at = t.indexOf(':'), ns = at < 0 ? 'genre' : t.slice(0, at), name = tagName(at < 0 ? t : t.slice(at + 1));
          const { genres, tags } = await metadata();
          const g = ns !== 'tag' && genres.find((x) => x.name === name || x.slug === slugify(name));
          const tag = !g && ['tag', 'genre'].includes(ns) && tags.find((x) => x.name === name || x.slug === slugify(name));
          if (g) lists[out ? 'excludes[]' : 'genres[]'].push(g.slug);
          else if (tag) lists[out ? 'excluded_tags[]' : 'tags[]'].push(tag.slug);
          else throw host.error('site', c.name + ' has no genre or tag "' + t + '".');
        }
      }
      for (const [k, v] of Object.entries(lists)) if (v.length) p[k] = v;
      if (f.status) p.status = String(f.status);
      if (f.rating) p.content_rating = String(f.rating);
      for (const k of ['minimum', 'from', 'to']) if (Number(f[k]) > 0) p[k] = Number(f[k]);
      if (cursor) p.cursor = cursor;
      const d = await (await get('/api/search', p)).json();
      for (const x of d.data || []) if (x.slug) items.set(x.slug, itemOf(x));
      return { items: [...items.values()], next: d.next_cursor || null };
    },

    async item(id) {
      const [d, first] = await Promise.all([inside(pathOf(id), 'comic-data'), /** @type {any} */ (this).chapters({ id, cursor: 1 })]);
      const names = [...new Set(Object.values(d.md_titles || {}).map((/** @type {any} */ t) => clean(t.title)))].filter((n) => n && n !== clean(d.title));
      const tags = [];
      for (const { md_genres: g } of d.md_comic_md_genres || []) if (g?.name) tags.push(({ Theme: 'theme:', Format: 'format:', Content: 'content:' }[/** @type {'Theme'} */ (g.group)] || 'genre:') + tagName(g.name));
      for (const [ns, list] of [['author', d.authors], ['artist', d.artists]]) for (const a of list || []) if (a?.name || a?.title) tags.push(ns + ':' + tagName(a.name || a.title));
      const type = { jp: 'manga', kr: 'manhwa', cn: 'manhua' }[/** @type {'jp'} */ (d.country)];
      if (type) tags.push('type:' + type);
      if (d.demographic_name) tags.push('demographic:' + tagName(d.demographic_name));
      if (d.content_rating) tags.push('rating:' + tagName(d.content_rating));
      const status = { 1: 'ongoing', 2: 'completed', 3: 'cancelled', 4: 'hiatus' }[/** @type {1} */ (d.status)];
      if (status) tags.push('status:' + status);
      return {
        id, title: clean(d.title), altTitle: names[0], altTitles: names.length ? names : undefined, thumb: picture(d.default_thumbnail), url: SITE + pathOf(id), kind: 'series', tags: [...new Set(tags)],
        rating: Number(d.bayesian_rating) > 0 ? Number(d.bayesian_rating) / 2 : undefined, favorites: d.user_follow_count || undefined, description: textOf(d.parsed || d.desc) || undefined,
        chapters: first.chapters, ...(first.next ? { moreChapters: first.next } : {}),
      };
    },

    async chapters({ id, cursor }) {
      const page = Number(cursor) || 1;
      const d = await (await get('/api/comics/' + encodeURIComponent(id) + '/chapter-list', { page })).json();
      const chapters = (d.data || []).map((/** @type {any} */ x) => ({
        // Its address takes all three: hid, number and language.
        id: [x.hid, 'chapter', x.chap ?? '0', x.lang].join('-'),
        title: (x.vol ? 'Vol. ' + x.vol + ' ' : '') + (x.chap ? 'Chapter ' + x.chap : '') + (clean(x.title) ? (x.chap ? ': ' : '') + clean(x.title) : ''),
        number: x.chap != null && Number.isFinite(Number(x.chap)) ? Number(x.chap) : undefined,
        posted: x.publish_at || x.created_at || undefined,
        language: x.lang || undefined,
        groups: (x.group_name || []).map(clean).filter(Boolean),
      })).reverse();
      return { chapters, next: page < Number(d.pagination?.last_page) ? page + 1 : null };
    },

    async pages(req) {
      if (!req.chapter) throw host.error('site', 'Pick a chapter of this series.');
      const d = await inside(pathOf(req.id) + '/' + encodeURIComponent(req.chapter), 'sv-data');
      const urls = (d.chapter?.images || []).map((/** @type {any} */ i) => picture(i.url)).filter(Boolean);
      if (!urls.length) throw host.error('site', c.name + ' has no pages for this chapter.');
      return urls;
    },

    async suggest(text) {
      const t = tagName(text);
      const { genres, tags } = await metadata();
      return [...genres.filter((g) => g.name.includes(t)).map((g) => ({ tag: 'genre:' + g.name })), ...tags.filter((g) => g.name.startsWith(t)).map((g) => ({ tag: 'tag:' + g.name }))].slice(0, 20);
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

var extension = comick({"file": "comick", "id": "live.comick", "name": "ComicK", "site": "https://comick.live", "languages": ["en", "es", "pt", "fr", "ru", "id", "vi", "tr", "it", "de", "pl", "ar", "th", "zh", "ja", "ko"], "icon": "data:image/webp;base64,UklGRiQEAABXRUJQVlA4WAoAAAAQAAAAHwAAHwAAQUxQSDcBAAABkGNr27FXT2yjslGysu0ROOnMAThdBpCVmp3tHNu2+ZvfffB93/P+M4iICSC++87PanLoqIQHDvHUAy/E5Mw9//b6qKbfBByL8Jj/LQHATwnAzTYP3r4F8v/9/jXDKtWC+TSAsweu2bJW4qTqGQvAjypVX0XAvBqv5CQGttvOCt0aMfiRLef0A4KtA3KRDiv4LupXnVyLXtRnT5nw9xCsaSLZc5uoFZI/1giw2gFpVMGl5sT4iwPAuOCmQESxRpbhXSkpZyTRjIG1GUrKIS9TIjTg3iS1Nd0+tywcaVwVed62gKtJUddmBlc3RupDt402NZIEQwyDKGzo+hcANsCwe8OMX/6s/wcWrxpgG6LvwDPiph0RBR3SLeCTh5cRUj/ruJmoqJsMwBhR65tZJ1Y6yfbod92JDwBWUDggxgIAAFAPAJ0BKiAAIAA+SRyLRCKhoRgGACgEhLEATpmaH8Ba+jVXJdQB6AHlj+x/MJ/o346/tjl63vmZoyUH49ojv9r/LfmBphH9I/vXpQf4Hk7+df8v7gH8f/nf+Y/OX/Dd/L0Sf1Va5nMcXB7XT4JTtCzLfFQodSZnFXsv3bgI0j9RdkAAAP7//gVO7a9xsnxoEYvOlu8uWtZhp6CESd2rwg/sZ5jus++SMg8Kpphyv7Gfy8glUUzjGx/vnRTE7d4n3izPWAOvZz3+ORP8srUwKfpCGZ0NcWffg5IyDS8sBxdkSKu/xap0+d3LiOszyiBbzMumP8sGLb7KHLHDiRkg2f7v+//4iuWsf3/528UyN07lsHqojbjvSdWp/L/g3H0UPhjid6f+ZkzP4LdAXjXR/N8euf7he4/P/9Qm4TqPjOJedGfTNCB0q2JrloNlcXGKvSQAJ1H/8/HcvgngFPjtSOsmu/6WcsMonBtWdJYFAuT3FVr3vfo8x8oKmF3bklScR5lR/HNRfqHmX/pp2st4Dcixq6sH178gXEWqrO3u0w89jouK1w6iR/MOcglP/cf9aJ4du5OuZPCFmDaxj2E/T1PfwDX2Ar/I+RrixwO/3V1P9iHSMChU4yH1q4XPIVqozmg3T2lc/0cr3CJ9pS7ove4yzPT3ELOGVo6yKxH/wpfJ79j0eTZz6rT3hELxdSxaM8kTEhTdNbNMHmM73nAh/g6Rq/zHSePOrbq10l8Ynp707O9KLpscMky5H2X0jzS2iycdem8Y+smbvPjOWe9f+vNqCtqxZ27Way811T+uz+DSWgwdj2PSp+3OjDM+lvNUAuFKUp6ZifPkWLuK/wkfzP55d7Fym/ykRD/x5cO13cIkuAWN52GTJi0K/gxJXd5fyjRiAONux3a12CKSBHpLx+sAdk5FPbnRrDv5KXeU2Y2DbYdwgAAA", "version": "1.0.0"});

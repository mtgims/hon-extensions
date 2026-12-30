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
// Sites on HeanCMS, a scanlation-group engine with a JSON API at api.<site> (/query, /series,
// /chapter/query, /chapter/<series>/<chapter>). Each site is a line in heancms.sites.json. Built
// with what Keiyoushi's HeanCms theme for Mihon (lib-multisrc/heancms) learned about these sites.

// Raised when this file changes in a way users should get: every site's version is
// 1.<HEANCMS_REVISION>.<its own rev>.
const HEANCMS_REVISION = 3;

/**
 * @typedef {object} HeanCmsSite
 * @property {string} file
 * @property {string} id
 * @property {string} name
 * @property {string} site  https://host, no trailing slash
 * @property {string[]} languages
 * @property {boolean} [adult]  everything on the site is
 * @property {number} [rev]
 * @property {string} [icon]  a file in icons/, built in by tool/themes.py
 * @property {string} [about]
 * @property {number} [requests]  API requests a second, default 2
 */

/** @param {HeanCmsSite} c @returns {Hon.Extension<number>} */
function heancms(c) {
  const SITE = c.site.replace(/\/+$/, '');
  const BARE = SITE.replace(/^https?:\/\//, '').replace(/^www\./, '');
  const API = SITE.replace('://', '://api.');
  const PER_PAGE = 20;
  const REF = { Referer: SITE + '/' };
  const seriesUrl = (/** @type {string} */ id) => SITE + '/series/' + id;

  /** @param {string} path @param {ExtensionHost.FetchOptions['query']} [query] */
  async function api(path, query) {
    const r = await host.fetch(API + path, { query, headers: { ...REF, Accept: 'application/json' } });
    if (r.status === 404) throw host.error('notFound', 'Not on ' + c.name + ' (removed, or a wrong link).');
    if (r.status === 429) throw host.error('limit', c.name + ' asks to slow down. Try again in a minute.');
    if (!r.ok) throw host.error('site', c.name + ' answered ' + r.status + '.');
    return r.json();
  }

  /** @returns {Promise<Array<{ id: number, name: string }>>} */
  async function genres() {
    /** @type {Array<{ id: number, name: string }> | null} */
    const kept = await host.cache.get('genres');
    if (kept) return kept;
    const list = ((await api('/tags')) || []).map((/** @type {any} */ x) => ({ id: Number(x.id), name: String(x.name) }));
    await host.cache.set('genres', list, 86400);
    return list;
  }

  /** @param {string | undefined} u */
  const img = (u) => (u ? { url: /^https?:\/\//.test(u) ? u : API + '/' + u.replace(/^\//, ''), headers: REF } : undefined);

  /** @param {any} s @returns {Hon.Item} */
  const card = (s) => ({ id: String(s.series_slug), title: clean(s.title), url: seriesUrl(s.series_slug), kind: 'series', thumb: img(s.thumbnail) });

  const rev = c.rev || 0;

  return {
    manifest: {
      id: c.id,
      name: c.name,
      version: '1.' + HEANCMS_REVISION + '.' + rev,
      support: 'https://github.com/mtgims/hon-extensions',
      api: 1,
      description: (c.about || 'Manhwa') + ' from ' + BARE,
      icon: c.icon,
      site: SITE + '/',
      languages: c.languages,
      ...(c.adult ? { adult: true } : {}),
      hosts: [BARE, 'api.' + BARE, 'media.' + BARE],
      rateLimits: [{ host: 'api.' + BARE, requests: c.requests || 2, seconds: 1 }],
      links: [{ match: '^https?://(?:www\\.)?' + BARE.replace(/\./g, '\\.') + '/series/([^/?#]+)', id: '$1' }],
      sorts: [
        { key: 'latest', label: 'Latest update' },
        { key: 'total_views', label: 'Most viewed' },
        { key: 'created_at', label: 'Newest' },
        { key: 'title', label: 'A–Z' },
      ],
      feeds: [
        { key: 'latest', label: 'Latest updates' },
        { key: 'popular', label: 'Popular' },
      ],
      filters: [
        {
          key: 'status', type: 'select', label: 'Status', default: 'All',
          options: [['All', 'Any'], ['Ongoing', 'Ongoing'], ['Hiatus', 'Hiatus'], ['Dropped', 'Dropped'], ['Completed', 'Completed'], ['Canceled', 'Canceled']].map(([value, label]) => ({ value, label })),
        },
      ],
      capabilities: ['suggest'],
    },

    async search(q, cursor) {
      const page = cursor || 1;
      const orderBy = q.feed === 'popular' ? 'total_views' : q.feed === 'latest' ? 'latest' : q.sort || 'latest';
      /** @type {number[]} */
      const ids = [];
      for (const t of q.include) {
        const at = t.indexOf(':'), ns = at < 0 ? 'genre' : t.slice(0, at), name = tagName(at < 0 ? t : t.slice(at + 1));
        if (ns !== 'genre' && ns !== 'tag') throw host.error('site', c.name + ' searches by genre only, not "' + t + '".');
        const g = (await genres()).find((x) => tagName(x.name) === name);
        if (!g) throw host.error('site', c.name + ' has no genre "' + name + '".');
        ids.push(g.id);
      }
      const d = await api('/query', {
        query_string: q.text.trim(), status: String(q.filters.status || 'All'), order: orderBy === 'title' ? 'asc' : 'desc', orderBy,
        series_type: 'Comic', page, perPage: PER_PAGE, tags_ids: JSON.stringify(ids), adult: 'true',
      });
      const meta = d.meta || {};
      return { items: (d.data || []).map(card), next: Number(meta.current_page) < Number(meta.last_page) ? page + 1 : null, total: Number(meta.total) || undefined };
    },

    async item(id) {
      const s = await api('/series/' + encodeURIComponent(id));
      if (!s?.id) throw host.error('notFound', 'Not on ' + c.name + ' (removed, or a wrong link).');
      const tags = [];
      for (const g of s.tags || []) tags.push('genre:' + tagName(g.name));
      for (const a of String(s.author || '').split(/\s*(?:,|&)\s*/).filter(Boolean)) tags.push('author:' + tagName(a));
      if (s.studio) tags.push('studio:' + tagName(s.studio));
      if (s.status) tags.push('status:' + tagName(s.status));
      const alts = String(s.alternative_names || '').split('|').map((x) => x.trim()).filter((x) => x && x !== s.title);
      /** @type {any[]} */
      const raw = [];
      for (let page = 1; page <= 100; page++) {
        const d = await api('/chapter/query', { page, perPage: 100, series_id: s.id });
        raw.push(...(d.data || []));
        if (!(Number(d.meta?.current_page) < Number(d.meta?.last_page))) break;
      }
      const now = Date.now();
      /** @type {Hon.Chapter[]} */
      const chapters = raw.map((ch) => {
        const name = clean([ch.chapter_name, ch.chapter_title].filter(Boolean).join(' - '));
        const locked = Number(ch.price) > 0 || (ch.created_at && Date.parse(ch.created_at) > now);
        return {
          id: String(ch.chapter_slug),
          title: locked ? (name ? 'Locked: ' + name : 'Locked') : name,
          number: chapterNumber(name, String(ch.chapter_slug)),
          posted: ch.created_at ? String(ch.created_at).slice(0, 10) : undefined,
          language: c.languages[0],
        };
      });
      chapters.reverse();
      readingOrder(chapters);
      return {
        id,
        title: clean(s.title),
        altTitle: alts[0],
        altTitles: alts,
        thumb: img(s.thumbnail),
        url: seriesUrl(id),
        kind: 'series',
        tags: [...new Set(tags)],
        description: [textOf(String(s.description || '').replace(/<\/p>\s*<p[^>]*>/gi, '\n\n')), alts.length ? 'Also known as: ' + alts.join(' · ') : ''].filter(Boolean).join('\n\n') || undefined,
        chapters,
      };
    },

    async pages(req) {
      if (!req.chapter) throw host.error('site', 'Pick a chapter of this series.');
      const d = await api('/chapter/' + encodeURIComponent(req.id) + '/' + encodeURIComponent(req.chapter));
      /** @type {string[]} */
      const images = d.chapter?.chapter_data?.images || [];
      if (!images.length) throw host.error('site', d.paywall ? 'This chapter is locked on ' + c.name + ' (paid, or not out for everyone yet).' : c.name + ' has no pages for this chapter.');
      return images.map((u) => ({ url: /^https?:\/\//.test(u) ? String(u) : API + '/' + String(u).replace(/^\//, ''), headers: REF }));
    },

    async suggest(text) {
      const t = tagName(text);
      return (await genres()).filter((g) => tagName(g.name).includes(t)).slice(0, 20).map((g) => ({ tag: 'genre:' + tagName(g.name) }));
    },

    tests: {
      async 'the latest list has covers, and a series opens with a free chapter'() {
        const r = await this.search(query({ feed: 'latest' }), null);
        if (r.items.length < 5) throw new Error('only ' + r.items.length + ' listed');
        await opensOne(this, r.items, 'last');
      },
    },
  };
}

var theme = { manifest: {"id": "heancms", "name": "HeanCMS", "version": "1.3.0", "fields": []}, extension: heancms };

;var extension = theme.extension({"id":"org.luacomic","name":"Lua Scans","site":"https://luacomic.org","languages":["en"],"icon":"data:image/webp;base64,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","version":"1.3.0"});

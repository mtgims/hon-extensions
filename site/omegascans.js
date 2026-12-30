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

;var extension = theme.extension({"id":"org.omegascans","name":"Omega Scans","site":"https://omegascans.org","languages":["en"],"adult":true,"about":"Adult manhwa","requests":1,"icon":"data:image/webp;base64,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","version":"1.3.0"});

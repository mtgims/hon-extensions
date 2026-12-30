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
// Sites on EZManhwa's engine: a JSON API (/series, /series/search, /series/<slug>/chapters,
// /series/<slug>/chapters/<chapter>). Each site is a line in ezmanhwa.sites.json. Built with what
// Keiyoushi's EZManhwa theme for Mihon (lib-multisrc/ezmanhwa) learned about these sites.

// Raised when this file changes in a way users should get: every site's version is
// 1.<EZMANHWA_REVISION>.<its own rev>.
const EZMANHWA_REVISION = 3;

/**
 * @typedef {object} EZManhwaSite
 * @property {string} file
 * @property {string} id
 * @property {string} name
 * @property {string} site  https://host, no trailing slash
 * @property {string} api  its API, e.g. https://api.<host>/api/v1
 * @property {string[]} languages
 * @property {number} [rev]
 * @property {string} [icon]  a file in icons/, built in by tool/themes.py
 * @property {string} [about]
 */

/** @param {EZManhwaSite} c @returns {Hon.Extension<number>} */
function ezmanhwa(c) {
  const SITE = c.site.replace(/\/+$/, '');
  const BARE = SITE.replace(/^https?:\/\//, '').replace(/^www\./, '');
  const API = c.api.replace(/\/+$/, '');
  const API_HOST = API.replace(/^https?:\/\//, '').replace(/\/.*$/, '');
  const PER_PAGE = 20;
  const REF = { Referer: SITE + '/' };
  const seriesUrl = (/** @type {string} */ id) => SITE + '/series/' + id;

  /** @param {string} path @param {ExtensionHost.FetchOptions['query']} [query] */
  async function api(path, query) {
    const r = await host.fetch(API + path, { query, headers: { ...REF, Accept: 'application/json, text/plain, */*' } });
    if (r.status === 404) throw host.error('notFound', 'Not on ' + c.name + ' (removed, or a wrong link).');
    if (r.status === 429) throw host.error('limit', c.name + ' asks to slow down. Try again in a minute.');
    if (!r.ok) throw host.error('site', c.name + ' answered ' + r.status + '.');
    return r.json();
  }

  /** @param {string | null | undefined} u */
  const img = (u) => (u ? { url: String(u), headers: REF } : undefined);

  const rev = c.rev || 0;

  return {
    manifest: {
      id: c.id,
      name: c.name,
      version: '1.' + EZMANHWA_REVISION + '.' + rev,
      support: 'https://github.com/mtgims/hon-extensions',
      api: 1,
      description: (c.about || 'Manhwa and manhua') + ' from ' + BARE,
      icon: c.icon,
      site: SITE + '/',
      languages: c.languages,
      hosts: [BARE, API_HOST, 'media.' + BARE],
      rateLimits: [{ host: API_HOST, requests: 2, seconds: 1 }],
      links: [{ match: '^https?://(?:www\\.)?' + BARE.replace(/\./g, '\\.') + '/series/([^/?#]+)', id: '$1' }],
      sorts: [
        { key: 'latest', label: 'Latest update' },
        { key: 'popular', label: 'Popular' },
        { key: 'newest', label: 'Newest' },
        { key: 'alphabetical', label: 'A–Z' },
      ],
      feeds: [
        { key: 'latest', label: 'Latest updates' },
        { key: 'popular', label: 'Popular' },
        { key: 'newest', label: 'Recently added' },
      ],
      filters: [
        {
          key: 'status', type: 'select', label: 'Status', default: '',
          options: [['', 'Any'], ['ONGOING', 'Ongoing'], ['COMPLETED', 'Completed'], ['HIATUS', 'Hiatus'], ['DROPPED', 'Dropped']].map(([value, label]) => ({ value, label })),
        },
        {
          key: 'type', type: 'select', label: 'Type', default: '',
          options: [['', 'Any'], ['MANGA', 'Manga'], ['MANHWA', 'Manhwa'], ['MANHUA', 'Manhua']].map(([value, label]) => ({ value, label })),
        },
      ],
    },

    async search(q, cursor) {
      const page = cursor || 1;
      if (q.include.length) throw host.error('site', c.name + ' searches by title, status and type only.');
      const text = q.text.trim();
      /** @type {Record<string, string | number>} */
      const p = { page, perPage: PER_PAGE };
      if (text) p.q = text;
      else {
        p.sort = q.feed || q.sort || 'latest';
        if (q.filters.status) p.status = String(q.filters.status);
        if (q.filters.type) p.type = String(q.filters.type);
      }
      const d = await api(text ? '/series/search' : '/series', p);
      const items = (d.data || []).filter((/** @type {any} */ s) => s.type !== 'NOVEL').map((/** @type {any} */ s) => ({
        id: String(s.slug), title: clean(s.title), url: seriesUrl(s.slug), kind: /** @type {const} */ ('series'), thumb: img(s.cover),
      }));
      return { items, next: page < Number(d.totalPages || 0) ? page + 1 : null };
    },

    async item(id) {
      const s = await api('/series/' + encodeURIComponent(id));
      if (!s?.slug) throw host.error('notFound', 'Not on ' + c.name + ' (removed, or a wrong link).');
      if (s.type === 'NOVEL') throw host.error('site', 'This is a novel: Hon reads pictures only.');
      const tags = [];
      for (const g of s.genres || []) tags.push('genre:' + tagName(g.name));
      for (const a of String(s.author || '').split(/\s*,\s*/).filter(Boolean)) tags.push('author:' + tagName(a));
      for (const a of String(s.artist || '').split(/\s*,\s*/).filter(Boolean)) tags.push('artist:' + tagName(a));
      if (s.type) tags.push('type:' + tagName(s.type));
      if (s.status) tags.push('status:' + tagName(s.status));
      /** @type {any[]} */
      const raw = [];
      for (let page = 1; page <= 100; page++) {
        const d = await api('/series/' + encodeURIComponent(id) + '/chapters', { page, perPage: 100, sort: 'asc' });
        raw.push(...(d.data || []));
        if (page >= Number(d.totalPages || 1)) break;
      }
      /** @type {Hon.Chapter[]} */
      const chapters = raw.map((ch) => {
        const n = Number(ch.number);
        const name = clean([ch.number != null ? 'Chapter ' + ch.number : '', clean(ch.title)].filter(Boolean).join(' - ')) || clean(ch.slug);
        return {
          id: String(ch.slug),
          title: ch.requiresPurchase ? 'Locked: ' + name : name,
          number: ch.number != null && Number.isFinite(n) ? n : undefined,
          posted: ch.createdAt ? String(ch.createdAt).slice(0, 10) : undefined,
          language: c.languages[0],
        };
      });
      readingOrder(chapters);
      const alts = String(s.alternativeTitles || '').split(/\s*[,;|\n]\s*/).filter(Boolean);
      return {
        id,
        title: clean(s.title),
        altTitle: alts[0],
        altTitles: alts,
        thumb: img(s.cover),
        url: seriesUrl(id),
        kind: 'series',
        tags: [...new Set(tags)],
        description: [textOf(String(s.description || '')), alts.length ? 'Also known as: ' + alts.join(' · ') : ''].filter(Boolean).join('\n\n') || undefined,
        chapters,
      };
    },

    async pages(req) {
      if (!req.chapter) throw host.error('site', 'Pick a chapter of this series.');
      const d = await api('/series/' + encodeURIComponent(req.id) + '/chapters/' + encodeURIComponent(req.chapter));
      /** @type {Array<{ url: string }>} */
      const images = d.images || [];
      if (!images.length) throw host.error('site', d.requiresPurchase ? 'This chapter is locked on ' + c.name + ' (paid).' : c.name + ' has no pages for this chapter.');
      // Some series are listed in the order their files were uploaded, `order` counting up all the
      // same: files numbered one by one say the reading order.
      const numbered = images.map((i) => ({ i, n: Number((/\/(\d+)\.\w+$/.exec(String(i.url).split('?')[0]) || [])[1]) })).sort((a, b) => a.n - b.n);
      const whole = numbered[0].n <= 1 && numbered.every((x, at) => x.n === numbered[0].n + at);
      return (whole ? numbered.map((x) => x.i) : images).map((i) => ({ url: String(i.url), headers: REF }));
    },

    tests: {
      async 'the latest list has covers, and a series opens with a free chapter'() {
        const r = await this.search(query({ feed: 'latest' }), null);
        if (r.items.length < 5) throw new Error('only ' + r.items.length + ' listed');
        await opensOne(this, r.items);
      },
    },
  };
}

var theme = { manifest: {"id": "ezmanhwa", "name": "EZManhwa", "version": "1.3.0", "fields": []}, extension: ezmanhwa };

;var extension = theme.extension({"id":"org.magustoon","name":"Magus Manga","site":"https://magustoon.org","api":"https://api.magustoon.org/api/v1","languages":["en"],"rev":1,"icon":"data:image/webp;base64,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","version":"1.3.1"});

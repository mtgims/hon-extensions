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

;var extension = theme.extension({"id":"org.ezmanga","name":"EZmanga","site":"https://ezmanga.org","api":"https://vapi.ezmanga.org/api/v1","languages":["en"],"icon":"data:image/webp;base64,UklGRtwDAABXRUJQVlA4INADAACQFgCdASpgAGAAPlEmkEYjoiGhJlJI0HAKCWMA1AgzbK4wB4ifSA8x/6zdRT0AP2j6wD0APKq/ar4If2i/Zb2ls1L/qvVN6Gv017JZUf8t8wG8Z/iB8FviA5AbItqjl9/87yffQ/++9wb+R/0z/eerv64PRA/TNgAYfl0ZUPgvVS1vpb1umkehfK47aCzB0AP506jWcKai9d4usBRaB7TDTYUQR29ze+pz0Pzf0SOL4eLx/mjlgyEu9pLtigAA/v4198CUKAAAff6lBcRxnBbv6+FaHrG/JQuB7QNP9vgE+JcweFkRkAXzv6v9s2ApvXFktxK4g6p5n7haJdpRexr10kOriQ/6KlBB1HGDjuFcgt6N/4qhVXZMG1wevDNJJEMhN/ejHnPXYP+XyeCpn/U8Yu4Eq3EufFn9Mg64CMDfylEVe8rua0HfOY5N7bSjPXr8avaVaxcSCQgoPwNpxsQW06Y5XmuABIf67JqPvxz8xINnPux/mi8gfXbHdoFft73O8AOW/JWJIjef8L2afz2CCoHLUF85nk0kS9Dl5pC+M1Kq845AbuhxmVOdKVDLar/Ay/IwsL5gkZisc07nhObg5ip8xbYIfU0xatFVYn0lxfQTkZDrT0i6/bfTCfBvpS4G4p+/VRpFoIfTr/zQAcYgVV1G7pFl3kkau6erDukuTEWQvjx+MKyqyktTgNirkzh0HV+uZUalhlSZhqmXJZvx//IPWvk0g8AJgv4zv91sUnGBCOKKO35tqY82H+A/Vi1R/K5+umbBC5fLR0bUt3Pwd5DI+z2Ed0Do0wQJbMjxtD0L/eK+iN5bl1+vcmj4y38APR5kGf/2nMBoU70eDC4KgpP4Ifl9p9tYdH8JPMfdMPmK2/9P3hOU8/89/qQ5rqMBPnrQSRfSDs6IEd1dcmK751UTfP+nWiVgixRuqphmmpyq9hBofyS6yWOD6GH9G7kfWYm0nSkcNVU5vavBKer07kVQOhkwLod/0U7kWexJcQ8WKO6thmd1HhD5Ii1S4kbXU7IhkOh6AN/X66xYTVSRRtgO0YRJYargaxlL1QCJP1goZx64UmqjGw/UzlHA7KgdQFQWLFnRKvpgukT273066Hi9vSyP1wwziA8AG69WM/2C/z3Fc5rz+cTYkSwNX7dYlDZ2sk/dTuoXM1ZCXr5Pec2LUdnzG1qRV4VWdk1v4oZBEhSH5CCvu8SUvF/di6v/e1vUvUbRSzYJryCGOu9NZLviKt++PAskjWsyj2jMcCKogYiR4rwa7G+I/FJ04ccFy5gqomy95xAUXsoAAAAA","version":"1.3.0"});

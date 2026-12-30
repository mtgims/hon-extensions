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
// Flame Comics (flamecomics.xyz), a Next.js site read through its /_next/data/<build>/ JSON:
// browse.json (every series), latest.json, series/<id>.json, series/<token>.json (pages). Images on
// cdn.flamecomics.xyz. Built with what Keiyoushi's Flame Comics extension for Mihon
// (src/en/flamecomics) learned about the site.

// Raised when this file changes in a way users should get: the version is
// 1.<FLAME_REVISION>.<its own rev>.
const FLAME_REVISION = 2;

/**
 * @typedef {object} FlameSite
 * @property {string} file
 * @property {string} id
 * @property {string} name
 * @property {string} site  https://host, no trailing slash
 * @property {string} cdn  https://cdn host
 * @property {string[]} languages
 * @property {number} [rev]
 * @property {string} [icon]
 */

/** @param {FlameSite} c @returns {Hon.Extension<number>} */
function flamecomics(c) {
  const SITE = c.site.replace(/\/+$/, '');
  const BARE = SITE.replace(/^https?:\/\//, '').replace(/^www\./, '');
  const CDN = c.cdn.replace(/\/+$/, '') + '/uploads/images/series/';
  const REF = { Referer: SITE + '/' };
  const PER_PAGE = 30;
  const seriesUrl = (/** @type {string} */ id) => SITE + '/series/' + id;

  /** The site's current build id, which its data URLs carry. @param {boolean} [fresh] */
  async function build(fresh) {
    if (!fresh) {
      const kept = await host.cache.get('build');
      if (typeof kept === 'string') return kept;
    }
    const r = await host.fetch(SITE + '/', { headers: REF });
    if (!r.ok) throw host.error('site', c.name + ' answered ' + r.status + '.');
    const id = /"buildId":"([^"]+)"/.exec(await r.text())?.[1];
    if (!id) throw host.error('site', c.name + ' changed its pages; the extension needs an update.');
    await host.cache.set('build', id, 3600);
    return id;
  }

  /** @param {string} path @param {ExtensionHost.FetchOptions['query']} [query] */
  async function data(path, query) {
    for (let attempt = 0; attempt < 2; attempt++) {
      const r = await host.fetch(SITE + '/_next/data/' + (await build(attempt > 0)) + '/' + path, { query, headers: { ...REF, Accept: 'application/json', 'x-nextjs-data': '1' } });
      // An old build id answers 404: the site was redeployed.
      if (r.status === 404 && attempt === 0) continue;
      if (r.status === 404) throw host.error('notFound', 'Not on ' + c.name + ' (removed, or a wrong link).');
      if (r.status === 429) throw host.error('limit', c.name + ' asks to slow down. Try again in a minute.');
      if (!r.ok) throw host.error('site', c.name + ' answered ' + r.status + '.');
      return (await r.json()).pageProps || {};
    }
    return {};
  }

  /** @param {any} s @returns {Hon.Item} */
  const card = (s) => ({
    id: String(s.series_id), title: clean(s.title), url: seriesUrl(String(s.series_id)), kind: 'series',
    thumb: s.cover ? { url: CDN + s.series_id + '/' + s.cover + '?' + (s.last_edit || ''), headers: REF } : undefined,
  });
  /** @param {string} s */
  const norm = (s) => String(s || '').toLowerCase().replace(/[^a-z0-9 ]/g, '');
  const rev = c.rev || 0;

  return {
    manifest: {
      id: c.id,
      name: c.name,
      version: '1.' + FLAME_REVISION + '.' + rev,
      support: 'https://github.com/mtgims/hon-extensions',
      api: 1,
      description: 'Manhwa and manhua in English from ' + BARE,
      icon: c.icon,
      site: SITE + '/',
      languages: c.languages,
      hosts: [BARE],
      rateLimits: [{ host: BARE, requests: 2, seconds: 1, path: '^/(?!uploads/)' }],
      links: [{ match: '^https?://(?:www\\.)?' + BARE.replace(/\./g, '\\.') + '/series/(\\d+)', id: '$1' }],
      sorts: [
        { key: 'popular', label: 'Popular' },
        { key: 'title', label: 'A–Z' },
        { key: 'new', label: 'Newest' },
      ],
      feeds: [
        { key: 'latest', label: 'Latest updates' },
        { key: 'popular', label: 'Popular' },
      ],
      filters: [
        {
          key: 'status', type: 'select', label: 'Status', default: '',
          options: [['', 'Any'], ['Ongoing', 'Ongoing'], ['Completed', 'Completed'], ['Hiatus', 'Hiatus'], ['Dropped', 'Dropped']].map(([value, label]) => ({ value, label })),
        },
      ],
      capabilities: ['suggest'],
    },

    async search(q, cursor) {
      const page = cursor || 1;
      /** @type {any[]} */
      let all;
      if (q.feed === 'latest' && !q.text.trim() && !q.include.length) all = (await data('latest.json')).allSeries || [];
      else {
        all = (await data('browse.json')).series || [];
        const words = norm(q.text).split(/\s+/).filter(Boolean);
        if (words.length) all = all.filter((s) => {
          const t = norm([s.title, ...(s.altTitles || [])].join(' '));
          return words.every((w) => t.includes(w));
        });
        for (const t of q.include) {
          const at = t.indexOf(':'), name = tagName(at < 0 ? t : t.slice(at + 1));
          all = all.filter((s) => (s.categories || s.tags || []).some((/** @type {string} */ g) => tagName(g) === name));
        }
        for (const t of q.exclude) {
          const at = t.indexOf(':'), name = tagName(at < 0 ? t : t.slice(at + 1));
          all = all.filter((s) => !(s.categories || s.tags || []).some((/** @type {string} */ g) => tagName(g) === name));
        }
        if (q.filters.status) all = all.filter((s) => s.status === q.filters.status);
        const sort = q.feed === 'popular' ? 'popular' : q.sort || 'popular';
        if (sort === 'popular') all.sort((a, b) => (a.popularityRank ?? 1e9) - (b.popularityRank ?? 1e9));
        else if (sort === 'title') all.sort((a, b) => String(a.title).localeCompare(String(b.title)));
        else if (sort === 'new') all.sort((a, b) => (b.time || 0) - (a.time || 0));
      }
      all = all.filter((s) => s.series_id != null && !/novel/i.test(String(s.type || '')));
      const items = all.slice((page - 1) * PER_PAGE, page * PER_PAGE).map(card);
      return { items, next: page * PER_PAGE < all.length ? page + 1 : null };
    },

    async item(id) {
      const d = await data('series/' + id + '.json', { id });
      const s = d.series;
      if (!s?.series_id) throw host.error('notFound', 'Not on ' + c.name + ' (removed, or a wrong link).');
      const tags = [];
      for (const g of s.categories || s.tags || []) tags.push('genre:' + tagName(g));
      for (const a of s.author || []) tags.push('author:' + tagName(a));
      for (const a of s.artist || []) tags.push('artist:' + tagName(a));
      if (s.type) tags.push('type:' + tagName(s.type));
      if (s.status) tags.push('status:' + tagName(s.status));
      /** @type {Hon.Chapter[]} */
      const chapters = (d.chapters || []).map((/** @type {any} */ ch) => {
        const n = Number(ch.chapter);
        const num = Number.isFinite(n) ? String(n) : String(ch.chapter);
        return {
          id: String(ch.token),
          title: 'Chapter ' + num + (clean(ch.title) ? ': ' + clean(ch.title) : ''),
          number: Number.isFinite(n) ? n : undefined,
          posted: ch.release_date ? new Date(ch.release_date * 1000).toISOString().slice(0, 10) : undefined,
          language: c.languages[0],
        };
      });
      chapters.sort((a, b) => (a.number ?? 0) - (b.number ?? 0));
      /** @type {string[]} */
      const alts = Array.isArray(s.altTitles) ? s.altTitles : String(s.altTitles || '').split(/\s*[,;]\s*/).filter(Boolean);
      return {
        ...card(s),
        altTitle: alts[0],
        altTitles: alts,
        category: s.type || undefined,
        tags: [...new Set(tags)],
        description: [textOf(String(s.description || '')), alts.length ? 'Also known as: ' + alts.join(' · ') : ''].filter(Boolean).join('\n\n') || undefined,
        chapters,
      };
    },

    async pages(req) {
      if (!req.chapter) throw host.error('site', 'Pick a chapter of this series.');
      const ch = (await data('series/' + req.id + '/' + req.chapter + '.json', { id: req.id, token: req.chapter })).chapter;
      /** @type {any[]} */
      const images = ch?.images ? Object.values(ch.images) : [];
      if (!images.length) throw host.error('site', c.name + ' has no pages for this chapter.');
      return images.map((i) => ({ url: CDN + ch.series_id + '/' + ch.token + '/' + i.name + '?' + (ch.release_date || ''), headers: REF }));
    },

    async suggest(text) {
      const t = tagName(text);
      const all = (await data('browse.json')).series || [];
      /** @type {Set<string>} */
      const names = new Set();
      for (const s of all) for (const g of s.categories || s.tags || []) names.add(tagName(g));
      return [...names].filter((n) => n.includes(t)).sort().slice(0, 20).map((n) => ({ tag: 'genre:' + n }));
    },

    tests: {
      async 'the latest list has covers, and a series opens with chapters and pages'() {
        const r = await this.search(query({ feed: 'latest' }), null);
        if (r.items.length < 10) throw new Error('only ' + r.items.length + ' listed');
        await opensOne(this, r.items);
      },
    },
  };
}

var extension = flamecomics({"file": "flamecomics", "id": "xyz.flamecomics", "name": "Flame Comics", "site": "https://flamecomics.xyz", "cdn": "https://cdn.flamecomics.xyz", "languages": ["en"], "icon": "data:image/webp;base64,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", "version": "1.2.0"});

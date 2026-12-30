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
// LectorTMO's WordPress copy (lectortmo.vip): lists from admin-ajax's mn_archive_filter (with a
// nonce from /manga/), chapters on the series page, pages in #reader-strip. Built with what
// Keiyoushi's LectorTMO (unoriginal) extension for Mihon (src/es/lectortmounoriginal) learned.

// Raised when this file changes in a way users should get: the version is
// 1.<LECTORTMO_REVISION>.<its own rev>.
const LECTORTMO_REVISION = 1;

/**
 * @typedef {object} LectorTmoSite
 * @property {string} file
 * @property {string} id
 * @property {string} name
 * @property {string} site  https://host, no trailing slash
 * @property {string[]} languages
 * @property {number} [rev]
 * @property {string} [icon]  a file in icons/, built in by tool/themes.py
 */

/** @param {LectorTmoSite} c @returns {Hon.Extension<number>} */
function lectortmo(c) {
  const SITE = c.site.replace(/\/+$/, '');
  const BARE = SITE.replace(/^https?:\/\//, '').replace(/^www\./, '');
  const REF = { Referer: SITE + '/' };
  const seriesUrl = (/** @type {string} */ id) => SITE + '/manga/' + id + '/';
  const STATUS = /** @type {Record<string, string>} */ ({ 'en emisión': 'ongoing', finalizado: 'completed', 'en pausa': 'hiatus', descontinuado: 'cancelled' });

  /** @param {string} url */
  async function get(url) {
    const r = await host.fetch(url, { headers: REF });
    if (r.status === 404) throw host.error('notFound', 'Not on ' + c.name + ' (removed, or a wrong link).');
    if (r.status === 429) throw host.error('limit', c.name + ' asks to slow down. Try again in a minute.');
    if (!r.ok) throw host.error('site', c.name + ' answered ' + r.status + '.');
    return r;
  }

  /** The archive page's nonce and genres. @param {boolean} [fresh] @returns {Promise<{ nonce: string, genres: Array<{ value: string, name: string }> }>} */
  async function archive(fresh) {
    /** @type {any} */
    const kept = fresh ? null : await host.cache.get('archive');
    if (kept) return kept;
    const r = await get(SITE + '/manga/');
    const html = await r.text();
    const nonce = /nonce:\s*"(\w+)"/.exec(html)?.[1] || '';
    const genres = (await r.select('#filter-genre option', { value: '@value', text: '' })).filter((o) => o.value).map((o) => ({ value: decodeURIComponent(String(o.value)), name: clean(o.text) }));
    const out = { nonce, genres };
    await host.cache.set('archive', /** @type {any} */ (out), 3600);
    return out;
  }

  /** @param {string | null | undefined} href */
  const idOf = (href) => /\/manga\/([^/?#]+)/.exec(String(href || ''))?.[1];

  const rev = c.rev || 0;

  return {
    manifest: {
      id: c.id,
      name: c.name,
      version: '1.' + LECTORTMO_REVISION + '.' + rev,
      support: 'https://github.com/mtgims/hon-extensions',
      api: 1,
      description: 'Manga, manhwa and manhua in Spanish from ' + BARE,
      icon: c.icon,
      site: SITE + '/',
      languages: c.languages,
      hosts: [BARE],
      rateLimits: [{ host: BARE, requests: 2, seconds: 1 }],
      links: [{ match: '^https?://(?:www\\.)?' + BARE.replace(/\./g, '\\.') + '/manga/([^/?#]+)', id: '$1' }],
      sorts: [
        { key: 'date', label: 'Newest' },
        { key: 'views', label: 'Most viewed' },
        { key: 'title', label: 'A–Z' },
        { key: 'title-desc', label: 'Z–A' },
      ],
      feeds: [
        { key: 'latest', label: 'Latest' },
        { key: 'popular', label: 'Popular' },
      ],
      filters: [
        {
          key: 'status', type: 'select', label: 'Status', default: '',
          options: [['', 'Any'], ['currently publishing', 'Ongoing'], ['finished', 'Completed'], ['on hiatus', 'Hiatus'], ['not yet published', 'Not out yet'], ['discontinued', 'Discontinued']].map(([value, label]) => ({ value, label })),
        },
      ],
      capabilities: ['suggest'],
    },

    async search(q, cursor) {
      const page = cursor || 1;
      if (q.include.length > 1) throw host.error('site', c.name + ' searches one genre at a time.');
      let genre = '';
      for (const t of q.include) {
        const at = t.indexOf(':'), ns = at < 0 ? 'genre' : t.slice(0, at), name = tagName(at < 0 ? t : t.slice(at + 1));
        if (ns !== 'genre' && ns !== 'tag') throw host.error('site', c.name + ' searches by genre only, not "' + t + '".');
        const g = (await archive()).genres.find((x) => tagName(x.name) === name);
        if (!g) throw host.error('site', c.name + ' has no genre "' + name + '".');
        genre = g.value;
      }
      const form = {
        action: 'mn_archive_filter', paged: String(page), search: q.text.trim(),
        orderby: q.feed === 'popular' ? 'views' : q.feed === 'latest' ? 'date' : q.sort || 'date',
        media_type: '', genre, demographic: '', status: String(q.filters.status || ''),
      };
      let d;
      for (let attempt = 0; attempt < 2; attempt++) {
        const { nonce } = await archive(attempt > 0);
        const r = await host.fetch(SITE + '/wp-admin/admin-ajax.php', { method: 'POST', form: { ...form, nonce }, headers: { Referer: SITE + '/manga/', 'X-Requested-With': 'XMLHttpRequest' } });
        if (r.status === 429) throw host.error('limit', c.name + ' asks to slow down. Try again in a minute.');
        d = r.ok ? await r.json().catch(() => null) : null;
        if (d?.success !== false && d?.data?.html != null) break;
      }
      if (d?.data?.html == null) throw host.error('site', c.name + ' refused the search. Try again in a minute.');
      const html = String(d.data.html);
      const rows = await host.select(html, 'div.manga-card-wrapper > a', { href: '@href', title: 'h3.manga-title', src: '.manga-cover-wrap img@src', data: '.manga-cover-wrap img@data-src' });
      /** @type {Map<string, Hon.Item>} */
      const seen = new Map();
      for (const row of rows) {
        const id = idOf(row.href);
        const src = row.data || row.src;
        if (id && !seen.has(id)) seen.set(id, { id, title: clean(row.title), url: seriesUrl(id), kind: 'series', thumb: src ? { url: String(src), headers: REF } : undefined });
      }
      const more = (await host.select(html, '#manga-pagination a.next')).length > 0;
      return { items: [...seen.values()], next: more ? page + 1 : null };
    },

    async item(id) {
      const url = seriesUrl(id);
      const r = await get(url);
      const [d] = await r.select('html', { title: 'main h1', orig: 'main h1 + p', cover: 'main section img@src', og: 'meta[property="og:image"]@content' });
      const title = clean(d?.title);
      if (!title) throw host.error('notFound', 'Not on ' + c.name + ' (removed, or a wrong link).');
      const tags = [];
      for (const g of await r.select('main a[href*="/manga-genre/"]')) tags.push('genre:' + tagName(g.text));
      const badges = (await r.select('main div.flex.flex-wrap.gap-2.mb-4 > span')).map((s) => clean(s.text));
      for (const b of badges) {
        const st = STATUS[b.toLowerCase()];
        tags.push(st ? 'status:' + st : 'type:' + tagName(b));
      }
      const group = clean((await r.select('a[href*="/grupo/"] p.font-bold'))[0]?.text);
      const syn = (await r.select('[data-syn-full], [data-syn-short]'))[0]?.html || '';
      const rows = await r.select('#mn-chapters-list a.chapter-card', { href: '@href', name: 'span.font-bold', date: 'div:last-child > span' });
      /** @type {Hon.Chapter[]} */
      const chapters = [];
      for (const row of rows) {
        const ch = /\/manga-chapter\/([^/?#]+)/.exec(String(row.href || ''))?.[1];
        if (!ch) continue;
        const name = clean(row.name);
        chapters.push({ id: ch, title: name, number: chapterNumber(name, ch), posted: parseDate(row.date, 'dmy'), language: c.languages[0], groups: group ? [group] : undefined });
      }
      if (chapters.length > 1 && (chapters[0].number ?? 0) > (chapters[chapters.length - 1].number ?? 0)) chapters.reverse();
      readingOrder(chapters);
      const cover = d?.cover || d?.og;
      const orig = clean(d?.orig);
      return {
        id,
        title,
        altTitle: orig || undefined,
        thumb: cover ? { url: String(cover), headers: REF } : undefined,
        url,
        kind: 'series',
        tags: [...new Set(tags)],
        description: textOf(syn.replace(/<\/p>\s*<p[^>]*>/gi, '\n\n')) || undefined,
        chapters,
      };
    },

    async pages(req) {
      if (!req.chapter) throw host.error('site', 'Pick a chapter of this series.');
      const url = SITE + '/manga-chapter/' + req.chapter + '/';
      const r = await get(url);
      const urls = (await r.select('main#reader-strip img, #reader-strip img', { src: '@src', data: '@data-src' })).map((i) => String(i.data || i.src || '')).filter((u) => /^https?:/.test(u));
      if (!urls.length) throw host.error('site', c.name + ' has no pages for this chapter.');
      return urls.map((u) => ({ url: u, headers: { Referer: url } }));
    },

    async suggest(text) {
      const t = tagName(text);
      return (await archive()).genres.filter((g) => tagName(g.name).includes(t)).slice(0, 20).map((g) => ({ tag: 'genre:' + tagName(g.name) }));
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

var extension = lectortmo({"file": "lectortmounoriginal", "id": "vip.lectortmo", "name": "LectorTMO (unoriginal)", "site": "https://lectortmo.vip", "languages": ["es"], "icon": "data:image/webp;base64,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", "version": "1.1.0"});

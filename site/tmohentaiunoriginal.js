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
// TMOHentai's copy (tmohentai.app): galleries from /biblioteca (title, tags by id, content), each
// read at /view_uploads/<id>. Built with what Keiyoushi's TMOHentai (unoriginal) extension for
// Mihon (src/es/tmohentaiunoriginal) learned about the site.

// Raised when this file changes in a way users should get: the version is
// 1.<TMOHENTAI_REVISION>.<its own rev>.
const TMOHENTAI_REVISION = 1;

/**
 * @typedef {object} TmoHentaiSite
 * @property {string} file
 * @property {string} id
 * @property {string} name
 * @property {string} site  https://host, no trailing slash
 * @property {string[]} languages
 * @property {boolean} [adult]  everything on the site is
 * @property {number} [rev]
 * @property {string} [icon]  a file in icons/, built in by tool/themes.py
 */

/** @param {TmoHentaiSite} c @returns {Hon.Extension<number>} */
function tmohentai(c) {
  const SITE = c.site.replace(/\/+$/, '');
  const BARE = SITE.replace(/^https?:\/\//, '').replace(/^www\./, '');
  const REF = { Referer: SITE + '/' };

  /** @param {string} url @param {ExtensionHost.FetchOptions['query']} [query] */
  async function get(url, query) {
    const r = await host.fetch(url, { query, headers: REF });
    if (r.status === 404) throw host.error('notFound', 'Not on ' + c.name + ' (removed, or a wrong link).');
    if (r.status === 429) throw host.error('limit', c.name + ' asks to slow down. Try again in a minute.');
    if (!r.ok) throw host.error('site', c.name + ' answered ' + r.status + '.');
    return r;
  }

  /** The library form's tags, name → id. @returns {Promise<Record<string, string>>} */
  async function tagIds() {
    /** @type {any} */
    const kept = await host.cache.get('tags');
    if (kept) return kept;
    const r = await get(SITE + '/biblioteca');
    /** @type {Record<string, string>} */
    const out = {};
    for (const l of await r.select('label.genre-pill-check', { name: '@data-tag-name', id: 'input@value' })) {
      if (l.name && l.id) out[tagName(String(l.name))] = String(l.id);
    }
    await host.cache.set('tags', /** @type {any} */ (out), 86400);
    return out;
  }

  /** @param {string | null | undefined} href @returns {string | undefined} */
  const idOf = (href) => {
    const m = /\/library\/([^/]+)\/(\d+)(?:\/([^/?#]*))?/.exec(String(href || ''));
    return m ? m[1] + '/' + m[2] + (m[3] ? '/' + m[3] : '') : undefined;
  };
  const numOf = (/** @type {string} */ id) => /(?:^|\/)(\d+)(?:\/|$)/.exec(id)?.[1] || id;

  /** The reader's page images, kept a few minutes so opening a gallery and reading it fetch once. @param {string} id @returns {Promise<string[]>} */
  async function readerPages(id) {
    const key = 'pages:' + numOf(id);
    /** @type {any} */
    const kept = await host.cache.get(key);
    if (kept) return kept;
    const r = await get(SITE + '/view_uploads/' + numOf(id));
    const urls = (await r.select('#reader-wrap .reader-img-wrap img', { src: '@src', data: '@data-src', orig: '@data-original' })).map((i) => String(i.data || i.orig || i.src || '')).filter((u) => /^https?:/.test(u));
    if (urls.length) await host.cache.set(key, urls, 600);
    return urls;
  }

  const rev = c.rev || 0;

  return {
    manifest: {
      id: c.id,
      name: c.name,
      version: '1.' + TMOHENTAI_REVISION + '.' + rev,
      support: 'https://github.com/mtgims/hon-extensions',
      api: 1,
      description: 'Hentai manga and doujinshi in Spanish from ' + BARE,
      icon: c.icon,
      site: SITE + '/',
      languages: c.languages,
      ...(c.adult ? { adult: true } : {}),
      hosts: [BARE, 'storage.' + BARE],
      rateLimits: [{ host: BARE, requests: 1, seconds: 1 }, { host: 'storage.' + BARE, requests: 4, seconds: 1 }],
      links: [{ match: '^https?://(?:www\\.)?' + BARE.replace(/\./g, '\\.') + '/library/([^/?#]+/\\d+(?:/[^/?#]+)?)', id: '$1' }],
      sorts: [
        { key: 'creation', label: 'Newest' },
        { key: 'likes_count', label: 'Popular' },
        { key: 'score', label: 'Top rated' },
        { key: 'alphabetically', label: 'A–Z' },
        { key: 'release_date', label: 'Release date' },
      ],
      feeds: [
        { key: 'latest', label: 'Latest' },
        { key: 'popular', label: 'Popular' },
      ],
      filters: [
        {
          key: 'content', type: 'select', label: 'Content', default: '',
          options: [['', 'Any'], ['yaoi', 'Yaoi'], ['yuri', 'Yuri'], ['futanari', 'Futanari'], ['sole-female', 'Sole female'], ['sole-male', 'Sole male'], ['vanilla', 'Vanilla'], ['ntr', 'NTR'], ['uncensored', 'Uncensored']].map(([value, label]) => ({ value, label })),
        },
      ],
      capabilities: ['suggest'],
    },

    async search(q, cursor) {
      const page = cursor || 1;
      const sort = q.feed === 'popular' ? 'likes_count' : q.feed === 'latest' ? 'creation' : q.sort || 'creation';
      /** @type {string[]} */
      const parts = ['page=' + page, 'order_item=' + sort, 'order_dir=' + (sort === 'alphabetically' ? 'asc' : 'desc')];
      if (q.text.trim()) parts.push('title=' + encodeURIComponent(q.text.trim()));
      if (q.filters.content) parts.push('content=' + encodeURIComponent(String(q.filters.content)));
      if (q.include.length) {
        const ids = await tagIds();
        for (const t of q.include) {
          const at = t.indexOf(':'), ns = at < 0 ? 'tag' : t.slice(0, at), name = tagName(at < 0 ? t : t.slice(at + 1));
          if (ns !== 'tag' && ns !== 'genre') throw host.error('site', c.name + ' searches by tag only, not "' + t + '".');
          if (!ids[name]) throw host.error('site', c.name + ' has no tag "' + name + '".');
          parts.push('tags%5B%5D=' + ids[name]);
        }
      }
      const r = await get(SITE + '/biblioteca?' + parts.join('&'));
      const rows = await r.select('a.manga-card[href*="/library/"]', { href: '@href', title: 'h3.manga-card__title', alt: '@title', src: 'img.manga-card__cover@src' });
      /** @type {Hon.Item[]} */
      const items = [];
      for (const row of rows) {
        const id = idOf(row.href);
        if (!id) continue;
        items.push({ id, title: clean(row.title || row.alt), url: SITE + '/library/' + id, kind: 'gallery', thumb: row.src ? { url: String(row.src), headers: REF } : undefined });
      }
      const more = (await r.select('ul.pagination li.active + li a[href*="page="]')).length > 0;
      return { items, next: more ? page + 1 : null };
    },

    async item(id) {
      const url = SITE + '/library/' + id;
      const r = await get(url);
      const [d] = await r.select('html', { title: 'h1#md-title', cover: 'img#md-cover@src', status: '.md-cover-card__status', syn: '.md-info-row--synopsis .md-info-row__value p' });
      const title = clean(d?.title);
      if (!title) throw host.error('notFound', 'Not on ' + c.name + ' (removed, or a wrong link).');
      const tags = [];
      for (const t of await r.select('#md-tags-list span.label-info')) tags.push('tag:' + tagName(t.text));
      for (const a of await r.select('.md-badge--author')) if (clean(a.text)) tags.push('artist:' + tagName(a.text));
      const st = clean(d?.status).toLowerCase();
      if (/complete/.test(st)) tags.push('status:completed');
      else if (/ongoing/.test(st)) tags.push('status:ongoing');
      const type = /\/library\/([^/]+)\//.exec(url)?.[1];
      const pages = (await readerPages(id)).length;
      return {
        id,
        title,
        thumb: d?.cover ? { url: String(d.cover), headers: REF } : undefined,
        url,
        kind: 'gallery',
        pages: pages || undefined,
        category: type ? type[0].toUpperCase() + type.slice(1) : undefined,
        tags: [...new Set(tags)],
        description: clean(d?.syn) || undefined,
      };
    },

    async pages(req) {
      const urls = await readerPages(req.id);
      if (!urls.length) throw host.error('site', c.name + ' has no pages for this gallery.');
      return urls.map((u) => ({ url: u, headers: { Referer: SITE + '/view_uploads/' + numOf(req.id) } }));
    },

    async suggest(text) {
      const t = tagName(text);
      return Object.keys(await tagIds()).filter((n) => n.includes(t)).slice(0, 20).map((n) => ({ tag: 'tag:' + n }));
    },

    tests: {
      async 'the latest list has covers, and a gallery opens with pages'() {
        const r = await this.search(query({ feed: 'latest' }), null);
        if (r.items.length < 10) throw new Error('only ' + r.items.length + ' listed');
        const item = await this.item(r.items[0].id);
        if (!item.title) throw new Error('no title');
        if (!(await this.pages({ id: item.id, chapter: null, index: 0, attempt: 0, original: false })).length) throw new Error('no pages');
      },
    },
  };
}

var extension = tmohentai({"file": "tmohentaiunoriginal", "id": "app.tmohentai", "name": "TMOHentai (unoriginal)", "site": "https://tmohentai.app", "languages": ["es"], "adult": true, "icon": "data:image/webp;base64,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", "version": "1.1.0"});

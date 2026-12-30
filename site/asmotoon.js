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
// Sites on Keyoapp's second version: series at /<slug>, lists from ?_ajax=search, chapters from
// ?_chapters_html=1. Each site is a line in keyoappv2.sites.json. Built with what Keiyoushi's
// KeyoappV2 for Mihon (lib-multisrc/keyoapp) learned about these sites.

// Raised when this file changes in a way users should get: every site's version is
// 1.<KEYOAPPV2_REVISION>.<its own rev>.
const KEYOAPPV2_REVISION = 2;

/**
 * @typedef {object} KeyoappV2Site
 * @property {string} file
 * @property {string} id
 * @property {string} name
 * @property {string} site  https://host, no trailing slash
 * @property {string[]} languages
 * @property {boolean} [adult]  everything on the site is
 * @property {number} [rev]
 * @property {string} [icon]  a file in icons/, built in by tool/themes.py
 * @property {string} [about]
 */

/** @param {KeyoappV2Site} c @returns {Hon.Extension<number>} */
function keyoappv2(c) {
  const SITE = c.site.replace(/\/+$/, '');
  const BARE = SITE.replace(/^https?:\/\//, '').replace(/^www\./, '');
  const PER_PAGE = 20;
  const REF = { Referer: SITE + '/' };
  const seriesUrl = (/** @type {string} */ id) => SITE + '/' + id;

  /** @param {string} url @param {ExtensionHost.FetchOptions['query']} [query] */
  async function get(url, query) {
    const r = await host.fetch(url, { query, headers: REF });
    if (r.status === 404) throw host.error('notFound', 'Not on ' + c.name + ' (removed, or a wrong link).');
    if (r.status === 429) throw host.error('limit', c.name + ' asks to slow down. Try again in a minute.');
    if (!r.ok) throw host.error('site', c.name + ' answered ' + r.status + '.');
    return r;
  }

  /** @param {string | null | undefined} href */
  const idOf = (href) => /^(?:https?:\/\/[^/]+)?\/([^/?#]+)\/?(?:[?#]|$)/.exec(String(href || ''))?.[1];

  /** @param {string | null | undefined} u */
  const img = (u) => (u ? { url: resolveUrl(String(u), SITE + '/'), headers: REF } : undefined);

  const rev = c.rev || 0;

  return {
    manifest: {
      id: c.id,
      name: c.name,
      version: '1.' + KEYOAPPV2_REVISION + '.' + rev,
      support: 'https://github.com/mtgims/hon-extensions',
      api: 1,
      description: (c.about || 'Manhwa, manhua and manga') + ' from ' + BARE,
      icon: c.icon,
      site: SITE + '/',
      languages: c.languages,
      ...(c.adult ? { adult: true } : {}),
      hosts: [BARE],
      rateLimits: [{ host: BARE, requests: 2, seconds: 1 }],
      links: [{ match: '^https?://(?:www\\.)?' + BARE.replace(/\./g, '\\.') + '/(?!chapter|series|browse|latest)([a-z0-9][a-z0-9-]*)/?(?:[?#]|$)', id: '$1' }],
      feeds: [
        { key: 'latest', label: 'Latest updates' },
        { key: 'popular', label: 'Popular' },
      ],
    },

    async search(q, cursor) {
      const page = cursor || 1;
      if (q.include.length) throw host.error('site', c.name + ' searches by title only here.');
      if (q.feed === 'latest') {
        const r = await get(SITE + '/', { _ajax: 'recent-chapters', page });
        const rows = await r.select('article.ru-card', { href: 'h2.ru-title > a@href', title: 'h2.ru-title > a', src: 'img.ru-cover-img@data-src', src2: 'img.ru-cover-img@src' });
        /** @type {Map<string, Hon.Item>} */
        const seen = new Map();
        for (const row of rows) {
          const id = idOf(row.href);
          if (id && !seen.has(id)) seen.set(id, { id, title: clean(row.title), url: seriesUrl(id), kind: 'series', thumb: img(row.src || row.src2) });
        }
        const more = (await r.select('button[aria-label^=Next]:not([disabled])')).length > 0;
        return { items: [...seen.values()], next: more && seen.size ? page + 1 : null };
      }
      /** @type {Record<string, string | number>} */
      const p = { _ajax: 'search', offset: (page - 1) * PER_PAGE };
      if (q.text.trim()) p.q = q.text.trim();
      else p.sort = 'popular';
      const r = await get(SITE + '/', p);
      const d = await r.json();
      const rows = await host.select(String(d.html || ''), 'a.group[href]', { href: '@href', title: 'h2', src: 'img@data-src', src2: 'img@src' });
      /** @type {Map<string, Hon.Item>} */
      const seen = new Map();
      for (const row of rows) {
        const id = idOf(row.href);
        if (id && !seen.has(id)) seen.set(id, { id, title: clean(row.title), url: seriesUrl(id), kind: 'series', thumb: img(row.src || row.src2) });
      }
      return { items: [...seen.values()], next: d.has_more ? page + 1 : null };
    },

    async item(id) {
      const r = await get(seriesUrl(id));
      const [d] = await r.select('html', { title: 'h1', og: 'meta[property="og:image"]@content', by: 'p.l2-by' });
      const title = clean(d?.title);
      if (!title) throw host.error('notFound', 'Not on ' + c.name + ' (removed, or a wrong link).');
      const tags = [];
      for (const g of await r.select('a[href*="?browse&tag"]')) tags.push('genre:' + tagName(g.text));
      const by = clean(d?.by).replace(/^By\s+/i, '');
      if (by) {
        const [author, ...artists] = by.split(/\s*,\s*/);
        if (author) tags.push('author:' + tagName(author));
        for (const a of artists) tags.push('artist:' + tagName(a));
      }
      const desc = textOf((await r.select('#series-desc'))[0]?.html || '');
      const cj = await (await get(SITE + '/', { _chapters_html: 1, series_slug: id })).json();
      const rows = await host.select(String(cj.rows_html || ''), 'a.chapter-row[href]', { href: '@href', label: '@data-ch-label', locked: '@data-ch-locked', date: '@data-ch-date' });
      /** @type {Hon.Chapter[]} */
      const chapters = [];
      for (const row of rows) {
        const path = String(row.href || '').replace(/^https?:\/\/[^/]+/, '').replace(/^\/|\/$/g, '');
        if (!path) continue;
        const name = clean(row.label);
        const t = Number(row.date);
        chapters.push({
          id: path,
          title: row.locked === '1' ? (name ? 'Locked: ' + name : 'Locked') : name,
          number: chapterNumber(name, path),
          posted: t > 0 ? new Date(t * 1000).toISOString().slice(0, 10) : undefined,
          language: c.languages[0],
        });
      }
      if (chapters.length > 1 && (chapters[0].number ?? 0) > (chapters[chapters.length - 1].number ?? 0)) chapters.reverse();
      readingOrder(chapters);
      return {
        id,
        title,
        thumb: img(d?.og),
        url: seriesUrl(id),
        kind: 'series',
        tags: [...new Set(tags)],
        description: desc || undefined,
        chapters,
      };
    },

    async pages(req) {
      if (!req.chapter) throw host.error('site', 'Pick a chapter of this series.');
      const url = SITE + '/' + req.chapter;
      const r = await get(url);
      const urls = (await r.select('#strip-reader img.reader-page', { src: '@src', data: '@data-src' })).map((i) => String(i.data || i.src || '')).filter((u) => u && !u.startsWith('data:'));
      if (!urls.length) throw host.error('site', 'This chapter is locked on ' + c.name + ', or has no pages.');
      return urls.map((u) => ({ url: resolveUrl(u, url), headers: REF }));
    },

    tests: {
      async 'the popular list has covers, and a series opens with a free chapter'() {
        const r = await this.search(query({ feed: 'popular' }), null);
        if (r.items.length < 5) throw new Error('only ' + r.items.length + ' listed');
        await opensOne(this, r.items);
      },
    },
  };
}

var theme = { manifest: {"id": "keyoappv2", "name": "Keyoapp (new)", "version": "1.2.0", "fields": []}, extension: keyoappv2 };

;var extension = theme.extension({"id":"com.asmotoon","name":"Asmodeus Scans","site":"https://asmotoon.com","languages":["en"],"icon":"data:image/webp;base64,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","version":"1.2.0"});

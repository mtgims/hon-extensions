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

;var extension = theme.extension({"id":"to.mistscans","name":"Mist Scans","site":"https://mistscans.to","languages":["en"],"icon":"data:image/webp;base64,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","version":"1.2.0"});

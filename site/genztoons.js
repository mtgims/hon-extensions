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

;var extension = theme.extension({"id":"net.genztoons","name":"Genz Toons","site":"https://genztoons.net","languages":["en"],"icon":"data:image/webp;base64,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","version":"1.2.0"});

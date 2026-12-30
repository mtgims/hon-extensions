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

;var extension = theme.extension({"id":"net.sirenscans","name":"Siren Scans","site":"https://sirenscans.net","languages":["en"],"icon":"data:image/webp;base64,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","version":"1.2.0"});

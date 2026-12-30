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

;var extension = theme.extension({"id":"net.lunatoons","name":"Luna Toons","site":"https://lunatoons.net","languages":["en"],"adult":true,"about":"Adult manhwa","icon":"data:image/webp;base64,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","version":"1.2.0"});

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

;var extension = theme.extension({"id":"net.timelesstoons","name":"TimelessToons","site":"https://timelesstoons.net","languages":["en"],"icon":"data:image/webp;base64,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","version":"1.2.0"});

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
// DoujinHentai (doujinhentai.net), from its HTML pages: lists at /lista-manga-hentai (by category,
// tag, artist or author as paths), chapters on the series page, pages from the reader's pageUrls.
// Built with what Keiyoushi's DoujinHentai extension for Mihon (src/es/doujinhentai) learned.

// Raised when this file changes in a way users should get: the version is
// 1.<DOUJINHENTAI_REVISION>.<its own rev>.
const DOUJINHENTAI_REVISION = 2;

/**
 * @typedef {object} DoujinHentaiSite
 * @property {string} file
 * @property {string} id
 * @property {string} name
 * @property {string} site  https://host, no trailing slash
 * @property {string[]} languages
 * @property {boolean} [adult]  everything on the site is
 * @property {number} [rev]
 * @property {string} [icon]  a file in icons/, built in by tool/themes.py
 * @property {string[]} [moreHosts]  image hosts
 */

/** @param {DoujinHentaiSite} c @returns {Hon.Extension<number>} */
function doujinhentai(c) {
  const SITE = c.site.replace(/\/+$/, '');
  const BARE = SITE.replace(/^https?:\/\//, '').replace(/^www\./, '');
  const REF = { Referer: SITE + '/' };
  const LIST = SITE + '/lista-manga-hentai';
  const seriesUrl = (/** @type {string} */ id) => SITE + '/manga-hentai/' + id;
  const CATEGORIES = [
    'ahegao', 'anal', 'bikini', 'casadas', 'chica-con-pene', 'cosplay', 'doble-penetracion', 'ecchi', 'embarazada', 'enfermera',
    'escolares', 'full-colo', 'futanari', 'grandes-pechos', 'harem', 'incesto', 'interracial', 'juguetes-sexuales', 'lolicon',
    'maduras', 'mamadas', 'masturbacion', 'milf', 'orgias', 'profesores', 'romance', 'shota', 'sin-censura', 'sirvientas',
    'tentaculos', 'tetonas', 'virgenes', 'yaoi', 'yuri',
  ];

  /** @param {string} url @param {ExtensionHost.FetchOptions['query']} [query] */
  async function get(url, query) {
    const r = await host.fetch(url, { query, headers: REF });
    if (r.status === 404) throw host.error('notFound', 'Not on ' + c.name + ' (removed, or a wrong link).');
    if (r.status === 429) throw host.error('limit', c.name + ' asks to slow down. Try again in a minute.');
    if (!r.ok) throw host.error('site', c.name + ' answered ' + r.status + '.');
    return r;
  }

  /** @param {string | null | undefined} src */
  const thumb = (src) => (src ? { url: String(src), headers: REF } : undefined);
  /** @param {string} name */
  const slug = (name) => slugify(name).replace(/-/g, ' ').trim().replace(/ /g, '%20');
  const rev = c.rev || 0;

  return {
    manifest: {
      id: c.id,
      name: c.name,
      version: '1.' + DOUJINHENTAI_REVISION + '.' + rev,
      support: 'https://github.com/mtgims/hon-extensions',
      api: 1,
      description: 'Hentai manga, doujinshi and comics in Spanish from ' + BARE,
      icon: c.icon,
      site: SITE + '/',
      languages: c.languages,
      ...(c.adult ? { adult: true } : {}),
      hosts: [BARE, ...(c.moreHosts || [])],
      rateLimits: [{ host: BARE, requests: 2, seconds: 1 }],
      links: [{ match: '^https?://(?:www\\.)?' + BARE.replace(/\./g, '\\.') + '/manga-hentai/([^/?#]+)', id: '$1' }],
      sorts: [
        { key: 'last', label: 'Newest' },
        { key: 'views', label: 'Most viewed' },
        { key: 'alphabet', label: 'A–Z' },
      ],
      feeds: [
        { key: 'latest', label: 'Latest' },
        { key: 'popular', label: 'Popular' },
      ],
      filters: [
        {
          key: 'type', type: 'select', label: 'Type', default: '', help: 'Only without text or tags',
          options: [['', 'Any'], ['doujin', 'Doujin'], ['manga', 'Manga'], ['comic', 'Comic']].map(([value, label]) => ({ value, label })),
        },
      ],
      capabilities: ['suggest'],
    },

    async search(q, cursor) {
      const page = cursor || 1;
      const text = q.text.trim();
      if (q.include.length > 1 || (text && q.include.length)) throw host.error('site', c.name + ' searches by title or by one tag at a time.');
      let url = LIST;
      /** @type {Record<string, string | number>} */
      const p = { page };
      if (text) p.search = text;
      else if (q.include.length) {
        const t = q.include[0], at = t.indexOf(':'), ns = at < 0 ? 'category' : t.slice(0, at), name = at < 0 ? t : t.slice(at + 1);
        if (ns === 'category' || ns === 'genre') url = LIST + '/category/' + slugify(name);
        else if (ns === 'tag') url = LIST + '/tag/' + slugify(name);
        else if (ns === 'artist') url = LIST + '/artist/' + slug(name);
        else if (ns === 'author') url = LIST + '/author/' + slug(name);
        else throw host.error('site', c.name + ' searches by category, tag, artist or author, not "' + t + '".');
      } else if (q.filters.type && !q.feed) url = SITE + '/lista-de-' + String(q.filters.type);
      else p.orderby = q.feed === 'popular' ? 'views' : q.feed === 'latest' ? 'last' : q.sort || 'last';
      const r = await get(url, p);
      const rows = await r.select('div.group.bg-white.rounded-2xl a.block', { href: '@href', title: 'h3.font-bold', src: 'img@src', data: 'img@data-src' });
      /** @type {Hon.Item[]} */
      const items = [];
      for (const row of rows) {
        const id = /\/manga-hentai\/([^/?#]+)/.exec(String(row.href || ''))?.[1];
        if (id && row.title) items.push({ id, title: clean(row.title), url: seriesUrl(id), kind: 'series', thumb: thumb(row.src || row.data) });
      }
      const more = (await r.select('a[rel=next]')).length > 0;
      return { items, next: more ? page + 1 : null };
    },

    async item(id) {
      const url = seriesUrl(id);
      const r = await get(url);
      const [d] = await r.select('main#main-content, body', { title: 'h1', prose: 'div.prose', status: 'span[aria-label^="Estado"]', cover: 'figure img@src' });
      const title = clean(d?.title);
      if (!title) throw host.error('notFound', 'Not on ' + c.name + ' (removed, or a wrong link).');
      const tags = [];
      for (const a of await r.select('a[rel=author]')) if (clean(a.text)) tags.push('author:' + tagName(a.text));
      for (const a of await r.select('main a[href*="/lista-manga-hentai/artist/"]')) if (clean(a.text)) tags.push('artist:' + tagName(a.text));
      for (const a of await r.select('a[rel=tag][href*="/category/"]')) tags.push('category:' + tagName(a.text));
      for (const a of await r.select('a[rel=tag][href*="/tag/"]')) {
        const t = clean(a.text).replace(/^#/, '');
        if (t) tags.push('tag:' + tagName(t));
      }
      const st = clean(d?.status).toLowerCase();
      if (/complet/.test(st)) tags.push('status:completed');
      else if (/ongoing|en curso/.test(st)) tags.push('status:ongoing');
      const rows = await r.select('div.flex.items-center.gap-4.p-3.mb-2.border.rounded-lg', { href: 'div.flex-1 a@href', name: 'div.flex-1 a', sub: 'div.flex-1 div.text-sm.font-medium', by: 'div.text-sm.text-right a[href*="/user/"]' });
      /** @type {Hon.Chapter[]} */
      const chapters = [];
      for (const row of rows) {
        const ch = new RegExp('/manga-hentai/' + id.replace(/[.*+?^${}()|[\]\\]/g, '\\$&') + '/([^/?#]+)').exec(String(row.href || ''))?.[1];
        if (!ch) continue;
        const base = clean(row.name).replace(/^Leer\s+/, '');
        const sub = clean(row.sub);
        const name = sub && sub !== base && sub !== title ? base + ': ' + sub : base;
        chapters.push({ id: ch, title: name, number: chapterNumber(base, ch), language: c.languages[0], groups: clean(row.by) ? [clean(row.by)] : undefined });
      }
      if (chapters.length > 1 && (chapters[0].number ?? 0) > (chapters[chapters.length - 1].number ?? 0)) chapters.reverse();
      readingOrder(chapters);
      return {
        id,
        title,
        thumb: thumb(d?.cover),
        url,
        kind: 'series',
        tags: [...new Set(tags)],
        description: clean(d?.prose) || undefined,
        chapters,
      };
    },

    async pages(req) {
      if (!req.chapter) throw host.error('site', 'Pick a chapter of this series.');
      const url = seriesUrl(req.id) + '/' + req.chapter;
      const r = await get(url);
      const html = await r.text();
      const json = /const pageUrls\s*=\s*(\{[^;]+\})/.exec(html)?.[1];
      /** @type {string[]} */
      let urls = [];
      if (json) {
        /** @type {Record<string, string>} */
        const map = JSON.parse(json);
        urls = Object.keys(map).sort((a, b) => Number(a) - Number(b)).map((k) => map[k]);
      }
      if (!urls.length) urls = (await r.select('div#vertical-pages-container div[data-page] img', { src: '@src' })).map((i) => String(i.src || ''));
      urls = urls.filter((u) => /^https?:/.test(u));
      if (!urls.length) throw host.error('site', c.name + ' has no pages for this chapter.');
      return urls.map((u) => ({ url: u, headers: { Referer: url } }));
    },

    async suggest(text) {
      const t = slugify(text);
      return CATEGORIES.filter((x) => x.includes(t)).slice(0, 20).map((x) => ({ tag: 'category:' + tagName(x.replace(/-/g, ' ')) }));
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

var extension = doujinhentai({"file": "doujinhentai", "id": "net.doujinhentai", "name": "DoujinHentai", "site": "https://doujinhentai.net", "languages": ["es"], "adult": true, "moreHosts": ["zx89.site"], "icon": "data:image/webp;base64,UklGRrQDAABXRUJQVlA4WAoAAAAQAAAAHwAAHwAAQUxQSJ8AAAABcGLb1rJ86/8jNol/kX4G4DAJd+uQWSTPRNcvMQp3mIU3y/AScpEeERNARCWDwN4q6Iv0mEdl8TlBjnB6edbJxYN2ezCebc/oj25Qxx5qUkbxJCrtQQVNKJuE0ipQGnYHMXbCXD/hhiGmILBGQmlNKJsH5U+iUmVUrYcabFB7+qMLnktE7PZIotBdv8ZjOpE9LcpR/kTJLLK3CoYiEQEAVlA4IO4CAADQEACdASogACAAPkUYiUQioaEb9AAoBES2AE6ZQjq7zP8QPyAvQ7aQYDbAeYD9dv1m4QD9gOsU9ADpJv2m9gD9S7to/Ac+x4NPbvunzAe9/9y29m8EZA7gKQm1RD+7+fLmlejv997hv6kf6f81viA9inogNcjfNNz0jr2t8M/v+godaZGLeh9+qO4/KWM5gAD+/q+ae13gKEfRgXCFTndOSAlKE4f/R5az52Rj3vZtwSYbaJKsBuNYoGiOimv/yg3ubDl8vIIbf3wN6WfmIV+0tUZB/fz5DMV+XBPlWmKln1P+QsDmOqcftnJcnEu5Nz8UpzC52V7f//41ydnDjP7myJ/jt9IQM4rmm1xeXzY9lqLC/9KP/f91pO7h9QXXF5/+eXNCUdDl57r7/Si7Jzkh2O3DCTsF0beavLs591pbTKqEo8FLRnbw46bKVDNBNutmOXtK5MEGQQsG1vT//yj8alLkAxCihVX8bdDid6puXrYgdQVeK7TP09WKS25pwBM4QNYqbeF6f+9eJC/Mk0YZPrEjUFgDyFDvdzzI2TX5/DWl/zS3kJS1/R/wxYcW3+FsZbc62hZ47fTRhz+lI1eOe7M/H3TMuRaJdp/05WPPg+DwY9jc8m6oFfyWL8XpL/Sfcwg0qHSf2HBv/+VcpjgFZz+qsU0xp4VlTcsnf7xCr1uefHttEOtsTTbcVWvBDIMKlS/agdqrZMMeyh08fFmvzMIuZLfK8IHZIFGpLWM3Dm0/A7JyG5yp3BMg65F5GEqcAU3RuM0jP/bnoaBvWE8anP73TUixkai78gag36J/6If5/ugtSpM3X8Sqyi3jBBxCP9knGNnLgZa9MbszTbmBNYrU6D/jN3p+XXqUjL8mQELrQ/YvMnXpERfknsYdcUyfBPlm11E7aZjHidatZeVZUxSRStCi/6x4sV3AlWN5Fqep6PL3JNO/55LbUqkEAt/Y0Hxe+dNeq8Mkqs4aX9dYRHhwKCYaEInMkPAAAAA=", "version": "1.2.0"});

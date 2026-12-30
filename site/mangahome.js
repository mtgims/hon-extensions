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
// MangaHome (mangahome.com), MangaHere's sister with a catalogue of its own, from its HTML pages:
// /latest and /directory, a search by genres in and out, type, author and year. Newer chapters have
// every picture on the page; older ones give two at a time in a packed script (chapterfun.ashx).

// Raised when this file changes in a way users should get: every site's version is
// 1.<MANGAHOME_REVISION>.<its own rev>.
const MANGAHOME_REVISION = 0;

/**
 * @typedef {object} MangaHomeSite
 * @property {string} file
 * @property {string} id
 * @property {string} name
 * @property {string} site  https://host, no trailing slash
 * @property {string[]} languages
 * @property {string[]} [alsoOn]  extensions with the same series under the same ids
 * @property {number} [rev]
 * @property {string} [icon]  a file in icons/, built in by tool/themes.py
 * @property {string} [about]
 */

const MANGAHOME_GENRES = [
  'Action', 'Adventure', 'Comedy', 'Doujinshi', 'Drama', 'Ecchi', 'Fantasy', 'Harem', 'Historical', 'Horror', 'Josei', 'Mature', 'Mecha', 'Mystery',
  'Psychological', 'Romance', 'Sci-fi', 'Seinen', 'Shoujo', 'Shounen', 'Sports', 'Supernatural', 'Tragedy', 'Yaoi', 'Yuri',
];

/** @param {MangaHomeSite} c @returns {Hon.Extension<number>} */
function mangahome(c) {
  const SITE = c.site.replace(/\/+$/, '');
  const BARE = SITE.replace(/^https?:\/\//, '').replace(/^www\./, '');
  const REF = { Referer: SITE + '/' };
  const gone = () => host.error('notFound', 'Not on ' + c.name + ' (removed, or a wrong link).');

  /** @param {string} path @param {ExtensionHost.FetchOptions['query']} [q] */
  async function get(path, q) {
    const r = await host.fetch(SITE + path, { query: q, headers: REF });
    if (r.status === 404) throw gone();
    if (r.status === 429) throw host.error('limit', c.name + ' asks to slow down. Try again in a minute.');
    if (!r.ok) throw host.error('site', c.name + ' answered ' + r.status + '.');
    return r;
  }

  /** @param {string | null | undefined} src */
  const picture = (src) => (src ? { url: resolveUrl(src, SITE + '/').replace(/^http:/, 'https:'), headers: REF } : undefined);

  /** @param {string} path @param {number} page @param {ExtensionHost.FetchOptions['query']} [q] @returns {Promise<Hon.Page<number>>} */
  async function listed(path, page, q) {
    const r = await get(path, q);
    /** @type {Hon.Item[]} */
    const items = [];
    for (const x of await r.select('ul.manga-list > li', { href: 'a.post-cover@href', title: 'a.post-cover@title', src: 'a.post-cover img@src' })) {
      const id = /\/manga\/([^/?#]+)/.exec(String(x.href || ''))?.[1];
      if (id) items.push({ id, title: clean(x.title), url: SITE + '/manga/' + id, kind: 'series', thumb: picture(x.src) });
    }
    return { items, next: items.length && (await r.select('a.next[href]')).length ? page + 1 : null };
  }

  /** The pictures in a packed answer: one folder, and the files in it. @param {string} script */
  function unpacked(script) {
    const m = /\}\('(.*)',(\d+),\d+,'([^']*)'\.split/.exec(script);
    if (!m) return [];
    const [, code, base, list] = m;
    const words = list.split('|');
    /** @param {string} w */
    const at = (w) => [...w].reduce((n, x) => n * Number(base) + (/\d/.test(x) ? Number(x) : /[a-z]/.test(x) ? x.charCodeAt(0) - 87 : x.charCodeAt(0) - 29), 0);
    const plainCode = code.replace(/\b\w+\b/g, (w) => words[at(w)] || w);
    const folder = /pix\s*=\s*"([^"]+)"/.exec(plainCode)?.[1] || '';
    const files = /pvalue\s*=\s*\[([^\]]*)\]/.exec(plainCode)?.[1] || '';
    return [...files.matchAll(/"([^"]+)"/g)].map((f) => resolveUrl(folder + f[1], SITE + '/'));
  }

  return {
    manifest: {
      id: c.id,
      name: c.name,
      version: '1.' + MANGAHOME_REVISION + '.' + (c.rev || 0),
      support: 'https://github.com/mtgims/hon-extensions',
      api: 1,
      description: (c.about || 'Manga, manhwa and manhua') + ' from ' + BARE,
      icon: c.icon,
      site: SITE + '/',
      languages: c.languages,
      hosts: [BARE],
      alsoOn: c.alsoOn,
      rateLimits: [{ host: BARE, requests: 3, seconds: 1 }],
      links: [{ match: '^https?://(?:www\\.|m\\.)?' + BARE.replace(/\./g, '\\.') + '/manga/([^/?#]+)', id: '$1' }],
      sorts: [
        { key: 'last_chapter_time.za', label: 'Latest update' },
        { key: 'views.az', label: 'Most viewed' },
        { key: 'rating.za', label: 'Best rated' },
        { key: 'name.az', label: 'Name' },
      ],
      feeds: [
        { key: 'latest', label: 'Latest updates' },
        { key: 'popular', label: 'Most viewed' },
      ],
      filters: [
        {
          key: 'type', type: 'select', label: 'Type', default: '',
          options: [['', 'Any'], ['manga', 'Manga'], ['manhwa', 'Manhwa'], ['manhua', 'Manhua']].map(([value, label]) => ({ value, label })),
        },
        {
          key: 'status', type: 'select', label: 'Status', default: '',
          options: [['', 'Any'], ['0', 'Ongoing'], ['1', 'Completed']].map(([value, label]) => ({ value, label })),
        },
        { key: 'year', type: 'number', label: 'Year', default: 0 },
      ],
      capabilities: ['suggest'],
    },

    async search(q, cursor) {
      const page = cursor || 1;
      const at = page > 1 ? '/' + page + '.html' : '';
      const text = q.text.trim();
      const f = q.filters;
      if (q.feed === 'popular') return listed('/directory' + at + '?views.az', page);
      const asked = text || q.include.length || q.exclude.length || f.type || f.status || Number(f.year) > 0;
      if (q.feed === 'latest' || (!asked && !q.sort)) return listed('/latest' + at, page);
      /** @type {Record<string, string | number>} */
      const p = { name: text, page, advopts: 1 };
      /** @type {string[][]} */
      const genres = [[], []];
      for (const [i, list] of [q.include, q.exclude].entries()) {
        for (const t of list) {
          const at = t.indexOf(':'), ns = at < 0 ? 'genre' : t.slice(0, at), name = tagName(at < 0 ? t : t.slice(at + 1));
          const g = MANGAHOME_GENRES.find((x) => tagName(x) === name);
          if ((ns === 'author' || ns === 'artist') && !i && !p[ns]) {
            p[ns + '_method'] = 'cw';
            p[ns] = name;
          } else if ((ns === 'genre' || ns === 'tag') && g) genres[i].push(g.toLowerCase());
          else throw host.error('site', c.name + ' can’t search for "' + (i ? '-' : '') + t + '".');
        }
      }
      // Only the directory and the page of one genre can be sorted.
      if (!text && !p.author && !p.artist && genres[0].length < 2 && !genres[1].length && !f.type && !f.status && !(Number(f.year) > 0)) {
        return listed('/' + (genres[0][0] || 'directory') + at + (q.sort ? '?' + q.sort : ''), page);
      }
      if (genres[0].length) p.ingenres = genres[0].join(',');
      if (genres[1].length) p.exgenres = genres[1].join(',');
      if (f.type) p.type = String(f.type);
      if (f.status) p.is_completed = String(f.status);
      if (Number(f.year) > 0) Object.assign(p, { released_method: 'eq', released: Number(f.year) });
      return listed('/search', page, p);
    },

    async item(id) {
      const r = await get('/manga/' + id);
      // A title it doesn't have leads to a search for its name.
      if (!/\/manga\//.test(r.url)) throw gone();
      const [d] = await r.select('html', { title: '.manga-detail h1', cover: 'img.detail-cover@src', about: '.manga-detailmiddle p.hide' });
      const title = clean(d?.title);
      if (!title) throw gone();
      const tags = (await r.select('.manga-detailmiddle p a')).filter((a) => MANGAHOME_GENRES.some((g) => tagName(g) === tagName(a.text || ''))).map((a) => 'genre:' + tagName(a.text || ''));
      for (const ns of ['author', 'artist']) for (const a of await r.select('.detail-info a[href^="/' + ns + '/"]')) if (clean(a.text)) tags.push(ns + ':' + tagName(a.text || ''));
      const html = await r.text();
      const status = /<span>Status:<\/span>\s*(\w+)/.exec(html)?.[1];
      if (status) tags.push('status:' + tagName(status));
      const names = textOf(/<span>Alternative Name:<\/span>([^<]*)/.exec(html)?.[1] || '').split(/\s*;\s*/).filter((n) => n && n !== title && n !== 'None');
      /** @type {Hon.Chapter[]} */
      const chapters = [];
      for (const x of await r.select('ul.detail-chlist > li', { href: 'a@href', name: 'span.vol', time: 'span.time' })) {
        const ch = /\/manga\/[^/]+\/((?:v[^/]+\/)?c[^/]+)/.exec(String(x.href || ''))?.[1];
        if (!ch) continue;
        const number = Number(/c0*(\d+(?:\.\d+)?)$/.exec(ch)?.[1]);
        const volume = /^v0*(\d+)/.exec(ch)?.[1];
        chapters.push({
          id: ch, title: (volume ? 'Vol. ' + volume + ' ' : '') + 'Chapter ' + (Number.isFinite(number) ? number : ch.replace(/^.*c/, '')) + (clean(x.name) ? ': ' + clean(x.name) : ''),
          number: Number.isFinite(number) ? number : undefined, posted: parseDate(clean(x.time).replace(/^(today|yesterday)\s+/i, '').replace(/,(\d{4})$/, ' $1'), 'mdy'), language: c.languages[0],
        });
      }
      chapters.reverse();
      readingOrder(chapters);
      return {
        id, title, altTitle: names[0], altTitles: names.length ? names : undefined, thumb: picture(d?.cover), url: SITE + '/manga/' + id, kind: 'series',
        tags: [...new Set(tags)], description: clean(d?.about) || undefined, chapters,
      };
    },

    async pages(req) {
      if (!req.chapter) throw host.error('site', 'Pick a chapter of this series.');
      const path = '/manga/' + req.id + '/' + req.chapter;
      const r = await get(path);
      let urls = (await r.select('#viewer img.image', { src: '@src' })).map((i) => resolveUrl(String(i.src), SITE + '/'));
      if (!urls.length) {
        const html = await r.text();
        const cid = /chapter_id\s*=\s*(\d+)/.exec(html)?.[1], total = Number(/imagecount\s*=\s*(\d+)/.exec(html)?.[1]) || 0;
        /** Each answer has the page asked for and the next one. @type {string[]} */
        const found = [];
        const starts = Array.from({ length: Math.ceil(total / 2) }, (_, i) => i * 2 + 1);
        await Promise.all(starts.map(async (page) => {
          const script = await (await host.fetch(SITE + path + '/chapterfun.ashx', { query: { cid: cid || '', page, key: '' }, headers: { Referer: SITE + path + '/', 'X-Requested-With': 'XMLHttpRequest' } })).text();
          unpacked(script).slice(0, 2).forEach((u, i) => (found[page - 1 + i] = u));
        }));
        for (let i = 0; i < total; i++) if (!found[i]) throw host.error('site', c.name + ' gave no picture for page ' + (i + 1) + '.');
        urls = found.slice(0, total);
      }
      if (!urls.length) throw host.error('site', c.name + ' has no pages for this chapter.');
      return urls.map((url) => ({ url, headers: REF }));
    },

    async suggest(text) {
      const t = tagName(text);
      return MANGAHOME_GENRES.map(tagName).filter((g) => g.includes(t)).map((g) => ({ tag: 'genre:' + g }));
    },

    tests: {
      async 'the latest list has covers, and a series opens with chapters and pages'() {
        const r = await this.search(query({ feed: 'latest' }), null);
        if (r.items.length < 10) throw new Error('only ' + r.items.length + ' listed');
        await opensOne(this, r.items, 'last');
      },
    },
  };
}

var extension = mangahome({"file": "mangahome", "id": "com.mangahome", "name": "MangaHome", "site": "https://www.mangahome.com", "languages": ["en"], "alsoOn": ["cc.mangahere", "net.fanfox"], "icon": "data:image/webp;base64,UklGRjoBAABXRUJQVlA4WAoAAAAQAAAADwAADwAAQUxQSOsAAAABgGNt2zHnmeD7/z/WFpzxzAKCjhtInyqVbdvDNlXOGbdYQGrbtp2n+RcREQkABVMbn5/rUwVQKY6zVp0s61rPHAoAEfYkQ5XsiQhg0RPTNFkN1IzWaryL0F6kTHOkENBNczLlUjvTVUS+5gCGT7K0a3rV4OMRV4Syxj2GjBsv0iVHghy20W3jg/T1Iv1wOPP0938z0UZKL6uGUw6j6PfLDBtvjKszXUscBnrrABuXu2a0FyV/U1DZ/8sutFj09EStmUBWdnTcYwNE2NPXVQRUNXV7IwKA4rhq1UmSrvXKoUBVOLP5/bo6owUAAFZQOCAoAAAAcAEAnQEqEAAQAAEAHCWgAnQBoAAA/vFxQAf/aWf/9pZ//2ln+KgAAA==", "version": "1.0.0"});

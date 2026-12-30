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
// Sites on Guya (the cubari/guya.moe reader): every series from /api/get_all_series/, a series
// with its chapters from /api/series/<slug>/, pages under /media/manga/. Each site is a line in
// guya.sites.json.

// Raised when this file changes in a way users should get: every site's version is
// 1.<GUYA_REVISION>.<its own rev>.
const GUYA_REVISION = 1;

/**
 * @typedef {object} GuyaSite
 * @property {string} file
 * @property {string} id
 * @property {string} name
 * @property {string} site  https://host, no trailing slash
 * @property {string[]} languages
 * @property {number} [rev]
 * @property {string} [icon]  a file in icons/, built in by tool/themes.py
 * @property {string} [about]
 */

/** @param {GuyaSite} c @returns {Hon.Extension<number>} */
function guya(c) {
  const SITE = c.site.replace(/\/+$/, '');
  const BARE = SITE.replace(/^https?:\/\//, '').replace(/^www\./, '');
  const PER_PAGE = 30;
  const REF = { Referer: SITE + '/' };
  const seriesUrl = (/** @type {string} */ id) => SITE + '/read/manga/' + id + '/';

  /** @param {string} path */
  async function api(path) {
    const r = await host.fetch(SITE + '/api/' + path, { headers: { ...REF, Accept: 'application/json' } });
    if (r.status === 404) throw host.error('notFound', 'Not on ' + c.name + ' (removed, or a wrong link).');
    if (r.status === 429) throw host.error('limit', c.name + ' asks to slow down. Try again in a minute.');
    if (!r.ok) throw host.error('site', c.name + ' answered ' + r.status + '.');
    return r.json();
  }

  /** @returns {Promise<Array<{ id: string, title: string, cover: string, author: string, artist: string, updated: number }>>} */
  async function all() {
    /** @type {any} */
    const kept = await host.cache.get('all');
    if (kept) return kept;
    const d = await api('get_all_series/');
    const list = Object.entries(d || {}).map(([title, s]) => ({
      id: String(s.slug), title: clean(title), cover: String(s.cover || ''), author: String(s.author || ''), artist: String(s.artist || ''), updated: Number(s.last_updated) || 0,
    }));
    await host.cache.set('all', /** @type {any} */ (list), 600);
    return list;
  }

  /** @param {string} u */
  const img = (u) => (u ? { url: resolveUrl(u, SITE + '/'), headers: REF } : undefined);

  const rev = c.rev || 0;

  return {
    manifest: {
      id: c.id,
      name: c.name,
      version: '1.' + GUYA_REVISION + '.' + rev,
      support: 'https://github.com/mtgims/hon-extensions',
      api: 1,
      description: (c.about || 'Manga') + ' from ' + BARE,
      icon: c.icon,
      site: SITE + '/',
      languages: c.languages,
      hosts: [BARE],
      rateLimits: [{ host: BARE, requests: 2, seconds: 1 }],
      links: [{ match: '^https?://(?:www\\.)?' + BARE.replace(/\./g, '\\.') + '/read/manga/([^/?#]+)', id: '$1' }],
      sorts: [
        { key: 'updated', label: 'Latest update' },
        { key: 'title', label: 'A–Z' },
      ],
      feeds: [{ key: 'latest', label: 'Latest updates' }],
    },

    async search(q, cursor) {
      const page = cursor || 1;
      const text = plain(q.text.trim());
      /** @type {string[]} */
      const who = [];
      for (const t of q.include) {
        const at = t.indexOf(':'), ns = at < 0 ? '' : t.slice(0, at);
        if (ns !== 'author' && ns !== 'artist') throw host.error('site', c.name + ' searches by title, author or artist only.');
        who.push(tagName(t.slice(at + 1)));
      }
      let found = (await all()).filter((s) => (!text || plain(s.title).includes(text)) && who.every((w) => tagName(s.author) === w || tagName(s.artist) === w));
      found = q.sort === 'title' ? found.sort((a, b) => a.title.localeCompare(b.title)) : found.sort((a, b) => b.updated - a.updated);
      const items = found.slice((page - 1) * PER_PAGE, page * PER_PAGE).map((s) => ({ id: s.id, title: s.title, url: seriesUrl(s.id), kind: /** @type {const} */ ('series'), thumb: img(s.cover) }));
      return { items, next: page * PER_PAGE < found.length ? page + 1 : null, total: found.length };
    },

    async item(id) {
      const s = await api('series/' + encodeURIComponent(id) + '/');
      if (!s?.slug) throw host.error('notFound', 'Not on ' + c.name + ' (removed, or a wrong link).');
      /** @type {Record<string, string>} */
      const groups = s.groups || {};
      const tags = [];
      if (s.author) tags.push('author:' + tagName(s.author));
      if (s.artist) tags.push('artist:' + tagName(s.artist));
      /** @type {Hon.Chapter[]} */
      const chapters = [];
      for (const [num, ch] of Object.entries(s.chapters || {})) {
        if (ch.is_public === false) continue;
        for (const g of Object.keys(ch.groups || {})) {
          const n = Number(num);
          const t = Number(ch.release_date?.[g]);
          chapters.push({
            id: num + '/' + g,
            title: clean(ch.title),
            number: Number.isFinite(n) ? n : undefined,
            groups: groups[g] ? [clean(groups[g])] : undefined,
            posted: t > 0 ? new Date(t * 1000).toISOString().slice(0, 10) : undefined,
            language: c.languages[0],
          });
        }
      }
      chapters.sort((a, b) => (a.number ?? 0) - (b.number ?? 0));
      return {
        id,
        title: clean(s.title),
        thumb: img(s.cover),
        url: seriesUrl(id),
        kind: 'series',
        tags: [...new Set(tags)],
        description: textOf(String(s.description || '')) || undefined,
        chapters,
      };
    },

    async pages(req) {
      if (!req.chapter) throw host.error('site', 'Pick a chapter of this series.');
      const at = req.chapter.lastIndexOf('/');
      const num = req.chapter.slice(0, at), g = req.chapter.slice(at + 1);
      const s = await api('series/' + encodeURIComponent(req.id) + '/');
      const ch = s.chapters?.[num];
      /** @type {string[]} */
      const files = ch?.groups?.[g] || [];
      if (!files.length) throw host.error('notFound', 'This chapter is no longer on ' + c.name + '.');
      const base = SITE + '/media/manga/' + s.slug + '/chapters/' + ch.folder + '/' + g + '/';
      return files.map((f) => ({ url: base + f, headers: REF }));
    },

    tests: {
      async 'every series is listed with covers, and one opens with chapters and pages'() {
        const r = await this.search(query({ feed: 'latest' }), null);
        if (r.items.length < 10) throw new Error('only ' + r.items.length + ' listed');
        await opensOne(this, r.items, 'last');
      },
    },
  };
}

var theme = { manifest: {"id": "guya", "name": "Guya", "version": "1.1.0", "fields": []}, extension: guya };

;var extension = theme.extension({"id":"com.hachirumi","name":"Hachirumi","site":"https://hachirumi.com","languages":["en"],"icon":"data:image/webp;base64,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","version":"1.1.0"});

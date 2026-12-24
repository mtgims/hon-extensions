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
// Sites on Keyoapp (the first version, with every series on /series/ and pages from a CDN by
// uid). Each site is a line in keyoapp.sites.json. Built with what Keiyoushi's Keyoapp theme for
// Mihon (lib-multisrc/keyoapp) learned about these sites.

// Raised when this file changes in a way users should get: every site's version is
// 1.<KEYOAPP_REVISION>.<its own rev>.
const KEYOAPP_REVISION = 2;

/**
 * @typedef {object} KeyoappSite
 * @property {string} file
 * @property {string} id
 * @property {string} name
 * @property {string} site  https://host, no trailing slash
 * @property {string[]} languages
 * @property {boolean} [adult]  everything on the site is
 * @property {number} [rev]
 * @property {string} [icon]  a file in icons/, built in by tool/themes.py
 * @property {string} [about]
 * @property {string[]} [moreHosts]
 */

/** @param {KeyoappSite} c @returns {Hon.Extension<number>} */
function keyoapp(c) {
  const SITE = c.site.replace(/\/+$/, '');
  const BARE = SITE.replace(/^https?:\/\//, '').replace(/^www\./, '');
  const PER_PAGE = 30;
  const REF = { Referer: SITE + '/' };
  const seriesUrl = (/** @type {string} */ id) => SITE + '/series/' + id + '/';

  /** @param {string} url */
  async function get(url) {
    const r = await host.fetch(url, { headers: REF });
    if (r.status === 404) throw host.error('notFound', 'Not on ' + c.name + ' (removed, or a wrong link).');
    if (r.status === 429) throw host.error('limit', c.name + ' asks to slow down. Try again in a minute.');
    if (!r.ok) throw host.error('site', c.name + ' answered ' + r.status + '.');
    return r;
  }

  /** "url(https://…)" in a style. @param {string | null | undefined} style */
  const bgUrl = (style) => {
    const u = /url\(['"]?([^'")]+)['"]?\)/.exec(String(style || ''))?.[1];
    return u ? resolveUrl(u, SITE + '/') : undefined;
  };

  /** @param {string | null | undefined} href */
  const idOf = (href) => /\/series\/([^/?#]+)/.exec(String(href || ''))?.[1];

  /**
   * Every series, as /series/ lists them, with what its filters read.
   * @returns {Promise<Array<{ id: string, title: string, names: string, thumb?: string, genres: string[], type: string, status: string }>>}
   */
  async function catalogue() {
    /** @type {any} */
    const kept = await host.cache.get('all');
    if (kept) return kept;
    const r = await get(SITE + '/series/');
    const rows = await r.select('button[tags]', { alt: '@alt', title: '@title', tags: '@tags', type: '@data-type', status: '@data-status', href: 'a@href', bg: '[style*=background-image]@style' });
    const out = [];
    const seen = new Set();
    for (const b of rows) {
      const id = idOf(b.href);
      if (!id || seen.has(id)) continue;
      seen.add(id);
      /** @type {string[]} */
      let genres = [];
      try {
        genres = JSON.parse(String(b.tags || '[]').replace(/___/g, "'")).map((/** @type {any} */ g) => tagName(String(g)));
      } catch (e) {
        // no genres
      }
      out.push({ id, title: clean(b.alt || b.title), names: clean(b.title), thumb: bgUrl(b.bg), genres, type: tagName(b.type || ''), status: tagName(b.status || '') });
    }
    await host.cache.set('all', /** @type {any} */ (out), 600);
    return out;
  }

  /** @param {{ id: string, title: string, thumb?: string }} s @returns {Hon.Item} */
  const card = (s) => ({ id: s.id, title: s.title, url: seriesUrl(s.id), kind: 'series', thumb: s.thumb ? { url: s.thumb, headers: REF } : undefined });

  /** The newest updates, in the site's order. */
  async function latest() {
    const r = await get(SITE + '/latest/');
    const rows = await r.select('div.grid > div.group', { href: 'a@href', title: 'a@title', bg: '[style*=background-image]@style' });
    /** @type {Map<string, Hon.Item>} */
    const seen = new Map();
    for (const row of rows) {
      const id = idOf(row.href);
      if (id && !seen.has(id)) seen.set(id, card({ id, title: clean(row.title), thumb: bgUrl(row.bg) }));
    }
    return [...seen.values()];
  }

  const rev = c.rev || 0;
  const hosts = [BARE, ...(c.moreHosts || [])];

  return {
    manifest: {
      id: c.id,
      name: c.name,
      version: '1.' + KEYOAPP_REVISION + '.' + rev,
      support: 'https://github.com/mtgims/hon-extensions',
      api: 1,
      description: (c.about || 'Manhwa, manhua and manga') + ' from ' + BARE,
      icon: c.icon,
      site: SITE + '/',
      languages: c.languages,
      ...(c.adult ? { adult: true } : {}),
      hosts,
      rateLimits: [{ host: BARE, requests: 2, seconds: 1 }],
      links: [{ match: '^https?://(?:www\\.)?' + BARE.replace(/\./g, '\\.') + '/series/([^/?#]+)', id: '$1' }],
      feeds: [
        { key: 'latest', label: 'Latest updates' },
        { key: 'all', label: 'All series' },
      ],
      filters: [
        {
          key: 'type', type: 'multiselect', label: 'Type', default: [], help: 'None picked = any',
          options: ['manhwa', 'manhua', 'manga', 'mangatoon', 'comic'].map((v) => ({ value: v, label: v[0].toUpperCase() + v.slice(1) })),
        },
        {
          key: 'status', type: 'multiselect', label: 'Status', default: [], help: 'None picked = any',
          options: ['ongoing', 'completed', 'dropped', 'hiatus'].map((v) => ({ value: v, label: v[0].toUpperCase() + v.slice(1) })),
        },
      ],
      capabilities: ['suggest'],
    },

    async search(q, cursor) {
      const page = cursor || 1;
      if (q.feed === 'latest') return page > 1 ? { items: [] } : { items: await latest() };
      const text = plain(q.text.trim());
      const types = Array.isArray(q.filters.type) ? q.filters.type.map(String) : [];
      const statuses = Array.isArray(q.filters.status) ? q.filters.status.map(String) : [];
      /** @type {string[]} */
      const want = [];
      for (const t of q.include) {
        const at = t.indexOf(':'), ns = at < 0 ? 'genre' : t.slice(0, at);
        if (ns !== 'genre' && ns !== 'tag') throw host.error('site', c.name + ' searches by genre only, not "' + t + '".');
        want.push(tagName(at < 0 ? t : t.slice(at + 1)));
      }
      const found = (await catalogue()).filter((s) => (!text || plain(s.names).includes(text))
        && want.every((g) => s.genres.includes(g)) && (!types.length || types.includes(s.type)) && (!statuses.length || statuses.includes(s.status)));
      const items = found.slice((page - 1) * PER_PAGE, page * PER_PAGE).map(card);
      return { items, next: page * PER_PAGE < found.length ? page + 1 : null, total: found.length };
    },

    async item(id) {
      const r = await get(seriesUrl(id));
      const [d] = await r.select('html', { title: 'div.grid > h1, h1', cover: '[style*=--photoURL]@style', og: 'meta[property="og:image"]@content' });
      const title = clean(d?.title);
      if (!title) throw host.error('notFound', 'Not on ' + c.name + ' (removed, or a wrong link).');
      const tags = [];
      for (const g of await r.select('a[href*="genre="]')) tags.push('genre:' + tagName(g.text.replace(/,\s*$/, '')));
      const html = await r.text();
      // "<span>Status</span></div><div …> ongoing </div>"
      /** @param {string} label */
      const fact = (label) => textOf(new RegExp('<span>\\s*' + label + '\\s*</span>\\s*</div>\\s*<div[^>]*>([\\s\\S]*?)</div>', 'i').exec(html)?.[1] || '');
      const status = fact('Status'), type = fact('Type'), author = fact('Author'), artist = fact('Artist');
      if (author && author !== '-') tags.push('author:' + tagName(author));
      if (artist && artist !== '-') tags.push('artist:' + tagName(artist));
      if (type) tags.push('type:' + tagName(type));
      if (status) tags.push('status:' + tagName(status));
      const descHtml = (await r.select('#expand_content'))[0]?.html || '';
      const rows = await r.select('#chapters > a, #chapters > div', { href: '@href', href2: 'a@href', title: '@title', name: '.text-sm', d: '@d', paid: 'img[alt~=Coin]@alt' });
      /** @type {Hon.Chapter[]} */
      const chapters = [];
      for (const row of rows) {
        const href = String(row.href || row.href2 || '');
        const ch = /\/chapter\/([^/?#]+)/.exec(href)?.[1];
        if (!ch) continue;
        const name = clean(row.title || row.name);
        chapters.push({
          id: ch,
          title: (row.paid ? 'Locked: ' : '') + name,
          number: chapterNumber(name, ch),
          posted: parseDate(row.d, 'mdy'),
          language: c.languages[0],
        });
      }
      chapters.reverse();
      const cover = bgUrl(d?.cover) || d?.og || undefined;
      return {
        id,
        title,
        thumb: cover ? { url: cover, headers: REF } : undefined,
        url: seriesUrl(id),
        kind: 'series',
        category: type || undefined,
        tags: [...new Set(tags)],
        description: textOf(descHtml) || undefined,
        chapters,
      };
    },

    async pages(req) {
      if (!req.chapter) throw host.error('site', 'Pick a chapter of this series.');
      const r = await get(SITE + '/chapter/' + req.chapter + '/');
      const html = await r.text();
      const cdn = /realUrl\s*=\s*`([^`]*?)\$\{/.exec(html)?.[1];
      const uids = (await r.select('#pages > img', { uid: '@uid', src: '@src' })).filter((i) => i.uid).map((i) => String(i.uid));
      if (!uids.length) throw host.error('site', 'This chapter is locked on ' + c.name + ', or has no pages.');
      if (!cdn) throw host.error('site', c.name + ' changed where its pages are kept.');
      const base = cdn.replace(/\$\{[^}]*\}/g, '');
      return uids.map((u) => ({ url: resolveUrl(base + u, SITE + '/'), headers: REF }));
    },

    async suggest(text) {
      const t = tagName(text);
      const all = new Set((await catalogue()).flatMap((s) => s.genres));
      return [...all].filter((g) => g.includes(t)).slice(0, 20).map((g) => ({ tag: 'genre:' + g }));
    },

    tests: {
      async 'every series is listed with covers, and one opens with chapters and pages'() {
        const r = await this.search(query({ feed: 'all' }), null);
        if (r.items.length < 3) throw new Error('only ' + r.items.length + ' listed');
        if (!r.items.some((/** @type {Hon.Item} */ i) => i.thumb)) throw new Error('no covers');
        // A new series can be listed before it has chapters: one of the first three must open.
        for (const listed of r.items.slice(0, 3)) {
          const item = await this.item(listed.id);
          const free = (item.chapters || []).find((/** @type {Hon.Chapter} */ ch) => !ch.title.startsWith('Locked'));
          if (!free) continue;
          if (!(await this.pages({ id: item.id, chapter: free.id })).length) throw new Error('no pages');
          return;
        }
        throw new Error('no free chapters');
      },
    },
  };
}

var theme = { manifest: {"id": "keyoapp", "name": "Keyoapp", "version": "1.2.0", "fields": []}, extension: keyoapp };

;var extension = theme.extension({"id":"com.writerscans","name":"Writer Scans","site":"https://writerscans.com","languages":["en"],"icon":"data:image/webp;base64,UklGRjIDAABXRUJQVlA4WAoAAAAQAAAAEwAAEwAAQUxQSNkAAAABgGJr2yLknX+gQXOHpAuA7BZJ7g6NDbgkSB7dpRItORtwp7n+/3wvOsMSImICACgLEeX9U2Pt5cFQFn7aiBx9pJDC0xZ/KAA2sm4ojjZGOw43w6BgI/eNWvir88GDYFiIvqChyw8uwsIwNV0b5iP2juJlFTU0dC98jB6g9kBh3gqNF4fli/9R0kftQcjUAjqebgMCLynuNMeAVn64EnlPBvy2qF3IB7ugFOIOqY38EG04qQAoxK5RKMYI6fT6WBYABd+KbUOSD/MpUBZ+KgU7qaC5Pi8EUBYAAFZQOCAyAgAAcA0AnQEqFAAUAD5RIoxEo6IhFAaoOAUEtgbYAhyrDvE+u/hLyBmxPaX9gMpZ42/zPmr0AHmA/Tf+6byr1oHoAfqr6VX+O/s3wefsp+zPsmmwzZbJmqeffYA/UP/ecA1+qoZabd28WZmOr/6Gdt6V1blq4QAA4n204E7Cp/q+awuAv5hEDZv22Iw372U36mJ7/2AYzH57LBY//ZLZt+14cnO13f/fdvP83HwCZyo9JC5GVvjvNv4mVCpT5n/EBHddj/j/iP/3/1Hwl1qHGR5b3av73SPntBnx/xj9UdhMcchoM1Of+e1buk9PeQPxpLcv/TEOuwAuXRPb5vl2oZ17Ya5/piu/47/hx5McrvIeGDJMrD7DzQ/t+kg21BX0pD+JR/oSd+cAAhRAbgf/024MEAGlgGp491b9+QONwLX069PtDplT7MI5Y9KH6+Nr7k69nZ/L/ks/5/HurL8J9RcqWJmoC5a7kqt7klugHnKbi+9L61QztR1CPbX7/kOFLnvY6vwV9P37wHOMx7rr4gapnJb57140BVm595PP/oUZjljA5Fg9Sj9/WOHYfndex/jUHNtscD6wfvoJLnfY1gH2cVfabVKgVbzea3FyUbN43/nV9f8+IKB/UeZW1ZNr7ZPH+/LPgCGfvmB0vsZCBGp99LqwTGYMJFb/jLwqp+YydlexLfyuS/Br/guiAxU7nXYxILUJM/y34dkOkIflge/iSya/npfahs+smvAaSzB4gAAAAA==","version":"1.2.0"});

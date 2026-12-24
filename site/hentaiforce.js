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
// HentaiForce (hentaiforce.net), from its HTML pages: galleries at /page/N, by tag, artist, parody,
// character, language or category at /<kind>/<slug>[/popular], text search at /search; a gallery's
// pages are base64 JSON in its reader. Built with what Keiyoushi's HentaiForce extension for Mihon
// (src/en/hentaiforce) learned about the site.

// Raised when this file changes in a way users should get: the version is
// 1.<HENTAIFORCE_REVISION>.<its own rev>.
const HENTAIFORCE_REVISION = 1;

/**
 * @typedef {object} HentaiForceSite
 * @property {string} file
 * @property {string} id
 * @property {string} name
 * @property {string} site  https://host, no trailing slash
 * @property {string[]} languages
 * @property {boolean} [adult]  everything on the site is
 * @property {number} [rev]
 * @property {string} [icon]
 */

/** @param {HentaiForceSite} c @returns {Hon.Extension<number>} */
function hentaiforce(c) {
  const SITE = c.site.replace(/\/+$/, '');
  const BARE = SITE.replace(/^https?:\/\//, '').replace(/^www\./, '');
  const REF = { Referer: SITE + '/' };
  const FIELDS = /** @type {Record<string, string>} */ ({ Parodies: 'parody', Characters: 'character', Tags: 'tag', Artists: 'artist', Groups: 'group', Languages: 'language', Category: 'category' });
  const PATHS = ['tag', 'artist', 'parody', 'character', 'language', 'category'];

  /** @param {string} url */
  async function get(url) {
    const r = await host.fetch(url, { headers: REF });
    if (r.status === 404) throw host.error('notFound', 'Not on ' + c.name + ' (removed, or a wrong link).');
    if (r.status === 429) throw host.error('limit', c.name + ' asks to slow down. Try again in a minute.');
    if (!r.ok) throw host.error('site', c.name + ' answered ' + r.status + '.');
    return r;
  }

  /** @param {string | null | undefined} src */
  const thumb = (src) => (src ? { url: String(src).replace('-thumb.', '-cover.'), headers: REF } : undefined);

  /** @param {string} url @param {number} page */
  async function list(url, page) {
    const r = await get(url);
    const rows = await r.select('.listing-galleries-container .gallery', { href: '.gallery-name a@href', title: '.gallery-name a', src: '.gallery-thumb img@data-src', cat: '.gallery-type a' });
    /** @type {Hon.Item[]} */
    const items = [];
    for (const row of rows) {
      const id = /\/view\/(\d+)/.exec(String(row.href || ''))?.[1];
      if (id) items.push({ id, title: clean(row.title), url: SITE + '/view/' + id, kind: 'gallery', category: clean(row.cat) || undefined, thumb: thumb(row.src) });
    }
    return { items, next: (await r.select('.pagination a[rel=next]')).length ? page + 1 : null };
  }

  /** @param {string} id @returns {Promise<string[]>} */
  async function reader(id) {
    const key = 'pages:' + id;
    /** @type {any} */
    const kept = await host.cache.get(key);
    if (kept) return kept;
    const html = await (await get(SITE + '/view/' + id + '/1')).text();
    const b64 = /readerPages\s*=\s*JSON\.parse\(atob\("([^"]+)"/.exec(html)?.[1];
    if (!b64) return [];
    const d = JSON.parse(await host.crypto.encode({ base64: b64 }, 'utf8'));
    /** @type {string[]} */
    const urls = Object.keys(d.pages || {}).sort((a, b) => Number(a) - Number(b)).map((k) => String(d.baseUriImg).replace('%c', d.pages[k].l || '').replace('%s', d.pages[k].f));
    if (urls.length) await host.cache.set(key, urls, 600);
    return urls;
  }

  const rev = c.rev || 0;

  return {
    manifest: {
      id: c.id,
      name: c.name,
      version: '1.' + HENTAIFORCE_REVISION + '.' + rev,
      support: 'https://github.com/mtgims/hon-extensions',
      api: 1,
      description: 'Hentai doujinshi, manga and CG sets from ' + BARE,
      icon: c.icon,
      site: SITE + '/',
      languages: c.languages,
      ...(c.adult ? { adult: true } : {}),
      hosts: [BARE],
      rateLimits: [{ host: BARE, requests: 2, seconds: 1 }],
      links: [{ match: '^https?://(?:www\\.)?' + BARE.replace(/\./g, '\\.') + '/view/(\\d+)', id: '$1' }],
      sorts: [
        { key: '', label: 'Newest' },
        { key: 'popular', label: 'Popular' },
      ],
      feeds: [
        { key: 'latest', label: 'Latest' },
        { key: 'popular', label: 'Popular' },
      ],
      filters: [
        {
          key: 'language', type: 'select', label: 'Language', default: '', help: 'Popular needs one; without it, English',
          options: [['', 'Any'], ['english', 'English'], ['japanese', 'Japanese'], ['chinese', 'Chinese']].map(([value, label]) => ({ value, label })),
        },
      ],
    },

    async search(q, cursor) {
      const page = cursor || 1;
      const text = q.text.trim();
      const popular = q.feed === 'popular' || q.sort === 'popular';
      const suffix = page > 1 ? '?page=' + page : '';
      if (q.include.length > 1 || (text && q.include.length)) throw host.error('site', c.name + ' searches by text or by one tag at a time.');
      if (text) return list(SITE + '/search?q=' + encodeURIComponent(text) + (popular ? '&sort=popular' : '') + (page > 1 ? '&page=' + page : ''), page);
      if (q.include.length) {
        const t = q.include[0], at = t.indexOf(':'), ns = at < 0 ? 'tag' : t.slice(0, at), name = at < 0 ? t : t.slice(at + 1);
        if (!PATHS.includes(ns)) throw host.error('site', c.name + ' lists by tag, artist, parody, character, language or category, not "' + t + '".');
        return list(SITE + '/' + ns + '/' + slugify(name) + (popular ? '/popular' : '') + suffix, page);
      }
      const lang = String(q.filters.language || '') || (popular ? 'english' : '');
      if (lang) return list(SITE + '/language/' + lang + (popular ? '/popular' : '') + suffix, page);
      return list(SITE + '/page/' + page, page);
    },

    async item(id) {
      const url = SITE + '/view/' + id;
      const r = await get(url);
      const [d] = await r.select('html', { title: '#gallery-main-info h1', cover: '#gallery-main-cover img@data-src' });
      const title = clean(d?.title);
      if (!title) throw host.error('notFound', 'Not on ' + c.name + ' (removed, or a wrong link).');
      const tags = [];
      let pages = 0, category;
      for (const row of await r.select('#gallery-main-info .tag-container')) {
        const html = String(row.html || '');
        const label = /^\s*([A-Za-z]+):/.exec(textOf(html))?.[1] || '';
        const ns = FIELDS[label];
        if (ns) {
          for (const a of await host.select(html, 'a.tag-btn')) {
            const name = clean(String(a.html || '').replace(/<span[\s\S]*?<\/span>/g, '').replace(/<[^>]+>/g, ''));
            if (name) tags.push(ns + ':' + tagName(name));
            if (ns === 'category' && name) category = name;
          }
        } else if (label === 'Pages') pages = Number(/\d+/.exec(textOf(html))?.[0]) || 0;
      }
      if (!pages) pages = (await reader(id)).length;
      return { id, title, thumb: thumb(d?.cover), url, kind: 'gallery', pages: pages || undefined, category, tags: [...new Set(tags)] };
    },

    async pages(req) {
      const urls = await reader(req.id);
      if (!urls.length) throw host.error('site', c.name + ' has no pages for this gallery.');
      return urls.map((u) => ({ url: u, headers: { Referer: SITE + '/view/' + req.id + '/1' } }));
    },

    tests: {
      async 'the latest list has covers, and a gallery opens with pages'() {
        const r = await this.search(query({ feed: 'latest' }), null);
        if (r.items.length < 10) throw new Error('only ' + r.items.length + ' listed');
        const item = await this.item(r.items[0].id);
        if (!item.pages) throw new Error('no page count');
        if (!(await this.pages({ id: item.id, chapter: null, index: 0, attempt: 0, original: false })).length) throw new Error('no pages');
      },
    },
  };
}

var extension = hentaiforce({"file": "hentaiforce", "id": "net.hentaiforce", "name": "HentaiForce", "site": "https://hentaiforce.net", "languages": ["en"], "adult": true, "icon": "data:image/webp;base64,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", "version": "1.1.0"});

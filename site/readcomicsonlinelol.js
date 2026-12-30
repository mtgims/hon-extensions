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
// ReadComicsOnline (readcomicsonline.lol), a Next.js site: the whole catalogue is in /comics'
// flight data (filtered here), latest from /api/comics/browse, a comic's issues and an issue's
// pages in their pages' flight data. Built with what Keiyoushi's ReadComicsOnline.lol extension
// for Mihon (src/en/readcomicsonlinelol) learned about the site.

// Raised when this file changes in a way users should get: the version is
// 1.<READCOMICSONLINE_REVISION>.<its own rev>.
const READCOMICSONLINE_REVISION = 1;

/**
 * @typedef {object} ReadComicsOnlineSite
 * @property {string} file
 * @property {string} id
 * @property {string} name
 * @property {string} site  https://host, no trailing slash
 * @property {string[]} languages
 * @property {number} [rev]
 * @property {string} [icon]
 */

/** @param {ReadComicsOnlineSite} c @returns {Hon.Extension<number>} */
function readcomicsonline(c) {
  const SITE = c.site.replace(/\/+$/, '');
  const BARE = SITE.replace(/^https?:\/\//, '').replace(/^www\./, '');
  const REF = { Referer: SITE + '/' };
  const PER_PAGE = 30;
  const comicUrl = (/** @type {string} */ id) => SITE + '/comic/' + id;

  /** @param {string} url @param {ExtensionHost.FetchOptions['query']} [query] */
  async function get(url, query) {
    const r = await host.fetch(url, { query, headers: REF });
    if (r.status === 404) throw host.error('notFound', 'Not on ' + c.name + ' (removed, or a wrong link).');
    if (r.status === 429) throw host.error('limit', c.name + ' asks to slow down. Try again in a minute.');
    if (!r.ok) throw host.error('site', c.name + ' answered ' + r.status + '.');
    return r;
  }

  /** The page's Next.js flight data as one text. @param {string} html */
  function flight(html) {
    let out = '';
    for (const m of html.matchAll(/self\.__next_f\.push\(\[1,("(?:[^"\\]|\\.)*")\]\)/g)) {
      try { out += JSON.parse(m[1]); } catch { /* a broken chunk: skip it */ }
    }
    return out;
  }

  /** The JSON array or object that starts at `from` in a text. @param {string} text @param {number} from */
  function jsonFrom(text, from) {
    const open = text[from], close = open === '[' ? ']' : open === '{' ? '}' : '';
    if (!close) return undefined;
    let depth = 0, inString = false;
    for (let i = from; i < text.length; i++) {
      const ch = text[i];
      if (inString) {
        if (ch === '\\') i++;
        else if (ch === '"') inString = false;
      } else if (ch === '"') inString = true;
      else if (ch === open) depth++;
      else if (ch === close && --depth === 0) {
        try { return JSON.parse(text.slice(from, i + 1)); } catch { return undefined; }
      }
    }
    return undefined;
  }

  /** The list after `"key":[{` in a page's flight data. @param {string} html @param {string} key @returns {any[]} */
  function listIn(html, key) {
    const t = flight(html);
    const at = t.indexOf('"' + key + '":[{');
    const v = at < 0 ? undefined : jsonFrom(t, at + key.length + 3);
    return Array.isArray(v) ? v : [];
  }

  /** @returns {Promise<any[]>} */
  async function catalogue() {
    /** @type {any} */
    const kept = await host.cache.get('catalogue');
    if (kept) return kept;
    const all = listIn(await (await get(SITE + '/comics')).text(), 'comics');
    if (all.length) await host.cache.set('catalogue', all, 1800);
    return all;
  }

  /** @param {any} m @returns {Hon.Item} */
  const card = (m) => ({ id: String(m.slug), title: clean(m.title), url: comicUrl(m.slug), kind: 'series', thumb: m.cover ? { url: String(m.cover), headers: REF } : undefined });
  /** @param {any} m */
  const genresOf = (m) => String(m.genres || '').split(/\s*,\s*/).filter(Boolean).map(tagName);
  const rev = c.rev || 0;

  return {
    manifest: {
      id: c.id,
      name: c.name,
      version: '1.' + READCOMICSONLINE_REVISION + '.' + rev,
      support: 'https://github.com/mtgims/hon-extensions',
      api: 1,
      description: 'Western comics in English from ' + BARE,
      icon: c.icon,
      site: SITE + '/',
      languages: c.languages,
      hosts: [BARE],
      rateLimits: [{ host: BARE, requests: 2, seconds: 1, path: '^/(?!pages/|covers/)' }],
      links: [{ match: '^https?://(?:www\\.)?' + BARE.replace(/\./g, '\\.') + '/comic/([^/?#]+)', id: '$1' }],
      sorts: [
        { key: 'popular', label: 'Popular' },
        { key: 'updated', label: 'Latest update' },
        { key: 'az', label: 'A–Z' },
        { key: 'issues', label: 'Most issues' },
      ],
      feeds: [
        { key: 'latest', label: 'Latest issues' },
        { key: 'popular', label: 'Popular' },
      ],
      filters: [
        {
          key: 'status', type: 'select', label: 'Status', default: '',
          options: [['', 'Any'], ['Ongoing', 'Ongoing'], ['Completed', 'Completed']].map(([value, label]) => ({ value, label })),
        },
        { key: 'publisher', type: 'text', label: 'Publisher', default: '' },
      ],
      capabilities: ['suggest'],
    },

    async search(q, cursor) {
      const page = cursor || 1;
      const text = q.text.trim();
      if (q.feed === 'latest' && !text && !q.include.length && !q.exclude.length) {
        const r = await get(SITE + '/api/comics/browse', { tab: 'latest', offset: (page - 1) * PER_PAGE, limit: PER_PAGE });
        const d = await r.json();
        return { items: (d.comics || []).map(card), next: d.hasMore ? page + 1 : null };
      }
      let all = await catalogue();
      const words = text.toLowerCase().split(/\s+/).filter(Boolean);
      if (words.length) all = all.filter((m) => words.every((w) => String(m.title).toLowerCase().includes(w)));
      /** @param {string} t */
      const nameOf = (t) => tagName(t.indexOf(':') < 0 ? t : t.slice(t.indexOf(':') + 1));
      for (const t of q.include) all = all.filter((m) => genresOf(m).includes(nameOf(t)) || tagName(m.publisher || '') === nameOf(t));
      for (const t of q.exclude) all = all.filter((m) => !genresOf(m).includes(nameOf(t)));
      if (q.filters.status) all = all.filter((m) => m.status === q.filters.status);
      const pub = tagName(String(q.filters.publisher || ''));
      if (pub) all = all.filter((m) => tagName(m.publisher || '').includes(pub));
      const sort = q.feed === 'popular' ? 'popular' : q.sort || 'popular';
      const time = (/** @type {any} */ m) => Date.parse(String(m.lastUpdated || '').replace(/^\$D/, '')) || 0;
      all = all.slice().sort((a, b) => sort === 'az' ? String(a.title).localeCompare(String(b.title))
        : sort === 'updated' ? time(b) - time(a) : sort === 'issues' ? (b.issueCount || 0) - (a.issueCount || 0) : (b.views || 0) - (a.views || 0));
      return { items: all.slice((page - 1) * PER_PAGE, page * PER_PAGE).map(card), next: page * PER_PAGE < all.length ? page + 1 : null };
    },

    async item(id) {
      const url = comicUrl(id);
      const r = await get(url);
      const html = await r.text();
      /** @type {any} */
      let s = {};
      for (const m of html.matchAll(/<script type="application\/ld\+json">([\s\S]*?)<\/script>/g)) {
        try { const j = JSON.parse(m[1]); if (j['@type'] === 'ComicSeries') s = j; } catch { /* not JSON */ }
      }
      const title = clean(s.name);
      if (!title) throw host.error('notFound', 'Not on ' + c.name + ' (removed, or a wrong link).');
      const tags = [];
      for (const g of s.genre || []) tags.push('genre:' + tagName(g));
      for (const a of String(s.author?.name || '').split(/\s*,\s*/).filter(Boolean)) tags.push('author:' + tagName(a));
      for (const a of String(s.illustrator?.name || '').split(/\s*,\s*/).filter(Boolean)) tags.push('artist:' + tagName(a));
      if (s.publisher?.name) tags.push('publisher:' + tagName(s.publisher.name));
      const status = (await catalogue()).find((m) => m.slug === id)?.status;
      if (status) tags.push('status:' + tagName(status));
      /** @type {Hon.Chapter[]} */
      const chapters = listIn(html, 'issues').map((i) => {
        const n = Number(/#\s*(\d+(?:\.\d+)?)/.exec(String(i.title))?.[1] ?? i.slug);
        return {
          id: String(i.slug),
          title: clean(i.title),
          number: Number.isFinite(n) ? n : undefined,
          posted: /^\d{4}-\d{2}-\d{2}/.test(String(i.releaseDate || '')) ? String(i.releaseDate).slice(0, 10) : undefined,
          language: c.languages[0],
        };
      });
      chapters.sort((a, b) => (a.number ?? 0) - (b.number ?? 0));
      return {
        id,
        title,
        thumb: s.image ? { url: String(s.image), headers: REF } : undefined,
        url,
        kind: 'series',
        category: s.publisher?.name || undefined,
        tags: [...new Set(tags)],
        description: clean(s.description) || undefined,
        chapters,
      };
    },

    async pages(req) {
      if (!req.chapter) throw host.error('site', 'Pick an issue of this comic.');
      const pages = listIn(await (await get(comicUrl(req.id) + '/' + req.chapter)).text(), 'pages')
        .filter((p) => /^https?:/.test(String(p.url))).sort((a, b) => (a.pageNumber || 0) - (b.pageNumber || 0));
      if (!pages.length) throw host.error('site', c.name + ' has no pages for this issue.');
      return pages.map((p) => ({ url: String(p.url), headers: REF }));
    },

    async suggest(text) {
      const t = tagName(text);
      /** @type {Set<string>} */
      const names = new Set();
      for (const m of await catalogue()) for (const g of genresOf(m)) names.add(g);
      return [...names].filter((n) => n.includes(t)).sort().slice(0, 20).map((n) => ({ tag: 'genre:' + n }));
    },

    tests: {
      async 'the latest list has covers, and a comic opens with issues and pages'() {
        const r = await this.search(query({ feed: 'latest' }), null);
        if (r.items.length < 10) throw new Error('only ' + r.items.length + ' listed');
        await opensOne(this, r.items);
      },
    },
  };
}

var extension = readcomicsonline({"file": "readcomicsonlinelol", "id": "lol.readcomicsonline", "name": "ReadComicsOnline.lol", "site": "https://readcomicsonline.lol", "languages": ["en"], "icon": "data:image/webp;base64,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", "version": "1.1.0"});

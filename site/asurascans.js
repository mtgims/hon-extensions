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
// Asura Scans (asurascans.com), from its JSON API at api.asurascans.com/api: /series (search, sort,
// filters), /series/<slug>, /series/<slug>/chapters, /series/<slug>/chapters/<number>, /genres.
// Built with what Keiyoushi's Asura Scans extension for Mihon (src/en/asurascans) learned.

// Raised when this file changes in a way users should get: the version is
// 1.<ASURA_REVISION>.<its own rev>.
const ASURA_REVISION = 3;

/**
 * @typedef {object} AsuraSite
 * @property {string} file
 * @property {string} id
 * @property {string} name
 * @property {string} site  https://host, no trailing slash
 * @property {string} api  its API, e.g. https://api.<host>/api
 * @property {string[]} languages
 * @property {number} [rev]
 * @property {string} [icon]
 */

/** @param {AsuraSite} c @returns {Hon.Extension<number>} */
function asurascans(c) {
  const SITE = c.site.replace(/\/+$/, '');
  const BARE = SITE.replace(/^https?:\/\//, '').replace(/^www\./, '');
  const API = c.api.replace(/\/+$/, '');
  const API_HOST = API.replace(/^https?:\/\//, '').replace(/\/.*$/, '');
  const PER_PAGE = 20;
  const REF = { Referer: SITE + '/' };

  /** @param {string} path @param {ExtensionHost.FetchOptions['query']} [query] */
  async function api(path, query) {
    const r = await host.fetch(API + path, { query, headers: { ...REF, Accept: 'application/json' } });
    if (r.status === 404) throw host.error('notFound', 'Not on ' + c.name + ' (removed, or a wrong link).');
    if (r.status === 429) throw host.error('limit', c.name + ' asks to slow down. Try again in a minute.');
    if (!r.ok) throw host.error('site', c.name + ' answered ' + r.status + '.');
    return r.json();
  }

  /** @returns {Promise<Array<{ name: string, slug: string }>>} */
  async function genres() {
    /** @type {any} */
    const kept = await host.cache.get('genres');
    if (kept) return kept;
    const out = ((await api('/genres')).data || []).map((/** @type {any} */ g) => ({ name: String(g.name), slug: String(g.slug) }));
    if (out.length) await host.cache.set('genres', out, 86400);
    return out;
  }

  /** @param {any} s @returns {Hon.Item} */
  const card = (s) => ({
    id: String(s.slug), title: clean(s.title), url: SITE + (s.public_url || '/comics/' + s.slug), kind: 'series',
    thumb: s.cover || s.cover_url ? { url: String(s.cover || s.cover_url), headers: REF } : undefined,
  });
  const rev = c.rev || 0;

  return {
    manifest: {
      id: c.id,
      name: c.name,
      version: '1.' + ASURA_REVISION + '.' + rev,
      support: 'https://github.com/mtgims/hon-extensions',
      api: 1,
      description: 'Manhwa and manhua in English from ' + BARE,
      icon: c.icon,
      site: SITE + '/',
      languages: c.languages,
      hosts: [BARE, API_HOST],
      rateLimits: [{ host: API_HOST, requests: 1, seconds: 1 }],
      // The site's links end in a random 8-character part the API doesn't know.
      links: [{ match: '^https?://(?:www\\.)?' + BARE.replace(/\./g, '\\.') + '/comics/([^/?#]+?)(?:-[0-9a-f]{8})?(?:[/?#]|$)', id: '$1' }],
      sorts: [
        { key: 'latest', label: 'Latest update' },
        { key: 'popular', label: 'Popular' },
        { key: 'rating', label: 'Top rated' },
        { key: 'title', label: 'A–Z' },
      ],
      feeds: [
        { key: 'latest', label: 'Latest updates' },
        { key: 'popular', label: 'Popular' },
      ],
      filters: [
        {
          key: 'status', type: 'select', label: 'Status', default: '',
          options: [['', 'Any'], ['ongoing', 'Ongoing'], ['completed', 'Completed'], ['hiatus', 'Hiatus'], ['dropped', 'Dropped'], ['axed', 'Axed']].map(([value, label]) => ({ value, label })),
        },
        {
          key: 'type', type: 'select', label: 'Type', default: '',
          options: [['', 'Any'], ['manhwa', 'Manhwa'], ['manhua', 'Manhua'], ['manga', 'Manga']].map(([value, label]) => ({ value, label })),
        },
      ],
      capabilities: ['suggest'],
    },

    async search(q, cursor) {
      const page = cursor || 1;
      const sort = q.feed === 'popular' ? 'popular' : q.feed === 'latest' ? 'latest' : q.sort || 'latest';
      /** @type {Record<string, string | number>} */
      const p = { offset: (page - 1) * PER_PAGE, limit: PER_PAGE, sort, order: sort === 'title' ? 'asc' : 'desc' };
      if (q.text.trim()) p.search = q.text.trim();
      if (q.filters.status) p.status = String(q.filters.status);
      if (q.filters.type) p.type = String(q.filters.type);
      if (q.include.length) {
        const all = await genres();
        p.genres = q.include.map((t) => {
          const at = t.indexOf(':'), ns = at < 0 ? 'genre' : t.slice(0, at), name = tagName(at < 0 ? t : t.slice(at + 1));
          if (ns !== 'genre' && ns !== 'tag') throw host.error('site', c.name + ' searches by genre only, not "' + t + '".');
          const g = all.find((x) => tagName(x.name) === name);
          if (!g) throw host.error('site', c.name + ' has no genre "' + name + '".');
          return g.slug;
        }).join(',');
      }
      const d = await api('/series', p);
      return { items: (d.data || []).map(card), next: d.meta?.has_more ? page + 1 : null };
    },

    async item(id) {
      const j = await api('/series/' + encodeURIComponent(id));
      // Being moved series by series to an answer wrapped in `data`, with renamed fields.
      const s = (j.data || j).series;
      if (!s?.slug) throw host.error('notFound', 'Not on ' + c.name + ' (removed, or a wrong link).');
      const tags = [];
      for (const g of s.genres || []) tags.push('genre:' + tagName(g.name));
      for (const a of String(s.author || '').split(/\s*,\s*/).filter(Boolean)) tags.push('author:' + tagName(a));
      for (const a of String(s.artist || '').split(/\s*,\s*/).filter(Boolean)) tags.push('artist:' + tagName(a));
      if (s.type) tags.push('type:' + tagName(s.type));
      if (s.status) tags.push('status:' + tagName(s.status));
      /** @type {any[]} */
      const raw = (await api('/series/' + encodeURIComponent(id) + '/chapters')).data || [];
      const now = Date.now();
      /** @type {Hon.Chapter[]} */
      const chapters = raw.map((ch) => {
        const name = 'Chapter ' + ch.number + (clean(ch.title) ? ': ' + clean(ch.title) : '');
        const early = ch.is_premium && (!ch.early_access_until || Date.parse(ch.early_access_until) > now);
        return {
          id: String(ch.number),
          title: early ? 'Locked: ' + name : name,
          number: Number(ch.number),
          posted: ch.published_at ? String(ch.published_at).slice(0, 10) : undefined,
          pages: Number(ch.page_count) || undefined,
          language: c.languages[0],
        };
      });
      chapters.sort((a, b) => (a.number ?? 0) - (b.number ?? 0));
      /** @type {string[]} */
      const alts = Array.isArray(s.alt_titles) ? s.alt_titles.map(String)
        : String(s.alternative_titles || '').split(/\s*[\/•]\s*/).map(clean).filter(Boolean);
      return {
        ...card(s),
        altTitle: alts[0],
        altTitles: alts,
        category: s.type ? String(s.type) : undefined,
        tags: [...new Set(tags)],
        description: [textOf(String(s.description || '').replace(/<\/p>\s*<p[^>]*>/gi, '\n\n').replace(/<br\s*\/?>/gi, '\n')), alts.length ? 'Also known as: ' + alts.join(' · ') : ''].filter(Boolean).join('\n\n') || undefined,
        chapters,
      };
    },

    async pages(req) {
      if (!req.chapter) throw host.error('site', 'Pick a chapter of this series.');
      const d = (await api('/series/' + encodeURIComponent(req.id) + '/chapters/' + encodeURIComponent(req.chapter))).data || {};
      /** @type {any[]} */
      const pages = d.chapter?.pages || [];
      if (!pages.length) throw host.error('site', d.chapter?.is_premium ? 'This chapter is locked on ' + c.name + ' (early access).' : c.name + ' has no pages for this chapter.');
      if (pages.some((p) => Array.isArray(p.tiles) && p.tiles.length)) throw host.error('site', c.name + ' splits this chapter\'s pages into tiles, which Hon can\'t join yet.');
      return pages.map((p) => ({ url: String(p.url), headers: REF }));
    },

    async suggest(text) {
      const t = tagName(text);
      return (await genres()).filter((g) => tagName(g.name).includes(t)).slice(0, 20).map((g) => ({ tag: 'genre:' + tagName(g.name) }));
    },

    tests: {
      async 'the latest list has covers, and a series opens with a free chapter'() {
        const r = await this.search(query({ feed: 'latest' }), null);
        if (r.items.length < 10) throw new Error('only ' + r.items.length + ' listed');
        await opensOne(this, r.items);
      },
    },
  };
}

var extension = asurascans({"file": "asurascans", "id": "com.asurascans", "name": "Asura Scans", "site": "https://asurascans.com", "api": "https://api.asurascans.com/api", "languages": ["en"], "icon": "data:image/webp;base64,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", "version": "1.3.0"});

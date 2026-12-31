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
// AnimeBBG, a XenForo site with a catalogue: /obras/?order=&page=, /genero/<name>/?page=,
// /obras/buscar/?q= (one page), /obras/<name>.<number>/?page= and /obras/<name>.<number>/leer/<number>/.

const ANIMEBBG_REVISION = 1;

/** @param {{ file: string, id: string, name: string, site: string, languages: string[], about: string, icon?: string, rev?: number }} c @returns {Hon.Extension<number>} */
function animebbg(c) {
  const SITE = c.site;
  const BARE = SITE.replace(/^https?:\/\//, '');
  const REF = { Referer: SITE + '/' };
  const gone = () => host.error('notFound', 'Not on ' + c.name + ' (removed, or a wrong link).');

  /** @param {string} url @param {ExtensionHost.FetchOptions['query']} [query] */
  async function get(url, query) {
    const r = await host.fetch(url, { query, headers: REF });
    if (r.status === 404) throw gone();
    if (r.status === 429) throw host.error('limit', c.name + ' asks to slow down. Try again in a minute.');
    if (!r.ok) throw host.error('site', c.name + ' answered ' + r.status + '.');
    return r;
  }
  const seriesUrl = (/** @type {string} */ id) => SITE + '/obras/' + id + '/';

  return {
    manifest: {
      id: c.id,
      name: c.name,
      version: '1.' + ANIMEBBG_REVISION + '.' + (c.rev || 0),
      support: 'https://github.com/mtgims/hon-extensions',
      api: 1,
      description: c.about + ' from ' + BARE,
      icon: c.icon,
      site: SITE + '/',
      languages: c.languages,
      hosts: [BARE],
      rateLimits: [{ host: BARE, requests: 2, seconds: 1 }],
      links: [{ match: '^https?://(?:www\\.)?animebbg\\.net/obras/([^/?#]+\\.\\d+)', id: '$1' }],
      sorts: [
        { key: 'updated', label: 'Latest update' },
        { key: 'rating', label: 'Best rated' },
        { key: 'newest', label: 'Newest' },
        { key: 'az', label: 'A–Z' },
        { key: 'za', label: 'Z–A' },
      ],
      feeds: [
        { key: 'latest', label: 'Latest updates' },
        { key: 'popular', label: 'Best rated' },
        { key: 'new', label: 'Recently added' },
      ],
    },

    async search(q, cursor) {
      const page = cursor || 1;
      const text = q.text.trim();
      if (text && q.include.length) throw host.error('site', c.name + ' can’t search a title and a genre together.');
      if (q.include.length > 1) throw host.error('site', c.name + ' lists one genre at a time.');
      const genre = q.include[0];
      if (genre && !/^(?:genre:|tag:|[^:]*$)/.test(genre)) throw host.error('site', c.name + ' lists by genre only, not "' + genre + '".');
      const order = q.feed === 'popular' ? 'rating' : q.feed === 'new' ? 'newest' : q.feed === 'latest' ? 'updated' : q.sort || 'updated';
      const r = text ? await get(SITE + '/obras/buscar/', { q: text })
        : await get(SITE + (genre ? '/genero/' + slugify(genre.slice(genre.indexOf(':') + 1)) + '/' : '/obras/'), { order, ...(page > 1 ? { page } : {}) });
      /** @type {Map<string, Hon.Item>} */
      const seen = new Map();
      for (const row of await r.select('.abbgBib-row, .search-comic', { href: '.abbgBib-row-link@href, .search-comic-link@href', title: '.abbgBib-row-link, .search-comic-link', cover: 'picture img@src' })) {
        const id = /\/obras\/([^/?#]+\.\d+)/.exec(String(row.href || ''))?.[1];
        if (id && !seen.has(id)) seen.set(id, { id, title: clean(row.title), url: seriesUrl(id), kind: 'series', thumb: row.cover ? { url: resolveUrl(row.cover, SITE + '/'), headers: REF } : undefined });
      }
      const more = !text && (await r.select('a[href*="page=' + (page + 1) + '"]')).length > 0;
      return { items: [...seen.values()], next: more && seen.size ? page + 1 : null };
    },

    async item(id) {
      const url = seriesUrl(id);
      let r = await get(url);
      const [d] = await r.select('html', { title: 'h1.abbgFicha-title', other: '.abbgFicha-heroSub', cover: '.abbgFicha-cover img@src', state: '.abbgChip--status', type: '.abbgFicha-badges .abbgFlagWrap@title', about: 'meta[property="og:description"]@content' });
      const title = clean(d?.title);
      if (!title) throw gone();
      const tags = (await r.select('.abbgFicha-main a[href*="/genero/"], .abbgFicha a[href*="/genero/"]')).map((a) => 'genre:' + tagName(a.text || ''));
      for (const row of await r.select('.abbgFicha-author .abbgCredit-pair', { role: '.u-muted', name: 'a' })) {
        for (const kind of /integral/i.test(clean(row.role)) ? ['author', 'artist'] : [/dibuj/i.test(clean(row.role)) ? 'artist' : 'author']) if (clean(row.name)) tags.push(kind + ':' + tagName(row.name || ''));
      }
      if (clean(d.type)) tags.push('type:' + tagName(d.type || ''));
      if (clean(d.state)) tags.push('status:' + tagName(d.state || ''));
      const altTitles = clean(d.other).split(/\s+·\s+/).filter((x) => x && x !== title);
      const about = (await r.select('.abbgFicha-synopsis, .abbgFicha-description, .abbgFicha-desc'))[0]?.html;
      /** @type {Hon.Chapter[]} */
      const chapters = [];
      for (let page = 1; ; page++) {
        const before = chapters.length;
        for (const row of await r.select('li.abbgChRow', { href: 'a.abbgChRow-link@href', name: '.abbgChRow-num', extra: '.abbgChRow-title', time: 'time@datetime' })) {
          const ch = /\/leer\/(\d+)/.exec(String(row.href || ''))?.[1];
          if (!ch || chapters.some((x) => x.id === ch)) continue;
          const name = clean(row.name);
          chapters.push({ id: ch, title: [name, clean(row.extra)].filter(Boolean).join(': '), number: chapterNumber(name, ''), posted: parseDate(row.time), language: 'es' });
        }
        if (chapters.length === before || !(await r.select('a[href*="page=' + (page + 1) + '"]')).length) break;
        r = await get(url, { page: page + 1 });
      }
      chapters.reverse();
      readingOrder(chapters);
      return {
        id, title, url, kind: 'series', chapters,
        altTitle: altTitles[0],
        altTitles: altTitles.length ? altTitles : undefined,
        thumb: d.cover ? { url: resolveUrl(d.cover, url), headers: REF } : undefined,
        tags: [...new Set(tags)],
        description: (about ? textOf(about) : clean(d.about)) || undefined,
      };
    },

    async pages(req) {
      if (!req.chapter) throw host.error('site', 'Pick a chapter of this series.');
      const url = seriesUrl(req.id) + 'leer/' + req.chapter + '/';
      const urls = (await (await get(url)).select('img.abbgReader-img', imgFields(''))).map((i) => bestImage(i, url, 5000)).filter((u) => !!u);
      if (!urls.length) throw host.error('site', c.name + ' has no pages for this chapter.');
      return urls.map((u) => ({ url: /** @type {string} */ (u), headers: REF }));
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

var extension = animebbg({"file": "animebbg", "id": "net.animebbg", "name": "AnimeBBG", "site": "https://animebbg.net", "languages": ["es"], "about": "Manga, manhwa and manhua in Spanish", "icon": "data:image/webp;base64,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", "version": "1.1.0"});

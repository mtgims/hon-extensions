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
// Dragon Translation, a WordPress site with Madara under pages of its own: /manga/page/<n>/?m_orderby=&status=,
// /manga-genre/<name>/, /?s=&post_type=wp-manga, /manga/<name>/ and /manga/<name>/<chapter>/.
// Its cards' class names change, so they're found by their links.

const DRAGONTRANSLATION_REVISION = 1;

/** @param {{ file: string, id: string, name: string, site: string, languages: string[], about: string, icon?: string, rev?: number }} c @returns {Hon.Extension<number>} */
function dragontranslation(c) {
  const SITE = c.site;
  const BARE = SITE.replace(/^https?:\/\//, '');
  const REF = { Referer: SITE + '/' };
  const gone = () => host.error('notFound', 'Not on ' + c.name + ' (removed, or a wrong link).');
  /** @param {Array<[string, string]>} list */
  const options = (list) => list.map(([value, label]) => ({ value, label }));

  /** @param {string} url @param {ExtensionHost.FetchOptions['query']} [query] */
  async function get(url, query) {
    const r = await host.fetch(url, { query, headers: REF });
    if (r.status === 404) throw gone();
    if (r.status === 429) throw host.error('limit', c.name + ' asks to slow down. Try again in a minute.');
    if (!r.ok) throw host.error('site', c.name + ' answered ' + r.status + '.');
    return r;
  }
  const seriesUrl = (/** @type {string} */ id) => SITE + '/manga/' + id + '/';

  return {
    manifest: {
      id: c.id,
      name: c.name,
      version: '1.' + DRAGONTRANSLATION_REVISION + '.' + (c.rev || 0),
      support: 'https://github.com/mtgims/hon-extensions',
      api: 1,
      description: c.about + ' from ' + BARE,
      icon: c.icon,
      site: SITE + '/',
      languages: c.languages,
      hosts: [BARE],
      rateLimits: [{ host: BARE, requests: 2, seconds: 1 }],
      links: [{ match: '^https?://(?:www\\.)?dragontranslation\\.org/manga/(?!page/)([^/?#]+)', id: '$1' }],
      sorts: [
        { key: 'latest', label: 'Latest update' },
        { key: 'views', label: 'Most viewed' },
        { key: 'new-manga', label: 'Newest' },
        { key: 'rating', label: 'Best rated' },
        { key: 'alphabet', label: 'A–Z' },
      ],
      feeds: [
        { key: 'latest', label: 'Latest updates' },
        { key: 'popular', label: 'Most viewed' },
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
      const order = q.feed === 'popular' ? 'views' : q.feed === 'new' ? 'new-manga' : q.feed === 'latest' ? 'latest' : q.sort || 'latest';
      const path = (text ? '/' : genre ? '/manga-genre/' + slugify(genre.slice(genre.indexOf(':') + 1)) + '/' : '/manga/') + (page > 1 ? 'page/' + page + '/' : '');
      const r = await get(SITE + path, text ? { s: text, post_type: 'wp-manga' } : { m_orderby: order });
      /** @type {Map<string, Hon.Item>} */
      const seen = new Map();
      for (const row of await r.select('a[title][href*="/manga/"]', { href: '@href', title: '@title', ...imgFields('img') })) {
        const id = /\/manga\/([^/?#]+)\/$/.exec(String(row.href || ''))?.[1];
        const cover = bestImage(row, SITE + '/', 700);
        if (id && clean(row.title) && cover && !seen.has(id)) seen.set(id, { id, title: clean(row.title), url: seriesUrl(id), kind: 'series', thumb: { url: cover, headers: REF } });
      }
      const more = (await r.select('a[href*="/page/' + (page + 1) + '/"]')).length > 0;
      return { items: [...seen.values()], next: more && seen.size ? page + 1 : null };
    },

    async item(id) {
      const url = seriesUrl(id);
      const [r, list] = await Promise.all([get(url), host.fetch(url + 'ajax/chapters/', { method: 'POST', headers: REF })]);
      const [d] = await r.select('html', { title: 'h1', cover: 'meta[property="og:image"]@content', about: 'meta[property="og:description"]@content' });
      const title = clean(d?.title);
      if (!title) throw gone();
      if (!list.ok) throw host.error('site', c.name + ' answered ' + list.status + ' for its chapters.');
      const tags = (await r.select('h1 ~ div a[href*="/manga-genre/"]')).map((a) => 'genre:' + tagName(a.text || ''));
      for (const row of await r.select('#sinfoGrid > div', { name: '.l', value: '.v' })) {
        if (/estado/i.test(clean(row.name)) && clean(row.value)) tags.push('status:' + tagName(row.value || ''));
        if (/autor/i.test(clean(row.name)) && clean(row.value)) tags.push('author:' + tagName(row.value || ''));
        if (/artista/i.test(clean(row.name)) && clean(row.value)) tags.push('artist:' + tagName(row.value || ''));
      }
      // The summary is the first block of paragraphs whose id is its own class.
      const about = (await r.select('div[id]:has(> p)')).find((x) => clean(x.text).length > 40)?.html;
      /** @type {Hon.Chapter[]} */
      const chapters = [];
      for (const row of await list.select('li.wp-manga-chapter', { href: 'a@href', name: 'a', time: '.chapter-release-date', ago: '.chapter-release-date a@title' })) {
        const ch = /\/manga\/[^/]+\/([^?#]+?)\/?(?:[?#]|$)/.exec(String(row.href || ''))?.[1];
        const name = clean(row.name);
        if (ch && !chapters.some((x) => x.id === ch)) chapters.push({ id: ch, title: name, number: chapterNumber(name, ch), posted: parseDate(clean(row.time) || row.ago, 'dmy'), language: 'es' });
      }
      chapters.reverse();
      readingOrder(chapters);
      return {
        id, title, url, kind: 'series', chapters,
        thumb: d.cover ? { url: resolveUrl(d.cover, url), headers: REF } : undefined,
        tags: [...new Set(tags)],
        description: (about ? textOf(about) : clean(d.about)) || undefined,
      };
    },

    async pages(req) {
      if (!req.chapter) throw host.error('site', 'Pick a chapter of this series.');
      const url = seriesUrl(req.id) + req.chapter + '/';
      const urls = (await (await get(url)).select('img.wp-manga-chapter-img', imgFields(''))).map((i) => bestImage(i, url, 5000)).filter((u) => !!u);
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

var extension = dragontranslation({"file": "dragontranslation", "id": "org.dragontranslation", "name": "Dragon Translation", "site": "https://dragontranslation.org", "languages": ["es"], "icon": "data:image/webp;base64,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", "version": "1.1.0"});

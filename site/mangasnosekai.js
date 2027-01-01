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
// Mangas No Sekai: Madara with pages of its own. /manga/?genre[]=&exclude_genre[]=&status[]=&m_orderby=&paged=
// lists; /?s=&post_type=wp-manga&page= takes words too, and op=1 for all of its genres. A title's page has its newest chapters; the rest
// come by the request in the site's script, whose address and fields change.
// Based on Keiyoushi's extension (Apache-2.0) for where the chapters come from.

const MANGASNOSEKAI_REVISION = 2;

/** @param {{ file: string, id: string, name: string, site: string, languages: string[], about: string, icon?: string, rev?: number }} c @returns {Hon.Extension<number>} */
function mangasnosekai(c) {
  const SITE = c.site;
  const BARE = SITE.replace(/^https?:\/\//, '');
  const REF = { Referer: SITE + '/' };
  const seriesUrl = (/** @type {string} */ id) => SITE + '/manga/' + id + '/';
  const idOf = (/** @type {unknown} */ url) => /\/manga\/([^/?#]+)\/?$/.exec(String(url || ''))?.[1];
  const gone = () => host.error('notFound', 'Not on ' + c.name + ' (removed, or a wrong link).');
  const changed = () => host.error('site', c.name + ' changed how it lists chapters.');
  /** @param {Array<[string, string]>} list */
  const options = (list) => list.map(([value, label]) => ({ value, label }));

  /** @param {string} url @param {ExtensionHost.FetchOptions['query']} [query] @param {boolean} [ofTitle] */
  async function get(url, query, ofTitle) {
    const r = await host.fetch(url, { query, headers: REF });
    if (ofTitle && (r.status === 404 || r.status === 410)) throw gone();
    if (r.status === 429) throw host.error('limit', c.name + ' asks to slow down. Try again in a minute.');
    if (!r.ok) throw host.error('site', c.name + ' answered ' + r.status + '. The site may be down.');
    return r;
  }

  /** Its genres by name, from the list's own form. @returns {Promise<Record<string, string>>} */
  async function genres() {
    /** @type {Record<string, string> | null} */
    const kept = await host.cache.get('genres');
    if (kept) return kept;
    /** @type {Record<string, string>} */
    const list = {};
    for (const o of await (await get(SITE + '/manga/')).select('#genre_select option', { slug: '@value', name: '' })) {
      if (o.slug && o.name) list[tagName(o.name)] = String(o.slug);
    }
    if (Object.keys(list).length) await host.cache.set('genres', list, 86400);
    return list;
  }

  /** @param {string[]} tags */
  async function slugs(tags) {
    const out = [];
    for (const t of tags) {
      const slug = /^(?:genre:|tag:|[^:]*$)/.test(t) ? (await genres())[tagName(t.slice(t.indexOf(':') + 1))] : '';
      if (!slug) throw host.error('site', c.name + ' has no genre "' + t + '".');
      out.push(slug);
    }
    return out;
  }

  /** Where the site's script asks for chapters, and what it sends along. @param {string} script @returns {Promise<{ url: string, fields: Record<string, string> }>} */
  async function chapterRequest(script) {
    /** @type {{ url: string, fields: Record<string, string> } | null} */
    const kept = await host.cache.get('chapters ' + script);
    if (kept) return kept;
    const code = await (await get(script)).text();
    const m = /url:\s*'(\/wp-json\/[^']+)'(?:(?!\burl:)[\s\S])*?\bdata:\s*\{([^}]*\bmangaid\b[^}]*)\}/.exec(code);
    if (!m) throw changed();
    /** @type {Record<string, string>} */
    const fields = {};
    for (const f of m[2].matchAll(/(\w+)\s*:\s*'([^']*)'/g)) fields[f[1]] = f[2];
    const found = { url: SITE + m[1], fields };
    await host.cache.set('chapters ' + script, found, 86400);
    return found;
  }

  /** @param {unknown} link @param {unknown} name @param {unknown} more @param {unknown} date @returns {Hon.Chapter | undefined} */
  function chapter(link, name, more, date) {
    const id = /\/manga\/[^/]+\/([^/?#]+)\/?$/.exec(String(link || ''))?.[1];
    if (!id) return undefined;
    const title = [clean(name), clean(more)].filter(Boolean).join(' - ');
    return { id, title, number: chapterNumber(clean(name), id), posted: parseDate(String(date || '')), language: c.languages[0] };
  }
  // A new chapter's date is a badge's title: "28 minutos ago".
  const dateOf = (/** @type {string} */ html) => /title="([^"]*\bago)"/.exec(html)?.[1] || textOf(html);

  return {
    manifest: {
      id: c.id,
      name: c.name,
      version: '1.' + MANGASNOSEKAI_REVISION + '.' + (c.rev || 0),
      support: 'https://github.com/mtgims/hon-extensions',
      api: 1,
      requires: ['plainBrowser'],
      plainBrowser: true,
      description: c.about + ' from ' + BARE,
      icon: c.icon,
      site: SITE + '/',
      languages: c.languages,
      hosts: [BARE],
      rateLimits: [{ host: BARE, requests: 3, seconds: 1 }],
      links: [{ match: '^https?://(?:www\\.)?mangasnosekai\\.com/manga/(?!page/)([^/?#]+)', id: '$1' }],
      sorts: options([['latest', 'Latest updates'], ['views', 'Most viewed'], ['trending', 'Trending'], ['new-manga', 'Newest'], ['alphabet', 'A-Z']]).map((o) => ({ key: o.value, label: o.label })),
      filters: [
        { key: 'status', type: 'multiselect', label: 'Status', options: options([['on-going', 'Ongoing'], ['end', 'Completed'], ['on-hold', 'On hold'], ['canceled', 'Cancelled'], ['upcoming', 'Upcoming']]) },
      ],
      capabilities: ['suggest'],
    },

    async search(q, cursor) {
      const page = cursor || 1;
      const text = q.text.trim();
      /** @type {Array<unknown>} */
      const status = Array.isArray(q.filters.status) ? q.filters.status : [];
      // The list takes any of several genres, the search all of them.
      const deep = !!text || q.include.length > 1;
      const sort = q.sort && q.sort !== 'latest' ? q.sort : '';
      if (deep && q.exclude.length) throw host.error('site', c.name + ' can leave genres out of its lists, not of a search by name or by several genres.');
      if (deep && sort === 'views') throw host.error('site', c.name + ' can’t sort a search by views. Try Trending.');
      /** @type {Record<string, string | number | string[]>} */
      const p = deep ? { s: text, post_type: 'wp-manga' } : {};
      if (sort) p.m_orderby = sort;
      if (page > 1) p[deep ? 'page' : 'paged'] = page;
      if (q.include.length) p['genre[]'] = await slugs(q.include);
      if (q.include.length > 1) p.op = '1';
      if (q.exclude.length) p['exclude_genre[]'] = await slugs(q.exclude);
      if (status.length) p['status[]'] = status.map(String);
      const r = await get(SITE + (deep ? '/' : '/manga/'), p);
      /** @type {Map<string, Hon.Item>} */
      const seen = new Map();
      const row = deep ? '.c-tabs-item__content' : '.page-listing-item .badge-pos-1';
      for (const x of await r.select(row, { href: 'a[title]@href', title: 'a[title]@title', type: '.badge-custom', ...imgFields('img') })) {
        const id = idOf(x.href), title = clean(x.title);
        if (!id || !title || seen.has(id)) continue;
        const cover = bestImage(x, SITE + '/');
        seen.set(id, { id, title, url: seriesUrl(id), kind: 'series', category: clean(x.type) || undefined, thumb: cover ? { url: cover, headers: REF } : undefined });
      }
      const more = (await r.select('a.next.page-numbers')).length > 0;
      return { items: [...seen.values()], next: more && seen.size ? page + 1 : null };
    },

    async item(id) {
      const url = seriesUrl(id);
      const r = await get(url, undefined, true);
      const [d] = await r.select('html', { title: 'p.titleMangaSingle', state: 'button.titleMangaSingle', about: '#section-sinopsis section > p', script: 'script#wp-manga-js@src', ...imgFields('.thumble-container img') });
      const title = clean(d?.title);
      if (!title) throw gone();
      /** @type {string[]} */
      let altTitles = [];
      const tags = [];
      for (const row of await r.select('#section-sinopsis .row .d-flex:has(> .text-white)', { label: '.text-white', value: 'p' })) {
        const label = plain(clean(row.label)), values = clean(row.value).split(/\s*,\s*/).filter(Boolean);
        if (label === 'otros nombres:') altTitles = values.filter((x) => x !== title);
        else if (label === 'generos:') for (const v of values) tags.push('genre:' + tagName(v));
        else if (label === 'autor:') for (const v of values) tags.push('author:' + tagName(v));
        else if (label === 'artista:') for (const v of values) tags.push('artist:' + tagName(v));
      }
      if (clean(d.state)) tags.push('status:' + tagName(d.state || ''));

      /** @type {Map<string, Hon.Chapter>} */
      const found = new Map();
      const add = (/** @type {Hon.Chapter | undefined} */ ch) => { if (ch && !found.has(ch.id)) found.set(ch.id, ch); };
      const times = await r.select('.contenedor-capitulo-miniatura time');
      for (const [i, row] of (await r.select('.contenedor-capitulo-miniatura', { href: 'a.group@href', name: '.text-sm', more: '.text-sm + .text-sm' })).entries()) {
        add(chapter(row.href, row.name, row.more, dateOf(times[i]?.html || '')));
      }
      const html = await r.text();
      const count = Number(/totalPageCount\s*=\s*(\d+)/.exec(html)?.[1] || 1);
      if (count > 1) {
        const manga = /manga_id3\s*=\s*(\d+)/.exec(html)?.[1];
        if (!manga || !d.script) throw changed();
        const { url: at, fields } = await chapterRequest(resolveUrl(d.script, SITE + '/'));
        const nonce = /muslitos_rest\s*=\s*\{"nonce":"(\w+)"/.exec(html)?.[1];
        // Each answer is read as soon as it's there: Hon keeps only the last few.
        const pages = await Promise.all(Array.from({ length: count - 1 }, async (_, i) => {
          const a = await host.fetch(at, {
            method: 'POST', form: { ...fields, page: i + 2, mangaid: manga, user_id: 0 },
            headers: { Referer: url, 'X-Requested-With': 'XMLHttpRequest', ...(nonce ? { 'X-WP-Nonce': nonce } : {}) },
          });
          if (!a.ok) throw host.error('site', c.name + ' answered ' + a.status + ' for its older chapters.');
          return (await a.json()).chapters_to_display || [];
        }));
        for (const x of pages.flat()) add(chapter(x.link, x.name, x.name_extend, dateOf(String(x.date || ''))));
      }
      const chapters = [...found.values()].reverse();
      readingOrder(chapters);
      const cover = bestImage(d, SITE + '/', 5000);
      return {
        id, title, url, kind: 'series', chapters, altTitles,
        thumb: cover ? { url: cover, headers: REF } : undefined,
        tags: [...new Set(tags)],
        description: clean(d.about) || undefined,
      };
    },

    async pages(req) {
      if (!req.chapter) throw host.error('site', 'Pick a chapter of this series.');
      const r = await get(seriesUrl(req.id) + req.chapter + '/', undefined, true);
      const urls = (await r.select('img.wp-manga-chapter-img', { src: '@src', data: '@data-src' })).map((i) => bestImage(i, SITE + '/')).filter(Boolean);
      if (!urls.length) throw host.error('site', c.name + ' has no pages for this chapter.');
      return urls.map((u) => ({ url: String(u), headers: REF }));
    },

    async suggest(text) {
      const t = tagName(text);
      return Object.keys(await genres()).filter((g) => g.includes(t)).slice(0, 20).map((g) => ({ tag: 'genre:' + g }));
    },

    tests: {
      async 'the most read list has covers, and a series opens with chapters and pages'() {
        const r = await this.search(query({ sort: 'views' }), null);
        if (r.items.length < 10) throw new Error('only ' + r.items.length + ' listed');
        await opensOne(this, r.items, 'last');
      },
    },
  };
}

var extension = mangasnosekai({"file": "mangasnosekai", "id": "com.mangasnosekai", "name": "Mangas No Sekai", "site": "https://mangasnosekai.com", "languages": ["es"], "about": "Manga, manhwa and manhua in Spanish", "icon": "data:image/webp;base64,UklGRr4CAABXRUJQVlA4ILICAABwDgCdASogACAAPlEejEQjoaEYBAA4BQS2AE6ZkvIFMa9R3eO58Fxx97IwZGuYd/tG8EcU/lf+R4wO4m8yf6b4A0bH+v9N//M8lnz3/zvcA/kX9M/4nYA/Wv2RP1cW+ARaKnf2HU2HUGSwB2dezdAp/1zgm0KIQnkOntyAAP7//nyGbBpV53S3BOm/cPR/295kECLyEMAXqOLTD+u5Kjy6JwIIu7X/VD1mXqn8xnhXIq9bEOPrwwYrGKbG5T9FUY7/bsDgVXCrnxvB6qv+XZS/Q4Q/vddxPj8b7OunNVvschaU4NwbJ/hNlcUDhIJx9eUsJOjB/xZCda+homNzDTza1XVbISp725q30iZEoC/+5Q/1HMRiov/R8R77yA5OP++BcV+B85hzl/vsT2oEu0yY2Vw//UIHf6059mz5WFsw62vE8kOfloeihC2OEkgPVpG1xxLoQw69O1h2kcRF7/pmEK8XiBRc2kUw9PGTmKWjKXqu1JBXBGBKbVuT9v+8fdj/IOxCSMO8EIghkiPPFRHRfuLMcEsT2WOk/XrqDhvrgLwz1kXgcekd1wBD45r0X0coiwTW8ueL+8AFrLzaLSIyoy998l/ehtM4/w3055qkldXIrrTpeP+dUXyI0omNn1J6hjPVSK8GM3/jATIYsnf9mhXPgdEeDnCyF4LnnbyNdNNfaFsO6w+aiSK3fKL1wFOdrwIgIeDdwvXTa16N8z3Yn9x/z7yvXzXd/9ZdzpqsGK2zK+oKjtRe2cbeqxPRs3qbWgXTnwZqSJ/+OnTclERI1Df5QnGk4yTQaAG6m9v34D2lAZoYTPwydGNd9cH4guRe5/ur99MkVLjP9oAjb2e8nKnnMoC7H/Wp0Noy3RJFTRN/37CbGLzNeEx1MN0ZLKiQD7qkUYEr/r3tHg11pyQAAAA=", "version": "1.2.0"});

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
// Ikigai Mangas: /series/?pagina=&generos[]=&estados[]=&tipos[]=, /series/nuevas/, /clasificacion/,
// /buscar/?q= (one page), /series/<name>/?pagina= and /capitulo/<number>/, which leads to its
// reader's own address. Both addresses change now and then. A chapter's page has only its first
// pages, and all of them once its own script has checked the browser (cookie rk, for a day).
// Based on Keiyoushi's extension (Apache-2.0) for what marks a chapter cut short.

const IKIGAI_REVISION = 1;

/** Its genres' numbers, which it shows only on titles' pages. @type {Record<string, string>} */
const IKIGAI_GENRES = {
  '+18': '906409351272792067', 'acción': '906397904327999491', 'adulto': '906409527934582787', 'apocalíptico': '906409378635186179',
  'artes marciales': '906397904169861123', 'aventura': '906397904061530115', 'boys love': '906409351330037763', 'comedia': '906398112851165187',
  'crimen': '1233713882551681027', 'demonios': '906397904115531779', 'drama': '906397903933407235', 'ecchi': '906409370648543235',
  'familia': '906409382485884931', 'fantasía': '906397894348570627', 'harem': '906397904221962243', 'histórico': '906398112923385859',
  'isekai': '906409454067646467', 'josei': '906409501957390339', 'maduro': '906409612041551875', 'magia': '906409459593347075',
  'manga': '1187155307072782337', 'manhua': '1240252084976549891', 'misterio': '906409374254727171', 'psicológico': '906409351382073347',
  'realidad virtual': '906424676182294530', 'recuentos de la vida': '906409508165124099', 'reencarnación': '906409400553046019', 'regresion': '906397894469255171',
  'romance': '906397894527549443', 'seinen': '906397903999959043', 'shonen': '906398112991150083', 'shoujo': '906397894408372227',
  'sistema': '906409408107216899', 'smut': '906409419999641603', 'supernatural': '906410027513937923', 'supervivencia': '906409454130921475',
  'thriller': '1228686020846092291', 'transmigración': '906409378688663555', 'vida escolar': '906409508232822787', 'yaoi': '906409432216403971',
};

/** @param {{ file: string, id: string, name: string, site: string, readers: string[], languages: string[], about: string, icon?: string, rev?: number }} c @returns {Hon.Extension<number>} */
function ikigai(c) {
  const SITE = c.site;
  const BARE = SITE.replace(/^https?:\/\//, '');
  const REF = { Referer: SITE + '/' };
  // Its image servers refuse a request that doesn't say it is for an image.
  const IMAGE = { ...REF, Accept: 'image/avif,image/webp,image/*,*/*;q=0.8', 'Sec-Fetch-Dest': 'image', 'Sec-Fetch-Mode': 'no-cors', 'Sec-Fetch-Site': 'cross-site' };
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
  const seriesUrl = (/** @type {string} */ id) => SITE + '/series/' + id + '/';

  return {
    manifest: {
      id: c.id,
      name: c.name,
      version: '1.' + IKIGAI_REVISION + '.' + (c.rev || 0),
      support: 'https://github.com/mtgims/hon-extensions',
      api: 1,
      description: c.about + ' from Ikigai',
      icon: c.icon,
      site: SITE + '/',
      languages: c.languages,
      hosts: [BARE, ...c.readers],
      rateLimits: [{ host: BARE, requests: 2, seconds: 1 }],
      links: [{ match: '^https?://visualikigai\\.cmpunjabrashancard\\.pk/series/(?!nuevas)([^/?#]+)', id: '$1' }],
      feeds: [
        { key: 'latest', label: 'Latest updates' },
        { key: 'popular', label: 'Ranking' },
        { key: 'new', label: 'Recently added' },
      ],
      filters: [
        { key: 'type', type: 'select', label: 'Type', default: '', options: options([['', 'Any'], ['comic', 'Comic'], ['manga', 'Manga'], ['novel', 'Novel']]) },
        { key: 'status', type: 'select', label: 'Status', default: '', options: options([['', 'Any'], ['911437469204086787', 'Ongoing'], ['906409532796731395', 'Completed'], ['906426661911756802', 'Cancelled']]) },
      ],
      capabilities: ['suggest'],
    },

    async search(q, cursor) {
      const page = cursor || 1;
      const text = q.text.trim(), f = q.filters;
      if (text && (q.include.length || f.type || f.status)) throw host.error('site', c.name + ' can’t search a title together with a genre or a filter.');
      /** @type {Record<string, string | number | string[]>} */
      const p = page > 1 ? { pagina: page } : {};
      let path = '/series/';
      if (q.feed === 'popular') path = '/clasificacion/';
      else if (q.feed === 'new') path = '/series/nuevas/';
      else if (text) {
        path = '/buscar/';
        p.q = text;
      } else {
        const ids = q.include.map((t) => {
          const id = /^(?:genre:|tag:|[^:]*$)/.test(t) ? IKIGAI_GENRES[tagName(t.slice(t.indexOf(':') + 1))] : '';
          if (!id) throw host.error('site', c.name + ' has no genre "' + t + '".');
          return id;
        });
        if (ids.length) p['generos[]'] = ids;
        if (f.type) p['tipos[]'] = String(f.type);
        if (f.status) p['estados[]'] = String(f.status);
      }
      const r = await get(SITE + path, p);
      /** @type {Map<string, Hon.Item>} */
      const seen = new Map();
      for (const row of await r.select('a[href*="/series/"]', { href: '@href', title: 'h3, h2', name: 'img@alt', ...imgFields('img') })) {
        const id = /\/series\/([^/?#]+)\/$/.exec(String(row.href || ''))?.[1];
        const title = clean(row.title) || clean(row.name), cover = bestImage(row, SITE + '/');
        if (id && id !== 'nuevas' && title && cover && !seen.has(id)) seen.set(id, { id, title, url: seriesUrl(id), kind: 'series', thumb: { url: cover, headers: IMAGE } });
      }
      const more = (await r.select('a[href*="pagina=' + (page + 1) + '"]')).length > 0;
      return { items: [...seen.values()], next: more && seen.size ? page + 1 : null };
    },

    async item(id) {
      const url = seriesUrl(id);
      let r = await get(url);
      const [d] = await r.select('html', { title: 'h1', about: 'h1 ~ p', cover: 'img[alt^="Portada de"]@src' });
      const title = clean(d?.title);
      if (!title) throw gone();
      /** @type {string[]} */
      const tags = [];
      for (const [kind, key] of [['genre', 'generos'], ['type', 'tipos'], ['status', 'estados']]) {
        for (const a of await r.select('a[href*="?' + key + '[]="]')) if (clean(a.text)) tags.push(kind + ':' + tagName(a.text || ''));
      }
      /** @type {Hon.Chapter[]} */
      const chapters = [];
      for (let page = 1; ; page++) {
        const before = chapters.length;
        for (const row of await r.select('li a[href*="/capitulo/"]', { href: '@href', name: 'h3', time: 'time@datetime' })) {
          const ch = /\/capitulo\/(\d+)/.exec(String(row.href || ''))?.[1];
          const name = clean(row.name);
          if (!ch || !name || chapters.some((x) => x.id === ch)) continue;
          const date = /[A-Z][a-z]{2} \d{1,2} \d{4}/.exec(String(row.time || ''))?.[0];
          chapters.push({ id: ch, title: name, number: chapterNumber(name, ''), posted: parseDate(date), language: 'es' });
        }
        if (chapters.length === before || !(await r.select('a[href*="pagina=' + (page + 1) + '"]')).length) break;
        r = await get(url, { pagina: page + 1 });
      }
      chapters.reverse();
      readingOrder(chapters);
      return {
        id, title, url, kind: 'series', chapters,
        thumb: d.cover ? { url: resolveUrl(d.cover, url), headers: IMAGE } : undefined,
        tags: [...new Set(tags)],
        description: clean(d.about) || undefined,
      };
    },

    async pages(req) {
      if (!req.chapter) throw host.error('site', 'Pick a chapter of this series.');
      const url = SITE + '/capitulo/' + req.chapter + '/';
      const cut = async (/** @type {ExtensionHost.Response} */ r) => (await r.select('section[aria-label="Resto del capítulo"]')).length > 0;
      let r = await get(url);
      if (await cut(r)) {
        await host.browser.check(r.url.replace(/[?#].*$/, ''), { cookies: ['rk'] });
        r = await get(url);
        if (await cut(r)) throw host.error('site', c.name + ' gave only the first pages of this chapter. Try again in a minute.');
      }
      const urls = (await r.select('#reader-pages img[alt^="Página"]', imgFields(''))).map((i) => bestImage(i, url, 5000)).filter((u) => !!u);
      if (!urls.length) throw host.error('site', c.name + ' has no pages for this chapter. A novel’s are text.');
      return urls.map((u) => ({ url: /** @type {string} */ (u), headers: IMAGE }));
    },

    async suggest(text) {
      const t = plain(tagName(text));
      return Object.keys(IKIGAI_GENRES).filter((g) => plain(g).includes(t)).slice(0, 20).map((g) => ({ tag: 'genre:' + g }));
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

var extension = ikigai({"file": "ikigai", "id": "com.ikigaimangas", "name": "Ikigai Mangas", "site": "https://visualikigai.cmpunjabrashancard.pk", "readers": ["lectorikigai.aplikando.com", "viralikigai.radiot.space"], "languages": ["es"], "about": "Manhwa, manga and novels in Spanish", "icon": "data:image/webp;base64,UklGRlQDAABXRUJQVlA4IEgDAABQEwCdASpAAEAAPlEijUWjoaEUCgWoOAUEtIAJ8Q+n/ir0MnsBkvnvH5O8gO1J/VPxz/KDjCcZf33RmONaj087X+v/p/5Ve1z8j/wH+89wT+N/zf/Sfm78R3mq+wx+u6/KsSs1CFdQyXGN5FH9A68iUipE/XVwSJH0tEXrEsz0tZSvR5LDu71CopmptGjxnbvdz0V092gr2TT0w/wF+bJWSLIAAP7/2+I7/z/8jTlldmdPgZgBzUvJ/96QHAWYF87zBT7//gnfA/xNsf8Gt0/HiMrwkHl8mf4rfmbyqdLl1XjmtVpxkhONiRvKV/gjaYa2rdnYbsaVV6tGuN/XAMWRzM8aD2m0nItVOkIGJbvYcLp9bfqzW6SIzaIt3GmVcb+y4kyGdwOJIs//ZPjf85mL/sL/wdZVjsTC8l/vzQHFd6v2aaDtIxWdTStzQl5E/JIZdDjOl6yFud+Z2jem3FSd9k3jFUaIvh9plq1Mwn7Y8M5fBf7nWQb8U/Ghws9ylxhLmng+sBbkORYXTEmobu5Ac4la6Z25BtJ2IRA4k1TjJAvAyiyA2t+U8UYbzc0KettxWfsGM8rSc0Ycd3/+DXxKKlUV25QWp8D8xVEnw6i9VwgDyilveuMxe//cV5X0uTbt3uxeX/J2mkTNS41mk+Yk0XLYX018DVSJg6g+Vh1++RUObPz+PLrTbDj/8Kjs38NloGyHrPE+BYLXJGHw51Curp1wOaD4X6cv6ZMQHL3h2SGWwVxvbwn0Z5WuC1HuwOdpfwKNcIsnOYNMcEZyRFxlxZRq2/PdGbjOk4ttP3dO7dHfmFb1ZRDolBNQidwrarKo3cokjZ17X6HYURcjbf3oP3OLyYrbuvqayf0hXKE3v8Dj0pV+j0R/nfvia6U+1Is21y52FWMTj2wEZ+/MI85bJ4AMjzfwX500vOj4WRVFf309dkoXjxXlf3O2xOOaivlGPaxaX7gKlSF5TvO2qW4OA3TMOKVIODjeXiM03Sz4NOx+pUhD8eXXxIwnGucqSVP2jyaEtNSc9aYrTlN3FWZNvjR/2xFMfjm4cX1smb6XlSP8sAxyO6hvhosOp0v6VKMKhvun5SMyJP8OnvUXf1fgaFuBOQAAAAA=", "version": "1.1.0"});

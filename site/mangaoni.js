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
// MangaOni: /recientes, /directorio (filters), /buscar?q= (titles), /<type>/<name> with every
// chapter, /lector/<name>/<number>/cascada/ whose script holds the pages, in base64.

const MANGAONI_REVISION = 1;

/** The directory's genres and their numbers. @type {Record<string, number>} */
const MANGAONI_GENRES = {
  comedia: 1, drama: 2, 'acción': 3, escolar: 4, romance: 5, ecchi: 6, aventura: 7, 'shōnen': 8, 'shōjo': 9, deportes: 10, 'psicológico': 11,
  'fantasía': 12, mecha: 13, gore: 14, yaoi: 15, yuri: 16, misterio: 17, sobrenatural: 18, seinen: 19, 'ficción': 20, harem: 21, webtoon: 25,
  'histórico': 27, 'músical': 30, 'ciencia ficción': 31, 'shōjo-ai': 32, josei: 33, magia: 34, 'artes marciales': 35, horror: 36, demonios: 37,
  supervivencia: 38, 'recuentos de la vida': 39, 'shōnen ai': 40, militar: 41, eroge: 42, isekai: 43,
};

/** @param {{ file: string, id: string, name: string, site: string, languages: string[], about: string, icon?: string, rev?: number }} c @returns {Hon.Extension<number>} */
function mangaoni(c) {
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
  const seriesUrl = (/** @type {string} */ id) => SITE + '/' + id + '/';

  /** @param {ExtensionHost.Response} r @param {number} page @returns {Promise<Hon.Page<number>>} */
  async function cards(r, page) {
    /** @type {Map<string, Hon.Item>} */
    const seen = new Map();
    for (const row of await r.select('div._135yj, div._1bJU3', { href: 'a@href', title: 'img@alt', ...imgFields('img') })) {
      const id = /^https?:\/\/[^/]+\/([a-z]+\/[^/?#]+)/.exec(String(row.href || ''))?.[1];
      const title = clean(row.title);
      if (!id || id.startsWith('lector/') || !title || seen.has(id)) continue;
      const cover = bestImage(row, SITE + '/');
      seen.set(id, { id, title, url: seriesUrl(id), kind: 'series', thumb: cover ? { url: cover, headers: REF } : undefined });
    }
    const more = (await r.select('a[href$="p=' + (page + 1) + '"]')).length > 0;
    return { items: [...seen.values()], next: more && seen.size ? page + 1 : null };
  }

  return {
    manifest: {
      id: c.id,
      name: c.name,
      version: '1.' + MANGAONI_REVISION + '.' + (c.rev || 0),
      support: 'https://github.com/mtgims/hon-extensions',
      api: 1,
      description: c.about + ' from ' + BARE,
      icon: c.icon,
      site: SITE + '/',
      languages: c.languages,
      hosts: [BARE],
      rateLimits: [{ host: BARE, requests: 2, seconds: 1 }],
      links: [{ match: '^https?://(?:www\\.)?manga-oni\\.com/((?:manga|manhwa|manhua|oneshot|novela)/[^/?#]+)', id: '$1' }],
      sorts: [
        { key: 'id', label: 'Newest' },
        { key: 'visitas', label: 'Most viewed' },
        { key: 'nombre', label: 'A–Z' },
      ],
      feeds: [
        { key: 'latest', label: 'Latest updates' },
        { key: 'popular', label: 'Most viewed' },
        { key: 'new', label: 'Recently added' },
      ],
      filters: [
        { key: 'type', type: 'select', label: 'Type', default: '', options: options([['', 'Any'], ['0', 'Manga'], ['1', 'Manhwa'], ['3', 'Manhua'], ['2', 'One shot'], ['4', 'Novel']]) },
        { key: 'status', type: 'select', label: 'Status', default: '', options: options([['', 'Any'], ['1', 'Ongoing'], ['0', 'Completed']]) },
        { key: 'adult', type: 'select', label: 'Adult', default: '', options: options([['', 'Any'], ['0', 'Without'], ['1', 'Only']]) },
      ],
      capabilities: ['suggest'],
    },

    async search(q, cursor) {
      const page = cursor || 1;
      const f = q.filters, text = q.text.trim();
      /** @type {Record<string, number>} */
      const more = page > 1 ? { p: page } : {};
      if (q.feed === 'latest') return cards(await get(SITE + '/recientes', more), page);
      if (text) {
        if (q.include.length || f.type || f.status || f.adult) throw host.error('site', c.name + ' can’t search a title together with a genre or a filter.');
        return cards(await get(SITE + '/buscar', { q: text, ...more }), page);
      }
      if (q.include.length > 1) throw host.error('site', c.name + ' lists one genre at a time.');
      let genre;
      for (const t of q.include) {
        genre = /^(?:genre:|tag:|[^:]*$)/.test(t) ? MANGAONI_GENRES[tagName(t.slice(t.indexOf(':') + 1))] : undefined;
        if (!genre) throw host.error('site', c.name + ' has no genre "' + t + '".');
      }
      const sort = q.feed === 'popular' ? 'visitas' : q.feed === 'new' ? 'id' : q.sort || 'id';
      return cards(await get(SITE + '/directorio', {
        genero: genre || 'false', estado: String(f.status || 'false'), filtro: sort, tipo: String(f.type || 'false'), adulto: String(f.adult || 'false'),
        orden: sort === 'nombre' ? 'asc' : 'desc', ...more,
      }), page);
    },

    async item(id) {
      const url = seriesUrl(id);
      const r = await get(url);
      const [d] = await r.select('html', { title: 'h1.post-title', type: '.portada span', about: '#sinopsis', heading: '#sinopsis h3', ...imgFields('.portada img') });
      const title = clean(d?.title);
      if (!title) throw gone();
      const info = (await r.select('#info-i'))[0]?.html || '';
      /** @param {string} name */
      const fact = (name) => textOf(new RegExp('<strong>\\s*' + name + ':\\s*</strong>([\\s\\S]*?)(?:<br|<strong|$)', 'i').exec(info)?.[1] || '');
      const tags = (await r.select('#categ a')).map((a) => 'genre:' + tagName(a.text || ''));
      if (clean(d.type)) tags.push('type:' + tagName(d.type || ''));
      for (const a of fact('Autor').split(/\s*,\s*/)) if (a) tags.push('author:' + tagName(a));
      if (fact('Estado')) tags.push('status:' + tagName(fact('Estado')));
      const altTitles = [...new Set(fact('Alterno').split(/\s*,\s*/))].filter((x) => x && x !== title);
      /** @type {Hon.Chapter[]} */
      const chapters = [];
      for (const a of await r.select('#c_list a', { href: '@href', name: 'h3', number: '.timeago@data-num', time: '.timeago@datetime' })) {
        const ch = /\/lector\/[^/]+\/(\d+)/.exec(String(a.href || ''))?.[1];
        const number = Number(a.number);
        if (ch) chapters.push({ id: ch, title: clean(a.name), number: a.number && Number.isFinite(number) ? number : undefined, posted: parseDate(a.time), language: 'es' });
      }
      chapters.reverse();
      readingOrder(chapters);
      const cover = bestImage(d, url);
      return {
        id, title, url, kind: 'series', chapters,
        altTitle: altTitles[0],
        altTitles: altTitles.length ? altTitles : undefined,
        thumb: cover ? { url: cover, headers: REF } : undefined,
        tags: [...new Set(tags)],
        description: clean(clean(d.about).slice(clean(d.heading).length)) || undefined,
      };
    },

    async pages(req) {
      if (!req.chapter) throw host.error('site', 'Pick a chapter of this series.');
      const r = await get(SITE + '/lector/' + req.id.split('/')[1] + '/' + req.chapter + '/cascada/');
      const packed = /unicap\s*=\s*'([^']+)'/.exec(await r.text())?.[1] || '';
      const [folder, list] = String(await host.crypto.encode({ base64: packed }, 'utf8')).split('||');
      const files = /** @type {string[]} */ (JSON.parse((list || '').replace(/&quot;/g, '"') || '[]'));
      if (!files.length) throw host.error('site', c.name + ' has no pages for this chapter.');
      return files.map((f) => ({ url: folder + f, headers: REF }));
    },

    async suggest(text) {
      const t = tagName(text);
      return Object.keys(MANGAONI_GENRES).filter((g) => plain(g).includes(plain(t))).slice(0, 20).map((g) => ({ tag: 'genre:' + g }));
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

var extension = mangaoni({"file": "mangaoni", "id": "com.manga-oni", "name": "MangaOni", "site": "https://manga-oni.com", "languages": ["es"], "about": "Manga, manhwa and manhua in Spanish", "icon": "data:image/webp;base64,UklGRs4CAABXRUJQVlA4WAoAAAAQAAAAPwAAPwAAQUxQSAcBAAANGTFpitF3Ef0PTSPXkWzXVrx/L3r//4cO7z3ZPjnqrZfe0cJELDUp8kSHPGICJmArR07te+2pF9ZX6iXdxpDRWbWuG2+//M7tc1fcoTEQxo3Rds4Ll6AriGHgAEbDORtbCUOHoLWrcqgNkjImjmFCUohtS6UwEGTYBCQFj0lNaFKMHNlTMcV31Q7YQwH5NtF6pqc2gKPRP+JkLYiRBXog5fwafxBZYtpUNjEsNACuhOVGkA89XkOShQgxFZZsrw0hixBDbUynexEFlX6gSf/gR4azmAl1B/3jfzdJhhKpsn+0vB8MYxvk/SPitOgarCedH5B/qem0ZgYz1g87nimdVUSHCtJCAgBWUDggoAEAADAMAJ0BKkAAQAA+TSKNRCKiIRj9VAAoBMSgC+e9XMNsz5al++sB6l9tKlNRM68BWaBmIj8rk2RUKJ3V0evqm/n5H43bioshwYDaY2KgLhVwbHlx/q4GtAoGVOvy+xqEoYhY19x+tl1WPAAA/uwY4ZAuhiEkf/njvxZ5W8Bv/50P5g8weonHBEHLUN2qV2fPn5Ssxw8sujh98tPntmh/rWsTwRHPnr6B3YV+CanZCMe3HYa3BZo0wFJHfRs1ABmAFXvAyxd+HrJo/vD5gF86Jh4crwyKRubWoD3m7o/Ab1AtytD1cm9VrCMEsQl5mU6TAGjOtsh4soIKhj+45J8tPaeyAQpScBqXSOBvn7IYWNkLi/kb+neqOU4TThwRat5h/cXAvDU6oklgQlBYX3hZdSL3hqHM2145MXfZuPDWyAgy/wb/3hfhG9c+kCGiiMqCqb/l47MIzBISdgTykefaw0ESS+cbN4JonokuqDUgdnKxZKtvN0mEwMimAystMxOP9Eh7U1wFanMbmFw9+BY7wUYxoyG6yF3PXchvAUyfvwAA", "version": "1.1.0"});

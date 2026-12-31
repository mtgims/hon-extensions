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
// Code Arc (mangas.codearctraducciones.com, Next.js): /list and /ranking pages, a search API by
// name, and series whose data is in the page. Its pages answer only to a reader pass, a cookie the
// site gives in its own reader once it has checked the browser.
// Where the lists, the series data and the page API are: from Keiyoushi's Code Arc extension
// (https://github.com/keiyoushi/extensions-source, Apache License 2.0).

const CODEARC_REVISION = 1;

/** @param {{ file: string, id: string, name: string, site: string, languages: string[], about: string, icon?: string, rev?: number }} c @returns {Hon.Extension<number>} */
function codearc(c) {
  const SITE = c.site;
  const BARE = SITE.replace(/^https?:\/\/(?:www\.)?/, '');
  const DOMAIN = BARE.split('.').slice(-2).join('.');
  const PASS = 'codearc_reader';
  const gone = () => host.error('notFound', 'Not on ' + c.name + ' (removed, or a wrong link).');
  const seriesUrl = (/** @type {string} */ id) => SITE + '/' + id;
  /** @param {Array<[string, string]>} list */
  const options = (list) => list.map(([value, label]) => ({ value, label }));

  /** @param {ExtensionHost.Response} r */
  function checked(r) {
    if (r.ok) return r;
    if (r.status === 404) throw gone();
    if (r.status === 429) throw host.error('limit', c.name + ' asks to slow down. Try again in a minute.');
    throw host.error('site', c.name + ' answered ' + r.status + '.');
  }
  /** @param {string} path @param {ExtensionHost.FetchOptions['query']} [q] */
  const get = async (path, q) => checked(await host.fetch(SITE + path, { query: q, headers: { Referer: SITE + '/' } }));

  /** The page data Next.js sends in pieces, joined. @param {string} html */
  function flight(html) {
    let out = '';
    for (const m of html.matchAll(/self\.__next_f\.push\(\[1,("(?:[^"\\]|\\.)*")\]\)/g)) out += JSON.parse(m[1]);
    return out;
  }

  /** The object or list in `data` that starts at `from`. @param {string} data @param {number} from @returns {any} */
  function jsonAt(data, from) {
    let depth = 0;
    let quoted = false;
    for (let i = from; i < data.length; i++) {
      const ch = data[i];
      if (quoted) {
        if (ch === '\\') i++;
        else if (ch === '"') quoted = false;
      } else if (ch === '"') quoted = true;
      else if (ch === '{' || ch === '[') depth++;
      else if ((ch === '}' || ch === ']') && --depth === 0) return JSON.parse(data.slice(from, i + 1));
    }
    return null;
  }

  /** A long text the data keeps apart, as `$ref`. @param {string} data @param {any} value */
  function longText(data, value) {
    const ref = /^\$([0-9a-f]+)$/.exec(String(value || ''));
    if (!ref) return String(value || '');
    const at = new RegExp('(?:^|\\n)' + ref[1] + ':T([0-9a-f]+),').exec(data);
    if (!at) return '';
    // Its length is in UTF-8 bytes.
    let left = parseInt(at[1], 16);
    let out = '';
    for (const ch of data.slice(at.index + at[0].length)) {
      const code = ch.codePointAt(0) || 0;
      left -= code < 0x80 ? 1 : code < 0x800 ? 2 : code < 0x10000 ? 3 : 4;
      if (left < 0) break;
      out += ch;
    }
    return out;
  }

  /** The number its lists use, in six digits; the search gives a name too, for the same title. @param {any} m */
  const idOf = (m) => (Number.isInteger(m.id) ? String(m.id).padStart(6, '0') : String(m.slug));

  /** @param {string} url */
  const coverUrl = (url) => (url.startsWith('r2://data/') ? 'https://data.' + DOMAIN + '/' + url.slice(10) : url.startsWith('/uploads/') ? 'https://cdn.' + DOMAIN + '/' + url.slice(9) : resolveUrl(url, SITE + '/'));

  /** Its genres, from its list page. @returns {Promise<Array<{ slug: string, nombre: string }>>} */
  async function genres() {
    const kept = await host.cache.get('genres');
    if (kept) return /** @type {any} */ (kept);
    const data = flight(await (await get('/list')).text());
    const at = data.indexOf('"genres":[{"slug"');
    const list = at < 0 ? [] : jsonAt(data, at + 9);
    if (list.length) await host.cache.set('genres', list, 86400);
    return list;
  }

  /** @param {string} id @param {string} number @param {number} offset */
  const readerPages = (id, number, offset) => host.fetch(SITE + '/api/mangas/reader-pages', {
    query: { slug: id, capitulo: number, offset, limit: 100 }, headers: { Referer: SITE + '/reader/' + id + '/' + number + '/cascade' },
  });

  return {
    manifest: {
      id: c.id,
      name: c.name,
      version: '1.' + CODEARC_REVISION + '.' + (c.rev || 0),
      support: 'https://github.com/mtgims/hon-extensions',
      api: 1,
      description: c.about + ' from ' + BARE,
      icon: c.icon,
      site: SITE + '/',
      languages: c.languages,
      adult: true,
      hosts: [DOMAIN],
      rateLimits: [{ host: BARE, requests: 2, seconds: 1 }],
      links: [
        { match: '^https?://mangas\\.codearctraducciones\\.com/reader/([^/?#]+)', id: '$1' },
        { match: '^https?://mangas\\.codearctraducciones\\.com/(?!(?:list|ranking|generos|random|suscripcion|creador|serie|personaje|scan|traductor|contacto-scan|api)(?:[/?#]|$))([^/?#]+)/?(?:[?#]|$)', id: '$1' },
      ],
      sorts: [
        { key: 'latest', label: 'Latest' },
        { key: 'popular_day', label: 'Popular today' },
        { key: 'popular_week', label: 'Popular this week' },
        { key: 'popular_month', label: 'Popular this month' },
        { key: 'popular_all', label: 'Popular of all time' },
      ],
      feeds: [
        { key: 'latest', label: 'Latest updates' },
        { key: 'popular_week', label: 'Popular this week' },
        { key: 'popular_all', label: 'Popular of all time' },
      ],
      filters: [
        { key: 'type', type: 'select', label: 'Type', default: '', options: options([['', 'Any'], ['1', 'Doujinshi'], ['2', 'Manga'], ['3', 'Manhwa'], ['4', 'Manhua'], ['5', 'Comic'], ['6', 'Collection'], ['7', 'Artist CG']]) },
        { key: 'format', type: 'select', label: 'Format', default: '', options: options([['', 'Any'], ['serie', 'Series'], ['oneshot', 'One-shot']]) },
      ],
      capabilities: ['suggest'],
    },

    async search(q, cursor) {
      const text = q.text.trim();
      if (text) {
        if (q.include.length || q.filters.type || q.filters.format) throw host.error('site', c.name + ' searches by name alone, or by genres and filters without a name.');
        const d = await (await get('/api/mangas/search', { q: text, limit: 50 })).json();
        /** @type {Hon.Item[]} */
        const items = (d.items || []).map((/** @type {any} */ m) => ({ id: idOf(m), title: clean(m.titulo), url: seriesUrl(idOf(m)), kind: 'series', thumb: m.portada ? { url: coverUrl(m.portada) } : undefined }));
        return { items, next: null };
      }
      const page = cursor || 1;
      const sort = q.feed || q.sort || 'latest';
      /** @type {Record<string, string | number>} */
      const p = { page };
      if (sort !== 'latest') p.sort = sort;
      if (q.filters.type) p.tipo = String(q.filters.type);
      if (q.filters.format) p.formato = String(q.filters.format);
      const wanted = [];
      for (const t of q.include) {
        const slug = slugify(t.slice(t.indexOf(':') + 1));
        const g = /^(?:genre:|tag:|[^:]*$)/.test(t) && (await genres()).find((x) => x.slug === slug || slugify(x.nombre) === slug);
        if (!g) throw host.error('site', c.name + ' has no genre "' + t + '".');
        wanted.push(g.slug);
      }
      if (wanted.length) p.generos = wanted.join(',');
      const r = await get('/list', p);
      /** @type {Map<string, Hon.Item>} */
      const seen = new Map();
      for (const a of await r.select('a.group.overflow-hidden[href][aria-label]', { href: '@href', title: '@aria-label', src: 'picture img@src' })) {
        const id = /^https?:\/\/[^/]+\/([^/?#]+)$/.exec(resolveUrl(String(a.href || ''), SITE + '/'))?.[1];
        if (id && !seen.has(id)) seen.set(id, { id, title: clean(a.title), url: seriesUrl(id), kind: 'series', thumb: a.src ? { url: resolveUrl(a.src, SITE + '/') } : undefined });
      }
      const more = (await r.select('button[aria-label="Pagina siguiente"]:not([disabled])')).length > 0;
      return { items: [...seen.values()], next: more && seen.size ? page + 1 : null };
    },

    async item(id) {
      let html = await (await get('/' + id)).text();
      // A name's address answers with the number's one, inside the page.
      const moved = /NEXT_REDIRECT;[a-z]+;([^;"\\]+);/.exec(html)?.[1];
      if (moved) {
        const path = resolveUrl(moved, SITE + '/').slice(SITE.length);
        if (path.startsWith('/')) html = await (await get(path)).text();
      }
      const data = flight(html);
      const at = data.search(/\{(?:"empresaId":\d+,)?"mangaId":\d+,"mangaSlugValue":/);
      const m = at < 0 ? null : jsonAt(data, at);
      if (!m?.titulo) throw gone();
      const slug = String(m.mangaSlugValue);
      const title = clean(m.titulo);
      /** @type {string[]} */
      const tags = [];
      /** @type {Array<[string, any]>} */
      const lists = [['genre', m.tagsData], ['artist', m.artistaData], ['parody', m.seriesData], ['character', m.personajesData]];
      for (const [ns, list] of lists) for (const x of Array.isArray(list) ? list : []) if (clean(x.name)) tags.push(ns + ':' + tagName(x.name));
      if (m.tipoLabel) tags.push('type:' + tagName(m.tipoLabel));
      if (m.estadoLabel) tags.push('status:' + tagName(m.estadoLabel));
      const group = clean(m.mainGrupo);
      /** @type {Hon.Chapter[]} */
      const chapters = (Array.isArray(m.chapters) ? m.chapters : []).map((/** @type {any} */ ch) => {
        const number = Number(ch.numero);
        const name = clean(ch.titulo);
        const label = 'Capítulo ' + ch.numero + (name && name !== title ? ': ' + name : '');
        return { id: String(ch.numero), title: ch.is_exclusive ? 'Locked: ' + label : label, number: Number.isFinite(number) ? number : undefined, posted: ch.created_at || undefined, language: 'es', groups: group ? [group] : undefined };
      });
      chapters.sort((a, b) => (a.number ?? Infinity) - (b.number ?? Infinity));
      return {
        id: slug, title, url: seriesUrl(slug), kind: 'series', chapters,
        thumb: m.portadaUrl ? { url: coverUrl(m.portadaUrl) } : undefined,
        tags: [...new Set(tags)],
        description: textOf(longText(data, m.sipnosis)) || undefined,
      };
    },

    async pages(req) {
      if (!req.chapter) throw host.error('site', 'Pick a chapter of this series.');
      const [id, number] = [req.id, req.chapter];
      let r = await readerPages(id, number, 0);
      if (r.status === 403) {
        const why = (await r.json().catch(() => null))?.error;
        if (why !== 'READER_ACCESS_REQUIRED') throw host.error('site', c.name + ' refused this chapter' + (why ? ' (' + why + ').' : '.'));
        await host.browser.check(SITE + '/reader/' + id + '/' + number + '/cascade', { cookies: [PASS] });
        r = await readerPages(id, number, 0);
      }
      const first = await checked(r).json();
      const items = [...(first.items || [])];
      while (items.length && items.length < Number(first.total)) {
        const more = (await checked(await readerPages(id, number, items.length)).json()).items || [];
        if (!more.length) break;
        items.push(...more);
      }
      if (!items.length) throw host.error('site', c.name + ' has no pages for this chapter.');
      const urls = items.sort((a, b) => a.orden - b.orden).map((p) => resolveUrl(p.imagen_url, SITE + '/'));
      // The picture server wants the pass too, and a check leaves it for the site's own host alone.
      const pass = (await host.cookies.get(SITE + '/'))[PASS];
      const servers = new Set(urls.map((u) => /^https:\/\/[^/]+\//.exec(u)?.[0]).filter((u) => u && u !== SITE + '/' && u.endsWith('.' + DOMAIN + '/')));
      if (pass) for (const server of servers) await host.cookies.set(String(server), { name: PASS, value: pass, path: '/', secure: true });
      return urls.map((url) => ({ url, headers: { Referer: SITE + '/' } }));
    },

    async suggest(text) {
      const t = slugify(text);
      return (await genres()).filter((g) => g.slug.includes(t)).slice(0, 20).map((g) => ({ tag: 'genre:' + tagName(g.nombre) }));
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

var extension = codearc({"file": "codearc", "id": "com.codearctraducciones", "name": "Code Arc", "site": "https://mangas.codearctraducciones.com", "languages": ["es"], "about": "Adult doujinshi, comics and manga in Spanish", "icon": "data:image/webp;base64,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", "version": "1.1.0"});

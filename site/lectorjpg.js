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
// LectorJPG, built with SvelteKit: lists are its remote functions (/_app/remote/<file>/<function>
// with a devalue payload), /series/<name>/__data.json has the chapters, /read/<name>/<number>/__data.json the pages.

const LECTORJPG_REVISION = 1;

/** @param {{ file: string, id: string, name: string, site: string, languages: string[], about: string, icon?: string, rev?: number }} c @returns {Hon.Extension<string>} */
function lectorjpg(c) {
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
  /** The files its functions are in, by the hash SvelteKit gives each. */
  const LATEST = 'ltwph1/getLastestUpdatedSeries', SERIES = 'xkl77u/getSeries', GENRES = 'xkl77u/getGenres';
  const seriesUrl = (/** @type {string} */ id) => SITE + '/series/' + id;

  /** Values from devalue's flat list, where every value is an index into it. @param {any[]} flat */
  function unflatten(flat) {
    /** @type {Map<number, any>} */
    const done = new Map();
    /** @param {number} i @returns {any} */
    const at = (i) => {
      if (i < 0) return undefined;
      if (done.has(i)) return done.get(i);
      const v = flat[i];
      if (!v || typeof v !== 'object') return v;
      /** @type {any} */
      const out = Array.isArray(v) ? [] : {};
      done.set(i, out);
      for (const k of Object.keys(v)) out[k] = at(v[/** @type {any} */ (k)]);
      return out;
    };
    return at(0);
  }

  /** @param {Record<string, string | number | string[]>} args */
  function flatten(args) {
    /** @type {any[]} */
    const flat = [{}];
    for (const [k, v] of Object.entries(args)) {
      flat[0][k] = flat.length;
      if (Array.isArray(v)) {
        const at = flat.length;
        flat.push(v.map((_, i) => at + 1 + i), ...v);
      } else flat.push(v);
    }
    return JSON.stringify(flat);
  }

  /** @param {string} name @param {Record<string, string | number | string[]>} [args] */
  async function remote(name, args) {
    const payload = args && String(await host.crypto.encode({ utf8: flatten(args) }, 'base64url')).replace(/=+$/, '');
    const r = await (await get(SITE + '/_app/remote/' + name, payload ? { payload } : undefined)).json();
    if (r.type !== 'result') throw host.error('site', c.name + ' refused the list' + (r.error?.message ? ': ' + r.error.message : '.'));
    return unflatten(JSON.parse(r.result));
  }

  /** @param {string} path */
  async function data(path) {
    const r = await (await get(SITE + path + '/__data.json')).json();
    const node = r.nodes?.[r.nodes.length - 1];
    if (!node?.data) throw gone();
    return unflatten(node.data);
  }

  /** @param {any} s @returns {Hon.Item} */
  const card = (s) => ({ id: s.slug, title: clean(s.name), url: seriesUrl(s.slug), kind: 'series', thumb: s.cover_url ? { url: s.cover_url, headers: REF } : undefined });

  /** @returns {Promise<Array<{ name: string, slug: string }>>} */
  async function genres() {
    /** @type {Array<{ name: string, slug: string }> | null} */
    const kept = await host.cache.get('genres');
    if (kept) return kept;
    const list = (await remote(GENRES)).map((/** @type {any} */ g) => ({ name: clean(g.name), slug: g.slug }));
    await host.cache.set('genres', list, 86400);
    return list;
  }

  return {
    manifest: {
      id: c.id,
      name: c.name,
      version: '1.' + LECTORJPG_REVISION + '.' + (c.rev || 0),
      support: 'https://github.com/mtgims/hon-extensions',
      api: 1,
      description: c.about + ' from ' + BARE,
      icon: c.icon,
      site: SITE + '/',
      languages: c.languages,
      hosts: [BARE],
      rateLimits: [{ host: BARE, requests: 2, seconds: 1 }],
      links: [{ match: '^https?://(?:www\\.)?visorjpg\\.lat/(?:series|read)/([^/?#]+)', id: '$1' }],
      feeds: [
        { key: 'latest', label: 'Latest updates' },
        { key: 'new', label: 'Recently added' },
      ],
      capabilities: ['suggest'],
    },

    async search(q, cursor) {
      const text = q.text.trim();
      /** @type {Record<string, string | number | string[]>} */
      const args = {};
      if (cursor) args.cursor = cursor;
      let name = LATEST;
      if (q.feed !== 'latest') {
        name = SERIES;
        args.perPage = 28;
        if (text) args.name = text;
        const slugs = [];
        for (const t of q.include) {
          const g = /^(?:genre:|tag:|[^:]*$)/.test(t) && (await genres()).find((x) => tagName(x.name) === tagName(t.slice(t.indexOf(':') + 1)));
          if (!g) throw host.error('site', c.name + ' has no genre "' + t + '".');
          slugs.push(g.slug);
        }
        if (slugs.length) args.genres = slugs;
      }
      const r = await remote(name, args);
      return { items: r.data.map(card), next: r.next_cursor || null };
    },

    async item(id) {
      const { serie: s } = await data('/series/' + id);
      if (!s) throw gone();
      const tags = (s.genres || []).map((/** @type {any} */ g) => 'genre:' + tagName(g.name));
      if (s.type) tags.push('type:' + tagName(s.type));
      if (s.status) tags.push('status:' + tagName(s.status));
      /** @type {Hon.Chapter[]} */
      const chapters = [];
      const seasons = [...(s.seasons || [])].sort((a, b) => a.number - b.number);
      for (const season of seasons) {
        for (const ch of [...season.chapters].sort((a, b) => a.number - b.number)) {
          const name = 'Capítulo ' + ch.number + (ch.name ? ': ' + clean(ch.name) : '');
          chapters.push({ id: String(ch.id), title: seasons.length > 1 ? 'Temporada ' + season.number + ', ' + name.toLowerCase() : name, number: Number(ch.number), posted: parseDate(ch.published_at || ch.created_at), language: 'es' });
        }
      }
      return { ...card(s), tags, description: textOf(s.description) || undefined, chapters };
    },

    async pages(req) {
      if (!req.chapter) throw host.error('site', 'Pick a chapter of this series.');
      const urls = (await data('/read/' + req.id + '/' + req.chapter)).currentChapter?.images || [];
      if (!urls.length) throw host.error('site', c.name + ' has no pages for this chapter.');
      return urls.map((/** @type {string} */ url) => ({ url, headers: REF }));
    },

    async suggest(text) {
      const t = tagName(text);
      return (await genres()).filter((g) => tagName(g.name).includes(t)).slice(0, 20).map((g) => ({ tag: 'genre:' + tagName(g.name) }));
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

var extension = lectorjpg({"file": "lectorjpg", "id": "lat.visorjpg", "name": "LectorJPG", "site": "https://visorjpg.lat", "languages": ["es"], "about": "Manhwa in Spanish", "icon": "data:image/webp;base64,UklGRoQEAABXRUJQVlA4WAoAAAAQAAAAPwAAPwAAQUxQSJ8CAAABkERt2/E4TzTI2LZt27bVNqht27Zt27Zt2+6YmXeR02T+nC67iIgJwP/BVfIDmFOPMeRHpaZG6AAwTC6P15XN/ddOrjxmAy3lSakdlFPT3Fx/wg3x15uaG88EyuRbfYgHgGOoJ6VtyEF+U3seoG7MB5TVObocFNEUEe3otpeWeryoHJ+zQLKdK9tBHmCx5MmDUWrKfW4/XyZ+1vp+i17R+Vcn01ljjy19kIZCmiyknvCrOTOHhgKswmjIpbS2cuLKBlFJ4/3t5wXn6OzQ7N+vt339FHaQ3q72QiFNEdLcwBm05WSlF4LEgjxN2Q7x4PD5+eBpTdu2VwZDE32pEAsbUyGgSQfq0wAUSDXVt96PPvHbDWtaWuri5HL79XLlimUVB77aAuhH+Vhf6YmYpoWHPlmBhxKaJKSDgzrYYCH1gFXalbowmarer1re5erzeL/ersNpSdEoYzEtiRpAW/IOSgQHP1l22CXYR0IB9QGAiB/fRmROqz+hJYv90+YWWp/xvPLn+wSTQy2S1x6OD+mBz9oGSe1C7U2PjTrXkuSQQWGdWIpV/lzS0njCG7KyvZISEyxhX1rhxoZedjt3FlxKg9lqCYJIFdj7sXnhwhx9aEXpSQHWucJ4bfybWXpqTGnpMMMf/mCjFjNWx2925DAhltBsHjNae6kyngH2lm+1hwyYcX3w8/doBhATNYtWaTJheaqpS7IXE4D+blqh23bWh2kKD0yb76O9Tm0VfInmqoF5o9WtT8pU20Kr58f6cXwoIr/vl+bdCXx5NHNP0rMSDhQ0cHtj/dGubup/0/Ttf6G5crEjFFclfecf+nFh2VBRUUnHkWuuVdLnleEcKLSS3+BDb+tJWlL9dHs3ZzYUX9kiJE/cq0f7dF8jDv5jCgBWUDggvgEAABAMAJ0BKkAAQAA+SSCLRCKiIRr67MwoBIS1AGkT8b2Ph3OHO6OTl87v677QO0BttvMB+uHUv87fqFOfX9lDyoAo2l1RlDBW7YToBfNe3DAjqDIRr3JvSvB39zEL7xjAqCj+PuNCrxRSAAD+/qU2LDr3H8aWBS072J/et/st5sJLzM2ppnecE0sUH/MlMcv1s//4iIL1YxHC+3Jdn9jfT+/i6iT+/lo2Pd4h6UGX1OSf9DnHJani/2eNZL8Q0X3FoHKfSZAD/9IazVLC6SRz6bXhi0I4xtoydeGb/+1VykofIGfv/2b9Q5LpPPdPLB/SzDRxcp8R11OQnlpR6MT0G6D6RjLo6OIncRa5vxxuMuelvMv/qWfx9/qmVLtroBJfGQFcrz/Y3/+RRc2tlO4q4rZn/FgJ6DwzYXEs5dwYUqwgLGaCo8BP7QJUJ3MVvBCH++uNYC+GQb/zHvBVX/+lgHcUWGrciy/R9nRSesWH9vq/q51vbiMt8LsACgIVgiz23jaQnUcN9RH/wqb3jY5WMl0LhWRL2jj/Pn3WX/F94Ad+FaEocUtvUx5sKMcteySfeHxBHbRzlZvmeAAAAAAA", "version": "1.1.0"});

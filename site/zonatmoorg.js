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
// Zonatmo.org: /biblioteca (search and filters), /ultimas-subidas (latest uploads),
// /library/<type>/<number>/<name> (any name leads to the right one), /view_uploads/<number>.

const ZONATMOORG_REVISION = 1;

/** @param {{ file: string, id: string, name: string, site: string, languages: string[], about: string, icon?: string, rev?: number }} c @returns {Hon.Extension<number>} */
function zonatmoorg(c) {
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
  const seriesUrl = (/** @type {string} */ id) => SITE + '/library/' + id + '/x';

  /** @param {string} id @param {string} title @param {string | undefined} cover @returns {Hon.Item} */
  const card = (id, title, cover) => ({ id, title, url: seriesUrl(id), kind: 'series', thumb: cover ? { url: resolveUrl(cover, SITE + '/'), headers: REF } : undefined });

  /** @param {ExtensionHost.Response} r @param {Map<string, Hon.Item>} seen @param {number} page */
  async function paged(r, seen, page) {
    const more = (await r.select('a[href*="page=' + (page + 1) + '"]')).length > 0;
    return { items: [...seen.values()], next: more && seen.size ? page + 1 : null };
  }

  /** The library's genres, by name. @returns {Promise<Record<string, string>>} */
  async function genres() {
    /** @type {Record<string, string> | null} */
    const kept = await host.cache.get('genres');
    if (kept) return kept;
    const r = await get(SITE + '/biblioteca');
    /** @type {Record<string, string>} */
    const out = {};
    for (const g of await r.select('#books-genders label', { for: '@for', name: '' })) {
      const n = /gender_(\d+)/.exec(String(g.for || ''))?.[1];
      if (n && g.name) out[tagName(g.name)] = n;
    }
    await host.cache.set('genres', out, 86400);
    return out;
  }

  /** @param {number} page @returns {Promise<Hon.Page<number>>} */
  async function latest(page) {
    const r = await get(SITE + '/ultimas-subidas', page > 1 ? { page } : undefined);
    /** @type {Map<string, Hon.Item>} */
    const seen = new Map();
    for (const u of await r.select('.upload-file-row', { type: '@data-zt-type', title: '.upc__title', cover: 'img.upc__img@src' })) {
      // An upload links only to its chapter; its cover's address holds the series' number.
      const n = /\/tc\/(\d+)-/.exec(String(u.cover || ''))?.[1];
      const id = u.type + '/' + n;
      if (n && u.type && u.title && !seen.has(id)) seen.set(id, card(id, clean(u.title), u.cover || undefined));
    }
    return paged(r, seen, page);
  }

  return {
    manifest: {
      id: c.id,
      name: c.name,
      version: '1.' + ZONATMOORG_REVISION + '.' + (c.rev || 0),
      support: 'https://github.com/mtgims/hon-extensions',
      api: 1,
      description: c.about + ' from ' + BARE,
      icon: c.icon,
      site: SITE + '/',
      languages: c.languages,
      hosts: [BARE],
      rateLimits: [{ host: BARE, requests: 2, seconds: 1 }],
      links: [{ match: '^https?://(?:www\\.)?zonatmo\\.org/library/([^/?#]+/\\d+)', id: '$1' }],
      sorts: options([['likes_count', 'Most liked'], ['score', 'Best rated'], ['creation', 'Newest'], ['release_date', 'Release date'], ['num_chapters', 'Chapters'], ['alphabetically', 'A–Z']])
        .map(({ value, label }) => ({ key: value, label })),
      feeds: [
        { key: 'latest', label: 'Latest updates' },
        { key: 'popular', label: 'Most liked' },
        { key: 'new', label: 'Recently added' },
      ],
      filters: [
        {
          key: 'type', type: 'select', label: 'Type', default: '',
          options: options([['', 'Any'], ['manga', 'Manga'], ['manhwa', 'Manhwa'], ['manhua', 'Manhua'], ['webtoon', 'Webtoon'], ['comic', 'Comic'], ['one_shot', 'One shot'], ['doujinshi', 'Doujinshi'], ['oel', 'OEL'], ['novel', 'Novel']]),
        },
        {
          key: 'demography', type: 'select', label: 'Demographic', default: '',
          options: options([['', 'Any'], ['seinen', 'Seinen'], ['shoujo', 'Shoujo'], ['shounen', 'Shounen'], ['josei', 'Josei'], ['kodomo', 'Kodomo']]),
        },
        {
          key: 'status', type: 'select', label: 'Status', default: '',
          options: options([['', 'Any'], ['ongoing', 'Ongoing'], ['completed', 'Completed'], ['ended', 'Ended'], ['hiatus', 'On hiatus'], ['cancelled', 'Cancelled']]),
        },
      ],
      capabilities: ['suggest'],
    },

    async search(q, cursor) {
      const page = cursor || 1;
      const f = q.filters, text = q.text.trim();
      if (q.feed === 'latest') return latest(page);
      const sort = q.feed === 'popular' ? 'likes_count' : q.feed === 'new' ? 'creation' : q.sort || 'likes_count';
      /** @type {Record<string, string | string[]>} */
      const p = { _pg: '1', order_item: sort, order_dir: sort === 'alphabetically' ? 'asc' : 'desc' };
      if (text) p.title = text;
      for (const key of ['type', 'demography', 'status']) if (f[key]) p[key] = String(f[key]);
      for (const [field, list] of /** @type {Array<[string, string[]]>} */ ([['genders[]', q.include], ['exclude_genders[]', q.exclude]])) {
        const numbers = [];
        for (const t of list) {
          const at = t.indexOf(':'), ns = at < 0 ? 'genre' : t.slice(0, at), name = tagName(t.slice(at + 1));
          if (ns === 'author' && field === 'genders[]' && !p.title) {
            p.filter_by = 'author';
            p.title = name;
            continue;
          }
          const n = ns === 'genre' || ns === 'tag' ? (await genres())[name] : undefined;
          if (!n) throw host.error('site', c.name + ' can’t search for "' + t + '"' + (ns === 'author' ? ' together with a title.' : '.'));
          numbers.push(n);
        }
        if (numbers.length) p[field] = numbers;
      }
      if (page > 1) p.page = String(page);
      const r = await get(SITE + '/biblioteca', p);
      /** @type {Map<string, Hon.Item>} */
      const seen = new Map();
      for (const e of await r.select('div.element', { href: 'a@href', title: 'h4@title', cover: 'img.cover-bg-img@src' })) {
        const id = /\/library\/([^/]+\/\d+)/.exec(String(e.href || ''))?.[1];
        if (id && e.title && !seen.has(id)) seen.set(id, card(id, clean(e.title), e.cover || undefined));
      }
      return paged(r, seen, page);
    },

    async item(id) {
      const r = await get(seriesUrl(id));
      const [d] = await r.select('html', { title: 'h1.zt-hd__title', alt: '.zt-hd__alt', cover: 'meta[property="og:image"]@content', state: '.zt-hd__state', about: '.zt-hd__syn' });
      const title = clean(d?.title);
      if (!title) throw gone();
      const tags = [];
      for (const [kind, sel] of [['type', '.zt-hd__kicker a'], ['demographic', '.zt-hd__kicker span:not(.zt-hd__state)'], ['genre', '.zt-hd__genre'], ['author', '.zt-hd__facts a[href*="filter_by=author"]']]) {
        for (const a of await r.select(sel)) if (clean(a.text)) tags.push(kind + ':' + tagName(a.text));
      }
      if (clean(d.state)) tags.push('status:' + tagName(d.state || ''));
      const altTitles = [...new Set(clean(d.alt).split(/\s*;\s*/))].filter((x) => x && x !== title);
      const cover = (await r.select('img[src*="/tc/' + id.split('/')[1] + '-"]', { src: '@src' }))[0]?.src || d.cover;
      /** @type {Hon.Chapter[]} */
      const chapters = [];
      const rows = await r.select('li.upload-link', { number: '@data-chapter-number', name: '.chapter-number', body: '.chapter-detail' });
      const uploads = await r.select('li.upload-link');
      for (const [i, row] of rows.entries()) {
        const name = clean(row.name);
        const date = parseDate(/\d{2}\/\d{2}\/\d{4}/.exec(String(row.body || ''))?.[0], 'dmy');
        const number = Number(row.number);
        for (const m of uploads[i].html.matchAll(/\/view_uploads\/(\d+)/g)) {
          if (!chapters.some((x) => x.id === m[1])) chapters.push({ id: m[1], title: name, number: row.number && Number.isFinite(number) ? number : undefined, posted: date, language: 'es' });
        }
      }
      chapters.reverse();
      readingOrder(chapters);
      return {
        ...card(id, title, cover || undefined),
        url: r.url,
        altTitle: altTitles[0],
        altTitles: altTitles.length ? altTitles : undefined,
        tags: [...new Set(tags)],
        description: clean(d.about) || undefined,
        chapters,
      };
    },

    async pages(req) {
      if (!req.chapter) throw host.error('site', 'Pick a chapter of this series.');
      const r = await get(SITE + '/view_uploads/' + req.chapter);
      const urls = (await r.select('img.reader-image', imgFields(''))).map((i) => bestImage(i, SITE + '/', 5000)).filter((u) => !!u);
      if (!urls.length) throw host.error('site', c.name + ' has no pages for this chapter.');
      return urls.map((u) => ({ url: /** @type {string} */ (u), headers: REF }));
    },

    async suggest(text) {
      const t = tagName(text);
      return Object.keys(await genres()).filter((g) => g.includes(t)).slice(0, 20).map((g) => ({ tag: 'genre:' + g }));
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

var extension = zonatmoorg({"file": "zonatmoorg", "id": "org.zonatmo", "name": "Zonatmo.org", "site": "https://zonatmo.org", "languages": ["es"], "about": "Manga, manhwa and manhua in Spanish", "icon": "data:image/webp;base64,UklGRuYGAABXRUJQVlA4INoGAACwHgCdASpAAEAAPk0ijUQioiEYDAWAKATEtgBOmW9aZ9m/ifox0/+46wiU3srx4eoDzAP1M6QHmA/V/9tPd0/uXqA/2XqAf3P/AelV7BnoAfsZ6ZX7sfCR/bf+h+4HtL3h796/G7r1PJPs3yreevEp9ufyP5UcgPqU8jf+E3xbLX+n4ye5S/1X5d8y1QA/PXng/7f+X8930D/2v8d8Bv61f831zPXwGr/oDoBT5sdsfJC3E5qvXFEvLW0FSH0+e8S+F3WuDGgoSDzPnQ0N5rt+1ab9IXVGcZcUT+YvnfIKvWhFCezj7VsGlhhmXhsLPNRiUC2mMnQUU8mphlUoAAD+/xM0YjD++6SE+TmNA6NxooCyW7ZmKMJ4JUF5mJenfX7En3VwLaw2jglSoDecOjOXKRCk6jRC5/fbJFKB4REzsaLXl9/I7SUz1ZdRyX5dftxQYJeT8/Do5QoKxrz4HOE1yPdkP1IBonl7eGNWvljxmtSMFTYAHM0qY97O2/sAZx8BaKC7I7wheOlbt/Dbxsvsf8vz47M4vyJRLnecPCz0prtekkTTjZOmq6kY8BpOowIEPz16O9lebBkQmvUQUk9RhzPcQU1cT7qRCfHUgF0WoVdtHR7eVN0gtYI6pKW+8/G27jrRMaP3ongllcLlbnsH59YvqJdevAJyfWpSv3bFMmmLfzHaNxvSpsF/9y/ktrX4qulgedKyriyWQBTuGookuygJoxhWJQwUw/FhH14nbYYO36sVisbBrWD+klcp6Wr/DIF8/14ViWMf04S2e9r32oi3L61W88f4GGpAvuJm5JXkD5E+a+jpjqnpj+bMTp/8plDlp+fZC6zqQZaOUPw2oKLoTNNvxh5sCf1EBb/nboEEmwvWuvYlBpf4TWusFYbRxMVd0v5jdqzOctJJQZWeA11eCCVwpz3I0iqYVB+EYfy+gLNcDIutGJGPJcI8kOQ/6vMdJEqXVsL7yNSAm/c6PepT8V2K97nqm+8xkIFNMBCh5LEGO1edEHrq12L5h9DuqMc6T+wO3D0vG9qnKz9/xCDAeKNdCsJ1u3DSO2ygV/iY22/QvSImRd2u2/zX+DipOA1xQj7YgRAG2wF+kIn+ZN/Gd6F2IMUrNmNMEyydlKvtgJATAhy5XkLT61TtszU9UiZqqm+OtkxoQPmTeneFavv4HA0KUmNm+zOprnBw6wNXWxasoXYajo+PdX0mAtzP5bjnAoTY21HWFZ/rY/Twxz6UG3wM1B0W45D8zbBYiHL5b4owOgqSAbKobV308sWdjF697UV6kJtBfxv5wuH/6sVP6Sgnz8H3HNUGdE5gIlsvzDd6/5l8j7xAlNlEZykjqtBx8IgM3YmdphzS5kP3gkv/kBATH6yOg0rtfp4meawOnORSR6TyLEZi0IEHQxC2FqHdoxAfBMf1PVXO8F227tV/PCTiHd0lxjoAr64ZGDGGyFz/kXlthw+1B/LQDt5QCmVEBFb17SRmYrOZr9uyKGls9QGr+DOla5r3Z/xkgv/Jr62cJ+FArwWWbY/Sv5Jmjn5Hl/Fy/A4aq0aT9NfZY1zLv5YJqqohf4fOkqpW38/7swd84/k1vlqI6vbIcg3kNmXd6bZTgYCFlaTEFlHf9Jlc50LC/Hxn4udcAmRMZ4jP8L9zoxOk7stcevURUaw+jhppy9b2tPCOoypD7p4Fwh5LTufAsR68pcRWc+3zud+n+sDCTF/PeE7ik4/6EONtxbOed+VZmvEtq0rg0Ew3WjDgr+Fjck76ywI5/8aL/iyRBqO5C2L1Apfrt4WusbUUbq6zAiplwNl+rZuGDTQvCGw9kXMp0Ei1xKqGvSA2LQhGe9UErxqHC11zQKXwmwy0qNG39864Q8DJEq+3DCu028pZ8mVomMCgLKiL6C0gHhC/C2g7mU4YJLrvRAb4pjaM1vd+HIg4hr6d7KEFFquqoPN7EzsYEGzkoDxSUxXxetdJPoq71SlTQ/DBs8RTDi1S76hUEklKH7Yf0sHtZfRcueIQe3tPLEqVuLCx+70UteHj8zA5qOc853thg/jJoyCMFuw5gYlXu2A/0r1Z4j/d9HhYYsRw/yp1futo8YauJJ8XtjQauRxTEdWA3dzo2MPyLFReG+hoHAFRSpfy1i/SO2H4e6BS0exYcktkQdOsPgSXv7aXcF2YxxJ3aBtePxA25n/cMFcO4RhKqJ9QnbflqLpw0mAWq7EIhfJhgB5NwTDmes97/87FAkSMTnZUeRQS7LACLU+l2eTJcPoz2U0RtJwGqDtSsQGaiu5R2OwHWWh2eVdmi2AX8X53HVD+ST8bS11UfjW0mP1kIb7Iy33YdQp6eFLFi50AAA==", "version": "1.1.0"});

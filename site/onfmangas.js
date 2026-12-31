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
// ONF Mangas: /mangas.php?page=&q=&tab=&generos[]=, /manga/<number>/<name> with every chapter as
// data in its script, /lector/<number>/<name> and /reader_pages.php.
// Based on Keiyoushi's extension (Apache-2.0) for the headers its reader's request needs.

const ONFMANGAS_REVISION = 1;

/** @param {{ file: string, id: string, name: string, site: string, languages: string[], about: string, icon?: string, rev?: number }} c @returns {Hon.Extension<number>} */
function onfmangas(c) {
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
  // An id is "<number>/<name>".
  const seriesUrl = (/** @type {string} */ id) => SITE + '/manga/' + id;

  /** Its genres' numbers, by name, from the catalogue's own form. @returns {Promise<Record<string, string>>} */
  async function genres() {
    /** @type {Record<string, string> | null} */
    const kept = await host.cache.get('genres');
    if (kept) return kept;
    /** @type {Record<string, string>} */
    const list = {};
    for (const row of await (await get(SITE + '/mangas.php')).select('label:has(input[name="generos[]"])', { id: 'input@value', name: '' })) {
      const name = tagName(row.name || '');
      if (name && row.id && !list[name]) list[name] = String(row.id);
    }
    if (Object.keys(list).length) await host.cache.set('genres', list, 86400);
    return list;
  }

  return {
    manifest: {
      id: c.id,
      name: c.name,
      version: '1.' + ONFMANGAS_REVISION + '.' + (c.rev || 0),
      support: 'https://github.com/mtgims/hon-extensions',
      api: 1,
      description: c.about + ' from ' + BARE,
      icon: c.icon,
      site: SITE + '/',
      languages: c.languages,
      hosts: [BARE],
      rateLimits: [{ host: BARE, requests: 2, seconds: 1 }],
      links: [{ match: '^https?://(?:www\\.)?onfmangas\\.com/manga/(\\d+/[^/?#]+)', id: '$1' }],
      feeds: [{ key: 'latest', label: 'Latest updates' }],
      filters: [
        { key: 'tab', type: 'select', label: 'Section', default: '', options: options([['', 'Any'], ['manga', 'Manga'], ['manhwa', 'Manhwa'], ['yuri', 'Yuri'], ['yaoi', 'Yaoi']]) },
      ],
      capabilities: ['suggest'],
    },

    async search(q, cursor) {
      const page = cursor || 1;
      /** @type {Record<string, string | number | string[]>} */
      const p = page > 1 ? { page } : {};
      if (q.text.trim()) p.q = q.text.trim();
      if (q.filters.tab) p.tab = String(q.filters.tab);
      const ids = [];
      for (const t of q.include) {
        const id = /^(?:genre:|tag:|[^:]*$)/.test(t) ? (await genres())[tagName(t.slice(t.indexOf(':') + 1))] : '';
        if (!id) throw host.error('site', c.name + ' has no genre "' + t + '".');
        ids.push(id);
      }
      if (ids.length) p['generos[]'] = ids;
      const r = await get(SITE + '/mangas.php', p);
      /** @type {Map<string, Hon.Item>} */
      const seen = new Map();
      for (const row of await r.select('article.manga-card', { href: 'a[href^="/manga/"]@href', alt: 'img@alt', cover: 'img@src', type: '.card-badge' })) {
        const id = /\/manga\/(\d+\/[^/?#]+)/.exec(String(row.href || ''))?.[1];
        const title = clean(row.alt).replace(/^Portada de /, '');
        if (id && title && !seen.has(id)) seen.set(id, { id, title, url: seriesUrl(id), kind: 'series', category: clean(row.type) || undefined, thumb: row.cover ? { url: resolveUrl(row.cover, SITE + '/'), headers: REF } : undefined });
      }
      const more = (await r.select('a[href*="page=' + (page + 1) + '"]')).length > 0;
      return { items: [...seen.values()], next: more && seen.size ? page + 1 : null };
    },

    async item(id) {
      const url = seriesUrl(id);
      const r = await get(url);
      const [d] = await r.select('html', { title: 'h1.manga-title', cover: 'img.manga-poster@src', about: '#mangaSynopsisText', type: '.manga-type-pill', state: '.manga-status-pill' });
      const title = clean(d?.title);
      if (!title) throw gone();
      const tags = (await r.select('a.genre-tag')).map((a) => 'genre:' + tagName(a.text || ''));
      for (const a of await r.select('a.author-link')) if (clean(a.text) && !/^desconocido$/i.test(clean(a.text))) tags.push('author:' + tagName(a.text || ''));
      if (clean(d.type)) tags.push('type:' + tagName(d.type || ''));
      if (clean(d.state)) tags.push('status:' + tagName(d.state || ''));
      const data = /chaptersData\s*=\s*(\[[\s\S]*?\]);\s*(?:const|let|var|<\/script)/.exec(await r.text())?.[1];
      /** @type {Hon.Chapter[]} */
      const chapters = [];
      for (const first of data ? JSON.parse(data) : []) {
        for (const v of [first, ...(first.otras_versiones || [])]) {
          const ch = /\/lector\/([^?#]+)/.exec(String(v.url || ''))?.[1];
          if (!ch || chapters.some((x) => x.id === ch)) continue;
          const number = Number(v.numero ?? first.numero), name = clean(v.titulo_str || v.titulo);
          chapters.push({
            id: ch, title: name || 'Capítulo ' + number, number: Number.isFinite(number) ? number : undefined, language: 'es',
            posted: v.fecha_subida ? String(v.fecha_subida).replace(' ', 'T') : undefined,
            groups: (v.grupos_list || []).map((/** @type {any} */ g) => clean(g.nombre)).filter(Boolean),
          });
        }
      }
      chapters.sort((x, y) => (x.number ?? 0) - (y.number ?? 0));
      return {
        id, title, url, kind: 'series', chapters,
        thumb: d.cover ? { url: resolveUrl(d.cover, url), headers: REF } : undefined,
        tags: [...new Set(tags)],
        description: clean(d.about) || undefined,
      };
    },

    async pages(req) {
      if (!req.chapter) throw host.error('site', 'Pick a chapter of this series.');
      const url = SITE + '/lector/' + req.chapter;
      // The page carries a ticket, which its script trades for the list of images.
      const html = await (await get(url)).text();
      const ticket = /onfReaderPagesPromise[\s\S]*?\}\)\("([^"]+)"\)/.exec(html)?.[1];
      if (!ticket) throw host.error('site', c.name + ' has no pages for this chapter.');
      const r = await host.fetch(SITE + '/reader_pages.php', {
        method: 'POST', json: { access: ticket },
        headers: { Referer: url, Origin: SITE, Accept: 'application/json', 'Sec-Fetch-Dest': 'empty', 'Sec-Fetch-Mode': 'cors', 'Sec-Fetch-Site': 'same-origin' },
      });
      if (!r.ok) throw host.error('site', c.name + ' answered ' + r.status + ' for this chapter’s pages.');
      const urls = ((await r.json()).pages || []).map((/** @type {any} */ p) => p?.src || p?.fallback).filter(Boolean);
      if (!urls.length) throw host.error('site', c.name + ' has no pages for this chapter.');
      return urls.map((/** @type {string} */ u) => {
        const at = resolveUrl(u, url);
        return at.startsWith(SITE + '/') ? { url: at, headers: { Referer: url } } : { url: at };
      });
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

var extension = onfmangas({"file": "onfmangas", "id": "com.onfmangas", "name": "ONF Mangas", "site": "https://onfmangas.com", "languages": ["es"], "about": "Manga, manhwa and manhua in Spanish", "icon": "data:image/webp;base64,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", "version": "1.1.0"});

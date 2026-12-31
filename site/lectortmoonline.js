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
// lectortmo.online: /api/mangas (search and filters), /api/genres, /api/mangas/<name> with every
// chapter and /api/chapters/<name>. Not the site behind lectortmo.vip.

const LECTORTMOONLINE_REVISION = 1;

/** @param {{ file: string, id: string, name: string, site: string, languages: string[], about: string, icon?: string, rev?: number }} c @returns {Hon.Extension<number>} */
function lectortmoonline(c) {
  const SITE = c.site;
  const BARE = SITE.replace(/^https?:\/\//, '');
  const gone = () => host.error('notFound', 'Not on ' + c.name + ' (removed, or a wrong link).');
  /** @param {Array<[string, string]>} list */
  const options = (list) => list.map(([value, label]) => ({ value, label }));

  /** @param {string} path @param {ExtensionHost.FetchOptions['query']} [query] @returns {Promise<any>} */
  async function api(path, query) {
    const r = await host.fetch(SITE + '/api/' + path, { query, headers: { Referer: SITE + '/', Accept: 'application/json' } });
    if (r.status === 404) throw gone();
    if (r.status === 429) throw host.error('limit', c.name + ' asks to slow down. Try again in a minute.');
    if (!r.ok) throw host.error('site', c.name + ' answered ' + r.status + '.');
    return r.json();
  }

  /** @returns {Promise<Array<{ slug: string, name: string }>>} */
  async function genres() {
    /** @type {Array<{ slug: string, name: string }> | null} */
    const kept = await host.cache.get('genres');
    if (kept) return kept;
    const list = (await api('genres')).map((/** @type {any} */ g) => ({ slug: g.slug, name: tagName(g.name) }));
    await host.cache.set('genres', list, 86400);
    return list;
  }

  /** @param {any} m @returns {Hon.Item} */
  function itemOf(m) {
    const tags = [];
    if (m.type) tags.push('type:' + tagName(m.type));
    if (m.status) tags.push('status:' + tagName(m.status));
    if (m.demography) tags.push('demographic:' + tagName(m.demography));
    for (const g of m.genres || []) tags.push('genre:' + tagName(g.name));
    for (const [kind, names] of [['author', m.author], ['artist', m.artist]]) if (clean(names)) tags.push(kind + ':' + tagName(names));
    if (m.adult) tags.push('other:adult');
    return { id: m.slug, title: clean(m.title), url: SITE + '/manga/' + m.slug, kind: 'series', thumb: m.cover ? { url: resolveUrl(m.cover, SITE + '/') } : undefined, tags: [...new Set(tags)] };
  }

  return {
    manifest: {
      id: c.id,
      name: c.name,
      version: '1.' + LECTORTMOONLINE_REVISION + '.' + (c.rev || 0),
      support: 'https://github.com/mtgims/hon-extensions',
      api: 1,
      description: c.about + ' from ' + BARE,
      icon: c.icon,
      site: SITE + '/',
      languages: c.languages,
      hosts: [BARE],
      rateLimits: [{ host: BARE, requests: 2, seconds: 1 }],
      links: [{ match: '^https?://(?:www\\.)?lectortmo\\.online/manga/([^/?#]+)', id: '$1' }],
      feeds: [
        { key: 'latest', label: 'Latest updates' },
        { key: 'popular', label: 'Most read' },
        { key: 'rating', label: 'Best rated' },
      ],
      filters: [
        { key: 'type', type: 'select', label: 'Type', default: '', options: options([['', 'Any'], ['Manga', 'Manga'], ['Manhwa', 'Manhwa'], ['Manhua', 'Manhua'], ['Novela', 'Novel']]) },
        { key: 'status', type: 'select', label: 'Status', default: '', options: options([['', 'Any'], ['En curso', 'Ongoing'], ['Finalizado', 'Completed'], ['Pausado', 'On hiatus']]) },
        { key: 'year', type: 'text', label: 'Year', default: '' },
      ],
      sorts: options([['date', 'Latest update'], ['views', 'Most read'], ['score', 'Best rated'], ['title', 'Title']]).map((o) => ({ key: o.value, label: o.label })),
      capabilities: ['suggest'],
    },

    async search(q, cursor) {
      const page = cursor || 1, f = q.filters, text = q.text.trim();
      if (q.include.length > 1) throw host.error('site', c.name + ' searches one genre at a time.');
      const order = q.sort || (q.feed === 'popular' ? 'views' : q.feed === 'rating' ? 'score' : 'date');
      /** @type {Record<string, string | number>} */
      const p = { page, per_page: 30 };
      if (!text || q.sort) p.order = order;
      if (text) p.q = text;
      for (const key of ['type', 'status', 'year']) if (f[key]) p[key] = String(f[key]).trim();
      for (const t of q.include) {
        const g = /^(?:genre:|tag:|[^:]*$)/.test(t) && (await genres()).find((x) => x.name === tagName(t.slice(t.indexOf(':') + 1)));
        if (!g) throw host.error('site', c.name + ' has no genre "' + t + '".');
        p.genre = g.slug;
      }
      const r = await api('mangas', p);
      const items = (r.data || []).map(itemOf);
      return { items, next: items.length && page < (r.meta?.last_page || 1) ? page + 1 : null };
    },

    async item(id) {
      const m = (await api('mangas/' + encodeURIComponent(id))).data;
      if (!m?.slug) throw gone();
      const alt = [...new Set([m.title_en, m.title_ja].map((x) => clean(x)).filter((x) => x && x !== clean(m.title)))];
      /** @type {Hon.Chapter[]} */
      const chapters = (m.chapters || []).map((/** @type {any} */ ch) => {
        const number = Number(ch.number);
        const plainTitle = 'Capítulo ' + ch.number;
        return {
          id: ch.slug,
          title: clean(ch.title) || plainTitle,
          number: ch.number !== null && ch.number !== '' && Number.isFinite(number) ? number : undefined,
          posted: ch.published_at || undefined,
          pages: ch.page_count || undefined,
          language: String(ch.lang || 'es').split('-')[0],
          groups: [ch.group_credit, ch.translator_credit].map((x) => (typeof x === 'string' ? clean(x) : clean(x?.name))).filter((x) => !!x),
        };
      });
      chapters.reverse();
      readingOrder(chapters);
      return { ...itemOf(m), chapters, altTitles: alt, description: clean(m.synopsis) || undefined };
    },

    async pages(req) {
      if (!req.chapter) throw host.error('site', 'Pick a chapter of this series.');
      const ch = (await api('chapters/' + encodeURIComponent(req.chapter))).data;
      if (ch?.reader_type === 'text') throw host.error('site', 'This chapter is text, which ' + c.name + ' shows on its own page.');
      const urls = (ch?.pages || []).filter((/** @type {unknown} */ u) => typeof u === 'string' && u);
      if (!urls.length) throw host.error('site', c.name + ' has no pages for this chapter.');
      return urls.map((/** @type {string} */ u) => ({ url: resolveUrl(u, SITE + '/') }));
    },

    async suggest(text) {
      const t = tagName(text);
      return [...new Set((await genres()).map((g) => g.name))].filter((g) => g.includes(t)).slice(0, 20).map((g) => ({ tag: 'genre:' + g }));
    },

    tests: {
      async 'the latest list has covers, and a series opens with chapters and pages'() {
        const r = await this.search(query({ feed: 'latest', filters: { type: 'Manga' } }), null);
        if (r.items.length < 10) throw new Error('only ' + r.items.length + ' listed');
        await opensOne(this, r.items, 'last');
      },
    },
  };
}

var extension = lectortmoonline({"file": "lectortmoonline", "id": "online.lectortmo", "name": "LectorTMO.online", "site": "https://lectortmo.online", "languages": ["es"], "about": "Manga, manhwa and manhua in Spanish", "icon": "data:image/webp;base64,UklGRs4FAABXRUJQVlA4IMIFAADwGwCdASpAAEAAPlEijUSjoiEWDAWYOAUEtgBOmUI7Y9E/ID8dPlApP9Q/A/448G0YPqk/lf2b8qvfH6gPMA/UP/O+ir6nPMp+rf7Te0f+x3uW/yHqAf2z+zdYB+pvsAfsN6YP7c/CH+5H7cezx/+M43/rvaf/VeiO8yHyX6fhX2CN7uyd3kRafKE/R/n3+k/Rs/5RpaFBIcvLBAzzriBICsvduuSaRYb57xRM1PR4Jl2FjBiprPy3qvX9z1elQ2MZtpcGxfW/V+0InJkmZGaopn5OJApyg4SU3uP3ch5+Jgt+DLNmVzGAAP3qc6G3efkiEJyeVxtWVU7srPlQpt15ZO8R07hVfn+EMaWx7wmZIAz/+AVydSo3G79BeuzejiIuZhHGw//u4TrqJbWP00MxDJc/u4Sv6GZKroh88X8XONSru/0b98d5JQFKioCJbrNnvRnX3O/msgO3+ARxpBL7DNv2groUHG/TG9b5PYEJGN8doHeSaIw44zoyDgz/6UEaPZcPPXQIEI0eaJUI6S+TK0zCT6vUhqvkwbj93b0WNEhmHCEl+yLDVoSyMbj90ril0nzZXBR1KjJFwNuI0wlid6xvhdUb9mWeP73Swl57DfvvbkHOte5dmqBOJFtvripcPl0bqcZu8fzACVH2iYj/SPo8+hPaT3PxiI3yUD5x3I/67ZyHWdAIt4YRxfebc1ghlV+vuoGPpLv9rfW+Q8jyJ46ZKCWgGBPJgB91TiDlWLRxrtp6Mx9lXhm+7BAsQ3mHUlu6fCe/+wOW2O2MkXDqqY0OtmQ+TwdxHOjue2W8tz7tuVj89LqU/mM/cUTAwDd0+PlBmWSROFx/qU65uVHBAPNzEk+c5mQYlq0BlTyL5ip0VnH9MkwtW0xsrMYZcJEn4vTNu8CuEg8zo5z0T7tO+YHappZr3eVyAi66gE5FOEk+WyipvjTbwNGv+DX6gmKFlAWywoA6/3M/+/eK12Bqzq2FDflJuhNZ49mIpbOeQeWzMcVEbvpWOrFtVsBKMvWJ6Z1jHeNx1Fwu8hv7ftBXz3cGPcbwNfpX7tKantH43MvxZ06xr58bzWNJPFcQzpocTivdvuT7Scvp/VCqdgPWP+6gyekFms/pp4USEzWASneLkReJ7S/hIbVU9GJs9Xrq7gWjsUN6jz6iM602UnS7/k9AarHr9dzb+3/k5KXYid7+1Ju7G611Be1hwVRH+Hl8c74t52utg2fTYPDh0AYHs/VSJSJ26HNNdMipVdHcgzYP4YPXTnsucQ24yfB26ll/oAiVtI6ZR2s9KnrM+VeWRuoZLzrUsdX80gyOeSgsBBOh5/mPgHzdiuM9vjN0/aVcOtoLu5+i1xmp0aIu6SNXlPJJm5FFj4rAPim4N/o4k8biwePEq0PAnnX2CT1M8mtjJOuon7syKyyybbHXSuuyi9q4uKeHrsezg7MrJImdRATzjauVLGa6k9WRz1VciGYMk9jeLGI4a+mu7hRuLARWJ8caQJTntxDua/4W90+1QPZ65grU+Zuim/xeAjofRjpPy8FWNvvYUnhxjZJxZQUTiANe0qfxVbJ09rY8X1Wfd69Kw9mpNsZYc5r0EuvUHeCeP7LIGflOs16YEld/zsQTC1IjiOpvbc3v+fct346yrzvtMIb8cd6fu3vuPRTjfWZfCF3K5HXEMQ81/A7bcKJrfpG8/Iov4mGuJ/u2vZOIyxpJ9nM6yMY/IvqbtEizCPR/4P3cMheUb8CXXE0T/vfRuvG4AiEi4qNsPopT16AI+S/sWLYO7s8qw70AvwqML38gUiqaurWL3tV+XUqtV3Mb7RxHyzBpwGy7Cu829E6Y2LbzgHeLdeQUIqjJLw0F+/3DQJVCJuYdWYI5VJay8NK+8OASAS16FqV5SA1JnUsyHhGQMo7iqZKP4wnTv35BUlt+pEuFLIVMZlImRKJAvgZe1C6jFO2YtLScFbNUYeKWa+AA", "version": "1.1.0"});

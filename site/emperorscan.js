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
// Imperio Manhwa and Coffee Manga, on the same reader. Each page carries its data as JSON; a
// chapter's page names only the first picture, and the reader itself asks for the rest, so those
// are read from the reader, in a page out of sight.

const IMPERIO_REVISION = 1;

/** @param {{ file: string, id: string, name: string, site: string, languages: string[], about: string, icon?: string, rev?: number, searchPath: string, chapterList: string, extended?: string, sections?: Array<[string, string]>, byChapters?: boolean }} c @returns {Hon.Extension<number>} */
function imperio(c) {
  const SITE = c.site;
  const BARE = SITE.replace(/^https?:\/\/(?:www\.)?/, '');
  const gone = () => host.error('notFound', 'Not on ' + c.name + ' (removed, or a wrong link).');
  const seriesUrl = (/** @type {string} */ id) => SITE + '/manga/' + id + '/';
  /** @param {Array<[string, string]>} list */
  const options = (list) => list.map(([value, label]) => ({ value, label }));
  /**
   * Every picture's address, once the reader has them all. A title the site opens page by page has
   * only one of them in the page, so it's read in the vertical mode of the reader's own menu.
   */
  const PAGES_JS = `(() => {
    const data = document.querySelector('script[data-page="app"]');
    if (!data) return document.readyState === 'complete' && document.title ? { refused: document.title } : null;
    const page = JSON.parse(data.textContent);
    if (page.component !== 'Reader/Chapter') return { locked: true };
    const mode = 'reader:mode:' + page.props.series.slug;
    if (localStorage.getItem(mode) !== 'vertical') {
      localStorage.setItem(mode, 'vertical');
      if (page.props.mode_default !== 'vertical') location.reload();
      return null;
    }
    const want = page.props.pages.length + (page.props.dims || []).length;
    const urls = [...document.querySelectorAll('.reader-pages img')].map((i) => (i.getAttribute('srcset') || '').split(',')
      .map((s) => s.trim().split(' ')).sort((x, y) => parseInt(y[1]) - parseInt(x[1]))[0][0]);
    return want && urls.length >= want && urls.every((u) => u.startsWith('https:')) ? { urls } : null;
  })()`;

  /** @param {string} path @param {ExtensionHost.FetchOptions['query']} [q] */
  async function get(path, q) {
    // The site's own switch for its second catalogue, so a search finds those titles too.
    if (c.extended) await host.cookies.set(SITE + '/', { name: 'cp', value: '3' });
    const r = await host.fetch(SITE + path, { query: q });
    if (r.ok) return r;
    if (r.status === 404) throw gone();
    if (r.status === 429) throw host.error('limit', c.name + ' asks to slow down. Try again in a minute.');
    throw host.error('site', c.name + ' answered ' + r.status + '.');
  }

  /** @param {string} path @param {ExtensionHost.FetchOptions['query']} [q] @returns {Promise<any>} the props of the page */
  async function props(path, q) {
    const [data] = await (await get(path, q)).select('script[data-page="app"]');
    if (!data) throw host.error('site', c.name + "'s pages have changed. The extension needs an update.");
    return JSON.parse(data.text || data.html).props;
  }

  /** @returns {Promise<Array<{ slug: string, name: string }>>} */
  async function genres() {
    const kept = await host.cache.get('genres');
    if (kept) return /** @type {any} */ (kept);
    const list = ((await props('/')).genres || []).map((/** @type {any} */ g) => ({ slug: g.slug, name: clean(g.name) }));
    if (list.length) await host.cache.set('genres', list, 86400);
    return list;
  }

  /** @param {any} s @param {'small' | 'large'} size */
  function picture(s, size) {
    const large = s.cover_canonical || s.cover_lg;
    const url = size === 'large' && large ? large : bestImage({ srcset: s.cover_srcset, src: s.cover }, SITE + '/', 400);
    return url ? { url } : undefined;
  }

  return {
    manifest: {
      id: c.id,
      name: c.name,
      version: '1.' + IMPERIO_REVISION + '.' + (c.rev || 0),
      support: 'https://github.com/mtgims/hon-extensions',
      api: 1,
      description: c.about + ' from ' + BARE,
      icon: c.icon,
      site: SITE + '/',
      languages: c.languages,
      hosts: [BARE],
      rateLimits: [{ host: BARE, requests: 1, seconds: 1 }],
      links: [{ match: '^https?://(?:www\\.)?' + BARE.replace(/\./g, '\\.') + '/manga/(?!page/)([^/?#]+)', id: '$1' }],
      sorts: [
        { key: 'reciente', label: 'Latest update' },
        { key: 'nuevas', label: 'Newest' },
        { key: 'vistas', label: 'Most viewed' },
        { key: 'valoradas', label: 'Top rated' },
        { key: 'seguidas', label: 'Most followed' },
        ...(c.byChapters ? [{ key: 'capitulos', label: 'Most chapters' }] : []),
        { key: 'alfabetico', label: 'A–Z' },
      ],
      feeds: [
        { key: 'reciente', label: 'Latest updates' },
        { key: 'vistas', label: 'Popular' },
        { key: 'nuevas', label: 'New titles' },
      ],
      filters: [
        { key: 'type', type: 'select', label: 'Type', default: '', options: options([['', 'Any'], ['manga', 'Manga'], ['manhwa', 'Manhwa'], ['manhua', 'Manhua'], ['webtoon', 'Webtoon'], ['novel', 'Novel']]) },
        { key: 'status', type: 'select', label: 'Status', default: '', options: options([['', 'Any'], ['ongoing', 'Ongoing'], ['completed', 'Completed'], ['hiatus', 'Hiatus'], ['cancelled', 'Cancelled']]) },
        ...(c.sections ? [/** @type {Hon.Filter} */ ({ key: 'section', type: 'select', label: 'Section', default: '', options: options([['', 'Any'], ...c.sections]) })] : []),
        ...(c.extended ? [/** @type {Hon.Filter} */ ({ key: 'catalogue', type: 'select', label: 'Catalogue', default: '', options: options([['', 'Main'], ['extended', 'Extended']]) })] : []),
      ],
      capabilities: ['suggest'],
    },

    async search(q, cursor) {
      const page = cursor || 1;
      const text = q.text.trim();
      /** @type {any} */
      let d;
      if (text) {
        if (q.include.length || ['type', 'status', 'section', 'catalogue'].some((k) => q.filters[k])) throw host.error('site', c.name + ' searches by name alone, or by genre and filters without a name.');
        d = await props('/' + c.searchPath + '/', { q: text, page: page > 1 ? page : null });
      } else {
        /** @type {Record<string, string>} */
        const p = { orden: q.feed || q.sort || 'reciente' };
        for (const [key, name] of [['type', 'tipo'], ['status', 'estado'], ['section', 'seccion']]) if (q.filters[key]) p[name] = String(q.filters[key]);
        for (const t of q.include) {
          const g = /^(?:genre:|tag:|[^:]*$)/.test(t) && (await genres()).find((x) => tagName(x.name) === tagName(t.slice(t.indexOf(':') + 1)));
          if (!g) throw host.error('site', c.name + ' has no genre "' + t + '".');
          if (p.genero) throw host.error('site', c.name + ' lists one genre at a time.');
          p.genero = g.slug;
        }
        const base = q.filters.catalogue === 'extended' && c.extended ? '/' + c.extended + '/' : '/manga/';
        d = await props(base + (page > 1 ? 'page/' + page + '/' : ''), p);
      }
      /** @type {Hon.Item[]} */
      const items = (Array.isArray(d.series) ? d.series : []).map((/** @type {any} */ s) => ({ id: s.slug, title: clean(s.title), url: seriesUrl(s.slug), kind: 'series', thumb: picture(s, 'small') }));
      return { items, next: d.pagination?.next && items.length ? page + 1 : null, total: d.pagination?.total };
    },

    async item(id) {
      const path = '/manga/' + id + '/';
      const [d, all] = await Promise.all([props(path), get(path + c.chapterList + '.json').then((r) => r.json())]);
      const s = d.series;
      if (!s?.slug) throw gone();
      const title = clean(s.title);
      const tags = (s.genres || []).map((/** @type {any} */ g) => 'genre:' + tagName(g.name));
      // Imperio Manhwa uses its tags for the group that translates the series.
      const groups = d.tags_label ? (s.tags || []).map((/** @type {any} */ g) => clean(g.name)).filter(Boolean) : [];
      if (!d.tags_label) for (const g of s.tags || []) tags.push('tag:' + tagName(g.name));
      for (const name of groups) tags.push('group:' + tagName(name));
      if (s.type) tags.push('type:' + tagName(s.type));
      if (s.status) tags.push('status:' + tagName(s.status));
      for (const [ns, list] of [['author', s.authors], ['artist', s.artists]]) for (const x of list || []) if (clean(x?.name ?? x)) tags.push(ns + ':' + tagName(x?.name ?? x));
      const altTitles = (s.alt_titles || []).map((/** @type {any} */ t) => clean(t?.title ?? t?.name ?? t)).filter((/** @type {string} */ t) => t && t !== title);
      // Only the newest chapters come with a full date; the list of all has day and month alone.
      const dated = new Map((d.chapters || []).map((/** @type {any} */ ch) => [ch.slug, ch]));
      /** @type {Hon.Chapter[]} */
      const chapters = (all.items || []).map((/** @type {any} */ ch) => {
        const known = dated.get(ch.slug);
        const name = clean(known?.title);
        const label = clean(ch.label) + (name && plain(name) !== plain(ch.label) ? ': ' + name : '');
        return { id: ch.slug, title: ch.locked ? 'Locked: ' + label : label, number: chapterNumber(ch.label, ch.slug), posted: known?.published_at || parseDate(ch.published_label), language: c.languages[0], groups: groups.length ? groups : undefined };
      });
      chapters.reverse();
      readingOrder(chapters);
      return {
        id, title, url: seriesUrl(id), kind: 'series', chapters,
        altTitle: altTitles[0],
        altTitles: altTitles.length ? altTitles : undefined,
        thumb: picture(s, 'small'),
        cover: picture(s, 'large'),
        tags: [...new Set(tags)],
        description: textOf(s.synopsis || '') || undefined,
      };
    },

    async pages(req) {
      if (!req.chapter) throw host.error('site', 'Pick a chapter of this series.');
      const got = /** @type {any} */ (await host.browser.run({ url: seriesUrl(req.id) + req.chapter + '/', expression: PAGES_JS, timeout: 30000 }));
      if (got?.locked) throw host.error('login', c.name + ' keeps this chapter locked.');
      if (got?.refused) throw host.error('site', c.name + ' refused the reader page ("' + clean(got.refused) + '").');
      if (!got?.urls?.length) throw host.error('site', c.name + "'s reader didn't give its pages. Try again.");
      return got.urls.map((/** @type {string} */ url) => ({ url }));
    },

    async suggest(text) {
      const t = tagName(text);
      return (await genres()).filter((g) => tagName(g.name).includes(t)).slice(0, 20).map((g) => ({ tag: 'genre:' + tagName(g.name) }));
    },

    tests: {
      async 'the latest list has covers, and a series opens with chapters and pages'() {
        const r = await this.search(query({ feed: 'reciente' }), null);
        if (r.items.length < 10) throw new Error('only ' + r.items.length + ' listed');
        await opensOne(this, r.items, 'last');
      },
    },
  };
}

var extension = imperio({"file": "emperorscan", "id": "com.imperiomanhwa", "name": "Emperor Scan", "site": "https://imperiomanhwa.com", "languages": ["es"], "about": "Manhwa and manhua in Spanish", "icon": "data:image/webp;base64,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", "searchPath": "buscar", "chapterList": "capitulos", "extended": "catalogo-completo", "byChapters": true, "version": "1.1.0"});

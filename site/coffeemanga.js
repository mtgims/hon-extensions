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

var extension = imperio({"file": "coffeemanga", "id": "net.coffeemanga", "name": "Coffee Manga", "site": "https://coffeemanga.net", "languages": ["en"], "about": "Manga, manhwa and manhua in English", "icon": "data:image/webp;base64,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", "searchPath": "search", "chapterList": "chapters", "sections": [["shoujo", "Shoujo"], ["shounen", "Shounen"]], "version": "1.1.0"});

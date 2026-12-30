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
// Sites on MangaBox (Mangakakalot's family, the older layout): lists at /manga-list/<kind>,
// genres at /genre/<slug>, chapters from /api/manga/<slug>/chapters, page lists in the chapter
// page's script. A site can have mirrors, picked under Address; the newer ones show the
// same series in pages of their own (goku). Each site is a line in mangabox.sites.json. Built with what Keiyoushi's MangaBox
// theme for Mihon (lib-multisrc/mangabox) learned about these sites.

// Raised when this file changes in a way users should get: every site's version is
// 1.<MANGABOX_REVISION>.<its own rev>.
const MANGABOX_REVISION = 3;

/**
 * @typedef {object} MangaBoxSite
 * @property {string} file
 * @property {string} id
 * @property {string} name
 * @property {string} site  https://host, no trailing slash
 * @property {string[]} languages
 * @property {number} [rev]
 * @property {string} [icon]  a file in icons/, built in by tool/themes.py
 * @property {string} [about]
 * @property {string[]} [moreHosts]  image hosts
 * @property {string[]} [mirrors]  other hosts with the same series and chapters under the same ids
 */

/** @param {MangaBoxSite} c @returns {Hon.Extension<number>} */
function mangabox(c) {
  const HOME = c.site.replace(/\/+$/, '').replace(/^https?:\/\//, '');
  const HOSTS = [HOME, ...(c.mirrors || [])];
  /** @param {string} h */
  const bare = (h) => h.replace(/^www\./, '');
  const BARE = bare(HOME);
  /** The address picked in its settings. */
  const site = () => 'https://' + (HOSTS.includes(String(host.settings.mirror)) ? host.settings.mirror : HOME);
  const seriesUrl = (/** @type {string} */ id) => site() + '/manga/' + id;
  // /genre/<slug>?filter=N: sort and status in one number.
  const FILTER = /** @type {Record<string, Record<string, number>>} */ ({
    newest: { all: 1, completed: 2, ongoing: 3 }, latest: { all: 4, completed: 5, ongoing: 6 }, topview: { all: 7, completed: 8, ongoing: 9 },
  });

  /** @param {string} url */
  async function get(url) {
    const r = await host.fetch(url, { headers: { Referer: site() + '/' } });
    if (r.status === 404) throw host.error('notFound', 'Not on ' + c.name + ' (removed, or a wrong link).');
    if (r.status === 429) throw host.error('limit', c.name + ' asks to slow down. Try again in a minute.');
    if (!r.ok) throw host.error('site', c.name + ' answered ' + r.status + '.');
    return r;
  }

  const idRe = /\/manga\/([^/?#]+)/;

  /** @param {ExtensionHost.Response} r */
  async function cards(r) {
    const fields = { href: 'a@href', title: 'h3 a', title2: 'a@title', src: 'img@data-src', src2: 'img@src' };
    let rows = await r.select('div.list-comic-item-wrap, div.list-truyen-item-wrap, .panel_story_list .story_item, div.story_item', fields);
    const goku = !rows.length;
    if (goku) rows = await r.select('div:has(> h3 > a[href*="/manga/"])', fields);
    /** @type {Map<string, Hon.Item>} */
    const seen = new Map();
    for (const row of rows) {
      const id = idRe.exec(String(row.href || ''))?.[1];
      if (!id || seen.has(id)) continue;
      const src = row.src || row.src2;
      seen.set(id, { id, title: clean(row.title || row.title2), url: seriesUrl(id), kind: 'series', thumb: src ? { url: resolveUrl(src, site() + '/'), headers: { Referer: site() + '/' } } : undefined });
    }
    // "1 2 3 … Last(N)": a page after this one is linked.
    const pages = (await r.select(goku ? 'a[href*="page="]' : 'div.group_page a, div.group-page a', { href: '@href' })).map((a) => Number(/[?&]page=(\d+)/.exec(String(a.href || ''))?.[1] || 0));
    return { items: [...seen.values()], last: Math.max(0, ...pages) };
  }

  /** @returns {Promise<Array<{ name: string, slug: string }>>} */
  async function genres() {
    /** @type {Array<{ name: string, slug: string }> | null} */
    const kept = await host.cache.get('genres ' + site());
    if (kept) return kept;
    const r = await get(site() + '/manga-list/latest-manga?page=1');
    /** @type {Map<string, string>} */
    const seen = new Map();
    for (const a of await r.select('a[href*="/genre/"]', { href: '@href', text: '' })) {
      const slug = /\/genre\/([^/?#]+)/.exec(String(a.href || ''))?.[1];
      const name = clean(a.text);
      if (slug && name && slug !== 'all' && !seen.has(slug)) seen.set(slug, name);
    }
    const list = [...seen].map(([slug, name]) => ({ name, slug }));
    await host.cache.set('genres ' + site(), list, 86400);
    return list;
  }

  /** "the.Title!" → "the_title", as its search page wants. @param {string} q */
  const searchSlug = (q) => plain(q).replace(/[^a-z0-9]+/g, '_').replace(/^_+|_+$/g, '');

  const rev = c.rev || 0;

  return {
    manifest: {
      id: c.id,
      name: c.name,
      version: '1.' + MANGABOX_REVISION + '.' + rev,
      support: 'https://github.com/mtgims/hon-extensions',
      api: 1,
      description: (c.about || 'Manga, manhwa and manhua') + ' from ' + BARE,
      icon: c.icon,
      site: 'https://' + HOME + '/',
      languages: c.languages,
      hosts: [...HOSTS.map(bare), ...(c.moreHosts || [])],
      rateLimits: HOSTS.map((h) => ({ host: bare(h), requests: 2, seconds: 1 })),
      links: [{ match: '^https?://(?:www\\.)?(?:' + HOSTS.map((h) => bare(h).replace(/\./g, '\\.')).join('|') + ')/manga/([^/?#]+)', id: '$1' }],
      settings: c.mirrors ? [{
        key: 'mirror', type: 'select', label: 'Address', default: HOME, help: 'The same series under another address, for when one does not load',
        options: HOSTS.map((h) => ({ value: h, label: bare(h) })),
      }] : undefined,
      sorts: [
        { key: 'latest', label: 'Latest update' },
        { key: 'topview', label: 'Most viewed' },
        { key: 'newest', label: 'Newest' },
      ],
      feeds: [
        { key: 'latest', label: 'Latest updates' },
        { key: 'popular', label: 'Hot' },
        { key: 'new', label: 'Recently added' },
      ],
      filters: [
        {
          key: 'status', type: 'select', label: 'Status', default: 'all',
          options: [['all', 'Any'], ['ongoing', 'Ongoing'], ['completed', 'Completed']].map(([value, label]) => ({ value, label })),
        },
      ],
      capabilities: ['suggest'],
    },

    async search(q, cursor) {
      const page = cursor || 1;
      const text = q.text.trim();
      let r;
      if (text) {
        if (q.include.length) throw host.error('site', c.name + ' can’t search a title and a genre together.');
        r = await get(site() + '/search/story/' + encodeURIComponent(searchSlug(text)) + '?page=' + page);
      } else if (q.feed === 'latest' || q.feed === 'popular' || q.feed === 'new') {
        const kind = q.feed === 'latest' ? 'latest-manga' : q.feed === 'popular' ? 'hot-manga' : 'new-manga';
        r = await get(site() + '/manga-list/' + kind + '?page=' + page);
      } else {
        if (q.include.length > 1) throw host.error('site', c.name + ' lists one genre at a time.');
        let slug = 'all';
        for (const t of q.include) {
          const at = t.indexOf(':'), ns = at < 0 ? 'genre' : t.slice(0, at), name = tagName(at < 0 ? t : t.slice(at + 1));
          if (ns !== 'genre' && ns !== 'tag') throw host.error('site', c.name + ' lists by genre only, not "' + t + '".');
          const g = (await genres()).find((x) => tagName(x.name) === name);
          if (!g) throw host.error('site', c.name + ' has no genre "' + name + '".');
          slug = g.slug;
        }
        const filter = FILTER[q.sort || 'latest']?.[String(q.filters.status || 'all')] || 4;
        r = await get(site() + '/genre/' + slug + '?filter=' + filter + '&page=' + page);
      }
      const { items, last } = await cards(r);
      return { items, next: items.length && last > page ? page + 1 : null };
    },

    async item(id) {
      const url = seriesUrl(id);
      const r = await get(url);
      const [d] = await r.select('html', { title: '.manga-info-text h1, .story-info-right h1, h1', alt: '.story-alternative', cover: '.manga-info-pic img@src, .info-image img@src', og: 'meta[property="og:image"]@content' });
      const title = clean(d?.title);
      if (!title) throw host.error('notFound', 'Not on ' + c.name + ' (removed, or a wrong link).');
      const tags = [];
      /** @type {Map<string, string>} */
      const facts = new Map();
      for (const li of await r.select('.manga-info-text li', { text: '' })) {
        const m = /^\s*([^:]+?)\s*:\s*([\s\S]*)$/.exec(clean(li.text));
        if (m) facts.set(m[1].toLowerCase(), m[2]);
      }
      for (const g of await r.select('.manga-info-text li.genres a, .story-info-right .table-value a[href*="/genre/"]')) tags.push('genre:' + tagName(g.text));
      for (const a of (facts.get('author(s)') || facts.get('author') || '').split(/\s*[,;]\s*/).filter((x) => x && !/^updating$/i.test(x))) tags.push('author:' + tagName(a));
      // The newer mirrors: buttons, description and genres after the name, the rest in a side box.
      const goku = !facts.size;
      if (goku) {
        for (const x of await r.select('aside div:has(> span + span)', { label: 'span', value: 'span + span' })) facts.set(clean(x.label).toLowerCase(), clean(x.value));
        for (const g of await r.select('h1 ~ div > a[href*="/genre/"]')) tags.push('genre:' + tagName(g.text));
        const by = facts.get('author');
        if (by && !/^(unknown|updating)$/i.test(by)) for (const a of by.split(/\s*[,;]\s*/)) tags.push('author:' + tagName(a));
      }
      const status = facts.get('status');
      if (status) tags.push('status:' + tagName(status));
      const alt = clean(d?.alt).replace(/^Alternative\s*:\s*/i, '');
      const descHtml = (await r.select(goku ? 'h1 + div + div' : '#contentBox, #panel-story-info-description, #noidungm'))[0]?.html || '';
      const desc = textOf(descHtml.replace(/<h2[\s\S]*?<\/h2>/i, ''));
      // The chapter list comes from an API the page points to.
      const [holder] = await r.select('[data-api-url]', { api: '@data-api-url', slug: '@data-comic-slug' });
      const api = String(holder?.api || site() + '/api/manga/__SLUG__/chapters').replace('__SLUG__', String(holder?.slug || id));
      // As the sites' own pages ask for every chapter at once: without it they give 50, and some refuse a large number.
      const cr = await host.fetch(api, { query: { limit: -1 }, headers: { Referer: url, Accept: 'application/json', 'X-Requested-With': 'XMLHttpRequest' } });
      if (!cr.ok) throw host.error('site', c.name + ' answered ' + cr.status + ' for the chapter list.');
      const raw = (await cr.json()).data?.chapters || [];
      /** @type {Hon.Chapter[]} */
      const chapters = [];
      const seen = new Set();
      for (const ch of raw) {
        const slug = String(ch.chapter_slug || '');
        if (!slug || seen.has(slug)) continue;
        seen.add(slug);
        const name = clean(ch.chapter_name);
        const n = Number(ch.chapter_num);
        chapters.push({
          id: slug,
          title: name,
          number: ch.chapter_num != null && Number.isFinite(n) ? n : chapterNumber(name, slug),
          posted: ch.updated_at ? String(ch.updated_at).slice(0, 10) : undefined,
          language: c.languages[0],
        });
      }
      chapters.reverse();
      readingOrder(chapters);
      const cover = d?.cover || d?.og;
      return {
        id,
        title,
        altTitle: alt ? alt.split(/\s*[,;]\s*/)[0] : undefined,
        altTitles: alt ? alt.split(/\s*[,;]\s*/).filter(Boolean) : undefined,
        thumb: cover ? { url: resolveUrl(cover, url), headers: { Referer: site() + '/' } } : undefined,
        url,
        kind: 'series',
        tags: [...new Set(tags)],
        description: [desc, alt ? 'Also known as: ' + alt : ''].filter(Boolean).join('\n\n') || undefined,
        chapters,
      };
    },

    async pages(req) {
      if (!req.chapter) throw host.error('site', 'Pick a chapter of this series.');
      const url = seriesUrl(req.id) + '/' + req.chapter;
      const r = await get(url);
      const html = await r.text();
      /** @param {string} name @returns {string[]} */
      const list = (name) => {
        const m = new RegExp('var\\s+' + name + '\\s*=\\s*(\\[[\\s\\S]*?\\])\\s*;').exec(html);
        try {
          return m ? JSON.parse(m[1]).map(String) : [];
        } catch (e) {
          return [];
        }
      };
      const cdns = [...list('cdns'), ...list('backupImage')];
      const files = list('chapterImages');
      /** @type {string[]} */
      let urls = [];
      if (cdns.length && files.length) {
        const base = cdns[0].trim().replace(/\/+$/, '');
        urls = files.map((f) => base + '/' + f.trim().replace(/^\/+/, ''));
      } else {
        urls = (await r.select('div[data-page] > img, div.container-chapter-reader > img', { src: '@src' })).map((i) => String(i.src || '')).filter((u) => /^https?:/.test(u));
        if (!urls.length) urls = (await r.select('img[alt*=" page "]', { src: '@src' })).map((i) => String(i.src || '')).filter((u) => /^https?:/.test(u) && !u.includes('/thumb/'));
      }
      if (!urls.length) throw host.error('site', c.name + ' has no pages for this chapter.');
      return urls.map((u) => ({ url: u, headers: { Referer: site() + '/' } }));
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

var theme = { manifest: {"id": "mangabox", "name": "MangaBox", "version": "1.3.0", "fields": []}, extension: mangabox };

;var extension = theme.extension({"id":"com.mangabats","name":"Mangabat","site":"https://www.mangabats.com","languages":["en"],"moreHosts":["2xstorage.com"],"icon":"data:image/webp;base64,UklGRmgCAABXRUJQVlA4WAoAAAAQAAAAHwAAHwAAQUxQSB8AAAABF/D5/4iIwEwAMjRbCZppzL03ov8TYNVgst1fMK0aAFZQOCAiAgAAUAoAnQEqIAAgAD5RIo5FI6IhFAVUOAUEtgBOmXZ660GcBMgHoAeWB7Ffk5O/y1LkyX6QPcf9G+wP+ru+ALW5a8ZYfEdEOHdXUblJdiEnn+s+uMH0HsTLXHg9oAD+/yljf9af/LsDkFq5hskqyrIIEakSDcZjr8PNf8DkWR3jMQ5kFUkNQxbSlsb/V+LrHrA/I5l11sfjxbB/RfqYK7OHb6zECikH7qPCHeWvP5LR5CkgAIP8/zXW/3pzdG/8L9/89/tue6zwiqc16/x34P5A/z/x/Yuuz71WMXfCQO2EovGswNjr5PvvgiBuS/qlPgVF7ch50WiWJ0jmR0SflPN8+aTzEb/AEhncvzKybrcQKcXpUo5yLGK9WC+klinBakFknbNsUK5b2SMKyXE96V2wnkiyH+c8x78cLO9Mp85pP/gfhOV1xTJAv2/fvov9VwCBBHrG7Dblo9uDZNBige/ljIanRwlzwH59f/3inm82yeu98bNW2rQE7GSGePtEZhGQia2+R0/N/53H4C+BGQpXn3702UwT6L1d6csdUxKfKpzw9//wPP+Af2f68B04p+XBL9flO2v+fHn1XIBBmXs5QAQyr+tjuAwppsNBj6fhhfRwcMyzcAF5C9P0b9j6BWulOAG3PWvt0ZRx2ukTkteA3haW3L+bXcrrL/BmypZ8oKAMl9oL/FjmdlZ7doQjmq9K1/9nkm7+WQ+YO+k/bWjCiAAA","mirrors":["www.mangagoku.com","www.saiyanmanga.com","www.mangakakalot.gg","www.natomanga.com","www.nelomanga.net"],"version":"1.3.0"});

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
// MangaTown (mangatown.com), from its HTML pages: /directory/ with demographic, genre, year, status
// and type in its address, /search by name only, and one reader page per picture
// except for webtoons.

// Raised when this file changes in a way users should get: every site's version is
// 1.<MANGATOWN_REVISION>.<its own rev>.
const MANGATOWN_REVISION = 0;

const MANGATOWN_GENRES = [
  '4 koma', 'action', 'adventure', 'comedy', 'cooking', 'doujinshi', 'drama', 'ecchi', 'fantasy', 'gender bender', 'harem', 'historical', 'horror',
  'martial arts', 'mature', 'mecha', 'music', 'mystery', 'one shot', 'psychological', 'reverse harem', 'romance', 'school life', 'sci fi', 'shotacon',
  'slice of life', 'smut', 'sports', 'supernatural', 'suspense', 'tragedy', 'vampire', 'webtoons', 'youkai',
];
const MANGATOWN_DEMOGRAPHICS = ['josei', 'seinen', 'shoujo', 'shoujo ai', 'shounen', 'shounen ai', 'yaoi', 'yuri'];

/** @param {string[][]} pairs */
const mangatownOptions = (pairs) => pairs.map(([value, label]) => ({ value, label }));

/**
 * @typedef {object} MangaTownSite
 * @property {string} file
 * @property {string} id
 * @property {string} name
 * @property {string} site  https://host, no trailing slash
 * @property {string[]} languages
 * @property {number} [rev]
 * @property {string} [icon]  a file in icons/, built in by tool/themes.py
 * @property {string} [about]
 */

/** @param {MangaTownSite} c @returns {Hon.Extension<number>} */
function mangatown(c) {
  const SITE = c.site.replace(/\/+$/, '');
  const BARE = SITE.replace(/^https?:\/\//, '').replace(/^www\./, '');
  const REF = { Referer: SITE + '/' };
  const gone = () => host.error('notFound', 'Not on ' + c.name + ' (removed, or a wrong link).');

  /** @param {string} path @param {ExtensionHost.FetchOptions['query']} [q] */
  async function get(path, q) {
    const r = await host.fetch(SITE + path, { query: q, headers: REF });
    if (r.status === 404) throw gone();
    if (r.status === 429) throw host.error('limit', c.name + ' asks to slow down. Try again in a minute.');
    if (!r.ok) throw host.error('site', c.name + ' answered ' + r.status + '.');
    return r;
  }

  /** @param {string | null | undefined} src */
  const picture = (src) => (src ? { url: resolveUrl(src, SITE + '/').replace(/^http:/, 'https:'), headers: REF } : undefined);
  /** @param {string | null | undefined} href */
  const idOf = (href) => /\/manga\/([^/?#]+)/.exec(String(href || ''))?.[1];

  /** @param {ExtensionHost.Response} r @param {number} page @returns {Promise<Hon.Page<number>>} */
  async function listed(r, page) {
    /** @type {Hon.Item[]} */
    const items = [];
    for (const x of await r.select('ul.manga_pic_list > li', { href: 'a.manga_cover@href', title: 'a.manga_cover@title', src: 'a.manga_cover img@src' })) {
      const id = idOf(x.href);
      if (id) items.push({ id, title: clean(x.title), url: SITE + '/manga/' + id + '/', kind: 'series', thumb: picture(x.src) });
    }
    const last = Math.max(0, ...(await r.select('.next-page a', { n: '' })).map((a) => Number(clean(a.n)) || 0));
    return { items, next: items.length && last > page ? page + 1 : null };
  }

  /** @param {string} id @param {string} ch @param {number} page */
  async function reader(id, ch, page) {
    const r = await get('/manga/' + id + '/' + ch + '/' + (page > 1 ? page + '.html' : ''));
    const src = (await r.select('img#image', { src: '@src' }))[0]?.src;
    // Webtoons come as one long page, with every picture on it.
    const strip = src ? [] : (await r.select('.read_img img[src*="/store/manga/"]', { src: '@src' })).map((i) => resolveUrl(String(i.src), SITE + '/'));
    return { url: src ? resolveUrl(src, SITE + '/') : '', strip, html: await r.text() };
  }

  return {
    manifest: {
      id: c.id,
      name: c.name,
      version: '1.' + MANGATOWN_REVISION + '.' + (c.rev || 0),
      support: 'https://github.com/mtgims/hon-extensions',
      api: 1,
      description: (c.about || 'Manga, manhwa and manhua') + ' from ' + BARE,
      icon: c.icon,
      site: SITE + '/',
      languages: c.languages,
      hosts: [BARE],
      rateLimits: [{ host: BARE, requests: 3, seconds: 1 }],
      links: [{ match: '^https?://(?:www\\.)?' + BARE.replace(/\./g, '\\.') + '/manga/([^/?#]+)', id: '$1' }],
      sorts: [
        { key: 'latest', label: 'Latest update' },
        { key: 'popular', label: 'Popular' },
        { key: 'rating', label: 'Rating' },
        { key: 'name', label: 'Name' },
      ],
      feeds: [
        { key: 'latest', label: 'Latest updates' },
        { key: 'hot', label: 'Hot' },
      ],
      filters: [
        { key: 'type', type: 'select', label: 'Type', default: '', options: mangatownOptions([['', 'Any'], ['manga', 'Manga'], ['manhwa', 'Manhwa'], ['manhua', 'Manhua']]) },
        { key: 'status', type: 'select', label: 'Status', default: '', options: mangatownOptions([['', 'Any'], ['new', 'New'], ['ongoing', 'Ongoing'], ['completed', 'Completed']]) },
        { key: 'year', type: 'number', label: 'Year released', help: 'From 1999' },
      ],
      capabilities: ['suggest'],
    },

    async search(q, cursor) {
      const page = cursor || 1;
      const file = page > 1 ? page + '.htm' : '';
      if (q.feed === 'latest' || q.feed === 'hot') return listed(await get('/' + q.feed + '/' + file), page);
      let genre = '', demographic = '';
      for (const t of q.include) {
        const at = t.indexOf(':'), ns = at < 0 ? 'genre' : t.slice(0, at), name = tagName(at < 0 ? t : t.slice(at + 1));
        if ((ns === 'genre' || ns === 'tag') && !genre && MANGATOWN_GENRES.includes(name)) genre = name;
        else if (ns !== 'type' && ns !== 'author' && !demographic && MANGATOWN_DEMOGRAPHICS.includes(name)) demographic = name;
        else throw host.error('site', c.name + ' searches by one genre and one demographic, not "' + t + '" too.');
      }
      if (q.exclude.length) throw host.error('site', c.name + ' can’t leave genres out of a search.');
      const { type, status } = q.filters, year = Number(q.filters.year) || 0;
      const text = q.text.trim();
      if (text) {
        if (genre || demographic || type || status || year) throw host.error('site', c.name + ' searches by name alone, or by genre and filters without a name.');
        return listed(await get('/search', { name: text, page }), page);
      }
      const parts = [demographic, genre, year || '', status, '', type].map((x) => String(x || '0').replace(/ /g, '_'));
      const asked = parts.some((x) => x !== '0');
      const sort = { latest: '?last_chapter_time.za', rating: '?rating.za', name: '?name.az' }[q.sort || (asked ? '' : 'latest')] || '';
      return listed(await get('/directory/' + (asked ? parts.join('-') + '/' : '') + file + sort), page);
    },

    async item(id) {
      const r = await get('/manga/' + id + '/');
      // A title it doesn't have leads to a search for its name.
      if (!/\/manga\//.test(r.url)) throw gone();
      const [d] = await r.select('html', { title: 'h1.title-top', cover: '.detail_info img@src', about: '#show' });
      const title = clean(d?.title);
      if (!title) throw gone();
      /** @type {string[]} */
      const tags = [];
      /** @type {string[]} */
      let names = [];
      for (const li of await r.select('.detail_info li:has(> b)', { label: 'b', text: '' })) {
        const label = tagName(li.label || '').replace(/[:(].*$/, ''), value = clean(li.text).slice(clean(li.label).length).trim();
        if (label === 'alternative name') names = value.split(';').map(clean).filter((n) => n && n !== title);
        if (label === 'status') tags.push('status:' + tagName(value.split(' ')[0]));
      }
      for (const a of await r.select('.detail_info li a[href]', { href: '@href', text: '' })) {
        const name = tagName(a.text || ''), href = String(a.href);
        if (/\/(author|artist)\//.test(href)) tags.push((/\/author\//.test(href) ? 'author:' : 'artist:') + name);
        else if (/\/directory\/0-/.test(href)) tags.push('genre:' + name);
        else if (/\/directory\//.test(href)) tags.push((MANGATOWN_DEMOGRAPHICS.includes(name) ? 'demographic:' : 'type:') + name);
      }
      /** @type {Hon.Chapter[]} */
      const chapters = [];
      for (const x of await r.select('ul.chapter_list > li', { href: 'a@href', name: 'a', more: 'span:not(.time):not(.new)', time: 'span.time' })) {
        const ch = /\/manga\/[^/]+\/((?:v[^/]+\/)?c[^/]+)/.exec(String(x.href || ''))?.[1];
        if (!ch) continue;
        const number = Number(/c0*(\d+(?:\.\d+)?)$/.exec(ch)?.[1]);
        const volume = /^v0*(\d+)/.exec(ch)?.[1];
        const more = clean(x.more);
        chapters.push({
          id: ch,
          title: (volume ? 'Vol. ' + volume + ' ' : '') + 'Chapter ' + number + (more && !/^vol/i.test(more) ? ': ' + more : ''),
          number: Number.isFinite(number) ? number : undefined,
          posted: parseDate(x.time),
          language: c.languages[0],
        });
      }
      chapters.reverse();
      readingOrder(chapters);
      return {
        id, title, altTitle: names[0], altTitles: names.length ? names : undefined, thumb: picture(d?.cover), url: SITE + '/manga/' + id + '/', kind: 'series',
        tags: [...new Set(tags)], description: clean(d?.about).replace(/\s*HIDE$/, '') || undefined, chapters,
      };
    },

    async pages(req) {
      if (!req.chapter) throw host.error('site', 'Pick a chapter of this series.');
      const { id, chapter } = req;
      const first = await reader(id, chapter, 1);
      if (first.strip.length) return first.strip.map((url) => ({ url, headers: REF }));
      const total = Number(/total_pages\s*=\s*(\d+)/.exec(first.html)?.[1]) || 0;
      // Licensed titles keep their chapters listed, with no pictures.
      if (!first.url || !total) throw host.error('site', c.name + ' has no pages for this chapter.');
      const urls = [first.url];
      // The files are numbered one after another; a page in the middle and the last one prove it.
      const m = /^(.*?)(\d+)(\.[a-z]+)$/i.exec(first.url);
      /** @param {number} page */
      const guess = (page) => (m ? m[1] + String(Number(m[2]) + page - 1).padStart(m[2].length, '0') + m[3] : '');
      const probes = [...new Set([Math.ceil(total / 2), total])].filter((p) => p > 1);
      const seen = await Promise.all(probes.map((p) => reader(id, chapter, p)));
      const inOrder = seen.every((x, i) => x.url === guess(probes[i]));
      for (let p = 2; p <= total; p++) {
        const known = probes.indexOf(p);
        const url = inOrder ? guess(p) : known >= 0 ? seen[known].url : (await reader(id, chapter, p)).url;
        if (!url) throw host.error('site', c.name + ' has no picture for page ' + p + '.');
        urls.push(url);
      }
      return urls.map((url) => ({ url, headers: REF }));
    },

    async suggest(text) {
      const t = tagName(text);
      return [...MANGATOWN_GENRES.map((g) => 'genre:' + g), ...MANGATOWN_DEMOGRAPHICS.map((g) => 'demographic:' + g)]
        .filter((g) => g.slice(g.indexOf(':') + 1).includes(t)).map((tag) => ({ tag }));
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

var extension = mangatown({"file": "mangatown", "id": "com.mangatown", "name": "MangaTown", "site": "https://www.mangatown.com", "languages": ["en"], "icon": "data:image/webp;base64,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", "version": "1.0.0"});

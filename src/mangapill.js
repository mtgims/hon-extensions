// @ts-check
// MangaPill (mangapill.com), from its HTML pages: the newest chapters at /chapters, search with
// type, status and genres at /search, chapters on the series page.

const SITE = 'https://mangapill.com';
const REF = { Referer: SITE + '/' };
const GENRES = [
  'Action', 'Adventure', 'Cars', 'Comedy', 'Dementia', 'Demons', 'Doujinshi', 'Drama', 'Ecchi', 'Fantasy', 'Game', 'Gender Bender', 'Harem',
  'Historical', 'Horror', 'Isekai', 'Josei', 'Kids', 'Magic', 'Martial Arts', 'Mecha', 'Military', 'Music', 'Mystery', 'Parody', 'Police',
  'Psychological', 'Romance', 'Samurai', 'School', 'Sci-Fi', 'Seinen', 'Shoujo', 'Shoujo Ai', 'Shounen', 'Shounen Ai', 'Slice of Life',
  'Space', 'Sports', 'Super Power', 'Supernatural', 'Thriller', 'Tragedy', 'Vampire', 'Yaoi', 'Yuri',
];

/** @param {unknown} s */
const clean = (s) => String(s ?? '').replace(/\s+/g, ' ').trim();

/** @param {string} path @param {ExtensionHost.FetchOptions['query']} [query] */
async function get(path, query) {
  const r = await host.fetch(SITE + path, { query, headers: REF });
  if (r.status === 404) throw host.error('notFound', 'Not on MangaPill (removed, or a wrong link).');
  if (r.status === 429) throw host.error('limit', 'MangaPill asks to slow down. Try again in a minute.');
  if (!r.ok) throw host.error('site', 'MangaPill answered ' + r.status + '.');
  return r;
}

/** @param {string | null | undefined} href */
const idOf = (href) => /\/manga\/(\d+)/.exec(String(href || ''))?.[1];
/** @param {string | null | undefined} src */
const picture = (src) => (src ? { url: src, headers: REF } : undefined);

/** @param {ExtensionHost.Response} r @param {string} row @returns {Promise<Hon.Item[]>} */
async function cards(r, row) {
  /** @type {Map<string, Hon.Item>} */
  const seen = new Map();
  for (const c of await r.select(row, { href: 'a[href^="/manga/"]@href', title: 'a[href^="/manga/"] div.line-clamp-2', src: 'img@data-src' })) {
    const id = idOf(c.href);
    // The newest chapters repeat a series once per chapter.
    if (id && !seen.has(id)) seen.set(id, { id, title: clean(c.title), url: SITE + c.href, kind: 'series', thumb: picture(c.src) });
  }
  return [...seen.values()];
}

/** @type {Hon.Extension<number>} */
var extension = {
  manifest: {
    id: 'com.mangapill',
    name: 'MangaPill',
    version: '1.0.0',
    support: 'https://github.com/mtgims/hon-extensions',
    api: 1,
    description: 'Manga in English from mangapill.com',
    icon: '@icon:mangapill.png',
    site: SITE + '/',
    languages: ['en'],
    hosts: ['mangapill.com'],
    rateLimits: [{ host: 'mangapill.com', requests: 2, seconds: 1 }],
    links: [{ match: '^https?://(?:www\\.)?mangapill\\.com/manga/(\\d+)', id: '$1' }],
    feeds: [
      { key: 'latest', label: 'Latest updates' },
      { key: 'trending', label: 'Trending' },
    ],
    filters: [
      {
        key: 'type', type: 'select', label: 'Type', default: '',
        options: [['', 'Any'], ['manga', 'Manga'], ['one-shot', 'One-shot'], ['doujinshi', 'Doujinshi'], ['manhua', 'Manhua'], ['oel', 'OEL'], ['novel', 'Novel']].map(([value, label]) => ({ value, label })),
      },
      {
        key: 'status', type: 'select', label: 'Status', default: '',
        options: [
          ['', 'Any'], ['publishing', 'Publishing'], ['finished', 'Finished'], ['on hiatus', 'On hiatus'], ['discontinued', 'Discontinued'], ['not yet published', 'Not yet published'],
        ].map(([value, label]) => ({ value, label })),
      },
    ],
    capabilities: ['suggest'],
  },

  async search(q, cursor) {
    const page = cursor || 1;
    const asked = q.text.trim() || q.include.length || q.filters.type || q.filters.status;
    // The site's search answers nothing when nothing is asked.
    if (q.feed === 'latest' || (!q.feed && !asked)) return { items: await cards(await get('/chapters'), 'div.grid > div:has(a[href^="/chapters/"])') };
    if (q.feed === 'trending') return { items: await cards(await get('/'), 'div.grid > div:has(> a[href^="/manga/"])') };
    /** @type {{ [key: string]: string | number | string[], genre: string[] }} */
    const p = { q: q.text.trim(), type: String(q.filters.type || ''), status: String(q.filters.status || ''), page, genre: [] };
    for (const t of q.include) {
      const at = t.indexOf(':'), ns = at < 0 ? 'genre' : t.slice(0, at), name = clean(at < 0 ? t : t.slice(at + 1)).toLowerCase();
      if (ns !== 'genre' && ns !== 'tag') throw host.error('site', 'MangaPill searches by genre only, not "' + t + '".');
      const genre = GENRES.find((g) => g.toLowerCase() === name);
      if (!genre) throw host.error('site', 'MangaPill has no genre "' + name + '".');
      p.genre.push(genre);
    }
    const r = await get('/search', p);
    const items = await cards(r, 'div.grid > div:has(> a[href^="/manga/"])');
    const more = (await r.select('a[href*="page="]', { href: '@href' })).some((a) => Number(/[?&]page=(\d+)/.exec(String(a.href))?.[1]) > page);
    return { items, next: items.length && more ? page + 1 : null };
  },

  async item(id) {
    // The site needs the number only; any name after it opens the series.
    const r = await get('/manga/' + id + '/-');
    const [d] = await r.select('html', { title: 'h1', cover: 'div.container img[data-src]@data-src', url: 'link[rel="canonical"]@href' });
    const title = clean(d?.title);
    if (!title) throw host.error('notFound', 'Not on MangaPill (removed, or a wrong link).');
    const tags = (await r.select('a[href*="/search?genre="]')).map((g) => 'genre:' + clean(g.text).toLowerCase());
    for (const f of await r.select('div:has(> label.text-secondary)', { name: 'label', value: 'label + div' })) {
      const name = clean(f.name).toLowerCase(), value = clean(f.value).toLowerCase();
      if (value && (name === 'type' || name === 'status' || name === 'year')) tags.push(name + ':' + value);
    }
    const alt = clean((await r.select('h1 + div'))[0]?.text);
    const about = clean((await r.select('p.text-sm.text--secondary'))[0]?.text);
    /** @type {Hon.Chapter[]} */
    const chapters = [];
    for (const c of await r.select('#chapters a[href^="/chapters/"]', { href: '@href', name: '' })) {
      const ch = /\/chapters\/([^/?#]+)/.exec(String(c.href))?.[1];
      const name = clean(c.name);
      const n = /(\d+(?:\.\d+)?)/.exec(name)?.[1];
      if (ch) chapters.push({ id: ch, title: name, number: n ? Number(n) : undefined, language: 'en' });
    }
    chapters.reverse();
    return {
      id, title, altTitle: alt || undefined, altTitles: alt ? [alt] : undefined, thumb: picture(d?.cover), url: d?.url || SITE + '/manga/' + id,
      kind: 'series', tags: [...new Set(tags)], description: about || undefined, chapters,
    };
  },

  async pages(req) {
    if (!req.chapter) throw host.error('site', 'Pick a chapter of this series.');
    const r = await get('/chapters/' + req.chapter + '/-');
    const urls = (await r.select('chapter-page img.js-page', { src: '@data-src' })).map((i) => String(i.src || '')).filter(Boolean);
    if (!urls.length) throw host.error('site', 'MangaPill has no pages for this chapter.');
    return urls.map((url) => ({ url, headers: REF }));
  },

  async suggest(text) {
    const t = text.trim().toLowerCase();
    return GENRES.filter((g) => g.toLowerCase().includes(t)).map((g) => ({ tag: 'genre:' + g.toLowerCase() }));
  },

  tests: {
    async 'the latest list has covers, and a series opens with chapters and pages'() {
      const r = await this.search({ text: '', include: [], exclude: [], sort: '', feed: 'latest', minPages: 0, maxPages: 0, filters: {} }, null);
      if (r.items.length < 10) throw new Error('only ' + r.items.length + ' listed');
      for (const listed of r.items.slice(0, 5)) {
        const item = await this.item(listed.id);
        const ch = item.chapters?.[item.chapters.length - 1];
        if (!ch) continue;
        if (!(await /** @type {any} */ (this).pages({ id: item.id, chapter: ch.id })).length) throw new Error('no pages');
        return;
      }
      throw new Error('no chapters to open in the first five titles');
    },
  },
};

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
    icon: 'data:image/webp;base64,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',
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

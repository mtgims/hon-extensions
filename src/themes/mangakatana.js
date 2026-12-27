// @ts-check
// MangaKatana (mangakatana.com), from its HTML pages: latest at /page/N, the filtered catalogue at
// /manga/page/N, title search at /page/N?search=, pages from the reader's image array. Built with
// what Keiyoushi's MangaKatana extension for Mihon (src/en/mangakatana) learned about the site.

// Raised when this file changes in a way users should get: the version is
// 1.<MANGAKATANA_REVISION>.<its own rev>.
const MANGAKATANA_REVISION = 2;
const SITE = 'https://mangakatana.com';
const REF = { Referer: SITE + '/' };
const GENRES = [
  '4-koma', 'action', 'adult', 'adventure', 'artbook', 'award-winning', 'comedy', 'cooking', 'doujinshi', 'drama', 'ecchi',
  'erotica', 'fantasy', 'gender-bender', 'gore', 'harem', 'historical', 'horror', 'isekai', 'josei', 'loli', 'manhua', 'manhwa',
  'martial-arts', 'mecha', 'medical', 'music', 'mystery', 'one-shot', 'overpowered-mc', 'psychological', 'reincarnation',
  'romance', 'school-life', 'sci-fi', 'seinen', 'sexual-violence', 'shota', 'shoujo', 'shoujo-ai', 'shounen', 'shounen-ai',
  'slice-of-life', 'sports', 'super-power', 'supernatural', 'survival', 'time-travel', 'tragedy', 'webtoon', 'yaoi', 'yuri',
];

/** @param {string} url @param {ExtensionHost.FetchOptions['query']} [query] */
async function get(url, query) {
  const r = await host.fetch(url, { query, headers: REF });
  if (r.status === 404) throw host.error('notFound', 'Not on MangaKatana (removed, or a wrong link).');
  if (r.status === 429) throw host.error('limit', 'MangaKatana asks to slow down. Try again in a minute.');
  if (!r.ok) throw host.error('site', 'MangaKatana answered ' + r.status + '.');
  return r;
}

/** @param {string | null | undefined} href */
const idOf = (href) => /\/manga\/([^/?#]+\.\d+)/.exec(String(href || ''))?.[1];
/** @param {string} t */
const genreSlug = (t) => slugify(t);

/** The site keeps its larger covers as AVIF only. @param {string | null | undefined} src @returns {{ thumb?: Hon.Image, cover?: Hon.Image }} */
function pictures(src) {
  if (!src) return {};
  const large = src.replace(/(\/imgs\/cover\/.+)\.(?:jpg|webp)$/, '$1.avif');
  return { thumb: { url: src, headers: REF }, cover: large !== src ? { url: large, headers: REF } : undefined };
}

/** @param {ExtensionHost.Response} r @returns {Promise<Hon.Item[]>} */
async function cards(r) {
  const rows = await r.select('div#book_list > div.item', { href: 'div.text > h3 > a@href', title: 'div.text > h3 > a', src: 'img@src' });
  /** @type {Hon.Item[]} */
  const items = [];
  for (const row of rows) {
    const id = idOf(row.href);
    if (id) items.push({ id, title: clean(row.title), url: SITE + '/manga/' + id, kind: 'series', ...pictures(row.src) });
  }
  return items;
}

/**
 * @typedef {object} MangaKatanaSite
 * @property {string} file
 * @property {string} id
 * @property {string} name
 * @property {string[]} languages
 * @property {number} [rev]
 * @property {string} [icon]
 */

/** @param {MangaKatanaSite} c @returns {Hon.Extension<number>} */
function mangakatana(c) {
  return {
    manifest: {
      id: 'com.mangakatana',
      name: 'MangaKatana',
      version: '1.' + MANGAKATANA_REVISION + '.' + (c.rev || 0),
      icon: c.icon,
      support: 'https://github.com/mtgims/hon-extensions',
      api: 1,
      description: 'Manga, manhwa and manhua in English from mangakatana.com',
      site: SITE + '/',
      languages: ['en'],
      hosts: ['mangakatana.com'],
      images: [{ host: 'mangakatana.com', headers: REF }],
      rateLimits: [{ host: 'mangakatana.com', requests: 2, seconds: 1, path: '^/(?!imgs/)' }],
      links: [{ match: '^https?://(?:www\\.)?mangakatana\\.com/manga/([^/?#]+\\.\\d+)', id: '$1' }],
      sorts: [
        { key: 'latest', label: 'Latest update' },
        { key: 'new', label: 'Newest' },
        { key: 'az', label: 'A–Z' },
        { key: 'numc', label: 'Most chapters' },
      ],
      feeds: [
        { key: 'latest', label: 'Latest updates' },
        { key: 'catalogue', label: 'Catalogue' },
      ],
      filters: [
        {
          key: 'status', type: 'select', label: 'Status', default: '',
          options: [['', 'Any'], ['0', 'Cancelled'], ['1', 'Ongoing'], ['2', 'Completed']].map(([value, label]) => ({ value, label })),
        },
        {
          key: 'mode', type: 'select', label: 'Genres must', default: 'and',
          options: [['and', 'All match'], ['or', 'Any match']].map(([value, label]) => ({ value, label })),
        },
        { key: 'author', type: 'toggle', label: 'Text searches authors', default: false },
      ],
      capabilities: ['suggest'],
    },

    async search(q, cursor) {
      const page = cursor || 1;
      const text = q.text.trim();
      if (text) {
        if (q.include.length || q.exclude.length) throw host.error('site', 'MangaKatana searches by text or by genres, not both.');
        const r = await get(SITE + '/page/' + page, { search: text, search_by: q.filters.author === true ? 'author' : 'book_name' });
        // One match: the site goes straight to its page.
        const one = idOf(r.url);
        if (one) {
          if (page > 1) return { items: [] };
          const [d] = await r.select('html', { title: 'h1.heading', cover: 'div.media div.cover img@src' });
          return { items: [{ id: one, title: clean(d?.title), url: SITE + '/manga/' + one, kind: 'series', ...pictures(d?.cover) }] };
        }
        const items = await cards(r);
        return { items, next: (await r.select('a.next.page-numbers')).length ? page + 1 : null };
      }
      if (q.feed === 'latest' && !q.include.length && !q.exclude.length) {
        const r = await get(SITE + '/page/' + page);
        return { items: await cards(r), next: (await r.select('a.next.page-numbers')).length ? page + 1 : null };
      }
      /** @param {string} t */
      const slugOf = (t) => {
        const at = t.indexOf(':'), ns = at < 0 ? 'genre' : t.slice(0, at), name = genreSlug(at < 0 ? t : t.slice(at + 1));
        if (ns !== 'genre' && ns !== 'tag') throw host.error('site', 'MangaKatana searches by genre only, not "' + t + '".');
        if (!GENRES.includes(name)) throw host.error('site', 'MangaKatana has no genre "' + name + '".');
        return name;
      };
      /** @type {Record<string, string>} */
      const p = { filter: '1', order: q.sort || 'latest', include_mode: String(q.filters.mode || 'and'), chapters: '1' };
      if (q.include.length) p.include = q.include.map(slugOf).join('_');
      if (q.exclude.length) p.exclude = q.exclude.map(slugOf).join('_');
      if (q.filters.status) p.status = String(q.filters.status);
      const r = await get(SITE + '/manga/page/' + page, p);
      return { items: await cards(r), next: (await r.select('a.next.page-numbers')).length ? page + 1 : null };
    },

    async item(id) {
      const url = SITE + '/manga/' + id;
      const r = await get(url);
      const [d] = await r.select('html', { title: 'h1.heading', cover: 'div.media div.cover img@src', status: '.value.status', alt: '.alt_name' });
      const title = clean(d?.title);
      if (!title) throw host.error('notFound', 'Not on MangaKatana (removed, or a wrong link).');
      const tags = [];
      for (const g of await r.select('.genres > a')) tags.push('genre:' + tagName(g.text));
      for (const a of await r.select('a.author')) if (clean(a.text)) tags.push('author:' + tagName(a.text));
      const st = clean(d?.status).toLowerCase();
      if (st.includes('ongoing')) tags.push('status:ongoing');
      else if (st.includes('completed')) tags.push('status:completed');
      const summary = (await r.select('.summary > p')).map((p) => clean(p.text)).filter(Boolean).join('\n\n');
      const rows = await r.select('tr', { href: '.chapter a@href', name: '.chapter a', date: '.update_time' });
      /** @type {Hon.Chapter[]} */
      const chapters = [];
      for (const row of rows) {
        const ch = /\/manga\/[^/]+\/(c[^/?#]+)/.exec(String(row.href || ''))?.[1];
        if (!ch) continue;
        const name = clean(row.name);
        chapters.push({ id: ch, title: name, number: chapterNumber(name, ch.slice(1)), posted: parseDate(String(row.date || '').replace(/-/g, ' '), 'mdy'), language: 'en' });
      }
      chapters.reverse();
      readingOrder(chapters);
      const alts = clean(d?.alt).split(/\s*;\s*/).filter(Boolean);
      return {
        id,
        title,
        altTitle: alts[0],
        altTitles: alts,
        ...pictures(d?.cover),
        url,
        kind: 'series',
        tags: [...new Set(tags)],
        description: [summary, alts.length ? 'Also known as: ' + alts.join(' · ') : ''].filter(Boolean).join('\n\n') || undefined,
        chapters,
      };
    },

    async pages(req) {
      if (!req.chapter) throw host.error('site', 'Pick a chapter of this series.');
      const url = SITE + '/manga/' + req.id + '/' + req.chapter;
      const html = await (await get(url)).text();
      const name = /data-src['"],\s*(\w+)/.exec(html)?.[1];
      const list = name ? new RegExp('var\\s+' + name + '\\s*=\\s*\\[([^\\[\\]]*)\\]').exec(html)?.[1] : undefined;
      const urls = [...String(list || '').matchAll(/'([^']*)'/g)].map((m) => m[1]).filter((u) => /^https?:/.test(u));
      if (!urls.length) throw host.error('site', 'MangaKatana has no pages for this chapter.');
      return urls.map((u) => ({ url: u, headers: { Referer: url } }));
    },

    async suggest(text) {
      const t = genreSlug(text);
      return GENRES.filter((g) => g.includes(t)).slice(0, 20).map((g) => ({ tag: 'genre:' + g.replace(/-/g, ' ') }));
    },

    tests: {
      async 'the latest list has covers, and a series opens with chapters and pages'() {
        const r = await this.search(query({ feed: 'latest' }), null);
        if (r.items.length < 10) throw new Error('only ' + r.items.length + ' listed');
        const item = await this.item(r.items[0].id);
        const ch = item.chapters || [];
        if (!ch.length) throw new Error('no chapters');
        if (!(await this.pages({ id: item.id, chapter: ch[ch.length - 1].id })).length) throw new Error('no pages');
      },
    },
  };
}

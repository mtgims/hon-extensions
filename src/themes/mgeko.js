// @ts-check
// MgeKo (mgeko.cc, once Manga Raw Club): lists and search from the JSON its browse page loads,
// series and chapters from the HTML pages.

// Raised when this file changes in a way users should get: every site's version is
// 1.<MGEKO_REVISION>.<its own rev>.
const MGEKO_REVISION = 0;

const MGEKO_GENRES = [
  'Action', 'Adventure', 'Comedy', 'Cooking', 'Drama', 'Fantasy', 'Gender Bender', 'Harem', 'Historical', 'Horror', 'Isekai', 'Josei', 'Ladies',
  'Manga', 'Manhua', 'Manhwa', 'Martial Arts', 'Mature', 'Mecha', 'Medical', 'Mystery', 'One Shot', 'Psychological', 'Romance', 'School Life',
  'Sci Fi', 'Seinen', 'Shoujo', 'Shounen', 'Slice Of Life', 'Sports', 'Supernatural', 'Tragedy', 'Webtoons',
];

/** @param {string[][]} pairs */
const mgekoOptions = (pairs) => pairs.map(([value, label]) => ({ value, label }));

/**
 * @typedef {object} MgekoSite
 * @property {string} file
 * @property {string} id
 * @property {string} name
 * @property {string} site  https://host, no trailing slash
 * @property {string[]} languages
 * @property {number} [rev]
 * @property {string} [icon]  a file in icons/, built in by tool/themes.py
 * @property {string} [about]
 */

/** @param {MgekoSite} c @returns {Hon.Extension<number>} */
function mgeko(c) {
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
  const picture = (src) => (src ? { url: resolveUrl(src, SITE + '/'), headers: REF } : undefined);
  /** @param {string} id */
  const pathOf = (id) => '/manga/' + encodeURIComponent(id) + '/';

  return {
    manifest: {
      id: c.id,
      name: c.name,
      version: '1.' + MGEKO_REVISION + '.' + (c.rev || 0),
      support: 'https://github.com/mtgims/hon-extensions',
      api: 1,
      description: (c.about || 'Manhwa, manhua and manga') + ' from ' + BARE,
      icon: c.icon,
      site: SITE + '/',
      languages: c.languages,
      hosts: [BARE],
      rateLimits: [{ host: BARE, requests: 3, seconds: 1 }],
      links: [{ match: '^https?://(?:www\\.)?' + BARE.replace(/\./g, '\\.') + '/manga/([^/?#]+)', id: '$1' }],
      sorts: [
        { key: 'latest', label: 'Latest update' },
        { key: 'popular_daily', label: 'Popular today' },
        { key: 'popular_weekly', label: 'Popular this week' },
        { key: 'popular_monthly', label: 'Popular this month' },
        { key: 'popular_all_time', label: 'Popular of all time' },
        { key: 'rating', label: 'Rating' },
        { key: 'reviewed', label: 'Most reviewed' },
        { key: 'recently_added', label: 'Recently added' },
        { key: 'az', label: 'Name' },
        { key: 'za', label: 'Name, Z to A' },
      ],
      feeds: [
        { key: 'latest', label: 'Latest updates' },
        { key: 'popular_weekly', label: 'Popular this week' },
        { key: 'recently_added', label: 'Recently added' },
      ],
      filters: [
        { key: 'type', type: 'select', label: 'Type', default: '', options: mgekoOptions([['', 'Any'], ['Manga', 'Manga'], ['Manhwa', 'Manhwa'], ['Manhua', 'Manhua'], ['Webtoon', 'Webtoon']]) },
        { key: 'status', type: 'select', label: 'Status', default: '', options: mgekoOptions([['', 'Any'], ['Ongoing', 'Ongoing'], ['Completed', 'Completed'], ['Hiatus', 'Hiatus']]) },
        { key: 'min', type: 'number', label: 'At least this many chapters' },
        { key: 'max', type: 'number', label: 'At most this many chapters' },
        { key: 'safe', type: 'toggle', label: 'The site’s safe mode', default: false },
      ],
      capabilities: ['suggest'],
    },

    async search(q, cursor) {
      const page = cursor || 1;
      const f = q.filters;
      /** @type {Record<string, string | number>} */
      const p = { page, sort: q.sort || q.feed || 'latest', safe_mode: f.safe && !q.feed ? 1 : 0 };
      /** @type {string[]} */
      const wanted = [];
      /** @type {string[]} */
      const unwanted = [];
      for (const [list, out] of /** @type {Array<[string[], string[]]>} */ ([[q.include, wanted], [q.exclude, unwanted]])) {
        for (const t of list) {
          const at = t.indexOf(':'), ns = at < 0 ? 'genre' : t.slice(0, at), name = tagName(at < 0 ? t : t.slice(at + 1));
          const g = ns === 'genre' || ns === 'tag' || ns === 'type' ? MGEKO_GENRES.find((x) => tagName(x) === name) : undefined;
          if (!g) throw host.error('site', c.name + ' has no genre "' + t + '" to search for.');
          out.push(g);
        }
      }
      if (wanted.length) p.include_genres = wanted.join(',');
      if (unwanted.length) p.exclude_genres = unwanted.join(',');
      if (q.text.trim()) p.q = q.text.trim();
      if (!q.feed) {
        if (f.type) p.type = String(f.type);
        if (f.status) p.status = String(f.status);
        if (Number(f.min) > 0) p.min_chapters = Number(f.min);
        if (Number(f.max) > 0) p.max_chapters = Number(f.max);
      }
      const d = await (await get('/browse-comics/ink/', p)).json();
      /** @type {Hon.Item[]} */
      const items = [];
      for (const x of d.results || []) {
        const id = /\/manga\/([^/?#]+)/.exec(String(x.url || ''))?.[1];
        const genres = (x.genres || []).map(tagName);
        // The site answers with titles that have any of the genres asked for, not all.
        if (!id || !wanted.every((g) => genres.includes(tagName(g)))) continue;
        items.push({
          id, title: clean(x.title), url: SITE + pathOf(id), kind: 'series', thumb: picture(x.cover),
          tags: [...genres.map((/** @type {string} */ g) => 'genre:' + g), ...(x.status ? ['status:' + tagName(x.status)] : [])],
          rating: x.rating > 0 ? x.rating : undefined,
        });
      }
      return { items, next: page < Number(d.pages) ? page + 1 : null, ...(wanted.length > 1 ? {} : { total: Number(d.total) || undefined }) };
    },

    async item(id) {
      const [r, all] = await Promise.all([get(pathOf(id)), get(pathOf(id) + 'all-chapters/')]);
      const [d] = await r.select('html', {
        title: 'h1.novel-title', alt: 'h2.alternative-title', cover: '.novel-header figure.cover img@data-src', author: '.novel-header .author [itemprop="author"]', about: 'p.description',
      });
      const title = clean(d?.title);
      if (!title) throw gone();
      const names = clean(d?.alt).split(/\s*•\s*/).filter((n) => n && n !== title);
      const tags = (await r.select('.novel-header .categories a')).map((g) => 'genre:' + tagName(g.text));
      for (const a of clean(d?.author).split(/\s*,\s*/)) if (a && !/^updating$/i.test(a)) tags.push('author:' + tagName(a));
      for (const s of await r.select('.header-stats span', { label: 'small', value: 'strong' })) if (tagName(s.label || '') === 'status' && s.value) tags.push('status:' + tagName(s.value));
      /** @type {Hon.Chapter[]} */
      const chapters = [];
      for (const x of await all.select('ul.chapter-list > li', { href: 'a@href', name: '.chapter-title', time: 'time@datetime' })) {
        const ch = /\/reader\/en\/([^/?#]+)/.exec(String(x.href || ''))?.[1];
        if (!ch) continue;
        // "24-5-eng-li" is chapter 24.5.
        const name = clean(x.name).replace(/-eng(?:-[a-z]+)?$/i, '');
        const m = /^(\d+)(?:-(\d+))?(?![\d-])(.*)$/.exec(name);
        const number = m ? Number(m[1] + (m[2] ? '.' + m[2] : '')) : undefined;
        const rest = m ? clean(m[3].replace(/[._]+/g, ' ')) : '';
        chapters.push({ id: ch, title: m ? 'Chapter ' + number + (rest ? ' (' + rest + ')' : '') : name, number, posted: parseDate(x.time), language: c.languages[0] });
      }
      chapters.reverse();
      readingOrder(chapters);
      return {
        id, title, altTitle: names[0], altTitles: names.length ? names : undefined, thumb: picture(d?.cover), url: SITE + pathOf(id), kind: 'series',
        tags: [...new Set(tags)], description: clean(d?.about).replace(/^.*?\bThe Summary is\s*/, '') || undefined, chapters,
      };
    },

    async pages(req) {
      if (!req.chapter) throw host.error('site', 'Pick a chapter of this series.');
      const r = await get('/reader/en/' + encodeURIComponent(req.chapter) + '/');
      const urls = (await r.select('img.mgr-page', { src: '@src', data: '@data-src' })).map((i) => picture(i.data || i.src)).filter((i) => !!i);
      if (!urls.length) throw host.error('site', c.name + ' has no pages for this chapter.');
      return urls;
    },

    async suggest(text) {
      const t = tagName(text);
      return MGEKO_GENRES.map(tagName).filter((g) => g.includes(t)).map((g) => ({ tag: 'genre:' + g }));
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

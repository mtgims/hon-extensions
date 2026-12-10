// @ts-check
// Manga Demon (demonicscans.org), from its HTML pages: lastupdates.php, advanced.php (genres,
// status, sort), search.php, chapters on the series page, pages at chaptered.php. Built with what
// Keiyoushi's Manga Demon extension for Mihon (src/en/mangademon) learned about the site.

// Raised when this file changes in a way users should get: the version is
// 1.<MANGADEMON_REVISION>.<its own rev>.
const MANGADEMON_REVISION = 0;

/**
 * @typedef {object} MangaDemonSite
 * @property {string} file
 * @property {string} id
 * @property {string} name
 * @property {string} site  https://host, no trailing slash
 * @property {string[]} languages
 * @property {string[]} [moreHosts]
 * @property {number} [rev]
 * @property {string} [icon]
 */

/** @param {MangaDemonSite} c @returns {Hon.Extension<number>} */
function mangademon(c) {
  const SITE = c.site.replace(/\/+$/, '');
  const BARE = SITE.replace(/^https?:\/\//, '').replace(/^www\./, '');
  const REF = { Referer: SITE + '/' };
  // Ids are the site's own (already encoded) path part.
  const seriesUrl = (/** @type {string} */ id) => SITE + '/manga/' + id;
  const GENRES = /** @type {Array<[string, string]>} */ ([
    ['Action', '1'], ['Adventure', '2'], ['Comedy', '3'], ['Cooking', '34'], ['Doujinshi', '25'], ['Drama', '4'], ['Ecchi', '19'],
    ['Fantasy', '5'], ['Gender Bender', '30'], ['Harem', '10'], ['Historical', '28'], ['Horror', '8'], ['Isekai', '33'], ['Josei', '31'],
    ['Martial Arts', '6'], ['Mature', '22'], ['Mecha', '32'], ['Mystery', '15'], ['One Shot', '26'], ['Psychological', '11'],
    ['Romance', '12'], ['School Life', '13'], ['Sci-fi', '16'], ['Seinen', '17'], ['Shoujo', '14'], ['Shoujo Ai', '23'], ['Shounen', '7'],
    ['Shounen Ai', '29'], ['Slice of Life', '21'], ['Smut', '27'], ['Sports', '20'], ['Supernatural', '9'], ['Tragedy', '18'], ['Webtoons', '24'],
  ]);

  /** @param {string} url */
  async function get(url) {
    const r = await host.fetch(url, { headers: REF });
    if (r.status === 404) throw host.error('notFound', 'Not on ' + c.name + ' (removed, or a wrong link).');
    if (r.status === 429) throw host.error('limit', c.name + ' asks to slow down. Try again in a minute.');
    if (!r.ok) throw host.error('site', c.name + ' answered ' + r.status + '.');
    return r;
  }

  /** @param {string | null | undefined} href */
  const idOf = (href) => /\/manga\/([^/?#]+)/.exec(String(href || ''))?.[1];
  /** @param {string | null | undefined} src */
  const thumb = (src) => (src ? { url: encodeURI(resolveUrl(String(src), SITE + '/')).replace(/%25/g, '%'), headers: REF } : undefined);

  /** @param {Array<Record<string, any>>} rows @returns {Hon.Item[]} */
  function items(rows) {
    /** @type {Map<string, Hon.Item>} */
    const seen = new Map();
    for (const row of rows) {
      const id = idOf(row.href);
      if (id && !seen.has(id)) seen.set(id, { id, title: clean(row.title), url: seriesUrl(id), kind: 'series', thumb: thumb(row.src) });
    }
    return [...seen.values()];
  }

  const rev = c.rev || 0;

  return {
    manifest: {
      id: c.id,
      name: c.name,
      version: '1.' + MANGADEMON_REVISION + '.' + rev,
      support: 'https://github.com/mtgims/hon-extensions',
      api: 1,
      description: 'Manga, manhwa and manhua in English from ' + BARE,
      icon: c.icon,
      site: SITE + '/',
      languages: c.languages,
      hosts: [BARE, ...(c.moreHosts || [])],
      rateLimits: [{ host: BARE, requests: 2, seconds: 1 }],
      links: [{ match: '^https?://(?:www\\.)?' + BARE.replace(/\./g, '\\.') + '/manga/([^/?#]+)', id: '$1' }],
      sorts: [
        { key: 'VIEWS DESC', label: 'Most viewed' },
        { key: 'NAME ASC', label: 'A–Z' },
      ],
      feeds: [
        { key: 'latest', label: 'Latest updates' },
        { key: 'popular', label: 'Popular' },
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
      if (text) {
        if (q.include.length) throw host.error('site', c.name + ' searches by title or by genres, not both.');
        if (page > 1) return { items: [] };
        const r = await get(SITE + '/search.php?manga=' + encodeURIComponent(text));
        return { items: items(await r.select('a[href*="/manga/"]', { href: '@href', title: 'div.seach-right > div', src: 'img@src' })) };
      }
      if (q.feed === 'latest' && !q.include.length) {
        const r = await get(SITE + '/lastupdates.php?list=' + page);
        const rows = await r.select('div#updates-container > div.updates-element', { href: 'div.updates-element-info a@href', title: 'div.updates-element-info h2 a', src: 'div.thumb img@src' });
        return { items: items(rows), next: (await r.select('div.pagination a')).some((a) => /next/i.test(clean(a.text))) ? page + 1 : null };
      }
      const parts = ['list=' + page, 'status=' + encodeURIComponent(String(q.filters.status || 'all')), 'orderby=' + encodeURIComponent(q.feed === 'popular' ? 'VIEWS DESC' : q.sort || 'VIEWS DESC')];
      for (const t of q.include) {
        const at = t.indexOf(':'), ns = at < 0 ? 'genre' : t.slice(0, at), name = tagName(at < 0 ? t : t.slice(at + 1));
        if (ns !== 'genre' && ns !== 'tag') throw host.error('site', c.name + ' searches by genre only, not "' + t + '".');
        const g = GENRES.find(([n]) => tagName(n) === name);
        if (!g) throw host.error('site', c.name + ' has no genre "' + name + '".');
        parts.push('genre%5B%5D=' + g[1]);
      }
      const r = await get(SITE + '/advanced.php?' + parts.join('&'));
      const rows = await r.select('div#advanced-content > div.advanced-element', { href: 'a@href', title: 'h1', src: 'img@src' });
      return { items: items(rows), next: (await r.select('div.pagination a')).some((a) => /next/i.test(clean(a.text))) ? page + 1 : null };
    },

    async item(id) {
      const url = seriesUrl(id);
      const r = await get(url);
      const [d] = await r.select('div#manga-info-container, body', { title: 'h1.big-fat-titles', cover: 'div#manga-page img@src', desc: 'div#manga-info-rightColumn > div > div.white-font' });
      const title = clean(d?.title);
      if (!title) throw host.error('notFound', 'Not on ' + c.name + ' (removed, or a wrong link).');
      const tags = (await r.select('div.genres-list > li')).map((g) => 'genre:' + tagName(g.text));
      for (const row of await r.select('div#manga-info-stats > div', { k: 'li:first-child', v: 'li:last-child' })) {
        const k = clean(row.k).toLowerCase(), v = clean(row.v);
        if (!v || /updating/i.test(v)) continue;
        if (k === 'author') for (const a of v.split(/\s*,\s*/)) tags.push('author:' + tagName(a));
        if (k === 'status') tags.push('status:' + tagName(v));
      }
      const rows = await r.select('div#chapters-list a.chplinks', { href: '@href', text: '', date: 'span' });
      /** @type {Hon.Chapter[]} */
      const chapters = [];
      for (const row of rows) {
        const m = /chaptered\.php\?manga=(\d+)&(?:amp;)?chapter=([^&#]+)/.exec(String(row.href || ''));
        if (!m) continue;
        const date = clean(row.date);
        const name = clean(String(row.text || '').replace(date, ''));
        chapters.push({ id: m[1] + '/' + m[2], title: name, number: chapterNumber(name, m[2]), posted: /^\d{4}-\d{2}-\d{2}$/.test(date) ? date : undefined, language: c.languages[0] });
      }
      chapters.sort((a, b) => (a.number ?? 0) - (b.number ?? 0));
      return { id, title, thumb: thumb(d?.cover), url, kind: 'series', tags: [...new Set(tags)], description: clean(d?.desc) || undefined, chapters };
    },

    async pages(req) {
      if (!req.chapter) throw host.error('site', 'Pick a chapter of this series.');
      const [manga, ch] = req.chapter.split('/');
      const url = SITE + '/chaptered.php?manga=' + manga + '&chapter=' + ch;
      const r = await get(url);
      const urls = (await r.select('div > img.imgholder', { src: '@src' })).map((i) => resolveUrl(String(i.src || ''), SITE + '/'))
        .filter((u) => /^https?:/.test(u) && !/\/img\/free_ads/.test(u)).map((u) => encodeURI(u).replace(/%25/g, '%'));
      if (!urls.length) throw host.error('site', c.name + ' has no pages for this chapter.');
      return urls.map((u) => ({ url: u, headers: REF }));
    },

    async suggest(text) {
      const t = tagName(text);
      return GENRES.filter(([n]) => tagName(n).includes(t)).slice(0, 20).map(([n]) => ({ tag: 'genre:' + tagName(n) }));
    },

    tests: {
      async 'the latest list has covers, and a series opens with chapters and pages'() {
        const r = await this.search(query({ feed: 'latest' }), null);
        if (r.items.length < 10) throw new Error('only ' + r.items.length + ' listed');
        const item = await this.item(r.items[0].id);
        const ch = item.chapters || [];
        if (!ch.length) throw new Error('no chapters');
        if (!(await this.pages({ id: item.id, chapter: ch[0].id })).length) throw new Error('no pages');
      },
    },
  };
}

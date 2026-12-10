// @ts-check
// MangaFox (fanfox.net), from its HTML pages: /directory (popular, ?latest), /search (title,
// genres in and out), chapters on the series page, pages from the mobile site's scrolling reader
// (m.fanfox.net/roll_manga). Built with what Keiyoushi's MangaFox extension for Mihon
// (src/en/mangafox) learned about the site.

// Raised when this file changes in a way users should get: the version is
// 1.<MANGAFOX_REVISION>.<its own rev>.
const MANGAFOX_REVISION = 0;

/**
 * @typedef {object} MangaFoxSite
 * @property {string} file
 * @property {string} id
 * @property {string} name
 * @property {string} site  https://host, no trailing slash
 * @property {string[]} languages
 * @property {string[]} [moreHosts]
 * @property {number} [rev]
 * @property {string} [icon]
 */

/** @param {MangaFoxSite} c @returns {Hon.Extension<number>} */
function mangafox(c) {
  const SITE = c.site.replace(/\/+$/, '');
  const BARE = SITE.replace(/^https?:\/\//, '').replace(/^www\./, '');
  const MOBILE = SITE.replace('://', '://m.');
  const REF = { Referer: SITE + '/' };
  const seriesUrl = (/** @type {string} */ id) => SITE + '/manga/' + id + '/';
  const GENRES = /** @type {Array<[string, number]>} */ ([
    ['Action', 1], ['Adventure', 2], ['Comedy', 3], ['Drama', 4], ['Fantasy', 5], ['Martial Arts', 6], ['Shounen', 7], ['Horror', 8],
    ['Supernatural', 9], ['Harem', 10], ['Psychological', 11], ['Romance', 12], ['School Life', 13], ['Shoujo', 14], ['Mystery', 15],
    ['Sci-fi', 16], ['Seinen', 17], ['Tragedy', 18], ['Ecchi', 19], ['Sports', 20], ['Slice of Life', 21], ['Mature', 22],
    ['Shoujo Ai', 23], ['Webtoons', 24], ['Doujinshi', 25], ['One Shot', 26], ['Smut', 27], ['Yaoi', 28], ['Josei', 29],
    ['Historical', 30], ['Shounen Ai', 31], ['Gender Bender', 32], ['Adult', 33], ['Yuri', 34], ['Mecha', 35], ['Lolicon', 36],
    ['Shotacon', 37],
  ]);

  // The site asks once whether to show adult titles; readway=2 makes the mobile reader list every page.
  let cookied = false;
  async function cookies() {
    if (cookied) return;
    await host.cookies.set(SITE + '/', { name: 'isAdult', value: '1' });
    await host.cookies.set(MOBILE + '/', { name: 'isAdult', value: '1' });
    await host.cookies.set(MOBILE + '/', { name: 'readway', value: '2' });
    cookied = true;
  }

  /** @param {string} url @param {Record<string, string>} [headers] */
  async function get(url, headers) {
    await cookies();
    const r = await host.fetch(url, { headers: { ...REF, ...headers } });
    if (r.status === 404) throw host.error('notFound', 'Not on ' + c.name + ' (removed, or a wrong link).');
    if (r.status === 429) throw host.error('limit', c.name + ' asks to slow down. Try again in a minute.');
    if (!r.ok) throw host.error('site', c.name + ' answered ' + r.status + '.');
    return r;
  }

  /** @param {string | null | undefined} src */
  const thumb = (src) => (src ? { url: resolveUrl(String(src), SITE + '/').replace(/^http:/, 'https:'), headers: REF } : undefined);
  /** @param {string | null | undefined} href */
  const idOf = (href) => /\/manga\/([^/?#]+)/.exec(String(href || ''))?.[1];

  /** @param {ExtensionHost.Response} r @param {string} sel */
  async function cards(r, sel) {
    const rows = await r.select(sel, { href: 'a@href', title: 'a@title', src: 'img@src' });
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
      version: '1.' + MANGAFOX_REVISION + '.' + rev,
      support: 'https://github.com/mtgims/hon-extensions',
      api: 1,
      description: 'Manga in English from ' + BARE,
      icon: c.icon,
      site: SITE + '/',
      languages: c.languages,
      hosts: [BARE, ...(c.moreHosts || [])],
      rateLimits: [{ host: BARE, requests: 1, seconds: 1 }],
      links: [{ match: '^https?://(?:www\\.|m\\.)?' + BARE.replace(/\./g, '\\.') + '/(?:roll_)?manga/([^/?#]+)', id: '$1' }],
      feeds: [
        { key: 'latest', label: 'Latest updates' },
        { key: 'popular', label: 'Popular' },
      ],
      capabilities: ['suggest'],
    },

    async search(q, cursor) {
      const page = cursor || 1;
      const text = q.text.trim();
      if (!text && !q.include.length && !q.exclude.length) {
        const r = await get(SITE + '/directory/' + (page > 1 ? page + '.html' : '') + (q.feed === 'popular' ? '' : '?latest'));
        const items = await cards(r, 'ul.manga-list-1-list li');
        return { items, next: (await r.select('.pager-list-left a.active + a + a')).length ? page + 1 : null };
      }
      /** @param {string} t */
      const idFor = (t) => {
        const at = t.indexOf(':'), ns = at < 0 ? 'genre' : t.slice(0, at), name = tagName(at < 0 ? t : t.slice(at + 1));
        if (ns !== 'genre' && ns !== 'tag') throw host.error('site', c.name + ' searches by genre only, not "' + t + '".');
        const g = GENRES.find(([n]) => tagName(n) === name);
        if (!g) throw host.error('site', c.name + ' has no genre "' + name + '".');
        return g[1];
      };
      const qs = ['title=' + encodeURIComponent(text), 'genres=' + q.include.map(idFor).join('%2C'), 'nogenres=' + q.exclude.map(idFor).join('%2C'), 'sort=', 'stype=1', 'page=' + page];
      const r = await get(SITE + '/search?' + qs.join('&'));
      const items = await cards(r, 'ul.manga-list-4-list li');
      return { items, next: (await r.select('.pager-list-left a.active + a + a')).length ? page + 1 : null };
    },

    async item(id) {
      const url = seriesUrl(id);
      const r = await get(url);
      const [d] = await r.select('html', { title: '.detail-info-right-title-font', tip: '.detail-info-right-title-tip', desc: 'p.fullcontent', cover: '.detail-info-cover-img@src' });
      const title = clean(d?.title);
      if (!title) throw host.error('notFound', 'Not on ' + c.name + ' (removed, or a wrong link).');
      const tags = [];
      for (const g of await r.select('.detail-info-right-tag-list a')) tags.push('genre:' + tagName(g.text));
      for (const a of await r.select('.detail-info-right-say a')) if (clean(a.text)) tags.push('author:' + tagName(a.text));
      const tip = clean(d?.tip).toLowerCase();
      if (tip.includes('ongoing')) tags.push('status:ongoing');
      else if (tip.includes('completed')) tags.push('status:completed');
      const rows = await r.select('ul.detail-main-list li a', { href: '@href', name: '.detail-main-list-main p', title: '@title', date: '.detail-main-list-main p.title2' });
      /** @type {Hon.Chapter[]} */
      const chapters = [];
      /** @type {Set<string>} */
      const seen = new Set();
      for (const row of rows) {
        const ch = new RegExp('/manga/' + id.replace(/[.*+?^${}()|[\]\\]/g, '\\$&') + '/(.+)/\\d+\\.html').exec(String(row.href || ''))?.[1];
        if (!ch || seen.has(ch)) continue;
        seen.add(ch);
        const name = clean(row.name);
        const n = Number(/c(\d+(?:\.\d+)?)$/.exec(ch)?.[1]);
        const vol = /^v(\w+)\//.exec(ch)?.[1];
        const date = clean(row.date);
        chapters.push({
          id: ch,
          title: (vol && vol !== 'TBD' && !/vol/i.test(name) ? 'Vol.' + vol.replace(/^0+(?=\d)/, '') + ' ' : '') + name,
          number: Number.isFinite(n) ? n : chapterNumber(name, ch),
          posted: /ago|today|yesterday/i.test(date) ? undefined : parseDate(date.replace(/,(\d{4})$/, ' $1'), 'mdy'),
          language: c.languages[0],
        });
      }
      chapters.reverse();
      readingOrder(chapters);
      return {
        id,
        title,
        thumb: thumb(d?.cover),
        url,
        kind: 'series',
        tags: [...new Set(tags)],
        description: clean(d?.desc) || undefined,
        chapters,
      };
    },

    async pages(req) {
      if (!req.chapter) throw host.error('site', 'Pick a chapter of this series.');
      const r = await get(MOBILE + '/roll_manga/' + req.id + '/' + req.chapter + '/1.html', { Referer: MOBILE + '/' });
      const urls = (await r.select('#viewer img', { src: '@data-original' })).map((i) => resolveUrl(String(i.src || ''), MOBILE + '/')).filter((u) => /^https?:/.test(u));
      if (!urls.length) throw host.error('site', c.name + ' has no pages for this chapter (it may be licensed and taken down).');
      return urls.map((u) => ({ url: u, headers: { Referer: MOBILE + '/' } }));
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
        if (!(await this.pages({ id: item.id, chapter: ch[ch.length - 1].id })).length) throw new Error('no pages');
      },
    },
  };
}

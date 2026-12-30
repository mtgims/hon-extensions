// @ts-check
// Sites built on Yii with their latest chapters at /page/<n>/, a search at /search/ and a page per
// genre, author and artist. Each site is a line in yiimanga.sites.json.

// Raised when this file changes in a way users should get: every site's version is
// 1.<YIIMANGA_REVISION>.<its own rev>.
const YIIMANGA_REVISION = 1;

/**
 * @typedef {object} YiiMangaSite
 * @property {string} file
 * @property {string} id
 * @property {string} name
 * @property {string} site  https://host, no trailing slash
 * @property {string[]} languages
 * @property {boolean} [adult]  everything on the site is
 * @property {number} [rev]
 * @property {string} [icon]  a file in icons/, built in by tool/themes.py
 * @property {string} [about]
 * @property {string} [path]  where series live, default 'manga'
 * @property {Record<string, string>} [words]  its folders for genre, author and artist pages, when not in English
 */

/** @param {YiiMangaSite} c @returns {Hon.Extension<number>} */
function yiimanga(c) {
  const SITE = c.site.replace(/\/+$/, '');
  const BARE = SITE.replace(/^https?:\/\//, '').replace(/^www\./, '');
  const PATH = c.path || 'manga';
  const REF = { Referer: SITE + '/' };
  /** @type {Record<string, string>} */
  const WORDS = { genre: 'genre', author: 'author', artist: 'artist', ...c.words };
  /** Its fact headings, in both languages. @type {Array<[RegExp, string]>} */
  const FACTS = [[/^g[eé]n/i, 'genre'], [/^aut/i, 'author'], [/^art/i, 'artist'], [/^t[iy]p/i, 'type'], [/^(?:status|estado)/i, 'status'], [/^alt/i, 'alt']];
  const seriesUrl = (/** @type {string} */ id) => SITE + '/' + PATH + '/' + id + '/';
  const idRe = new RegExp('/' + PATH + '/([^/?#]+)');
  const gone = () => host.error('notFound', 'Not on ' + c.name + ' (removed, or a wrong link).');

  /** @param {string} url @param {ExtensionHost.FetchOptions['query']} [query] */
  async function get(url, query) {
    const r = await host.fetch(url, { query, headers: REF });
    if (r.status === 404) throw gone();
    if (r.status === 429) throw host.error('limit', c.name + ' asks to slow down. Try again in a minute.');
    if (!r.ok) throw host.error('site', c.name + ' answered ' + r.status + '.');
    return r;
  }

  /** @param {ExtensionHost.Response} r @param {number} page @returns {Promise<Hon.Page<number>>} */
  async function cards(r, page) {
    /** @type {Map<string, Hon.Item>} */
    const seen = new Map();
    for (const row of await r.select('div.latest-item', { href: '.latest-left a@href', title: '.title-smaller', ...imgFields('.latest-left img') })) {
      const id = idRe.exec(String(row.href || ''))?.[1];
      const title = clean(row.title);
      if (!id || !title || seen.has(id)) continue;
      const src = bestImage(row, SITE + '/');
      seen.set(id, { id, title, url: seriesUrl(id), kind: 'series', thumb: src ? { url: src, headers: REF } : undefined });
    }
    const more = (await r.select('ul.pagination li.next a')).length > 0;
    return { items: [...seen.values()], next: more && seen.size ? page + 1 : null };
  }

  return {
    manifest: {
      id: c.id,
      name: c.name,
      version: '1.' + YIIMANGA_REVISION + '.' + (c.rev || 0),
      support: 'https://github.com/mtgims/hon-extensions',
      api: 1,
      description: (c.about || 'Manhwa and manga') + ' from ' + BARE,
      icon: c.icon,
      site: SITE + '/',
      languages: c.languages,
      ...(c.adult ? { adult: true } : {}),
      hosts: [BARE],
      rateLimits: [{ host: BARE, requests: 2, seconds: 1 }],
      links: [{ match: '^https?://(?:www\\.)?' + BARE.replace(/\./g, '\\.') + '/' + PATH + '/([^/?#]+)', id: '$1' }],
      sorts: [
        { key: '', label: 'Latest update' },
        { key: 'views', label: 'Popular (of a genre)' },
        { key: 'rating', label: 'Rating (of a genre)' },
        { key: 'alphabet', label: 'A–Z (of a genre)' },
      ],
      feeds: [{ key: 'latest', label: 'Latest updates' }],
    },

    async search(q, cursor) {
      const page = cursor || 1;
      const text = q.text.trim();
      if (text) {
        if (q.include.length) throw host.error('site', c.name + ' can’t search a title and a genre together.');
        return cards(await get(SITE + '/search/', { s: text, ...(page > 1 ? { page } : {}) }), page);
      }
      if (q.include.length > 1) throw host.error('site', c.name + ' lists one genre, author or artist at a time.');
      let path = '';
      if (q.include.length) {
        const t = q.include[0], at = t.indexOf(':');
        const word = WORDS[at < 0 || t.startsWith('tag:') ? 'genre' : t.slice(0, at)];
        if (!word) throw host.error('site', c.name + ' lists by genre, author or artist, not "' + t + '".');
        path = word + '/' + slugify(t.slice(at + 1)) + '/';
      }
      const sort = path && q.feed !== 'latest' ? q.sort : '';
      const r = await get(SITE + '/' + path + (page > 1 ? 'page/' + page + '/' : ''), sort ? { order: sort } : undefined);
      // One it doesn't have sends to the home page.
      if (path && !r.url.includes('/' + path)) return { items: [], next: null };
      return cards(r, page);
    },

    async item(id) {
      const url = seriesUrl(id);
      const r = await get(url);
      const [d] = await r.select('html', { title: 'h1.main-info-title', heading: '.main-info-list h4', ...imgFields('img.img-cover') });
      const title = clean(d?.title);
      if (!title) throw gone();
      const tags = [];
      let other = clean(d.heading);
      for (const row of await r.select('.main-info-list li', { k: 'h5', v: 'span', text: 'div' })) {
        const kind = FACTS.find(([re]) => re.test(clean(row.k)))?.[1];
        if (kind === 'alt') other = clean(row.text);
        if ((kind === 'type' || kind === 'status') && row.v) tags.push(kind + ':' + tagName(row.v));
      }
      for (const [kind, word] of Object.entries(WORDS)) {
        for (const a of await r.select('.main-info-list a[href*="/' + word + '/"]')) if (clean(a.text)) tags.push(kind + ':' + tagName(a.text));
      }
      const altTitles = other.split(/\s*\/\s*/).filter((x) => x && x !== title);
      const chRe = new RegExp('/' + PATH + '/[^/]+/([^/?#]+)');
      /** @type {Hon.Chapter[]} */
      const chapters = [];
      for (const row of await r.select('ul.chapter-list li', { href: 'a@href', name: '.chapter-name', time: '.ct-update' })) {
        const ch = chRe.exec(String(row.href || ''))?.[1];
        if (!ch) continue;
        const name = clean(row.name);
        chapters.push({ id: ch, title: name, number: chapterNumber(name, ch), posted: parseDate(row.time), language: c.languages[0] });
      }
      chapters.reverse();
      readingOrder(chapters);
      const cover = bestImage(d, url);
      return {
        id, title, url, kind: 'series', chapters,
        altTitle: altTitles[0],
        altTitles: altTitles.length ? altTitles : undefined,
        thumb: cover ? { url: cover, headers: REF } : undefined,
        tags: [...new Set(tags)],
        description: textOf((await r.select('.short-desc-content'))[0]?.html || '') || undefined,
      };
    },

    async pages(req) {
      if (!req.chapter) throw host.error('site', 'Pick a chapter of this series.');
      const url = seriesUrl(req.id) + req.chapter + '/';
      const r = await get(url);
      const urls = (await r.select('img[alt*="Page "]', imgFields(''))).map((i) => bestImage(i, url, 5000)).filter((u) => !!u);
      if (!urls.length) throw host.error('site', c.name + ' has no pages for this chapter.');
      return [...new Set(urls)].map((u) => ({ url: /** @type {string} */ (u), headers: REF }));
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

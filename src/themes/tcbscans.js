// @ts-check
// TCB Scans (tcbonepiecechapters.com), from its HTML pages: one page lists every series, and the
// home page the newest chapters.

// Raised when this file changes in a way users should get: every site's version is
// 1.<TCBSCANS_REVISION>.<its own rev>.
const TCBSCANS_REVISION = 0;

/**
 * @typedef {object} TcbScansSite
 * @property {string} file
 * @property {string} id
 * @property {string} name
 * @property {string} site  https://host, no trailing slash
 * @property {string[]} languages
 * @property {number} [rev]
 * @property {string} [icon]  a file in icons/, built in by tool/themes.py
 * @property {string} [about]
 */

/** @param {TcbScansSite} c @returns {Hon.Extension<number>} */
function tcbscans(c) {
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

  async function series() {
    const r = await get('/projects');
    /** @type {Map<string, Hon.Item>} */
    const items = new Map();
    for (const x of await r.select('a[href^="/mangas/"]', { href: '@href', name: '', src: 'img@src' })) {
      const id = /^\/mangas\/(\d+)/.exec(String(x.href))?.[1];
      if (!id) continue;
      const it = items.get(id) || { id, title: '', url: SITE + x.href, kind: /** @type {const} */ ('series') };
      it.title = it.title || clean(x.name);
      it.thumb = it.thumb || picture(x.src);
      items.set(id, it);
    }
    return [...items.values()];
  }

  return {
    manifest: {
      id: c.id,
      name: c.name,
      version: '1.' + TCBSCANS_REVISION + '.' + (c.rev || 0),
      support: 'https://github.com/mtgims/hon-extensions',
      api: 1,
      description: (c.about || 'Shounen manga translated by TCB Scans') + ' from ' + BARE,
      icon: c.icon,
      site: SITE + '/',
      languages: c.languages,
      hosts: [BARE],
      rateLimits: [{ host: BARE, requests: 2, seconds: 1 }],
      links: [{ match: '^https?://(?:www\\.)?' + BARE.replace(/\./g, '\\.') + '/mangas/(\\d+)', id: '$1' }],
      feeds: [{ key: 'latest', label: 'Latest updates' }],
    },

    async search(q) {
      if (q.include.length || q.exclude.length) throw host.error('site', c.name + ' has no tags to search by.');
      const all = await series();
      if (q.feed === 'latest') {
        // A chapter there names its series but doesn't link it.
        const names = (await (await get('/')).select('a[href^="/chapters/"]')).map((a) => tagName(a.text)).filter(Boolean);
        const byLength = [...all].sort((a, b) => b.title.length - a.title.length);
        const newest = names.map((n) => byLength.find((s) => n.startsWith(tagName(s.title) + ' '))).filter((s) => !!s);
        return { items: [...new Set(newest)] };
      }
      const words = plain(q.text).split(/\s+/).filter(Boolean);
      return { items: all.filter((s) => words.every((w) => plain(s.title).includes(w))) };
    },

    async item(id) {
      const r = await get('/mangas/' + id + '/-');
      const [d] = await r.select('html', { title: 'h1', cover: 'main img[height]@src', about: 'h1 + p' });
      const title = clean(d?.title);
      if (!title) throw gone();
      /** @type {Hon.Chapter[]} */
      const chapters = [];
      for (const x of await r.select('a[href^="/chapters/"]', { href: '@href', name: 'div.font-bold', about: 'div.font-bold + div' })) {
        const ch = /^\/chapters\/(\d+)/.exec(String(x.href))?.[1];
        if (!ch) continue;
        const full = clean(x.name), about = clean(x.about);
        const name = full.toLowerCase().startsWith(title.toLowerCase() + ' ') ? full.slice(title.length + 1) : full;
        chapters.push({ id: ch, title: name + (about ? ': ' + about : ''), number: chapterNumber(name), language: c.languages[0] });
      }
      chapters.reverse();
      readingOrder(chapters);
      return { id, title, thumb: picture(d?.cover), url: r.url, kind: 'series', tags: [], description: clean(d?.about) || undefined, chapters };
    },

    async pages(req) {
      if (!req.chapter) throw host.error('site', 'Pick a chapter of this series.');
      const r = await get('/chapters/' + req.chapter + '/-');
      const urls = (await r.select('img.fixed-ratio-content', { src: '@src' })).map((i) => picture(i.src)).filter((i) => !!i);
      if (!urls.length) throw host.error('site', c.name + ' has no pages for this chapter.');
      return urls;
    },

    tests: {
      async 'the latest list has covers, and a series opens with chapters and pages'() {
        const r = await this.search(query({ feed: 'latest' }), null);
        if (r.items.length < 3) throw new Error('only ' + r.items.length + ' listed');
        await opensOne(this, r.items, 'last');
      },
    },
  };
}

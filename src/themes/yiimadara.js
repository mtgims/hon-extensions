// @ts-check
// Sites built on Yii that copy Madara's look: lists at /<directory>/<n>, chapters on the series
// page, pages in .read-content. Each site is a line in yiimadara.sites.json. Built with what
// Keiyoushi's YiiMadara theme for Mihon (lib-multisrc/yiimadara) learned about these sites.

// Raised when this file changes in a way users should get: every site's version is
// 1.<YIIMADARA_REVISION>.<its own rev>.
const YIIMADARA_REVISION = 2;

/**
 * @typedef {object} YiiMadaraSite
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
 * @property {string} [directory]  the list of every series, default 'manga'
 * @property {boolean} [pageSegment]  lists page as /<dir>/page/<n>
 * @property {boolean} [slash]  URLs end in /
 * @property {string} [searchParam]  default 'q'
 * @property {string[]} [moreHosts]  image hosts
 */

/** @param {YiiMadaraSite} c @returns {Hon.Extension<number>} */
function yiimadara(c) {
  const SITE = c.site.replace(/\/+$/, '');
  const BARE = SITE.replace(/^https?:\/\//, '').replace(/^www\./, '');
  const PATH = c.path || 'manga';
  const DIR = c.directory || 'manga';
  const END = c.slash ? '/' : '';
  const REF = { Referer: SITE + '/' };
  const seriesUrl = (/** @type {string} */ id) => SITE + '/' + PATH + '/' + id + END;

  /** @param {string} url @param {ExtensionHost.FetchOptions['query']} [query] */
  async function get(url, query) {
    const r = await host.fetch(url, { query, headers: REF });
    if (r.status === 404) throw host.error('notFound', 'Not on ' + c.name + ' (removed, or a wrong link).');
    if (r.status === 429) throw host.error('limit', c.name + ' asks to slow down. Try again in a minute.');
    if (!r.ok) throw host.error('site', c.name + ' answered ' + r.status + '.');
    return r;
  }

  /** @param {string} path @param {number} page */
  const listUrl = (path, page) => SITE + '/' + path + (c.pageSegment ? '/page/' : '/') + page + END;

  const idRe = new RegExp('/' + PATH + '/([^/?#]+)');

  /** @param {ExtensionHost.Response} r */
  async function cards(r) {
    const rows = await r.select('div.page-item, div.page-item-detail, div.home-item, div.manga-item', { href: 'h3 a@href', title: 'h3 a', ...imgFields('img') });
    /** @type {Map<string, Hon.Item>} */
    const seen = new Map();
    for (const row of rows) {
      const id = idRe.exec(String(row.href || ''))?.[1];
      if (!id || seen.has(id)) continue;
      const src = row.data || row.src;
      seen.set(id, { id, title: clean(row.title), url: seriesUrl(id), kind: 'series', thumb: src ? { url: resolveUrl(src, SITE + '/'), headers: REF } : undefined });
    }
    const more = (await r.select('#blog-pager li.next a')).length > 0;
    return { items: [...seen.values()], more };
  }

  /** @returns {Promise<Array<{ name: string, path: string }>>} */
  async function genres() {
    /** @type {Array<{ name: string, path: string }> | null} */
    const kept = await host.cache.get('genres');
    if (kept) return kept;
    const r = await get(SITE + '/');
    /** @type {Map<string, string>} */
    const seen = new Map();
    for (const a of await r.select('a[href*="genre/"]', { href: '@href', text: '' })) {
      const path = String(a.href || '').replace(/^https?:\/\/[^/]+/, '').replace(/^\/+|\/+$/g, '');
      const name = clean(a.text);
      if (path && name && !seen.has(path)) seen.set(path, name);
    }
    const list = [...seen].map(([path, name]) => ({ name, path }));
    await host.cache.set('genres', list, 86400);
    return list;
  }

  const rev = c.rev || 0;

  return {
    manifest: {
      id: c.id,
      name: c.name,
      version: '1.' + YIIMADARA_REVISION + '.' + rev,
      support: 'https://github.com/mtgims/hon-extensions',
      api: 1,
      description: (c.about || 'Manhwa and manga') + ' from ' + BARE,
      icon: c.icon,
      site: SITE + '/',
      languages: c.languages,
      ...(c.adult ? { adult: true } : {}),
      hosts: [BARE, ...(c.moreHosts || [])],
      rateLimits: [{ host: BARE, requests: 2, seconds: 1 }],
      links: [{ match: '^https?://(?:www\\.)?' + BARE.replace(/\./g, '\\.') + '/' + PATH + '/([^/?#]+)', id: '$1' }],
      sorts: [
        { key: '', label: 'Latest update' },
        { key: 'trending', label: 'Trending' },
        { key: 'latest', label: 'Newest' },
        { key: 'rating', label: 'Rating' },
        { key: 'alphabet', label: 'A–Z' },
      ],
      feeds: [
        { key: 'latest', label: 'Latest updates' },
        { key: 'popular', label: 'Trending' },
      ],
      capabilities: ['suggest'],
    },

    async search(q, cursor) {
      const page = cursor || 1;
      const text = q.text.trim();
      if (text) {
        if (q.include.length) throw host.error('site', c.name + ' can’t search a title and a genre together.');
        // Plain apostrophes make its search fail.
        const r = await get(SITE + '/search' + END, { [c.searchParam || 'q']: text.replace(/'/g, '’'), page });
        const { items, more } = await cards(r);
        return { items, next: more && items.length ? page + 1 : null };
      }
      if (q.include.length > 1) throw host.error('site', c.name + ' lists one genre at a time.');
      let path = DIR;
      for (const t of q.include) {
        const at = t.indexOf(':'), ns = at < 0 ? 'genre' : t.slice(0, at), name = tagName(at < 0 ? t : t.slice(at + 1));
        if (ns !== 'genre' && ns !== 'tag') throw host.error('site', c.name + ' lists by genre only, not "' + t + '".');
        const g = (await genres()).find((x) => tagName(x.name) === name);
        if (!g) throw host.error('site', c.name + ' has no genre "' + name + '".');
        path = g.path;
      }
      const sort = q.feed === 'popular' ? 'trending' : q.feed === 'latest' ? '' : q.sort || '';
      const r = await get(listUrl(path, page), sort ? { orderby: sort } : undefined);
      const { items, more } = await cards(r);
      return { items, next: more && items.length ? page + 1 : null };
    },

    async item(id) {
      const url = seriesUrl(id);
      const r = await get(url);
      const head = (await r.select('.post-title h1'))[0]?.html || '';
      const title = textOf(head.replace(/<span[^>]*>[\s\S]*?<\/span>/gi, ''));
      if (!title) throw host.error('notFound', 'Not on ' + c.name + ' (removed, or a wrong link).');
      const [d] = await r.select('html', imgFields('.summary_image img'));
      /** @type {Map<string, string>} */
      const facts = new Map();
      for (const f of await r.select('.post-content_item', { k: '.summary-heading, b', v: '.summary-content' })) {
        const k = clean(f.k).replace(/[:(].*$/, '').trim().toLowerCase();
        if (k && !facts.has(k)) facts.set(k, clean(f.v));
      }
      /** @param {string} k */
      const fact = (k) => {
        const v = facts.get(k) || '';
        return /^(updating|n\/a|-)$/i.test(v) ? '' : v;
      };
      const tags = [];
      for (const g of fact('genre').split(/\s*,\s*/).filter(Boolean)) tags.push('genre:' + tagName(g));
      for (const a of fact('author').split(/\s*,\s*/).filter(Boolean)) tags.push('author:' + tagName(a));
      for (const a of fact('artist').split(/\s*,\s*/).filter(Boolean)) tags.push('artist:' + tagName(a));
      if (fact('type')) tags.push('type:' + tagName(fact('type')));
      if (fact('status')) tags.push('status:' + tagName(fact('status')));
      const alt = fact('alternative');
      const descHtml = (await r.select('.dsct, .ss-manga, .post-content_item .entry-content'))[0]?.html || '';
      const rows = await r.select('ul.row-content-chapter li', { href: 'a@href', name: 'a', time: '.chapter-time' });
      const chRe = new RegExp('/' + PATH + '/[^/]+/([^/?#]+)');
      /** @type {Hon.Chapter[]} */
      const chapters = [];
      for (const row of rows) {
        const ch = chRe.exec(String(row.href || ''))?.[1];
        if (!ch) continue;
        const name = clean(row.name);
        chapters.push({ id: ch, title: name, number: chapterNumber(name, ch), posted: parseDate(row.time, 'dmy'), language: c.languages[0] });
      }
      chapters.reverse();
      readingOrder(chapters);
      const cover = d?.data || d?.src;
      return {
        id,
        title,
        altTitle: alt ? alt.split(/\s*[,;]\s*/)[0] : undefined,
        altTitles: alt ? alt.split(/\s*[,;]\s*/).filter(Boolean) : undefined,
        thumb: cover ? { url: resolveUrl(cover, url), headers: REF } : undefined,
        url,
        kind: 'series',
        tags: [...new Set(tags)],
        description: [textOf(descHtml.replace(/<\/p>\s*<p[^>]*>/gi, '\n\n')), alt ? 'Also known as: ' + alt : ''].filter(Boolean).join('\n\n') || undefined,
        chapters,
      };
    },

    async pages(req) {
      if (!req.chapter) throw host.error('site', 'Pick a chapter of this series.');
      const url = SITE + '/' + PATH + '/' + req.id + '/' + req.chapter + END;
      const r = await get(url);
      const urls = (await r.select('.read-content img', imgFields(''))).map((i) => String(i.data || i.src || '')).filter((u) => u && !u.startsWith('data:'));
      if (!urls.length) throw host.error('site', c.name + ' has no pages for this chapter.');
      return urls.map((u) => ({ url: resolveUrl(u, url), headers: REF }));
    },

    async suggest(text) {
      const t = tagName(text);
      return (await genres()).filter((g) => tagName(g.name).includes(t)).slice(0, 20).map((g) => ({ tag: 'genre:' + tagName(g.name) }));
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

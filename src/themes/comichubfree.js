// @ts-check
// ComicHubFree (comichubfree.com), from its HTML pages: /new-comic, /popular-comic, /search-comic,
// a comic's issues on its (paged) page, every page of an issue at <issue>/all. Built with what
// Keiyoushi's ComicHubFree extension for Mihon (src/en/comichubfree) learned about the site.

// Raised when this file changes in a way users should get: the version is
// 1.<COMICHUBFREE_REVISION>.<its own rev>.
const COMICHUBFREE_REVISION = 0;

/**
 * @typedef {object} ComicHubFreeSite
 * @property {string} file
 * @property {string} id
 * @property {string} name
 * @property {string} site  https://host, no trailing slash
 * @property {string[]} languages
 * @property {string[]} [moreHosts]
 * @property {number} [rev]
 * @property {string} [icon]
 */

/** @param {ComicHubFreeSite} c @returns {Hon.Extension<number>} */
function comichubfree(c) {
  const SITE = c.site.replace(/\/+$/, '');
  const BARE = SITE.replace(/^https?:\/\//, '').replace(/^www\./, '');
  const REF = { Referer: SITE + '/' };
  const comicUrl = (/** @type {string} */ id) => SITE + '/comic/' + id;

  /** @param {string} url @param {ExtensionHost.FetchOptions['query']} [query] */
  async function get(url, query) {
    const r = await host.fetch(url, { query, headers: REF });
    if (r.status === 404) throw host.error('notFound', 'Not on ' + c.name + ' (removed, or a wrong link).');
    if (r.status === 429) throw host.error('limit', c.name + ' asks to slow down. Try again in a minute.');
    if (!r.ok) throw host.error('site', c.name + ' answered ' + r.status + '.');
    return r;
  }

  /** @param {any} src @param {any} data */
  const real = (src, data) => String(data || (String(src || '').startsWith('data:') ? '' : src || ''));

  /** @param {string} url @param {ExtensionHost.FetchOptions['query']} query @param {number} page */
  async function list(url, query, page) {
    const r = await get(url, query);
    const rows = await r.select('.movie-list-index > .cartoon-box', { href: 'a@href', title: 'h3', src: 'img@src', data: 'img@data-src' });
    /** @type {Hon.Item[]} */
    const items = [];
    for (const row of rows) {
      const id = /\/comic\/([^/?#]+)/.exec(String(row.href || ''))?.[1];
      const img = real(row.src, row.data);
      if (id && row.title) items.push({ id, title: clean(row.title), url: comicUrl(id), kind: 'series', thumb: img ? { url: img, headers: REF } : undefined });
    }
    return { items, next: (await r.select('ul.pagination a[rel=next]')).length ? page + 1 : null };
  }

  const rev = c.rev || 0;

  return {
    manifest: {
      id: c.id,
      name: c.name,
      version: '1.' + COMICHUBFREE_REVISION + '.' + rev,
      support: 'https://github.com/mtgims/hon-extensions',
      api: 1,
      description: 'Western comics in English from ' + BARE,
      icon: c.icon,
      site: SITE + '/',
      languages: c.languages,
      hosts: [BARE, ...(c.moreHosts || [])],
      rateLimits: [{ host: BARE, requests: 2, seconds: 1 }],
      links: [{ match: '^https?://(?:www\\.)?' + BARE.replace(/\./g, '\\.') + '/comic/([^/?#]+)', id: '$1' }],
      feeds: [
        { key: 'latest', label: 'New comics' },
        { key: 'popular', label: 'Popular' },
      ],
    },

    async search(q, cursor) {
      const page = cursor || 1;
      const text = q.text.trim();
      if (q.include.length || q.exclude.length) throw host.error('site', c.name + ' searches by title only.');
      if (text) return list(SITE + '/search-comic', { key: text, page }, page);
      return list(SITE + (q.feed === 'popular' ? '/popular-comic' : '/new-comic'), { page }, page);
    },

    async item(id) {
      const url = comicUrl(id);
      let r = await get(url);
      const [d] = await r.select('div.movie-info, body', { title: 'h1', src: 'div.series-info img@src', data: 'div.series-info img@data-src', desc: 'div#film-content' });
      /** @type {Record<string, { text: string, links: string[] }>} */
      const info = {};
      let key = '';
      for (const el of await r.select('div.series-info dl.movie-dl > dt, div.series-info dl.movie-dl > dd')) {
        const t = clean(el.text);
        if (/:$/.test(t)) { key = t.replace(/:$/, ''); continue; }
        if (key) info[key] = { text: t, links: (await host.select(el.html, 'a')).map((a) => clean(a.text)).filter(Boolean) };
      }
      const title = clean(d?.title).replace(/^Read\s+/i, '').replace(/\s+Comics? Online( for Free)?$/i, '') || clean(info['Alternate name']?.text);
      if (!title) throw host.error('notFound', 'Not on ' + c.name + ' (removed, or a wrong link).');
      const tags = [];
      for (const g of info.Genres?.links || []) tags.push('genre:' + tagName(g));
      for (const a of String(info.Author?.text || '').split(/\s*,\s*/).filter((x) => x && !/updating/i.test(x))) tags.push('author:' + tagName(a));
      if (info.Status?.text) tags.push('status:' + tagName(info.Status.text));
      /** @type {Hon.Chapter[]} */
      const chapters = [];
      for (let page = 1; page <= 50; page++) {
        for (const row of await r.select('div.episode-list table tbody tr', { href: 'a@href', name: 'a', date: 'time@datetime' })) {
          const ch = new RegExp('^' + SITE.replace(/[.*+?^${}()|[\]\\]/g, '\\$&') + '/([^?#]+)$').exec(String(row.href || ''))?.[1];
          if (!ch) continue;
          const name = clean(row.name);
          const n = Number(/#\s*(\d+(?:\.\d+)?)/.exec(name)?.[1]);
          chapters.push({ id: ch, title: name, number: Number.isFinite(n) ? n : chapterNumber(name, ch), posted: /^\d{4}-\d{2}-\d{2}$/.test(String(row.date || '')) ? String(row.date) : undefined, language: c.languages[0] });
        }
        const next = (await r.select('ul.pagination a[rel=next]', { href: '@href' }))[0]?.href;
        if (!next) break;
        r = await get(resolveUrl(String(next), url));
      }
      const seen = new Set();
      const unique = chapters.filter((ch) => !seen.has(ch.id) && seen.add(ch.id));
      unique.reverse();
      readingOrder(unique);
      const img = real(d?.src, d?.data);
      return {
        id,
        title,
        altTitle: clean(info['Alternate name']?.text) || undefined,
        thumb: img ? { url: img, headers: REF } : undefined,
        url,
        kind: 'series',
        tags: [...new Set(tags)],
        description: clean(d?.desc) || undefined,
        chapters: unique,
      };
    },

    async pages(req) {
      if (!req.chapter) throw host.error('site', 'Pick an issue of this comic.');
      const r = await get(SITE + '/' + req.chapter + '/all');
      const urls = [...new Set((await r.select('img.chapter_img', { src: '@src', data: '@data-src' })).map((i) => real(i.src, i.data)).filter((u) => /^https?:/.test(u)))];
      if (!urls.length) throw host.error('site', c.name + ' has no pages for this issue.');
      return urls.map((u) => ({ url: u, headers: REF }));
    },

    tests: {
      async 'the new list has covers, and a comic opens with issues and pages'() {
        const r = await this.search(query({ feed: 'latest' }), null);
        if (r.items.length < 10) throw new Error('only ' + r.items.length + ' listed');
        const item = await this.item(r.items[0].id);
        const ch = item.chapters || [];
        if (!ch.length) throw new Error('no issues');
        if (!(await this.pages({ id: item.id, chapter: ch[0].id })).length) throw new Error('no pages');
      },
    },
  };
}

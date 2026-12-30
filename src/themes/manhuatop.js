// @ts-check
// ManhuaTop (manhuatop.org): lists, chapters and pages from the JSON its own pages ask for; only a
// title's details are read from HTML.

// Raised when this file changes in a way users should get: every site's version is
// 1.<MANHUATOP_REVISION>.<its own rev>.
const MANHUATOP_REVISION = 0;

/** @param {string[][]} pairs */
const manhuatopOptions = (pairs) => pairs.map(([value, label]) => ({ value, label }));

/**
 * @typedef {object} ManhuaTopSite
 * @property {string} file
 * @property {string} id
 * @property {string} name
 * @property {string} site  https://host, no trailing slash
 * @property {string[]} languages
 * @property {number} [rev]
 * @property {string} [icon]  a file in icons/, built in by tool/themes.py
 * @property {string} [about]
 */

/** @param {ManhuaTopSite} c @returns {Hon.Extension<number>} */
function manhuatop(c) {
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
  const pathOf = (id) => '/manhua/' + id + '/';
  /** The site refuses an address its own forms wouldn't make, like one with a bare apostrophe. @param {string} path @param {Record<string, string | number>} q */
  const withQuery = (path, q) => path + '?' + Object.entries(q).map(([k, v]) => k + '=' + encodeURIComponent(v).replace(/[!'()~]/g, (x) => '%' + x.charCodeAt(0).toString(16).toUpperCase())).join('&');

  /** The site's genres, most used first, a page at a time. @param {number} page @returns {Promise<{ terms: Array<{ id: string, name: string }>, more: boolean }>} */
  async function genres(page) {
    /** @type {{ terms: Array<{ id: string, name: string }>, more: boolean } | null} */
    const kept = await host.cache.get('genres' + page);
    if (kept) return kept;
    const d = await (await get('/api/genres', { page })).json();
    const out = { terms: (d.terms || []).map((/** @type {any} */ t) => ({ id: String(t.id), name: tagName(t.name) })), more: !!d.hasMore };
    await host.cache.set('genres' + page, out, 86400);
    return out;
  }

  /** @param {string} name */
  async function genreId(name) {
    for (let page = 1; page <= 40; page++) {
      const { terms, more } = await genres(page);
      const g = terms.find((t) => t.name === name);
      if (g) return g.id;
      if (!more) break;
    }
    throw host.error('site', c.name + ' has no genre "' + name + '".');
  }

  return {
    manifest: {
      id: c.id,
      name: c.name,
      version: '1.' + MANHUATOP_REVISION + '.' + (c.rev || 0),
      support: 'https://github.com/mtgims/hon-extensions',
      api: 1,
      description: (c.about || 'Manhua, manhwa and manga') + ' from ' + BARE,
      icon: c.icon,
      site: SITE + '/',
      languages: c.languages,
      hosts: [BARE],
      rateLimits: [{ host: BARE, requests: 3, seconds: 1 }],
      links: [{ match: '^https?://(?:www\\.)?' + BARE.replace(/\./g, '\\.') + '/manhua/([^/?#]+)', id: '$1' }],
      requires: ['chapterPages'],
      sorts: [
        { key: 'latest_update', label: 'Latest update' },
        { key: 'trending-week', label: 'Popular this week' },
        { key: 'trending-month', label: 'Popular this month' },
        { key: 'trending-year', label: 'Popular this year' },
        { key: 'views', label: 'Most viewed' },
        { key: 'rating', label: 'Rating' },
        { key: 'newest', label: 'Recently added' },
        { key: 'title', label: 'Name' },
      ],
      feeds: [
        { key: 'latest_update', label: 'Latest updates' },
        { key: 'trending-week', label: 'Popular this week' },
        { key: 'newest', label: 'Recently added' },
      ],
      filters: [
        { key: 'type', type: 'select', label: 'Type', default: '', options: manhuatopOptions([['', 'Any'], ['Manhua', 'Manhua'], ['Manhwa', 'Manhwa'], ['Manga', 'Manga'], ['Webtoons', 'Webtoons']]) },
        { key: 'status', type: 'select', label: 'Status', default: '', options: manhuatopOptions([['', 'Any'], ['on-going', 'Ongoing'], ['end', 'Completed'], ['on-hold', 'On hold'], ['canceled', 'Canceled']]) },
      ],
      capabilities: ['suggest'],
    },

    async search(q, cursor) {
      const page = cursor || 1;
      const text = q.text.trim();
      /** @type {Record<string, string | number>} */
      const p = { sort: q.feed || q.sort || (text ? 'views' : 'latest_update') };
      if (!q.feed) {
        if (q.exclude.length) throw host.error('site', c.name + ' can’t leave genres out of a search.');
        if (q.include.length > 1) throw host.error('site', c.name + ' searches by one genre at a time.');
        for (const t of q.include) {
          const at = t.indexOf(':'), ns = at < 0 ? 'genre' : t.slice(0, at), name = tagName(at < 0 ? t : t.slice(at + 1));
          if (ns !== 'genre' && ns !== 'tag') throw host.error('site', c.name + ' searches by genre only, not "' + t + '".');
          p.genre = await genreId(name);
        }
        if (text) p.q = text;
        if (q.filters.type) p.manga_type = String(q.filters.type);
        if (q.filters.status) p.status = String(q.filters.status);
      }
      if (page > 1) p.page = page;
      const d = await (await get('/api/discovery', { path: withQuery('/series/', p) })).json();
      const items = (d.items || []).map((/** @type {any} */ x) => ({
        id: x.slug, title: clean(x.title), url: SITE + pathOf(x.slug), kind: 'series', thumb: picture(x.thumbnail), rating: x.rating > 0 ? x.rating : undefined, posted: x.latestChapters?.[0]?.updatedAt || undefined,
        tags: [...(x.mangaType ? ['type:' + tagName(x.mangaType)] : []), ...(x.status ? ['status:' + tagName(x.status)] : [])],
      }));
      return { items, next: items.length && d.hasMore ? page + 1 : null };
    },

    async item(id) {
      const [r, first] = await Promise.all([get(pathOf(id)), /** @type {any} */ (this).chapters({ id, cursor: 1 })]);
      const [d] = await r.select('html', { title: 'h1#manga-title', alt: 'h1#manga-title + p', cover: 'meta[property="og:image"]@content', about: '#detail-panel-synopsis' });
      const title = clean(d?.title);
      if (!title) throw gone();
      const names = clean(d?.alt).split(/\s+\/\s+|\s*;\s*/).filter((n) => n && n !== title);
      const tags = [];
      for (const [ns, path] of [['author', 'author'], ['artist', 'artist'], ['genre', 'genre'], ['tag', 'tag']]) {
        for (const a of await r.select('dl a[href^="/manhua-' + path + '/"]')) tags.push(ns + ':' + tagName(a.text || '').replace(/\s*,$/, ''));
      }
      for (const x of await r.select('dl > div', { label: 'dt', value: 'dd' })) if (clean(x.label) === 'Type' && x.value) tags.push('type:' + tagName(x.value));
      return {
        id, title, altTitle: names[0], altTitles: names.length ? names : undefined, thumb: picture(d?.cover), url: SITE + pathOf(id), kind: 'series', tags: [...new Set(tags)],
        description: clean(d?.about) || undefined, chapters: first.chapters, ...(first.next ? { moreChapters: first.next } : {}),
      };
    },

    async chapters({ id, cursor }) {
      const page = Number(cursor) || 1;
      const d = await (await get('/api/reader', { resource: 'chapters', path: page > 1 ? withQuery(pathOf(id), { chapter_page: page }) : pathOf(id) })).json();
      const chapters = (d.items || []).map((/** @type {any} */ x) => ({
        id: x.slug, title: clean(x.title) + (clean(x.extra) ? ': ' + clean(x.extra) : ''), number: chapterNumber(clean(x.title), x.slug), posted: x.date || undefined, language: c.languages[0],
      })).reverse();
      return { chapters, next: d.hasMore ? page + 1 : null };
    },

    async pages(req) {
      if (!req.chapter) throw host.error('site', 'Pick a chapter of this series.');
      const d = await (await get('/api/reader', { resource: 'content', path: pathOf(req.id) + req.chapter + '/' })).json();
      const urls = (d.images || []).map((/** @type {any} */ i) => picture(i.url)).filter(Boolean);
      if (!urls.length) throw host.error('site', c.name + ' has no pages for this chapter.');
      return urls;
    },

    async suggest(text) {
      const t = tagName(text);
      return (await genres(1)).terms.filter((g) => g.name.includes(t)).map((g) => ({ tag: 'genre:' + g.name }));
    },

    tests: {
      async 'the latest list has covers, and a series opens with chapters and pages'() {
        const r = await this.search(query({ feed: 'latest_update' }), null);
        if (r.items.length < 10) throw new Error('only ' + r.items.length + ' listed');
        await opensOne(this, r.items, 'last');
      },
    },
  };
}

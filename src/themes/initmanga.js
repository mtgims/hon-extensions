// @ts-check
// Sites on the Init Manga theme for WordPress (MgRead). Search and genres come from WordPress's own
// JSON API, chapters from the theme's; the update list and the ranking are HTML pages.

// Raised when this file changes in a way users should get: every site's version is
// 1.<INITMANGA_REVISION>.<its own rev>.
const INITMANGA_REVISION = 0;

/**
 * @typedef {object} InitMangaSite
 * @property {string} file
 * @property {string} id
 * @property {string} name
 * @property {string} site  https://host, no trailing slash
 * @property {string[]} languages
 * @property {number} [rev]
 * @property {string} [icon]  a file in icons/, built in by tool/themes.py
 * @property {string} [about]
 */

/** @param {InitMangaSite} c @returns {Hon.Extension<number>} */
function initmanga(c) {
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

  /** @returns {Promise<Array<{ id: number, name: string, slug: string }>>} */
  async function genres() {
    /** @type {Array<{ id: number, name: string, slug: string }> | null} */
    const kept = await host.cache.get('genres');
    if (kept) return kept;
    const list = (await (await get('/wp-json/wp/v2/genre', { per_page: 100, _fields: 'id,name,slug' })).json()).map((/** @type {any} */ g) => ({ id: g.id, name: textOf(g.name), slug: g.slug }));
    await host.cache.set('genres', list, 86400);
    return list;
  }

  /** The update list and the ranking. @param {string} path @param {number} page @returns {Promise<Hon.Page<number>>} */
  async function listed(path, page) {
    const r = await get('/' + path + '/' + (page > 1 ? 'page/' + page + '/' : ''));
    /** @type {Map<string, Hon.Item>} */
    const items = new Map();
    for (const x of await r.select('.manga-hoverable', { href: 'a[href*="/manga/"]@href', title: 'a.uk-link-heading', src: 'img.image-3-4@src' })) {
      const id = /\/manga\/([^/?#]+)/.exec(String(x.href || ''))?.[1];
      if (id && !items.has(id)) items.set(id, { id, title: clean(x.title), url: SITE + '/manga/' + id + '/', kind: 'series', thumb: picture(x.src) });
    }
    const last = Math.max(0, ...(await r.select('a[href*="/' + path + '/page/"]', { href: '@href' })).map((a) => Number(/\/page\/(\d+)/.exec(String(a.href))?.[1]) || 0));
    return { items: [...items.values()], next: items.size && last > page ? page + 1 : null };
  }

  return {
    manifest: {
      id: c.id,
      name: c.name,
      version: '1.' + INITMANGA_REVISION + '.' + (c.rev || 0),
      support: 'https://github.com/mtgims/hon-extensions',
      api: 1,
      description: (c.about || 'Manga, manhwa and manhua') + ' from ' + BARE,
      icon: c.icon,
      site: SITE + '/',
      languages: c.languages,
      hosts: [BARE],
      rateLimits: [{ host: BARE, requests: 3, seconds: 1 }],
      links: [{ match: '^https?://(?:www\\.)?' + BARE.replace(/\./g, '\\.') + '/manga/([^/?#]+)', id: '$1' }],
      requires: ['chapterPages'],
      sorts: [
        { key: 'updated', label: 'Latest update' },
        { key: 'ranking', label: 'Ranking' },
        { key: 'date', label: 'Recently added' },
        { key: 'title', label: 'Name' },
        { key: 'relevance', label: 'Best match' },
      ],
      feeds: [
        { key: 'updated', label: 'Latest updates' },
        { key: 'ranking', label: 'Ranking' },
        { key: 'date', label: 'Recently added' },
      ],
      filters: [
        {
          key: 'match', type: 'select', label: 'Genres must', default: 'AND',
          options: [['AND', 'All match'], ['IN', 'Any match']].map(([value, label]) => ({ value, label })),
        },
      ],
      capabilities: ['suggest'],
    },

    async search(q, cursor) {
      const page = cursor || 1;
      const text = q.text.trim();
      const asked = text || q.include.length || q.exclude.length;
      const sort = q.feed || q.sort || (asked ? '' : 'updated');
      if (!asked && sort === 'updated') return listed('recently-updated', page);
      if (!asked && sort === 'ranking') return listed('manga-ranking', page);
      /** @type {number[]} */
      const wanted = [];
      /** @type {number[]} */
      const unwanted = [];
      for (const [list, out] of /** @type {Array<[string[], number[]]>} */ ([[q.include, wanted], [q.exclude, unwanted]])) {
        for (const t of list) {
          const at = t.indexOf(':'), ns = at < 0 ? 'genre' : t.slice(0, at), name = tagName(at < 0 ? t : t.slice(at + 1));
          const g = ns === 'genre' || ns === 'tag' ? (await genres()).find((x) => tagName(x.name) === name || x.slug === slugify(name)) : undefined;
          if (!g) throw host.error('site', c.name + ' has no genre "' + t + '" to search for.');
          out.push(g.id);
        }
      }
      // A search can't be put in the order of the update list or the ranking.
      const by = sort === 'date' || sort === 'title' ? sort : text ? 'relevance' : 'date';
      const r = await get('/wp-json/wp/v2/manga', {
        page, per_page: 24, orderby: by, order: by === 'title' ? 'asc' : 'desc', _embed: 'wp:featuredmedia,wp:term', _fields: 'id,slug,title,_links,_embedded',
        ...(text ? { search: text } : {}),
        ...(wanted.length ? { 'genre[terms]': wanted.join(','), 'genre[operator]': q.filters.match === 'IN' ? 'IN' : 'AND' } : {}),
        ...(unwanted.length ? { genre_exclude: unwanted.join(',') } : {}),
      });
      const items = (await r.json()).map((/** @type {any} */ x) => {
        const media = x._embedded?.['wp:featuredmedia']?.[0];
        const terms = (x._embedded?.['wp:term'] || []).flat();
        return {
          id: x.slug, title: textOf(x.title?.rendered), url: SITE + '/manga/' + x.slug + '/', kind: 'series', thumb: picture(media?.media_details?.sizes?.medium?.source_url || media?.source_url),
          tags: terms.filter((/** @type {any} */ t) => t?.taxonomy === 'genre').map((/** @type {any} */ t) => 'genre:' + tagName(textOf(t.name))),
        };
      });
      return { items, next: page < Number(r.headers['x-wp-totalpages']) ? page + 1 : null, total: Number(r.headers['x-wp-total']) || undefined };
    },

    async item(id) {
      const r = await get('/manga/' + encodeURIComponent(id) + '/');
      const [d] = await r.select('html', { title: 'h1#manga-title', number: 'h1#manga-title@data-id', cover: 'a.story-cover@href', thumb: 'a.story-cover img@src', status: '#manga-status', about: '#manga-description' });
      const title = clean(d?.title);
      if (!title || !d?.number) throw gone();
      const names = (/id="?comic-othername"?[^>]*>([^<]*)/.exec(await r.text())?.[1] || '').split(/\n|\s*;\s*|\s+\/\s+/).map(textOf).filter((n) => n && n !== title);
      const tags = (await r.select('.manga-info-details ~ * a[href*="/genre/"], a.genre-tag[href*="/genre/"]')).map((g) => 'genre:' + tagName(g.text || '')).filter((t) => t !== 'genre:');
      if (d.status) tags.push('status:' + tagName(d.status));
      const first = await /** @type {any} */ (this).chapters({ id, cursor: { manga: d.number, page: 1 } });
      return {
        id, title, altTitle: names[0], altTitles: names.length ? names : undefined, thumb: picture(d.thumb), cover: picture(d.cover), url: SITE + '/manga/' + id + '/', kind: 'series',
        tags: [...new Set(tags)], description: clean(d.about) || undefined, chapters: first.chapters, ...(first.next ? { moreChapters: first.next } : {}),
      };
    },

    async chapters({ cursor }) {
      const at = /** @type {{ manga: string, page: number }} */ (cursor);
      const d = await (await get('/wp-json/initmanga/v1/chapters', { manga_id: at.manga, paged: at.page, per_page: 50 })).json();
      const chapters = (d.items || []).map((/** @type {any} */ x) => {
        const name = 'Chapter ' + x.number + (clean(x.title) ? ': ' + textOf(x.title) : '');
        const locked = x.lock_type && x.lock_type !== 'none' && !x.is_purchased;
        return {
          id: x.slug, title: (locked ? 'Locked: ' : '') + name, number: Number.isFinite(Number(x.number)) ? Number(x.number) : undefined,
          posted: String(x.created_at || '').slice(0, 10) || undefined, language: c.languages[0],
        };
      }).reverse();
      return { chapters, next: at.page < Number(d.total_pages) ? { manga: at.manga, page: at.page + 1 } : null };
    },

    async pages(req) {
      if (!req.chapter) throw host.error('site', 'Pick a chapter of this series.');
      const r = await get('/manga/' + encodeURIComponent(req.id) + '/' + encodeURIComponent(req.chapter) + '/');
      const urls = (await r.select('#chapter-content img', { src: '@src', data: '@data-original-src' })).map((i) => picture(i.data || (/^data:/.test(String(i.src)) ? '' : i.src))).filter((i) => !!i);
      if (!urls.length) throw host.error('site', c.name + ' has no pages for this chapter, or keeps it for members.');
      return urls;
    },

    async suggest(text) {
      const t = tagName(text);
      return (await genres()).filter((g) => tagName(g.name).includes(t)).map((g) => ({ tag: 'genre:' + tagName(g.name) }));
    },

    tests: {
      async 'the latest list has covers, and a series opens with chapters and pages'() {
        const r = await this.search(query({ feed: 'updated' }), null);
        if (r.items.length < 10) throw new Error('only ' + r.items.length + ' listed');
        await opensOne(this, r.items, 'last');
      },
    },
  };
}

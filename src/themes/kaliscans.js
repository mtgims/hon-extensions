// @ts-check
// KaliScans (kaliscans.org), from its HTML pages: each card in a list carries the title's details as
// JSON, and a series page lists all its chapters.

// Raised when this file changes in a way users should get: every site's version is
// 1.<KALISCANS_REVISION>.<its own rev>.
const KALISCANS_REVISION = 0;

/** @param {string[][]} pairs */
const kaliscansOptions = (pairs) => pairs.map(([value, label]) => ({ value, label }));

/**
 * @typedef {object} KaliScansSite
 * @property {string} file
 * @property {string} id
 * @property {string} name
 * @property {string} site  https://host, no trailing slash
 * @property {string[]} languages
 * @property {number} [rev]
 * @property {string} [icon]  a file in icons/, built in by tool/themes.py
 * @property {string} [about]
 */

/** @param {KaliScansSite} c @returns {Hon.Extension<number>} */
function kaliscans(c) {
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
  const pathOf = (id) => '/series/' + encodeURIComponent(id);

  /** @param {ExtensionHost.Response} r @param {number} page @returns {Promise<Hon.Page<number>>} */
  async function listed(r, page) {
    /** @type {Map<string, Hon.Item>} */
    const items = new Map();
    for (const x of await r.select('.book-item', { href: 'a[href*="/series/"]@href', src: 'img@data-src', alt: 'img@alt', json: 'script[type="application/json"]' })) {
      const id = /\/series\/([^/?#]+)/.exec(String(x.href || ''))?.[1];
      if (!id || items.has(id)) continue;
      /** @type {any} */
      let d = {};
      try {
        d = JSON.parse(String(x.json || '{}'));
      } catch {
        // The link and the picture are enough for the list.
      }
      const names = String(d.alt_name || '').split(/\s*[;|]\s*/).map(clean).filter(Boolean);
      items.set(id, {
        id,
        title: clean(d.name) || clean(x.alt).replace(/^Read /, ''),
        altTitle: names[0],
        altTitles: names.length ? names : undefined,
        thumb: picture(x.src),
        url: SITE + pathOf(id),
        kind: 'series',
        tags: [...(d.genre_names || []).map((/** @type {string} */ g) => 'genre:' + tagName(g)), ...(d.author_names || []).map((/** @type {string} */ a) => 'author:' + tagName(a)), ...(d.status ? ['status:' + tagName(d.status)] : [])],
        rating: Number(d.rating) > 0 ? Number(d.rating) : undefined,
      });
    }
    const last = Math.max(0, ...(await r.select('.paginator a[href*="page="]', { href: '@href' })).map((a) => Number(/[?&]page=(\d+)/.exec(String(a.href))?.[1]) || 0));
    return { items: [...items.values()], next: items.size && last > page ? page + 1 : null };
  }

  /** The search form's genres, name to value. @returns {Promise<Array<[string, string]>>} */
  async function genres() {
    /** @type {Array<[string, string]> | null} */
    const kept = await host.cache.get('genres');
    if (kept) return kept;
    /** @type {Array<[string, string]>} */
    const list = (await (await get('/search', { q: 'a' })).select('label:has(input[name="genre[]"])', { value: 'input@value', name: '.radio__label' })).map((g) => [tagName(g.name || ''), String(g.value)]);
    await host.cache.set('genres', list, 86400);
    return list;
  }

  return {
    manifest: {
      id: c.id,
      name: c.name,
      version: '1.' + KALISCANS_REVISION + '.' + (c.rev || 0),
      support: 'https://github.com/mtgims/hon-extensions',
      api: 1,
      description: (c.about || 'Manhwa, manga and manhua') + ' from ' + BARE,
      icon: c.icon,
      site: SITE + '/',
      languages: c.languages,
      hosts: [BARE],
      rateLimits: [{ host: BARE, requests: 3, seconds: 1 }],
      links: [{ match: '^https?://(?:www\\.)?' + BARE.replace(/\./g, '\\.') + '/series/([^/?#]+)', id: '$1' }],
      sorts: [
        { key: 'updated_at', label: 'Latest update' },
        { key: 'views', label: 'Most viewed' },
        { key: 'created_at', label: 'Recently added' },
        { key: 'rating', label: 'Rating' },
        { key: 'name', label: 'Name' },
      ],
      feeds: [
        { key: 'latest', label: 'Latest updates' },
        { key: 'popular', label: 'Popular' },
        { key: 'top/day', label: 'Top today' },
        { key: 'top/week', label: 'Top this week' },
        { key: 'top/month', label: 'Top this month' },
      ],
      filters: [
        { key: 'status', type: 'select', label: 'Status', default: '', options: kaliscansOptions([['', 'Any'], ['ongoing', 'Ongoing'], ['completed', 'Completed']]) },
      ],
      capabilities: ['suggest'],
    },

    async search(q, cursor) {
      const page = cursor || 1;
      if (q.feed) return listed(await get('/' + q.feed, { page }), page);
      const text = q.text.trim();
      /** @type {string[]} */
      const genre = [];
      for (const t of q.include) {
        const at = t.indexOf(':'), ns = at < 0 ? 'genre' : t.slice(0, at), name = tagName(at < 0 ? t : t.slice(at + 1));
        const g = ns === 'genre' || ns === 'tag' ? (await genres()).find(([n, v]) => n === name || v === slugify(name)) : undefined;
        if (!g) throw host.error('site', c.name + ' has no genre "' + t + '" to search for.');
        genre.push(g[1]);
      }
      if (q.exclude.length) throw host.error('site', c.name + ' can’t leave genres out of a search.');
      const status = String(q.filters.status || '');
      if (!text && !genre.length && !status) {
        // Its search answers nothing when nothing is asked; two orders have a list of their own.
        const list = { updated_at: '/latest', views: '/popular' }[q.sort || 'updated_at'];
        if (!list) throw host.error('site', c.name + ' sorts this way only with a name, a genre or a status.');
        return listed(await get(list, { page }), page);
      }
      return listed(await get('/search', { q: text, ...(genre.length ? { 'genre[]': genre } : {}), ...(status ? { status } : {}), ...(q.sort ? { sort: q.sort } : {}), page }), page);
    },

    async item(id) {
      const r = await get(pathOf(id));
      const [d] = await r.select('html', { title: '.detail h1', alt: '.detail h2', cover: '#cover img@data-src', about: '.section-body.summary .content' });
      const title = clean(d?.title);
      if (!title) throw gone();
      const tags = (await r.select('.detail .meta a[href*="/genres/"]')).map((g) => 'genre:' + tagName(g.text).replace(/\s*,$/, ''));
      for (const p of await r.select('.detail .meta p', { label: 'strong', text: '' })) {
        const label = tagName(p.label || ''), value = clean(p.text).slice(clean(p.label).length).trim();
        if (/^authors?/.test(label)) for (const a of value.split(/\s*,\s*/)) if (a) tags.push('author:' + tagName(a));
        if (/^status/.test(label) && value) tags.push('status:' + tagName(value));
      }
      const names = clean(d?.alt).split(/\s*[;|]\s*/).filter(Boolean);
      /** @type {Hon.Chapter[]} */
      const chapters = [];
      for (const x of await r.select('#chapter-list > li', { href: 'a@href', name: '.chapter-title', time: '.chapter-update' })) {
        const ch = /\/series\/[^/]+\/([^/?#]+)/.exec(String(x.href || ''))?.[1];
        if (ch) chapters.push({ id: ch, title: clean(x.name), number: chapterNumber(clean(x.name), 'chapter-' + ch), posted: parseDate(x.time), language: c.languages[0] });
      }
      chapters.reverse();
      readingOrder(chapters);
      return {
        id, title, altTitle: names[0], altTitles: names.length ? names : undefined, thumb: picture(d?.cover), url: SITE + pathOf(id), kind: 'series',
        tags: [...new Set(tags)], description: clean(d?.about) || undefined, chapters,
      };
    },

    async pages(req) {
      if (!req.chapter) throw host.error('site', 'Pick a chapter of this series.');
      const r = await get(pathOf(req.id) + '/' + encodeURIComponent(req.chapter));
      const urls = (await r.select('#chapter-images .chapter-image img', { src: '@src', data: '@data-src' })).map((i) => i.data || i.src).filter(Boolean);
      if (!urls.length) throw host.error('site', c.name + ' has no pages for this chapter.');
      return urls.map((u) => ({ url: resolveUrl(String(u), SITE + '/'), headers: REF }));
    },

    async suggest(text) {
      const t = tagName(text);
      return (await genres()).filter(([n]) => n.includes(t)).slice(0, 20).map(([n]) => ({ tag: 'genre:' + n }));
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

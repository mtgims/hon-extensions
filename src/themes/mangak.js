// @ts-check
// Sites on MangaK (mangak.io, once MangaBuddy, and its sisters): everything comes from the JSON
// API at api.<site>. Each site is a line in mangak.sites.json.

// Raised when this file changes in a way users should get: every site's version is
// 1.<MANGAK_REVISION>.<its own rev>.
const MANGAK_REVISION = 0;

const MANGAK_RATINGS = ['safe', 'suggestive', 'erotica', 'pornographic'];

/**
 * @typedef {object} MangaKSite
 * @property {string} file
 * @property {string} id
 * @property {string} name
 * @property {string} site  https://host, no trailing slash
 * @property {string[]} languages
 * @property {boolean} [namedLinks]  its links have only the title's name: /solo-leveling
 * @property {number} [rev]
 * @property {string} [icon]  a file in icons/, built in by tool/themes.py
 * @property {string} [about]
 * @property {boolean} [adult]
 */

/** @param {MangaKSite} c @returns {Hon.Extension<number>} */
function mangak(c) {
  const SITE = c.site.replace(/\/+$/, '');
  const BARE = SITE.replace(/^https?:\/\//, '').replace(/^www\./, '');
  const API = 'https://api.' + BARE;
  const HERE = '^https?://(?:www\\.)?' + BARE.replace(/\./g, '\\.');
  const REF = { Referer: SITE + '/' };

  /** @param {string} path @param {ExtensionHost.FetchOptions['query']} [q] */
  async function get(path, q) {
    const r = await host.fetch(API + path, { query: q, headers: { ...REF, Accept: 'application/json' } });
    if (r.status === 404) throw host.error('notFound', 'Not on ' + c.name + ' (removed, or a wrong link).');
    if (r.status === 429) throw host.error('limit', c.name + ' asks to slow down. Try again in a minute.');
    if (!r.ok) throw host.error('site', c.name + ' answered ' + r.status + '.');
    return (await r.json()).data || {};
  }

  /** @returns {Promise<Array<{ name: string, slug: string }>>} */
  async function genres() {
    /** @type {Array<{ name: string, slug: string }> | null} */
    const kept = await host.cache.get('genres');
    if (kept) return kept;
    const list = ((await get('/genres')).items || []).map((/** @type {any} */ g) => ({ name: clean(g.name), slug: String(g.slug) }));
    await host.cache.set('genres', list, 86400);
    return list;
  }

  /** @param {string | null | undefined} u */
  const picture = (u) => (u ? { url: resolveUrl(u, SITE + '/'), headers: REF } : undefined);

  /** @param {any} t @returns {Hon.Item} */
  function itemOf(t) {
    const names = [...new Set((t.alt_names || []).map((/** @type {any} */ a) => clean(a.name)))].filter((n) => n && n !== clean(t.name));
    const tags = [];
    for (const [ns, list] of [['genre', t.genres], ['theme', t.themes], ['demographic', t.demographics], ['format', t.formats], ['tag', t.tags], ['author', t.authors], ['artist', t.artists]]) {
      for (const x of list || []) if (x?.name) tags.push(ns + ':' + tagName(x.name));
    }
    if (t.type?.name) tags.push('type:' + tagName(t.type.name));
    if (t.status) tags.push('status:' + tagName(t.status));
    if (t.content_rating) tags.push('rating:' + tagName(t.content_rating));
    return {
      id: String(t.id),
      title: clean(t.name),
      altTitle: names[0],
      altTitles: names.length ? names : undefined,
      thumb: picture(t.cover),
      // Named links get the id too, so one from Hon opens exactly that title.
      url: SITE + (t.url || '/titles/' + t.id) + (c.namedLinks && t.url ? '#' + t.id : ''),
      kind: 'series',
      tags: [...new Set(tags)],
      rating: t.rating > 0 ? t.rating : undefined,
      favorites: t.stats?.bookmarks_count || undefined,
      posted: t.updated_at || undefined,
      description: String(t.summary || '').trim() || undefined,
    };
  }

  return {
    manifest: {
      id: c.id,
      name: c.name,
      version: '1.' + MANGAK_REVISION + '.' + (c.rev || 0),
      support: 'https://github.com/mtgims/hon-extensions',
      api: 1,
      description: (c.about || 'Manga, manhwa and manhua') + ' from ' + BARE,
      icon: c.icon,
      site: SITE + '/',
      languages: c.languages,
      ...(c.adult ? { adult: true } : {}),
      hosts: [BARE],
      rateLimits: [{ host: 'api.' + BARE, requests: 3, seconds: 1 }],
      links: c.namedLinks
        ? [{ match: HERE + '/[a-z0-9-]+/?#([A-Za-z0-9]+)$', id: '$1' }, { match: HERE + '(/[a-z0-9-]+)/?(?:[?#]|$)', id: '$1' }]
        : [{ match: HERE + '/titles/([A-Za-z0-9]+)(?:[-/?#]|$)', id: '$1' }],
      sorts: [
        { key: 'latest', label: 'Latest update' },
        { key: 'popular', label: 'Popular' },
        { key: 'views', label: 'Most viewed' },
        { key: 'views_today', label: 'Most viewed today' },
        { key: 'views_7days', label: 'Most viewed this week' },
        { key: 'views_30days', label: 'Most viewed this month' },
        { key: 'rating', label: 'Rating' },
        { key: 'bookmarks', label: 'Most bookmarked' },
        { key: 'chapters', label: 'Most chapters' },
        { key: 'newest', label: 'Recently added' },
      ],
      feeds: [
        { key: 'latest', label: 'Latest updates' },
        { key: 'views_7days', label: 'Popular this week' },
        { key: 'newest', label: 'Recently added' },
      ],
      filters: [
        {
          key: 'type', type: 'select', label: 'Type', default: '',
          options: [['', 'Any'], ['manga', 'Manga'], ['manhwa', 'Manhwa'], ['manhua', 'Manhua']].map(([value, label]) => ({ value, label })),
        },
        {
          key: 'status', type: 'select', label: 'Status', default: '',
          options: [['', 'Any'], ['ongoing', 'Ongoing'], ['completed', 'Completed']].map(([value, label]) => ({ value, label })),
        },
        {
          key: 'ratings', type: 'multiselect', label: 'Content rating', help: 'None: everything, unrated titles too', default: [],
          options: MANGAK_RATINGS.map((value) => ({ value, label: value[0].toUpperCase() + value.slice(1) })),
        },
        {
          key: 'match', type: 'select', label: 'Genres must', default: 'and',
          options: [['and', 'All match'], ['or', 'Any match']].map(([value, label]) => ({ value, label })),
        },
        { key: 'min', type: 'number', label: 'At least this many chapters' },
        { key: 'max', type: 'number', label: 'At most this many chapters' },
      ],
      capabilities: ['suggest'],
    },

    async search(q, cursor) {
      const page = cursor || 1;
      const text = q.text.trim();
      /** @type {Record<string, string | number>} */
      const p = { page, limit: 30 };
      if (text) p.q = text;
      const sort = q.sort || q.feed;
      if (sort) p.sort = sort;
      /** @type {string[]} */
      const wanted = [];
      /** @type {string[]} */
      const unwanted = [];
      for (const [list, out] of /** @type {Array<[string[], string[]]>} */ ([[q.include, wanted], [q.exclude, unwanted]])) {
        for (const t of list) {
          const at = t.indexOf(':'), ns = at < 0 ? 'genre' : t.slice(0, at), name = tagName(at < 0 ? t : t.slice(at + 1));
          if (ns === 'genre') {
            const g = (await genres()).find((x) => tagName(x.name) === name || x.slug === slugify(name));
            if (!g) throw host.error('site', c.name + ' has no genre "' + name + '".');
            out.push(g.slug);
          } else if (out === wanted && (ns === 'author' || ns === 'artist') && !p.author) {
            p.author = slugify(name) || name;
          } else if (out === wanted && ns === 'tag' && !p.tag) {
            p.tag = slugify(name) || name;
          } else if (out === wanted && ns === 'demographic' && !p.demographic) {
            p.demographic = slugify(name);
          } else {
            throw host.error('site', c.name + ' can’t search for "' + (out === wanted ? '' : '-') + t + '" here.');
          }
        }
      }
      if (wanted.length) p.genres = wanted.join(',');
      if (unwanted.length) p.exclude = unwanted.join(',');
      if (wanted.length > 1 && q.filters.match === 'or') p.genre_match = 'or';
      if (q.filters.type) p.type = String(q.filters.type);
      if (q.filters.status) p.status = String(q.filters.status);
      const ratings = /** @type {string[]} */ (Array.isArray(q.filters.ratings) ? q.filters.ratings : []);
      if (ratings.length && ratings.length < MANGAK_RATINGS.length) p.content_rating = ratings.join(',');
      if (Number(q.filters.min) > 0) p.min_ch = Number(q.filters.min);
      if (Number(q.filters.max) > 0) p.max_ch = Number(q.filters.max);
      const d = await get('/titles/search', p);
      return { items: (d.items || []).map(itemOf), next: d.pagination?.has_next ? page + 1 : null, total: d.pagination?.total };
    },

    async item(id) {
      if (id.startsWith('/')) {
        // From a link with no id in it: the search gives the title with that address.
        const found = ((await get('/titles/search', { q: id.slice(1).replace(/-/g, ' '), limit: 30 })).items || []).find((/** @type {any} */ t) => t.url === id);
        if (!found) throw host.error('notFound', 'Not on ' + c.name + ' (removed, or a wrong link).');
        id = String(found.id);
      }
      const path = '/titles/' + encodeURIComponent(id);
      const [d, list] = await Promise.all([get(path), get(path + '/chapters')]);
      if (!d.title) throw host.error('notFound', 'Not on ' + c.name + ' (removed, or a wrong link).');
      // Newest first. The API's own `number` only counts the list ("Chapter 202" has 270).
      const chapters = (list.chapters || []).map((/** @type {any} */ ch) => ({
        id: String(ch.id),
        title: clean(ch.name),
        number: chapterNumber(clean(ch.name).replace(/^chapter\s*:/i, ''), ch.slug),
        posted: ch.updated_at || undefined,
        language: c.languages[0],
      })).reverse();
      readingOrder(chapters);
      return { ...itemOf(d.title), chapters };
    },

    async pages(req) {
      if (!req.chapter) throw host.error('site', 'Pick a chapter of this series.');
      const d = await get('/titles/' + encodeURIComponent(req.id) + '/chapters/' + encodeURIComponent(req.chapter));
      const urls = (d.chapter?.images || []).filter((/** @type {any} */ u) => typeof u === 'string' && u);
      if (!urls.length) throw host.error('site', c.name + ' has no pages for this chapter.');
      return urls.map((/** @type {string} */ u) => ({ url: resolveUrl(u, SITE + '/'), headers: REF }));
    },

    async suggest(text) {
      const t = tagName(text);
      return (await genres()).filter((g) => tagName(g.name).includes(t)).slice(0, 20).map((g) => ({ tag: 'genre:' + tagName(g.name) }));
    },

    tests: {
      // Not the latest: a title added a moment ago can still answer 404.
      async 'the popular list has covers, and a series opens with chapters and pages'() {
        const r = await this.search(query({ feed: 'views_7days' }), null);
        if (r.items.length < 10) throw new Error('only ' + r.items.length + ' listed');
        await opensOne(this, r.items, 'last');
      },
    },
  };
}

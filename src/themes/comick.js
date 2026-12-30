// @ts-check
// ComicK (comick.live): the JSON API its own pages use, and the JSON inside its series and chapter
// pages. Its search can be behind a Cloudflare check; its lists aren't.

// Raised when this file changes in a way users should get: every site's version is
// 1.<COMICK_REVISION>.<its own rev>.
const COMICK_REVISION = 0;

/** @param {string[][]} pairs */
const comickOptions = (pairs) => pairs.map(([value, label]) => ({ value, label }));

/**
 * @typedef {object} ComicKSite
 * @property {string} file
 * @property {string} id
 * @property {string} name
 * @property {string} site  https://host, no trailing slash
 * @property {string[]} languages
 * @property {number} [rev]
 * @property {string} [icon]  a file in icons/, built in by tool/themes.py
 * @property {string} [about]
 */

/** @param {ComicKSite} c @returns {Hon.Extension<string | number>} */
function comick(c) {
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
  const pathOf = (id) => '/comic/' + encodeURIComponent(id);

  /** @returns {Promise<{ genres: Array<{ name: string, slug: string, group: string }>, tags: Array<{ name: string, slug: string }> }>} */
  async function metadata() {
    /** @type {{ genres: Array<{ name: string, slug: string, group: string }>, tags: Array<{ name: string, slug: string }> } | null} */
    const kept = await host.cache.get('metadata');
    if (kept) return kept;
    const d = await (await get('/api/metadata')).json();
    const out = {
      genres: (d.genres || []).map((/** @type {any} */ g) => ({ name: tagName(g.name), slug: g.slug, group: tagName(g.group) })),
      tags: (d.tags || []).map((/** @type {any} */ t) => ({ name: tagName(t.name), slug: t.slug })),
    };
    await host.cache.set('metadata', out, 86400);
    return out;
  }

  /** The JSON a page keeps in one of its scripts. @param {string} path @param {string} name */
  async function inside(path, name) {
    const r = await get(path);
    const json = (await r.select('script#' + name))[0]?.text;
    if (!json) throw gone();
    return JSON.parse(json);
  }

  /** @param {any} x @returns {Hon.Item} */
  const itemOf = (x) => ({
    id: x.slug, title: clean(x.title), url: SITE + pathOf(x.slug), kind: 'series', thumb: picture(x.default_thumbnail), posted: x.created_at || undefined,
    tags: [...(x.genres || []).filter((/** @type {any} */ g) => g.slug).map((/** @type {any} */ g) => 'genre:' + tagName(g.name || g.slug.replace(/-/g, ' '))), ...(x.content_rating ? ['rating:' + tagName(x.content_rating)] : [])],
  });

  return {
    manifest: {
      id: c.id,
      name: c.name,
      version: '1.' + COMICK_REVISION + '.' + (c.rev || 0),
      support: 'https://github.com/mtgims/hon-extensions',
      api: 1,
      description: (c.about || 'Manga, manhwa and manhua in many languages') + ' from ' + BARE,
      icon: c.icon,
      site: SITE + '/',
      languages: c.languages,
      hosts: [BARE],
      rateLimits: [{ host: BARE, requests: 3, seconds: 1 }],
      links: [{ match: '^https?://(?:www\\.)?' + BARE.replace(/\./g, '\\.') + '/comic/([^/?#]+)', id: '$1' }],
      requires: ['chapterPages'],
      sorts: [
        { key: 'uploaded', label: 'Latest update' },
        { key: 'created_at', label: 'Recently added' },
        { key: 'user_follow_count', label: 'Most followed' },
        { key: 'rating', label: 'Rating' },
      ],
      feeds: [
        { key: 'latest', label: 'Latest updates' },
        { key: 'follow7', label: 'Most followed this week' },
        { key: 'follow30', label: 'Most followed this month' },
      ],
      filters: [
        { key: 'country', type: 'multiselect', label: 'Type', default: [], options: comickOptions([['jp', 'Manga'], ['kr', 'Manhwa'], ['cn', 'Manhua'], ['others', 'Others']]) },
        { key: 'demographic', type: 'multiselect', label: 'Demographic', default: [], options: comickOptions([['1', 'Shounen'], ['4', 'Shoujo'], ['3', 'Seinen'], ['2', 'Josei'], ['0', 'None']]) },
        { key: 'status', type: 'select', label: 'Status', default: '', options: comickOptions([['', 'Any'], ['1', 'Ongoing'], ['2', 'Completed'], ['3', 'Cancelled'], ['4', 'Hiatus']]) },
        { key: 'rating', type: 'select', label: 'Content rating', default: '', options: comickOptions([['', 'Any'], ['safe', 'Safe'], ['suggestive', 'Suggestive'], ['erotica', 'Erotica']]) },
        { key: 'minimum', type: 'number', label: 'At least this many chapters' },
        { key: 'from', type: 'number', label: 'From year' },
        { key: 'to', type: 'number', label: 'To year' },
      ],
      capabilities: ['suggest'],
    },

    async search(q, cursor) {
      const f = q.filters;
      const text = q.text.trim();
      /** @param {unknown} v @returns {string[]} */
      const many = (v) => (Array.isArray(v) ? v.map(String) : []);
      const asked = text || q.include.length || q.exclude.length || q.sort || many(f.country).length || many(f.demographic).length || f.status || f.rating || f.minimum || f.from || f.to;
      if (q.feed.startsWith('follow')) {
        const d = await (await get('/api/comics/top', { day: Number(q.feed.slice(6)), type: 'follow' })).json();
        return { items: (d.data || []).map(itemOf) };
      }
      /** @type {Map<string, Hon.Item>} */
      const items = new Map();
      if (q.feed === 'latest' || !asked) {
        const d = await (await get('/api/chapters/latest', cursor ? { cursor } : {})).json();
        for (const x of d.data || []) if (!items.has(x.slug)) items.set(x.slug, itemOf(x));
        return { items: [...items.values()], next: d.next_cursor || null };
      }
      /** @type {Record<string, string | number | string[]>} */
      const p = { type: 'comic', order_by: q.sort || (text ? 'user_follow_count' : 'uploaded'), order_direction: 'desc' };
      if (text) p.q = text;
      /** @type {Record<string, string[]>} */
      const lists = { 'genres[]': [], 'excludes[]': [], 'tags[]': [], 'excluded_tags[]': [], 'country[]': many(f.country), 'demographic[]': many(f.demographic) };
      for (const [list, out] of /** @type {Array<[string[], boolean]>} */ ([[q.include, false], [q.exclude, true]])) {
        for (const t of list) {
          const at = t.indexOf(':'), ns = at < 0 ? 'genre' : t.slice(0, at), name = tagName(at < 0 ? t : t.slice(at + 1));
          const { genres, tags } = await metadata();
          const g = ns !== 'tag' && genres.find((x) => x.name === name || x.slug === slugify(name));
          const tag = !g && ['tag', 'genre'].includes(ns) && tags.find((x) => x.name === name || x.slug === slugify(name));
          if (g) lists[out ? 'excludes[]' : 'genres[]'].push(g.slug);
          else if (tag) lists[out ? 'excluded_tags[]' : 'tags[]'].push(tag.slug);
          else throw host.error('site', c.name + ' has no genre or tag "' + t + '".');
        }
      }
      for (const [k, v] of Object.entries(lists)) if (v.length) p[k] = v;
      if (f.status) p.status = String(f.status);
      if (f.rating) p.content_rating = String(f.rating);
      for (const k of ['minimum', 'from', 'to']) if (Number(f[k]) > 0) p[k] = Number(f[k]);
      if (cursor) p.cursor = cursor;
      const d = await (await get('/api/search', p)).json();
      for (const x of d.data || []) if (x.slug) items.set(x.slug, itemOf(x));
      return { items: [...items.values()], next: d.next_cursor || null };
    },

    async item(id) {
      const [d, first] = await Promise.all([inside(pathOf(id), 'comic-data'), /** @type {any} */ (this).chapters({ id, cursor: 1 })]);
      const names = [...new Set(Object.values(d.md_titles || {}).map((/** @type {any} */ t) => clean(t.title)))].filter((n) => n && n !== clean(d.title));
      const tags = [];
      for (const { md_genres: g } of d.md_comic_md_genres || []) if (g?.name) tags.push(({ Theme: 'theme:', Format: 'format:', Content: 'content:' }[/** @type {'Theme'} */ (g.group)] || 'genre:') + tagName(g.name));
      for (const [ns, list] of [['author', d.authors], ['artist', d.artists]]) for (const a of list || []) if (a?.name || a?.title) tags.push(ns + ':' + tagName(a.name || a.title));
      const type = { jp: 'manga', kr: 'manhwa', cn: 'manhua' }[/** @type {'jp'} */ (d.country)];
      if (type) tags.push('type:' + type);
      if (d.demographic_name) tags.push('demographic:' + tagName(d.demographic_name));
      if (d.content_rating) tags.push('rating:' + tagName(d.content_rating));
      const status = { 1: 'ongoing', 2: 'completed', 3: 'cancelled', 4: 'hiatus' }[/** @type {1} */ (d.status)];
      if (status) tags.push('status:' + status);
      return {
        id, title: clean(d.title), altTitle: names[0], altTitles: names.length ? names : undefined, thumb: picture(d.default_thumbnail), url: SITE + pathOf(id), kind: 'series', tags: [...new Set(tags)],
        rating: Number(d.bayesian_rating) > 0 ? Number(d.bayesian_rating) / 2 : undefined, favorites: d.user_follow_count || undefined, description: textOf(d.parsed || d.desc) || undefined,
        chapters: first.chapters, ...(first.next ? { moreChapters: first.next } : {}),
      };
    },

    async chapters({ id, cursor }) {
      const page = Number(cursor) || 1;
      const d = await (await get('/api/comics/' + encodeURIComponent(id) + '/chapter-list', { page })).json();
      const chapters = (d.data || []).map((/** @type {any} */ x) => ({
        // Its address takes all three: hid, number and language.
        id: [x.hid, 'chapter', x.chap ?? '0', x.lang].join('-'),
        title: (x.vol ? 'Vol. ' + x.vol + ' ' : '') + (x.chap ? 'Chapter ' + x.chap : '') + (clean(x.title) ? (x.chap ? ': ' : '') + clean(x.title) : ''),
        number: x.chap != null && Number.isFinite(Number(x.chap)) ? Number(x.chap) : undefined,
        posted: x.publish_at || x.created_at || undefined,
        language: x.lang || undefined,
        groups: (x.group_name || []).map(clean).filter(Boolean),
      })).reverse();
      return { chapters, next: page < Number(d.pagination?.last_page) ? page + 1 : null };
    },

    async pages(req) {
      if (!req.chapter) throw host.error('site', 'Pick a chapter of this series.');
      const d = await inside(pathOf(req.id) + '/' + encodeURIComponent(req.chapter), 'sv-data');
      const urls = (d.chapter?.images || []).map((/** @type {any} */ i) => picture(i.url)).filter(Boolean);
      if (!urls.length) throw host.error('site', c.name + ' has no pages for this chapter.');
      return urls;
    },

    async suggest(text) {
      const t = tagName(text);
      const { genres, tags } = await metadata();
      return [...genres.filter((g) => g.name.includes(t)).map((g) => ({ tag: 'genre:' + g.name })), ...tags.filter((g) => g.name.startsWith(t)).map((g) => ({ tag: 'tag:' + g.name }))].slice(0, 20);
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

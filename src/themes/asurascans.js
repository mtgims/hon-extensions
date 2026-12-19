// @ts-check
// Asura Scans (asurascans.com), from its JSON API at api.asurascans.com/api: /series (search, sort,
// filters), /series/<slug>, /series/<slug>/chapters, /series/<slug>/chapters/<number>, /genres.
// Built with what Keiyoushi's Asura Scans extension for Mihon (src/en/asurascans) learned.

// Raised when this file changes in a way users should get: the version is
// 1.<ASURA_REVISION>.<its own rev>.
const ASURA_REVISION = 2;

/**
 * @typedef {object} AsuraSite
 * @property {string} file
 * @property {string} id
 * @property {string} name
 * @property {string} site  https://host, no trailing slash
 * @property {string} api  its API, e.g. https://api.<host>/api
 * @property {string[]} languages
 * @property {number} [rev]
 * @property {string} [icon]
 */

/** @param {AsuraSite} c @returns {Hon.Extension<number>} */
function asurascans(c) {
  const SITE = c.site.replace(/\/+$/, '');
  const BARE = SITE.replace(/^https?:\/\//, '').replace(/^www\./, '');
  const API = c.api.replace(/\/+$/, '');
  const API_HOST = API.replace(/^https?:\/\//, '').replace(/\/.*$/, '');
  const PER_PAGE = 20;
  const REF = { Referer: SITE + '/' };

  /** @param {string} path @param {ExtensionHost.FetchOptions['query']} [query] */
  async function api(path, query) {
    const r = await host.fetch(API + path, { query, headers: { ...REF, Accept: 'application/json' } });
    if (r.status === 404) throw host.error('notFound', 'Not on ' + c.name + ' (removed, or a wrong link).');
    if (r.status === 429) throw host.error('limit', c.name + ' asks to slow down. Try again in a minute.');
    if (!r.ok) throw host.error('site', c.name + ' answered ' + r.status + '.');
    return r.json();
  }

  /** @returns {Promise<Array<{ name: string, slug: string }>>} */
  async function genres() {
    /** @type {any} */
    const kept = await host.cache.get('genres');
    if (kept) return kept;
    const out = ((await api('/genres')).data || []).map((/** @type {any} */ g) => ({ name: String(g.name), slug: String(g.slug) }));
    if (out.length) await host.cache.set('genres', out, 86400);
    return out;
  }

  /** @param {any} s @returns {Hon.Item} */
  const card = (s) => ({
    id: String(s.slug), title: clean(s.title), url: SITE + (s.public_url || '/comics/' + s.slug), kind: 'series',
    thumb: s.cover || s.cover_url ? { url: String(s.cover || s.cover_url), headers: REF } : undefined,
  });
  const rev = c.rev || 0;

  return {
    manifest: {
      id: c.id,
      name: c.name,
      version: '1.' + ASURA_REVISION + '.' + rev,
      support: 'https://github.com/mtgims/hon-extensions',
      api: 1,
      description: 'Manhwa and manhua in English from ' + BARE,
      icon: c.icon,
      site: SITE + '/',
      languages: c.languages,
      hosts: [BARE, API_HOST],
      rateLimits: [{ host: API_HOST, requests: 1, seconds: 1 }],
      // The site's links end in a random 8-character part the API doesn't know.
      links: [{ match: '^https?://(?:www\\.)?' + BARE.replace(/\./g, '\\.') + '/comics/([^/?#]+?)(?:-[0-9a-f]{8})?(?:[/?#]|$)', id: '$1' }],
      sorts: [
        { key: 'latest', label: 'Latest update' },
        { key: 'popular', label: 'Popular' },
        { key: 'rating', label: 'Top rated' },
        { key: 'title', label: 'A–Z' },
      ],
      feeds: [
        { key: 'latest', label: 'Latest updates' },
        { key: 'popular', label: 'Popular' },
      ],
      filters: [
        {
          key: 'status', type: 'select', label: 'Status', default: '',
          options: [['', 'Any'], ['ongoing', 'Ongoing'], ['completed', 'Completed'], ['hiatus', 'Hiatus'], ['dropped', 'Dropped'], ['axed', 'Axed']].map(([value, label]) => ({ value, label })),
        },
        {
          key: 'type', type: 'select', label: 'Type', default: '',
          options: [['', 'Any'], ['manhwa', 'Manhwa'], ['manhua', 'Manhua'], ['manga', 'Manga']].map(([value, label]) => ({ value, label })),
        },
      ],
      capabilities: ['suggest'],
    },

    async search(q, cursor) {
      const page = cursor || 1;
      const sort = q.feed === 'popular' ? 'popular' : q.feed === 'latest' ? 'latest' : q.sort || 'latest';
      /** @type {Record<string, string | number>} */
      const p = { offset: (page - 1) * PER_PAGE, limit: PER_PAGE, sort, order: sort === 'title' ? 'asc' : 'desc' };
      if (q.text.trim()) p.search = q.text.trim();
      if (q.filters.status) p.status = String(q.filters.status);
      if (q.filters.type) p.type = String(q.filters.type);
      if (q.include.length) {
        const all = await genres();
        p.genres = q.include.map((t) => {
          const at = t.indexOf(':'), ns = at < 0 ? 'genre' : t.slice(0, at), name = tagName(at < 0 ? t : t.slice(at + 1));
          if (ns !== 'genre' && ns !== 'tag') throw host.error('site', c.name + ' searches by genre only, not "' + t + '".');
          const g = all.find((x) => tagName(x.name) === name);
          if (!g) throw host.error('site', c.name + ' has no genre "' + name + '".');
          return g.slug;
        }).join(',');
      }
      const d = await api('/series', p);
      return { items: (d.data || []).map(card), next: d.meta?.has_more ? page + 1 : null };
    },

    async item(id) {
      const j = await api('/series/' + encodeURIComponent(id));
      // Being moved series by series to an answer wrapped in `data`, with renamed fields.
      const s = (j.data || j).series;
      if (!s?.slug) throw host.error('notFound', 'Not on ' + c.name + ' (removed, or a wrong link).');
      const tags = [];
      for (const g of s.genres || []) tags.push('genre:' + tagName(g.name));
      for (const a of String(s.author || '').split(/\s*,\s*/).filter(Boolean)) tags.push('author:' + tagName(a));
      for (const a of String(s.artist || '').split(/\s*,\s*/).filter(Boolean)) tags.push('artist:' + tagName(a));
      if (s.type) tags.push('type:' + tagName(s.type));
      if (s.status) tags.push('status:' + tagName(s.status));
      /** @type {any[]} */
      const raw = (await api('/series/' + encodeURIComponent(id) + '/chapters')).data || [];
      const now = Date.now();
      /** @type {Hon.Chapter[]} */
      const chapters = raw.map((ch) => {
        const name = 'Chapter ' + ch.number + (clean(ch.title) ? ': ' + clean(ch.title) : '');
        const early = ch.is_premium && (!ch.early_access_until || Date.parse(ch.early_access_until) > now);
        return {
          id: String(ch.number),
          title: early ? 'Locked: ' + name : name,
          number: Number(ch.number),
          posted: ch.published_at ? String(ch.published_at).slice(0, 10) : undefined,
          pages: Number(ch.page_count) || undefined,
          language: c.languages[0],
        };
      });
      chapters.sort((a, b) => (a.number ?? 0) - (b.number ?? 0));
      /** @type {string[]} */
      const alts = Array.isArray(s.alt_titles) ? s.alt_titles.map(String)
        : String(s.alternative_titles || '').split(/\s*[\/•]\s*/).map(clean).filter(Boolean);
      return {
        ...card(s),
        altTitle: alts[0],
        altTitles: alts,
        category: s.type ? String(s.type) : undefined,
        tags: [...new Set(tags)],
        description: [textOf(String(s.description || '').replace(/<\/p>\s*<p[^>]*>/gi, '\n\n').replace(/<br\s*\/?>/gi, '\n')), alts.length ? 'Also known as: ' + alts.join(' · ') : ''].filter(Boolean).join('\n\n') || undefined,
        chapters,
      };
    },

    async pages(req) {
      if (!req.chapter) throw host.error('site', 'Pick a chapter of this series.');
      const d = (await api('/series/' + encodeURIComponent(req.id) + '/chapters/' + encodeURIComponent(req.chapter))).data || {};
      /** @type {any[]} */
      const pages = d.chapter?.pages || [];
      if (!pages.length) throw host.error('site', d.chapter?.is_premium ? 'This chapter is locked on ' + c.name + ' (early access).' : c.name + ' has no pages for this chapter.');
      if (pages.some((p) => Array.isArray(p.tiles) && p.tiles.length)) throw host.error('site', c.name + ' splits this chapter\'s pages into tiles, which Hon can\'t join yet.');
      return pages.map((p) => ({ url: String(p.url), headers: REF }));
    },

    async suggest(text) {
      const t = tagName(text);
      return (await genres()).filter((g) => tagName(g.name).includes(t)).slice(0, 20).map((g) => ({ tag: 'genre:' + tagName(g.name) }));
    },

    tests: {
      async 'the latest list has covers, and a series opens with a free chapter'() {
        const r = await this.search(query({ feed: 'latest' }), null);
        if (r.items.length < 10) throw new Error('only ' + r.items.length + ' listed');
        const item = await this.item(r.items[1].id);
        const free = (item.chapters || []).filter((/** @type {Hon.Chapter} */ ch) => !ch.title.startsWith('Locked'));
        if (!free.length) throw new Error('no free chapters');
        if (!(await this.pages({ id: item.id, chapter: free[0].id })).length) throw new Error('no pages');
      },
    },
  };
}

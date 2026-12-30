// @ts-check
// lectortmo.online: /api/mangas (search and filters), /api/genres, /api/mangas/<name> with every
// chapter and /api/chapters/<name>. Not the site behind lectortmo.vip.

const LECTORTMOONLINE_REVISION = 1;

/** @param {{ file: string, id: string, name: string, site: string, languages: string[], about: string, icon?: string, rev?: number }} c @returns {Hon.Extension<number>} */
function lectortmoonline(c) {
  const SITE = c.site;
  const BARE = SITE.replace(/^https?:\/\//, '');
  const gone = () => host.error('notFound', 'Not on ' + c.name + ' (removed, or a wrong link).');
  /** @param {Array<[string, string]>} list */
  const options = (list) => list.map(([value, label]) => ({ value, label }));

  /** @param {string} path @param {ExtensionHost.FetchOptions['query']} [query] @returns {Promise<any>} */
  async function api(path, query) {
    const r = await host.fetch(SITE + '/api/' + path, { query, headers: { Referer: SITE + '/', Accept: 'application/json' } });
    if (r.status === 404) throw gone();
    if (r.status === 429) throw host.error('limit', c.name + ' asks to slow down. Try again in a minute.');
    if (!r.ok) throw host.error('site', c.name + ' answered ' + r.status + '.');
    return r.json();
  }

  /** @returns {Promise<Array<{ slug: string, name: string }>>} */
  async function genres() {
    /** @type {Array<{ slug: string, name: string }> | null} */
    const kept = await host.cache.get('genres');
    if (kept) return kept;
    const list = (await api('genres')).map((/** @type {any} */ g) => ({ slug: g.slug, name: tagName(g.name) }));
    await host.cache.set('genres', list, 86400);
    return list;
  }

  /** @param {any} m @returns {Hon.Item} */
  function itemOf(m) {
    const tags = [];
    if (m.type) tags.push('type:' + tagName(m.type));
    if (m.status) tags.push('status:' + tagName(m.status));
    if (m.demography) tags.push('demographic:' + tagName(m.demography));
    for (const g of m.genres || []) tags.push('genre:' + tagName(g.name));
    for (const [kind, names] of [['author', m.author], ['artist', m.artist]]) if (clean(names)) tags.push(kind + ':' + tagName(names));
    if (m.adult) tags.push('other:adult');
    return { id: m.slug, title: clean(m.title), url: SITE + '/manga/' + m.slug, kind: 'series', thumb: m.cover ? { url: resolveUrl(m.cover, SITE + '/') } : undefined, tags: [...new Set(tags)] };
  }

  return {
    manifest: {
      id: c.id,
      name: c.name,
      version: '1.' + LECTORTMOONLINE_REVISION + '.' + (c.rev || 0),
      support: 'https://github.com/mtgims/hon-extensions',
      api: 1,
      description: c.about + ' from ' + BARE,
      icon: c.icon,
      site: SITE + '/',
      languages: c.languages,
      hosts: [BARE],
      rateLimits: [{ host: BARE, requests: 2, seconds: 1 }],
      links: [{ match: '^https?://(?:www\\.)?lectortmo\\.online/manga/([^/?#]+)', id: '$1' }],
      feeds: [
        { key: 'latest', label: 'Latest updates' },
        { key: 'popular', label: 'Most read' },
        { key: 'rating', label: 'Best rated' },
      ],
      filters: [
        { key: 'type', type: 'select', label: 'Type', default: '', options: options([['', 'Any'], ['Manga', 'Manga'], ['Manhwa', 'Manhwa'], ['Manhua', 'Manhua'], ['Novela', 'Novel']]) },
        { key: 'status', type: 'select', label: 'Status', default: '', options: options([['', 'Any'], ['En curso', 'Ongoing'], ['Finalizado', 'Completed'], ['Pausado', 'On hiatus']]) },
        { key: 'year', type: 'text', label: 'Year', default: '' },
      ],
      sorts: options([['date', 'Latest update'], ['views', 'Most read'], ['score', 'Best rated'], ['title', 'Title']]).map((o) => ({ key: o.value, label: o.label })),
      capabilities: ['suggest'],
    },

    async search(q, cursor) {
      const page = cursor || 1, f = q.filters, text = q.text.trim();
      if (q.include.length > 1) throw host.error('site', c.name + ' searches one genre at a time.');
      const order = q.sort || (q.feed === 'popular' ? 'views' : q.feed === 'rating' ? 'score' : 'date');
      /** @type {Record<string, string | number>} */
      const p = { page, per_page: 30 };
      if (!text || q.sort) p.order = order;
      if (text) p.q = text;
      for (const key of ['type', 'status', 'year']) if (f[key]) p[key] = String(f[key]).trim();
      for (const t of q.include) {
        const g = /^(?:genre:|tag:|[^:]*$)/.test(t) && (await genres()).find((x) => x.name === tagName(t.slice(t.indexOf(':') + 1)));
        if (!g) throw host.error('site', c.name + ' has no genre "' + t + '".');
        p.genre = g.slug;
      }
      const r = await api('mangas', p);
      const items = (r.data || []).map(itemOf);
      return { items, next: items.length && page < (r.meta?.last_page || 1) ? page + 1 : null };
    },

    async item(id) {
      const m = (await api('mangas/' + encodeURIComponent(id))).data;
      if (!m?.slug) throw gone();
      const alt = [...new Set([m.title_en, m.title_ja].map((x) => clean(x)).filter((x) => x && x !== clean(m.title)))];
      /** @type {Hon.Chapter[]} */
      const chapters = (m.chapters || []).map((/** @type {any} */ ch) => {
        const number = Number(ch.number);
        const plainTitle = 'Capítulo ' + ch.number;
        return {
          id: ch.slug,
          title: clean(ch.title) || plainTitle,
          number: ch.number !== null && ch.number !== '' && Number.isFinite(number) ? number : undefined,
          posted: ch.published_at || undefined,
          pages: ch.page_count || undefined,
          language: String(ch.lang || 'es').split('-')[0],
          groups: [ch.group_credit, ch.translator_credit].map((x) => (typeof x === 'string' ? clean(x) : clean(x?.name))).filter((x) => !!x),
        };
      });
      chapters.reverse();
      readingOrder(chapters);
      return { ...itemOf(m), chapters, altTitles: alt, description: clean(m.synopsis) || undefined };
    },

    async pages(req) {
      if (!req.chapter) throw host.error('site', 'Pick a chapter of this series.');
      const ch = (await api('chapters/' + encodeURIComponent(req.chapter))).data;
      if (ch?.reader_type === 'text') throw host.error('site', 'This chapter is text, which ' + c.name + ' shows on its own page.');
      const urls = (ch?.pages || []).filter((/** @type {unknown} */ u) => typeof u === 'string' && u);
      if (!urls.length) throw host.error('site', c.name + ' has no pages for this chapter.');
      return urls.map((/** @type {string} */ u) => ({ url: resolveUrl(u, SITE + '/') }));
    },

    async suggest(text) {
      const t = tagName(text);
      return [...new Set((await genres()).map((g) => g.name))].filter((g) => g.includes(t)).slice(0, 20).map((g) => ({ tag: 'genre:' + g }));
    },

    tests: {
      async 'the latest list has covers, and a series opens with chapters and pages'() {
        const r = await this.search(query({ feed: 'latest', filters: { type: 'Manga' } }), null);
        if (r.items.length < 10) throw new Error('only ' + r.items.length + ' listed');
        await opensOne(this, r.items, 'last');
      },
    },
  };
}

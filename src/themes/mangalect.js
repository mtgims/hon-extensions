// @ts-check
// MangaLect: /api/buscar_mangas/ (search and filters), /api/generos/, /info/<name>/ with every
// chapter and /lectura/<name>/<number>/.

const MANGALECT_REVISION = 1;

/** @param {{ file: string, id: string, name: string, site: string, languages: string[], about: string, icon?: string, rev?: number }} c @returns {Hon.Extension<number>} */
function mangalect(c) {
  const SITE = c.site;
  const BARE = SITE.replace(/^https?:\/\//, '');
  const REF = { Referer: SITE + '/' };
  const gone = () => host.error('notFound', 'Not on ' + c.name + ' (removed, or a wrong link).');
  /** @param {Array<[string, string]>} list */
  const options = (list) => list.map(([value, label]) => ({ value, label }));

  /** @param {string} url @param {ExtensionHost.FetchOptions['query']} [query] */
  async function get(url, query) {
    const r = await host.fetch(url, { query, headers: REF });
    if (r.status === 404) throw gone();
    if (r.status === 429) throw host.error('limit', c.name + ' asks to slow down. Try again in a minute.');
    if (!r.ok) throw host.error('site', c.name + ' answered ' + r.status + '.');
    return r;
  }
  const seriesUrl = (/** @type {string} */ id) => SITE + '/info/' + id + '/';
  const COVERS = 'https://images.mangalect.org/file/leermangaesp/';

  /** Its genres; several are there twice, written differently. @returns {Promise<Array<{ id: number, name: string }>>} */
  async function genres() {
    /** @type {Array<{ id: number, name: string }> | null} */
    const kept = await host.cache.get('genres');
    if (kept) return kept;
    const list = (await (await get(SITE + '/api/generos/')).json()).map((/** @type {any} */ g) => ({ id: g.id, name: tagName(g.nombre) }));
    await host.cache.set('genres', list, 86400);
    return list;
  }

  return {
    manifest: {
      id: c.id,
      name: c.name,
      version: '1.' + MANGALECT_REVISION + '.' + (c.rev || 0),
      support: 'https://github.com/mtgims/hon-extensions',
      api: 1,
      description: c.about + ' from ' + BARE,
      icon: c.icon,
      site: SITE + '/',
      languages: c.languages,
      hosts: [BARE],
      rateLimits: [{ host: BARE, requests: 2, seconds: 1 }],
      links: [{ match: '^https?://(?:www\\.)?mangalect\\.org/(?:info|lectura)/([^/?#]+)', id: '$1' }],
      feeds: [
        { key: 'latest', label: 'Latest updates' },
        { key: 'new', label: 'Recently added' },
      ],
      filters: [
        { key: 'type', type: 'select', label: 'Type', default: '', options: options([['', 'Any'], ['manga', 'Manga'], ['manhwa', 'Manhwa'], ['manhua', 'Manhua']]) },
      ],
      capabilities: ['suggest'],
    },

    async search(q, cursor) {
      const page = cursor || 1;
      if (q.feed === 'latest') {
        /** @type {Map<string, Hon.Item>} */
        const seen = new Map();
        for (const a of await (await get(SITE + '/')).select('a[href*="/lectura/"], a[href*="/info/"]', { href: '@href', title: 'h3', ...imgFields('img') })) {
          const id = /\/(?:lectura|info)\/([^/?#]+)/.exec(String(a.href || ''))?.[1];
          const cover = bestImage(a, SITE + '/');
          if (id && clean(a.title) && cover && !seen.has(id)) seen.set(id, { id, title: clean(a.title), url: seriesUrl(id), kind: 'series', thumb: { url: cover, headers: REF } });
        }
        return { items: [...seen.values()], next: null };
      }
      /** @type {Record<string, string | number>} */
      const p = { page, page_size: 20 };
      if (q.text.trim()) p.query = q.text.trim();
      if (q.filters.type) p.tipo = String(q.filters.type);
      const ids = [];
      for (const t of q.include) {
        const g = /^(?:genre:|tag:|[^:]*$)/.test(t) && (await genres()).find((x) => x.name === tagName(t.slice(t.indexOf(':') + 1)));
        if (!g) throw host.error('site', c.name + ' has no genre "' + t + '".');
        ids.push(g.id);
      }
      if (ids.length) p.generos = ids.join(',');
      const r = await (await get(SITE + '/api/buscar_mangas/', p)).json();
      const items = (r.resultados || []).map((/** @type {any} */ s) => (/** @type {Hon.Item} */ ({
        id: s.slug, title: clean(s.titulo), url: seriesUrl(s.slug), kind: 'series', thumb: s.portada ? { url: resolveUrl(s.portada, COVERS), headers: REF } : undefined,
        tags: [...new Set((s.generos || []).map((/** @type {string} */ g) => 'genre:' + tagName(g)))],
      })));
      return { items, next: items.length && page < (r.total_pages || 1) ? page + 1 : null };
    },

    async item(id) {
      const url = seriesUrl(id);
      const r = await get(url);
      const [d] = await r.select('html', { title: '#manga-info h1', state: '#info-block', about: '#synopsis-text', cover: 'meta[property="og:image"]@content' });
      const title = clean(d?.title);
      if (!title) throw gone();
      const tags = (await r.select('#info-generos a, #info-generos span')).map((a) => 'genre:' + tagName(a.text || '')).filter((t) => t !== 'genre:');
      if (clean(d.state)) tags.push('status:' + tagName(d.state || ''));
      const cover = (await r.select('header img', { src: '@src' })).map((i) => i.src).find((u) => /portadas\//.test(String(u))) || d.cover;
      /** @type {Hon.Chapter[]} */
      const chapters = [];
      for (const a of await r.select('a[data-chapter]', { href: '@href', number: '@data-chapter', text: '' })) {
        const ch = /\/lectura\/[^/]+\/([^/?#]+)/.exec(String(a.href || ''))?.[1];
        const number = Number(a.number);
        if (!ch || chapters.some((x) => x.id === ch)) continue;
        const date = /[A-Za-z]{3,}\.? \d{1,2}, \d{4}|\d{1,2} de [a-z]+ de \d{4}/.exec(clean(a.text))?.[0];
        chapters.push({ id: ch, title: 'Capítulo ' + (Number.isFinite(number) ? number : a.number), number: Number.isFinite(number) ? number : undefined, posted: parseDate(date), language: 'es' });
      }
      chapters.reverse();
      readingOrder(chapters);
      return {
        id, title, url, kind: 'series', chapters,
        thumb: cover ? { url: resolveUrl(cover, url), headers: REF } : undefined,
        tags: [...new Set(tags)],
        description: clean(d.about) || undefined,
      };
    },

    async pages(req) {
      if (!req.chapter) throw host.error('site', 'Pick a chapter of this series.');
      const url = SITE + '/lectura/' + req.id + '/' + req.chapter + '/';
      const urls = (await (await get(url)).select('img', imgFields(''))).map((i) => bestImage(i, url, 5000)).filter((u) => !!u && /\/mangas\//.test(u));
      if (!urls.length) throw host.error('site', c.name + ' has no pages for this chapter.');
      return [...new Set(urls)].map((u) => ({ url: /** @type {string} */ (u), headers: REF }));
    },

    async suggest(text) {
      const t = tagName(text);
      return [...new Set((await genres()).map((g) => g.name))].filter((g) => g.includes(t)).slice(0, 20).map((g) => ({ tag: 'genre:' + g }));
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

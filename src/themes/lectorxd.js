// @ts-check
// Lector XD: /api/catalog (search and filters), whose genres are on /catalogo, /<type>/<name> with
// every chapter in its list's data, and /<type>/<name>/leer/<number>?g=<group>.

const LECTORXD_REVISION = 1;

/** @param {{ file: string, id: string, name: string, site: string, languages: string[], about: string, icon?: string, rev?: number }} c @returns {Hon.Extension<number>} */
function lectorxd(c) {
  const SITE = c.site;
  const BARE = SITE.replace(/^https?:\/\//, '');
  const REF = { Referer: SITE + '/' };
  const PER_PAGE = 24;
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

  /** Its genres' numbers. @returns {Promise<Record<string, string>>} */
  async function genres() {
    /** @type {Record<string, string> | null} */
    const kept = await host.cache.get('genres');
    if (kept) return kept;
    /** @type {Record<string, string>} */
    const list = {};
    for (const g of await (await get(SITE + '/catalogo')).select('label[data-category-name]', { name: '@data-category-name', id: 'input[name="tags"]@value' })) {
      const name = tagName(g.name || '');
      if (g.id && name && !list[name]) list[name] = String(g.id);
    }
    if (!Object.keys(list).length) throw host.error('site', c.name + '’s genres could not be read.');
    await host.cache.set('genres', list, 86400);
    return list;
  }

  /** What Astro wrote as [kind, value]. @param {any} v @returns {any} */
  function plainValue(v) {
    if (!Array.isArray(v)) return v;
    if (v[0] === 1) return v[1].map(plainValue);
    if (v[0] !== 0 || !v[1] || typeof v[1] !== 'object') return v[1];
    return Object.fromEntries(Object.entries(v[1]).map(([key, x]) => [key, plainValue(x)]));
  }

  return {
    manifest: {
      id: c.id,
      name: c.name,
      version: '1.' + LECTORXD_REVISION + '.' + (c.rev || 0),
      support: 'https://github.com/mtgims/hon-extensions',
      api: 1,
      description: c.about + ' from ' + BARE,
      icon: c.icon,
      site: SITE + '/',
      languages: c.languages,
      hosts: [BARE],
      rateLimits: [{ host: BARE, requests: 2, seconds: 1 }],
      links: [{ match: '^https?://(?:www\\.)?lectorxd\\.com/((?:manga|manhwa|manhua|novela|one_shot|doujinshi)/[^/?#]+)', id: '$1' }],
      feeds: [
        { key: 'latest', label: 'Latest updates' },
        { key: 'popular', label: 'Most read' },
        { key: 'rating', label: 'Best rated' },
      ],
      filters: [
        { key: 'type', type: 'multiselect', label: 'Type', default: [], options: options([['manga', 'Manga'], ['manhwa', 'Manhwa'], ['manhua', 'Manhua'], ['novela', 'Novel'], ['one_shot', 'One shot'], ['doujinshi', 'Doujinshi']]) },
        { key: 'demographic', type: 'multiselect', label: 'Demographic', default: [], options: options([['shounen', 'Shounen'], ['seinen', 'Seinen'], ['shoujo', 'Shoujo'], ['josei', 'Josei'], ['ninguno', 'None']]) },
        { key: 'status', type: 'select', label: 'Status', default: '', options: options([['', 'Any'], ['en_emision', 'Ongoing'], ['completado', 'Completed']]) },
        { key: 'adult', type: 'select', label: 'Adult titles', default: 'all', options: options([['all', 'With the others'], ['safe', 'Left out'], ['adult', 'Only them']]) },
      ],
      sorts: options([['', 'Latest update'], ['views', 'Most read'], ['rating', 'Best rated'], ['chapters', 'Most chapters'], ['leyendo', 'Being read most'], ['por_leer', 'Most planned'], ['completado', 'Most finished']]).map((o) => ({ key: o.value, label: o.label })),
      capabilities: ['suggest'],
    },

    async search(q, cursor) {
      const page = cursor || 1, f = q.filters;
      const many = (/** @type {unknown} */ v) => (Array.isArray(v) ? v : []).join(',');
      /** @type {Record<string, string | number>} */
      const p = { page, adult: String(f.adult || 'all') };
      if (q.text.trim()) p.search = q.text.trim();
      if (many(f.type)) p.types = many(f.type);
      if (many(f.demographic)) p.demographics = many(f.demographic);
      if (f.status) p.status = String(f.status);
      const order = q.sort || (q.feed === 'popular' ? 'views' : q.feed === 'rating' ? 'rating' : '');
      if (order) p.orderBy = order;
      for (const [list, key] of /** @type {Array<[string[], string]>} */ ([[q.include, 'tags'], [q.exclude, 'excludeTags']])) {
        const numbers = [];
        for (const t of list) {
          const id = /^(?:genre:|tag:|[^:]*$)/.test(t) && (await genres())[tagName(t.slice(t.indexOf(':') + 1))];
          if (!id) throw host.error('site', c.name + ' has no genre "' + t + '".');
          numbers.push(id);
        }
        if (numbers.length) p[key] = numbers.join(',');
      }
      if (q.include.length > 1) p.exactTags = 1;
      const r = await (await get(SITE + '/api/catalog', p)).json();
      const items = (r.mangas || []).map((/** @type {any} */ m) => {
        const id = m.type + '/' + m.slug;
        const tags = (m.tags || []).map((/** @type {any} */ t) => 'genre:' + tagName(t.tag?.name || '')).filter((/** @type {string} */ t) => t !== 'genre:');
        if (m.adult) tags.push('other:adult');
        return /** @type {Hon.Item} */ ({ id, title: clean(m.title), url: SITE + '/' + id, kind: 'series', thumb: m.coverImage ? { url: m.coverImage, headers: REF } : undefined, tags: [...new Set(tags)] });
      });
      return { items, next: items.length && page * PER_PAGE < (r.totalCount || 0) ? page + 1 : null };
    },

    async item(id) {
      const url = SITE + '/' + id;
      const r = await get(url);
      const [d] = await r.select('html', { title: 'h1', cover: 'meta[property="og:image"]@content', about: '#main-content section .prose', community: 'astro-island[component-url*="MangaCommunityAccess"]@props' });
      const [list] = await r.select('astro-island[component-url*="ChapterList"]', { props: '@props' });
      const title = clean(d?.title);
      if (!title) throw gone();
      const data = list?.props ? plainValue([0, JSON.parse(String(list.props))]) : {};
      const tags = (await r.select('#manga-tags a')).map((a) => 'genre:' + tagName(a.text || '')).filter((t) => t !== 'genre:');
      tags.push('type:' + id.split('/')[0].replace('_', ' '));
      if (data.mangaStatus) tags.push('status:' + tagName(String(data.mangaStatus).replace('_', ' ')));
      if (d.community && plainValue([0, JSON.parse(String(d.community))]).adult) tags.push('other:adult');
      /** @type {Hon.Chapter[]} */
      const chapters = (data.chapters || []).map((/** @type {any} */ ch) => {
        const number = Number(ch.chapter);
        return {
          id: ch.chapter + (ch.groupId ? '?g=' + ch.groupId : ''),
          title: 'Capítulo ' + ch.chapter + (clean(ch.title) ? ': ' + clean(ch.title) : ''),
          number: ch.chapter !== null && ch.chapter !== '' && Number.isFinite(number) ? number : undefined,
          posted: ch.publishAt || ch.createdAt || undefined,
          language: 'es',
          groups: ch.group?.name ? [clean(ch.group.name)] : [],
        };
      });
      chapters.reverse();
      readingOrder(chapters);
      return {
        id, title, url, kind: 'series', chapters,
        thumb: d.cover ? { url: resolveUrl(d.cover, url), headers: REF } : undefined,
        tags: [...new Set(tags)],
        description: clean(d.about) || undefined,
      };
    },

    async pages(req) {
      if (!req.chapter) throw host.error('site', 'Pick a chapter of this series.');
      const [number, group] = req.chapter.split('?g=');
      const r = await get(SITE + '/' + req.id + '/leer/' + encodeURIComponent(number), group ? { g: group } : undefined);
      const urls = (await r.select('img.page-image', { src: '@data-original-src' })).map((i) => String(i.src || '')).filter((u) => /^https:/.test(u));
      if (!urls.length) throw host.error('site', c.name + ' has no pages for this chapter. A novel’s are text.');
      return urls.map((u) => ({ url: u, headers: REF }));
    },

    async suggest(text) {
      const t = tagName(text);
      return Object.keys(await genres()).filter((g) => g.includes(t)).slice(0, 20).map((g) => ({ tag: 'genre:' + g }));
    },

    tests: {
      async 'the latest list has covers, and a series opens with chapters and pages'() {
        const r = await this.search(query({ feed: 'latest', filters: { type: ['manga', 'manhwa'] } }), null);
        if (r.items.length < 10) throw new Error('only ' + r.items.length + ' listed');
        await opensOne(this, r.items, 'last');
      },
    },
  };
}

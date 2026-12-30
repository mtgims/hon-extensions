// @ts-check
// MangaOni: /recientes, /directorio (filters), /buscar?q= (titles), /<type>/<name> with every
// chapter, /lector/<name>/<number>/cascada/ whose script holds the pages, in base64.

const MANGAONI_REVISION = 1;

/** The directory's genres and their numbers. @type {Record<string, number>} */
const MANGAONI_GENRES = {
  comedia: 1, drama: 2, 'acción': 3, escolar: 4, romance: 5, ecchi: 6, aventura: 7, 'shōnen': 8, 'shōjo': 9, deportes: 10, 'psicológico': 11,
  'fantasía': 12, mecha: 13, gore: 14, yaoi: 15, yuri: 16, misterio: 17, sobrenatural: 18, seinen: 19, 'ficción': 20, harem: 21, webtoon: 25,
  'histórico': 27, 'músical': 30, 'ciencia ficción': 31, 'shōjo-ai': 32, josei: 33, magia: 34, 'artes marciales': 35, horror: 36, demonios: 37,
  supervivencia: 38, 'recuentos de la vida': 39, 'shōnen ai': 40, militar: 41, eroge: 42, isekai: 43,
};

/** @param {{ file: string, id: string, name: string, site: string, languages: string[], about: string, icon?: string, rev?: number }} c @returns {Hon.Extension<number>} */
function mangaoni(c) {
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
  const seriesUrl = (/** @type {string} */ id) => SITE + '/' + id + '/';

  /** @param {ExtensionHost.Response} r @param {number} page @returns {Promise<Hon.Page<number>>} */
  async function cards(r, page) {
    /** @type {Map<string, Hon.Item>} */
    const seen = new Map();
    for (const row of await r.select('div._135yj, div._1bJU3', { href: 'a@href', title: 'img@alt', ...imgFields('img') })) {
      const id = /^https?:\/\/[^/]+\/([a-z]+\/[^/?#]+)/.exec(String(row.href || ''))?.[1];
      const title = clean(row.title);
      if (!id || id.startsWith('lector/') || !title || seen.has(id)) continue;
      const cover = bestImage(row, SITE + '/');
      seen.set(id, { id, title, url: seriesUrl(id), kind: 'series', thumb: cover ? { url: cover, headers: REF } : undefined });
    }
    const more = (await r.select('a[href$="p=' + (page + 1) + '"]')).length > 0;
    return { items: [...seen.values()], next: more && seen.size ? page + 1 : null };
  }

  return {
    manifest: {
      id: c.id,
      name: c.name,
      version: '1.' + MANGAONI_REVISION + '.' + (c.rev || 0),
      support: 'https://github.com/mtgims/hon-extensions',
      api: 1,
      description: c.about + ' from ' + BARE,
      icon: c.icon,
      site: SITE + '/',
      languages: c.languages,
      hosts: [BARE],
      rateLimits: [{ host: BARE, requests: 2, seconds: 1 }],
      links: [{ match: '^https?://(?:www\\.)?manga-oni\\.com/((?:manga|manhwa|manhua|oneshot|novela)/[^/?#]+)', id: '$1' }],
      sorts: [
        { key: 'id', label: 'Newest' },
        { key: 'visitas', label: 'Most viewed' },
        { key: 'nombre', label: 'A–Z' },
      ],
      feeds: [
        { key: 'latest', label: 'Latest updates' },
        { key: 'popular', label: 'Most viewed' },
        { key: 'new', label: 'Recently added' },
      ],
      filters: [
        { key: 'type', type: 'select', label: 'Type', default: '', options: options([['', 'Any'], ['0', 'Manga'], ['1', 'Manhwa'], ['3', 'Manhua'], ['2', 'One shot'], ['4', 'Novel']]) },
        { key: 'status', type: 'select', label: 'Status', default: '', options: options([['', 'Any'], ['1', 'Ongoing'], ['0', 'Completed']]) },
        { key: 'adult', type: 'select', label: 'Adult', default: '', options: options([['', 'Any'], ['0', 'Without'], ['1', 'Only']]) },
      ],
      capabilities: ['suggest'],
    },

    async search(q, cursor) {
      const page = cursor || 1;
      const f = q.filters, text = q.text.trim();
      /** @type {Record<string, number>} */
      const more = page > 1 ? { p: page } : {};
      if (q.feed === 'latest') return cards(await get(SITE + '/recientes', more), page);
      if (text) {
        if (q.include.length || f.type || f.status || f.adult) throw host.error('site', c.name + ' can’t search a title together with a genre or a filter.');
        return cards(await get(SITE + '/buscar', { q: text, ...more }), page);
      }
      if (q.include.length > 1) throw host.error('site', c.name + ' lists one genre at a time.');
      let genre;
      for (const t of q.include) {
        genre = /^(?:genre:|tag:|[^:]*$)/.test(t) ? MANGAONI_GENRES[tagName(t.slice(t.indexOf(':') + 1))] : undefined;
        if (!genre) throw host.error('site', c.name + ' has no genre "' + t + '".');
      }
      const sort = q.feed === 'popular' ? 'visitas' : q.feed === 'new' ? 'id' : q.sort || 'id';
      return cards(await get(SITE + '/directorio', {
        genero: genre || 'false', estado: String(f.status || 'false'), filtro: sort, tipo: String(f.type || 'false'), adulto: String(f.adult || 'false'),
        orden: sort === 'nombre' ? 'asc' : 'desc', ...more,
      }), page);
    },

    async item(id) {
      const url = seriesUrl(id);
      const r = await get(url);
      const [d] = await r.select('html', { title: 'h1.post-title', type: '.portada span', about: '#sinopsis', heading: '#sinopsis h3', ...imgFields('.portada img') });
      const title = clean(d?.title);
      if (!title) throw gone();
      const info = (await r.select('#info-i'))[0]?.html || '';
      /** @param {string} name */
      const fact = (name) => textOf(new RegExp('<strong>\\s*' + name + ':\\s*</strong>([\\s\\S]*?)(?:<br|<strong|$)', 'i').exec(info)?.[1] || '');
      const tags = (await r.select('#categ a')).map((a) => 'genre:' + tagName(a.text || ''));
      if (clean(d.type)) tags.push('type:' + tagName(d.type || ''));
      for (const a of fact('Autor').split(/\s*,\s*/)) if (a) tags.push('author:' + tagName(a));
      if (fact('Estado')) tags.push('status:' + tagName(fact('Estado')));
      const altTitles = [...new Set(fact('Alterno').split(/\s*,\s*/))].filter((x) => x && x !== title);
      /** @type {Hon.Chapter[]} */
      const chapters = [];
      for (const a of await r.select('#c_list a', { href: '@href', name: 'h3', number: '.timeago@data-num', time: '.timeago@datetime' })) {
        const ch = /\/lector\/[^/]+\/(\d+)/.exec(String(a.href || ''))?.[1];
        const number = Number(a.number);
        if (ch) chapters.push({ id: ch, title: clean(a.name), number: a.number && Number.isFinite(number) ? number : undefined, posted: parseDate(a.time), language: 'es' });
      }
      chapters.reverse();
      readingOrder(chapters);
      const cover = bestImage(d, url);
      return {
        id, title, url, kind: 'series', chapters,
        altTitle: altTitles[0],
        altTitles: altTitles.length ? altTitles : undefined,
        thumb: cover ? { url: cover, headers: REF } : undefined,
        tags: [...new Set(tags)],
        description: clean(clean(d.about).slice(clean(d.heading).length)) || undefined,
      };
    },

    async pages(req) {
      if (!req.chapter) throw host.error('site', 'Pick a chapter of this series.');
      const r = await get(SITE + '/lector/' + req.id.split('/')[1] + '/' + req.chapter + '/cascada/');
      const packed = /unicap\s*=\s*'([^']+)'/.exec(await r.text())?.[1] || '';
      const [folder, list] = String(await host.crypto.encode({ base64: packed }, 'utf8')).split('||');
      const files = /** @type {string[]} */ (JSON.parse((list || '').replace(/&quot;/g, '"') || '[]'));
      if (!files.length) throw host.error('site', c.name + ' has no pages for this chapter.');
      return files.map((f) => ({ url: folder + f, headers: REF }));
    },

    async suggest(text) {
      const t = tagName(text);
      return Object.keys(MANGAONI_GENRES).filter((g) => plain(g).includes(plain(t))).slice(0, 20).map((g) => ({ tag: 'genre:' + g }));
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

// @ts-check
// Zonatmo.org: /biblioteca (search and filters), /ultimas-subidas (latest uploads),
// /library/<type>/<number>/<name> (any name leads to the right one), /view_uploads/<number>.

const ZONATMOORG_REVISION = 1;

/** @param {{ file: string, id: string, name: string, site: string, languages: string[], about: string, icon?: string, rev?: number }} c @returns {Hon.Extension<number>} */
function zonatmoorg(c) {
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
  const seriesUrl = (/** @type {string} */ id) => SITE + '/library/' + id + '/x';

  /** @param {string} id @param {string} title @param {string | undefined} cover @returns {Hon.Item} */
  const card = (id, title, cover) => ({ id, title, url: seriesUrl(id), kind: 'series', thumb: cover ? { url: resolveUrl(cover, SITE + '/'), headers: REF } : undefined });

  /** @param {ExtensionHost.Response} r @param {Map<string, Hon.Item>} seen @param {number} page */
  async function paged(r, seen, page) {
    const more = (await r.select('a[href*="page=' + (page + 1) + '"]')).length > 0;
    return { items: [...seen.values()], next: more && seen.size ? page + 1 : null };
  }

  /** The library's genres, by name. @returns {Promise<Record<string, string>>} */
  async function genres() {
    /** @type {Record<string, string> | null} */
    const kept = await host.cache.get('genres');
    if (kept) return kept;
    const r = await get(SITE + '/biblioteca');
    /** @type {Record<string, string>} */
    const out = {};
    for (const g of await r.select('#books-genders label', { for: '@for', name: '' })) {
      const n = /gender_(\d+)/.exec(String(g.for || ''))?.[1];
      if (n && g.name) out[tagName(g.name)] = n;
    }
    await host.cache.set('genres', out, 86400);
    return out;
  }

  /** @param {number} page @returns {Promise<Hon.Page<number>>} */
  async function latest(page) {
    const r = await get(SITE + '/ultimas-subidas', page > 1 ? { page } : undefined);
    /** @type {Map<string, Hon.Item>} */
    const seen = new Map();
    for (const u of await r.select('.upload-file-row', { type: '@data-zt-type', title: '.upc__title', cover: 'img.upc__img@src' })) {
      // An upload links only to its chapter; its cover's address holds the series' number.
      const n = /\/tc\/(\d+)-/.exec(String(u.cover || ''))?.[1];
      const id = u.type + '/' + n;
      if (n && u.type && u.title && !seen.has(id)) seen.set(id, card(id, clean(u.title), u.cover || undefined));
    }
    return paged(r, seen, page);
  }

  return {
    manifest: {
      id: c.id,
      name: c.name,
      version: '1.' + ZONATMOORG_REVISION + '.' + (c.rev || 0),
      support: 'https://github.com/mtgims/hon-extensions',
      api: 1,
      description: c.about + ' from ' + BARE,
      icon: c.icon,
      site: SITE + '/',
      languages: c.languages,
      hosts: [BARE],
      rateLimits: [{ host: BARE, requests: 2, seconds: 1 }],
      links: [{ match: '^https?://(?:www\\.)?zonatmo\\.org/library/([^/?#]+/\\d+)', id: '$1' }],
      sorts: options([['likes_count', 'Most liked'], ['score', 'Best rated'], ['creation', 'Newest'], ['release_date', 'Release date'], ['num_chapters', 'Chapters'], ['alphabetically', 'A–Z']])
        .map(({ value, label }) => ({ key: value, label })),
      feeds: [
        { key: 'latest', label: 'Latest updates' },
        { key: 'popular', label: 'Most liked' },
        { key: 'new', label: 'Recently added' },
      ],
      filters: [
        {
          key: 'type', type: 'select', label: 'Type', default: '',
          options: options([['', 'Any'], ['manga', 'Manga'], ['manhwa', 'Manhwa'], ['manhua', 'Manhua'], ['webtoon', 'Webtoon'], ['comic', 'Comic'], ['one_shot', 'One shot'], ['doujinshi', 'Doujinshi'], ['oel', 'OEL'], ['novel', 'Novel']]),
        },
        {
          key: 'demography', type: 'select', label: 'Demographic', default: '',
          options: options([['', 'Any'], ['seinen', 'Seinen'], ['shoujo', 'Shoujo'], ['shounen', 'Shounen'], ['josei', 'Josei'], ['kodomo', 'Kodomo']]),
        },
        {
          key: 'status', type: 'select', label: 'Status', default: '',
          options: options([['', 'Any'], ['ongoing', 'Ongoing'], ['completed', 'Completed'], ['ended', 'Ended'], ['hiatus', 'On hiatus'], ['cancelled', 'Cancelled']]),
        },
      ],
      capabilities: ['suggest'],
    },

    async search(q, cursor) {
      const page = cursor || 1;
      const f = q.filters, text = q.text.trim();
      if (q.feed === 'latest') return latest(page);
      const sort = q.feed === 'popular' ? 'likes_count' : q.feed === 'new' ? 'creation' : q.sort || 'likes_count';
      /** @type {Record<string, string | string[]>} */
      const p = { _pg: '1', order_item: sort, order_dir: sort === 'alphabetically' ? 'asc' : 'desc' };
      if (text) p.title = text;
      for (const key of ['type', 'demography', 'status']) if (f[key]) p[key] = String(f[key]);
      for (const [field, list] of /** @type {Array<[string, string[]]>} */ ([['genders[]', q.include], ['exclude_genders[]', q.exclude]])) {
        const numbers = [];
        for (const t of list) {
          const at = t.indexOf(':'), ns = at < 0 ? 'genre' : t.slice(0, at), name = tagName(t.slice(at + 1));
          if (ns === 'author' && field === 'genders[]' && !p.title) {
            p.filter_by = 'author';
            p.title = name;
            continue;
          }
          const n = ns === 'genre' || ns === 'tag' ? (await genres())[name] : undefined;
          if (!n) throw host.error('site', c.name + ' can’t search for "' + t + '"' + (ns === 'author' ? ' together with a title.' : '.'));
          numbers.push(n);
        }
        if (numbers.length) p[field] = numbers;
      }
      if (page > 1) p.page = String(page);
      const r = await get(SITE + '/biblioteca', p);
      /** @type {Map<string, Hon.Item>} */
      const seen = new Map();
      for (const e of await r.select('div.element', { href: 'a@href', title: 'h4@title', cover: 'img.cover-bg-img@src' })) {
        const id = /\/library\/([^/]+\/\d+)/.exec(String(e.href || ''))?.[1];
        if (id && e.title && !seen.has(id)) seen.set(id, card(id, clean(e.title), e.cover || undefined));
      }
      return paged(r, seen, page);
    },

    async item(id) {
      const r = await get(seriesUrl(id));
      const [d] = await r.select('html', { title: 'h1.zt-hd__title', alt: '.zt-hd__alt', cover: 'meta[property="og:image"]@content', state: '.zt-hd__state', about: '.zt-hd__syn' });
      const title = clean(d?.title);
      if (!title) throw gone();
      const tags = [];
      for (const [kind, sel] of [['type', '.zt-hd__kicker a'], ['demographic', '.zt-hd__kicker span:not(.zt-hd__state)'], ['genre', '.zt-hd__genre'], ['author', '.zt-hd__facts a[href*="filter_by=author"]']]) {
        for (const a of await r.select(sel)) if (clean(a.text)) tags.push(kind + ':' + tagName(a.text));
      }
      if (clean(d.state)) tags.push('status:' + tagName(d.state || ''));
      const altTitles = [...new Set(clean(d.alt).split(/\s*;\s*/))].filter((x) => x && x !== title);
      const cover = (await r.select('img[src*="/tc/' + id.split('/')[1] + '-"]', { src: '@src' }))[0]?.src || d.cover;
      /** @type {Hon.Chapter[]} */
      const chapters = [];
      const rows = await r.select('li.upload-link', { number: '@data-chapter-number', name: '.chapter-number', body: '.chapter-detail' });
      const uploads = await r.select('li.upload-link');
      for (const [i, row] of rows.entries()) {
        const name = clean(row.name);
        const date = parseDate(/\d{2}\/\d{2}\/\d{4}/.exec(String(row.body || ''))?.[0], 'dmy');
        const number = Number(row.number);
        for (const m of uploads[i].html.matchAll(/\/view_uploads\/(\d+)/g)) {
          if (!chapters.some((x) => x.id === m[1])) chapters.push({ id: m[1], title: name, number: row.number && Number.isFinite(number) ? number : undefined, posted: date, language: 'es' });
        }
      }
      chapters.reverse();
      readingOrder(chapters);
      return {
        ...card(id, title, cover || undefined),
        url: r.url,
        altTitle: altTitles[0],
        altTitles: altTitles.length ? altTitles : undefined,
        tags: [...new Set(tags)],
        description: clean(d.about) || undefined,
        chapters,
      };
    },

    async pages(req) {
      if (!req.chapter) throw host.error('site', 'Pick a chapter of this series.');
      const r = await get(SITE + '/view_uploads/' + req.chapter);
      const urls = (await r.select('img.reader-image', imgFields(''))).map((i) => bestImage(i, SITE + '/', 5000)).filter((u) => !!u);
      if (!urls.length) throw host.error('site', c.name + ' has no pages for this chapter.');
      return urls.map((u) => ({ url: /** @type {string} */ (u), headers: REF }));
    },

    async suggest(text) {
      const t = tagName(text);
      return Object.keys(await genres()).filter((g) => g.includes(t)).slice(0, 20).map((g) => ({ tag: 'genre:' + g }));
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

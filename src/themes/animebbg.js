// @ts-check
// AnimeBBG, a XenForo site with a catalogue: /obras/?order=&page=, /genero/<name>/?page=,
// /obras/buscar/?q= (one page), /obras/<name>.<number>/?page= and /obras/<name>.<number>/leer/<number>/.

const ANIMEBBG_REVISION = 1;

/** @param {{ file: string, id: string, name: string, site: string, languages: string[], about: string, icon?: string, rev?: number }} c @returns {Hon.Extension<number>} */
function animebbg(c) {
  const SITE = c.site;
  const BARE = SITE.replace(/^https?:\/\//, '');
  const REF = { Referer: SITE + '/' };
  const gone = () => host.error('notFound', 'Not on ' + c.name + ' (removed, or a wrong link).');

  /** @param {string} url @param {ExtensionHost.FetchOptions['query']} [query] */
  async function get(url, query) {
    const r = await host.fetch(url, { query, headers: REF });
    if (r.status === 404) throw gone();
    if (r.status === 429) throw host.error('limit', c.name + ' asks to slow down. Try again in a minute.');
    if (!r.ok) throw host.error('site', c.name + ' answered ' + r.status + '.');
    return r;
  }
  const seriesUrl = (/** @type {string} */ id) => SITE + '/obras/' + id + '/';

  return {
    manifest: {
      id: c.id,
      name: c.name,
      version: '1.' + ANIMEBBG_REVISION + '.' + (c.rev || 0),
      support: 'https://github.com/mtgims/hon-extensions',
      api: 1,
      description: c.about + ' from ' + BARE,
      icon: c.icon,
      site: SITE + '/',
      languages: c.languages,
      hosts: [BARE],
      rateLimits: [{ host: BARE, requests: 2, seconds: 1 }],
      links: [{ match: '^https?://(?:www\\.)?animebbg\\.net/obras/([^/?#]+\\.\\d+)', id: '$1' }],
      sorts: [
        { key: 'updated', label: 'Latest update' },
        { key: 'rating', label: 'Best rated' },
        { key: 'newest', label: 'Newest' },
        { key: 'az', label: 'A–Z' },
        { key: 'za', label: 'Z–A' },
      ],
      feeds: [
        { key: 'latest', label: 'Latest updates' },
        { key: 'popular', label: 'Best rated' },
        { key: 'new', label: 'Recently added' },
      ],
    },

    async search(q, cursor) {
      const page = cursor || 1;
      const text = q.text.trim();
      if (text && q.include.length) throw host.error('site', c.name + ' can’t search a title and a genre together.');
      if (q.include.length > 1) throw host.error('site', c.name + ' lists one genre at a time.');
      const genre = q.include[0];
      if (genre && !/^(?:genre:|tag:|[^:]*$)/.test(genre)) throw host.error('site', c.name + ' lists by genre only, not "' + genre + '".');
      const order = q.feed === 'popular' ? 'rating' : q.feed === 'new' ? 'newest' : q.feed === 'latest' ? 'updated' : q.sort || 'updated';
      const r = text ? await get(SITE + '/obras/buscar/', { q: text })
        : await get(SITE + (genre ? '/genero/' + slugify(genre.slice(genre.indexOf(':') + 1)) + '/' : '/obras/'), { order, ...(page > 1 ? { page } : {}) });
      /** @type {Map<string, Hon.Item>} */
      const seen = new Map();
      for (const row of await r.select('.abbgBib-row, .search-comic', { href: '.abbgBib-row-link@href, .search-comic-link@href', title: '.abbgBib-row-link, .search-comic-link', cover: 'picture img@src' })) {
        const id = /\/obras\/([^/?#]+\.\d+)/.exec(String(row.href || ''))?.[1];
        if (id && !seen.has(id)) seen.set(id, { id, title: clean(row.title), url: seriesUrl(id), kind: 'series', thumb: row.cover ? { url: resolveUrl(row.cover, SITE + '/'), headers: REF } : undefined });
      }
      const more = !text && (await r.select('a[href*="page=' + (page + 1) + '"]')).length > 0;
      return { items: [...seen.values()], next: more && seen.size ? page + 1 : null };
    },

    async item(id) {
      const url = seriesUrl(id);
      let r = await get(url);
      const [d] = await r.select('html', { title: 'h1.abbgFicha-title', other: '.abbgFicha-heroSub', cover: '.abbgFicha-cover img@src', state: '.abbgChip--status', type: '.abbgFicha-badges .abbgFlagWrap@title', about: 'meta[property="og:description"]@content' });
      const title = clean(d?.title);
      if (!title) throw gone();
      const tags = (await r.select('.abbgFicha-main a[href*="/genero/"], .abbgFicha a[href*="/genero/"]')).map((a) => 'genre:' + tagName(a.text || ''));
      for (const row of await r.select('.abbgFicha-author .abbgCredit-pair', { role: '.u-muted', name: 'a' })) {
        for (const kind of /integral/i.test(clean(row.role)) ? ['author', 'artist'] : [/dibuj/i.test(clean(row.role)) ? 'artist' : 'author']) if (clean(row.name)) tags.push(kind + ':' + tagName(row.name || ''));
      }
      if (clean(d.type)) tags.push('type:' + tagName(d.type || ''));
      if (clean(d.state)) tags.push('status:' + tagName(d.state || ''));
      const altTitles = clean(d.other).split(/\s+·\s+/).filter((x) => x && x !== title);
      const about = (await r.select('.abbgFicha-synopsis, .abbgFicha-description, .abbgFicha-desc'))[0]?.html;
      /** @type {Hon.Chapter[]} */
      const chapters = [];
      for (let page = 1; ; page++) {
        const before = chapters.length;
        for (const row of await r.select('li.abbgChRow', { href: 'a.abbgChRow-link@href', name: '.abbgChRow-num', extra: '.abbgChRow-title', time: 'time@datetime' })) {
          const ch = /\/leer\/(\d+)/.exec(String(row.href || ''))?.[1];
          if (!ch || chapters.some((x) => x.id === ch)) continue;
          const name = clean(row.name);
          chapters.push({ id: ch, title: [name, clean(row.extra)].filter(Boolean).join(': '), number: chapterNumber(name, ''), posted: parseDate(row.time), language: 'es' });
        }
        if (chapters.length === before || !(await r.select('a[href*="page=' + (page + 1) + '"]')).length) break;
        r = await get(url, { page: page + 1 });
      }
      chapters.reverse();
      readingOrder(chapters);
      return {
        id, title, url, kind: 'series', chapters,
        altTitle: altTitles[0],
        altTitles: altTitles.length ? altTitles : undefined,
        thumb: d.cover ? { url: resolveUrl(d.cover, url), headers: REF } : undefined,
        tags: [...new Set(tags)],
        description: (about ? textOf(about) : clean(d.about)) || undefined,
      };
    },

    async pages(req) {
      if (!req.chapter) throw host.error('site', 'Pick a chapter of this series.');
      const url = seriesUrl(req.id) + 'leer/' + req.chapter + '/';
      const urls = (await (await get(url)).select('img.abbgReader-img', imgFields(''))).map((i) => bestImage(i, url, 5000)).filter((u) => !!u);
      if (!urls.length) throw host.error('site', c.name + ' has no pages for this chapter.');
      return urls.map((u) => ({ url: /** @type {string} */ (u), headers: REF }));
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

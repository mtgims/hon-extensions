// @ts-check
// Dragon Translation, a WordPress site with Madara under pages of its own: /manga/page/<n>/?m_orderby=&status=,
// /manga-genre/<name>/, /?s=&post_type=wp-manga, /manga/<name>/ and /manga/<name>/<chapter>/.
// Its cards' class names change, so they're found by their links.

const DRAGONTRANSLATION_REVISION = 1;

/** @param {{ file: string, id: string, name: string, site: string, languages: string[], about: string, icon?: string, rev?: number }} c @returns {Hon.Extension<number>} */
function dragontranslation(c) {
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
  const seriesUrl = (/** @type {string} */ id) => SITE + '/manga/' + id + '/';

  return {
    manifest: {
      id: c.id,
      name: c.name,
      version: '1.' + DRAGONTRANSLATION_REVISION + '.' + (c.rev || 0),
      support: 'https://github.com/mtgims/hon-extensions',
      api: 1,
      description: c.about + ' from ' + BARE,
      icon: c.icon,
      site: SITE + '/',
      languages: c.languages,
      hosts: [BARE],
      rateLimits: [{ host: BARE, requests: 2, seconds: 1 }],
      links: [{ match: '^https?://(?:www\\.)?dragontranslation\\.org/manga/(?!page/)([^/?#]+)', id: '$1' }],
      sorts: [
        { key: 'latest', label: 'Latest update' },
        { key: 'views', label: 'Most viewed' },
        { key: 'new-manga', label: 'Newest' },
        { key: 'rating', label: 'Best rated' },
        { key: 'alphabet', label: 'A–Z' },
      ],
      feeds: [
        { key: 'latest', label: 'Latest updates' },
        { key: 'popular', label: 'Most viewed' },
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
      const order = q.feed === 'popular' ? 'views' : q.feed === 'new' ? 'new-manga' : q.feed === 'latest' ? 'latest' : q.sort || 'latest';
      const path = (text ? '/' : genre ? '/manga-genre/' + slugify(genre.slice(genre.indexOf(':') + 1)) + '/' : '/manga/') + (page > 1 ? 'page/' + page + '/' : '');
      const r = await get(SITE + path, text ? { s: text, post_type: 'wp-manga' } : { m_orderby: order });
      /** @type {Map<string, Hon.Item>} */
      const seen = new Map();
      for (const row of await r.select('a[title][href*="/manga/"]', { href: '@href', title: '@title', ...imgFields('img') })) {
        const id = /\/manga\/([^/?#]+)\/$/.exec(String(row.href || ''))?.[1];
        const cover = bestImage(row, SITE + '/', 700);
        if (id && clean(row.title) && cover && !seen.has(id)) seen.set(id, { id, title: clean(row.title), url: seriesUrl(id), kind: 'series', thumb: { url: cover, headers: REF } });
      }
      const more = (await r.select('a[href*="/page/' + (page + 1) + '/"]')).length > 0;
      return { items: [...seen.values()], next: more && seen.size ? page + 1 : null };
    },

    async item(id) {
      const url = seriesUrl(id);
      const [r, list] = await Promise.all([get(url), host.fetch(url + 'ajax/chapters/', { method: 'POST', headers: REF })]);
      const [d] = await r.select('html', { title: 'h1', cover: 'meta[property="og:image"]@content', about: 'meta[property="og:description"]@content' });
      const title = clean(d?.title);
      if (!title) throw gone();
      if (!list.ok) throw host.error('site', c.name + ' answered ' + list.status + ' for its chapters.');
      const tags = (await r.select('h1 ~ div a[href*="/manga-genre/"]')).map((a) => 'genre:' + tagName(a.text || ''));
      for (const row of await r.select('#sinfoGrid > div', { name: '.l', value: '.v' })) {
        if (/estado/i.test(clean(row.name)) && clean(row.value)) tags.push('status:' + tagName(row.value || ''));
        if (/autor/i.test(clean(row.name)) && clean(row.value)) tags.push('author:' + tagName(row.value || ''));
        if (/artista/i.test(clean(row.name)) && clean(row.value)) tags.push('artist:' + tagName(row.value || ''));
      }
      // The summary is the first block of paragraphs whose id is its own class.
      const about = (await r.select('div[id]:has(> p)')).find((x) => clean(x.text).length > 40)?.html;
      /** @type {Hon.Chapter[]} */
      const chapters = [];
      for (const row of await list.select('li.wp-manga-chapter', { href: 'a@href', name: 'a', time: '.chapter-release-date', ago: '.chapter-release-date a@title' })) {
        const ch = /\/manga\/[^/]+\/([^?#]+?)\/?(?:[?#]|$)/.exec(String(row.href || ''))?.[1];
        const name = clean(row.name);
        if (ch && !chapters.some((x) => x.id === ch)) chapters.push({ id: ch, title: name, number: chapterNumber(name, ch), posted: parseDate(clean(row.time) || row.ago, 'dmy'), language: 'es' });
      }
      chapters.reverse();
      readingOrder(chapters);
      return {
        id, title, url, kind: 'series', chapters,
        thumb: d.cover ? { url: resolveUrl(d.cover, url), headers: REF } : undefined,
        tags: [...new Set(tags)],
        description: (about ? textOf(about) : clean(d.about)) || undefined,
      };
    },

    async pages(req) {
      if (!req.chapter) throw host.error('site', 'Pick a chapter of this series.');
      const url = seriesUrl(req.id) + req.chapter + '/';
      const urls = (await (await get(url)).select('img.wp-manga-chapter-img', imgFields(''))).map((i) => bestImage(i, url, 5000)).filter((u) => !!u);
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

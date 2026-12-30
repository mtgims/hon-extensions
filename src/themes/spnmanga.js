// @ts-check
// SPN Manga: /browse/?q=&genre=&theme=&type=&status=&sort=&page=, /leer/<code>/<name>/ and
// /leer/<code>/<name>/<number>/. Its pages come from another site's image servers.

const SPNMANGA_REVISION = 1;

/** @param {{ file: string, id: string, name: string, site: string, languages: string[], about: string, icon?: string, rev?: number }} c @returns {Hon.Extension<number>} */
function spnmanga(c) {
  const SITE = c.site;
  const BARE = SITE.replace(/^https?:\/\/(?:www\.)?/, '');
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
  const seriesUrl = (/** @type {string} */ id) => SITE + '/leer/' + id + '/';

  /** Its genres and themes, by name. @returns {Promise<Array<{ field: string, name: string, slug: string }>>} */
  async function terms() {
    /** @type {Array<{ field: string, name: string, slug: string }> | null} */
    const kept = await host.cache.get('terms');
    if (kept) return kept;
    const r = await get(SITE + '/browse/');
    const list = [];
    for (const field of ['genre', 'theme']) {
      for (const o of await r.select('select[name="' + field + '"] option', { value: '@value', name: '' })) {
        const slug = new RegExp('[?&]' + field + '=([^&]+)').exec(String(o.value || ''))?.[1];
        if (slug) list.push({ field, name: tagName(o.name || ''), slug });
      }
    }
    await host.cache.set('terms', list, 86400);
    return list;
  }

  return {
    manifest: {
      id: c.id,
      name: c.name,
      version: '1.' + SPNMANGA_REVISION + '.' + (c.rev || 0),
      support: 'https://github.com/mtgims/hon-extensions',
      api: 1,
      description: c.about + ' from ' + BARE,
      icon: c.icon,
      site: SITE + '/',
      languages: c.languages,
      hosts: [BARE],
      rateLimits: [{ host: BARE, requests: 2, seconds: 1 }],
      links: [{ match: '^https?://(?:www\\.)?spnmanga\\.com/leer/([^/?#]+/[^/?#]+)', id: '$1' }],
      sorts: [
        { key: 'latest', label: 'Latest update' },
        { key: 'popular', label: 'Popular' },
        { key: 'az', label: 'A–Z' },
        { key: 'za', label: 'Z–A' },
      ],
      feeds: [
        { key: 'latest', label: 'Latest updates' },
        { key: 'popular', label: 'Popular' },
      ],
      filters: [
        { key: 'type', type: 'select', label: 'Type', default: '', options: options([['', 'Any'], ['manga', 'Manga'], ['manhwa', 'Manhwa'], ['manhua', 'Manhua'], ['comic', 'Comic']]) },
        { key: 'status', type: 'select', label: 'Status', default: '', options: options([['', 'Any'], ['ongoing', 'Ongoing'], ['completed', 'Completed'], ['paused', 'Paused'], ['cancelled', 'Cancelled']]) },
      ],
      capabilities: ['suggest'],
    },

    async search(q, cursor) {
      const page = cursor || 1;
      /** @type {Record<string, string | number>} */
      const p = { sort: q.feed || q.sort || 'latest' };
      if (q.text.trim()) p.q = q.text.trim();
      for (const key of ['type', 'status']) if (q.filters[key]) p[key] = String(q.filters[key]);
      for (const t of q.include) {
        const g = /^(?:genre:|tag:|[^:]*$)/.test(t) && (await terms()).find((x) => x.name === tagName(t.slice(t.indexOf(':') + 1)));
        if (!g) throw host.error('site', c.name + ' has no genre "' + t + '".');
        if (p[g.field]) throw host.error('site', c.name + ' lists one ' + g.field + ' at a time.');
        p[g.field] = g.slug;
      }
      if (page > 1) p.page = page;
      const r = await get(SITE + '/browse/', p);
      /** @type {Map<string, Hon.Item>} */
      const seen = new Map();
      for (const row of await r.select('article.grid-item', { href: 'a.poster@href', title: '.grid-item__name', cover: 'a.poster img@src' })) {
        const id = /\/leer\/([^/]+\/[^/?#]+)/.exec(String(row.href || ''))?.[1];
        if (id && !seen.has(id)) seen.set(id, { id, title: clean(row.title), url: seriesUrl(id), kind: 'series', thumb: row.cover ? { url: resolveUrl(row.cover, SITE + '/'), headers: REF } : undefined });
      }
      const more = (await r.select('a[href$="page=' + (page + 1) + '"]')).length > 0;
      return { items: [...seen.values()], next: more && seen.size ? page + 1 : null };
    },

    async item(id) {
      const url = seriesUrl(id);
      const r = await get(url);
      const [d] = await r.select('html', { title: 'h1.detail__title', alt: '.detail__alt', cover: '.detail__cover img@src', type: '.eyebrow', state: '.detail__facts .status-dot', about: '.detail__syn' });
      const title = clean(d?.title);
      if (!title) throw gone();
      const tags = (await r.select('.chips a.chip')).map((a) => 'genre:' + tagName(a.text || ''));
      const type = clean(d.type).split(/\s*·\s*/)[0];
      if (type) tags.push('type:' + tagName(type));
      if (clean(d.state)) tags.push('status:' + tagName(d.state || ''));
      for (const row of await r.select('.meta-block > div', { k: '.k', v: 'span:not(.k)' })) {
        const kind = /^story/i.test(clean(row.k)) ? 'author' : /^art/i.test(clean(row.k)) ? 'artist' : '';
        for (const name of clean(row.v).split(/\s*,\s*/)) if (kind && name && name !== 'N/A') tags.push(kind + ':' + tagName(name));
      }
      const altTitles = clean(d.alt).split(/\s+·\s+/).filter((x) => x && x !== title);
      /** @type {Hon.Chapter[]} */
      const chapters = [];
      for (const row of await r.select('a.chapter-row', { href: '@href', number: '@data-number', name: '.chapter-row__name', time: 'time@datetime' })) {
        const ch = /\/leer\/[^/]+\/[^/]+\/([^/?#]+)/.exec(String(row.href || ''))?.[1];
        const number = Number(row.number);
        if (ch) chapters.push({ id: ch, title: clean(row.name), number: row.number && Number.isFinite(number) ? number : undefined, posted: parseDate(row.time), language: 'es' });
      }
      chapters.reverse();
      readingOrder(chapters);
      return {
        id, title, url, kind: 'series', chapters,
        altTitle: altTitles[0],
        altTitles: altTitles.length ? altTitles : undefined,
        thumb: d.cover ? { url: resolveUrl(d.cover, url), headers: REF } : undefined,
        tags: [...new Set(tags)],
        description: clean(d.about) || undefined,
      };
    },

    async pages(req) {
      if (!req.chapter) throw host.error('site', 'Pick a chapter of this series.');
      const url = seriesUrl(req.id) + req.chapter + '/';
      const urls = (await (await get(url)).select('img[data-index]', imgFields(''))).map((i) => bestImage(i, url, 5000)).filter((u) => !!u);
      if (!urls.length) throw host.error('site', c.name + ' has no pages for this chapter.');
      return urls.map((u) => ({ url: /** @type {string} */ (u), headers: REF }));
    },

    async suggest(text) {
      const t = tagName(text);
      return (await terms()).filter((g) => g.name.includes(t)).slice(0, 20).map((g) => ({ tag: 'genre:' + g.name }));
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

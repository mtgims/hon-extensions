// @ts-check
// Mangas No Sekai: Madara with pages of its own. /manga/?genre[]=&exclude_genre[]=&status[]=&m_orderby=&paged=
// lists; /?s=&post_type=wp-manga&page= takes words too, and op=1 for all of its genres. A title's page has its newest chapters; the rest
// come by the request in the site's script, whose address and fields change.
// Based on Keiyoushi's extension (Apache-2.0) for where the chapters come from.

const MANGASNOSEKAI_REVISION = 2;

/** @param {{ file: string, id: string, name: string, site: string, languages: string[], about: string, icon?: string, rev?: number }} c @returns {Hon.Extension<number>} */
function mangasnosekai(c) {
  const SITE = c.site;
  const BARE = SITE.replace(/^https?:\/\//, '');
  const REF = { Referer: SITE + '/' };
  const seriesUrl = (/** @type {string} */ id) => SITE + '/manga/' + id + '/';
  const idOf = (/** @type {unknown} */ url) => /\/manga\/([^/?#]+)\/?$/.exec(String(url || ''))?.[1];
  const gone = () => host.error('notFound', 'Not on ' + c.name + ' (removed, or a wrong link).');
  const changed = () => host.error('site', c.name + ' changed how it lists chapters.');
  /** @param {Array<[string, string]>} list */
  const options = (list) => list.map(([value, label]) => ({ value, label }));

  /** @param {string} url @param {ExtensionHost.FetchOptions['query']} [query] @param {boolean} [ofTitle] */
  async function get(url, query, ofTitle) {
    const r = await host.fetch(url, { query, headers: REF });
    if (ofTitle && (r.status === 404 || r.status === 410)) throw gone();
    if (r.status === 429) throw host.error('limit', c.name + ' asks to slow down. Try again in a minute.');
    if (!r.ok) throw host.error('site', c.name + ' answered ' + r.status + '. The site may be down.');
    return r;
  }

  /** Its genres by name, from the list's own form. @returns {Promise<Record<string, string>>} */
  async function genres() {
    /** @type {Record<string, string> | null} */
    const kept = await host.cache.get('genres');
    if (kept) return kept;
    /** @type {Record<string, string>} */
    const list = {};
    for (const o of await (await get(SITE + '/manga/')).select('#genre_select option', { slug: '@value', name: '' })) {
      if (o.slug && o.name) list[tagName(o.name)] = String(o.slug);
    }
    if (Object.keys(list).length) await host.cache.set('genres', list, 86400);
    return list;
  }

  /** @param {string[]} tags */
  async function slugs(tags) {
    const out = [];
    for (const t of tags) {
      const slug = /^(?:genre:|tag:|[^:]*$)/.test(t) ? (await genres())[tagName(t.slice(t.indexOf(':') + 1))] : '';
      if (!slug) throw host.error('site', c.name + ' has no genre "' + t + '".');
      out.push(slug);
    }
    return out;
  }

  /** Where the site's script asks for chapters, and what it sends along. @param {string} script @returns {Promise<{ url: string, fields: Record<string, string> }>} */
  async function chapterRequest(script) {
    /** @type {{ url: string, fields: Record<string, string> } | null} */
    const kept = await host.cache.get('chapters ' + script);
    if (kept) return kept;
    const code = await (await get(script)).text();
    const m = /url:\s*'(\/wp-json\/[^']+)'(?:(?!\burl:)[\s\S])*?\bdata:\s*\{([^}]*\bmangaid\b[^}]*)\}/.exec(code);
    if (!m) throw changed();
    /** @type {Record<string, string>} */
    const fields = {};
    for (const f of m[2].matchAll(/(\w+)\s*:\s*'([^']*)'/g)) fields[f[1]] = f[2];
    const found = { url: SITE + m[1], fields };
    await host.cache.set('chapters ' + script, found, 86400);
    return found;
  }

  /** @param {unknown} link @param {unknown} name @param {unknown} more @param {unknown} date @returns {Hon.Chapter | undefined} */
  function chapter(link, name, more, date) {
    const id = /\/manga\/[^/]+\/([^/?#]+)\/?$/.exec(String(link || ''))?.[1];
    if (!id) return undefined;
    const title = [clean(name), clean(more)].filter(Boolean).join(' - ');
    return { id, title, number: chapterNumber(clean(name), id), posted: parseDate(String(date || '')), language: c.languages[0] };
  }
  // A new chapter's date is a badge's title: "28 minutos ago".
  const dateOf = (/** @type {string} */ html) => /title="([^"]*\bago)"/.exec(html)?.[1] || textOf(html);

  return {
    manifest: {
      id: c.id,
      name: c.name,
      version: '1.' + MANGASNOSEKAI_REVISION + '.' + (c.rev || 0),
      support: 'https://github.com/mtgims/hon-extensions',
      api: 1,
      requires: ['plainBrowser'],
      plainBrowser: true,
      description: c.about + ' from ' + BARE,
      icon: c.icon,
      site: SITE + '/',
      languages: c.languages,
      hosts: [BARE],
      rateLimits: [{ host: BARE, requests: 3, seconds: 1 }],
      links: [{ match: '^https?://(?:www\\.)?mangasnosekai\\.com/manga/(?!page/)([^/?#]+)', id: '$1' }],
      sorts: options([['latest', 'Latest updates'], ['views', 'Most viewed'], ['trending', 'Trending'], ['new-manga', 'Newest'], ['alphabet', 'A-Z']]).map((o) => ({ key: o.value, label: o.label })),
      filters: [
        { key: 'status', type: 'multiselect', label: 'Status', options: options([['on-going', 'Ongoing'], ['end', 'Completed'], ['on-hold', 'On hold'], ['canceled', 'Cancelled'], ['upcoming', 'Upcoming']]) },
      ],
      capabilities: ['suggest'],
    },

    async search(q, cursor) {
      const page = cursor || 1;
      const text = q.text.trim();
      /** @type {Array<unknown>} */
      const status = Array.isArray(q.filters.status) ? q.filters.status : [];
      // The list takes any of several genres, the search all of them.
      const deep = !!text || q.include.length > 1;
      const sort = q.sort && q.sort !== 'latest' ? q.sort : '';
      if (deep && q.exclude.length) throw host.error('site', c.name + ' can leave genres out of its lists, not of a search by name or by several genres.');
      if (deep && sort === 'views') throw host.error('site', c.name + ' can’t sort a search by views. Try Trending.');
      /** @type {Record<string, string | number | string[]>} */
      const p = deep ? { s: text, post_type: 'wp-manga' } : {};
      if (sort) p.m_orderby = sort;
      if (page > 1) p[deep ? 'page' : 'paged'] = page;
      if (q.include.length) p['genre[]'] = await slugs(q.include);
      if (q.include.length > 1) p.op = '1';
      if (q.exclude.length) p['exclude_genre[]'] = await slugs(q.exclude);
      if (status.length) p['status[]'] = status.map(String);
      const r = await get(SITE + (deep ? '/' : '/manga/'), p);
      /** @type {Map<string, Hon.Item>} */
      const seen = new Map();
      const row = deep ? '.c-tabs-item__content' : '.page-listing-item .badge-pos-1';
      for (const x of await r.select(row, { href: 'a[title]@href', title: 'a[title]@title', type: '.badge-custom', ...imgFields('img') })) {
        const id = idOf(x.href), title = clean(x.title);
        if (!id || !title || seen.has(id)) continue;
        const cover = bestImage(x, SITE + '/');
        seen.set(id, { id, title, url: seriesUrl(id), kind: 'series', category: clean(x.type) || undefined, thumb: cover ? { url: cover, headers: REF } : undefined });
      }
      const more = (await r.select('a.next.page-numbers')).length > 0;
      return { items: [...seen.values()], next: more && seen.size ? page + 1 : null };
    },

    async item(id) {
      const url = seriesUrl(id);
      const r = await get(url, undefined, true);
      const [d] = await r.select('html', { title: 'p.titleMangaSingle', state: 'button.titleMangaSingle', about: '#section-sinopsis section > p', script: 'script#wp-manga-js@src', ...imgFields('.thumble-container img') });
      const title = clean(d?.title);
      if (!title) throw gone();
      /** @type {string[]} */
      let altTitles = [];
      const tags = [];
      for (const row of await r.select('#section-sinopsis .row .d-flex:has(> .text-white)', { label: '.text-white', value: 'p' })) {
        const label = plain(clean(row.label)), values = clean(row.value).split(/\s*,\s*/).filter(Boolean);
        if (label === 'otros nombres:') altTitles = values.filter((x) => x !== title);
        else if (label === 'generos:') for (const v of values) tags.push('genre:' + tagName(v));
        else if (label === 'autor:') for (const v of values) tags.push('author:' + tagName(v));
        else if (label === 'artista:') for (const v of values) tags.push('artist:' + tagName(v));
      }
      if (clean(d.state)) tags.push('status:' + tagName(d.state || ''));

      /** @type {Map<string, Hon.Chapter>} */
      const found = new Map();
      const add = (/** @type {Hon.Chapter | undefined} */ ch) => { if (ch && !found.has(ch.id)) found.set(ch.id, ch); };
      const times = await r.select('.contenedor-capitulo-miniatura time');
      for (const [i, row] of (await r.select('.contenedor-capitulo-miniatura', { href: 'a.group@href', name: '.text-sm', more: '.text-sm + .text-sm' })).entries()) {
        add(chapter(row.href, row.name, row.more, dateOf(times[i]?.html || '')));
      }
      const html = await r.text();
      const count = Number(/totalPageCount\s*=\s*(\d+)/.exec(html)?.[1] || 1);
      if (count > 1) {
        const manga = /manga_id3\s*=\s*(\d+)/.exec(html)?.[1];
        if (!manga || !d.script) throw changed();
        const { url: at, fields } = await chapterRequest(resolveUrl(d.script, SITE + '/'));
        const nonce = /muslitos_rest\s*=\s*\{"nonce":"(\w+)"/.exec(html)?.[1];
        // Each answer is read as soon as it's there: Hon keeps only the last few.
        const pages = await Promise.all(Array.from({ length: count - 1 }, async (_, i) => {
          const a = await host.fetch(at, {
            method: 'POST', form: { ...fields, page: i + 2, mangaid: manga, user_id: 0 },
            headers: { Referer: url, 'X-Requested-With': 'XMLHttpRequest', ...(nonce ? { 'X-WP-Nonce': nonce } : {}) },
          });
          if (!a.ok) throw host.error('site', c.name + ' answered ' + a.status + ' for its older chapters.');
          return (await a.json()).chapters_to_display || [];
        }));
        for (const x of pages.flat()) add(chapter(x.link, x.name, x.name_extend, dateOf(String(x.date || ''))));
      }
      const chapters = [...found.values()].reverse();
      readingOrder(chapters);
      const cover = bestImage(d, SITE + '/', 5000);
      return {
        id, title, url, kind: 'series', chapters, altTitles,
        thumb: cover ? { url: cover, headers: REF } : undefined,
        tags: [...new Set(tags)],
        description: clean(d.about) || undefined,
      };
    },

    async pages(req) {
      if (!req.chapter) throw host.error('site', 'Pick a chapter of this series.');
      const r = await get(seriesUrl(req.id) + req.chapter + '/', undefined, true);
      const urls = (await r.select('img.wp-manga-chapter-img', { src: '@src', data: '@data-src' })).map((i) => bestImage(i, SITE + '/')).filter(Boolean);
      if (!urls.length) throw host.error('site', c.name + ' has no pages for this chapter.');
      return urls.map((u) => ({ url: String(u), headers: REF }));
    },

    async suggest(text) {
      const t = tagName(text);
      return Object.keys(await genres()).filter((g) => g.includes(t)).slice(0, 20).map((g) => ({ tag: 'genre:' + g }));
    },

    tests: {
      async 'the most read list has covers, and a series opens with chapters and pages'() {
        const r = await this.search(query({ sort: 'views' }), null);
        if (r.items.length < 10) throw new Error('only ' + r.items.length + ' listed');
        await opensOne(this, r.items, 'last');
      },
    },
  };
}

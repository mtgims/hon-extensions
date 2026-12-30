// @ts-check
// LectorJPG, built with SvelteKit: lists are its remote functions (/_app/remote/<file>/<function>
// with a devalue payload), /series/<name>/__data.json has the chapters, /read/<name>/<number>/__data.json the pages.

const LECTORJPG_REVISION = 1;

/** @param {{ file: string, id: string, name: string, site: string, languages: string[], about: string, icon?: string, rev?: number }} c @returns {Hon.Extension<string>} */
function lectorjpg(c) {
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
  /** The files its functions are in, by the hash SvelteKit gives each. */
  const LATEST = 'ltwph1/getLastestUpdatedSeries', SERIES = 'xkl77u/getSeries', GENRES = 'xkl77u/getGenres';
  const seriesUrl = (/** @type {string} */ id) => SITE + '/series/' + id;

  /** Values from devalue's flat list, where every value is an index into it. @param {any[]} flat */
  function unflatten(flat) {
    /** @type {Map<number, any>} */
    const done = new Map();
    /** @param {number} i @returns {any} */
    const at = (i) => {
      if (i < 0) return undefined;
      if (done.has(i)) return done.get(i);
      const v = flat[i];
      if (!v || typeof v !== 'object') return v;
      /** @type {any} */
      const out = Array.isArray(v) ? [] : {};
      done.set(i, out);
      for (const k of Object.keys(v)) out[k] = at(v[/** @type {any} */ (k)]);
      return out;
    };
    return at(0);
  }

  /** @param {Record<string, string | number | string[]>} args */
  function flatten(args) {
    /** @type {any[]} */
    const flat = [{}];
    for (const [k, v] of Object.entries(args)) {
      flat[0][k] = flat.length;
      if (Array.isArray(v)) {
        const at = flat.length;
        flat.push(v.map((_, i) => at + 1 + i), ...v);
      } else flat.push(v);
    }
    return JSON.stringify(flat);
  }

  /** @param {string} name @param {Record<string, string | number | string[]>} [args] */
  async function remote(name, args) {
    const payload = args && String(await host.crypto.encode({ utf8: flatten(args) }, 'base64url')).replace(/=+$/, '');
    const r = await (await get(SITE + '/_app/remote/' + name, payload ? { payload } : undefined)).json();
    if (r.type !== 'result') throw host.error('site', c.name + ' refused the list' + (r.error?.message ? ': ' + r.error.message : '.'));
    return unflatten(JSON.parse(r.result));
  }

  /** @param {string} path */
  async function data(path) {
    const r = await (await get(SITE + path + '/__data.json')).json();
    const node = r.nodes?.[r.nodes.length - 1];
    if (!node?.data) throw gone();
    return unflatten(node.data);
  }

  /** @param {any} s @returns {Hon.Item} */
  const card = (s) => ({ id: s.slug, title: clean(s.name), url: seriesUrl(s.slug), kind: 'series', thumb: s.cover_url ? { url: s.cover_url, headers: REF } : undefined });

  /** @returns {Promise<Array<{ name: string, slug: string }>>} */
  async function genres() {
    /** @type {Array<{ name: string, slug: string }> | null} */
    const kept = await host.cache.get('genres');
    if (kept) return kept;
    const list = (await remote(GENRES)).map((/** @type {any} */ g) => ({ name: clean(g.name), slug: g.slug }));
    await host.cache.set('genres', list, 86400);
    return list;
  }

  return {
    manifest: {
      id: c.id,
      name: c.name,
      version: '1.' + LECTORJPG_REVISION + '.' + (c.rev || 0),
      support: 'https://github.com/mtgims/hon-extensions',
      api: 1,
      description: c.about + ' from ' + BARE,
      icon: c.icon,
      site: SITE + '/',
      languages: c.languages,
      hosts: [BARE],
      rateLimits: [{ host: BARE, requests: 2, seconds: 1 }],
      links: [{ match: '^https?://(?:www\\.)?visorjpg\\.lat/(?:series|read)/([^/?#]+)', id: '$1' }],
      feeds: [
        { key: 'latest', label: 'Latest updates' },
        { key: 'new', label: 'Recently added' },
      ],
      capabilities: ['suggest'],
    },

    async search(q, cursor) {
      const text = q.text.trim();
      /** @type {Record<string, string | number | string[]>} */
      const args = {};
      if (cursor) args.cursor = cursor;
      let name = LATEST;
      if (q.feed !== 'latest') {
        name = SERIES;
        args.perPage = 28;
        if (text) args.name = text;
        const slugs = [];
        for (const t of q.include) {
          const g = /^(?:genre:|tag:|[^:]*$)/.test(t) && (await genres()).find((x) => tagName(x.name) === tagName(t.slice(t.indexOf(':') + 1)));
          if (!g) throw host.error('site', c.name + ' has no genre "' + t + '".');
          slugs.push(g.slug);
        }
        if (slugs.length) args.genres = slugs;
      }
      const r = await remote(name, args);
      return { items: r.data.map(card), next: r.next_cursor || null };
    },

    async item(id) {
      const { serie: s } = await data('/series/' + id);
      if (!s) throw gone();
      const tags = (s.genres || []).map((/** @type {any} */ g) => 'genre:' + tagName(g.name));
      if (s.type) tags.push('type:' + tagName(s.type));
      if (s.status) tags.push('status:' + tagName(s.status));
      /** @type {Hon.Chapter[]} */
      const chapters = [];
      const seasons = [...(s.seasons || [])].sort((a, b) => a.number - b.number);
      for (const season of seasons) {
        for (const ch of [...season.chapters].sort((a, b) => a.number - b.number)) {
          const name = 'Capítulo ' + ch.number + (ch.name ? ': ' + clean(ch.name) : '');
          chapters.push({ id: String(ch.id), title: seasons.length > 1 ? 'Temporada ' + season.number + ', ' + name.toLowerCase() : name, number: Number(ch.number), posted: parseDate(ch.published_at || ch.created_at), language: 'es' });
        }
      }
      return { ...card(s), tags, description: textOf(s.description) || undefined, chapters };
    },

    async pages(req) {
      if (!req.chapter) throw host.error('site', 'Pick a chapter of this series.');
      const urls = (await data('/read/' + req.id + '/' + req.chapter)).currentChapter?.images || [];
      if (!urls.length) throw host.error('site', c.name + ' has no pages for this chapter.');
      return urls.map((/** @type {string} */ url) => ({ url, headers: REF }));
    },

    async suggest(text) {
      const t = tagName(text);
      return (await genres()).filter((g) => tagName(g.name).includes(t)).slice(0, 20).map((g) => ({ tag: 'genre:' + tagName(g.name) }));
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

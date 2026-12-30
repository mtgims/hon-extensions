// @ts-check
// M440.in, on the MMRCMS reader: /lasted?p= (JSON), /search?q= (JSON) and /manga/<slug>, whose
// chapter list is encrypted in the page with a key that only the site's own script knows. The full
// list (/filterList) and its genres (/manga-list) ask for a browser check.
// How the full list is asked and laid out: from Keiyoushi's MMRCMS theme
// (https://github.com/keiyoushi/extensions-source, Apache License 2.0).

const M440_REVISION = 1;

/** @param {{ file: string, id: string, name: string, site: string, languages: string[], about: string, icon?: string, rev?: number }} c @returns {Hon.Extension<number>} */
function m440(c) {
  const SITE = c.site;
  const BARE = SITE.replace(/^https?:\/\/(?:www\.)?/, '');
  const REF = { Referer: SITE + '/' };
  const gone = () => host.error('notFound', 'Not on ' + c.name + ' (removed, or a wrong link).');
  const seriesUrl = (/** @type {string} */ id) => SITE + '/manga/' + id;
  const cover = (/** @type {string} */ id) => ({ url: SITE + '/uploads/manga/' + id + '/cover/cover_250x350.jpg', headers: REF });
  /** What the page's script leaves once it has decrypted its list, and the key it used. */
  const LIST_JS = `(() => {
    if (typeof jschaptertemp === 'undefined' || !Array.isArray(jschaptertemp)) return null;
    return { key: typeof Gmacks === 'string' ? Gmacks : null, list: jschaptertemp };
  })()`;

  /** @param {string} path @param {ExtensionHost.FetchOptions['query']} [q] */
  async function get(path, q) {
    const r = await host.fetch(SITE + path, { query: q, headers: REF });
    if (r.status === 404) throw gone();
    if (r.status === 429) throw host.error('limit', c.name + ' asks to slow down. Try again in a minute.');
    if (!r.ok) throw host.error('site', c.name + ' answered ' + r.status + '.');
    return r;
  }

  /** The value of `const name = …;` in a page's script. @param {string} html @param {string} name @returns {any} */
  function constant(html, name) {
    const m = new RegExp('\\b' + name + '\\s*=\\s*([{"].*[}"]);?[ \\t\\r]*$', 'm').exec(html);
    try {
      return m ? JSON.parse(m[1]) : null;
    } catch {
      return null;
    }
  }

  /** @param {{ ct: string, iv: string, s: string }} sealed as CryptoJS writes it @param {string} key @returns {Promise<any[] | null>} */
  async function open(sealed, key) {
    try {
      const body = await host.crypto.encode({ base64: sealed.ct }, 'hex');
      const said = JSON.parse(await host.crypto.decrypt({ passphrase: key, data: { hex: '53616c7465645f5f' + sealed.s + body } }));
      const list = typeof said === 'string' ? JSON.parse(said) : said;
      return Array.isArray(list) ? list : null;
    } catch {
      return null;
    }
  }

  /** @param {string} id @param {string} html @returns {Promise<any[]>} */
  async function chaptersOf(id, html) {
    const sealed = constant(html, 'UsaPoncho');
    const parts = typeof sealed === 'string' ? JSON.parse(sealed) : sealed;
    const key = await host.storage.get('key');
    const list = parts?.ct && key ? await open(parts, String(key)) : null;
    if (list) return list;
    const run = /** @type {any} */ (await host.browser.run({ url: seriesUrl(id), expression: LIST_JS, timeout: 25000 }));
    if (!run) throw host.error('site', c.name + "'s page didn't give its chapters. Try again.");
    if (run.key) await host.storage.set('key', run.key);
    return run.list;
  }

  /** Its genres and the numbers its list wants for them. @returns {Promise<Array<{ cat: string, name: string }>>} */
  async function genres() {
    const kept = await host.cache.get('genres');
    if (kept) return /** @type {any} */ (kept);
    const list = (await (await get('/manga-list')).select('a.category', { href: '@href', name: '' })).map((a) => ({ cat: /[?&]cat=(\d+)/.exec(String(a.href))?.[1] || '', name: clean(a.name) })).filter((g) => g.cat && g.name);
    if (list.length) await host.cache.set('genres', list, 7 * 86400);
    return list;
  }

  return {
    manifest: {
      id: c.id,
      name: c.name,
      version: '1.' + M440_REVISION + '.' + (c.rev || 0),
      support: 'https://github.com/mtgims/hon-extensions',
      api: 1,
      description: c.about + ' from ' + BARE,
      icon: c.icon,
      site: SITE + '/',
      languages: c.languages,
      hosts: [BARE],
      rateLimits: [{ host: BARE, requests: 2, seconds: 1 }],
      images: [{ host: BARE, headers: REF }],
      links: [{ match: '^https?://(?:www\\.)?m440\\.in/manga/([^/?#]+)', id: '$1' }],
      sorts: [{ key: 'latest', label: 'Latest' }, { key: 'views', label: 'Most read' }, { key: 'name', label: 'Name' }],
      feeds: [{ key: 'latest', label: 'Latest updates' }, { key: 'views', label: 'Most read' }],
      capabilities: ['suggest'],
    },

    async search(q, cursor) {
      const text = q.text.trim();
      if (text) {
        if (q.include.length) throw host.error('site', c.name + ' searches by name or by genre, not both.');
        if (text.length < 3) throw host.error('site', c.name + ' needs three letters or more.');
        const found = await (await get('/search', { q: text })).json();
        /** @type {Hon.Item[]} */
        const items = (Array.isArray(found) ? found : []).map((m) => ({ id: m.data, title: textOf(m.value), url: seriesUrl(m.data), kind: 'series', thumb: cover(m.data) }));
        return { items, next: null };
      }
      const page = cursor || 1;
      const sort = q.feed || q.sort || 'latest';
      if (sort !== 'latest' || q.include.length) {
        if (q.include.length > 1) throw host.error('site', c.name + ' searches one genre at a time.');
        /** @type {Record<string, string | number>} */
        const p = { page, sortBy: sort === 'name' ? 'name' : 'views', asc: String(sort === 'name') };
        if (q.include.length) {
          const wanted = plain(q.include[0].replace(/^genre:/, ''));
          const g = (await genres()).find((x) => plain(x.name) === wanted);
          if (!g) throw host.error('site', c.name + ' has no genre "' + q.include[0] + '".');
          p.cat = g.cat;
        }
        const r = await get('/filterList', p);
        /** @type {Hon.Item[]} */
        const items = [];
        for (const m of await r.select('div.media', { href: '.media-heading a, .manga-heading a@href', title: '.media-heading a, .manga-heading a' })) {
          const id = /\/manga\/([^/?#]+)/.exec(String(m.href || ''))?.[1];
          if (id) items.push({ id, title: clean(m.title), url: seriesUrl(id), kind: 'series', thumb: cover(id) });
        }
        return { items, next: items.length && (await r.select('.pagination a[rel="next"]')).length ? page + 1 : null };
      }
      const d = await (await get('/lasted', { p: page })).json();
      /** @type {Map<string, Hon.Item>} */
      const seen = new Map();
      for (const m of d.data || []) {
        const id = String(m.manga_slug || '');
        if (id && !seen.has(id)) seen.set(id, { id, title: textOf(m.manga_name), url: seriesUrl(id), kind: 'series', thumb: cover(id) });
      }
      return { items: [...seen.values()], next: page < Number(d.totalPages) && seen.size ? page + 1 : null };
    },

    async item(id) {
      const html = await (await get('/manga/' + id)).text();
      const m = constant(html, 'jsmangas');
      if (!m?.slug) throw gone();
      const title = textOf(m.name);
      const [about] = m.summary ? await host.select('<main>' + m.summary + '</main>', 'main', { text: '' }) : [];
      const altTitles = textOf(m.otherNames || '').split(/\s*[,;]\s*/).filter((x) => x && x !== title);
      const tags = (m.categories || []).map((/** @type {any} */ g) => 'genre:' + tagName(g.name));
      for (const g of m.tags || []) if (!tags.includes('genre:' + tagName(g.name))) tags.push('tag:' + tagName(g.name));
      if (m.type?.label) tags.push('type:' + tagName(m.type.label));
      if (m.status?.label) tags.push('status:' + tagName(m.status.label));
      for (const [ns, names] of [['author', m.author], ['artist', m.artist]]) for (const name of textOf(names || '').split(/\s*[,;]\s*/)) if (name) tags.push(ns + ':' + tagName(name));
      /** @type {Hon.Chapter[]} */
      const chapters = (await chaptersOf(id, html)).map((ch) => {
        const number = Number(ch.number);
        const name = textOf(ch.name || '');
        const plainName = 'Capítulo ' + ch.number;
        return { id: String(ch.slug), title: !name || name === String(ch.number) || plain(name) === plain(plainName) ? plainName : plainName + ': ' + name, number: Number.isFinite(number) ? number : undefined, posted: parseDate(ch.created_at), language: 'es' };
      });
      if (chapters.length > 1 && (chapters[0].number ?? 0) > (chapters[chapters.length - 1].number ?? 0)) chapters.reverse();
      readingOrder(chapters);
      return {
        id, title, url: seriesUrl(id), kind: 'series', chapters,
        altTitle: altTitles[0],
        altTitles: altTitles.length ? altTitles : undefined,
        thumb: cover(id),
        tags,
        description: clean(about?.text) || undefined,
      };
    },

    async pages(req) {
      if (!req.chapter) throw host.error('site', 'Pick a chapter of this series.');
      const r = await get('/manga/' + req.id + '/' + req.chapter);
      const urls = (await r.select('#all img', { src: '@data-src' })).map((i) => clean(i.src)).filter(Boolean);
      if (!urls.length) throw host.error('site', c.name + ' has no pages for this chapter.');
      return urls.map((u) => ({ url: resolveUrl(u, SITE + '/'), headers: REF }));
    },

    async suggest(text) {
      const t = plain(text);
      return (await genres()).filter((g) => plain(g.name).includes(t)).slice(0, 20).map((g) => ({ tag: 'genre:' + tagName(g.name) }));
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

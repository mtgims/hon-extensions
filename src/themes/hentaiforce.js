// @ts-check
// HentaiForce (hentaiforce.net), from its HTML pages: galleries at /page/N, by tag, artist, parody,
// character, language or category at /<kind>/<slug>[/popular], text search at /search; a gallery's
// pages are base64 JSON in its reader. Built with what Keiyoushi's HentaiForce extension for Mihon
// (src/en/hentaiforce) learned about the site.

// Raised when this file changes in a way users should get: the version is
// 1.<HENTAIFORCE_REVISION>.<its own rev>.
const HENTAIFORCE_REVISION = 1;

/**
 * @typedef {object} HentaiForceSite
 * @property {string} file
 * @property {string} id
 * @property {string} name
 * @property {string} site  https://host, no trailing slash
 * @property {string[]} languages
 * @property {boolean} [adult]  everything on the site is
 * @property {number} [rev]
 * @property {string} [icon]
 */

/** @param {HentaiForceSite} c @returns {Hon.Extension<number>} */
function hentaiforce(c) {
  const SITE = c.site.replace(/\/+$/, '');
  const BARE = SITE.replace(/^https?:\/\//, '').replace(/^www\./, '');
  const REF = { Referer: SITE + '/' };
  const FIELDS = /** @type {Record<string, string>} */ ({ Parodies: 'parody', Characters: 'character', Tags: 'tag', Artists: 'artist', Groups: 'group', Languages: 'language', Category: 'category' });
  const PATHS = ['tag', 'artist', 'parody', 'character', 'language', 'category'];

  /** @param {string} url */
  async function get(url) {
    const r = await host.fetch(url, { headers: REF });
    if (r.status === 404) throw host.error('notFound', 'Not on ' + c.name + ' (removed, or a wrong link).');
    if (r.status === 429) throw host.error('limit', c.name + ' asks to slow down. Try again in a minute.');
    if (!r.ok) throw host.error('site', c.name + ' answered ' + r.status + '.');
    return r;
  }

  /** @param {string | null | undefined} src */
  const thumb = (src) => (src ? { url: String(src).replace('-thumb.', '-cover.'), headers: REF } : undefined);

  /** @param {string} url @param {number} page */
  async function list(url, page) {
    const r = await get(url);
    const rows = await r.select('.listing-galleries-container .gallery', { href: '.gallery-name a@href', title: '.gallery-name a', src: '.gallery-thumb img@data-src', cat: '.gallery-type a' });
    /** @type {Hon.Item[]} */
    const items = [];
    for (const row of rows) {
      const id = /\/view\/(\d+)/.exec(String(row.href || ''))?.[1];
      if (id) items.push({ id, title: clean(row.title), url: SITE + '/view/' + id, kind: 'gallery', category: clean(row.cat) || undefined, thumb: thumb(row.src) });
    }
    return { items, next: (await r.select('.pagination a[rel=next]')).length ? page + 1 : null };
  }

  /** @param {string} id @returns {Promise<string[]>} */
  async function reader(id) {
    const key = 'pages:' + id;
    /** @type {any} */
    const kept = await host.cache.get(key);
    if (kept) return kept;
    const html = await (await get(SITE + '/view/' + id + '/1')).text();
    const b64 = /readerPages\s*=\s*JSON\.parse\(atob\("([^"]+)"/.exec(html)?.[1];
    if (!b64) return [];
    const d = JSON.parse(await host.crypto.encode({ base64: b64 }, 'utf8'));
    /** @type {string[]} */
    const urls = Object.keys(d.pages || {}).sort((a, b) => Number(a) - Number(b)).map((k) => String(d.baseUriImg).replace('%c', d.pages[k].l || '').replace('%s', d.pages[k].f));
    if (urls.length) await host.cache.set(key, urls, 600);
    return urls;
  }

  const rev = c.rev || 0;

  return {
    manifest: {
      id: c.id,
      name: c.name,
      version: '1.' + HENTAIFORCE_REVISION + '.' + rev,
      support: 'https://github.com/mtgims/hon-extensions',
      api: 1,
      description: 'Hentai doujinshi, manga and CG sets from ' + BARE,
      icon: c.icon,
      site: SITE + '/',
      languages: c.languages,
      ...(c.adult ? { adult: true } : {}),
      hosts: [BARE],
      rateLimits: [{ host: BARE, requests: 2, seconds: 1 }],
      links: [{ match: '^https?://(?:www\\.)?' + BARE.replace(/\./g, '\\.') + '/view/(\\d+)', id: '$1' }],
      sorts: [
        { key: '', label: 'Newest' },
        { key: 'popular', label: 'Popular' },
      ],
      feeds: [
        { key: 'latest', label: 'Latest' },
        { key: 'popular', label: 'Popular' },
      ],
      filters: [
        {
          key: 'language', type: 'select', label: 'Language', default: '', help: 'Popular needs one; without it, English',
          options: [['', 'Any'], ['english', 'English'], ['japanese', 'Japanese'], ['chinese', 'Chinese']].map(([value, label]) => ({ value, label })),
        },
      ],
    },

    async search(q, cursor) {
      const page = cursor || 1;
      const text = q.text.trim();
      const popular = q.feed === 'popular' || q.sort === 'popular';
      const suffix = page > 1 ? '?page=' + page : '';
      if (q.include.length > 1 || (text && q.include.length)) throw host.error('site', c.name + ' searches by text or by one tag at a time.');
      if (text) return list(SITE + '/search?q=' + encodeURIComponent(text) + (popular ? '&sort=popular' : '') + (page > 1 ? '&page=' + page : ''), page);
      if (q.include.length) {
        const t = q.include[0], at = t.indexOf(':'), ns = at < 0 ? 'tag' : t.slice(0, at), name = at < 0 ? t : t.slice(at + 1);
        if (!PATHS.includes(ns)) throw host.error('site', c.name + ' lists by tag, artist, parody, character, language or category, not "' + t + '".');
        return list(SITE + '/' + ns + '/' + slugify(name) + (popular ? '/popular' : '') + suffix, page);
      }
      const lang = String(q.filters.language || '') || (popular ? 'english' : '');
      if (lang) return list(SITE + '/language/' + lang + (popular ? '/popular' : '') + suffix, page);
      return list(SITE + '/page/' + page, page);
    },

    async item(id) {
      const url = SITE + '/view/' + id;
      const r = await get(url);
      const [d] = await r.select('html', { title: '#gallery-main-info h1', cover: '#gallery-main-cover img@data-src' });
      const title = clean(d?.title);
      if (!title) throw host.error('notFound', 'Not on ' + c.name + ' (removed, or a wrong link).');
      const tags = [];
      let pages = 0, category;
      for (const row of await r.select('#gallery-main-info .tag-container')) {
        const html = String(row.html || '');
        const label = /^\s*([A-Za-z]+):/.exec(textOf(html))?.[1] || '';
        const ns = FIELDS[label];
        if (ns) {
          for (const a of await host.select(html, 'a.tag-btn')) {
            const name = clean(String(a.html || '').replace(/<span[\s\S]*?<\/span>/g, '').replace(/<[^>]+>/g, ''));
            if (name) tags.push(ns + ':' + tagName(name));
            if (ns === 'category' && name) category = name;
          }
        } else if (label === 'Pages') pages = Number(/\d+/.exec(textOf(html))?.[0]) || 0;
      }
      if (!pages) pages = (await reader(id)).length;
      return { id, title, thumb: thumb(d?.cover), url, kind: 'gallery', pages: pages || undefined, category, tags: [...new Set(tags)] };
    },

    async pages(req) {
      const urls = await reader(req.id);
      if (!urls.length) throw host.error('site', c.name + ' has no pages for this gallery.');
      return urls.map((u) => ({ url: u, headers: { Referer: SITE + '/view/' + req.id + '/1' } }));
    },

    tests: {
      async 'the latest list has covers, and a gallery opens with pages'() {
        const r = await this.search(query({ feed: 'latest' }), null);
        if (r.items.length < 10) throw new Error('only ' + r.items.length + ' listed');
        const item = await this.item(r.items[0].id);
        if (!item.pages) throw new Error('no page count');
        if (!(await this.pages({ id: item.id, chapter: null, index: 0, attempt: 0, original: false })).length) throw new Error('no pages');
      },
    },
  };
}

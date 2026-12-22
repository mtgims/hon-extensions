// @ts-check
// The MangaHub family: one GraphQL API (<site>/graphql) serving several catalogues, each site
// showing one (x: m01, mf01…). Each site is a line in mangahub.sites.json. Built with what
// Keiyoushi's MangaHub theme for Mihon (lib-multisrc/mangahub) learned: the access key, the
// queries and how page lists are encrypted.

// Raised when this file changes in a way users should get: every site's version is
// 1.<MANGAHUB_REVISION>.<its own rev>.
const MANGAHUB_REVISION = 2;

/**
 * @typedef {object} MangaHubSite
 * @property {string} file
 * @property {string} id
 * @property {string} name
 * @property {string} site  https://host, no trailing slash
 * @property {string} source  the catalogue: m01, mf01, mh01…
 * @property {string[]} languages
 * @property {number} [rev]
 * @property {string} [icon]  a file in icons/, built in by tool/themes.py
 */

/** @param {MangaHubSite} c @returns {Hon.Extension<number>} */
function mangahub(c) {
  const SITE = c.site.replace(/\/+$/, '');
  const BARE = SITE.replace(/^https?:\/\//, '').replace(/^www\./, '');
  const IMG = 'https://imgx.mghcdn.com/';
  const THUMB = 'https://thumb.mghcdn.com/';
  const PER_PAGE = 30;
  const REF = { Referer: SITE + '/' };
  const seriesUrl = (/** @type {string} */ id) => SITE + '/manga/' + id;

  /** The site's access key, kept in its mhub_access cookie; any random one works to start. */
  async function accessKey(fresh = false) {
    const jar = await host.cookies.get(SITE + '/');
    if (jar.mhub_access && !fresh) return jar.mhub_access;
    const key = await host.crypto.random(16, 'hex');
    await host.cookies.set(SITE + '/', { name: 'mhub_access', value: key, maxAge: 86400 * 30 });
    return key;
  }

  /** @param {string} q @param {string} [refresh] a page that hands out a new key @param {number} [timeout] */
  async function gql(q, refresh, timeout) {
    for (let attempt = 0; attempt < 3; attempt++) {
      const key = await accessKey(attempt === 2);
      // The API refuses a query without the site as its Origin (403 from the server itself).
      const r = await host.fetch(SITE + '/graphql', { method: 'POST', json: { query: q }, timeout, headers: { ...REF, Origin: SITE, Accept: 'application/json', 'x-mhub-access': key } });
      if (r.status === 429) throw host.error('limit', c.name + ' asks to slow down. Try again in a minute.');
      if (!r.ok) throw host.error('site', c.name + ' answered ' + r.status + '.');
      const d = await r.json();
      const err = (d.errors || []).map((/** @type {any} */ e) => String(e.message)).join('; ');
      if (!err) return d.data;
      if (!/rate\s*limit|api\s*key|encryption/i.test(err)) throw host.error('site', c.name + ': ' + err);
      if (attempt === 0) {
        // The site sets a new key on a chapter page.
        await host.fetch((refresh || SITE + '/chapter/martial-peak/chapter-' + (1000 + Math.floor(Math.random() * 2000))) + '?reloadKey=1', { headers: REF, redirect: 'manual' });
      }
    }
    throw host.error('site', c.name + ' refused its access key. Try again in a minute.');
  }

  /** @param {string} s */
  const str = (s) => JSON.stringify(String(s));

  /** @returns {Promise<Array<{ title: string, slug: string }>>} */
  async function genres() {
    /** @type {Array<{ title: string, slug: string }> | null} */
    const kept = await host.cache.get('genres');
    if (kept) return kept;
    // A slow query on the shared server.
    const d = await gql('{ genres { title, slug, group } }', undefined, 60000);
    const list = (d.genres || []).map((/** @type {any} */ g) => ({ title: String(g.title), slug: String(g.slug) }));
    await host.cache.set('genres', list, 86400);
    return list;
  }

  /** "enc:v1:<keyId>:<iv>:<tag>:<data>", AES-GCM with a key from /api/chapter-crypto. @param {string} pages */
  async function decrypt(pages) {
    const [, , keyId, iv, tag, data] = pages.split(':');
    const r = await host.fetch(SITE + '/api/chapter-crypto', { headers: { ...REF, Accept: 'application/json', 'x-mhub-access': await accessKey() } });
    if (!r.ok) throw host.error('site', c.name + ' answered ' + r.status + ' for its page key.');
    const k = await r.json();
    const key = k.keys?.[keyId] || ((k.keyId == null || k.keyId === keyId) ? k.key : null);
    if (!key) throw host.error('site', c.name + ' sent no key for these pages. Try again in a minute.');
    /** @param {string} s */
    const b64 = (s) => ({ base64: s.replace(/-/g, '+').replace(/_/g, '/') + '==='.slice((s.length + 3) % 4) });
    return host.crypto.decrypt({ algorithm: 'aes-gcm', key: b64(key), iv: b64(iv), tag: b64(tag), data: b64(data), output: 'utf8' });
  }

  const rev = c.rev || 0;

  return {
    manifest: {
      id: c.id,
      name: c.name,
      version: '1.' + MANGAHUB_REVISION + '.' + rev,
      support: 'https://github.com/mtgims/hon-extensions',
      api: 1,
      description: 'Manga, manhwa and manhua from ' + BARE,
      icon: c.icon,
      site: SITE + '/',
      languages: c.languages,
      hosts: [BARE, 'mghcdn.com'],
      rateLimits: [{ host: BARE, requests: 2, seconds: 1 }],
      links: [{ match: '^https?://(?:www\\.)?' + BARE.replace(/\./g, '\\.') + '/(?:manga|chapter)/([^/?#]+)', id: '$1' }],
      sorts: [
        { key: 'POPULAR', label: 'Popular' },
        { key: 'LATEST', label: 'Latest update' },
        { key: 'ALPHABET', label: 'A–Z' },
        { key: 'COMPLETED', label: 'Completed' },
      ],
      feeds: [
        { key: 'latest', label: 'Latest updates' },
        { key: 'popular', label: 'Popular' },
      ],
      capabilities: ['suggest'],
    },

    async search(q, cursor) {
      const page = cursor || 1;
      const mod = q.feed === 'latest' ? 'LATEST' : q.feed === 'popular' ? 'POPULAR' : q.sort || 'POPULAR';
      let genre = 'all';
      if (q.include.length > 1) throw host.error('site', c.name + ' searches one genre at a time.');
      for (const t of q.include) {
        const at = t.indexOf(':'), ns = at < 0 ? 'genre' : t.slice(0, at), name = tagName(at < 0 ? t : t.slice(at + 1));
        if (ns !== 'genre' && ns !== 'tag') throw host.error('site', c.name + ' searches by genre only, not "' + t + '".');
        genre = (await genres()).find((g) => tagName(g.title) === name)?.slug || slugify(name);
      }
      const d = await gql(`{ search(x: ${c.source}, q: ${str(q.text.trim())}, genre: ${str(genre)}, mod: ${mod}, offset: ${(page - 1) * PER_PAGE}) { rows { title, slug, image } } }`);
      const rows = d.search?.rows || [];
      return {
        items: rows.map((/** @type {any} */ m) => ({
          id: String(m.slug), title: clean(m.title), url: seriesUrl(m.slug), kind: 'series',
          thumb: m.image ? { url: THUMB + m.image, headers: REF } : undefined,
        })),
        next: rows.length >= PER_PAGE ? page + 1 : null,
      };
    },

    async item(id) {
      const d = await gql(`{ manga(x: ${c.source}, slug: ${str(id)}) { title, slug, status, image, author, artist, genres, description, alternativeTitle, chapters { number, title, date } } }`, seriesUrl(id));
      const m = d.manga;
      if (!m?.title) throw host.error('notFound', 'Not on ' + c.name + ' (removed, or a wrong link).');
      const tags = [];
      for (const g of String(m.genres || '').split(',').map((x) => x.trim()).filter(Boolean)) tags.push('genre:' + tagName(g));
      for (const a of String(m.author || '').split(/\s*[,;]\s*/).filter(Boolean)) tags.push('author:' + tagName(a));
      for (const a of String(m.artist || '').split(/\s*[,;]\s*/).filter(Boolean)) tags.push('artist:' + tagName(a));
      if (m.status) tags.push('status:' + tagName(m.status));
      const alts = String(m.alternativeTitle || '').split(';').map((x) => x.trim()).filter(Boolean);
      /** @type {Hon.Chapter[]} */
      const chapters = (m.chapters || []).map((/** @type {any} */ ch) => {
        const n = Number(ch.number);
        const title = clean(ch.title);
        return {
          id: String(ch.number),
          title: title && !title.includes(String(n)) ? title : '',
          number: Number.isFinite(n) ? n : undefined,
          posted: ch.date ? String(ch.date).slice(0, 10) : undefined,
          language: 'en',
        };
      });
      chapters.sort((a, b) => (a.number ?? 0) - (b.number ?? 0));
      return {
        id,
        title: clean(m.title),
        altTitle: alts[0],
        altTitles: alts,
        thumb: m.image ? { url: THUMB + m.image, headers: REF } : undefined,
        url: seriesUrl(id),
        kind: 'series',
        tags: [...new Set(tags)],
        description: [clean(m.description), alts.length ? 'Also known as: ' + alts.join(' · ') : ''].filter(Boolean).join('\n\n') || undefined,
        chapters,
      };
    },

    async pages(req) {
      if (!req.chapter) throw host.error('site', 'Pick a chapter of this series.');
      const d = await gql(`{ chapter(x: ${c.source}, slug: ${str(req.id)}, number: ${Number(req.chapter)}) { pages, mangaID, number } }`, SITE + '/chapter/' + req.id + '/chapter-' + req.chapter);
      let pages = String(d.chapter?.pages || '');
      if (pages.startsWith('enc:v1')) pages = await decrypt(pages);
      if (!pages) throw host.error('site', c.name + ' has no pages for this chapter.');
      const j = JSON.parse(pages);
      /** @type {string[]} */
      const paths = Array.isArray(j) ? j.map(String) : j.i ? j.i.map((/** @type {any} */ x) => String(j.p || '') + x) : Object.values(j).map(String);
      if (!paths.length) throw host.error('site', c.name + ' has no pages for this chapter.');
      return paths.map((p) => ({ url: /^https?:\/\//.test(p) ? p : IMG + p.replace(/^\//, ''), headers: REF }));
    },

    async suggest(text) {
      const t = tagName(text);
      return (await genres()).filter((g) => tagName(g.title).includes(t)).slice(0, 20).map((g) => ({ tag: 'genre:' + tagName(g.title) }));
    },

    tests: {
      async 'the latest list has covers, and a series opens with chapters and pages'() {
        const r = await this.search(query({ feed: 'latest' }), null);
        if (r.items.length < 10) throw new Error('only ' + r.items.length + ' listed');
        const item = await this.item(r.items[0].id);
        const ch = item.chapters || [];
        if (!ch.length) throw new Error('no chapters');
        if (!(await this.pages({ id: item.id, chapter: ch[ch.length - 1].id })).length) throw new Error('no pages');
      },
    },
  };
}

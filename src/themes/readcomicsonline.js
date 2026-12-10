// @ts-check
// ReadComicsOnline (readcomicsonline.lol), a Next.js site: the whole catalogue is in /comics'
// flight data (filtered here), latest from /api/comics/browse, a comic's issues and an issue's
// pages in their pages' flight data. Built with what Keiyoushi's ReadComicsOnline.lol extension
// for Mihon (src/en/readcomicsonlinelol) learned about the site.

// Raised when this file changes in a way users should get: the version is
// 1.<READCOMICSONLINE_REVISION>.<its own rev>.
const READCOMICSONLINE_REVISION = 0;

/**
 * @typedef {object} ReadComicsOnlineSite
 * @property {string} file
 * @property {string} id
 * @property {string} name
 * @property {string} site  https://host, no trailing slash
 * @property {string[]} languages
 * @property {number} [rev]
 * @property {string} [icon]
 */

/** @param {ReadComicsOnlineSite} c @returns {Hon.Extension<number>} */
function readcomicsonline(c) {
  const SITE = c.site.replace(/\/+$/, '');
  const BARE = SITE.replace(/^https?:\/\//, '').replace(/^www\./, '');
  const REF = { Referer: SITE + '/' };
  const PER_PAGE = 30;
  const comicUrl = (/** @type {string} */ id) => SITE + '/comic/' + id;

  /** @param {string} url @param {ExtensionHost.FetchOptions['query']} [query] */
  async function get(url, query) {
    const r = await host.fetch(url, { query, headers: REF });
    if (r.status === 404) throw host.error('notFound', 'Not on ' + c.name + ' (removed, or a wrong link).');
    if (r.status === 429) throw host.error('limit', c.name + ' asks to slow down. Try again in a minute.');
    if (!r.ok) throw host.error('site', c.name + ' answered ' + r.status + '.');
    return r;
  }

  /** The page's Next.js flight data as one text. @param {string} html */
  function flight(html) {
    let out = '';
    for (const m of html.matchAll(/self\.__next_f\.push\(\[1,("(?:[^"\\]|\\.)*")\]\)/g)) {
      try { out += JSON.parse(m[1]); } catch { /* a broken chunk: skip it */ }
    }
    return out;
  }

  /** The JSON array or object that starts at `from` in a text. @param {string} text @param {number} from */
  function jsonFrom(text, from) {
    const open = text[from], close = open === '[' ? ']' : open === '{' ? '}' : '';
    if (!close) return undefined;
    let depth = 0, inString = false;
    for (let i = from; i < text.length; i++) {
      const ch = text[i];
      if (inString) {
        if (ch === '\\') i++;
        else if (ch === '"') inString = false;
      } else if (ch === '"') inString = true;
      else if (ch === open) depth++;
      else if (ch === close && --depth === 0) {
        try { return JSON.parse(text.slice(from, i + 1)); } catch { return undefined; }
      }
    }
    return undefined;
  }

  /** The list after `"key":[{` in a page's flight data. @param {string} html @param {string} key @returns {any[]} */
  function listIn(html, key) {
    const t = flight(html);
    const at = t.indexOf('"' + key + '":[{');
    const v = at < 0 ? undefined : jsonFrom(t, at + key.length + 3);
    return Array.isArray(v) ? v : [];
  }

  /** @returns {Promise<any[]>} */
  async function catalogue() {
    /** @type {any} */
    const kept = await host.cache.get('catalogue');
    if (kept) return kept;
    const all = listIn(await (await get(SITE + '/comics')).text(), 'comics');
    if (all.length) await host.cache.set('catalogue', all, 1800);
    return all;
  }

  /** @param {any} m @returns {Hon.Item} */
  const card = (m) => ({ id: String(m.slug), title: clean(m.title), url: comicUrl(m.slug), kind: 'series', thumb: m.cover ? { url: String(m.cover), headers: REF } : undefined });
  /** @param {any} m */
  const genresOf = (m) => String(m.genres || '').split(/\s*,\s*/).filter(Boolean).map(tagName);
  const rev = c.rev || 0;

  return {
    manifest: {
      id: c.id,
      name: c.name,
      version: '1.' + READCOMICSONLINE_REVISION + '.' + rev,
      support: 'https://github.com/mtgims/hon-extensions',
      api: 1,
      description: 'Western comics in English from ' + BARE,
      icon: c.icon,
      site: SITE + '/',
      languages: c.languages,
      hosts: [BARE],
      rateLimits: [{ host: BARE, requests: 2, seconds: 1, path: '^/(?!pages/|covers/)' }],
      links: [{ match: '^https?://(?:www\\.)?' + BARE.replace(/\./g, '\\.') + '/comic/([^/?#]+)', id: '$1' }],
      sorts: [
        { key: 'popular', label: 'Popular' },
        { key: 'updated', label: 'Latest update' },
        { key: 'az', label: 'A–Z' },
        { key: 'issues', label: 'Most issues' },
      ],
      feeds: [
        { key: 'latest', label: 'Latest issues' },
        { key: 'popular', label: 'Popular' },
      ],
      filters: [
        {
          key: 'status', type: 'select', label: 'Status', default: '',
          options: [['', 'Any'], ['Ongoing', 'Ongoing'], ['Completed', 'Completed']].map(([value, label]) => ({ value, label })),
        },
        { key: 'publisher', type: 'text', label: 'Publisher', default: '' },
      ],
      capabilities: ['suggest'],
    },

    async search(q, cursor) {
      const page = cursor || 1;
      const text = q.text.trim();
      if (q.feed === 'latest' && !text && !q.include.length && !q.exclude.length) {
        const r = await get(SITE + '/api/comics/browse', { tab: 'latest', offset: (page - 1) * PER_PAGE, limit: PER_PAGE });
        const d = await r.json();
        return { items: (d.comics || []).map(card), next: d.hasMore ? page + 1 : null };
      }
      let all = await catalogue();
      const words = text.toLowerCase().split(/\s+/).filter(Boolean);
      if (words.length) all = all.filter((m) => words.every((w) => String(m.title).toLowerCase().includes(w)));
      /** @param {string} t */
      const nameOf = (t) => tagName(t.indexOf(':') < 0 ? t : t.slice(t.indexOf(':') + 1));
      for (const t of q.include) all = all.filter((m) => genresOf(m).includes(nameOf(t)) || tagName(m.publisher || '') === nameOf(t));
      for (const t of q.exclude) all = all.filter((m) => !genresOf(m).includes(nameOf(t)));
      if (q.filters.status) all = all.filter((m) => m.status === q.filters.status);
      const pub = tagName(String(q.filters.publisher || ''));
      if (pub) all = all.filter((m) => tagName(m.publisher || '').includes(pub));
      const sort = q.feed === 'popular' ? 'popular' : q.sort || 'popular';
      const time = (/** @type {any} */ m) => Date.parse(String(m.lastUpdated || '').replace(/^\$D/, '')) || 0;
      all = all.slice().sort((a, b) => sort === 'az' ? String(a.title).localeCompare(String(b.title))
        : sort === 'updated' ? time(b) - time(a) : sort === 'issues' ? (b.issueCount || 0) - (a.issueCount || 0) : (b.views || 0) - (a.views || 0));
      return { items: all.slice((page - 1) * PER_PAGE, page * PER_PAGE).map(card), next: page * PER_PAGE < all.length ? page + 1 : null };
    },

    async item(id) {
      const url = comicUrl(id);
      const r = await get(url);
      const html = await r.text();
      /** @type {any} */
      let s = {};
      for (const m of html.matchAll(/<script type="application\/ld\+json">([\s\S]*?)<\/script>/g)) {
        try { const j = JSON.parse(m[1]); if (j['@type'] === 'ComicSeries') s = j; } catch { /* not JSON */ }
      }
      const title = clean(s.name);
      if (!title) throw host.error('notFound', 'Not on ' + c.name + ' (removed, or a wrong link).');
      const tags = [];
      for (const g of s.genre || []) tags.push('genre:' + tagName(g));
      for (const a of String(s.author?.name || '').split(/\s*,\s*/).filter(Boolean)) tags.push('author:' + tagName(a));
      for (const a of String(s.illustrator?.name || '').split(/\s*,\s*/).filter(Boolean)) tags.push('artist:' + tagName(a));
      if (s.publisher?.name) tags.push('publisher:' + tagName(s.publisher.name));
      const status = (await catalogue()).find((m) => m.slug === id)?.status;
      if (status) tags.push('status:' + tagName(status));
      /** @type {Hon.Chapter[]} */
      const chapters = listIn(html, 'issues').map((i) => {
        const n = Number(/#\s*(\d+(?:\.\d+)?)/.exec(String(i.title))?.[1] ?? i.slug);
        return {
          id: String(i.slug),
          title: clean(i.title),
          number: Number.isFinite(n) ? n : undefined,
          posted: /^\d{4}-\d{2}-\d{2}/.test(String(i.releaseDate || '')) ? String(i.releaseDate).slice(0, 10) : undefined,
          language: c.languages[0],
        };
      });
      chapters.sort((a, b) => (a.number ?? 0) - (b.number ?? 0));
      return {
        id,
        title,
        thumb: s.image ? { url: String(s.image), headers: REF } : undefined,
        url,
        kind: 'series',
        category: s.publisher?.name || undefined,
        tags: [...new Set(tags)],
        description: clean(s.description) || undefined,
        chapters,
      };
    },

    async pages(req) {
      if (!req.chapter) throw host.error('site', 'Pick an issue of this comic.');
      const pages = listIn(await (await get(comicUrl(req.id) + '/' + req.chapter)).text(), 'pages')
        .filter((p) => /^https?:/.test(String(p.url))).sort((a, b) => (a.pageNumber || 0) - (b.pageNumber || 0));
      if (!pages.length) throw host.error('site', c.name + ' has no pages for this issue.');
      return pages.map((p) => ({ url: String(p.url), headers: REF }));
    },

    async suggest(text) {
      const t = tagName(text);
      /** @type {Set<string>} */
      const names = new Set();
      for (const m of await catalogue()) for (const g of genresOf(m)) names.add(g);
      return [...names].filter((n) => n.includes(t)).sort().slice(0, 20).map((n) => ({ tag: 'genre:' + n }));
    },

    tests: {
      async 'the latest list has covers, and a comic opens with issues and pages'() {
        const r = await this.search(query({ feed: 'latest' }), null);
        if (r.items.length < 10) throw new Error('only ' + r.items.length + ' listed');
        const item = await this.item(r.items[0].id);
        const ch = item.chapters || [];
        if (!ch.length) throw new Error('no issues');
        if (!(await this.pages({ id: item.id, chapter: ch[0].id })).length) throw new Error('no pages');
      },
    },
  };
}

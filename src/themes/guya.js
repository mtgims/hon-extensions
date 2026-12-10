// @ts-check
// Sites on Guya (the cubari/guya.moe reader): every series from /api/get_all_series/, a series
// with its chapters from /api/series/<slug>/, pages under /media/manga/. Each site is a line in
// guya.sites.json.

// Raised when this file changes in a way users should get: every site's version is
// 1.<GUYA_REVISION>.<its own rev>.
const GUYA_REVISION = 0;

/**
 * @typedef {object} GuyaSite
 * @property {string} file
 * @property {string} id
 * @property {string} name
 * @property {string} site  https://host, no trailing slash
 * @property {string[]} languages
 * @property {number} [rev]
 * @property {string} [icon]  a file in icons/, built in by tool/themes.py
 * @property {string} [about]
 */

/** @param {GuyaSite} c @returns {Hon.Extension<number>} */
function guya(c) {
  const SITE = c.site.replace(/\/+$/, '');
  const BARE = SITE.replace(/^https?:\/\//, '').replace(/^www\./, '');
  const PER_PAGE = 30;
  const REF = { Referer: SITE + '/' };
  const seriesUrl = (/** @type {string} */ id) => SITE + '/read/manga/' + id + '/';

  /** @param {string} path */
  async function api(path) {
    const r = await host.fetch(SITE + '/api/' + path, { headers: { ...REF, Accept: 'application/json' } });
    if (r.status === 404) throw host.error('notFound', 'Not on ' + c.name + ' (removed, or a wrong link).');
    if (r.status === 429) throw host.error('limit', c.name + ' asks to slow down. Try again in a minute.');
    if (!r.ok) throw host.error('site', c.name + ' answered ' + r.status + '.');
    return r.json();
  }

  /** @returns {Promise<Array<{ id: string, title: string, cover: string, author: string, artist: string, updated: number }>>} */
  async function all() {
    /** @type {any} */
    const kept = await host.cache.get('all');
    if (kept) return kept;
    const d = await api('get_all_series/');
    const list = Object.entries(d || {}).map(([title, s]) => ({
      id: String(s.slug), title: clean(title), cover: String(s.cover || ''), author: String(s.author || ''), artist: String(s.artist || ''), updated: Number(s.last_updated) || 0,
    }));
    await host.cache.set('all', /** @type {any} */ (list), 600);
    return list;
  }

  /** @param {string} u */
  const img = (u) => (u ? { url: resolveUrl(u, SITE + '/'), headers: REF } : undefined);

  const rev = c.rev || 0;

  return {
    manifest: {
      id: c.id,
      name: c.name,
      version: '1.' + GUYA_REVISION + '.' + rev,
      support: 'https://github.com/mtgims/hon-extensions',
      api: 1,
      description: (c.about || 'Manga') + ' from ' + BARE,
      icon: c.icon,
      site: SITE + '/',
      languages: c.languages,
      hosts: [BARE],
      rateLimits: [{ host: BARE, requests: 2, seconds: 1 }],
      links: [{ match: '^https?://(?:www\\.)?' + BARE.replace(/\./g, '\\.') + '/read/manga/([^/?#]+)', id: '$1' }],
      sorts: [
        { key: 'updated', label: 'Latest update' },
        { key: 'title', label: 'A–Z' },
      ],
      feeds: [{ key: 'latest', label: 'Latest updates' }],
    },

    async search(q, cursor) {
      const page = cursor || 1;
      const text = plain(q.text.trim());
      /** @type {string[]} */
      const who = [];
      for (const t of q.include) {
        const at = t.indexOf(':'), ns = at < 0 ? '' : t.slice(0, at);
        if (ns !== 'author' && ns !== 'artist') throw host.error('site', c.name + ' searches by title, author or artist only.');
        who.push(tagName(t.slice(at + 1)));
      }
      let found = (await all()).filter((s) => (!text || plain(s.title).includes(text)) && who.every((w) => tagName(s.author) === w || tagName(s.artist) === w));
      found = q.sort === 'title' ? found.sort((a, b) => a.title.localeCompare(b.title)) : found.sort((a, b) => b.updated - a.updated);
      const items = found.slice((page - 1) * PER_PAGE, page * PER_PAGE).map((s) => ({ id: s.id, title: s.title, url: seriesUrl(s.id), kind: /** @type {const} */ ('series'), thumb: img(s.cover) }));
      return { items, next: page * PER_PAGE < found.length ? page + 1 : null, total: found.length };
    },

    async item(id) {
      const s = await api('series/' + encodeURIComponent(id) + '/');
      if (!s?.slug) throw host.error('notFound', 'Not on ' + c.name + ' (removed, or a wrong link).');
      /** @type {Record<string, string>} */
      const groups = s.groups || {};
      const tags = [];
      if (s.author) tags.push('author:' + tagName(s.author));
      if (s.artist) tags.push('artist:' + tagName(s.artist));
      /** @type {Hon.Chapter[]} */
      const chapters = [];
      for (const [num, ch] of Object.entries(s.chapters || {})) {
        if (ch.is_public === false) continue;
        for (const g of Object.keys(ch.groups || {})) {
          const n = Number(num);
          const t = Number(ch.release_date?.[g]);
          chapters.push({
            id: num + '/' + g,
            title: clean(ch.title),
            number: Number.isFinite(n) ? n : undefined,
            groups: groups[g] ? [clean(groups[g])] : undefined,
            posted: t > 0 ? new Date(t * 1000).toISOString().slice(0, 10) : undefined,
            language: c.languages[0],
          });
        }
      }
      chapters.sort((a, b) => (a.number ?? 0) - (b.number ?? 0));
      return {
        id,
        title: clean(s.title),
        thumb: img(s.cover),
        url: seriesUrl(id),
        kind: 'series',
        tags: [...new Set(tags)],
        description: textOf(String(s.description || '')) || undefined,
        chapters,
      };
    },

    async pages(req) {
      if (!req.chapter) throw host.error('site', 'Pick a chapter of this series.');
      const at = req.chapter.lastIndexOf('/');
      const num = req.chapter.slice(0, at), g = req.chapter.slice(at + 1);
      const s = await api('series/' + encodeURIComponent(req.id) + '/');
      const ch = s.chapters?.[num];
      /** @type {string[]} */
      const files = ch?.groups?.[g] || [];
      if (!files.length) throw host.error('notFound', 'This chapter is no longer on ' + c.name + '.');
      const base = SITE + '/media/manga/' + s.slug + '/chapters/' + ch.folder + '/' + g + '/';
      return files.map((f) => ({ url: base + f, headers: REF }));
    },

    tests: {
      async 'every series is listed with covers, and one opens with chapters and pages'() {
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

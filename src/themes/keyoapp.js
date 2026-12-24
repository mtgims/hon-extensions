// @ts-check
// Sites on Keyoapp (the first version, with every series on /series/ and pages from a CDN by
// uid). Each site is a line in keyoapp.sites.json. Built with what Keiyoushi's Keyoapp theme for
// Mihon (lib-multisrc/keyoapp) learned about these sites.

// Raised when this file changes in a way users should get: every site's version is
// 1.<KEYOAPP_REVISION>.<its own rev>.
const KEYOAPP_REVISION = 2;

/**
 * @typedef {object} KeyoappSite
 * @property {string} file
 * @property {string} id
 * @property {string} name
 * @property {string} site  https://host, no trailing slash
 * @property {string[]} languages
 * @property {boolean} [adult]  everything on the site is
 * @property {number} [rev]
 * @property {string} [icon]  a file in icons/, built in by tool/themes.py
 * @property {string} [about]
 * @property {string[]} [moreHosts]
 */

/** @param {KeyoappSite} c @returns {Hon.Extension<number>} */
function keyoapp(c) {
  const SITE = c.site.replace(/\/+$/, '');
  const BARE = SITE.replace(/^https?:\/\//, '').replace(/^www\./, '');
  const PER_PAGE = 30;
  const REF = { Referer: SITE + '/' };
  const seriesUrl = (/** @type {string} */ id) => SITE + '/series/' + id + '/';

  /** @param {string} url */
  async function get(url) {
    const r = await host.fetch(url, { headers: REF });
    if (r.status === 404) throw host.error('notFound', 'Not on ' + c.name + ' (removed, or a wrong link).');
    if (r.status === 429) throw host.error('limit', c.name + ' asks to slow down. Try again in a minute.');
    if (!r.ok) throw host.error('site', c.name + ' answered ' + r.status + '.');
    return r;
  }

  /** "url(https://…)" in a style. @param {string | null | undefined} style */
  const bgUrl = (style) => {
    const u = /url\(['"]?([^'")]+)['"]?\)/.exec(String(style || ''))?.[1];
    return u ? resolveUrl(u, SITE + '/') : undefined;
  };

  /** @param {string | null | undefined} href */
  const idOf = (href) => /\/series\/([^/?#]+)/.exec(String(href || ''))?.[1];

  /**
   * Every series, as /series/ lists them, with what its filters read.
   * @returns {Promise<Array<{ id: string, title: string, names: string, thumb?: string, genres: string[], type: string, status: string }>>}
   */
  async function catalogue() {
    /** @type {any} */
    const kept = await host.cache.get('all');
    if (kept) return kept;
    const r = await get(SITE + '/series/');
    const rows = await r.select('button[tags]', { alt: '@alt', title: '@title', tags: '@tags', type: '@data-type', status: '@data-status', href: 'a@href', bg: '[style*=background-image]@style' });
    const out = [];
    const seen = new Set();
    for (const b of rows) {
      const id = idOf(b.href);
      if (!id || seen.has(id)) continue;
      seen.add(id);
      /** @type {string[]} */
      let genres = [];
      try {
        genres = JSON.parse(String(b.tags || '[]').replace(/___/g, "'")).map((/** @type {any} */ g) => tagName(String(g)));
      } catch (e) {
        // no genres
      }
      out.push({ id, title: clean(b.alt || b.title), names: clean(b.title), thumb: bgUrl(b.bg), genres, type: tagName(b.type || ''), status: tagName(b.status || '') });
    }
    await host.cache.set('all', /** @type {any} */ (out), 600);
    return out;
  }

  /** @param {{ id: string, title: string, thumb?: string }} s @returns {Hon.Item} */
  const card = (s) => ({ id: s.id, title: s.title, url: seriesUrl(s.id), kind: 'series', thumb: s.thumb ? { url: s.thumb, headers: REF } : undefined });

  /** The newest updates, in the site's order. */
  async function latest() {
    const r = await get(SITE + '/latest/');
    const rows = await r.select('div.grid > div.group', { href: 'a@href', title: 'a@title', bg: '[style*=background-image]@style' });
    /** @type {Map<string, Hon.Item>} */
    const seen = new Map();
    for (const row of rows) {
      const id = idOf(row.href);
      if (id && !seen.has(id)) seen.set(id, card({ id, title: clean(row.title), thumb: bgUrl(row.bg) }));
    }
    return [...seen.values()];
  }

  const rev = c.rev || 0;
  const hosts = [BARE, ...(c.moreHosts || [])];

  return {
    manifest: {
      id: c.id,
      name: c.name,
      version: '1.' + KEYOAPP_REVISION + '.' + rev,
      support: 'https://github.com/mtgims/hon-extensions',
      api: 1,
      description: (c.about || 'Manhwa, manhua and manga') + ' from ' + BARE,
      icon: c.icon,
      site: SITE + '/',
      languages: c.languages,
      ...(c.adult ? { adult: true } : {}),
      hosts,
      rateLimits: [{ host: BARE, requests: 2, seconds: 1 }],
      links: [{ match: '^https?://(?:www\\.)?' + BARE.replace(/\./g, '\\.') + '/series/([^/?#]+)', id: '$1' }],
      feeds: [
        { key: 'latest', label: 'Latest updates' },
        { key: 'all', label: 'All series' },
      ],
      filters: [
        {
          key: 'type', type: 'multiselect', label: 'Type', default: [], help: 'None picked = any',
          options: ['manhwa', 'manhua', 'manga', 'mangatoon', 'comic'].map((v) => ({ value: v, label: v[0].toUpperCase() + v.slice(1) })),
        },
        {
          key: 'status', type: 'multiselect', label: 'Status', default: [], help: 'None picked = any',
          options: ['ongoing', 'completed', 'dropped', 'hiatus'].map((v) => ({ value: v, label: v[0].toUpperCase() + v.slice(1) })),
        },
      ],
      capabilities: ['suggest'],
    },

    async search(q, cursor) {
      const page = cursor || 1;
      if (q.feed === 'latest') return page > 1 ? { items: [] } : { items: await latest() };
      const text = plain(q.text.trim());
      const types = Array.isArray(q.filters.type) ? q.filters.type.map(String) : [];
      const statuses = Array.isArray(q.filters.status) ? q.filters.status.map(String) : [];
      /** @type {string[]} */
      const want = [];
      for (const t of q.include) {
        const at = t.indexOf(':'), ns = at < 0 ? 'genre' : t.slice(0, at);
        if (ns !== 'genre' && ns !== 'tag') throw host.error('site', c.name + ' searches by genre only, not "' + t + '".');
        want.push(tagName(at < 0 ? t : t.slice(at + 1)));
      }
      const found = (await catalogue()).filter((s) => (!text || plain(s.names).includes(text))
        && want.every((g) => s.genres.includes(g)) && (!types.length || types.includes(s.type)) && (!statuses.length || statuses.includes(s.status)));
      const items = found.slice((page - 1) * PER_PAGE, page * PER_PAGE).map(card);
      return { items, next: page * PER_PAGE < found.length ? page + 1 : null, total: found.length };
    },

    async item(id) {
      const r = await get(seriesUrl(id));
      const [d] = await r.select('html', { title: 'div.grid > h1, h1', cover: '[style*=--photoURL]@style', og: 'meta[property="og:image"]@content' });
      const title = clean(d?.title);
      if (!title) throw host.error('notFound', 'Not on ' + c.name + ' (removed, or a wrong link).');
      const tags = [];
      for (const g of await r.select('a[href*="genre="]')) tags.push('genre:' + tagName(g.text.replace(/,\s*$/, '')));
      const html = await r.text();
      // "<span>Status</span></div><div …> ongoing </div>"
      /** @param {string} label */
      const fact = (label) => textOf(new RegExp('<span>\\s*' + label + '\\s*</span>\\s*</div>\\s*<div[^>]*>([\\s\\S]*?)</div>', 'i').exec(html)?.[1] || '');
      const status = fact('Status'), type = fact('Type'), author = fact('Author'), artist = fact('Artist');
      if (author && author !== '-') tags.push('author:' + tagName(author));
      if (artist && artist !== '-') tags.push('artist:' + tagName(artist));
      if (type) tags.push('type:' + tagName(type));
      if (status) tags.push('status:' + tagName(status));
      const descHtml = (await r.select('#expand_content'))[0]?.html || '';
      const rows = await r.select('#chapters > a, #chapters > div', { href: '@href', href2: 'a@href', title: '@title', name: '.text-sm', d: '@d', paid: 'img[alt~=Coin]@alt' });
      /** @type {Hon.Chapter[]} */
      const chapters = [];
      for (const row of rows) {
        const href = String(row.href || row.href2 || '');
        const ch = /\/chapter\/([^/?#]+)/.exec(href)?.[1];
        if (!ch) continue;
        const name = clean(row.title || row.name);
        chapters.push({
          id: ch,
          title: (row.paid ? 'Locked: ' : '') + name,
          number: chapterNumber(name, ch),
          posted: parseDate(row.d, 'mdy'),
          language: c.languages[0],
        });
      }
      chapters.reverse();
      const cover = bgUrl(d?.cover) || d?.og || undefined;
      return {
        id,
        title,
        thumb: cover ? { url: cover, headers: REF } : undefined,
        url: seriesUrl(id),
        kind: 'series',
        category: type || undefined,
        tags: [...new Set(tags)],
        description: textOf(descHtml) || undefined,
        chapters,
      };
    },

    async pages(req) {
      if (!req.chapter) throw host.error('site', 'Pick a chapter of this series.');
      const r = await get(SITE + '/chapter/' + req.chapter + '/');
      const html = await r.text();
      const cdn = /realUrl\s*=\s*`([^`]*?)\$\{/.exec(html)?.[1];
      const uids = (await r.select('#pages > img', { uid: '@uid', src: '@src' })).filter((i) => i.uid).map((i) => String(i.uid));
      if (!uids.length) throw host.error('site', 'This chapter is locked on ' + c.name + ', or has no pages.');
      if (!cdn) throw host.error('site', c.name + ' changed where its pages are kept.');
      const base = cdn.replace(/\$\{[^}]*\}/g, '');
      return uids.map((u) => ({ url: resolveUrl(base + u, SITE + '/'), headers: REF }));
    },

    async suggest(text) {
      const t = tagName(text);
      const all = new Set((await catalogue()).flatMap((s) => s.genres));
      return [...all].filter((g) => g.includes(t)).slice(0, 20).map((g) => ({ tag: 'genre:' + g }));
    },

    tests: {
      async 'every series is listed with covers, and one opens with chapters and pages'() {
        const r = await this.search(query({ feed: 'all' }), null);
        if (r.items.length < 3) throw new Error('only ' + r.items.length + ' listed');
        if (!r.items.some((/** @type {Hon.Item} */ i) => i.thumb)) throw new Error('no covers');
        // A new series can be listed before it has chapters: one of the first three must open.
        for (const listed of r.items.slice(0, 3)) {
          const item = await this.item(listed.id);
          const free = (item.chapters || []).find((/** @type {Hon.Chapter} */ ch) => !ch.title.startsWith('Locked'));
          if (!free) continue;
          if (!(await this.pages({ id: item.id, chapter: free.id })).length) throw new Error('no pages');
          return;
        }
        throw new Error('no free chapters');
      },
    },
  };
}

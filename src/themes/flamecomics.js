// @ts-check
// Flame Comics (flamecomics.xyz), a Next.js site read through its /_next/data/<build>/ JSON:
// browse.json (every series), latest.json, series/<id>.json, series/<token>.json (pages). Images on
// cdn.flamecomics.xyz. Built with what Keiyoushi's Flame Comics extension for Mihon
// (src/en/flamecomics) learned about the site.

// Raised when this file changes in a way users should get: the version is
// 1.<FLAME_REVISION>.<its own rev>.
const FLAME_REVISION = 1;

/**
 * @typedef {object} FlameSite
 * @property {string} file
 * @property {string} id
 * @property {string} name
 * @property {string} site  https://host, no trailing slash
 * @property {string} cdn  https://cdn host
 * @property {string[]} languages
 * @property {number} [rev]
 * @property {string} [icon]
 */

/** @param {FlameSite} c @returns {Hon.Extension<number>} */
function flamecomics(c) {
  const SITE = c.site.replace(/\/+$/, '');
  const BARE = SITE.replace(/^https?:\/\//, '').replace(/^www\./, '');
  const CDN = c.cdn.replace(/\/+$/, '') + '/uploads/images/series/';
  const REF = { Referer: SITE + '/' };
  const PER_PAGE = 30;
  const seriesUrl = (/** @type {string} */ id) => SITE + '/series/' + id;

  /** The site's current build id, which its data URLs carry. @param {boolean} [fresh] */
  async function build(fresh) {
    if (!fresh) {
      const kept = await host.cache.get('build');
      if (typeof kept === 'string') return kept;
    }
    const r = await host.fetch(SITE + '/', { headers: REF });
    if (!r.ok) throw host.error('site', c.name + ' answered ' + r.status + '.');
    const id = /"buildId":"([^"]+)"/.exec(await r.text())?.[1];
    if (!id) throw host.error('site', c.name + ' changed its pages; the extension needs an update.');
    await host.cache.set('build', id, 3600);
    return id;
  }

  /** @param {string} path @param {ExtensionHost.FetchOptions['query']} [query] */
  async function data(path, query) {
    for (let attempt = 0; attempt < 2; attempt++) {
      const r = await host.fetch(SITE + '/_next/data/' + (await build(attempt > 0)) + '/' + path, { query, headers: { ...REF, Accept: 'application/json', 'x-nextjs-data': '1' } });
      // An old build id answers 404: the site was redeployed.
      if (r.status === 404 && attempt === 0) continue;
      if (r.status === 404) throw host.error('notFound', 'Not on ' + c.name + ' (removed, or a wrong link).');
      if (r.status === 429) throw host.error('limit', c.name + ' asks to slow down. Try again in a minute.');
      if (!r.ok) throw host.error('site', c.name + ' answered ' + r.status + '.');
      return (await r.json()).pageProps || {};
    }
    return {};
  }

  /** @param {any} s @returns {Hon.Item} */
  const card = (s) => ({
    id: String(s.series_id), title: clean(s.title), url: seriesUrl(String(s.series_id)), kind: 'series',
    thumb: s.cover ? { url: CDN + s.series_id + '/' + s.cover + '?' + (s.last_edit || ''), headers: REF } : undefined,
  });
  /** @param {string} s */
  const norm = (s) => String(s || '').toLowerCase().replace(/[^a-z0-9 ]/g, '');
  const rev = c.rev || 0;

  return {
    manifest: {
      id: c.id,
      name: c.name,
      version: '1.' + FLAME_REVISION + '.' + rev,
      support: 'https://github.com/mtgims/hon-extensions',
      api: 1,
      description: 'Manhwa and manhua in English from ' + BARE,
      icon: c.icon,
      site: SITE + '/',
      languages: c.languages,
      hosts: [BARE],
      rateLimits: [{ host: BARE, requests: 2, seconds: 1, path: '^/(?!uploads/)' }],
      links: [{ match: '^https?://(?:www\\.)?' + BARE.replace(/\./g, '\\.') + '/series/(\\d+)', id: '$1' }],
      sorts: [
        { key: 'popular', label: 'Popular' },
        { key: 'title', label: 'A–Z' },
        { key: 'new', label: 'Newest' },
      ],
      feeds: [
        { key: 'latest', label: 'Latest updates' },
        { key: 'popular', label: 'Popular' },
      ],
      filters: [
        {
          key: 'status', type: 'select', label: 'Status', default: '',
          options: [['', 'Any'], ['Ongoing', 'Ongoing'], ['Completed', 'Completed'], ['Hiatus', 'Hiatus'], ['Dropped', 'Dropped']].map(([value, label]) => ({ value, label })),
        },
      ],
      capabilities: ['suggest'],
    },

    async search(q, cursor) {
      const page = cursor || 1;
      /** @type {any[]} */
      let all;
      if (q.feed === 'latest' && !q.text.trim() && !q.include.length) all = (await data('latest.json')).allSeries || [];
      else {
        all = (await data('browse.json')).series || [];
        const words = norm(q.text).split(/\s+/).filter(Boolean);
        if (words.length) all = all.filter((s) => {
          const t = norm([s.title, ...(s.altTitles || [])].join(' '));
          return words.every((w) => t.includes(w));
        });
        for (const t of q.include) {
          const at = t.indexOf(':'), name = tagName(at < 0 ? t : t.slice(at + 1));
          all = all.filter((s) => (s.categories || s.tags || []).some((/** @type {string} */ g) => tagName(g) === name));
        }
        for (const t of q.exclude) {
          const at = t.indexOf(':'), name = tagName(at < 0 ? t : t.slice(at + 1));
          all = all.filter((s) => !(s.categories || s.tags || []).some((/** @type {string} */ g) => tagName(g) === name));
        }
        if (q.filters.status) all = all.filter((s) => s.status === q.filters.status);
        const sort = q.feed === 'popular' ? 'popular' : q.sort || 'popular';
        if (sort === 'popular') all.sort((a, b) => (a.popularityRank ?? 1e9) - (b.popularityRank ?? 1e9));
        else if (sort === 'title') all.sort((a, b) => String(a.title).localeCompare(String(b.title)));
        else if (sort === 'new') all.sort((a, b) => (b.time || 0) - (a.time || 0));
      }
      all = all.filter((s) => s.series_id != null && !/novel/i.test(String(s.type || '')));
      const items = all.slice((page - 1) * PER_PAGE, page * PER_PAGE).map(card);
      return { items, next: page * PER_PAGE < all.length ? page + 1 : null };
    },

    async item(id) {
      const d = await data('series/' + id + '.json', { id });
      const s = d.series;
      if (!s?.series_id) throw host.error('notFound', 'Not on ' + c.name + ' (removed, or a wrong link).');
      const tags = [];
      for (const g of s.categories || s.tags || []) tags.push('genre:' + tagName(g));
      for (const a of s.author || []) tags.push('author:' + tagName(a));
      for (const a of s.artist || []) tags.push('artist:' + tagName(a));
      if (s.type) tags.push('type:' + tagName(s.type));
      if (s.status) tags.push('status:' + tagName(s.status));
      /** @type {Hon.Chapter[]} */
      const chapters = (d.chapters || []).map((/** @type {any} */ ch) => {
        const n = Number(ch.chapter);
        const num = Number.isFinite(n) ? String(n) : String(ch.chapter);
        return {
          id: String(ch.token),
          title: 'Chapter ' + num + (clean(ch.title) ? ': ' + clean(ch.title) : ''),
          number: Number.isFinite(n) ? n : undefined,
          posted: ch.release_date ? new Date(ch.release_date * 1000).toISOString().slice(0, 10) : undefined,
          language: c.languages[0],
        };
      });
      chapters.sort((a, b) => (a.number ?? 0) - (b.number ?? 0));
      /** @type {string[]} */
      const alts = Array.isArray(s.altTitles) ? s.altTitles : String(s.altTitles || '').split(/\s*[,;]\s*/).filter(Boolean);
      return {
        ...card(s),
        altTitle: alts[0],
        altTitles: alts,
        category: s.type || undefined,
        tags: [...new Set(tags)],
        description: [textOf(String(s.description || '')), alts.length ? 'Also known as: ' + alts.join(' · ') : ''].filter(Boolean).join('\n\n') || undefined,
        chapters,
      };
    },

    async pages(req) {
      if (!req.chapter) throw host.error('site', 'Pick a chapter of this series.');
      const ch = (await data('series/' + req.id + '/' + req.chapter + '.json', { id: req.id, token: req.chapter })).chapter;
      /** @type {any[]} */
      const images = ch?.images ? Object.values(ch.images) : [];
      if (!images.length) throw host.error('site', c.name + ' has no pages for this chapter.');
      return images.map((i) => ({ url: CDN + ch.series_id + '/' + ch.token + '/' + i.name + '?' + (ch.release_date || ''), headers: REF }));
    },

    async suggest(text) {
      const t = tagName(text);
      const all = (await data('browse.json')).series || [];
      /** @type {Set<string>} */
      const names = new Set();
      for (const s of all) for (const g of s.categories || s.tags || []) names.add(tagName(g));
      return [...names].filter((n) => n.includes(t)).sort().slice(0, 20).map((n) => ({ tag: 'genre:' + n }));
    },

    tests: {
      async 'the latest list has covers, and a series opens with chapters and pages'() {
        const r = await this.search(query({ feed: 'latest' }), null);
        if (r.items.length < 10) throw new Error('only ' + r.items.length + ' listed');
        const item = await this.item(r.items[0].id);
        const ch = item.chapters || [];
        if (!ch.length) throw new Error('no chapters');
        if (!(await this.pages({ id: item.id, chapter: ch[0].id })).length) throw new Error('no pages');
      },
    },
  };
}

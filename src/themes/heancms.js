// @ts-check
// Sites on HeanCMS, a scanlation-group engine with a JSON API at api.<site> (/query, /series,
// /chapter/query, /chapter/<series>/<chapter>). Each site is a line in heancms.sites.json. Built
// with what Keiyoushi's HeanCms theme for Mihon (lib-multisrc/heancms) learned about these sites.

// Raised when this file changes in a way users should get: every site's version is
// 1.<HEANCMS_REVISION>.<its own rev>.
const HEANCMS_REVISION = 2;

/**
 * @typedef {object} HeanCmsSite
 * @property {string} file
 * @property {string} id
 * @property {string} name
 * @property {string} site  https://host, no trailing slash
 * @property {string[]} languages
 * @property {boolean} [adult]  everything on the site is
 * @property {number} [rev]
 * @property {string} [icon]  a file in icons/, built in by tool/themes.py
 * @property {string} [about]
 * @property {number} [requests]  API requests a second, default 2
 */

/** @param {HeanCmsSite} c @returns {Hon.Extension<number>} */
function heancms(c) {
  const SITE = c.site.replace(/\/+$/, '');
  const BARE = SITE.replace(/^https?:\/\//, '').replace(/^www\./, '');
  const API = SITE.replace('://', '://api.');
  const PER_PAGE = 20;
  const REF = { Referer: SITE + '/' };
  const seriesUrl = (/** @type {string} */ id) => SITE + '/series/' + id;

  /** @param {string} path @param {ExtensionHost.FetchOptions['query']} [query] */
  async function api(path, query) {
    const r = await host.fetch(API + path, { query, headers: { ...REF, Accept: 'application/json' } });
    if (r.status === 404) throw host.error('notFound', 'Not on ' + c.name + ' (removed, or a wrong link).');
    if (r.status === 429) throw host.error('limit', c.name + ' asks to slow down. Try again in a minute.');
    if (!r.ok) throw host.error('site', c.name + ' answered ' + r.status + '.');
    return r.json();
  }

  /** @returns {Promise<Array<{ id: number, name: string }>>} */
  async function genres() {
    /** @type {Array<{ id: number, name: string }> | null} */
    const kept = await host.cache.get('genres');
    if (kept) return kept;
    const list = ((await api('/tags')) || []).map((/** @type {any} */ x) => ({ id: Number(x.id), name: String(x.name) }));
    await host.cache.set('genres', list, 86400);
    return list;
  }

  /** @param {string | undefined} u */
  const img = (u) => (u ? { url: /^https?:\/\//.test(u) ? u : API + '/' + u.replace(/^\//, ''), headers: REF } : undefined);

  /** @param {any} s @returns {Hon.Item} */
  const card = (s) => ({ id: String(s.series_slug), title: clean(s.title), url: seriesUrl(s.series_slug), kind: 'series', thumb: img(s.thumbnail) });

  const rev = c.rev || 0;

  return {
    manifest: {
      id: c.id,
      name: c.name,
      version: '1.' + HEANCMS_REVISION + '.' + rev,
      support: 'https://github.com/mtgims/hon-extensions',
      api: 1,
      description: (c.about || 'Manhwa') + ' from ' + BARE,
      icon: c.icon,
      site: SITE + '/',
      languages: c.languages,
      ...(c.adult ? { adult: true } : {}),
      hosts: [BARE, 'api.' + BARE, 'media.' + BARE],
      rateLimits: [{ host: 'api.' + BARE, requests: c.requests || 2, seconds: 1 }],
      links: [{ match: '^https?://(?:www\\.)?' + BARE.replace(/\./g, '\\.') + '/series/([^/?#]+)', id: '$1' }],
      sorts: [
        { key: 'latest', label: 'Latest update' },
        { key: 'total_views', label: 'Most viewed' },
        { key: 'created_at', label: 'Newest' },
        { key: 'title', label: 'A–Z' },
      ],
      feeds: [
        { key: 'latest', label: 'Latest updates' },
        { key: 'popular', label: 'Popular' },
      ],
      filters: [
        {
          key: 'status', type: 'select', label: 'Status', default: 'All',
          options: [['All', 'Any'], ['Ongoing', 'Ongoing'], ['Hiatus', 'Hiatus'], ['Dropped', 'Dropped'], ['Completed', 'Completed'], ['Canceled', 'Canceled']].map(([value, label]) => ({ value, label })),
        },
      ],
      capabilities: ['suggest'],
    },

    async search(q, cursor) {
      const page = cursor || 1;
      const orderBy = q.feed === 'popular' ? 'total_views' : q.feed === 'latest' ? 'latest' : q.sort || 'latest';
      /** @type {number[]} */
      const ids = [];
      for (const t of q.include) {
        const at = t.indexOf(':'), ns = at < 0 ? 'genre' : t.slice(0, at), name = tagName(at < 0 ? t : t.slice(at + 1));
        if (ns !== 'genre' && ns !== 'tag') throw host.error('site', c.name + ' searches by genre only, not "' + t + '".');
        const g = (await genres()).find((x) => tagName(x.name) === name);
        if (!g) throw host.error('site', c.name + ' has no genre "' + name + '".');
        ids.push(g.id);
      }
      const d = await api('/query', {
        query_string: q.text.trim(), status: String(q.filters.status || 'All'), order: orderBy === 'title' ? 'asc' : 'desc', orderBy,
        series_type: 'Comic', page, perPage: PER_PAGE, tags_ids: JSON.stringify(ids), adult: 'true',
      });
      const meta = d.meta || {};
      return { items: (d.data || []).map(card), next: Number(meta.current_page) < Number(meta.last_page) ? page + 1 : null, total: Number(meta.total) || undefined };
    },

    async item(id) {
      const s = await api('/series/' + encodeURIComponent(id));
      if (!s?.id) throw host.error('notFound', 'Not on ' + c.name + ' (removed, or a wrong link).');
      const tags = [];
      for (const g of s.tags || []) tags.push('genre:' + tagName(g.name));
      for (const a of String(s.author || '').split(/\s*(?:,|&)\s*/).filter(Boolean)) tags.push('author:' + tagName(a));
      if (s.studio) tags.push('studio:' + tagName(s.studio));
      if (s.status) tags.push('status:' + tagName(s.status));
      const alts = String(s.alternative_names || '').split('|').map((x) => x.trim()).filter((x) => x && x !== s.title);
      /** @type {any[]} */
      const raw = [];
      for (let page = 1; page <= 100; page++) {
        const d = await api('/chapter/query', { page, perPage: 100, series_id: s.id });
        raw.push(...(d.data || []));
        if (!(Number(d.meta?.current_page) < Number(d.meta?.last_page))) break;
      }
      const now = Date.now();
      /** @type {Hon.Chapter[]} */
      const chapters = raw.map((ch) => {
        const name = clean([ch.chapter_name, ch.chapter_title].filter(Boolean).join(' - '));
        const locked = Number(ch.price) > 0 || (ch.created_at && Date.parse(ch.created_at) > now);
        return {
          id: String(ch.chapter_slug),
          title: locked ? (name ? 'Locked: ' + name : 'Locked') : name,
          number: chapterNumber(name, String(ch.chapter_slug)),
          posted: ch.created_at ? String(ch.created_at).slice(0, 10) : undefined,
          language: c.languages[0],
        };
      });
      chapters.reverse();
      readingOrder(chapters);
      return {
        id,
        title: clean(s.title),
        altTitle: alts[0],
        altTitles: alts,
        thumb: img(s.thumbnail),
        url: seriesUrl(id),
        kind: 'series',
        tags: [...new Set(tags)],
        description: [textOf(String(s.description || '').replace(/<\/p>\s*<p[^>]*>/gi, '\n\n')), alts.length ? 'Also known as: ' + alts.join(' · ') : ''].filter(Boolean).join('\n\n') || undefined,
        chapters,
      };
    },

    async pages(req) {
      if (!req.chapter) throw host.error('site', 'Pick a chapter of this series.');
      const d = await api('/chapter/' + encodeURIComponent(req.id) + '/' + encodeURIComponent(req.chapter));
      /** @type {string[]} */
      const images = d.chapter?.chapter_data?.images || [];
      if (!images.length) throw host.error('site', d.paywall ? 'This chapter is locked on ' + c.name + ' (paid, or not out for everyone yet).' : c.name + ' has no pages for this chapter.');
      return images.map((u) => ({ url: /^https?:\/\//.test(u) ? String(u) : API + '/' + String(u).replace(/^\//, ''), headers: REF }));
    },

    async suggest(text) {
      const t = tagName(text);
      return (await genres()).filter((g) => tagName(g.name).includes(t)).slice(0, 20).map((g) => ({ tag: 'genre:' + tagName(g.name) }));
    },

    tests: {
      async 'the latest list has covers, and a series opens with a free chapter'() {
        const r = await this.search(query({ feed: 'latest' }), null);
        if (r.items.length < 5) throw new Error('only ' + r.items.length + ' listed');
        const item = await this.item(r.items[0].id);
        const free = (item.chapters || []).filter((/** @type {Hon.Chapter} */ ch) => !ch.title.startsWith('Locked'));
        if (!free.length) throw new Error('no free chapters');
        if (!(await this.pages({ id: item.id, chapter: free[free.length - 1].id })).length) throw new Error('no pages');
      },
    },
  };
}

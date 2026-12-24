// @ts-check
// Sites on EZManhwa's engine: a JSON API (/series, /series/search, /series/<slug>/chapters,
// /series/<slug>/chapters/<chapter>). Each site is a line in ezmanhwa.sites.json. Built with what
// Keiyoushi's EZManhwa theme for Mihon (lib-multisrc/ezmanhwa) learned about these sites.

// Raised when this file changes in a way users should get: every site's version is
// 1.<EZMANHWA_REVISION>.<its own rev>.
const EZMANHWA_REVISION = 2;

/**
 * @typedef {object} EZManhwaSite
 * @property {string} file
 * @property {string} id
 * @property {string} name
 * @property {string} site  https://host, no trailing slash
 * @property {string} api  its API, e.g. https://api.<host>/api/v1
 * @property {string[]} languages
 * @property {number} [rev]
 * @property {string} [icon]  a file in icons/, built in by tool/themes.py
 * @property {string} [about]
 */

/** @param {EZManhwaSite} c @returns {Hon.Extension<number>} */
function ezmanhwa(c) {
  const SITE = c.site.replace(/\/+$/, '');
  const BARE = SITE.replace(/^https?:\/\//, '').replace(/^www\./, '');
  const API = c.api.replace(/\/+$/, '');
  const API_HOST = API.replace(/^https?:\/\//, '').replace(/\/.*$/, '');
  const PER_PAGE = 20;
  const REF = { Referer: SITE + '/' };
  const seriesUrl = (/** @type {string} */ id) => SITE + '/series/' + id;

  /** @param {string} path @param {ExtensionHost.FetchOptions['query']} [query] */
  async function api(path, query) {
    const r = await host.fetch(API + path, { query, headers: { ...REF, Accept: 'application/json, text/plain, */*' } });
    if (r.status === 404) throw host.error('notFound', 'Not on ' + c.name + ' (removed, or a wrong link).');
    if (r.status === 429) throw host.error('limit', c.name + ' asks to slow down. Try again in a minute.');
    if (!r.ok) throw host.error('site', c.name + ' answered ' + r.status + '.');
    return r.json();
  }

  /** @param {string | null | undefined} u */
  const img = (u) => (u ? { url: String(u), headers: REF } : undefined);

  const rev = c.rev || 0;

  return {
    manifest: {
      id: c.id,
      name: c.name,
      version: '1.' + EZMANHWA_REVISION + '.' + rev,
      support: 'https://github.com/mtgims/hon-extensions',
      api: 1,
      description: (c.about || 'Manhwa and manhua') + ' from ' + BARE,
      icon: c.icon,
      site: SITE + '/',
      languages: c.languages,
      hosts: [BARE, API_HOST, 'media.' + BARE],
      rateLimits: [{ host: API_HOST, requests: 2, seconds: 1 }],
      links: [{ match: '^https?://(?:www\\.)?' + BARE.replace(/\./g, '\\.') + '/series/([^/?#]+)', id: '$1' }],
      sorts: [
        { key: 'latest', label: 'Latest update' },
        { key: 'popular', label: 'Popular' },
        { key: 'newest', label: 'Newest' },
        { key: 'alphabetical', label: 'A–Z' },
      ],
      feeds: [
        { key: 'latest', label: 'Latest updates' },
        { key: 'popular', label: 'Popular' },
        { key: 'newest', label: 'Recently added' },
      ],
      filters: [
        {
          key: 'status', type: 'select', label: 'Status', default: '',
          options: [['', 'Any'], ['ONGOING', 'Ongoing'], ['COMPLETED', 'Completed'], ['HIATUS', 'Hiatus'], ['DROPPED', 'Dropped']].map(([value, label]) => ({ value, label })),
        },
        {
          key: 'type', type: 'select', label: 'Type', default: '',
          options: [['', 'Any'], ['MANGA', 'Manga'], ['MANHWA', 'Manhwa'], ['MANHUA', 'Manhua']].map(([value, label]) => ({ value, label })),
        },
      ],
    },

    async search(q, cursor) {
      const page = cursor || 1;
      if (q.include.length) throw host.error('site', c.name + ' searches by title, status and type only.');
      const text = q.text.trim();
      /** @type {Record<string, string | number>} */
      const p = { page, perPage: PER_PAGE };
      if (text) p.q = text;
      else {
        p.sort = q.feed || q.sort || 'latest';
        if (q.filters.status) p.status = String(q.filters.status);
        if (q.filters.type) p.type = String(q.filters.type);
      }
      const d = await api(text ? '/series/search' : '/series', p);
      const items = (d.data || []).filter((/** @type {any} */ s) => s.type !== 'NOVEL').map((/** @type {any} */ s) => ({
        id: String(s.slug), title: clean(s.title), url: seriesUrl(s.slug), kind: /** @type {const} */ ('series'), thumb: img(s.cover),
      }));
      return { items, next: page < Number(d.totalPages || 0) ? page + 1 : null };
    },

    async item(id) {
      const s = await api('/series/' + encodeURIComponent(id));
      if (!s?.slug) throw host.error('notFound', 'Not on ' + c.name + ' (removed, or a wrong link).');
      if (s.type === 'NOVEL') throw host.error('site', 'This is a novel: Hon reads pictures only.');
      const tags = [];
      for (const g of s.genres || []) tags.push('genre:' + tagName(g.name));
      for (const a of String(s.author || '').split(/\s*,\s*/).filter(Boolean)) tags.push('author:' + tagName(a));
      for (const a of String(s.artist || '').split(/\s*,\s*/).filter(Boolean)) tags.push('artist:' + tagName(a));
      if (s.type) tags.push('type:' + tagName(s.type));
      if (s.status) tags.push('status:' + tagName(s.status));
      /** @type {any[]} */
      const raw = [];
      for (let page = 1; page <= 100; page++) {
        const d = await api('/series/' + encodeURIComponent(id) + '/chapters', { page, perPage: 100, sort: 'asc' });
        raw.push(...(d.data || []));
        if (page >= Number(d.totalPages || 1)) break;
      }
      /** @type {Hon.Chapter[]} */
      const chapters = raw.map((ch) => {
        const n = Number(ch.number);
        const name = clean([ch.number != null ? 'Chapter ' + ch.number : '', clean(ch.title)].filter(Boolean).join(' - ')) || clean(ch.slug);
        return {
          id: String(ch.slug),
          title: ch.requiresPurchase ? 'Locked: ' + name : name,
          number: ch.number != null && Number.isFinite(n) ? n : undefined,
          posted: ch.createdAt ? String(ch.createdAt).slice(0, 10) : undefined,
          language: c.languages[0],
        };
      });
      readingOrder(chapters);
      const alts = String(s.alternativeTitles || '').split(/\s*[,;|\n]\s*/).filter(Boolean);
      return {
        id,
        title: clean(s.title),
        altTitle: alts[0],
        altTitles: alts,
        thumb: img(s.cover),
        url: seriesUrl(id),
        kind: 'series',
        tags: [...new Set(tags)],
        description: [textOf(String(s.description || '')), alts.length ? 'Also known as: ' + alts.join(' · ') : ''].filter(Boolean).join('\n\n') || undefined,
        chapters,
      };
    },

    async pages(req) {
      if (!req.chapter) throw host.error('site', 'Pick a chapter of this series.');
      const d = await api('/series/' + encodeURIComponent(req.id) + '/chapters/' + encodeURIComponent(req.chapter));
      /** @type {Array<{ url: string }>} */
      const images = d.images || [];
      if (!images.length) throw host.error('site', d.requiresPurchase ? 'This chapter is locked on ' + c.name + ' (paid).' : c.name + ' has no pages for this chapter.');
      // Some series are listed in the order their files were uploaded, `order` counting up all the
      // same: files numbered one by one say the reading order.
      const numbered = images.map((i) => ({ i, n: Number((/\/(\d+)\.\w+$/.exec(String(i.url).split('?')[0]) || [])[1]) })).sort((a, b) => a.n - b.n);
      const whole = numbered[0].n <= 1 && numbered.every((x, at) => x.n === numbered[0].n + at);
      return (whole ? numbered.map((x) => x.i) : images).map((i) => ({ url: String(i.url), headers: REF }));
    },

    tests: {
      async 'the latest list has covers, and a series opens with a free chapter'() {
        const r = await this.search(query({ feed: 'latest' }), null);
        if (r.items.length < 5) throw new Error('only ' + r.items.length + ' listed');
        const item = await this.item(r.items[0].id);
        const free = (item.chapters || []).filter((/** @type {Hon.Chapter} */ ch) => !ch.title.startsWith('Locked'));
        if (!free.length) throw new Error('no free chapters');
        if (!(await this.pages({ id: item.id, chapter: free[0].id })).length) throw new Error('no pages');
      },
    },
  };
}

// @ts-check
// SkyMangas (skymangas.com), from its JSON API at api.skymangas.com/api/v1: /manhuas/search,
// /manhuas/<slug>, /chapters/manhua/<id>, /chapters/<slug>/<number>. Page images carry a token
// from the chapter's answer. Built with what Keiyoushi's SkyMangas extension for Mihon
// (src/es/skymangas) learned about the site.

// Raised when this file changes in a way users should get: the version is
// 1.<SKYMANGAS_REVISION>.<its own rev>.
const SKYMANGAS_REVISION = 0;

/**
 * @typedef {object} SkyMangasSite
 * @property {string} file
 * @property {string} id
 * @property {string} name
 * @property {string} site  https://host, no trailing slash
 * @property {string} api  https://api.<host>
 * @property {string[]} languages
 * @property {number} [rev]
 * @property {string} [icon]  a file in icons/, built in by tool/themes.py
 */

/** @param {SkyMangasSite} c @returns {Hon.Extension<number>} */
function skymangas(c) {
  const SITE = c.site.replace(/\/+$/, '');
  const BARE = SITE.replace(/^https?:\/\//, '').replace(/^www\./, '');
  const ROOT = c.api.replace(/\/+$/, '');
  const API = ROOT + '/api/v1';
  const API_HOST = ROOT.replace(/^https?:\/\//, '');
  const REF = { Referer: SITE + '/' };
  const seriesUrl = (/** @type {string} */ id) => SITE + '/manhua/' + id;
  const STATUS = /** @type {Record<number, string>} */ ({ 1: 'ongoing', 2: 'completed', 3: 'hiatus', 4: 'cancelled' });

  /** @param {string} path @param {ExtensionHost.FetchOptions['query']} [query] */
  async function api(path, query) {
    const r = await host.fetch(API + path, { query, headers: { ...REF, Accept: 'application/json' } });
    if (r.status === 404) throw host.error('notFound', 'Not on ' + c.name + ' (removed, or a wrong link).');
    if (r.status === 429) throw host.error('limit', c.name + ' asks to slow down. Try again in a minute.');
    if (!r.ok) throw host.error('site', c.name + ' answered ' + r.status + '.');
    return r.json();
  }

  /** @returns {Promise<{ genres: any[], tags: any[] }>} */
  async function options() {
    /** @type {any} */
    const kept = await host.cache.get('options');
    if (kept) return kept;
    const d = (await api('/manhuas/filters')).data || {};
    const out = { genres: d.genres || [], tags: d.tags || [] };
    await host.cache.set('options', out, 86400);
    return out;
  }

  /** @param {string | null | undefined} u */
  const img = (u) => (u ? { url: resolveUrl(String(u), ROOT + '/'), headers: REF } : undefined);
  const rev = c.rev || 0;

  return {
    manifest: {
      id: c.id,
      name: c.name,
      version: '1.' + SKYMANGAS_REVISION + '.' + rev,
      support: 'https://github.com/mtgims/hon-extensions',
      api: 1,
      description: 'Manhua, manhwa and manga in Spanish from ' + BARE,
      icon: c.icon,
      site: SITE + '/',
      languages: c.languages,
      hosts: [BARE, API_HOST],
      rateLimits: [{ host: API_HOST, requests: 3, seconds: 1, path: '^/api/v1/(?!images/)' }],
      links: [{ match: '^https?://(?:www\\.)?' + BARE.replace(/\./g, '\\.') + '/(?:manhua|leer)/([^/?#]+)', id: '$1' }],
      sorts: [
        { key: 'updated', label: 'Latest update' },
        { key: 'popular', label: 'Popular' },
        { key: 'latest', label: 'Newest' },
        { key: 'rating', label: 'Top rated' },
        { key: 'follows', label: 'Most followed' },
        { key: 'chapters', label: 'Most chapters' },
        { key: 'alpha', label: 'A–Z' },
      ],
      feeds: [
        { key: 'latest', label: 'Latest updates' },
        { key: 'popular', label: 'Popular' },
      ],
      filters: [
        {
          key: 'availability', type: 'select', label: 'Availability', default: 'readable',
          options: [['readable', 'With chapters'], ['all', 'All'], ['catalog_only', 'Without chapters']].map(([value, label]) => ({ value, label })),
        },
        {
          key: 'statusId', type: 'select', label: 'Status', default: '',
          options: [['', 'Any'], ['1', 'Ongoing'], ['2', 'Completed'], ['3', 'Hiatus'], ['4', 'Cancelled']].map(([value, label]) => ({ value, label })),
        },
        {
          key: 'originationId', type: 'select', label: 'Type', default: '',
          options: [['', 'Any'], ['1', 'Manhua'], ['2', 'Manhwa'], ['3', 'Manga']].map(([value, label]) => ({ value, label })),
        },
      ],
      capabilities: ['suggest'],
    },

    async search(q, cursor) {
      const page = cursor || 1;
      /** @type {Record<string, string | number>} */
      const p = { page, perPage: 24, sort: q.feed === 'popular' ? 'popular' : q.feed === 'latest' ? 'updated' : q.sort || 'updated' };
      if (q.text.trim()) p.q = q.text.trim();
      for (const k of ['availability', 'statusId', 'originationId']) if (q.filters[k]) p[k] = String(q.filters[k]);
      if (q.include.length) {
        const o = await options();
        /** @type {string[]} */
        const genres = [], tags = [];
        for (const t of q.include) {
          const at = t.indexOf(':'), ns = at < 0 ? 'genre' : t.slice(0, at), name = tagName(at < 0 ? t : t.slice(at + 1));
          const g = ns === 'genre' ? o.genres.find((x) => tagName(x.name) === name) : undefined;
          const tg = ns === 'tag' || (ns === 'genre' && !g) ? o.tags.find((x) => tagName(x.name) === name) : undefined;
          if (g) genres.push(String(g.id));
          else if (tg) tags.push(String(tg.id));
          else throw host.error('site', c.name + ' has no genre or tag "' + t + '".');
        }
        if (genres.length) p.genres = genres.join(',');
        if (tags.length) p.tags = tags.join(',');
      }
      const d = await api('/manhuas/search', p);
      const items = (d.data || []).map((/** @type {any} */ m) => ({
        id: String(m.slug), title: clean(m.title), url: seriesUrl(m.slug), kind: /** @type {const} */ ('series'), thumb: img(m.coverThumbUrl || m.coverUrl),
      }));
      return { items, next: page < Number(d.meta?.totalPages || 0) ? page + 1 : null };
    },

    async item(id) {
      const m = (await api('/manhuas/' + encodeURIComponent(id))).data;
      if (!m?.id) throw host.error('notFound', 'Not on ' + c.name + ' (removed, or a wrong link).');
      const tags = [];
      for (const g of m.genres || []) tags.push('genre:' + tagName(g.name));
      for (const t of m.tags || []) tags.push('tag:' + tagName(t.name));
      if (m.author) for (const a of String(m.author).split(/\s*,\s*/).filter(Boolean)) tags.push('author:' + tagName(a));
      if (m.artist) for (const a of String(m.artist).split(/\s*,\s*/).filter(Boolean)) tags.push('artist:' + tagName(a));
      if (m.originationName) tags.push('type:' + tagName(m.originationName));
      if (STATUS[m.statusId]) tags.push('status:' + STATUS[m.statusId]);
      /** @type {any[]} */
      const raw = [];
      for (let page = 1; page <= 100; page++) {
        const d = await api('/chapters/manhua/' + m.id, { page, perPage: 100, sort: 'asc' });
        raw.push(...(d.data || []));
        if (page >= Number(d.meta?.totalPages || 1)) break;
      }
      /** @type {Hon.Chapter[]} */
      const chapters = raw.map((ch) => {
        const num = String(ch.chapterNumber).replace(/\.0$/, '');
        const name = 'Capítulo ' + num + (clean(ch.title) ? ': ' + clean(ch.title) : '');
        const locked = ch.isPremium === true && ch.isUnlocked === false;
        return {
          id: num,
          title: locked ? 'Locked: ' + name : name,
          number: Number(ch.chapterNumber),
          posted: ch.publishedAt ? String(ch.publishedAt).slice(0, 10) : undefined,
          pages: Number(ch.pageCount) || undefined,
          language: c.languages[0],
          groups: clean(ch.groupNames) ? String(ch.groupNames).split(/\s*,\s*/).filter(Boolean) : undefined,
        };
      });
      chapters.sort((a, b) => (a.number ?? 0) - (b.number ?? 0));
      return {
        id,
        title: clean(m.title),
        altTitle: clean(m.titleAlt || m.titleOriginal) || undefined,
        thumb: img(m.coverUrl),
        url: seriesUrl(id),
        kind: 'series',
        category: m.originationName || undefined,
        tags: [...new Set(tags)],
        description: textOf(String(m.synopsis || '')) || undefined,
        chapters,
      };
    },

    async pages(req) {
      if (!req.chapter) throw host.error('site', 'Pick a chapter of this series.');
      const d = (await api('/chapters/' + encodeURIComponent(req.id) + '/' + encodeURIComponent(req.chapter))).data || {};
      /** @type {any[]} */
      const pages = (d.pages || []).slice().sort((/** @type {any} */ a, /** @type {any} */ b) => a.pageNumber - b.pageNumber);
      if (!pages.length) throw host.error('site', d.isUnlocked === false ? 'This chapter is locked on ' + c.name + ' (premium).' : c.name + ' has no pages for this chapter.');
      return pages.map((p) => ({ url: resolveUrl(String(p.imageUrl), ROOT + '/'), headers: REF }));
    },

    async suggest(text) {
      const t = tagName(text);
      const o = await options();
      return [...o.genres.map((g) => 'genre:' + tagName(g.name)), ...o.tags.map((g) => 'tag:' + tagName(g.name))]
        .filter((k) => k.slice(k.indexOf(':') + 1).includes(t)).slice(0, 20).map((tag) => ({ tag }));
    },

    tests: {
      async 'the latest list has covers, and a series opens with chapters and pages'() {
        const r = await this.search(query({ feed: 'latest' }), null);
        if (r.items.length < 10) throw new Error('only ' + r.items.length + ' listed');
        const item = await this.item(r.items[0].id);
        const free = (item.chapters || []).filter((/** @type {Hon.Chapter} */ ch) => !ch.title.startsWith('Locked'));
        if (!free.length) throw new Error('no free chapters');
        if (!(await this.pages({ id: item.id, chapter: free[0].id })).length) throw new Error('no pages');
      },
    },
  };
}

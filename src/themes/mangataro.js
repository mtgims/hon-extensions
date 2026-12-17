// @ts-check
// Sites on MangaTaro's WordPress engine: lists from /wp-json/manga/v1/load, series with new
// chapters from /wp-json/manga/v1/latest-chapters, a series from /wp-json/wp/v2/manga, chapters
// from /auth/manga-chapters, pages from /auth/chapter-content. Each site is a line in mangataro.sites.json. Built with what Keiyoushi's
// MangaTaro theme for Mihon (lib-multisrc/mangataro) learned about these sites.

// Raised when this file changes in a way users should get: every site's version is
// 1.<MANGATARO_REVISION>.<its own rev>.
const MANGATARO_REVISION = 1;

/**
 * @typedef {object} MangaTaroSite
 * @property {string} file
 * @property {string} id
 * @property {string} name
 * @property {string} site  https://host, no trailing slash
 * @property {string[]} languages
 * @property {number} [rev]
 * @property {string} [icon]  a file in icons/, built in by tool/themes.py
 * @property {string} [about]
 * @property {string[]} [moreHosts]  image hosts
 */

/** @param {MangaTaroSite} c @returns {Hon.Extension<number>} */
function mangataro(c) {
  const SITE = c.site.replace(/\/+$/, '');
  const BARE = SITE.replace(/^https?:\/\//, '').replace(/^www\./, '');
  const REF = { Referer: SITE + '/' };
  const XHR = { ...REF, Accept: 'application/json', 'X-Requested-With': 'XMLHttpRequest' };
  const seriesUrl = (/** @type {string} */ id) => SITE + '/manga/' + id + '/';

  /** @param {ExtensionHost.Response} r */
  function check(r) {
    if (r.status === 404) throw host.error('notFound', 'Not on ' + c.name + ' (removed, or a wrong link).');
    if (r.status === 429) throw host.error('limit', c.name + ' asks to slow down. Try again in a minute.');
    if (!r.ok) throw host.error('site', c.name + ' answered ' + r.status + '.');
    return r;
  }

  /** @param {string | null | undefined} href */
  const slugOf = (href) => /\/manga\/([^/?#]+)/.exec(String(href || ''))?.[1] || '';

  /** @param {string} s */
  const unescape = (s) => textOf(String(s || ''));

  const rev = c.rev || 0;

  return {
    manifest: {
      id: c.id,
      name: c.name,
      version: '1.' + MANGATARO_REVISION + '.' + rev,
      support: 'https://github.com/mtgims/hon-extensions',
      api: 1,
      description: (c.about || 'Manga, manhwa and manhua') + ' from ' + BARE,
      icon: c.icon,
      site: SITE + '/',
      languages: c.languages,
      hosts: [BARE, ...(c.moreHosts || [])],
      rateLimits: [{ host: BARE, requests: 2, seconds: 1 }],
      links: [{ match: '^https?://(?:www\\.)?' + BARE.replace(/\./g, '\\.') + '/manga/([^/?#]+)', id: '$1' }],
      sorts: [
        { key: 'update', label: 'Latest update' },
        { key: 'post', label: 'Recently added' },
        { key: 'popular', label: 'Popular' },
        { key: 'release', label: 'Release date' },
        { key: 'title', label: 'A–Z' },
      ],
      feeds: [
        { key: 'latest', label: 'Latest updates' },
        { key: 'popular', label: 'Popular' },
      ],
      filters: [
        {
          key: 'type', type: 'multiselect', label: 'Type', default: [], help: 'None picked = any',
          options: ['Manga', 'Manhwa', 'Manhua'].map((v) => ({ value: v, label: v })),
        },
        {
          key: 'status', type: 'multiselect', label: 'Status', default: [], help: 'None picked = any',
          options: ['Ongoing', 'Completed'].map((v) => ({ value: v, label: v })),
        },
      ],
    },

    async search(q, cursor) {
      const page = cursor || 1;
      if (q.include.length) throw host.error('site', c.name + ' searches by title, type and status only.');
      const filtered = q.text.trim() || [q.filters.type, q.filters.status].some((v) => Array.isArray(v) && v.length);
      const wanted = q.feed === 'popular' ? 'popular' : q.feed === 'latest' ? 'update' : q.sort || 'update';
      // The site's own "Latest update" sorts by when a series was added, so new series with no
      // chapters yet come first; its home page lists series by their newest chapter, but can't
      // narrow that list, so a search falls back to the newest series.
      if (wanted === 'update' && !filtered) {
        const r = check(await host.fetch(SITE + '/wp-json/manga/v1/latest-chapters', { method: 'POST', query: { page }, json: {}, headers: XHR }));
        const d = (await r.json()) || {};
        const rows = Array.isArray(d.data) ? d.data : [];
        const items = rows.filter((/** @type {any} */ m) => m.manga_type !== 'Novel' && slugOf(m.manga_permalink)).map((/** @type {any} */ m) => ({
          id: slugOf(m.manga_permalink), title: unescape(m.title), url: seriesUrl(slugOf(m.manga_permalink)), kind: /** @type {const} */ ('series'),
          thumb: m.cover ? { url: String(m.cover), headers: REF } : undefined,
        }));
        return { items, next: d.has_more && rows.length ? page + 1 : null };
      }
      const sort = wanted === 'update' ? 'post' : wanted;
      /** @param {unknown} v */
      const arr = (v) => JSON.stringify(Array.isArray(v) ? v.map(String) : []);
      const body = {
        page, search: q.text.trim(), years: '[]', genres: '[]', types: arr(q.filters.type), statuses: arr(q.filters.status),
        sort: sort + (sort === 'title' ? '_asc' : '_desc'), genreMatchMode: 'any',
      };
      const r = check(await host.fetch(SITE + '/wp-json/manga/v1/load', { method: 'POST', json: body, headers: XHR }));
      const rows = (await r.json()) || [];
      const items = rows.filter((/** @type {any} */ m) => m.type !== 'Novel' && slugOf(m.url)).map((/** @type {any} */ m) => ({
        id: slugOf(m.url), title: unescape(m.title), url: seriesUrl(slugOf(m.url)), kind: /** @type {const} */ ('series'),
        thumb: m.cover ? { url: String(m.cover), headers: REF } : undefined,
      }));
      return { items, next: rows.length ? page + 1 : null };
    },

    async item(id) {
      const r = check(await host.fetch(SITE + '/wp-json/wp/v2/manga', { query: { slug: id, _embed: '' }, headers: XHR }));
      const m = ((await r.json()) || [])[0];
      if (!m?.id) throw host.error('notFound', 'Not on ' + c.name + ' (removed, or a wrong link).');
      /** @type {any[][]} */
      const terms = m._embedded?.['wp:term'] || [];
      /** @param {string} tax */
      const termsOf = (tax) => (terms.find((g) => g[0]?.taxonomy === tax) || []).map((t) => unescape(t.name));
      const tags = [];
      for (const g of termsOf('post_tag')) tags.push('genre:' + tagName(g));
      for (const a of termsOf('manga_author')) tags.push('author:' + tagName(a));
      if (m.type && m.type !== 'manga') tags.push('type:' + tagName(m.type));
      /** @type {any[]} */
      const raw = [];
      for (let offset = 0; offset < 10000; offset += 500) {
        const cr = check(await host.fetch(SITE + '/auth/manga-chapters', { query: { manga_id: m.id, offset, limit: 500, order: 'DESC' }, headers: { ...XHR, Referer: seriesUrl(id) } }));
        const d = await cr.json();
        raw.push(...(d.chapters || []));
        if (!d.has_more) break;
      }
      /** @type {Hon.Chapter[]} */
      const chapters = raw.map((ch) => {
        const t = clean(ch.title);
        const name = 'Chapter ' + ch.chapter + (t && !/^(n\/a|—|-)$/i.test(t) ? ': ' + unescape(t) : '');
        const n = Number(ch.chapter);
        return {
          id: String(ch.id),
          title: name,
          number: Number.isFinite(n) ? n : undefined,
          posted: parseDate(ch.date),
          language: ch.language || c.languages[0],
          groups: ch.group_name ? [clean(ch.group_name)] : undefined,
        };
      });
      chapters.reverse();
      readingOrder(chapters);
      const cover = m._embedded?.['wp:featuredmedia']?.[0]?.source_url;
      return {
        id,
        title: unescape(m.title?.rendered),
        thumb: cover ? { url: String(cover), headers: REF } : undefined,
        url: seriesUrl(id),
        kind: 'series',
        category: m.type ? String(m.type) : undefined,
        tags: [...new Set(tags)],
        description: textOf(String(m.content?.rendered || '').replace(/<\/p>\s*<p[^>]*>/gi, '\n\n')) || undefined,
        chapters,
      };
    },

    async pages(req) {
      if (!req.chapter) throw host.error('site', 'Pick a chapter of this series.');
      const r = check(await host.fetch(SITE + '/auth/chapter-content', { query: { chapter_id: req.chapter }, headers: { ...XHR, Referer: seriesUrl(req.id) } }));
      /** @type {string[]} */
      const images = (await r.json()).images || [];
      if (!images.length) throw host.error('site', c.name + ' has no pages for this chapter.');
      return images.map((u) => ({ url: String(u), headers: REF }));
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

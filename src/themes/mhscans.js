// @ts-check
// MHScans (mhscans.com), from its HTML pages: /library (search, sort, filters), chapters from
// /comics/<slug>/chapters?page (X-Pages says how many), pages at /leer/<id>. Built with what
// Keiyoushi's MHScans extension for Mihon (src/es/mhscans) learned about the site.

// Raised when this file changes in a way users should get: the version is
// 1.<MHSCANS_REVISION>.<its own rev>.
const MHSCANS_REVISION = 1;

/**
 * @typedef {object} MHScansSite
 * @property {string} file
 * @property {string} id
 * @property {string} name
 * @property {string} site  https://host, no trailing slash
 * @property {string[]} languages
 * @property {number} [rev]
 * @property {string} [icon]  a file in icons/, built in by tool/themes.py
 */

/** @param {MHScansSite} c @returns {Hon.Extension<number>} */
function mhscans(c) {
  const SITE = c.site.replace(/\/+$/, '');
  const BARE = SITE.replace(/^https?:\/\//, '').replace(/^www\./, '');
  const REF = { Referer: SITE + '/' };
  const seriesUrl = (/** @type {string} */ id) => SITE + '/comics/' + id;
  const STATUS = /** @type {Record<string, string>} */ ({ 'en emisión': 'ongoing', completado: 'completed', 'en hiato': 'hiatus', cancelado: 'cancelled', cancelled: 'cancelled' });

  /** @param {string} url @param {ExtensionHost.FetchOptions['query']} [query] @param {Record<string, string>} [headers] */
  async function get(url, query, headers) {
    const r = await host.fetch(url, { query, headers: { ...REF, ...headers } });
    if (r.status === 404) throw host.error('notFound', 'Not on ' + c.name + ' (removed, or a wrong link).');
    if (r.status === 429) throw host.error('limit', c.name + ' asks to slow down. Try again in a minute.');
    if (!r.ok) throw host.error('site', c.name + ' answered ' + r.status + '.');
    return r;
  }

  /** @returns {Promise<string[]>} */
  async function genres() {
    /** @type {any} */
    const kept = await host.cache.get('genres');
    if (kept) return kept;
    const r = await get(SITE + '/library');
    const out = [...new Set((await r.select('a.dd-opt[href*="genre="]', { href: '@href' })).map((a) => {
      const v = /[?&]genre=([^&#]+)/.exec(String(a.href || ''))?.[1];
      return v ? decodeURIComponent(v.replace(/\+/g, ' ')) : '';
    }).filter(Boolean))];
    if (out.length) await host.cache.set('genres', out, 86400);
    return out;
  }

  /** @param {string | null | undefined} src */
  const thumb = (src) => (src ? { url: resolveUrl(String(src), SITE + '/'), headers: REF } : undefined);
  const rev = c.rev || 0;

  return {
    manifest: {
      id: c.id,
      name: c.name,
      version: '1.' + MHSCANS_REVISION + '.' + rev,
      support: 'https://github.com/mtgims/hon-extensions',
      api: 1,
      description: 'Manhwa and manhua in Spanish from ' + BARE,
      icon: c.icon,
      site: SITE + '/',
      languages: c.languages,
      hosts: [BARE],
      rateLimits: [{ host: BARE, requests: 3, seconds: 1, path: '^/(?!uploads/|wp-content/)' }],
      links: [{ match: '^https?://(?:www\\.)?' + BARE.replace(/\./g, '\\.') + '/comics/([^/?#]+)', id: '$1' }],
      sorts: [
        { key: 'updated', label: 'Latest update' },
        { key: 'views', label: 'Most viewed' },
        { key: 'latest', label: 'Newest' },
        { key: 'rating', label: 'Top rated' },
        { key: 'title', label: 'A–Z' },
      ],
      feeds: [
        { key: 'latest', label: 'Latest updates' },
        { key: 'popular', label: 'Popular' },
      ],
      filters: [
        {
          key: 'type', type: 'select', label: 'Type', default: '',
          options: [['', 'Any'], ['Manhwa', 'Manhwa'], ['Manhua', 'Manhua'], ['Manga', 'Manga']].map(([value, label]) => ({ value, label })),
        },
      ],
      capabilities: ['suggest'],
    },

    async search(q, cursor) {
      const page = cursor || 1;
      /** @type {Record<string, string | number>} */
      const p = { page, sort: q.feed === 'popular' ? 'views' : q.feed === 'latest' ? 'updated' : q.sort || 'updated' };
      if (q.text.trim()) p.q = q.text.trim();
      if (q.filters.type) p.type = String(q.filters.type);
      if (q.include.length > 1) throw host.error('site', c.name + ' searches one genre at a time.');
      for (const t of q.include) {
        const at = t.indexOf(':'), ns = at < 0 ? 'genre' : t.slice(0, at), name = tagName(at < 0 ? t : t.slice(at + 1));
        if (ns !== 'genre' && ns !== 'tag') throw host.error('site', c.name + ' searches by genre only, not "' + t + '".');
        const g = (await genres()).find((x) => tagName(x) === name);
        if (!g) throw host.error('site', c.name + ' has no genre "' + name + '".');
        p.genre = g;
      }
      const r = await get(SITE + '/library', p);
      const rows = await r.select('div.lib-grid > a[href^="/comics/"]', { href: '@href', title: 'p', src: 'img@src', badge: 'div.comic-cover ~ span' });
      /** @type {Hon.Item[]} */
      const items = [];
      for (const row of rows) {
        const id = /\/comics\/([^/?#]+)/.exec(String(row.href || ''))?.[1];
        if (id && clean(row.badge) !== 'Novel') items.push({ id, title: clean(row.title), url: seriesUrl(id), kind: 'series', thumb: thumb(row.src) });
      }
      const more = (await r.select('nav.lib-pagination a[aria-label="Siguiente"]')).length > 0;
      return { items, next: more ? page + 1 : null };
    },

    async item(id) {
      const url = seriesUrl(id);
      const r = await get(url);
      const [d] = await r.select('html', { title: 'h1', desc: '#comic-description', status: '.comic-meta__status' });
      const title = clean(d?.title);
      if (!title) throw host.error('notFound', 'Not on ' + c.name + ' (removed, or a wrong link).');
      // Other series' covers share the class further down: the one named after this series.
      const covers = await r.select('img.comic-cover__img', { src: '@src', alt: '@alt' });
      const cover = (covers.find((i) => clean(i.alt) === title) || covers[0])?.src;
      const tags = (await r.select('.comic-chips li')).map((g) => 'genre:' + tagName(g.text));
      const st = STATUS[clean(d?.status).toLowerCase()];
      if (st) tags.push('status:' + st);
      /** @type {Hon.Chapter[]} */
      const chapters = [];
      const XHR = { 'X-Requested-With': 'XMLHttpRequest', Referer: url };
      /** @param {ExtensionHost.Response} cr @returns {Promise<Hon.Chapter[]>} */
      const rowsOf = async (cr) => (await cr.select('a[data-chapter-num]', { href: '@href', num: '@data-chapter-num', label: '@data-chapter-label', name: '[data-cl-title]', date: '[data-cl-title] + div > span' })).map((row) => {
        const name = clean(row.name || row.label);
        const free = /\/leer\/([^/?#]+)/.exec(String(row.href || ''))?.[1];
        const n = Number(row.num);
        return {
          id: free || 'locked-' + row.num,
          title: free ? name : 'Locked: ' + name,
          number: Number.isFinite(n) ? n : chapterNumber(name, ''),
          posted: parseDate(row.date, 'mdy'),
          language: c.languages[0],
        };
      });
      const first = await get(url + '/chapters', { page: 1 }, XHR);
      const pages = Math.min(100, Number(first.headers['x-pages'] || 1) || 1);
      chapters.push(...await rowsOf(first));
      const rest = await Promise.all(Array.from({ length: pages - 1 }, async (_, i) => rowsOf(await get(url + '/chapters', { page: i + 2 }, XHR))));
      for (const list of rest) chapters.push(...list);
      chapters.sort((a, b) => (a.number ?? 0) - (b.number ?? 0));
      return {
        id,
        title,
        thumb: thumb(cover),
        url,
        kind: 'series',
        tags: [...new Set(tags)],
        description: clean(d?.desc) || undefined,
        chapters,
      };
    },

    async pages(req) {
      if (!req.chapter) throw host.error('site', 'Pick a chapter of this series.');
      if (req.chapter.startsWith('locked-')) throw host.error('site', 'This chapter is locked on ' + c.name + ' (sign-in or early access on the site).');
      const url = SITE + '/leer/' + req.chapter;
      const r = await get(url);
      const urls = (await r.select('img.page-img', { src: '@src', data: '@data-src' })).map((i) => resolveUrl(String(i.data || i.src || ''), url)).filter((u) => /^https?:/.test(u));
      if (!urls.length) throw host.error('site', c.name + ' has no pages for this chapter.');
      return urls.map((u) => ({ url: u, headers: REF }));
    },

    async suggest(text) {
      const t = tagName(text);
      return (await genres()).filter((g) => tagName(g).includes(t)).slice(0, 20).map((g) => ({ tag: 'genre:' + tagName(g) }));
    },

    tests: {
      async 'the latest list has covers, and a series opens with a free chapter'() {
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

// @ts-check
// EternalMangas, from its HTML pages: the catalogue at /series, each series' chapters in a JSON
// payload on its page. Built with what Keiyoushi's EternalMangas extension for Mihon
// (src/es/eternalmangas) learned about the site.

// Raised when this file changes in a way users should get: the version is
// 1.<ETERNAL_REVISION>.<its own rev>.
const ETERNAL_REVISION = 0;

/**
 * @typedef {object} EternalSite
 * @property {string} file
 * @property {string} id
 * @property {string} name
 * @property {string} site  https://host, no trailing slash
 * @property {string[]} languages
 * @property {number} [rev]
 * @property {string} [icon]  a file in icons/, built in by tool/themes.py
 */

/** @param {EternalSite} c @returns {Hon.Extension<number>} */
function eternalmangas(c) {
  const SITE = c.site.replace(/\/+$/, '');
  const BARE = SITE.replace(/^https?:\/\//, '').replace(/^www\./, '');
  const REF = { Referer: SITE + '/' };
  const seriesUrl = (/** @type {string} */ id) => SITE + '/series/' + id;
  const STATUS = /** @type {Record<string, string>} */ ({ 'en emisión': 'ongoing', finalizado: 'completed', pausado: 'hiatus', cancelado: 'cancelled', abandonado: 'dropped' });

  /** @param {string} url @param {ExtensionHost.FetchOptions['query']} [query] */
  async function get(url, query) {
    const r = await host.fetch(url, { query, headers: REF });
    if (r.status === 404) throw host.error('notFound', 'Not on ' + c.name + ' (removed, or a wrong link).');
    if (r.status === 429) throw host.error('limit', c.name + ' asks to slow down. Try again in a minute.');
    if (!r.ok) throw host.error('site', c.name + ' answered ' + r.status + '.');
    return r;
  }

  /** @param {string | null | undefined} href */
  const idOf = (href) => /\/series\/([^/?#]+)/.exec(String(href || ''))?.[1];

  /** The catalogue's own search options, from its form. @returns {Promise<Record<string, Array<{ value: string, name: string }>>>} */
  async function options() {
    /** @type {any} */
    const kept = await host.cache.get('options');
    if (kept) return kept;
    const r = await get(SITE + '/series');
    /** @type {Record<string, Array<{ value: string, name: string }>>} */
    const out = {};
    for (const name of ['type', 'status', 'genre']) {
      out[name] = (await r.select('form select[name="' + name + '"] option', { value: '@value', text: '' })).filter((o) => o.value && o.value !== 'novel').map((o) => ({ value: String(o.value), name: clean(o.text) }));
    }
    await host.cache.set('options', /** @type {any} */ (out), 86400);
    return out;
  }

  const rev = c.rev || 0;

  return {
    manifest: {
      id: c.id,
      name: c.name,
      version: '1.' + ETERNAL_REVISION + '.' + rev,
      support: 'https://github.com/mtgims/hon-extensions',
      api: 1,
      description: 'Manga, manhwa and manhua in Spanish from ' + BARE,
      icon: c.icon,
      site: SITE + '/',
      languages: c.languages,
      hosts: [BARE, 'storage.' + BARE],
      rateLimits: [{ host: BARE, requests: 2, seconds: 1 }, { host: 'storage.' + BARE, requests: 3, seconds: 1 }],
      links: [{ match: '^https?://(?:www\\.)?' + BARE.replace(/\./g, '\\.') + '/series/([^/?#]+)', id: '$1' }],
      feeds: [
        { key: 'latest', label: 'Latest updates' },
        { key: 'popular', label: 'Popular' },
      ],
      filters: [
        {
          key: 'type', type: 'select', label: 'Type', default: '',
          options: [['', 'Any'], ['manga', 'Manga'], ['manhwa', 'Manhwa'], ['manhua', 'Manhua'], ['bl_manhwa', 'BL manhwa'], ['manhwa_bl', 'Manhwa BL'], ['manhua_bl', 'Manhua BL'], ['bl_sin_censura', 'BL sin censura']].map(([value, label]) => ({ value, label })),
        },
        {
          key: 'status', type: 'select', label: 'Status', default: '',
          options: [['', 'Any'], ['ongoing', 'Ongoing'], ['completed', 'Completed'], ['hiatus', 'Hiatus'], ['cancelled', 'Cancelled'], ['dropped', 'Dropped'], ['coming_soon', 'Coming soon']].map(([value, label]) => ({ value, label })),
        },
      ],
      capabilities: ['suggest'],
    },

    async search(q, cursor) {
      const page = cursor || 1;
      if (q.feed === 'popular') {
        if (page > 1) return { items: [] };
        const r = await get(SITE + '/');
        const rows = await r.select('a.em-popular-card', { href: '@href', alt: 'img@alt', src: 'img@src' });
        /** @type {Map<string, Hon.Item>} */
        const seen = new Map();
        for (const row of rows) {
          const id = idOf(row.href);
          if (id && !seen.has(id)) seen.set(id, { id, title: clean(row.alt), url: seriesUrl(id), kind: 'series', thumb: row.src ? { url: String(row.src), headers: REF } : undefined });
        }
        return { items: [...seen.values()] };
      }
      /** @type {Record<string, string | number>} */
      const p = { page };
      if (q.text.trim()) p.search = q.text.trim();
      if (q.filters.type) p.type = String(q.filters.type);
      if (q.filters.status) p.status = String(q.filters.status);
      if (q.include.length > 1) throw host.error('site', c.name + ' searches one genre at a time.');
      for (const t of q.include) {
        const at = t.indexOf(':'), ns = at < 0 ? 'genre' : t.slice(0, at), name = tagName(at < 0 ? t : t.slice(at + 1));
        if (ns !== 'genre' && ns !== 'tag') throw host.error('site', c.name + ' searches by genre only, not "' + t + '".');
        const g = (await options()).genre.find((x) => tagName(x.name) === name);
        if (!g) throw host.error('site', c.name + ' has no genre "' + name + '".');
        p.genre = g.value;
      }
      const r = await get(SITE + '/series', p);
      const rows = await r.select('a.em-series-catalog-card', { href: '@href', alt: 'img@alt', src: 'img@src', type: '.em-series-type-badge' });
      const items = rows.filter((row) => clean(row.type) !== 'Novela' && idOf(row.href)).map((row) => ({
        id: /** @type {string} */ (idOf(row.href)), title: clean(row.alt), url: seriesUrl(/** @type {string} */ (idOf(row.href))), kind: /** @type {const} */ ('series'),
        thumb: row.src ? { url: String(row.src), headers: REF } : undefined,
      }));
      const more = (await r.select('a[rel=next]')).length > 0;
      return { items, next: more && rows.length ? page + 1 : null };
    },

    async item(id) {
      const url = seriesUrl(id);
      const r = await get(url);
      const html = await r.text();
      const [d] = await r.select('html', { title: 'h1', cover: 'img.em-cover-lg@src', og: 'meta[property="og:image"]@content' });
      const title = clean(d?.title);
      if (!title) throw host.error('notFound', 'Not on ' + c.name + ' (removed, or a wrong link).');
      const tags = [];
      for (const g of await r.select('#tab-sinopsis .em-badge')) tags.push('genre:' + tagName(g.text));
      const type = textOf(/<strong[^>]*>\s*Tipo:\s*<\/strong>([\s\S]*?)<\/li>/i.exec(html)?.[1] || '');
      const status = textOf(/<strong[^>]*>\s*Estado:\s*<\/strong>([\s\S]*?)<\/li>/i.exec(html)?.[1] || '').toLowerCase();
      if (type) tags.push('type:' + tagName(type));
      if (STATUS[status]) tags.push('status:' + STATUS[status]);
      /** @type {string[]} */
      const teams = [];
      for (const a of await r.select('#tab-sinopsis a[href*="/teams/"]')) if (clean(a.text)) teams.push(clean(a.text));
      const payload = /<script[^>]*id="em-v2-payload"[^>]*>([\s\S]*?)<\/script>/.exec(html)?.[1];
      /** @type {any[]} */
      const raw = payload ? JSON.parse(payload).content?.chapters || [] : [];
      const now = Date.now();
      /** @type {Hon.Chapter[]} */
      const chapters = [];
      for (const ch of raw) {
        const href = String(ch.url?.url || '');
        const slug = /\/series\/[^/]+\/([^/?#]+)/.exec(href)?.[1];
        if (!slug) continue;
        const name = clean(ch.title);
        const locked = ch.is_locked === true || (ch.unlock_at && Date.parse(ch.unlock_at) > now);
        const n = Number(ch.number);
        chapters.push({
          id: slug,
          title: locked ? 'Locked: ' + name : name,
          number: Number.isFinite(n) ? n : chapterNumber(name, slug),
          posted: ch.published_at ? String(ch.published_at).slice(0, 10) : undefined,
          language: c.languages[0],
          groups: teams.length ? teams : undefined,
        });
      }
      chapters.sort((a, b) => (a.number ?? 0) - (b.number ?? 0));
      const cover = d?.cover || d?.og;
      const alt = textOf(/<p[^>]*>([^<]*)<\/p>\s*<h1/.exec(html)?.[1] || '');
      const desc = textOf((await r.select('#resume-content'))[0]?.html || '');
      return {
        id,
        title,
        altTitle: alt || undefined,
        thumb: cover ? { url: String(cover), headers: REF } : undefined,
        url,
        kind: 'series',
        category: type || undefined,
        tags: [...new Set(tags)],
        description: desc || undefined,
        chapters,
      };
    },

    async pages(req) {
      if (!req.chapter) throw host.error('site', 'Pick a chapter of this series.');
      const url = seriesUrl(req.id) + '/' + req.chapter;
      const r = await get(url);
      const urls = (await r.select('#em-reader-pages img.em-reader-img, img.em-reader-img', { src: '@src', data: '@data-src' })).map((i) => String(i.data || i.src || '')).filter((u) => /^https?:/.test(u));
      if (!urls.length) throw host.error('site', 'This chapter is locked on ' + c.name + ', or has no pages.');
      return [...new Set(urls)].map((u) => ({ url: u, headers: { Referer: url } }));
    },

    async suggest(text) {
      const t = tagName(text);
      return (await options()).genre.filter((g) => tagName(g.name).includes(t)).slice(0, 20).map((g) => ({ tag: 'genre:' + tagName(g.name) }));
    },

    tests: {
      async 'the catalogue has covers, and a series opens with chapters and pages'() {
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

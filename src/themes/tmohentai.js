// @ts-check
// TMOHentai's copy (tmohentai.app): galleries from /biblioteca (title, tags by id, content), each
// read at /view_uploads/<id>. Built with what Keiyoushi's TMOHentai (unoriginal) extension for
// Mihon (src/es/tmohentaiunoriginal) learned about the site.

// Raised when this file changes in a way users should get: the version is
// 1.<TMOHENTAI_REVISION>.<its own rev>.
const TMOHENTAI_REVISION = 1;

/**
 * @typedef {object} TmoHentaiSite
 * @property {string} file
 * @property {string} id
 * @property {string} name
 * @property {string} site  https://host, no trailing slash
 * @property {string[]} languages
 * @property {boolean} [adult]  everything on the site is
 * @property {number} [rev]
 * @property {string} [icon]  a file in icons/, built in by tool/themes.py
 */

/** @param {TmoHentaiSite} c @returns {Hon.Extension<number>} */
function tmohentai(c) {
  const SITE = c.site.replace(/\/+$/, '');
  const BARE = SITE.replace(/^https?:\/\//, '').replace(/^www\./, '');
  const REF = { Referer: SITE + '/' };

  /** @param {string} url @param {ExtensionHost.FetchOptions['query']} [query] */
  async function get(url, query) {
    const r = await host.fetch(url, { query, headers: REF });
    if (r.status === 404) throw host.error('notFound', 'Not on ' + c.name + ' (removed, or a wrong link).');
    if (r.status === 429) throw host.error('limit', c.name + ' asks to slow down. Try again in a minute.');
    if (!r.ok) throw host.error('site', c.name + ' answered ' + r.status + '.');
    return r;
  }

  /** The library form's tags, name → id. @returns {Promise<Record<string, string>>} */
  async function tagIds() {
    /** @type {any} */
    const kept = await host.cache.get('tags');
    if (kept) return kept;
    const r = await get(SITE + '/biblioteca');
    /** @type {Record<string, string>} */
    const out = {};
    for (const l of await r.select('label.genre-pill-check', { name: '@data-tag-name', id: 'input@value' })) {
      if (l.name && l.id) out[tagName(String(l.name))] = String(l.id);
    }
    await host.cache.set('tags', /** @type {any} */ (out), 86400);
    return out;
  }

  /** @param {string | null | undefined} href @returns {string | undefined} */
  const idOf = (href) => {
    const m = /\/library\/([^/]+)\/(\d+)(?:\/([^/?#]*))?/.exec(String(href || ''));
    return m ? m[1] + '/' + m[2] + (m[3] ? '/' + m[3] : '') : undefined;
  };
  const numOf = (/** @type {string} */ id) => /(?:^|\/)(\d+)(?:\/|$)/.exec(id)?.[1] || id;

  /** The reader's page images, kept a few minutes so opening a gallery and reading it fetch once. @param {string} id @returns {Promise<string[]>} */
  async function readerPages(id) {
    const key = 'pages:' + numOf(id);
    /** @type {any} */
    const kept = await host.cache.get(key);
    if (kept) return kept;
    const r = await get(SITE + '/view_uploads/' + numOf(id));
    const urls = (await r.select('#reader-wrap .reader-img-wrap img', { src: '@src', data: '@data-src', orig: '@data-original' })).map((i) => String(i.data || i.orig || i.src || '')).filter((u) => /^https?:/.test(u));
    if (urls.length) await host.cache.set(key, urls, 600);
    return urls;
  }

  const rev = c.rev || 0;

  return {
    manifest: {
      id: c.id,
      name: c.name,
      version: '1.' + TMOHENTAI_REVISION + '.' + rev,
      support: 'https://github.com/mtgims/hon-extensions',
      api: 1,
      description: 'Hentai manga and doujinshi in Spanish from ' + BARE,
      icon: c.icon,
      site: SITE + '/',
      languages: c.languages,
      ...(c.adult ? { adult: true } : {}),
      hosts: [BARE, 'storage.' + BARE],
      rateLimits: [{ host: BARE, requests: 1, seconds: 1 }, { host: 'storage.' + BARE, requests: 4, seconds: 1 }],
      links: [{ match: '^https?://(?:www\\.)?' + BARE.replace(/\./g, '\\.') + '/library/([^/?#]+/\\d+(?:/[^/?#]+)?)', id: '$1' }],
      sorts: [
        { key: 'creation', label: 'Newest' },
        { key: 'likes_count', label: 'Popular' },
        { key: 'score', label: 'Top rated' },
        { key: 'alphabetically', label: 'A–Z' },
        { key: 'release_date', label: 'Release date' },
      ],
      feeds: [
        { key: 'latest', label: 'Latest' },
        { key: 'popular', label: 'Popular' },
      ],
      filters: [
        {
          key: 'content', type: 'select', label: 'Content', default: '',
          options: [['', 'Any'], ['yaoi', 'Yaoi'], ['yuri', 'Yuri'], ['futanari', 'Futanari'], ['sole-female', 'Sole female'], ['sole-male', 'Sole male'], ['vanilla', 'Vanilla'], ['ntr', 'NTR'], ['uncensored', 'Uncensored']].map(([value, label]) => ({ value, label })),
        },
      ],
      capabilities: ['suggest'],
    },

    async search(q, cursor) {
      const page = cursor || 1;
      const sort = q.feed === 'popular' ? 'likes_count' : q.feed === 'latest' ? 'creation' : q.sort || 'creation';
      /** @type {string[]} */
      const parts = ['page=' + page, 'order_item=' + sort, 'order_dir=' + (sort === 'alphabetically' ? 'asc' : 'desc')];
      if (q.text.trim()) parts.push('title=' + encodeURIComponent(q.text.trim()));
      if (q.filters.content) parts.push('content=' + encodeURIComponent(String(q.filters.content)));
      if (q.include.length) {
        const ids = await tagIds();
        for (const t of q.include) {
          const at = t.indexOf(':'), ns = at < 0 ? 'tag' : t.slice(0, at), name = tagName(at < 0 ? t : t.slice(at + 1));
          if (ns !== 'tag' && ns !== 'genre') throw host.error('site', c.name + ' searches by tag only, not "' + t + '".');
          if (!ids[name]) throw host.error('site', c.name + ' has no tag "' + name + '".');
          parts.push('tags%5B%5D=' + ids[name]);
        }
      }
      const r = await get(SITE + '/biblioteca?' + parts.join('&'));
      const rows = await r.select('a.manga-card[href*="/library/"]', { href: '@href', title: 'h3.manga-card__title', alt: '@title', src: 'img.manga-card__cover@src' });
      /** @type {Hon.Item[]} */
      const items = [];
      for (const row of rows) {
        const id = idOf(row.href);
        if (!id) continue;
        items.push({ id, title: clean(row.title || row.alt), url: SITE + '/library/' + id, kind: 'gallery', thumb: row.src ? { url: String(row.src), headers: REF } : undefined });
      }
      const more = (await r.select('ul.pagination li.active + li a[href*="page="]')).length > 0;
      return { items, next: more ? page + 1 : null };
    },

    async item(id) {
      const url = SITE + '/library/' + id;
      const r = await get(url);
      const [d] = await r.select('html', { title: 'h1#md-title', cover: 'img#md-cover@src', status: '.md-cover-card__status', syn: '.md-info-row--synopsis .md-info-row__value p' });
      const title = clean(d?.title);
      if (!title) throw host.error('notFound', 'Not on ' + c.name + ' (removed, or a wrong link).');
      const tags = [];
      for (const t of await r.select('#md-tags-list span.label-info')) tags.push('tag:' + tagName(t.text));
      for (const a of await r.select('.md-badge--author')) if (clean(a.text)) tags.push('artist:' + tagName(a.text));
      const st = clean(d?.status).toLowerCase();
      if (/complete/.test(st)) tags.push('status:completed');
      else if (/ongoing/.test(st)) tags.push('status:ongoing');
      const type = /\/library\/([^/]+)\//.exec(url)?.[1];
      const pages = (await readerPages(id)).length;
      return {
        id,
        title,
        thumb: d?.cover ? { url: String(d.cover), headers: REF } : undefined,
        url,
        kind: 'gallery',
        pages: pages || undefined,
        category: type ? type[0].toUpperCase() + type.slice(1) : undefined,
        tags: [...new Set(tags)],
        description: clean(d?.syn) || undefined,
      };
    },

    async pages(req) {
      const urls = await readerPages(req.id);
      if (!urls.length) throw host.error('site', c.name + ' has no pages for this gallery.');
      return urls.map((u) => ({ url: u, headers: { Referer: SITE + '/view_uploads/' + numOf(req.id) } }));
    },

    async suggest(text) {
      const t = tagName(text);
      return Object.keys(await tagIds()).filter((n) => n.includes(t)).slice(0, 20).map((n) => ({ tag: 'tag:' + n }));
    },

    tests: {
      async 'the latest list has covers, and a gallery opens with pages'() {
        const r = await this.search(query({ feed: 'latest' }), null);
        if (r.items.length < 10) throw new Error('only ' + r.items.length + ' listed');
        const item = await this.item(r.items[0].id);
        if (!item.title) throw new Error('no title');
        if (!(await this.pages({ id: item.id, chapter: null, index: 0, attempt: 0, original: false })).length) throw new Error('no pages');
      },
    },
  };
}

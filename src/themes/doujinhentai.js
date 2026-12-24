// @ts-check
// DoujinHentai (doujinhentai.net), from its HTML pages: lists at /lista-manga-hentai (by category,
// tag, artist or author as paths), chapters on the series page, pages from the reader's pageUrls.
// Built with what Keiyoushi's DoujinHentai extension for Mihon (src/es/doujinhentai) learned.

// Raised when this file changes in a way users should get: the version is
// 1.<DOUJINHENTAI_REVISION>.<its own rev>.
const DOUJINHENTAI_REVISION = 1;

/**
 * @typedef {object} DoujinHentaiSite
 * @property {string} file
 * @property {string} id
 * @property {string} name
 * @property {string} site  https://host, no trailing slash
 * @property {string[]} languages
 * @property {boolean} [adult]  everything on the site is
 * @property {number} [rev]
 * @property {string} [icon]  a file in icons/, built in by tool/themes.py
 * @property {string[]} [moreHosts]  image hosts
 */

/** @param {DoujinHentaiSite} c @returns {Hon.Extension<number>} */
function doujinhentai(c) {
  const SITE = c.site.replace(/\/+$/, '');
  const BARE = SITE.replace(/^https?:\/\//, '').replace(/^www\./, '');
  const REF = { Referer: SITE + '/' };
  const LIST = SITE + '/lista-manga-hentai';
  const seriesUrl = (/** @type {string} */ id) => SITE + '/manga-hentai/' + id;
  const CATEGORIES = [
    'ahegao', 'anal', 'bikini', 'casadas', 'chica-con-pene', 'cosplay', 'doble-penetracion', 'ecchi', 'embarazada', 'enfermera',
    'escolares', 'full-colo', 'futanari', 'grandes-pechos', 'harem', 'incesto', 'interracial', 'juguetes-sexuales', 'lolicon',
    'maduras', 'mamadas', 'masturbacion', 'milf', 'orgias', 'profesores', 'romance', 'shota', 'sin-censura', 'sirvientas',
    'tentaculos', 'tetonas', 'virgenes', 'yaoi', 'yuri',
  ];

  /** @param {string} url @param {ExtensionHost.FetchOptions['query']} [query] */
  async function get(url, query) {
    const r = await host.fetch(url, { query, headers: REF });
    if (r.status === 404) throw host.error('notFound', 'Not on ' + c.name + ' (removed, or a wrong link).');
    if (r.status === 429) throw host.error('limit', c.name + ' asks to slow down. Try again in a minute.');
    if (!r.ok) throw host.error('site', c.name + ' answered ' + r.status + '.');
    return r;
  }

  /** @param {string | null | undefined} src */
  const thumb = (src) => (src ? { url: String(src), headers: REF } : undefined);
  /** @param {string} name */
  const slug = (name) => slugify(name).replace(/-/g, ' ').trim().replace(/ /g, '%20');
  const rev = c.rev || 0;

  return {
    manifest: {
      id: c.id,
      name: c.name,
      version: '1.' + DOUJINHENTAI_REVISION + '.' + rev,
      support: 'https://github.com/mtgims/hon-extensions',
      api: 1,
      description: 'Hentai manga, doujinshi and comics in Spanish from ' + BARE,
      icon: c.icon,
      site: SITE + '/',
      languages: c.languages,
      ...(c.adult ? { adult: true } : {}),
      hosts: [BARE, ...(c.moreHosts || [])],
      rateLimits: [{ host: BARE, requests: 2, seconds: 1 }],
      links: [{ match: '^https?://(?:www\\.)?' + BARE.replace(/\./g, '\\.') + '/manga-hentai/([^/?#]+)', id: '$1' }],
      sorts: [
        { key: 'last', label: 'Newest' },
        { key: 'views', label: 'Most viewed' },
        { key: 'alphabet', label: 'A–Z' },
      ],
      feeds: [
        { key: 'latest', label: 'Latest' },
        { key: 'popular', label: 'Popular' },
      ],
      filters: [
        {
          key: 'type', type: 'select', label: 'Type', default: '', help: 'Only without text or tags',
          options: [['', 'Any'], ['doujin', 'Doujin'], ['manga', 'Manga'], ['comic', 'Comic']].map(([value, label]) => ({ value, label })),
        },
      ],
      capabilities: ['suggest'],
    },

    async search(q, cursor) {
      const page = cursor || 1;
      const text = q.text.trim();
      if (q.include.length > 1 || (text && q.include.length)) throw host.error('site', c.name + ' searches by title or by one tag at a time.');
      let url = LIST;
      /** @type {Record<string, string | number>} */
      const p = { page };
      if (text) p.search = text;
      else if (q.include.length) {
        const t = q.include[0], at = t.indexOf(':'), ns = at < 0 ? 'category' : t.slice(0, at), name = at < 0 ? t : t.slice(at + 1);
        if (ns === 'category' || ns === 'genre') url = LIST + '/category/' + slugify(name);
        else if (ns === 'tag') url = LIST + '/tag/' + slugify(name);
        else if (ns === 'artist') url = LIST + '/artist/' + slug(name);
        else if (ns === 'author') url = LIST + '/author/' + slug(name);
        else throw host.error('site', c.name + ' searches by category, tag, artist or author, not "' + t + '".');
      } else if (q.filters.type && !q.feed) url = SITE + '/lista-de-' + String(q.filters.type);
      else p.orderby = q.feed === 'popular' ? 'views' : q.feed === 'latest' ? 'last' : q.sort || 'last';
      const r = await get(url, p);
      const rows = await r.select('div.group.bg-white.rounded-2xl a.block', { href: '@href', title: 'h3.font-bold', src: 'img@src', data: 'img@data-src' });
      /** @type {Hon.Item[]} */
      const items = [];
      for (const row of rows) {
        const id = /\/manga-hentai\/([^/?#]+)/.exec(String(row.href || ''))?.[1];
        if (id && row.title) items.push({ id, title: clean(row.title), url: seriesUrl(id), kind: 'series', thumb: thumb(row.src || row.data) });
      }
      const more = (await r.select('a[rel=next]')).length > 0;
      return { items, next: more ? page + 1 : null };
    },

    async item(id) {
      const url = seriesUrl(id);
      const r = await get(url);
      const [d] = await r.select('main#main-content, body', { title: 'h1', prose: 'div.prose', status: 'span[aria-label^="Estado"]', cover: 'figure img@src' });
      const title = clean(d?.title);
      if (!title) throw host.error('notFound', 'Not on ' + c.name + ' (removed, or a wrong link).');
      const tags = [];
      for (const a of await r.select('a[rel=author]')) if (clean(a.text)) tags.push('author:' + tagName(a.text));
      for (const a of await r.select('main a[href*="/lista-manga-hentai/artist/"]')) if (clean(a.text)) tags.push('artist:' + tagName(a.text));
      for (const a of await r.select('a[rel=tag][href*="/category/"]')) tags.push('category:' + tagName(a.text));
      for (const a of await r.select('a[rel=tag][href*="/tag/"]')) {
        const t = clean(a.text).replace(/^#/, '');
        if (t) tags.push('tag:' + tagName(t));
      }
      const st = clean(d?.status).toLowerCase();
      if (/complet/.test(st)) tags.push('status:completed');
      else if (/ongoing|en curso/.test(st)) tags.push('status:ongoing');
      const rows = await r.select('div.flex.items-center.gap-4.p-3.mb-2.border.rounded-lg', { href: 'div.flex-1 a@href', name: 'div.flex-1 a', sub: 'div.flex-1 div.text-sm.font-medium', by: 'div.text-sm.text-right a[href*="/user/"]' });
      /** @type {Hon.Chapter[]} */
      const chapters = [];
      for (const row of rows) {
        const ch = new RegExp('/manga-hentai/' + id.replace(/[.*+?^${}()|[\]\\]/g, '\\$&') + '/([^/?#]+)').exec(String(row.href || ''))?.[1];
        if (!ch) continue;
        const base = clean(row.name).replace(/^Leer\s+/, '');
        const sub = clean(row.sub);
        const name = sub && sub !== base && sub !== title ? base + ': ' + sub : base;
        chapters.push({ id: ch, title: name, number: chapterNumber(base, ch), language: c.languages[0], groups: clean(row.by) ? [clean(row.by)] : undefined });
      }
      if (chapters.length > 1 && (chapters[0].number ?? 0) > (chapters[chapters.length - 1].number ?? 0)) chapters.reverse();
      readingOrder(chapters);
      return {
        id,
        title,
        thumb: thumb(d?.cover),
        url,
        kind: 'series',
        tags: [...new Set(tags)],
        description: clean(d?.prose) || undefined,
        chapters,
      };
    },

    async pages(req) {
      if (!req.chapter) throw host.error('site', 'Pick a chapter of this series.');
      const url = seriesUrl(req.id) + '/' + req.chapter;
      const r = await get(url);
      const html = await r.text();
      const json = /const pageUrls\s*=\s*(\{[^;]+\})/.exec(html)?.[1];
      /** @type {string[]} */
      let urls = [];
      if (json) {
        /** @type {Record<string, string>} */
        const map = JSON.parse(json);
        urls = Object.keys(map).sort((a, b) => Number(a) - Number(b)).map((k) => map[k]);
      }
      if (!urls.length) urls = (await r.select('div#vertical-pages-container div[data-page] img', { src: '@src' })).map((i) => String(i.src || ''));
      urls = urls.filter((u) => /^https?:/.test(u));
      if (!urls.length) throw host.error('site', c.name + ' has no pages for this chapter.');
      return urls.map((u) => ({ url: u, headers: { Referer: url } }));
    },

    async suggest(text) {
      const t = slugify(text);
      return CATEGORIES.filter((x) => x.includes(t)).slice(0, 20).map((x) => ({ tag: 'category:' + tagName(x.replace(/-/g, ' ')) }));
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

// @ts-check
// Dynasty Scans (dynasty-scans.com): its pages answer as JSON with .json added, except the search
// and the home page, whose HTML has the newest chapters' thumbnails.

// Raised when this file changes in a way users should get: every site's version is
// 1.<DYNASTY_REVISION>.<its own rev>.
const DYNASTY_REVISION = 0;

/** Its kinds of page that hold chapters, by the name search gives them. @type {Record<string, string>} */
const DYNASTY_KINDS = { Series: 'series', Anthology: 'anthologies', Issue: 'issues' };
/** @type {Record<string, string>} */
const DYNASTY_TAGS = { General: 'tag', Author: 'author', Pairing: 'pairing', Doujin: 'parody', Scanlator: 'group', Status: 'status', Series: 'series', Anthology: 'series', Issue: 'series' };

/**
 * @typedef {object} DynastySite
 * @property {string} file
 * @property {string} id
 * @property {string} name
 * @property {string} site  https://host, no trailing slash
 * @property {string[]} languages
 * @property {number} [rev]
 * @property {string} [icon]  a file in icons/, built in by tool/themes.py
 * @property {string} [about]
 */

/** @param {DynastySite} c @returns {Hon.Extension<number>} */
function dynasty(c) {
  const SITE = c.site.replace(/\/+$/, '');
  const BARE = SITE.replace(/^https?:\/\//, '').replace(/^www\./, '');
  const REF = { Referer: SITE + '/' };
  const gone = () => host.error('notFound', 'Not on ' + c.name + ' (removed, or a wrong link).');

  /** @param {string} path @param {ExtensionHost.FetchOptions['query']} [q] */
  async function get(path, q) {
    const r = await host.fetch(SITE + path, { query: q, headers: REF });
    if (r.status === 404) throw gone();
    if (r.status === 429) throw host.error('limit', c.name + ' asks to slow down. Try again in a minute.');
    if (!r.ok) throw host.error('site', c.name + ' answered ' + r.status + '.');
    return r;
  }

  /** @param {string | null | undefined} src */
  const picture = (src) => (src ? { url: resolveUrl(src, SITE + '/'), headers: REF } : undefined);
  /** An id is a path, like series/bloom_into_you or chapters/subarus_great_rehab_strategy. @param {string} id */
  const pathOf = (id) => '/' + id.split('/').map(encodeURIComponent).join('/');
  /** @param {Array<{ type: string, name: string }>} [list] */
  const tagsOf = (list) => (list || []).filter((t) => DYNASTY_TAGS[t.type] && t.name !== '???').map((t) => DYNASTY_TAGS[t.type] + ':' + tagName(t.name));

  /** The site's tag with this name, which search asks for by number. @param {string} text @returns {Promise<Array<{ id: number, name: string, type: string }>>} */
  async function suggested(text) {
    const r = await host.fetch(SITE + '/tags/suggest', { method: 'POST', form: { query: text }, headers: REF });
    if (!r.ok) throw host.error('site', c.name + ' answered ' + r.status + '.');
    return r.json();
  }

  /** @param {string} t */
  async function tagId(t) {
    const at = t.indexOf(':'), ns = at < 0 ? '' : t.slice(0, at), name = tagName(at < 0 ? t : t.slice(at + 1));
    const types = { genre: 'tag', artist: 'author', scanlator: 'group', doujin: 'parody' };
    const want = types[/** @type {keyof typeof types} */ (ns)] || ns;
    const g = (await suggested(name)).find((x) => tagName(x.name) === name && (!want || DYNASTY_TAGS[x.type] === want));
    if (!g) throw host.error('site', c.name + ' has no tag "' + t + '".');
    return g.id;
  }

  /** The newest chapters, as the series they belong to or on their own. @param {number} page @returns {Promise<Hon.Page<number>>} */
  async function newest(page) {
    const [html, added] = await Promise.all([get('/', { page }), get('/chapters/added.json', { page })]);
    /** @type {Map<string, string>} */
    const thumbs = new Map();
    for (const x of await html.select('a.chapter[href^="/chapters/"]', { href: '@href', src: 'img@src' })) if (x.src) thumbs.set(String(x.href).slice('/chapters/'.length), x.src);
    const d = await added.json();
    /** @type {Map<string, Hon.Item>} */
    const items = new Map();
    for (const ch of d.chapters || []) {
      const parent = (ch.tags || []).find((/** @type {any} */ t) => DYNASTY_KINDS[t.type]);
      const id = parent ? DYNASTY_KINDS[parent.type] + '/' + parent.permalink : 'chapters/' + ch.permalink;
      if (items.has(id)) continue;
      items.set(id, {
        id, title: clean(parent ? parent.name : ch.title), url: SITE + pathOf(id), kind: parent ? 'series' : 'gallery', thumb: picture(thumbs.get(ch.permalink)), tags: tagsOf(ch.tags),
      });
    }
    return { items: [...items.values()], next: page < d.total_pages ? page + 1 : null };
  }

  return {
    manifest: {
      id: c.id,
      name: c.name,
      version: '1.' + DYNASTY_REVISION + '.' + (c.rev || 0),
      support: 'https://github.com/mtgims/hon-extensions',
      api: 1,
      description: (c.about || 'Yuri manga and doujinshi') + ' from ' + BARE,
      icon: c.icon,
      site: SITE + '/',
      languages: c.languages,
      hosts: [BARE],
      rateLimits: [{ host: BARE, requests: 2, seconds: 1 }],
      links: [{ match: '^https?://(?:www\\.)?' + BARE.replace(/\./g, '\\.') + '/((?:series|anthologies|issues|chapters)/[^/?#.]+)', id: '$1' }],
      sorts: [
        { key: 'created_at', label: 'Recently added' },
        { key: 'released_on', label: 'Release date' },
        { key: 'name', label: 'Name' },
        { key: 'best', label: 'Best match' },
      ],
      feeds: [
        { key: 'latest', label: 'New chapters' },
        { key: 'series', label: 'Series, A to Z' },
        { key: 'anthologies', label: 'Anthologies, A to Z' },
      ],
      filters: [
        {
          key: 'kinds', type: 'multiselect', label: 'Look for', help: 'None: all of them', default: [],
          options: [['Series', 'Series'], ['Chapter', 'Chapters and one-shots'], ['Anthology', 'Anthologies'], ['Issue', 'Magazine issues']].map(([value, label]) => ({ value, label })),
        },
      ],
      capabilities: ['suggest'],
    },

    async search(q, cursor) {
      const page = cursor || 1;
      const text = q.text.trim();
      const kinds = /** @type {string[]} */ (Array.isArray(q.filters.kinds) ? q.filters.kinds : []);
      if (q.feed === 'latest' || (!q.feed && !text && !q.include.length && !q.exclude.length && !kinds.length && !q.sort)) return newest(page);
      /** @type {Hon.Item[]} */
      const items = [];
      if (q.feed) {
        const r = await get('/' + q.feed, { view: 'cover', page });
        for (const x of await r.select('ul.cover-list a.thumbnail', { href: '@href', title: '.caption', src: 'img@src' })) {
          const id = String(x.href || '').slice(1);
          items.push({ id, title: clean(x.title), url: SITE + '/' + id, kind: 'series', thumb: /cover_missing/i.test(String(x.src)) ? undefined : picture(x.src) });
        }
        return { items, next: items.length && (await r.select('.pagination a[rel="next"]')).length ? page + 1 : null };
      }
      /** @type {number[]} */
      const wanted = [];
      /** @type {number[]} */
      const unwanted = [];
      for (const t of q.include) wanted.push(await tagId(t));
      for (const t of q.exclude) unwanted.push(await tagId(t));
      const r = await get('/search', {
        q: text, 'classes[]': kinds.length ? kinds : ['Series', 'Chapter', 'Anthology', 'Issue'], 'with[]': wanted, 'without[]': unwanted,
        sort: q.sort === 'best' ? '' : q.sort || (text ? '' : 'created_at'), page,
      });
      for (const x of await r.select('dl.chapter-list > dd', { href: 'a.name@href', title: 'a.name' })) {
        const id = String(x.href || '').slice(1);
        if (id) items.push({ id, title: clean(x.title), url: SITE + '/' + id, kind: id.startsWith('chapters/') ? 'gallery' : 'series' });
      }
      return { items, next: items.length && (await r.select('.pagination a[rel="next"]')).length ? page + 1 : null };
    },

    async item(id) {
      const d = await (await get(pathOf(id) + '.json')).json();
      if (id.startsWith('chapters/')) {
        return {
          id, title: clean(d.long_title || d.title), url: SITE + pathOf(id), kind: 'gallery', thumb: picture(d.pages?.[0]?.url), pages: (d.pages || []).length, tags: tagsOf(d.tags),
          posted: d.released_on || undefined,
        };
      }
      const names = (d.aliases || []).map(clean).filter(Boolean);
      /** @type {Hon.Chapter[]} */
      const chapters = [];
      let volume = '';
      for (const x of d.taggings || []) {
        if (x.header) volume = clean(x.header);
        if (!x.permalink) continue;
        const groups = (x.tags || []).filter((/** @type {any} */ t) => t.type === 'Scanlator').map((/** @type {any} */ t) => clean(t.name));
        chapters.push({
          id: x.permalink, title: (/^volume \d/i.test(volume) ? volume.replace(/^volume/i, 'Vol.') + ' ' : '') + clean(x.title), number: chapterNumber(clean(x.title)),
          posted: x.released_on || undefined, language: c.languages[0], groups: groups.length ? groups : undefined,
        });
      }
      return {
        id, title: clean(d.name), altTitle: names[0], altTitles: names.length ? names : undefined, url: SITE + pathOf(id), kind: 'series',
        thumb: picture(d.cover), cover: picture(d.cover?.replace('/medium/', '/original/')), tags: tagsOf(d.tags), description: textOf(d.description) || undefined, chapters,
      };
    },

    async pages(req) {
      const path = req.id.startsWith('chapters/') ? pathOf(req.id) : req.chapter ? pathOf('chapters/' + req.chapter) : '';
      if (!path) throw host.error('site', 'Pick a chapter of this series.');
      const urls = ((await (await get(path + '.json')).json()).pages || []).map((/** @type {any} */ p) => picture(p.url)).filter(Boolean);
      if (!urls.length) throw host.error('site', c.name + ' has no pages for this chapter.');
      return urls;
    },

    async suggest(text) {
      if (text.trim().length < 2) return [];
      return (await suggested(text.trim())).filter((t) => DYNASTY_TAGS[t.type]).slice(0, 20).map((t) => ({ tag: DYNASTY_TAGS[t.type] + ':' + tagName(t.name) }));
    },

    tests: {
      async 'the newest chapters have pictures, and one opens with pages'() {
        const r = await this.search(query({ feed: 'latest' }), null);
        if (r.items.length < 5) throw new Error('only ' + r.items.length + ' listed');
        const item = await this.item(r.items[0].id);
        const ch = item.chapters?.[item.chapters.length - 1];
        if (!(await /** @type {any} */ (this).pages({ id: item.id, chapter: ch?.id ?? null })).length) throw new Error('no pages');
      },
    },
  };
}

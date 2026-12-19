// @ts-check
// MangaFreak (mangafreak.me), from its HTML pages: /Latest_Releases, /Genre/All (popular), /Find
// (title, genres in and out as a 0/1/2 string, status, type), chapters on the series page, pages
// at /Read1_<slug>_<chapter>. Built with what Keiyoushi's Mangafreak extension for Mihon
// (src/en/mangafreak) learned about the site.

// Raised when this file changes in a way users should get: the version is
// 1.<MANGAFREAK_REVISION>.<its own rev>.
const MANGAFREAK_REVISION = 1;

/**
 * @typedef {object} MangaFreakSite
 * @property {string} file
 * @property {string} id
 * @property {string} name
 * @property {string} site  https://host, no trailing slash
 * @property {string[]} languages
 * @property {string[]} [moreHosts]
 * @property {number} [rev]
 * @property {string} [icon]
 */

/** @param {MangaFreakSite} c @returns {Hon.Extension<number>} */
function mangafreak(c) {
  const SITE = c.site.replace(/\/+$/, '');
  const BARE = SITE.replace(/^https?:\/\//, '').replace(/^(www|ww\d)\./, '');
  const REF = { Referer: SITE + '/' };
  const seriesUrl = (/** @type {string} */ id) => SITE + '/Manga/' + id;
  // The order the site's genre string uses.
  const GENRES = [
    'Act', 'Adult', 'Adventure', 'Ancients', 'Animated', 'Comedy', 'Demons', 'Drama', 'Ecchi', 'Fantasy', 'Gender Bender', 'Harem',
    'Horror', 'Josei', 'Magic', 'Martial Arts', 'Mature', 'Mecha', 'Military', 'Mystery', 'One Shot', 'Psychological', 'Romance',
    'School Life', 'Sci Fi', 'Seinen', 'Shoujo', 'Shoujoai', 'Shounen', 'Shounenai', 'Slice Of Life', 'Smut', 'Sports', 'Super Power',
    'Supernatural', 'Tragedy', 'Vampire', 'Yaoi', 'Yuri',
  ];

  /** @param {string} url */
  async function get(url) {
    const r = await host.fetch(url, { headers: REF, timeout: 60000 });
    if (r.status === 404) throw host.error('notFound', 'Not on ' + c.name + ' (removed, or a wrong link).');
    if (r.status === 429) throw host.error('limit', c.name + ' asks to slow down. Try again in a minute.');
    if (!r.ok) throw host.error('site', c.name + ' answered ' + r.status + '.');
    return r;
  }

  /** @param {string | null | undefined} href */
  const idOf = (href) => /\/Manga\/([^/?#]+)/.exec(String(href || ''))?.[1];
  /** Covers by slug: the lists show 55×85 minis. @param {string} id */
  const cover = (id) => ({ url: 'https://images.' + BARE + '/manga_images/' + id.toLowerCase() + '.jpg', headers: REF });

  /** @param {ExtensionHost.Response} r @param {string} sel @param {string} link */
  async function cards(r, sel, link) {
    const rows = await r.select(sel, { href: link + '@href', title: link });
    /** @type {Map<string, Hon.Item>} */
    const seen = new Map();
    for (const row of rows) {
      const id = idOf(row.href);
      if (id && !seen.has(id)) seen.set(id, { id, title: clean(row.title), url: seriesUrl(id), kind: 'series', thumb: cover(id) });
    }
    return { items: [...seen.values()], more: (await r.select('a.next_p')).length > 0 };
  }

  const rev = c.rev || 0;

  return {
    manifest: {
      id: c.id,
      name: c.name,
      version: '1.' + MANGAFREAK_REVISION + '.' + rev,
      support: 'https://github.com/mtgims/hon-extensions',
      api: 1,
      description: 'Manga and manhwa in English from ' + BARE,
      icon: c.icon,
      site: SITE + '/',
      languages: c.languages,
      hosts: [BARE, ...(c.moreHosts || [])],
      rateLimits: [{ host: SITE.replace(/^https?:\/\//, ''), requests: 2, seconds: 1 }],
      links: [{ match: '^https?://(?:\\w+\\.)?' + BARE.replace(/\./g, '\\.') + '/Manga/([^/?#]+)', id: '$1' }],
      feeds: [
        { key: 'latest', label: 'Latest releases' },
        { key: 'popular', label: 'Popular' },
      ],
      filters: [
        {
          key: 'status', type: 'select', label: 'Status', default: '0',
          options: [['0', 'Any'], ['2', 'Ongoing'], ['1', 'Completed']].map(([value, label]) => ({ value, label })),
        },
        {
          key: 'type', type: 'select', label: 'Type', default: '0',
          options: [['0', 'Any'], ['2', 'Manga'], ['1', 'Manhwa']].map(([value, label]) => ({ value, label })),
        },
      ],
      capabilities: ['suggest'],
    },

    async search(q, cursor) {
      const page = cursor || 1;
      const text = q.text.trim();
      const filtered = text || q.include.length || q.exclude.length || (q.filters.status && q.filters.status !== '0') || (q.filters.type && q.filters.type !== '0');
      if (!filtered) {
        if (q.feed === 'popular') {
          const r = await get(SITE + '/Genre/All/' + page);
          const { items, more } = await cards(r, 'div.ranking_item', 'a');
          return { items, next: more ? page + 1 : null };
        }
        const r = await get(SITE + '/Latest_Releases' + (page > 1 ? '/' + page : ''));
        const { items, more } = await cards(r, 'div.latest_releases_item', 'a');
        return { items, next: more ? page + 1 : null };
      }
      if (page > 1) return { items: [] };
      const marks = GENRES.map(() => '0');
      /** @param {string} t @param {string} v */
      const mark = (t, v) => {
        const at = t.indexOf(':'), ns = at < 0 ? 'genre' : t.slice(0, at), name = tagName(at < 0 ? t : t.slice(at + 1));
        if (ns !== 'genre' && ns !== 'tag') throw host.error('site', c.name + ' searches by genre only, not "' + t + '".');
        const i = GENRES.findIndex((g) => tagName(g) === name);
        if (i < 0) throw host.error('site', c.name + ' has no genre "' + name + '".');
        marks[i] = v;
      };
      for (const t of q.include) mark(t, '1');
      for (const t of q.exclude) mark(t, '2');
      const path = (text ? '/Find/' + encodeURIComponent(text) : '/Find') + '/Genre/' + marks.join('') + '/Status/' + String(q.filters.status || '0') + '/Type/' + String(q.filters.type || '0');
      const r = await get(SITE + path);
      const { items } = await cards(r, 'div.manga_search_item, div.mangaka_search_item', 'h3 a, h5 a');
      return { items };
    },

    async item(id) {
      const url = seriesUrl(id);
      const r = await get(url);
      const [d] = await r.select('html', { title: 'div.manga_series_data h1, div.manga_series_data h5', img: 'div.manga_series_image img@src', desc: 'div.manga_series_description p' });
      const title = clean(d?.title);
      if (!title) throw host.error('notFound', 'Not on ' + c.name + ' (removed, or a wrong link).');
      const tags = (await r.select('div.series_sub_genre_list a')).map((g) => 'genre:' + tagName(g.text));
      let alt;
      for (const row of await r.select('div.manga_series_data > div')) {
        const t = clean(row.text);
        if (/^Alternative Title:/i.test(t)) alt = t.replace(/^Alternative Title:\s*/i, '').replace(/,\s*$/, '');
        else if (/ON-GOING|ONGOING/i.test(t)) tags.push('status:ongoing');
        else if (/COMPLETED/i.test(t)) tags.push('status:completed');
        else if (/^Written By:/i.test(t)) for (const a of t.replace(/^Written By:\s*/i, '').split(/\s*,\s*/).filter(Boolean)) tags.push('author:' + tagName(a));
        else if (/^Illustrated By:/i.test(t)) for (const a of t.replace(/^Illustrated By:\s*/i, '').split(/\s*,\s*/).filter(Boolean)) tags.push('artist:' + tagName(a));
      }
      const rows = await r.select('div.manga_series_list tr', { href: 'a@href', name: 'td:first-child', date: 'td:nth-child(2)' });
      /** @type {Hon.Chapter[]} */
      const chapters = [];
      for (const row of rows) {
        const ch = /\/(Read1_[^/?#]+)/.exec(String(row.href || ''))?.[1];
        if (!ch) continue;
        const name = clean(row.name);
        const m = /(\d+)(\.\d+|[a-i]+\b)?/.exec(name);
        const n = m ? Number(m[1]) + (m[2]?.startsWith('.') ? Number(m[2]) : m[2] ? (m[2].charCodeAt(0) - 96) / 10 : 0) : undefined;
        const date = /^(\d{4})\/(\d{1,2})\/(\d{1,2})$/.exec(clean(row.date));
        chapters.push({ id: ch, title: name, number: n, posted: date ? date[1] + '-' + date[2].padStart(2, '0') + '-' + date[3].padStart(2, '0') : undefined, language: c.languages[0] });
      }
      readingOrder(chapters);
      const alts = String(alt || '').split(/\s*,\s*/).filter(Boolean);
      return {
        id,
        title,
        altTitle: alts[0],
        altTitles: alts,
        thumb: d?.img ? { url: String(d.img), headers: REF } : cover(id),
        url,
        kind: 'series',
        tags: [...new Set(tags)],
        description: [clean(d?.desc), alts.length ? 'Also known as: ' + alts.join(' · ') : ''].filter(Boolean).join('\n\n') || undefined,
        chapters,
      };
    },

    async pages(req) {
      if (!req.chapter) throw host.error('site', 'Pick a chapter of this series.');
      const r = await get(SITE + '/' + req.chapter);
      const urls = (await r.select('img#gohere', { src: '@src' })).map((i) => String(i.src || '')).filter((u) => /^https?:/.test(u));
      if (!urls.length) throw host.error('site', c.name + ' has no pages for this chapter.');
      return urls.map((u) => ({ url: u, headers: REF }));
    },

    async suggest(text) {
      const t = tagName(text);
      return GENRES.filter((g) => tagName(g).includes(t)).slice(0, 20).map((g) => ({ tag: 'genre:' + tagName(g) }));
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

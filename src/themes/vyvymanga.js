// @ts-check
// VyvyManga (mangavyvy.net), from its HTML pages. A chapter's link leads to its reader on another
// host and is encrypted anew each time, so a chapter is known by its place on the series page.

// Raised when this file changes in a way users should get: every site's version is
// 1.<VYVYMANGA_REVISION>.<its own rev>.
const VYVYMANGA_REVISION = 0;

// Where its chapter links lead.
const VYVYMANGA_READER = 'aovheroes.com';

/** As its search form sends them: name, number, slug. */
const VYVYMANGA_GENRES = [
  'Action-1-action', 'Adventure-2-adventure', 'Bara-116-bara', 'Boys Love-213-boys_love', 'Comedy-15-comedy', 'Cooking-63-cooking', 'Crime-81-crime',
  'Demons-3-demons', 'Doujinshi-55-doujinshi', 'Drama-4-drama', 'Ecchi-27-ecchi', 'Erotica-146-erotica', 'Fantasy-7-fantasy',
  'Full color-82-full_color', 'Game-33-game', 'Gender Bender-39-gender_bender', 'Girls Love-254-girls_love', 'Harem-38-harem',
  'Historical-12-historical', 'Horror-5-horror', 'Isekai-69-isekai', 'Josei-35-josei', 'Long strip-76-long_strip', 'Magic-34-magic',
  'Manga-127-manga', 'Manhua-62-manhua', 'Manhwa-61-manhwa', 'Martial Arts-37-martial_arts', 'Mature-60-mature', 'Mecha-36-mecha',
  'Medical-66-medical', 'Military-8-military', 'Monsters-84-monsters', 'Music-32-music', 'Mystery-11-mystery', 'Office-126-office',
  'Omegaverse-154-omegaverse', 'One Shot-67-one_shot', 'Psychological-9-psychological', 'Reincarnation-74-reincarnation', 'Romance-25-romance',
  'School life-59-school_life', 'Sci-fi-148-scifi', 'Seinen-10-seinen', 'Shoujo-28-shoujo', 'Shoujo Ai-40-shoujo_ai', 'Shounen-13-shounen',
  'Shounen Ai-44-shounen_ai', 'Slice of Life-19-slice_of_life', 'Smut-65-smut', 'Sports-22-sports', 'Super Power-17-super_power',
  'Supernatural-6-supernatural', 'Survival-85-survival', 'Thriller-31-thriller', 'Tragedy-68-tragedy', 'Underworld-294-underworld',
  'Villainess-119-villainess', 'Webtoons-141-webtoons', 'Yaoi-51-yaoi', 'Yuri-54-yuri',
];

/** @param {string[][]} pairs */
const vyvymangaOptions = (pairs) => pairs.map(([value, label]) => ({ value, label }));

/**
 * @typedef {object} VyvyMangaSite
 * @property {string} file
 * @property {string} id
 * @property {string} name
 * @property {string} site  https://host, no trailing slash
 * @property {string[]} languages
 * @property {number} [rev]
 * @property {string} [icon]  a file in icons/, built in by tool/themes.py
 * @property {string} [about]
 */

/** @param {VyvyMangaSite} c @returns {Hon.Extension<number>} */
function vyvymanga(c) {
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
  /** @param {string} g */
  const nameOf = (g) => tagName(g.replace(/-\d+-[^-]*$/, ''));

  /** @param {ExtensionHost.Response} r oldest first @returns {Promise<Array<{ chapter: Hon.Chapter, href: string }>>} */
  async function chaptersOf(r) {
    const out = [];
    /** @type {Map<string, number>} */
    const used = new Map();
    const rows = await r.select('a.list-chapter', { href: '@href', at: '@id', name: '.v2-ch-name', time: '.v2-ch-date' });
    for (const x of rows.reverse()) {
      if (!x.href) continue;
      const name = clean(x.name).replace(/\s+:/g, ':');
      const at = /^chapter-(\d+(?:\.\d+)?)$/.exec(String(x.at || ''))?.[1];
      const base = at || slugify(name) || 'chapter';
      const n = (used.get(base) || 0) + 1;
      used.set(base, n);
      out.push({
        href: String(x.href),
        chapter: { id: n > 1 ? base + '~' + n : base, title: name, number: at ? Number(at) : chapterNumber(name), posted: parseDate(x.time), language: c.languages[0] },
      });
    }
    return out;
  }

  return {
    manifest: {
      id: c.id,
      name: c.name,
      version: '1.' + VYVYMANGA_REVISION + '.' + (c.rev || 0),
      support: 'https://github.com/mtgims/hon-extensions',
      api: 1,
      description: (c.about || 'Manga, manhwa and manhua') + ' from ' + BARE,
      icon: c.icon,
      site: SITE + '/',
      languages: c.languages,
      hosts: [BARE, VYVYMANGA_READER],
      rateLimits: [{ host: BARE, requests: 2, seconds: 1 }],
      links: [{ match: '^https?://(?:www\\.)?' + BARE.replace(/\./g, '\\.') + '/manga/([^/?#]+)', id: '$1' }],
      sorts: [
        { key: 'updated_at', label: 'Latest update' },
        { key: 'viewed', label: 'Most viewed' },
        { key: 'scored', label: 'Rating' },
        { key: 'created_at', label: 'Recently added' },
      ],
      feeds: [
        { key: 'latest', label: 'Latest updates' },
        { key: 'viewed', label: 'Most viewed' },
        { key: 'created_at', label: 'Recently added' },
      ],
      filters: [
        { key: 'status', type: 'select', label: 'Status', default: '', options: vyvymangaOptions([['', 'Any'], ['0', 'Ongoing'], ['1', 'Completed']]) },
        { key: 'match', type: 'select', label: 'Name', default: '0', options: vyvymangaOptions([['0', 'Contains'], ['1', 'Begins with'], ['2', 'Ends with']]) },
        { key: 'about', type: 'toggle', label: 'Search descriptions too', default: false },
        { key: 'empty', type: 'toggle', label: 'Titles without chapters too', default: false },
        { key: 'ascending', type: 'toggle', label: 'Reverse order', default: false },
      ],
      capabilities: ['suggest'],
    },

    async search(q, cursor) {
      const page = cursor || 1;
      const f = q.filters;
      /** @type {Record<string, string | number | string[]>} */
      const p = { q: q.text.trim(), sort: q.feed === 'latest' ? 'updated_at' : q.sort || q.feed || 'updated_at', page };
      if (!q.feed) {
        /** @type {string[]} */
        const genre = [];
        /** @type {string[]} */
        const without = [];
        for (const [list, out] of /** @type {Array<[string[], string[]]>} */ ([[q.include, genre], [q.exclude, without]])) {
          for (const t of list) {
            const at = t.indexOf(':'), ns = at < 0 ? 'genre' : t.slice(0, at), name = tagName(at < 0 ? t : t.slice(at + 1));
            const g = ns === 'genre' || ns === 'tag' ? VYVYMANGA_GENRES.find((x) => nameOf(x) === name) : undefined;
            if (g) out.push(g);
            else if (ns === 'author' && out === genre && !p.author) p.author = name;
            else throw host.error('site', c.name + ' can’t search for "' + (out === without ? '-' : '') + t + '" here.');
          }
        }
        if (genre.length) p['genre[]'] = genre;
        if (without.length) p['exclude_genre[]'] = without;
        if (f.status) p.completed = String(f.status);
        if (f.match && f.match !== '0') p.search_po = String(f.match);
        if (f.about) p.check_search_desc = 1;
        if (f.empty) p.has_chapter = 0;
        if (f.ascending) p.sort_type = 'asc';
      }
      const r = await get('/search', p);
      /** @type {Hon.Item[]} */
      const items = [];
      for (const x of await r.select('article.comic-card', { href: 'a@href', title: 'h3', src: 'img@src', data: 'img@data-src' })) {
        const id = /\/manga\/([^/?#]+)/.exec(String(x.href || ''))?.[1];
        if (id) items.push({ id, title: clean(x.title), url: SITE + '/manga/' + id, kind: 'series', thumb: picture(x.data || x.src) });
      }
      const more = (await r.select('a.page-link[href*="page="]', { href: '@href' })).some((a) => Number(/[?&]page=(\d+)/.exec(String(a.href))?.[1]) > page);
      return { items, next: items.length && more ? page + 1 : null };
    },

    async item(id) {
      const r = await get('/manga/' + encodeURIComponent(id));
      const [d] = await r.select('html', { title: 'h1.title', alt: 'h1.title + p', about: '.summary .content' });
      const title = clean(d?.title);
      if (!title) throw gone();
      const cover = (await r.select('img[src*="/web/cover/"][fetchpriority="high"]', { src: '@src' }))[0]?.src;
      const alt = clean(d?.alt);
      const names = alt.split(alt.includes(';') ? /\s*;\s*/ : /\s*,\s*/).map(clean).filter((n) => n && n !== title);
      const tags = [];
      for (const a of await r.select('dl a[href*="/genre/"]')) tags.push('genre:' + tagName(a.text));
      const labels = (await r.select('dl dt')).map((x) => tagName(x.text || ''));
      for (const [ns, label] of [['author', 'authors'], ['artist', 'artists']]) {
        const at = labels.indexOf(label) + 1;
        if (at) for (const a of await r.select('dl dd:nth-of-type(' + at + ') a')) tags.push(ns + ':' + tagName(a.text || ''));
      }
      const status = clean((await r.select('.v2-hero-head span.tw\\:rounded-full'))[0]?.text);
      if (status) tags.push('status:' + tagName(status));
      const chapters = (await chaptersOf(r)).map((x) => x.chapter);
      return {
        id, title, altTitle: names[0], altTitles: names.length ? names : undefined, thumb: picture(cover), url: SITE + '/manga/' + id, kind: 'series',
        tags: [...new Set(tags)], description: clean(d?.about) || undefined, chapters,
      };
    },

    async pages(req) {
      if (!req.chapter) throw host.error('site', 'Pick a chapter of this series.');
      const list = await chaptersOf(await get('/manga/' + encodeURIComponent(req.id)));
      const href = list.find((x) => x.chapter.id === req.chapter)?.href;
      if (!href) throw host.error('notFound', c.name + ' no longer has this chapter.');
      // The link itself goes on to one of several other hosts; this path has the same pages here.
      const r = await host.fetch(href.replace('/rds/br/', '/rds/'), { headers: REF });
      if (!r.ok) throw host.error('site', c.name + '’s reader answered ' + r.status + '.');
      const urls = (await r.select('img.lozad[data-src]', { src: '@data-src' })).map((i) => String(i.src || '')).filter(Boolean);
      if (!urls.length) throw host.error('site', c.name + ' has no pages for this chapter.');
      return urls;
    },

    async suggest(text) {
      const t = tagName(text);
      return VYVYMANGA_GENRES.map(nameOf).filter((n) => n.includes(t)).map((n) => ({ tag: 'genre:' + n }));
    },

    tests: {
      async 'the latest list has covers, and a series opens with chapters and pages'() {
        const r = await this.search(query({ feed: 'latest' }), null);
        if (r.items.length < 10) throw new Error('only ' + r.items.length + ' listed');
        await opensOne(this, r.items, 'last');
      },
    },
  };
}

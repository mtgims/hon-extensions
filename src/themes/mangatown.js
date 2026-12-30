// @ts-check
// MangaTown (mangatown.com), from its HTML pages: /directory/ with demographic, genre, year, status
// and type in its address, /search by name only, and one reader page per picture
// except for webtoons.

// Raised when this file changes in a way users should get: every site's version is
// 1.<MANGATOWN_REVISION>.<its own rev>.
const MANGATOWN_REVISION = 0;

const MANGATOWN_GENRES = [
  '4 koma', 'action', 'adventure', 'comedy', 'cooking', 'doujinshi', 'drama', 'ecchi', 'fantasy', 'gender bender', 'harem', 'historical', 'horror',
  'martial arts', 'mature', 'mecha', 'music', 'mystery', 'one shot', 'psychological', 'reverse harem', 'romance', 'school life', 'sci fi', 'shotacon',
  'slice of life', 'smut', 'sports', 'supernatural', 'suspense', 'tragedy', 'vampire', 'webtoons', 'youkai',
];
const MANGATOWN_DEMOGRAPHICS = ['josei', 'seinen', 'shoujo', 'shoujo ai', 'shounen', 'shounen ai', 'yaoi', 'yuri'];

/** @param {string[][]} pairs */
const mangatownOptions = (pairs) => pairs.map(([value, label]) => ({ value, label }));

/**
 * @typedef {object} MangaTownSite
 * @property {string} file
 * @property {string} id
 * @property {string} name
 * @property {string} site  https://host, no trailing slash
 * @property {string[]} languages
 * @property {number} [rev]
 * @property {string} [icon]  a file in icons/, built in by tool/themes.py
 * @property {string} [about]
 */

/** @param {MangaTownSite} c @returns {Hon.Extension<number>} */
function mangatown(c) {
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
  const picture = (src) => (src ? { url: resolveUrl(src, SITE + '/').replace(/^http:/, 'https:'), headers: REF } : undefined);
  /** @param {string | null | undefined} href */
  const idOf = (href) => /\/manga\/([^/?#]+)/.exec(String(href || ''))?.[1];

  /** @param {ExtensionHost.Response} r @param {number} page @returns {Promise<Hon.Page<number>>} */
  async function listed(r, page) {
    /** @type {Hon.Item[]} */
    const items = [];
    for (const x of await r.select('ul.manga_pic_list > li', { href: 'a.manga_cover@href', title: 'a.manga_cover@title', src: 'a.manga_cover img@src' })) {
      const id = idOf(x.href);
      if (id) items.push({ id, title: clean(x.title), url: SITE + '/manga/' + id + '/', kind: 'series', thumb: picture(x.src) });
    }
    const last = Math.max(0, ...(await r.select('.next-page a', { n: '' })).map((a) => Number(clean(a.n)) || 0));
    return { items, next: items.length && last > page ? page + 1 : null };
  }

  /** @param {string} id @param {string} ch @param {number} page */
  async function reader(id, ch, page) {
    const r = await get('/manga/' + id + '/' + ch + '/' + (page > 1 ? page + '.html' : ''));
    const src = (await r.select('img#image', { src: '@src' }))[0]?.src;
    // Webtoons come as one long page, with every picture on it.
    const strip = src ? [] : (await r.select('.read_img img[src*="/store/manga/"]', { src: '@src' })).map((i) => resolveUrl(String(i.src), SITE + '/'));
    return { url: src ? resolveUrl(src, SITE + '/') : '', strip, html: await r.text() };
  }

  return {
    manifest: {
      id: c.id,
      name: c.name,
      version: '1.' + MANGATOWN_REVISION + '.' + (c.rev || 0),
      support: 'https://github.com/mtgims/hon-extensions',
      api: 1,
      description: (c.about || 'Manga, manhwa and manhua') + ' from ' + BARE,
      icon: c.icon,
      site: SITE + '/',
      languages: c.languages,
      hosts: [BARE],
      rateLimits: [{ host: BARE, requests: 3, seconds: 1 }],
      links: [{ match: '^https?://(?:www\\.)?' + BARE.replace(/\./g, '\\.') + '/manga/([^/?#]+)', id: '$1' }],
      sorts: [
        { key: 'latest', label: 'Latest update' },
        { key: 'popular', label: 'Popular' },
        { key: 'rating', label: 'Rating' },
        { key: 'name', label: 'Name' },
      ],
      feeds: [
        { key: 'latest', label: 'Latest updates' },
        { key: 'hot', label: 'Hot' },
      ],
      filters: [
        { key: 'type', type: 'select', label: 'Type', default: '', options: mangatownOptions([['', 'Any'], ['manga', 'Manga'], ['manhwa', 'Manhwa'], ['manhua', 'Manhua']]) },
        { key: 'status', type: 'select', label: 'Status', default: '', options: mangatownOptions([['', 'Any'], ['new', 'New'], ['ongoing', 'Ongoing'], ['completed', 'Completed']]) },
        { key: 'year', type: 'number', label: 'Year released', help: 'From 1999' },
      ],
      capabilities: ['suggest'],
    },

    async search(q, cursor) {
      const page = cursor || 1;
      const file = page > 1 ? page + '.htm' : '';
      if (q.feed === 'latest' || q.feed === 'hot') return listed(await get('/' + q.feed + '/' + file), page);
      let genre = '', demographic = '';
      for (const t of q.include) {
        const at = t.indexOf(':'), ns = at < 0 ? 'genre' : t.slice(0, at), name = tagName(at < 0 ? t : t.slice(at + 1));
        if ((ns === 'genre' || ns === 'tag') && !genre && MANGATOWN_GENRES.includes(name)) genre = name;
        else if (ns !== 'type' && ns !== 'author' && !demographic && MANGATOWN_DEMOGRAPHICS.includes(name)) demographic = name;
        else throw host.error('site', c.name + ' searches by one genre and one demographic, not "' + t + '" too.');
      }
      if (q.exclude.length) throw host.error('site', c.name + ' can’t leave genres out of a search.');
      const { type, status } = q.filters, year = Number(q.filters.year) || 0;
      const text = q.text.trim();
      if (text) {
        if (genre || demographic || type || status || year) throw host.error('site', c.name + ' searches by name alone, or by genre and filters without a name.');
        return listed(await get('/search', { name: text, page }), page);
      }
      const parts = [demographic, genre, year || '', status, '', type].map((x) => String(x || '0').replace(/ /g, '_'));
      const asked = parts.some((x) => x !== '0');
      const sort = { latest: '?last_chapter_time.za', rating: '?rating.za', name: '?name.az' }[q.sort || (asked ? '' : 'latest')] || '';
      return listed(await get('/directory/' + (asked ? parts.join('-') + '/' : '') + file + sort), page);
    },

    async item(id) {
      const r = await get('/manga/' + id + '/');
      // A title it doesn't have leads to a search for its name.
      if (!/\/manga\//.test(r.url)) throw gone();
      const [d] = await r.select('html', { title: 'h1.title-top', cover: '.detail_info img@src', about: '#show' });
      const title = clean(d?.title);
      if (!title) throw gone();
      /** @type {string[]} */
      const tags = [];
      /** @type {string[]} */
      let names = [];
      for (const li of await r.select('.detail_info li:has(> b)', { label: 'b', text: '' })) {
        const label = tagName(li.label || '').replace(/[:(].*$/, ''), value = clean(li.text).slice(clean(li.label).length).trim();
        if (label === 'alternative name') names = value.split(';').map(clean).filter((n) => n && n !== title);
        if (label === 'status') tags.push('status:' + tagName(value.split(' ')[0]));
      }
      for (const a of await r.select('.detail_info li a[href]', { href: '@href', text: '' })) {
        const name = tagName(a.text || ''), href = String(a.href);
        if (/\/(author|artist)\//.test(href)) tags.push((/\/author\//.test(href) ? 'author:' : 'artist:') + name);
        else if (/\/directory\/0-/.test(href)) tags.push('genre:' + name);
        else if (/\/directory\//.test(href)) tags.push((MANGATOWN_DEMOGRAPHICS.includes(name) ? 'demographic:' : 'type:') + name);
      }
      /** @type {Hon.Chapter[]} */
      const chapters = [];
      for (const x of await r.select('ul.chapter_list > li', { href: 'a@href', name: 'a', more: 'span:not(.time):not(.new)', time: 'span.time' })) {
        const ch = /\/manga\/[^/]+\/((?:v[^/]+\/)?c[^/]+)/.exec(String(x.href || ''))?.[1];
        if (!ch) continue;
        const number = Number(/c0*(\d+(?:\.\d+)?)$/.exec(ch)?.[1]);
        const volume = /^v0*(\d+)/.exec(ch)?.[1];
        const more = clean(x.more);
        chapters.push({
          id: ch,
          title: (volume ? 'Vol. ' + volume + ' ' : '') + 'Chapter ' + number + (more && !/^vol/i.test(more) ? ': ' + more : ''),
          number: Number.isFinite(number) ? number : undefined,
          posted: parseDate(x.time),
          language: c.languages[0],
        });
      }
      chapters.reverse();
      readingOrder(chapters);
      return {
        id, title, altTitle: names[0], altTitles: names.length ? names : undefined, thumb: picture(d?.cover), url: SITE + '/manga/' + id + '/', kind: 'series',
        tags: [...new Set(tags)], description: clean(d?.about).replace(/\s*HIDE$/, '') || undefined, chapters,
      };
    },

    async pages(req) {
      if (!req.chapter) throw host.error('site', 'Pick a chapter of this series.');
      const { id, chapter } = req;
      const first = await reader(id, chapter, 1);
      if (first.strip.length) return first.strip.map((url) => ({ url, headers: REF }));
      const total = Number(/total_pages\s*=\s*(\d+)/.exec(first.html)?.[1]) || 0;
      // Licensed titles keep their chapters listed, with no pictures.
      if (!first.url || !total) throw host.error('site', c.name + ' has no pages for this chapter.');
      const urls = [first.url];
      // The files are numbered one after another; a page in the middle and the last one prove it.
      const m = /^(.*?)(\d+)(\.[a-z]+)$/i.exec(first.url);
      /** @param {number} page */
      const guess = (page) => (m ? m[1] + String(Number(m[2]) + page - 1).padStart(m[2].length, '0') + m[3] : '');
      const probes = [...new Set([Math.ceil(total / 2), total])].filter((p) => p > 1);
      const seen = await Promise.all(probes.map((p) => reader(id, chapter, p)));
      const inOrder = seen.every((x, i) => x.url === guess(probes[i]));
      for (let p = 2; p <= total; p++) {
        const known = probes.indexOf(p);
        const url = inOrder ? guess(p) : known >= 0 ? seen[known].url : (await reader(id, chapter, p)).url;
        if (!url) throw host.error('site', c.name + ' has no picture for page ' + p + '.');
        urls.push(url);
      }
      return urls.map((url) => ({ url, headers: REF }));
    },

    async suggest(text) {
      const t = tagName(text);
      return [...MANGATOWN_GENRES.map((g) => 'genre:' + g), ...MANGATOWN_DEMOGRAPHICS.map((g) => 'demographic:' + g)]
        .filter((g) => g.slice(g.indexOf(':') + 1).includes(t)).map((tag) => ({ tag }));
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

// @ts-check
// MangaHome (mangahome.com), MangaHere's sister with a catalogue of its own, from its HTML pages:
// /latest and /directory, a search by genres in and out, type, author and year. Newer chapters have
// every picture on the page; older ones give two at a time in a packed script (chapterfun.ashx).

// Raised when this file changes in a way users should get: every site's version is
// 1.<MANGAHOME_REVISION>.<its own rev>.
const MANGAHOME_REVISION = 0;

/**
 * @typedef {object} MangaHomeSite
 * @property {string} file
 * @property {string} id
 * @property {string} name
 * @property {string} site  https://host, no trailing slash
 * @property {string[]} languages
 * @property {string[]} [alsoOn]  extensions with the same series under the same ids
 * @property {number} [rev]
 * @property {string} [icon]  a file in icons/, built in by tool/themes.py
 * @property {string} [about]
 */

const MANGAHOME_GENRES = [
  'Action', 'Adventure', 'Comedy', 'Doujinshi', 'Drama', 'Ecchi', 'Fantasy', 'Harem', 'Historical', 'Horror', 'Josei', 'Mature', 'Mecha', 'Mystery',
  'Psychological', 'Romance', 'Sci-fi', 'Seinen', 'Shoujo', 'Shounen', 'Sports', 'Supernatural', 'Tragedy', 'Yaoi', 'Yuri',
];

/** @param {MangaHomeSite} c @returns {Hon.Extension<number>} */
function mangahome(c) {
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

  /** @param {string} path @param {number} page @param {ExtensionHost.FetchOptions['query']} [q] @returns {Promise<Hon.Page<number>>} */
  async function listed(path, page, q) {
    const r = await get(path, q);
    /** @type {Hon.Item[]} */
    const items = [];
    for (const x of await r.select('ul.manga-list > li', { href: 'a.post-cover@href', title: 'a.post-cover@title', src: 'a.post-cover img@src' })) {
      const id = /\/manga\/([^/?#]+)/.exec(String(x.href || ''))?.[1];
      if (id) items.push({ id, title: clean(x.title), url: SITE + '/manga/' + id, kind: 'series', thumb: picture(x.src) });
    }
    return { items, next: items.length && (await r.select('a.next[href]')).length ? page + 1 : null };
  }

  /** The pictures in a packed answer: one folder, and the files in it. @param {string} script */
  function unpacked(script) {
    const m = /\}\('(.*)',(\d+),\d+,'([^']*)'\.split/.exec(script);
    if (!m) return [];
    const [, code, base, list] = m;
    const words = list.split('|');
    /** @param {string} w */
    const at = (w) => [...w].reduce((n, x) => n * Number(base) + (/\d/.test(x) ? Number(x) : /[a-z]/.test(x) ? x.charCodeAt(0) - 87 : x.charCodeAt(0) - 29), 0);
    const plainCode = code.replace(/\b\w+\b/g, (w) => words[at(w)] || w);
    const folder = /pix\s*=\s*"([^"]+)"/.exec(plainCode)?.[1] || '';
    const files = /pvalue\s*=\s*\[([^\]]*)\]/.exec(plainCode)?.[1] || '';
    return [...files.matchAll(/"([^"]+)"/g)].map((f) => resolveUrl(folder + f[1], SITE + '/'));
  }

  return {
    manifest: {
      id: c.id,
      name: c.name,
      version: '1.' + MANGAHOME_REVISION + '.' + (c.rev || 0),
      support: 'https://github.com/mtgims/hon-extensions',
      api: 1,
      description: (c.about || 'Manga, manhwa and manhua') + ' from ' + BARE,
      icon: c.icon,
      site: SITE + '/',
      languages: c.languages,
      hosts: [BARE],
      alsoOn: c.alsoOn,
      rateLimits: [{ host: BARE, requests: 3, seconds: 1 }],
      links: [{ match: '^https?://(?:www\\.|m\\.)?' + BARE.replace(/\./g, '\\.') + '/manga/([^/?#]+)', id: '$1' }],
      sorts: [
        { key: 'last_chapter_time.za', label: 'Latest update' },
        { key: 'views.az', label: 'Most viewed' },
        { key: 'rating.za', label: 'Best rated' },
        { key: 'name.az', label: 'Name' },
      ],
      feeds: [
        { key: 'latest', label: 'Latest updates' },
        { key: 'popular', label: 'Most viewed' },
      ],
      filters: [
        {
          key: 'type', type: 'select', label: 'Type', default: '',
          options: [['', 'Any'], ['manga', 'Manga'], ['manhwa', 'Manhwa'], ['manhua', 'Manhua']].map(([value, label]) => ({ value, label })),
        },
        {
          key: 'status', type: 'select', label: 'Status', default: '',
          options: [['', 'Any'], ['0', 'Ongoing'], ['1', 'Completed']].map(([value, label]) => ({ value, label })),
        },
        { key: 'year', type: 'number', label: 'Year', default: 0 },
      ],
      capabilities: ['suggest'],
    },

    async search(q, cursor) {
      const page = cursor || 1;
      const at = page > 1 ? '/' + page + '.html' : '';
      const text = q.text.trim();
      const f = q.filters;
      if (q.feed === 'popular') return listed('/directory' + at + '?views.az', page);
      const asked = text || q.include.length || q.exclude.length || f.type || f.status || Number(f.year) > 0;
      if (q.feed === 'latest' || (!asked && !q.sort)) return listed('/latest' + at, page);
      /** @type {Record<string, string | number>} */
      const p = { name: text, page, advopts: 1 };
      /** @type {string[][]} */
      const genres = [[], []];
      for (const [i, list] of [q.include, q.exclude].entries()) {
        for (const t of list) {
          const at = t.indexOf(':'), ns = at < 0 ? 'genre' : t.slice(0, at), name = tagName(at < 0 ? t : t.slice(at + 1));
          const g = MANGAHOME_GENRES.find((x) => tagName(x) === name);
          if ((ns === 'author' || ns === 'artist') && !i && !p[ns]) {
            p[ns + '_method'] = 'cw';
            p[ns] = name;
          } else if ((ns === 'genre' || ns === 'tag') && g) genres[i].push(g.toLowerCase());
          else throw host.error('site', c.name + ' can’t search for "' + (i ? '-' : '') + t + '".');
        }
      }
      // Only the directory and the page of one genre can be sorted.
      if (!text && !p.author && !p.artist && genres[0].length < 2 && !genres[1].length && !f.type && !f.status && !(Number(f.year) > 0)) {
        return listed('/' + (genres[0][0] || 'directory') + at + (q.sort ? '?' + q.sort : ''), page);
      }
      if (genres[0].length) p.ingenres = genres[0].join(',');
      if (genres[1].length) p.exgenres = genres[1].join(',');
      if (f.type) p.type = String(f.type);
      if (f.status) p.is_completed = String(f.status);
      if (Number(f.year) > 0) Object.assign(p, { released_method: 'eq', released: Number(f.year) });
      return listed('/search', page, p);
    },

    async item(id) {
      const r = await get('/manga/' + id);
      // A title it doesn't have leads to a search for its name.
      if (!/\/manga\//.test(r.url)) throw gone();
      const [d] = await r.select('html', { title: '.manga-detail h1', cover: 'img.detail-cover@src', about: '.manga-detailmiddle p.hide' });
      const title = clean(d?.title);
      if (!title) throw gone();
      const tags = (await r.select('.manga-detailmiddle p a')).filter((a) => MANGAHOME_GENRES.some((g) => tagName(g) === tagName(a.text || ''))).map((a) => 'genre:' + tagName(a.text || ''));
      for (const ns of ['author', 'artist']) for (const a of await r.select('.detail-info a[href^="/' + ns + '/"]')) if (clean(a.text)) tags.push(ns + ':' + tagName(a.text || ''));
      const html = await r.text();
      const status = /<span>Status:<\/span>\s*(\w+)/.exec(html)?.[1];
      if (status) tags.push('status:' + tagName(status));
      const names = textOf(/<span>Alternative Name:<\/span>([^<]*)/.exec(html)?.[1] || '').split(/\s*;\s*/).filter((n) => n && n !== title && n !== 'None');
      /** @type {Hon.Chapter[]} */
      const chapters = [];
      for (const x of await r.select('ul.detail-chlist > li', { href: 'a@href', name: 'span.vol', time: 'span.time' })) {
        const ch = /\/manga\/[^/]+\/((?:v[^/]+\/)?c[^/]+)/.exec(String(x.href || ''))?.[1];
        if (!ch) continue;
        const number = Number(/c0*(\d+(?:\.\d+)?)$/.exec(ch)?.[1]);
        const volume = /^v0*(\d+)/.exec(ch)?.[1];
        chapters.push({
          id: ch, title: (volume ? 'Vol. ' + volume + ' ' : '') + 'Chapter ' + (Number.isFinite(number) ? number : ch.replace(/^.*c/, '')) + (clean(x.name) ? ': ' + clean(x.name) : ''),
          number: Number.isFinite(number) ? number : undefined, posted: parseDate(clean(x.time).replace(/^(today|yesterday)\s+/i, '').replace(/,(\d{4})$/, ' $1'), 'mdy'), language: c.languages[0],
        });
      }
      chapters.reverse();
      readingOrder(chapters);
      return {
        id, title, altTitle: names[0], altTitles: names.length ? names : undefined, thumb: picture(d?.cover), url: SITE + '/manga/' + id, kind: 'series',
        tags: [...new Set(tags)], description: clean(d?.about) || undefined, chapters,
      };
    },

    async pages(req) {
      if (!req.chapter) throw host.error('site', 'Pick a chapter of this series.');
      const path = '/manga/' + req.id + '/' + req.chapter;
      const r = await get(path);
      let urls = (await r.select('#viewer img.image', { src: '@src' })).map((i) => resolveUrl(String(i.src), SITE + '/'));
      if (!urls.length) {
        const html = await r.text();
        const cid = /chapter_id\s*=\s*(\d+)/.exec(html)?.[1], total = Number(/imagecount\s*=\s*(\d+)/.exec(html)?.[1]) || 0;
        /** Each answer has the page asked for and the next one. @type {string[]} */
        const found = [];
        const starts = Array.from({ length: Math.ceil(total / 2) }, (_, i) => i * 2 + 1);
        await Promise.all(starts.map(async (page) => {
          const script = await (await host.fetch(SITE + path + '/chapterfun.ashx', { query: { cid: cid || '', page, key: '' }, headers: { Referer: SITE + path + '/', 'X-Requested-With': 'XMLHttpRequest' } })).text();
          unpacked(script).slice(0, 2).forEach((u, i) => (found[page - 1 + i] = u));
        }));
        for (let i = 0; i < total; i++) if (!found[i]) throw host.error('site', c.name + ' gave no picture for page ' + (i + 1) + '.');
        urls = found.slice(0, total);
      }
      if (!urls.length) throw host.error('site', c.name + ' has no pages for this chapter.');
      return urls.map((url) => ({ url, headers: REF }));
    },

    async suggest(text) {
      const t = tagName(text);
      return MANGAHOME_GENRES.map(tagName).filter((g) => g.includes(t)).map((g) => ({ tag: 'genre:' + g }));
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

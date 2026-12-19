// @ts-check
// WebtoonClub (webtoonclub.com): lists from its pages, chapters from the API its pages use,
// a chapter's pages from the data its reader page carries.

const VERSION = '1.1.0';
const SITE = 'https://webtoonclub.com';
const STATUSES = ['ongoing', 'completed', 'hiatus', 'cancelled'];
const TYPES = ['manhwa', 'manga', 'manhua', 'comic'];

/** @param {ExtensionHost.Response} r */
async function checked(r) {
  if (r.ok) return r;
  if (r.status === 404) throw host.error('notFound', 'Not on WebtoonClub (removed, or a wrong link).');
  if (r.status === 429) throw host.error('limit', 'WebtoonClub asks to slow down. Try again in a minute.');
  throw host.error('site', 'WebtoonClub answered ' + r.status + '.');
}

/** @param {string} path @param {ExtensionHost.FetchOptions['query']} [query] */
async function get(path, query) {
  return checked(await host.fetch(SITE + path, { query }));
}

/** @param {string | null | undefined} s */
const absolute = (s) => (!s ? undefined : /^https?:\/\//.test(s) ? s : SITE + (s.startsWith('/') ? '' : '/') + s);

/** The largest entry of a srcset. @param {string | null | undefined} srcset */
function largest(srcset) {
  const all = String(srcset || '').split(',').map((x) => x.trim().split(/\s+/)[0]).filter(Boolean);
  return absolute(all[all.length - 1]);
}

/** Genres by lowercase name: their slugs; kept a day. @returns {Promise<Record<string, string>>} */
async function genres() {
  /** @type {Record<string, string> | null} */
  let index = await host.cache.get('genres');
  if (!index) {
    const r = await get('/api/genres');
    index = {};
    for (const g of await r.json()) index[String(g.name).toLowerCase()] = String(g.slug);
    await host.cache.set('genres', index, 86400);
  }
  return index;
}

/** The facts list of a series page ("Type", "Status"…), from its HTML. @param {string} html */
function facts(html) {
  /** @type {Record<string, string>} */
  const out = {};
  for (const m of html.matchAll(/<dt[^>]*>([^<]*)<\/dt>\s*<dd[^>]*>([\s\S]*?)<\/dd>/g)) {
    out[m[1].trim().toLowerCase()] = m[2].replace(/<[^>]+>/g, ' ').replace(/&amp;/g, '&').replace(/&#x27;/g, "'").replace(/&quot;/g, '"').replace(/\s+/g, ' ').trim();
  }
  return out;
}

/** The Book entry of a page's JSON-LD. @param {string} html */
function book(html) {
  for (const m of html.matchAll(/<script type="application\/ld\+json">([\s\S]*?)<\/script>/g)) {
    try {
      const j = JSON.parse(m[1]);
      const found = (j['@graph'] || [j]).find((/** @type {any} */ x) => x['@type'] === 'Book');
      if (found) return found;
    } catch {
      // Not ours.
    }
  }
  return null;
}

/** Next.js streams a page's data as escaped strings; this gives it back as plain text. @param {string} html */
function flight(html) {
  let out = '';
  for (const m of html.matchAll(/self\.__next_f\.push\(\[1,("(?:[^"\\]|\\.)*")\]\)/g)) {
    try {
      out += JSON.parse(m[1]);
    } catch {
      // A piece that isn't text.
    }
  }
  return out;
}

/** The JSON array or object that starts at `from` in `text`. @param {string} text @param {number} from */
function jsonAt(text, from) {
  const open = text[from], close = open === '[' ? ']' : '}';
  let depth = 0, inString = false;
  for (let i = from; i < text.length; i++) {
    const c = text[i];
    if (inString) {
      if (c === '\\') i++;
      else if (c === '"') inString = false;
    } else if (c === '"') inString = true;
    else if (c === open) depth++;
    else if (c === close && --depth === 0) return JSON.parse(text.slice(from, i + 1));
  }
  return null;
}

/** "chapter-4.1" → "4.1": the site's chapter links and labels use it. @param {string} slug */
const slugNumber = (slug) => String(slug).replace(/^chapter-/, '');

/** @param {any} c @returns {Hon.Chapter} */
function toChapter(c) {
  const label = slugNumber(c.slug);
  const n = Number(c.chapterNumber);
  return {
    id: label,
    title: 'Chapter ' + label + (c.title ? ': ' + c.title : ''),
    number: Number.isFinite(n) ? n : undefined,
    // pageCount isn't the number of pages the reader gets (147 for 113), so Hon counts them itself.
    posted: c.date || undefined,
    language: 'en',
  };
}

/** @type {Hon.Extension<number>} */
var extension = {
  manifest: {
    id: 'com.webtoonclub',
    name: 'WebtoonClub',
    version: VERSION,
    support: 'https://github.com/mtgims/hon-extensions',
    api: 1,
    description: 'Search, read and download manhwa, manga and manhua from webtoonclub.com, chapter by chapter',
    icon: 'data:image/webp;base64,UklGRhoFAABXRUJQVlA4WAoAAAAQAAAAXwAAXwAAQUxQSCoBAAABgJvtn9PmX9xVt4KoxBCi5lSdF0ArOSstgWZIzKDYpTKHvzvz/B2B5+FXOkTEBFB2VY2ayYZTKWnK66TZ8BUVbmxnzFL6l0m3borRtncUkMee1QV4d1sBur33cgUDATsMcri5wF3cZHJLAbx0GYKFQF4E33hDAT3wvtB3AvtOf7JbXFtLRKYnwGNDVD8iO1pSXYHeVf4E28RvMDaOmgK+maBLNujWjI5TdK/y7/+fH1N0r4yON+jWCbpRE91zxNg48ifYxlXVxdZRZI/IjpbIxMhiQ0ThFtc2JCLSd7hu9SfyBqgGFfq6Nsc0r9H3bolo6Sirm+NZOMpe66MZBJS3crtFsr3zKL8O4yOKYxxqKtTYzpjLx5Nu3VDhqho1kzWnZUl5nTQjX1F2VlA4IMoDAACQFQCdASpgAGAAPk0gi0QioiEZW8yIKATEswBqP8r9m/Kr2Sqn/VPw764P7N1+vE/n3+u6QHmAfwDoAeYDygPUV+qvsAfsZ1iXoAdLH5TOq2Mbxy83KMDs8fw0TNLfF+/8R4k+YvKvX31zfKSF8kjVcxsJ/pIT6CID6PtzXWrS6pBQ04fjMXKnyqM/7I9e953ywJO7N1oHMSevE+XNshzAiTT4eujbxQaArfog2dq/n7VISiAAAP79pd3EBkBZmDvMk/u2pICJFjcecXgbUIT055uE/lJcW9xUvLVEKEgDX0diNj4MOyE5dlqk3bXqhhTpTX+sIPgppPW3FzLgJALUD4KDKN0fpfHtbm6vp3xUTdl9g2psHmd2Kl7+xjTLF59Sx+ltm/irqBm3V8k3uLmkQjGuvWa8HeEDtnP8FAfVFR0YoaFczYj1WDleLXiWQh2qxPobVHe3XN0xqJQoENPXr4ppUxlEEC5IJP/VKgTabUy5y6Kol0r8KkZIuzLced0/I/9pBjXgJLN/9O/PgFsdXThxHulu0xcjY8mv27eMRl3y1sRSSxOZIo/t4DdERekz1yz0ekqCKid1USd9vAXnR1bSeyLy+w0gE7wCUwdQ3X9xT5YDDncpL1YnqgUkGIeLJQP0dgWDpVYz5dfDptUAilXT/IiGMHBuL7o+/K6cxI3bfjYsE1z+s8TaeLi2SKuICJyHisdauR7axqxNiig+fYUR8cXPR2MfmjizdNyN42Hvh2Bh5HENIxZmwTVKD7GppCZuxdYsUDye4SzUkp1tixk9yUQRzkQC66MZSurpJgvkQgqcpnv8ivzykGVEsKLP3sOBTdRK9J47W7NVfqbe/09CzZ+7ceHHX54+CVjmkgQ4Mg+MS0SyYmblynAiVt8efaX7y2Mkzk1G0ORQ4IQ0UXaV4D/qLOFJKEp4zpBw37SxYO1LZuRVNKjsgdnjaqdjzzoBrSkZ9h5gfRcJv1BRrQwmLlde+aWPE6dg1Y2sPboINw1HTRdF+2lL8+LZsMp98TtLY6YM3I6csGL/Qf7dct+yM3Q5K+bxv3vgAn+MaM+dWuWb7OmBS9A5WNp4e2KcC8oT11Tkcpz0CyMY9sJAjnyHdwkMhbX6f3z9nVj3+twu/PtbOk9mGE+MYTX4ppuQ+mqnn3m2LPH9IxO1tl/+e/iQXr557f/SQLBYPQFist+KXwRLjsogkdYK6WY6n9lplkT7wDjON9a52hhntkYdmNzgrIikcyyf3/fN8sxLJzNBkFiMf5zJRF1bITH3FVZJJ9rEhaoqAAAA',
    site: SITE + '/',
    languages: ['en'],
    hosts: ['webtoonclub.com'],
    // Not documented. Kept well under what a reader does.
    rateLimits: [{ host: 'webtoonclub.com', requests: 2, seconds: 1 }],
    links: [{ match: '^https?://(?:www\\.)?webtoonclub\\.com/webtoon/([^/?#]+)', id: '$1' }],
    sorts: [
      { key: 'latest', label: 'Latest update' },
      { key: 'popular', label: 'Popular' },
      { key: 'rating', label: 'Top rated' },
      { key: 'a-z', label: 'Title' },
    ],
    feeds: [
      { key: 'latest', label: 'Latest updates' },
      { key: 'popular', label: 'Popular' },
      { key: 'top', label: 'Top rated' },
    ],
    filters: [
      {
        key: 'rating', type: 'select', label: 'Content rating', default: '',
        help: 'All of them by default: what to leave out is up to you',
        options: [['', 'All'], ['safe', 'Up to safe'], ['suggestive', 'Up to suggestive'], ['erotica', 'Up to erotica']].map(([value, label]) => ({ value, label })),
      },
      {
        key: 'status', type: 'select', label: 'Publication status', default: '',
        options: [{ value: '', label: 'Any' }, ...STATUSES.map((t) => ({ value: t, label: t[0].toUpperCase() + t.slice(1) }))],
      },
      {
        key: 'types', type: 'multiselect', label: 'Type', default: [], help: 'None picked = any',
        options: TYPES.map((t) => ({ value: t, label: t[0].toUpperCase() + t.slice(1) })),
      },
    ],
    capabilities: ['suggest'],
  },

  /** @param {Hon.Query} q @param {number | null} cursor @returns {Promise<Hon.Page<number>>} */
  async search(q, cursor) {
    const page = cursor || 1;
    const f = q.filters || {};
    /** @type {string[]} */ const included = [];
    /** @type {string[]} */ const excluded = [];
    let status = String(f.status || '');
    let types = Array.isArray(f.types) ? f.types.map(String) : [];
    let author = '';
    const index = q.include.length || q.exclude.length ? await genres() : {};
    for (const [given, on] of /** @type {const} */ ([[q.include, true], [q.exclude, false]])) {
      for (const t of given) {
        const at = t.indexOf(':'), ns = at < 0 ? 'genre' : t.slice(0, at), name = (at < 0 ? t : t.slice(at + 1)).trim().toLowerCase();
        if ((ns === 'genre' || ns === 'tag') && index[name]) (on ? included : excluded).push(index[name]);
        else if (ns === 'status' && on && STATUSES.includes(name)) status = name;
        else if (ns === 'type' && on && TYPES.includes(name)) types = [name];
        else if (ns === 'author' && on) author = name.replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
        // Hon applies what the site can't (leaving out a status, an author) through the user's own rules.
        else if (on) throw host.error('site', 'WebtoonClub has no genre "' + t + '".');
      }
    }
    const feedSort = /** @type {Record<string, string>} */ ({ latest: 'latest', popular: 'popular', top: 'rating' })[q.feed];
    const text = q.text.trim();
    const r = await get('/webtoons', {
      search: text || null,
      sort: feedSort || q.sort || null,
      status: status || null,
      rating: f.rating ? String(f.rating) : null,
      types: types.length ? types.join(',') : null,
      genres: included.length ? included.join(',') : null,
      excludeGenres: excluded.length ? excluded.join(',') : null,
      author: author || null,
      page: page > 1 ? page : null,
    });
    const cards = await r.select('a[href^="/webtoon/"]', { href: '@href', title: 'h3', alt: 'img[data-cover]@alt', srcset: 'img[data-cover]@srcset', src: 'img[data-cover]@src' });
    /** @type {Hon.Item[]} */
    const items = [];
    const seen = new Set();
    for (const c of cards) {
      const id = /^\/webtoon\/([^/?#]+)$/.exec(String(c.href))?.[1];
      if (!id || !(c.srcset || c.src) || seen.has(id)) continue;
      seen.add(id);
      items.push({ id, title: c.title || c.alt || id, thumb: largest(c.srcset) || absolute(c.src), url: SITE + '/webtoon/' + id, kind: 'series' });
    }
    const more = (await r.select('a[aria-label="Go to next page"]')).length > 0;
    return { items, next: more ? page + 1 : null };
  },

  /** @param {string} id @returns {Promise<Hon.Item>} */
  async item(id) {
    const html = await (await get('/webtoon/' + encodeURIComponent(id))).text();
    const comic = /data-comic-id="(\d+)"/.exec(html)?.[1];
    const b = book(html);
    if (!comic || !b) throw host.error('site', 'WebtoonClub changed its series page; this extension needs an update.');
    const info = facts(html);
    const title = /<h1[^>]*>([\s\S]*?)<\/h1>/.exec(html)?.[1].replace(/<[^>]+>/g, '').trim() || b.name || id;
    /** @type {string[]} */
    const tags = [];
    for (const g of b.genre || []) tags.push('genre:' + String(g).toLowerCase());
    for (const a of b.author || []) if (a?.name) tags.push('author:' + String(a.name).toLowerCase());
    if (info.type) tags.push('type:' + info.type.toLowerCase());
    if (info.status) tags.push('status:' + info.status.toLowerCase());
    const data = flight(html);
    const rating = /"ratingAvg":"?([\d.]+)"?,"ratingCount":(\d+)/.exec(data);
    const alts = (b.alternateName || []).filter((/** @type {string} */ a) => a && a !== 'None' && a !== 'Status' && a !== title);
    const r = await get('/api/comics/' + comic + '/chapters');
    /** @type {any[]} */
    const rows = (await r.json()).chapters || [];
    rows.sort((x, y) => Number(x.chapterNumber) - Number(y.chapterNumber));
    const released = /(\d{4})/.exec(info.released || String(b.datePublished || ''))?.[1];
    return {
      id,
      title: title.replace(/&amp;/g, '&').replace(/&#x27;/g, "'"),
      altTitle: alts[0],
      altTitles: alts,
      thumb: b.image || undefined,
      url: SITE + '/webtoon/' + id,
      kind: 'series',
      tags: [...new Set(tags)],
      category: info.type || undefined,
      rating: rating && Number(rating[2]) > 0 ? Math.round(Number(rating[1]) * 10) / 10 : undefined,
      posted: released ? released + '-01-01' : undefined,
      description: [b.description || '', alts.length ? 'Also known as: ' + alts.join(' · ') : '', info.origin ? 'Origin: ' + info.origin : '']
        .filter(Boolean).join('\n\n') || undefined,
      chapters: rows.map(toChapter),
    };
  },

  /** @param {{ id: string, chapter: string | null }} req @returns {Promise<Hon.Image[]>} */
  async pages(req) {
    if (!req.chapter) throw host.error('site', 'Pick a chapter of this series.');
    const html = await (await get('/webtoon/' + encodeURIComponent(req.id) + '/chapter/' + encodeURIComponent(req.chapter))).text();
    const data = flight(html);
    const at = data.indexOf('"images":[');
    /** @type {any[] | null} */
    const images = at < 0 ? null : jsonAt(data, at + '"images":'.length);
    if (!images?.length) throw host.error('site', 'WebtoonClub has no pages for this chapter.');
    return images
      .slice()
      .sort((a, b) => Number(a.sortOrder) - Number(b.sortOrder))
      .map((i) => SITE + '/uploads/' + String(i.filename).replace(/^\/+/, ''));
  },

  /** @param {string} text */
  async suggest(text) {
    const t = text.trim().toLowerCase();
    if (!t) return [];
    const index = await genres();
    return [...Object.keys(index).map((g) => 'genre:' + g), ...STATUSES.map((s) => 'status:' + s), ...TYPES.map((s) => 'type:' + s)]
      .filter((k) => k.includes(t))
      .sort((a, b) => Number(!a.split(':')[1].startsWith(t)) - Number(!b.split(':')[1].startsWith(t)) || a.localeCompare(b))
      .slice(0, 20)
      .map((tag) => ({ tag }));
  },

  tests: {
    async 'latest updates list series with covers'() {
      /** @type {Hon.Page} */
      const r = await this.search({ text: '', include: [], exclude: [], sort: '', feed: 'latest', minPages: 0, maxPages: 0, filters: {} }, null);
      if (r.items.length < 20) throw new Error('only ' + r.items.length + ' listed');
      if (!r.items.every((i) => i.thumb)) throw new Error('no covers');
    },
    async 'a series opens with chapters, and a chapter has pages'() {
      /** @type {Hon.Page} */
      const r = await this.search({ text: '', include: [], exclude: [], sort: '', feed: 'popular', minPages: 0, maxPages: 0, filters: {} }, null);
      const item = await this.item(r.items[0].id);
      if (!item.chapters?.length) throw new Error('no chapters');
      const pages = await this.pages({ id: item.id, chapter: item.chapters[item.chapters.length - 1].id });
      if (!pages.length || !String(pages[0]).startsWith('https://')) throw new Error('bad pages');
    },
  },
};

// For the offline tests.
var webtoonclubInternals = { largest, facts, book, flight, jsonAt, slugNumber, toChapter };

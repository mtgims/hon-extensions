// @ts-check
// WebtoonClub (webtoonclub.com): lists from its pages, chapters from the API its pages use,
// a chapter's pages from the data its reader page carries.

const VERSION = '1.0.1';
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
    icon: 'data:image/png;base64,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',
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

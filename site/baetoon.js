// @ts-check
// BaeToon (baetoon.com): search through the JSON API its pages use, series and chapters from
// the data its Next.js pages send (React Server Components).

const VERSION = '1.0.5';
const SITE = 'https://baetoon.com';
// Its image servers refuse some pages without the site as Referer, and their Cloudflare
// challenges Hon's connections that pass as a browser, not an app that says what it is.
const IMAGE_HEADERS = { Referer: SITE + '/', 'User-Agent': 'Hon BaeToon extension/' + VERSION };
const STATUSES = ['ongoing', 'completed'];
const LIMIT = 24;
// What the site puts when it doesn't know who made a title.
const PLACEHOLDERS = ['korean creator', 'korean studio'];

/** @param {ExtensionHost.Response} r */
async function checked(r) {
  if (r.ok) return r;
  if (r.status === 404) throw host.error('notFound', 'Not on BaeToon (removed, or a wrong link).');
  if (r.status === 429) throw host.error('limit', 'BaeToon asks to slow down. Try again in a minute.');
  throw host.error('site', 'BaeToon answered ' + r.status + '.');
}

/**
 * The object under `key` in a page's server-component data. Without the bare `_rsc` parameter
 * the site redirects such requests to it.
 * @param {string} path @param {string} key
 */
async function pageData(path, key) {
  const r = await checked(await host.fetch(SITE + path + (path.includes('?') ? '&' : '?') + '_rsc', { headers: { rsc: '1' } }));
  const text = await r.text();
  const at = text.indexOf('"' + key + '":');
  return at < 0 ? null : jsonAt(text, at + key.length + 3);
}

/** The JSON value that starts at `from` in `text` (an object or array). @param {string} text @param {number} from */
function jsonAt(text, from) {
  const open = text[from];
  if (open !== '{' && open !== '[') return null;
  const close = open === '[' ? ']' : '}';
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

/**
 * A check on the image servers can't be passed in a browser Hon shows. Say so instead of a
 * reader of errors.
 * @param {string} url
 */
async function imagesRefused(url) {
  const r = await host.fetch(url, { browserCheck: false, headers: IMAGE_HEADERS });
  return r.status === 403 && (r.headers['cf-mitigated'] || '').toLowerCase() === 'challenge';
}

/** @param {unknown} name */
const person = (name) => {
  const s = String(name || '').trim();
  return s && !PLACEHOLDERS.includes(s.toLowerCase()) ? s : '';
};

/**
 * Each person in the site's author or artist field, which lists several in one, comma between
 * ("Hermod (헤르모드), U-Ne Cho (조우네)"). Commas in brackets are part of a name.
 * @param {unknown} field @returns {string[]}
 */
function people(field) {
  /** @type {string[]} */
  const out = [];
  let depth = 0, from = 0;
  const s = String(field || '');
  for (let i = 0; i <= s.length; i++) {
    const c = s[i];
    if (c === '(' || c === '[') depth++;
    else if ((c === ')' || c === ']') && depth > 0) depth--;
    else if (i === s.length || (c === ',' && depth === 0)) {
      const p = person(s.slice(from, i));
      if (p && !out.includes(p)) out.push(p);
      from = i + 1;
    }
  }
  return out;
}

/** @param {any} m @returns {Hon.Item} */
function toItem(m) {
  /** @type {string[]} */
  const tags = [];
  for (const t of m.tags || []) tags.push('genre:' + String(t).toLowerCase());
  for (const t of m.keywords || []) tags.push('keyword:' + String(t).toLowerCase());
  for (const p of people(m.author)) tags.push('author:' + p.toLowerCase());
  for (const p of people(m.artist)) tags.push('artist:' + p.toLowerCase());
  if (m.type) tags.push('type:' + String(m.type).toLowerCase());
  if (m.status) tags.push('status:' + String(m.status).toLowerCase());
  if (m.adultContent) tags.push('other:adult');
  if (m.officialTranslation || m.isOfficial) tags.push('other:official translation');
  if (m.animeAdaptation) tags.push('other:anime adaptation');
  const alt = (m.alternativeNames || []).find((/** @type {string} */ a) => a && a !== m.title);
  const year = /^\d{4}$/.test(String(m.released || '')) ? m.released + '-01-01' : undefined;
  const description = String(m.description || m.synopsis || '').trim();
  return {
    id: String(m.id),
    title: m.title || '',
    altTitle: alt || undefined,
    thumb: m.coverNormal || m.cover || undefined,
    url: SITE + '/title-detail/' + m.id,
    kind: 'series',
    tags: [...new Set(tags)],
    category: m.type || undefined,
    rating: Number(m.rating) > 0 ? Math.round(Number(m.rating) * 10) / 10 : undefined,
    favorites: m.subscribers || m.subscriptions || undefined,
    posted: year,
    // "Read X Manhwa in English online on Baetoon." is the site's filler, not a synopsis.
    description: description && !/^Read .* online on Baetoon\.?$/i.test(description) ? description : undefined,
  };
}

/** "12", "12.5": no trailing zeros. @param {number} n */
const number = (n) => String(Math.round(n * 1000) / 1000);

/**
 * Each upload of each chapter, once per source (a source's repeat uploads: its newest).
 * @param {any[]} list @returns {Hon.Chapter[]}
 */
function toChapters(list) {
  /** @type {Hon.Chapter[]} */
  const out = [];
  for (const c of list) {
    const n = Number(c.number);
    const has = c.number != null && c.number !== '' && Number.isFinite(n);
    const rest = String(c.title || '').replace(/^\s*(?:chapter|episode|ch\.?|ep\.?)\s*[\d.]+\s*[:.\-–—]?\s*/i, '').trim();
    /** @type {Map<string, any>} */
    const bySource = new Map();
    for (const u of c.sources?.length ? c.sources : [c]) {
      const key = String(u.sourceName || '');
      const had = bySource.get(key);
      if (!had || String(u.datetime) > String(had.datetime)) bySource.set(key, u);
    }
    for (const u of bySource.values()) {
      out.push({
        id: String(u.id),
        title: has ? 'Chapter ' + number(n) + (rest ? ': ' + rest : '') : String(c.title || 'Oneshot'),
        number: has ? n : undefined,
        language: String(u.lang || c.lang || 'en').toLowerCase(),
        groups: u.sourceName ? [String(u.sourceName)] : [],
        posted: u.datetime || undefined,
        // The site's count can be off; Hon counts the pages the reader gets.
      });
    }
  }
  return out;
}

/** Each chapter once: from the source with most chapters of the series, then the newest. @param {Hon.Chapter[]} list */
function onePerNumber(list) {
  /** @type {Map<string, number>} */
  const count = new Map();
  for (const c of list) for (const g of c.groups || []) count.set(g, (count.get(g) || 0) + 1);
  const score = (/** @type {Hon.Chapter} */ c) => count.get((c.groups || [])[0] || '') || 0;
  /** @type {Map<string, Hon.Chapter>} */
  const best = new Map();
  for (const c of list) {
    const key = c.number == null ? c.id : String(c.number);
    const had = best.get(key);
    if (!had || score(c) > score(had) || (score(c) === score(had) && String(c.posted) > String(had.posted))) best.set(key, c);
  }
  return list.filter((c) => best.get(c.number == null ? c.id : String(c.number)) === c);
}

/** The site's genre names by lowercase name; kept a day. @returns {Promise<Record<string, string>>} */
async function genres() {
  /** @type {Record<string, string> | null} */
  let index = await host.cache.get('genres');
  if (!index) {
    /** @type {string[] | null} */
    const list = await pageData('/advanced-search', 'initialGenres');
    index = {};
    for (const g of list || []) index[g.toLowerCase()] = g;
    await host.cache.set('genres', index, 86400);
  }
  return index;
}

/** @type {Hon.Extension<number>} */
var extension = {
  manifest: {
    id: 'com.baetoon',
    name: 'BaeToon',
    version: VERSION,
    support: 'https://github.com/mtgims/hon-extensions',
    api: 1,
    description: 'Search, read and download manhwa, manga and manhua from baetoon.com, chapter by chapter',
    icon: 'data:image/webp;base64,UklGRsgFAABXRUJQVlA4WAoAAAAQAAAAXwAAXwAAQUxQSL8BAAABkKxt2xlJ79e2u3d9BD22dQC2be1sz6xs27ZtLG3bqSSFyf8Ngq7KtxpdETEB8JhZtueSiy9M9mnw1ZUVfctlo1TJpqDJqjsG+9y8v7pJgScCKI6Q3uaIxiJqR9pmgFzZUuW1Goupra3igSgusfVNFvVm20Q7ssse9p6F/TAqAwRHyhyrs7jGuAwCiH5JGqqzwPrQJAAEENq+Z5E/dCDYVrzBQt+uaJO1lsVelfVLu69yaW0A5B5kwQ8VAo2/ShZohvRlHEUrErHUN4tZ+YZXZJbciAYrxayY2VK+uV3SKRAVAfUuc1SsKJ/w/JMcM8onZ1/EjG+fmbGjfBJU0v3NVbESjsWxLG+/lSrx/uNeBaXTX0r3/Lx05xdKt6SHIZverewd2e6UpK+WbXUmmgUk01sABSckO5YPUBddLr0TAMrdKtfGHAKAWg+lulsVtnE9v8r0uVucDSFtalii0MRkOFL+rLA84ZlZICfkzghIo03Lg1tC+pDnsjztnwpyAyC+4f6gHKEDjRIJ3vMHXg/LEL42qAiE0owr7rnnRcRvkRd7exXHEwACQORABNu8esO3PzD9oz/YO6JeIcHWBgAAVlA4IOIDAAAwFQCdASpgAGAAPlEijkSjoiEXGwSYOAUEsQBonlqD6I5cPyCX6HMXOs8TLp2eYD9p+qJ/o/UA/bvrHfQv8uP2Tf3U9I47XtLcz0YCfVdH8Rg5CEJb9voo8Y1avRp+uZTDTdWDCPost+kI5pkfTd3z4pZYlbLr2Hv5L5tAlbFx20MFHmyajWjSD+TBAUUr7e3gtRifSUZN74DZGYYk6FZxP4nmM0k3/2djJS4dFcqxfQAAAP7/h/db6uCG0jR4xtds8l/yVc/VFnnbPtn+B1T67K0DoApajCR/xwMhyYYyQww/TO3VFH7df3Lo5VyQ0ZvFlf2MXqjyyqLMiLf9l9O5SLSBjHJOzvERo+jsxjPzpDn1Mn7ht/XhoOzN9Qijo9DZOc/gKeu0b/m/lRK7/7XgAu/jgN3+newXRwD09SWDaQ/AEiscv/jVpf7Y274V4xPChwG99Lja73LP5r7lv9JZbZlrWaIOaryL6u3O6TnY+p02kzmamWI+pAKX8sVlONLMBFGsqNsaYq/WfM7lfDzVY1MtUwDxvZRbeUT4uH+gr2UQnVktafczYnsfj4Av62EqtxZuGVPfZzL6f5ZlfqJVB7P1Ggi6iOxwAo2eBd5GVM7tlGOJzHnS4d3dbhq/h5Ain4OqlxEGMhXXrHQn/LV/9+zm12de8kt1lCJxxa+dG3id0/AL8q/He6a49AQ+QcpEM4gIzi/CS5kpfaBLWTX7WEcdtohR8XshLwg0Lg9QiSfJLa5BusMNR1/xtpuQSIm+Et21BgWyDQhO2tqfTvpzxd2mU8Bz8Ni/JIQ0+p2xeC3xATvw2fCiWsGwkDJDY8k9ALqB9/9gyF1b8WcpIG0pCZueafMG9othG6m5h2YoImHufE96+9BhkgfNkHH/MQOpm2GgogxCJFLoITTPDZPw16FSF7EiAWgfr6Jdz3ptejO9cFCwQQLsGuf/xYen/jU59D9DvPJv5dn7SWuDJn7fv4naKBkZUeyVhCpV+nLFlj73CMs3Yj4JLoBHv0eyT0mXzUxivyntrFfQh9+J6zZywvo6U9S1hpa9y+5hQxshajxUKVaeC8XrXeoLLomX7kbekide35ICF+vPQXsww7zoqtNO/hcKaxjjea5V6Gd/+vCemZfziTgopDTtzY9dpfedSwZx8UH3bYMDTQWCHguuWyNRRmmiWHBUZzWkXxRElEGujHH35aurhtlDeSqV/8pDaXe5C32QjLbrs/WfE4ZxDIDfM/M8WlpmnpIW1Tw8W3ytXn2L07hCPiDe/MfO+duHY57xaARiKchVGeLzEmr8kyz6yijxw8Dwf+zYjLD+AAAA',
    site: SITE + '/',
    languages: ['en'],
    hosts: ['baetoon.com'],
    fetchHosts: ['poke-black-and-white.net', 'red-and-blue.net'],
    images: [
      { host: 'poke-black-and-white.net', headers: IMAGE_HEADERS },
      { host: 'red-and-blue.net', headers: IMAGE_HEADERS },
    ],
    // Not documented. Kept well under what a reader does.
    rateLimits: [{ host: 'baetoon.com', requests: 2, seconds: 1 }],
    links: [{ match: '^https?://(?:www\\.)?baetoon\\.com/title-detail/(?:[^/?#]*-)?([0-9a-f]{24})(?:[/?#]|$)', id: '$1' }],
    settings: [
      {
        key: 'deduplicate', type: 'toggle', label: 'One copy of each chapter', default: false,
        help: 'When several sources have the same chapter, keep one: from the source with most chapters of the series, then the newest. The chapter filter on a series page in Hon can do this per series, with sources you prefer',
      },
    ],
    sorts: [
      { key: 'most-view', label: 'Most viewed' },
      { key: 'lastest-updates', label: 'Latest update' },
      { key: 'recent-add', label: 'Recently added' },
      { key: 'top-rates', label: 'Top rated' },
      { key: 'a-z', label: 'Title' },
    ],
    feeds: [
      { key: 'latest', label: 'Latest updates' },
      { key: 'popular', label: 'Most viewed' },
      { key: 'new', label: 'Recently added' },
      { key: 'top', label: 'Top rated' },
    ],
    capabilities: ['suggest'],
  },

  /** @param {Hon.Query} q @param {number | null} cursor @returns {Promise<Hon.Page<number>>} */
  async search(q, cursor) {
    const page = cursor || 1;
    /** @type {string[]} */ const wanted = [];
    /** @type {string[]} */ const unwanted = [];
    let author = '';
    let keyword = '';
    const index = q.include.length || q.exclude.length ? await genres() : {};
    for (const [given, on] of /** @type {const} */ ([[q.include, true], [q.exclude, false]])) {
      for (const t of given) {
        const at = t.indexOf(':'), ns = at < 0 ? 'genre' : t.slice(0, at), name = (at < 0 ? t : t.slice(at + 1)).trim().toLowerCase();
        if (ns === 'author' && on) author = name;
        else if (ns === 'keyword' && on) keyword = name;
        else if ((ns === 'genre' || ns === 'tag') && !index[name]) {
          if (on) throw host.error('site', 'BaeToon has no genre "' + t + '".');
        }
        // Checked here, on each title's tags: the site takes one genre and no exclusions. Its
        // lists don't say a title's type or whether it is for adults, so those can't be searched.
        else if (ns === 'genre' || ns === 'tag' || ns === 'status') (on ? wanted : unwanted).push((ns === 'tag' ? 'genre' : ns) + ':' + name);
        else if (on) throw host.error('site', 'BaeToon can only search by genre, status, author and keyword, not "' + t + '".');
      }
    }
    const site = wanted.find((t) => t.startsWith('genre:'));
    const feedSort = /** @type {Record<string, string>} */ ({ latest: 'lastest-updates', popular: 'most-view', new: 'recent-add', top: 'top-rates' })[q.feed];
    const r = await checked(await host.fetch(SITE + '/api/titles/search', {
      headers: { Accept: 'application/json' },
      query: {
        sort: feedSort || q.sort || 'most-view',
        text: q.text.trim() || null,
        tag: site ? index[site.slice(6)] : null,
        author: author || null,
        keywords: keyword || null,
        page,
        limit: LIMIT,
      },
    }));
    const j = await r.json();
    const items = (j.data || []).map(toItem).filter((/** @type {Hon.Item} */ i) => {
      const tags = i.tags || [];
      return wanted.every((t) => tags.includes(t)) && !unwanted.some((t) => tags.includes(t));
    });
    const p = j.pagination || {};
    return { items, next: page < (p.totalPages || 0) ? page + 1 : null, total: wanted.length > 1 || unwanted.length ? undefined : p.total };
  },

  /** @param {string} id @returns {Promise<Hon.Item>} */
  async item(id) {
    const d = await pageData('/title-detail/' + encodeURIComponent(id), 'initialDetail');
    if (!d?.id) throw host.error('notFound', 'Not on BaeToon (removed, or a wrong link).');
    const item = toItem(d);
    let list = toChapters(d.chapters || []);
    if (host.settings.deduplicate) list = onePerNumber(list);
    list.sort((a, b) => (a.number ?? -1) - (b.number ?? -1) || String(a.posted).localeCompare(String(b.posted)));
    item.chapters = list;
    return item;
  },

  /** @param {{ id: string, chapter: string | null }} req @returns {Promise<Hon.Image[]>} */
  async pages(req) {
    if (!req.chapter) throw host.error('site', 'Pick a chapter of this series.');
    const d = await pageData('/chapter-detail/' + encodeURIComponent(req.chapter), 'initialDetail');
    const pages = d?.pages || [];
    if (!pages.length) throw host.error('site', 'BaeToon has no pages for this chapter.');
    if (await imagesRefused(String(pages[0]))) throw host.error('site', 'BaeToon\'s image server turns away Hon\'s connections (a Cloudflare rule Hon can\'t pass yet). Covers and pages won\'t load until Hon or the site changes.');
    return pages.map(String);
  },

  /** @param {string} text */
  async suggest(text) {
    const t = text.trim().toLowerCase();
    if (!t) return [];
    const index = await genres();
    return [...Object.keys(index).map((g) => 'genre:' + g), ...STATUSES.map((s) => 'status:' + s)]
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
      if (!r.items.some((i) => i.thumb)) throw new Error('no covers');
    },
    async 'a series opens with chapters, and a chapter has pages'() {
      /** @type {Hon.Page} */
      const r = await this.search({ text: '', include: [], exclude: [], sort: '', feed: 'popular', minPages: 0, maxPages: 0, filters: {} }, null);
      // A title can be listed before its first chapter: take the first of five that has some.
      let item;
      for (const i of r.items.slice(0, 5)) {
        item = await this.item(i.id);
        if (item.chapters?.length) break;
      }
      if (!item?.chapters?.length) throw new Error('no chapters');
      const pages = await this.pages({ id: item.id, chapter: item.chapters[0].id });
      if (!pages.length || !String(pages[0]).startsWith('https://')) throw new Error('bad pages');
    },
  },
};

// For the offline tests.
var baetoonInternals = { jsonAt, toItem, toChapters, onePerNumber, person, people };

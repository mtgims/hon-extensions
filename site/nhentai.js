// @ts-check
// nHentai, through its official API: https://nhentai.net/api/v2/docs

const SITE = 'https://nhentai.net';
const API = SITE + '/api/v2';
const NAMESPACES = ['tag', 'artist', 'character', 'parody', 'group', 'language', 'category'];

/** @typedef {{ id: number, type: string, name: string, count?: number }} NhTag */

/** @param {string} path @param {ExtensionHost.FetchOptions} [options] */
async function api(path, options = {}) {
  const key = host.settings.apiKey;
  const r = await host.fetch(API + path, {
    ...options,
    headers: { ...(options.headers || {}), ...(key ? { Authorization: 'Key ' + key } : {}) },
  });
  if (r.status === 401 || r.status === 403) {
    throw host.error('login', key ? 'nHentai refused your API key. Check it in this extension\'s settings.' : 'Add your nHentai API key in this extension\'s settings first.');
  }
  if (r.status === 404) throw host.error('notFound', 'Not on nHentai (deleted, or a wrong code).');
  if (r.status === 429) throw host.error('limit', 'nHentai asks to slow down. Try again in a minute.');
  if (!r.ok) throw host.error('site', 'nHentai answered ' + r.status + '.');
  try {
    return await r.json();
  } catch (_) {
    throw host.error('site', 'nHentai did not answer with API data. It may be blocked on your network: try a proxy.');
  }
}

/** Image and thumbnail servers, kept a day. */
async function servers() {
  /** @type {{ image_servers: string[], thumb_servers: string[] } | null} */
  let c = await host.cache.get('config');
  if (!c) {
    c = /** @type {any} */ (await api('/config'));
    if (!c || !c.image_servers?.length || !c.thumb_servers?.length) throw host.error('site', 'nHentai gave no image servers.');
    await host.cache.set('config', c, 86400);
  }
  return c;
}

/** @param {string[]} list @param {number} n */
const pick = (list, n) => list[n % list.length];
/** @param {string} p */
const slash = (p) => (p.startsWith('/') ? p : '/' + p);
/** @param {NhTag} t */
const tagName = (t) => t.type + ':' + t.name;

// List items carry tag ids only. Names are looked up 100 at a time and kept on the device,
// sharded so one write stays small.
const SHARDS = 32;

/** @param {number[]} ids @returns {Promise<Map<number, string>>} */
async function tagNames(ids) {
  const out = new Map();
  /** @type {Map<number, Record<string, string>>} */
  const shards = new Map();
  for (const id of ids) {
    const s = id % SHARDS;
    if (!shards.has(s)) shards.set(s, (await host.storage.get('tags.' + s)) || {});
    const name = /** @type {Record<string, string>} */ (shards.get(s))[id];
    if (name) out.set(id, name);
  }
  const missing = [...new Set(ids.filter((id) => !out.has(id)))];
  const changed = new Set();
  for (let i = 0; i < missing.length; i += 100) {
    /** @type {NhTag[]} */
    const got = await api('/tags/ids', { query: { ids: missing.slice(i, i + 100).join(',') } });
    for (const t of got) {
      out.set(t.id, tagName(t));
      const s = t.id % SHARDS;
      if (!shards.has(s)) shards.set(s, (await host.storage.get('tags.' + s)) || {});
      /** @type {Record<string, string>} */ (shards.get(s))[t.id] = tagName(t);
      changed.add(s);
    }
  }
  for (const s of changed) {
    try {
      await host.storage.set('tags.' + s, shards.get(s) || {});
    } catch (_) {
      // Full: look them up again next time.
    }
  }
  return out;
}

/** @param {any} j a GalleryListItem */
function listItem(j, /** @type {string[]} */ thumbs) {
  /** @type {Hon.Item} */
  const item = {
    id: String(j.id),
    title: j.english_title || '',
    altTitle: j.japanese_title || undefined,
    pages: j.num_pages,
    favorites: j.num_favorites || undefined,
    thumb: j.thumbnail ? pick(thumbs, j.id) + slash(j.thumbnail) : undefined,
    url: SITE + '/g/' + j.id + '/',
    blacklisted: j.blacklisted === true,
  };
  return { item, tagIds: /** @type {number[]} */ (j.tag_ids || []) };
}

/** @param {any[]} results */
async function items(results) {
  const { thumb_servers } = await servers();
  const parsed = results.map((j) => listItem(j, thumb_servers));
  const names = await tagNames(parsed.flatMap((p) => p.tagIds));
  return parsed.map((p) => ({ ...p.item, tags: p.tagIds.map((id) => names.get(id)).filter((t) => t !== undefined) }));
}

/** @param {any} j a paginated response @param {number} page @returns {Promise<Hon.Page<number>>} */
async function paged(j, page) {
  return { items: await items(j.result), next: page < (j.num_pages || 1) ? page + 1 : null, total: j.total };
}

/** nHentai has no female: or male: namespaces; those become plain tags. */
function term(/** @type {string} */ raw) {
  const i = raw.indexOf(':');
  const ns = i > 0 ? raw.slice(0, i) : 'tag';
  const name = (i > 0 ? raw.slice(i + 1) : raw).replace(/"/g, '');
  return (NAMESPACES.includes(ns) ? ns : 'tag') + ':"' + name + '"';
}

/** @param {Hon.Query} q */
function compile(q) {
  return [
    q.text,
    ...q.include.map(term),
    ...q.exclude.map((t) => '-' + term(t)),
    q.minPages > 0 ? 'pages:>=' + q.minPages : '',
    q.maxPages > 0 ? 'pages:<=' + q.maxPages : '',
  ].map((s) => s.trim()).filter(Boolean).join(' ');
}

/** For lists the site can't search: the query's tags, checked here. */
function matches(/** @type {Hon.Item} */ item, /** @type {Hon.Query} */ q) {
  const tags = (item.tags || []).map((t) => t.toLowerCase());
  const has = (/** @type {string} */ raw) => {
    const t = raw.toLowerCase();
    const name = t.includes(':') ? t.slice(t.indexOf(':') + 1) : t;
    return t.startsWith('tag:') || !t.includes(':') ? tags.some((x) => x.endsWith(':' + name)) : tags.includes(t);
  };
  return q.include.every(has) && !q.exclude.some(has);
}

/** @param {string} id */
async function gallery(id) {
  const k = 'g.' + id;
  /** @type {any} */
  let j = await host.cache.get(k);
  if (!j) {
    j = await api('/galleries/' + encodeURIComponent(id), { query: host.settings.apiKey ? { include: 'favorite' } : {} });
    await host.cache.set(k, j, 600);
  }
  return j;
}

/** @type {Hon.Extension<number>} */
var extension = {
  manifest: {
    id: 'net.nhentai',
    name: 'nHentai',
    version: '1.4.0',
    support: 'https://github.com/mtgims/hon-extensions',
    api: 1,
    description: 'Search, read and download from nhentai.net. Add an API key for favorites and your blacklist',
    icon: 'data:image/webp;base64,UklGRvgCAABXRUJQVlA4IOwCAABQEgCdASpgAGAAPlEkjkSjoiEVy7SwOAUEoA1efFfIcnru73E5NOwPkz3WPqteYD9AP8z/K+EA/arrAPQA8pf9Wvgv/bv0df//eRFcGaUqwIVm9UvPDyXI7iENJiQWv/Lmr+9P9m4xfXt3W1/3wObCO8PnZhkw+vAiqef99JLHebTuNhCoeXheMa3zrXXbCYRWwKBroJDNmT4W+AD+/IwgCO4B7FuPskjP0/178e5t2XKgNxP7US3wCZieosFwgplx5YLIxl2TkLTuwIKipbpekXrThA819fT7k3m1gVj+SCejOrbu13If+swzNW2KQWdV3xOSZJL07xZSfkFkKyUR0hIS3A1wlvozeJcpAj5YPdMaa6MYTzKrlmMCxuSdujcPtJ7kKcd5XUrbvmRoVcHkUdFmgFgCyPo/9QMc1hBL7xwCWLX9FoBN+GLZolFxwKQqVAlEjFvd5gr/cPMBNtorPP8IEKO3Yme8k/5UrJSSURHHcMOVl990O4cCe3tKU23MDju14itVnw60ywlp4JrsQ//4mOiLBwLDaCSSes5/M4ro7JV6PZwFuVNw030U+3KZ8sJRmGX+hUhEDf/xcXMN/QB/PFjbJcOIBNmQStgtEzMWHOOHfqL7PHYwwcGcX6wGkpmAfYci5uLoqI3QqdyxOmhsk7wYsnjIkrjFgFMa1/fEH++NA25WNqn2yt38XaPMZomwbx/TU7/I06LjHzzAlW/8527mQzq2bt+N2KBCf/+CLynr3tYOrGM57LKh8cf8jLQ+0l/igNFlf4qW96WPvleAk0Q31NyNixhuv+B/XqWVvNwDqbIKqgC/1xxX92rI+iwJ9ZKeoyHR/Dq2evdHk21/bpqmE4WUxN5Ctim9JK/WJAUqvrgYaArTFxAnX9Woocldre0/GRQnGKVtLDs9sldhlRIfZL+ff8HnR/zarU37s7TrlPZrtv4qUnkZh/+Tb0x9X7f/kVxWfCe/x4Vc7/WqIk80AAAAAAAA',
    site: 'https://nhentai.net/',
    languages: ['en', 'ja', 'zh'],
    adult: true,
    hosts: ['nhentai.net'],
    login: { secrets: ['apiKey'] },
    settings: [
      {
        key: 'apiKey', type: 'password', label: 'API key',
        help: 'From nhentai.net › your account › Settings › API keys. Needed for favorites and your blacklist',
      },
    ],
    // The limits in https://nhentai.net/api/v2/openapi.json (read 2026-12-05), per endpoint.
    // An API key raises only search, the gallery list and single galleries.
    rateLimits: [
      { host: 'nhentai.net', path: '^/api/v2/search', requests: 10, seconds: 60, signedIn: false },
      { host: 'nhentai.net', path: '^/api/v2/search', requests: 20, seconds: 60, signedIn: true },
      { host: 'nhentai.net', path: '^/api/v2/galleries$', requests: 15, seconds: 60, signedIn: false },
      { host: 'nhentai.net', path: '^/api/v2/galleries$', requests: 30, seconds: 60, signedIn: true },
      { host: 'nhentai.net', path: '^/api/v2/galleries/popular', requests: 8, seconds: 60 },
      { host: 'nhentai.net', path: '^/api/v2/galleries/\\d+$', requests: 20, seconds: 60, signedIn: false },
      { host: 'nhentai.net', path: '^/api/v2/galleries/\\d+$', requests: 45, seconds: 60, signedIn: true },
      { host: 'nhentai.net', path: '^/api/v2/galleries/\\d+/favorite', requests: 15, seconds: 60 },
      { host: 'nhentai.net', path: '^/api/v2/tags/ids', requests: 15, seconds: 60 },
      { host: 'nhentai.net', path: '^/api/v2/tags/search', requests: 30, seconds: 60 },
      { host: 'nhentai.net', path: '^/api/v2/(favorites|blacklist)', requests: 15, seconds: 60 },
      // Not documented; asked once a day.
      { host: 'nhentai.net', path: '^/api/v2/config', requests: 10, seconds: 60 },
    ],
    links: [
      { match: '^https?://(?:www\\.)?nhentai\\.net/g/(\\d+)', id: '$1' },
      { match: '^#?(\\d{1,7})$', id: '$1' },
    ],
    sorts: [
      { key: 'date', label: 'Newest' },
      { key: 'popular-today', label: 'Popular today' },
      { key: 'popular-week', label: 'Popular this week' },
      { key: 'popular-month', label: 'Popular this month' },
      { key: 'popular', label: 'Popular of all time' },
    ],
    feeds: [{ key: 'popular', label: 'Popular now' }],
    capabilities: ['favorites', 'editFavorites', 'suggest', 'blacklist'],
  },

  async search(q, cursor) {
    const page = cursor || 1;
    if (q.feed === 'popular') {
      const all = await items(await api('/galleries/popular'));
      return { items: all.filter((i) => matches(i, q)) };
    }
    const text = compile(q);
    const sort = q.sort || 'date';
    if (!text && sort === 'date') return paged(await api('/galleries', { query: { page, per_page: 25 } }), page);
    // Search needs a query; this one matches everything.
    return paged(await api('/search', { query: { query: text || 'pages:>0', sort, page } }), page);
  },

  async item(id) {
    const j = await gallery(id);
    const { thumb_servers, image_servers } = await servers();
    const first = j.pages?.[0]?.path;
    return {
      id: String(j.id),
      title: j.title?.english || j.title?.pretty || '',
      altTitle: j.title?.japanese || undefined,
      uploader: j.scanlator || undefined,
      pages: j.num_pages,
      favorites: j.num_favorites || undefined,
      posted: j.upload_date ? j.upload_date * 1000 : undefined,
      thumb: j.thumbnail?.path ? pick(thumb_servers, j.id) + slash(j.thumbnail.path) : undefined,
      cover: first ? pick(image_servers, Number(j.id)) + slash(first) : undefined,
      url: SITE + '/g/' + j.id + '/',
      tags: (j.tags || []).map(tagName),
      favorite: typeof j.is_favorited === 'boolean' ? j.is_favorited : undefined,
    };
  },

  async page({ id, index, attempt }) {
    const j = await gallery(id);
    const p = (j.pages || [])[index];
    if (!p) throw host.error('notFound', 'This gallery has no page ' + (index + 1) + '.');
    const { image_servers } = await servers();
    return pick(image_servers, Number(id) + index + attempt) + slash(p.path);
  },

  async favorites(query, cursor) {
    if (!host.settings.apiKey) throw host.error('login', 'Add your nHentai API key in this extension\'s settings to see your favorites.');
    const page = cursor || 1;
    return paged(await api('/favorites', { query: { page, q: query.text || null } }), page);
  },

  async setFavorite({ id, on }) {
    if (!host.settings.apiKey) throw host.error('login', 'Add your nHentai API key in this extension\'s settings first.');
    await api('/galleries/' + encodeURIComponent(id) + '/favorite', { method: on ? 'POST' : 'DELETE' });
    const k = 'g.' + id, j = await host.cache.get(k);
    if (j) await host.cache.set(k, { .../** @type {any} */ (j), is_favorited: on }, 600);
  },

  async suggest(text) {
    const i = text.indexOf(':');
    const type = i > 0 ? text.slice(0, i) : null;
    /** @type {NhTag[]} */
    const r = await api('/tags/search', { json: { query: i > 0 ? text.slice(i + 1) : text, limit: 12, type } });
    return r.map((t) => ({ tag: tagName(t), count: t.count }));
  },

  async blacklist() {
    if (!host.settings.apiKey) throw host.error('login', 'Add your nHentai API key in this extension\'s settings first.');
    const j = await api('/blacklist');
    return (j.tags || []).map(tagName);
  },

  tests: {
    async 'newest galleries have names for their tags'() {
      /** @type {Hon.Page} */
      const r = await this.search({ text: '', include: [], exclude: [], sort: '', feed: '', minPages: 0, maxPages: 0, filters: {} }, null);
      if (!r.items.length) throw new Error('nothing listed');
      if (!r.items.some((i) => i.tags?.some((t) => t.startsWith('language:')))) throw new Error('no tag names');
    },
    async 'a search finds galleries, and one opens'() {
      /** @type {Hon.Page} */
      const r = await this.search({ text: '', include: ['language:english'], exclude: [], sort: 'popular-week', feed: '', minPages: 0, maxPages: 0, filters: {} }, null);
      if (!r.items.length) throw new Error('no results');
      /** @type {Hon.Item} */
      const item = await this.item(r.items[0].id);
      const url = await this.page({ id: item.id, chapter: null, index: 0, attempt: 0, original: false });
      if (!String(url).startsWith('https://')) throw new Error('bad page url ' + url);
    },
  },
};

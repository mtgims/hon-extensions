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
    version: '1.2.1',
    support: 'https://github.com/mtgims/hon-extensions',
    api: 1,
    description: 'Search, read and download from nhentai.net. Add an API key for favorites and your blacklist',
    icon: 'data:image/png;base64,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',
    site: 'https://nhentai.net/',
    languages: ['en', 'ja', 'zh'],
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
    const { thumb_servers } = await servers();
    return {
      id: String(j.id),
      title: j.title?.english || j.title?.pretty || '',
      altTitle: j.title?.japanese || undefined,
      uploader: j.scanlator || undefined,
      pages: j.num_pages,
      favorites: j.num_favorites || undefined,
      posted: j.upload_date ? j.upload_date * 1000 : undefined,
      thumb: j.thumbnail?.path ? pick(thumb_servers, j.id) + slash(j.thumbnail.path) : undefined,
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

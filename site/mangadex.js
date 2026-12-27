// @ts-check
// MangaDex, through its official API: https://api.mangadex.org/docs/
// Series with chapters. Signed out only for now (follows need MangaDex's OAuth clients).

const SITE = 'https://mangadex.org';
const API = 'https://api.mangadex.org';
const VERSION = '1.4.0';
const RATINGS = ['safe', 'suggestive', 'erotica', 'pornographic'];
// MangaDex's tag groups, as Hon namespaces.
const GROUPS = ['genre', 'theme', 'format', 'content'];

/** @typedef {{ id: string, type: string, attributes?: any, relationships?: Rel[] }} Rel */
/** @typedef {{ id: string, type: string, attributes: any, relationships: Rel[] }} Entity */

// MangaDex asks for a User-Agent that says what is asking, not a browser's.
const agent = () => String(host.settings.userAgent || '').trim() || 'Hon MangaDex extension/' + VERSION;

/** @param {string} path @param {ExtensionHost.FetchOptions} [options] */
async function api(path, options = {}) {
  const ua = agent();
  const r = await host.fetch(API + path, { ...options, headers: { ...(options.headers || {}), 'User-Agent': ua } });
  if (r.status === 404) throw host.error('notFound', 'Not on MangaDex (removed, or a wrong link).');
  if (r.status === 429) throw host.error('limit', 'MangaDex asks to slow down. Try again in a minute.');
  if (r.status === 403) {
    throw host.error('limit', 'MangaDex is refusing requests from this network for a while, usually after too many. Wait before trying again.');
  }
  if (!r.ok) throw host.error('site', 'MangaDex answered ' + r.status + '.');
  /** @type {any} */
  const j = await r.json();
  if (j.result === 'error') throw host.error('site', 'MangaDex: ' + (j.errors?.[0]?.detail || j.errors?.[0]?.title || 'error'));
  return j;
}

/** The first of a localized string, preferring English, then romanized, then anything. @param {Record<string, string> | null | undefined} m */
function local(m, prefer = ['en', 'ja-ro', 'ko-ro', 'zh-ro']) {
  if (!m) return '';
  for (const k of prefer) if (m[k]) return m[k];
  const first = Object.values(m)[0];
  return first || '';
}

/** @param {Entity} m @param {string} type */
const related = (m, type) => m.relationships.filter((r) => r.type === type);

/** Every tag, by group and lowercase name → id, kept a day. */
async function tagIndex() {
  /** @type {Record<string, string> | null} */
  let index = await host.cache.get('tags');
  if (!index) {
    const j = await api('/manga/tag');
    index = {};
    for (const t of j.data) index[t.attributes.group + ':' + local(t.attributes.name).toLowerCase()] = t.id;
    await host.cache.set('tags', index, 86400);
  }
  return index;
}

/** @param {string} name */
async function personId(name) {
  const key = 'person:' + name;
  /** @type {string | null} */
  let id = await host.cache.get(key);
  if (!id) {
    const j = await api('/author', { query: { name, limit: 10 } });
    const exact = j.data.find((/** @type {Entity} */ a) => a.attributes.name.toLowerCase() === name);
    id = (exact || j.data[0])?.id;
    if (!id) throw host.error('notFound', 'MangaDex knows no author or artist called "' + name + '".');
    await host.cache.set(key, id, 86400);
  }
  return id;
}

/** @param {string} lang */
const category = (lang) => ({ ja: 'Manga', ko: 'Manhwa', zh: 'Manhua', 'zh-hk': 'Manhua' })[lang] || 'Comic';

/** @param {Entity} m @returns {Hon.Item} */
function toItem(m) {
  const a = m.attributes;
  const cover = related(m, 'cover_art')[0]?.attributes?.fileName;
  /** @type {string[]} */
  const tags = [];
  for (const t of a.tags || []) tags.push(t.attributes.group + ':' + local(t.attributes.name).toLowerCase());
  for (const p of related(m, 'author')) if (p.attributes?.name) tags.push('author:' + p.attributes.name.toLowerCase());
  for (const p of related(m, 'artist')) if (p.attributes?.name) tags.push('artist:' + p.attributes.name.toLowerCase());
  if (a.contentRating) tags.push('rating:' + a.contentRating);
  if (a.status) tags.push('status:' + a.status);
  if (a.publicationDemographic) tags.push('demographic:' + a.publicationDemographic);
  if (a.originalLanguage) tags.push('original:' + a.originalLanguage);
  const title = local(a.title);
  const alt = (a.altTitles || []).map((/** @type {Record<string, string>} */ t) => t[a.originalLanguage] || t[a.originalLanguage + '-ro']).find(Boolean);
  return {
    id: m.id,
    title,
    altTitle: alt && alt !== title ? alt : undefined,
    altTitles: [a.title || {}, ...(a.altTitles || [])].flatMap((/** @type {Record<string, string>} */ t) => Object.entries(t).map(([lang, name]) => ({ title: name, lang }))),
    thumb: cover ? 'https://uploads.mangadex.org/covers/' + m.id + '/' + cover + '.256.jpg' : undefined,
    cover: cover ? 'https://uploads.mangadex.org/covers/' + m.id + '/' + cover : undefined,
    url: SITE + '/title/' + m.id,
    kind: 'series',
    tags: [...new Set(tags)],
    category: category(a.originalLanguage),
    posted: a.createdAt,
    description: local(a.description) || undefined,
  };
}

/** Chapter languages from the setting; empty means all. */
function languages() {
  return String(host.settings.languages || '')
    .split(/[\s,]+/)
    .map((s) => s.trim().toLowerCase())
    .filter(Boolean);
}

/** @param {Entity} c @returns {Hon.Chapter} */
function toChapter(c) {
  const a = c.attributes;
  const groups = related(c, 'scanlation_group').map((g) => g.attributes?.name).filter(Boolean);
  const n = a.chapter == null || a.chapter === '' ? undefined : Number(a.chapter);
  return {
    id: c.id,
    title: (n === undefined ? 'Oneshot' : 'Chapter ' + a.chapter) + (a.title ? ': ' + a.title : ''),
    language: a.translatedLanguage || undefined,
    groups,
    number: Number.isFinite(n) ? n : undefined,
    posted: a.publishAt,
    pages: a.pages || undefined,
  };
}

/** Every chapter of a series in the chosen languages, in reading order. @param {string} id */
async function chapters(id) {
  const langs = languages();
  /** @type {Entity[]} */
  const all = [];
  for (let offset = 0; offset < 10000; offset += 500) {
    const j = await api('/manga/' + id + '/feed', {
      query: {
        limit: 500,
        offset,
        'translatedLanguage[]': langs,
        'contentRating[]': RATINGS,
        'includes[]': ['scanlation_group'],
        'order[chapter]': 'asc',
        includeExternalUrl: host.settings.external ? 1 : 0,
        includeUnavailable: 0,
      },
    });
    all.push(...j.data);
    if (offset + 500 >= j.total) break;
  }
  const n = (/** @type {Entity} */ c) => (c.attributes.chapter == null || c.attributes.chapter === '' ? -1 : Number(c.attributes.chapter));
  all.sort((x, y) => n(x) - n(y) || String(x.attributes.publishAt).localeCompare(String(y.attributes.publishAt)));
  return all;
}

/** What to tell the user when a series lists no chapters. @param {string} id @param {Entity} m */
async function whyNoChapters(id, m) {
  const langs = languages();
  const where = langs.length ? ' in ' + langs.join(', ') : '';
  if (!host.settings.external) {
    const elsewhere = await api('/manga/' + id + '/feed', { query: { limit: 1, 'translatedLanguage[]': langs, 'contentRating[]': RATINGS, includeExternalUrl: 1 } });
    if (elsewhere.total) {
      return 'MangaDex hosts no chapters' + where + ' for this series: its ' + elsewhere.total + ' chapters' + where +
        ' are published on other sites, which MangaDex only links to. "List chapters published elsewhere" on the extension\'s page shows them.';
    }
  }
  const have = (m.attributes.availableTranslatedLanguages || []).filter((/** @type {string} */ l) => !langs.includes(l));
  return 'No chapters' + where + ' on MangaDex' + (have.length ? '; there are some in ' + have.join(', ') + ' (Chapter languages, on the extension\'s page)' : '') + '.';
}

/** @type {Hon.Extension<number>} */
var extension = {
  manifest: {
    id: 'org.mangadex',
    name: 'MangaDex',
    version: VERSION,
    support: 'https://github.com/mtgims/hon-extensions',
    api: 1,
    description: 'Search, read and download manga, manhwa and manhua from mangadex.org, chapter by chapter',
    icon: 'data:image/webp;base64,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',
    site: SITE + '/',
    languages: ['en', 'ja', 'ko', 'zh', 'es', 'pt', 'fr', 'ru', 'id', 'vi', 'tr', 'it', 'de', 'pl', 'ar', 'th'],
    hosts: ['mangadex.org'],
    // Covers and pages refuse a browser's User-Agent too (a challenge page, or 404 for pages
    // not cached yet). Pages also carry the one set in the extension's settings.
    images: [
      { host: 'uploads.mangadex.org', headers: { 'User-Agent': 'Hon MangaDex extension/' + VERSION } },
      { host: 'mangadex.network', headers: { 'User-Agent': 'Hon MangaDex extension/' + VERSION } },
    ],
    settings: [
      {
        key: 'languages', type: 'text', label: 'Chapter languages', default: '',
        help: 'MangaDex language codes, separated by commas: en, es-la, pt-br, fr, ja… Empty = every language. Only changes what is fetched: the chapter filter on a series page in Hon hides languages and groups without fetching again',
      },
      {
        key: 'dataSaver', type: 'toggle', label: 'Smaller pages', default: false,
        help: "MangaDex's compressed copies: faster and lighter, less sharp. Downloads with Original quality on always get the full ones",
      },
      {
        key: 'external', type: 'toggle', label: 'List chapters published elsewhere', default: false,
        help: "Official chapters MangaDex only links to (MANGA Plus, Manga UP!…). Hon can't open them; they show in the list with their number",
      },
      {
        key: 'userAgent', type: 'text', label: 'User-Agent', default: '',
        help: 'What this extension tells MangaDex it is. MangaDex refuses browsers\' User-Agents from apps. Empty = "Hon MangaDex extension"',
      },
    ],
    // Documented: about 5 requests a second for the API, 40 a minute for page servers.
    rateLimits: [
      { host: 'api.mangadex.org', requests: 5, seconds: 1 },
      { host: 'api.mangadex.org', path: '^/at-home/server/', requests: 40, seconds: 60 },
    ],
    links: [{ match: '^https?://(?:www\\.)?mangadex\\.org/title/([0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12})', id: '$1' }],
    sorts: [
      { key: 'latest', label: 'Latest chapter' },
      { key: 'follows', label: 'Most followed' },
      { key: 'rating', label: 'Best rated' },
      { key: 'created', label: 'Newest' },
      { key: 'title', label: 'Title' },
      { key: 'year', label: 'Year' },
      { key: 'relevance', label: 'Relevance' },
    ],
    feeds: [
      { key: 'latest', label: 'Latest updates' },
      { key: 'popular', label: 'Popular' },
      { key: 'new', label: 'New titles' },
    ],
    filters: [
      {
        key: 'ratings', type: 'multiselect', label: 'Content ratings', default: RATINGS,
        help: 'All of them by default: what to leave out is up to you',
        options: RATINGS.map((r) => ({ value: r, label: r[0].toUpperCase() + r.slice(1) })),
      },
      {
        key: 'status', type: 'multiselect', label: 'Publication status', default: [],
        help: 'None picked = any',
        options: ['ongoing', 'completed', 'hiatus', 'cancelled'].map((s) => ({ value: s, label: s[0].toUpperCase() + s.slice(1) })),
      },
      {
        key: 'demographic', type: 'multiselect', label: 'Demographic', default: [],
        help: 'None picked = any',
        options: ['shounen', 'shoujo', 'seinen', 'josei', 'none'].map((s) => ({ value: s, label: s === 'none' ? 'None given' : s[0].toUpperCase() + s.slice(1) })),
      },
      {
        key: 'original', type: 'multiselect', label: 'Original language', default: [],
        help: 'None picked = any',
        options: [['ja', 'Japanese (manga)'], ['ko', 'Korean (manhwa)'], ['zh', 'Chinese (manhua)'], ['en', 'English']].map(([value, label]) => ({ value, label })),
      },
      {
        key: 'translated', type: 'toggle', label: 'Only with chapters in my languages', default: false,
        help: "Leaves out series with no chapters in this extension's Chapter languages (does nothing while that is empty)",
      },
      { key: 'year', type: 'number', label: 'Year', help: 'Of publication. Empty = any' },
    ],
    capabilities: ['suggest'],
  },

  /** @param {Hon.Query} q @param {number | null} cursor @returns {Promise<Hon.Page<number>>} */
  async search(q, cursor) {
    const offset = cursor || 0, limit = 30;
    const f = q.filters || {};
    const index = await tagIndex();
    /** @param {ExtensionHost.Json | undefined} v @returns {string[]} */
    const list = (v) => (Array.isArray(v) ? v.map(String) : []);
    /** @type {string[]} */ const included = [];
    /** @type {string[]} */ const excluded = [];
    /** @type {string[]} */ const authors = [];
    /** @type {string[]} */ const artists = [];
    let ratings = list(f.ratings).length ? list(f.ratings) : RATINGS;
    let status = list(f.status), demographic = list(f.demographic), original = list(f.original);
    for (const [tags, on] of /** @type {const} */ ([[q.include, true], [q.exclude, false]])) {
      for (const t of tags) {
        const at = t.indexOf(':'), ns = at < 0 ? 'tag' : t.slice(0, at), name = (at < 0 ? t : t.slice(at + 1)).toLowerCase();
        if (ns === 'rating') ratings = on ? ratings.filter((r) => r === name) : ratings.filter((r) => r !== name);
        else if (ns === 'status' && on) status = [name];
        else if (ns === 'demographic' && on) demographic = [name];
        else if (ns === 'original' && on) original = [name];
        else if ((ns === 'author' || ns === 'artist') && on) (ns === 'author' ? authors : artists).push(await personId(name));
        else {
          const id = GROUPS.includes(ns) ? index[ns + ':' + name] : GROUPS.map((g) => index[g + ':' + name]).find(Boolean);
          if (id) (on ? included : excluded).push(id);
          // Hon applies what the site can't (status and author exclusions) through the user's own rules.
          else if (on) throw host.error('site', 'MangaDex has no tag "' + t + '".');
        }
      }
    }
    if (!ratings.length) return { items: [], next: null, total: 0 };
    const sort = q.feed === 'popular' ? 'follows' : q.feed === 'new' ? 'created' : q.feed === 'latest' ? 'latest' : q.sort || (q.text ? 'relevance' : 'latest');
    const order = {
      latest: ['latestUploadedChapter', 'desc'],
      follows: ['followedCount', 'desc'],
      rating: ['rating', 'desc'],
      created: ['createdAt', 'desc'],
      title: ['title', 'asc'],
      year: ['year', 'desc'],
      relevance: ['relevance', 'desc'],
    }[sort] || ['latestUploadedChapter', 'desc'];
    const j = await api('/manga', {
      query: {
        limit,
        offset,
        title: q.text.trim() || null,
        'includedTags[]': included,
        'excludedTags[]': excluded,
        'authors[]': authors,
        'artists[]': artists,
        'contentRating[]': ratings,
        'status[]': status,
        'publicationDemographic[]': demographic,
        'originalLanguage[]': original,
        'availableTranslatedLanguage[]': f.translated ? languages() : [],
        year: f.year ? Number(f.year) : null,
        hasAvailableChapters: q.feed === 'latest' ? 'true' : null,
        ['order[' + order[0] + ']']: order[1],
        'includes[]': ['cover_art', 'author', 'artist'],
      },
    });
    const next = offset + limit;
    return { items: j.data.map(toItem), next: next < Math.min(j.total, 10000) ? next : null, total: j.total };
  },

  /** @param {string} id @returns {Promise<Hon.Item>} */
  async item(id) {
    const j = await api('/manga/' + id, { query: { 'includes[]': ['cover_art', 'author', 'artist'] } });
    const item = toItem(j.data);
    const [list, stats] = await Promise.all([chapters(id), api('/statistics/manga/' + id).catch(() => null)]);
    item.chapters = list.map(toChapter);
    const s = stats?.statistics?.[id];
    if (s?.rating?.bayesian) item.rating = Math.round(s.rating.bayesian * 5) / 10;
    if (s?.follows) item.favorites = s.follows;
    if (!item.chapters.length) item.description = (await whyNoChapters(id, j.data)) + (item.description ? '\n\n' + item.description : '');
    return item;
  },

  /** Chapters newest first, each naming its series. @param {{ since: number }} _ @param {number | null} cursor */
  async updates(_, cursor) {
    const offset = cursor || 0, limit = 100;
    const j = await api('/chapter', {
      query: {
        limit,
        offset,
        'translatedLanguage[]': languages(),
        'contentRating[]': RATINGS,
        'order[readableAt]': 'desc',
        includeExternalUrl: host.settings.external ? 1 : 0,
        includeUnavailable: 0,
      },
    });
    /** @type {Array<{ id: string, updated: string }>} */
    const items = [];
    for (const c of /** @type {Entity[]} */ (j.data)) {
      const m = related(c, 'manga')[0];
      if (m) items.push({ id: m.id, updated: c.attributes.readableAt || c.attributes.publishAt });
    }
    const next = offset + limit;
    return { items, next: next < Math.min(j.total, 10000) ? next : null };
  },

  /** @param {{ id: string, chapter: string | null }} req @returns {Promise<Hon.Image[]>} */
  async pages(req) {
    if (!req.chapter) throw host.error('site', 'Pick a chapter of this series.');
    const j = await api('/at-home/server/' + req.chapter);
    const c = j.chapter;
    if (!c || !c.data?.length) throw host.error('site', 'MangaDex has no pages for this chapter. It may only be published elsewhere.');
    const small = host.settings.dataSaver;
    // Its image servers answer 404 to a browser's User-Agent for pages they haven't cached yet.
    const headers = { 'User-Agent': agent() };
    return (small ? c.dataSaver : c.data).map((/** @type {string} */ f) => ({ url: j.baseUrl + (small ? '/data-saver/' : '/data/') + c.hash + '/' + f, headers }));
  },

  /** @param {string} text */
  async suggest(text) {
    const t = text.trim().toLowerCase();
    if (!t) return [];
    const index = await tagIndex();
    const extra = [...RATINGS.map((r) => 'rating:' + r), 'status:ongoing', 'status:completed', 'status:hiatus', 'status:cancelled',
      'demographic:shounen', 'demographic:shoujo', 'demographic:seinen', 'demographic:josei'];
    return [...Object.keys(index), ...extra]
      .filter((k) => k.includes(t))
      .sort((a, b) => Number(!a.split(':')[1].startsWith(t)) - Number(!b.split(':')[1].startsWith(t)) || a.localeCompare(b))
      .slice(0, 20)
      .map((tag) => ({ tag }));
  },

  tests: {
    async 'latest updates list series with covers'() {
      /** @type {Hon.Page} */
      const r = await this.search({ text: '', include: [], exclude: [], sort: '', feed: 'latest', minPages: 0, maxPages: 0, filters: {} }, null);
      if (!r.items.length) throw new Error('nothing listed');
      if (!r.items.some((i) => i.thumb)) throw new Error('no covers');
    },
    async 'a series opens with chapters, and a chapter has pages'() {
      /** @type {Hon.Page} */
      const r = await this.search({ text: '', include: ['genre:comedy'], exclude: [], sort: 'follows', feed: '',
        minPages: 0, maxPages: 0, filters: { translated: true } }, null);
      // The most followed often have only official links in English; take the first with chapters here.
      let item;
      for (const i of r.items.slice(0, 5)) {
        item = await this.item(i.id);
        if (item.chapters?.length) break;
      }
      if (!item?.chapters?.length) throw new Error('none of the first five has chapters');
      const pages = await this.pages({ id: item.id, chapter: item.chapters[0].id });
      if (!pages.length || !String(typeof pages[0] === 'string' ? pages[0] : pages[0].url).startsWith('https://')) throw new Error('bad pages');
    },
  },
};

// @ts-check
// MangaDex, through its official API: https://api.mangadex.org/docs/
// Series with chapters. Signed out only for now (follows need MangaDex's OAuth clients).

const SITE = 'https://mangadex.org';
const API = 'https://api.mangadex.org';
const VERSION = '1.1.3';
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
    thumb: cover ? 'https://uploads.mangadex.org/covers/' + m.id + '/' + cover + '.256.jpg' : undefined,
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
    icon: 'data:image/png;base64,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',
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

// @ts-check
// Manga Ball (mangaball.net), through the JSON API its own pages use.

const VERSION = '1.0.4';
const SITE = 'https://mangaball.net';
const API = SITE + '/api/v1';
const COVERS = 'https://bulbasaur.poke-black-and-white.net/covers/';
// Its image servers refuse pages without the site as Referer, and their Cloudflare challenges
// Hon's connections that pass as a browser, not an app that says what it is.
const IMAGE_HEADERS = { Referer: SITE + '/', 'User-Agent': 'Hon Manga Ball extension/' + VERSION };
const STATUSES = ['ongoing', 'completed', 'hiatus', 'cancelled'];
const TYPES = ['manga', 'manhwa', 'manhua', 'comics'];
const DEMOGRAPHICS = ['shounen', 'shoujo', 'seinen', 'josei'];
/** The site's own codes for a few languages, as the usual ones. @type {Record<string, string>} */
const LANG = { cn: 'zh', jp: 'ja', kr: 'ko' };
/** @type {Record<string, string>} */
const CATEGORY = { ja: 'Manga', jp: 'Manga', ko: 'Manhwa', kr: 'Manhwa', cn: 'Manhua', zh: 'Manhua' };
/**
 * A check on the image servers can't be passed in a browser Hon shows. Say so instead of a
 * reader of errors.
 * @param {string} url
 */
async function imagesRefused(url) {
  const r = await host.fetch(url, { browserCheck: false, headers: IMAGE_HEADERS });
  return r.status === 403 && (r.headers['cf-mitigated'] || '').toLowerCase() === 'challenge';
}

const LIMIT = 24;

/** @param {ExtensionHost.Response} r */
async function checked(r) {
  if (r.ok) {
    const j = await r.json();
    if (j && j.status === 'error') throw host.error('site', 'Manga Ball: ' + (j.message || 'error') + '.');
    return j;
  }
  if (r.status === 404) throw host.error('notFound', 'Not on Manga Ball (removed, or a wrong link).');
  if (r.status === 429) throw host.error('limit', 'Manga Ball asks to slow down. Try again in a minute.');
  throw host.error('site', 'Manga Ball answered ' + r.status + '.');
}

/** @param {string} path @param {ExtensionHost.FetchOptions['query']} [query] */
async function get(path, query) {
  return checked(await host.fetch(API + path, { query, headers: { Accept: 'application/json' } }));
}

/** A language as the usual code. @param {unknown} l */
const language = (l) => {
  const s = String(l || '').toLowerCase();
  return LANG[s] || s;
};

/** Chapter languages from the setting, in the site's codes too; empty means all. */
function languages() {
  const want = String(host.settings.languages || '')
    .split(/[\s,]+/)
    .map((s) => s.trim().toLowerCase())
    .filter(Boolean);
  const site = Object.entries(LANG).filter(([, v]) => want.includes(v)).map(([k]) => k);
  return [...new Set([...want, ...site])];
}

/** The site's cover, its own copy first. @param {any} image */
function cover(image) {
  const path = String(image?.cover?.path || '').trim().replace(/\\/g, '/');
  if (path) return /^https?:\/\//.test(path) ? path : COVERS + path;
  return [image?.file, image?.cdn_mangadex, image?.cdn_mangaupdate, image?.cdn_mangaupdates].find((x) => x && String(x).trim()) || undefined;
}

/** "REDICE Studio (레드아이스 스튜디오)" → "REDICE Studio". @param {string} name */
const plainName = (name) => name.replace(/\s*\([^()]*\)\s*$/, '').trim() || name;

/** @param {any} m @returns {Hon.Item} */
function toItem(m) {
  /** @type {string[]} */
  const tags = [];
  for (const t of m.tags || []) tags.push((t.group || 'tag') + ':' + String(t.name).toLowerCase());
  for (const a of m.authors || m.author || []) if (a?.name) tags.push('author:' + plainName(String(a.name)).toLowerCase());
  if (m.status) tags.push('status:' + String(m.status).toLowerCase());
  if (m.publicationDemographic) tags.push('demographic:' + String(m.publicationDemographic).toLowerCase());
  if (m.is18plus) tags.push('other:18+');
  const category = CATEGORY[String(m.originalLanguage || '').toLowerCase()];
  if (category) tags.push('type:' + category.toLowerCase());
  if (m.originalLanguage) tags.push('language:' + language(m.originalLanguage));
  const alt = (m.alternateName || []).find((/** @type {string} */ a) => a && a.toLowerCase() !== String(m.name).toLowerCase());
  const score = Number(m.ratings?.rating_average);
  const year = Number(m.date_published);
  return {
    id: String(m.id || m._id),
    title: m.name || '',
    altTitle: alt || undefined,
    thumb: cover(m.image),
    url: SITE + '/title-detail/' + (m.id || m._id),
    kind: 'series',
    tags: [...new Set(tags)],
    category,
    rating: score > 0 && Number(m.ratings?.total_rating) > 0 ? Math.round(score * 5) / 10 : undefined,
    posted: year > 1900 ? year + '-01-01' : undefined,
    description: Array.isArray(m.description) ? m.description.join('\n\n').trim() || undefined : m.description || undefined,
  };
}

/** Tag ids by "group:name", from the site's grouped list; kept a day. @returns {Promise<Record<string, string>>} */
async function tagIds() {
  /** @type {Record<string, string> | null} */
  let index = await host.cache.get('tags');
  if (!index) {
    const j = await get('/tag/get-grouped');
    index = {};
    for (const [group, list] of Object.entries(j.data || {})) {
      for (const t of /** @type {any[]} */ (list)) index[group + ':' + String(t.name).toLowerCase()] = String(t.id || t._id);
    }
    await host.cache.set('tags', index, 86400);
  }
  return index;
}

/** "12", "12.5": no trailing zeros. @param {number} n */
const number = (n) => String(Math.round(n * 1000) / 1000);

/** @param {any} c @returns {Hon.Chapter} */
function toChapter(c) {
  const n = Number(c.number ?? c.chapter_number);
  const has = (c.number ?? c.chapter_number) != null && Number.isFinite(n);
  const rest = String(c.name || '').replace(/^\s*(?:chapter|episode|ch\.?|ep\.?)\s*[\d.]+\s*[:.\-–—]?\s*/i, '').trim();
  const vol = Number(c.volume) > 0 ? 'Vol. ' + number(Number(c.volume)) + ' ' : '';
  return {
    id: String(c.id || c._id),
    title: has ? vol + 'Chapter ' + number(n) + (rest ? ': ' + rest : '') : String(c.name || 'Oneshot'),
    number: has ? n : undefined,
    language: language(c.lang) || undefined,
    groups: [c.group?.name || c.group_name].filter(Boolean),
    posted: c.created_at ? String(c.created_at).replace(/(\.\d{3})\d*$/, '$1') + (/[zZ]|[+-]\d\d:?\d\d$/.test(c.created_at) ? '' : 'Z') : undefined,
  };
}

/** @param {string} id */
async function chapters(id) {
  const j = await checked(await host.fetch(API + '/chapter/chapter-listing-by-title-id', {
    method: 'POST', json: { title_id: id }, headers: { Accept: 'application/json' },
  }));
  /** @type {any[]} */
  let rows = j.data || [];
  const langs = languages();
  if (langs.length) rows = rows.filter((r) => langs.includes(String(r.lang || '').toLowerCase()));
  const n = (/** @type {any} */ r) => Number(r.number ?? r.chapter_number ?? -1);
  rows.sort((x, y) => n(x) - n(y) || String(x.created_at).localeCompare(String(y.created_at)));
  return rows.map(toChapter);
}

/** @type {Hon.Extension<number>} */
var extension = {
  manifest: {
    id: 'net.mangaball',
    name: 'Manga Ball',
    version: VERSION,
    support: 'https://github.com/mtgims/hon-extensions',
    api: 1,
    description: 'Search, read and download manga, manhwa and manhua in many languages from mangaball.net, chapter by chapter',
    icon: '@icon:mangaball.png',
    site: SITE + '/',
    languages: ['en', 'pt-br', 'es', 'fr', 'id', 'vi', 'th', 'zh', 'it', 'ru', 'ar', 'tr', 'de', 'pl'],
    hosts: ['mangaball.net'],
    fetchHosts: ['poke-black-and-white.net', 'red-and-blue.net'],
    images: [
      { host: 'red-and-blue.net', headers: IMAGE_HEADERS },
      { host: 'poke-black-and-white.net', headers: IMAGE_HEADERS },
    ],
    // Not documented. Kept well under what a reader does.
    rateLimits: [{ host: 'mangaball.net', path: '^/api/', requests: 3, seconds: 1 }],
    links: [{ match: '^https?://(?:www\\.)?mangaball\\.(?:net|com)/title-detail/([0-9a-f]{24})', id: '$1' }],
    settings: [
      {
        key: 'languages', type: 'text', label: 'Chapter languages', default: 'en',
        help: 'Language codes, separated by commas: en, pt-br, es, fr, id, zh… Empty = every language. Searches list only titles with chapters in these languages. The chapter filter on a series page in Hon hides languages and groups without fetching again',
      },
    ],
    sorts: [
      { key: 'relevance', label: 'Relevance' },
      { key: 'lastupdate', label: 'Latest update' },
      { key: 'views', label: 'Most viewed' },
      { key: 'rating', label: 'Top rated' },
      { key: 'created_at', label: 'Recently added' },
      { key: 'name', label: 'Title' },
    ],
    feeds: [
      { key: 'latest', label: 'Latest updates' },
      { key: 'popular', label: 'Most viewed' },
      { key: 'top', label: 'Top rated' },
      { key: 'new', label: 'Recently added' },
    ],
    filters: [
      {
        key: 'adult', type: 'select', label: 'Adult titles', default: 'all',
        help: 'All of them by default: what to leave out is up to you',
        options: [{ value: 'all', label: 'Included' }, { value: 'only_18', label: 'Only adult titles' }, { value: 'no_18', label: 'Left out' }],
      },
      {
        key: 'type', type: 'select', label: 'Type', default: '',
        options: [{ value: '', label: 'Any' }, ...TYPES.map((t) => ({ value: t, label: t[0].toUpperCase() + t.slice(1) }))],
      },
      {
        key: 'status', type: 'select', label: 'Publication status', default: '',
        options: [{ value: '', label: 'Any' }, ...STATUSES.map((t) => ({ value: t, label: t[0].toUpperCase() + t.slice(1) }))],
      },
      {
        key: 'demographic', type: 'select', label: 'Demographic', default: '',
        options: [{ value: '', label: 'Any' }, ...DEMOGRAPHICS.map((t) => ({ value: t, label: t[0].toUpperCase() + t.slice(1) }))],
      },
      {
        key: 'origin', type: 'select', label: 'Original language', default: '',
        options: [['', 'Any'], ['ja', 'Japanese'], ['ko', 'Korean'], ['cn', 'Chinese'], ['en', 'English']].map(([value, label]) => ({ value, label })),
      },
      { key: 'anyTag', type: 'toggle', label: 'Any of the tags', default: false, help: 'Titles with at least one of the tags searched for, instead of all of them' },
      { key: 'anyLanguage', type: 'toggle', label: 'Titles without chapters in my languages', default: false, help: 'Also list titles with no chapters in the Chapter languages setting' },
      { key: 'ascending', type: 'toggle', label: 'Oldest or A–Z first', default: false },
    ],
    capabilities: ['suggest'],
  },

  /** @param {Hon.Query} q @param {number | null} cursor @returns {Promise<Hon.Page<number>>} */
  async search(q, cursor) {
    const page = cursor || 1;
    const f = q.filters || {};
    /** @type {string[]} */ const included = [];
    /** @type {string[]} */ const excluded = [];
    let type = String(f.type || ''), status = String(f.status || ''), demographic = String(f.demographic || '');
    let adult = String(f.adult || 'all');
    const index = q.include.length || q.exclude.length ? await tagIds() : {};
    for (const [given, on] of /** @type {const} */ ([[q.include, true], [q.exclude, false]])) {
      for (const t of given) {
        const at = t.indexOf(':'), ns = at < 0 ? '' : t.slice(0, at), name = (at < 0 ? t : t.slice(at + 1)).trim().toLowerCase();
        const key = ns && index[ns + ':' + name] ? ns + ':' + name : ['genre', 'theme', 'format', 'content'].map((g) => g + ':' + name).find((k) => index[k]);
        if ((!ns || ns === 'tag' || ns === 'genre' || ns === 'theme' || ns === 'format' || ns === 'content') && key) (on ? included : excluded).push(index[key]);
        else if (ns === 'type' && on && TYPES.includes(name === 'comic' ? 'comics' : name)) type = name === 'comic' ? 'comics' : name;
        else if (ns === 'status' && on && STATUSES.includes(name)) status = name;
        else if (ns === 'demographic' && on && DEMOGRAPHICS.includes(name)) demographic = name;
        else if (ns === 'other' && name === '18+') adult = on ? 'only_18' : 'no_18';
        // Hon applies what the site can't (leaving out a status, an author) through the user's own rules.
        else if (on) throw host.error('site', 'Manga Ball has no tag "' + t + '".');
      }
    }
    const feedSort = /** @type {Record<string, string>} */ ({ latest: 'lastupdate', popular: 'views', top: 'rating', new: 'created_at' })[q.feed];
    const text = q.text.trim();
    let sort = feedSort || q.sort || (text ? 'relevance' : 'lastupdate');
    const langs = languages();
    const j = await get('/title/search-advanced', {
      page,
      limit: LIMIT,
      keyword: text || null,
      // The API orders by relevance only when no sort is sent.
      sort_by: sort === 'relevance' ? null : sort,
      sort_order: sort === 'relevance' ? null : !feedSort && f.ascending ? 'asc' : sort === 'name' && !q.sort ? 'asc' : 'desc',
      tag_mode: f.anyTag ? 'OR' : 'AND',
      adult_mode: adult,
      chapterLanguage: langs.length && !f.anyLanguage ? langs.join(',') : null,
      type: type || null,
      status: status || null,
      publicationDemographic: demographic || null,
      originalLanguage: f.origin ? String(f.origin) : null,
      included_tags: included.length ? included.join(',') : null,
      excluded_tags: excluded.length ? excluded.join(',') : null,
    });
    const p = j.pagination || {};
    return { items: (j.data || []).filter((/** @type {any} */ m) => m && m.name).map(toItem), next: page < (p.total_pages || 0) ? page + 1 : null, total: p.total };
  },

  /** @param {string} id @returns {Promise<Hon.Item>} */
  async item(id) {
    const j = await get('/title/detail/' + encodeURIComponent(id));
    const item = toItem(j.data);
    const list = await chapters(item.id);
    item.chapters = list;
    if (!list.length) {
      const langs = languages();
      const have = (j.data.availableTranslatedLanguages || []).map(language).filter((/** @type {string} */ l) => !langs.includes(l));
      item.description = 'No chapters' + (langs.length ? ' in ' + langs.filter((l) => !LANG[l]).join(', ') : '') + ' on Manga Ball' +
        (langs.length && have.length ? '; there are some in ' + have.join(', ') + " (Chapter languages, on the extension's page)" : '') + '.' +
        (item.description ? '\n\n' + item.description : '');
    }
    return item;
  },

  /** @param {{ id: string, chapter: string | null }} req @returns {Promise<Hon.Image[]>} */
  async pages(req) {
    if (!req.chapter) throw host.error('site', 'Pick a chapter of this series.');
    const j = await get('/chapter-detail', { chapter_id: req.chapter });
    const pages = j.data?.chapter?.pages || [];
    if (!pages.length) throw host.error('site', 'Manga Ball has no pages for this chapter.');
    if (await imagesRefused(String(pages[0]))) throw host.error('site', 'Manga Ball\'s image server turns away Hon\'s connections (a Cloudflare rule Hon can\'t pass yet). Covers and pages won\'t load until Hon or the site changes.');
    return pages.map(String);
  },

  /** @param {string} text */
  async suggest(text) {
    const t = text.trim().toLowerCase();
    if (!t) return [];
    const index = await tagIds();
    const extra = [...STATUSES.map((s) => 'status:' + s), ...TYPES.map((s) => 'type:' + s), ...DEMOGRAPHICS.map((s) => 'demographic:' + s), 'other:18+'];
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
var mangaballInternals = { cover, toItem, toChapter, language, plainName };

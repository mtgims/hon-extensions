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
    icon: 'data:image/webp;base64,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',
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

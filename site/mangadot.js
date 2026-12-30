// @ts-check
// MangaDot (mangadot.net), through the JSON API its own pages use. Every request, page images
// included, passes Cloudflare's browser check first; Hon shows it when the site asks.

const VERSION = '1.1.3';
const SITE = 'https://mangadot.net';
const RATINGS = ['safe', 'suggestive', 'erotica', 'pornographic'];
const STATUSES = ['Ongoing', 'Completed', 'Hiatus', 'Cancelled'];
/** @type {Record<string, string>} */
const CATEGORY = { JP: 'Manga', KR: 'Manhwa', CN: 'Manhua', EN: 'Comic' };
const LIMIT = 30;

/** The API's problem details, as a message. @param {ExtensionHost.Response} r */
async function problem(r) {
  try {
    const j = await r.json();
    return j.detail || j.title || '';
  } catch {
    return '';
  }
}

/** @param {ExtensionHost.Response} r */
async function checked(r) {
  if (r.ok) return r.json();
  if (r.status === 404) throw host.error('notFound', 'Not on MangaDot (removed, or a wrong link).');
  if (r.status === 429) throw host.error('limit', 'MangaDot asks to slow down. Try again in a minute.');
  const why = await problem(r);
  throw host.error('site', 'MangaDot answered ' + r.status + (why ? ': ' + why : '') + '.');
}

/** @param {string} path @param {ExtensionHost.FetchOptions['query']} [query] */
async function get(path, query) {
  return checked(await host.fetch(SITE + path, { query, headers: { Accept: 'application/json' } }));
}

/** The site's dates ("2026-11-28 17:37:44.99178+00", sometimes without a zone) as ISO 8601. @param {unknown} s */
function when(s) {
  const m = /^(\d{4}-\d\d-\d\d)[ T](\d\d:\d\d:\d\d)(?:\.(\d+))?\s*(Z|[+-]\d\d(?::?\d\d)?)?$/.exec(String(s || ''));
  if (!m) return undefined;
  let zone = m[4] || 'Z';
  if (/^[+-]\d\d$/.test(zone)) zone += ':00';
  else if (/^[+-]\d{4}$/.test(zone)) zone = zone.slice(0, 3) + ':' + zone.slice(3);
  return m[1] + 'T' + m[2] + '.' + (m[3] || '').padEnd(3, '0').slice(0, 3) + zone;
}

/** An uploaded file's address, as the site's own pages write it. @param {unknown} p */
function upload(p) {
  const s = String(p || '');
  if (!s) return '';
  if (/^https?:\/\//.test(s)) return s;
  let n = s.replace(/^\/+/, '');
  while (n.startsWith('uploads/uploads/')) n = n.slice(8);
  if (!n.startsWith('uploads/')) n = 'uploads/' + n;
  return SITE + '/' + n;
}

/** The site's 640 px copy of a cover. @param {unknown} p */
function smallCover(p) {
  const full = upload(p);
  const at = SITE + '/uploads/';
  if (!full.startsWith(at) || full.startsWith(at + 'thumbs/')) return full;
  return at + 'thumbs/640/' + full.slice(at.length) + '.webp';
}

/** Authors and artists come as a JSON list in a string, several names to an entry ("A/ B"). @param {unknown} v */
function people(v) {
  /** @type {unknown[]} */
  let list = [];
  if (Array.isArray(v)) list = v;
  else if (typeof v === 'string' && v) {
    try {
      const j = JSON.parse(v);
      list = Array.isArray(j) ? j : [v];
    } catch {
      list = [v];
    }
  }
  return list.flatMap((x) => String(x || '').split('/')).map((x) => x.trim()).filter(Boolean);
}

/** @param {any} m @param {boolean} [full] the whole cover, for a series' own page @returns {Hon.Item} */
function toItem(m, full = false) {
  /** @type {string[]} */
  const tags = [];
  for (const g of m.genres || []) tags.push('genre:' + String(g).toLowerCase());
  for (const group of m.tags || []) for (const t of group.tags || []) tags.push('tag:' + String(t.name).toLowerCase());
  for (const p of people(m.authors)) tags.push('author:' + p.toLowerCase());
  for (const p of people(m.artists)) tags.push('artist:' + p.toLowerCase());
  if (m.status) tags.push('status:' + String(m.status).toLowerCase());
  if (m.content_rating) tags.push('rating:' + m.content_rating);
  const category = CATEGORY[m.country_of_origin] || 'Comic';
  if (CATEGORY[m.country_of_origin]) tags.push('type:' + category.toLowerCase());
  const alt = m.title_native || m.title_romanized;
  const score = Number(m.avg_rating);
  return {
    id: String(m.id),
    title: m.title || '',
    altTitle: alt && alt !== m.title ? alt : undefined,
    thumb: (full ? upload(m.photo) : smallCover(m.photo)) || undefined,
    url: SITE + '/manga/' + m.id,
    kind: 'series',
    tags: [...new Set(tags)],
    category,
    rating: score > 0 ? Math.round(score * 5) / 10 : undefined,
    favorites: m.tracked_count || undefined,
    posted: when(m.date_added),
    description: m.description || undefined,
  };
}

/** Genre and tag names as the site spells them (it matches them exactly), by lowercase name; kept a day. */
async function names() {
  /** @type {{ genre: Record<string, string>, tag: Record<string, string> } | null} */
  let index = await host.cache.get('names');
  if (!index) {
    const [facets, tags] = await Promise.all([
      get('/api/search', { facets: 1, limit: 1, lang: 'all', filters: 'off' }),
      get('/api/manga/tags', { in_use: 1, adult: 1 }),
    ]);
    index = { genre: {}, tag: {} };
    for (const g of facets.facets?.genres || []) index.genre[String(g.key).toLowerCase()] = g.key;
    for (const c of tags.categories || []) for (const t of c.tags || []) index.tag[String(t.name).toLowerCase()] = t.name;
    await host.cache.set('names', index, 86400);
  }
  return index;
}

/** React Router's answer for a page (".data"): one JSON array that points into itself. @param {string} text */
function routeData(text) {
  const a = JSON.parse(text.split('\n', 1)[0]);
  const seen = new Map();
  /** @param {number} i @returns {any} */
  const at = (i) => {
    // -5 null, -2 NaN, -3 and -6 the infinities, -4 minus zero; -1 (a hole) and -7 undefined.
    if (i < 0) return ({ [-5]: null, [-2]: NaN, [-3]: -Infinity, [-4]: -0, [-6]: Infinity })[i];
    if (seen.has(i)) return seen.get(i);
    const v = a[i];
    if (Array.isArray(v)) {
      // A typed value (["D", ms] for a date and so on); plain arrays only hold indices.
      if (typeof v[0] === 'string') {
        const out = v[0] === 'D' ? new Date(v[1]).toISOString() : v[1];
        seen.set(i, out);
        return out;
      }
      /** @type {any[]} */
      const out = [];
      seen.set(i, out);
      for (const x of v) out.push(at(x));
      return out;
    }
    if (v && typeof v === 'object') {
      /** @type {Record<string, any>} */
      const out = {};
      seen.set(i, out);
      for (const k of Object.keys(v)) out[a[Number(k.slice(1))]] = at(v[k]);
      return out;
    }
    return v;
  };
  return at(0);
}

/** Chapter languages from the setting; empty means all. */
function languages() {
  return String(host.settings.languages || '')
    .split(/[\s,]+/)
    .map((s) => s.trim().toLowerCase())
    .filter(Boolean);
}

/** "12", "12.5": no trailing zeros. @param {number} n */
const number = (n) => String(Math.round(n * 1000) / 1000);

/** @param {any} c @returns {Hon.Chapter} */
function toChapter(c) {
  const n = Number(c.chapter_number);
  const has = c.chapter_number != null && Number.isFinite(n);
  // Titles often repeat the number ("Chapter 12", "Episode 12: The end").
  const rest = String(c.chapter_title || '').replace(/^\s*(?:chapter|episode|ch\.?|ep\.?)\s*[\d.]+\s*[:.\-–—]?\s*/i, '').trim();
  const named = (c.groups || []).map((/** @type {any} */ g) => g.name).filter(Boolean);
  const groups = named.length ? named : [c.scanlator_name || c.group_name].filter(Boolean);
  const name = has ? 'Chapter ' + number(n) + (rest ? ': ' + rest : '') : String(c.chapter_title || 'Oneshot');
  return {
    id: (c.source === 'user' ? 'u' : 'c') + c.id,
    title: name,
    language: c.language || undefined,
    groups,
    number: has ? n : undefined,
    posted: when(c.date_added),
    pages: c.page_count || undefined,
  };
}

/** Each chapter once: the group with most chapters of the series, then the newest upload. @param {any[]} rows */
function onePerNumber(rows) {
  /** @type {Map<string, number>} */
  const count = new Map();
  for (const r of rows) {
    const g = String(r.group_id ?? r.scanlator_name ?? '');
    count.set(g, (count.get(g) || 0) + 1);
  }
  /** @type {Map<string, any>} */
  const best = new Map();
  for (const r of rows) {
    const key = String(Number(r.chapter_number));
    const had = best.get(key);
    const score = (/** @type {any} */ x) => count.get(String(x.group_id ?? x.scanlator_name ?? '')) || 0;
    if (!had || score(r) > score(had) || (score(r) === score(had) && String(r.date_added) > String(had.date_added))) best.set(key, r);
  }
  return rows.filter((r) => best.get(String(Number(r.chapter_number))) === r);
}

/** @param {string} id */
async function chapters(id) {
  /** @type {any[]} */
  let rows = await get('/api/manga/' + id + '/chapters/list');
  const langs = languages();
  if (langs.length) rows = rows.filter((r) => langs.includes(String(r.language || '').toLowerCase()));
  if (host.settings.deduplicate) rows = onePerNumber(rows);
  const n = (/** @type {any} */ r) => (r.chapter_number == null ? -1 : Number(r.chapter_number));
  rows.sort((x, y) => n(x) - n(y) || String(x.date_added).localeCompare(String(y.date_added)));
  return rows.map((r) => toChapter(r));
}

/** A random UUID, as the site's pages send with signed requests. */
async function uuid() {
  const h = String(await host.crypto.random(16, 'hex')).split('');
  h[12] = '4';
  h[16] = '89ab'[parseInt(h[16], 16) & 3];
  const s = h.join('');
  return s.slice(0, 8) + '-' + s.slice(8, 12) + '-' + s.slice(12, 16) + '-' + s.slice(16, 20) + '-' + s.slice(20);
}

/** @param {string} key @param {string} nonce @param {string} time @param {string} path */
const signature = (key, nonce, time, path) => host.crypto.hmac('sha256', { utf8: key }, { utf8: nonce + '|' + time + '|' + path });

/**
 * When the site wants page lists signed (it answers 403 otherwise), it hands out a token and a key
 * per chapter; each request then carries an HMAC of a nonce, the time and the path.
 * @param {string} path @param {string} id @param {string} type
 */
async function signedGet(path, id, type) {
  const t = await get('/api/token/generate', { chapter_id: id, type });
  if (!t.page_token && !t.signing_key) return null;
  const nonce = await uuid();
  const time = String(Math.floor(Date.now() / 1000));
  return host.fetch(SITE + path, {
    headers: {
      Accept: 'application/json', Referer: SITE + '/', 'X-Page-Token': t.page_token, 'X-Nonce': nonce, 'X-Timestamp': time,
      'X-Signature': await signature(t.signing_key, nonce, time, path),
    },
  });
}

/** @type {Hon.Extension<number>} */
var extension = {
  manifest: {
    id: 'net.mangadot',
    name: 'MangaDot',
    version: VERSION,
    support: 'https://github.com/mtgims/hon-extensions',
    api: 1,
    description: 'Search, read and download manga, manhwa and manhua from mangadot.net, chapter by chapter',
    icon: 'data:image/webp;base64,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',
    site: SITE + '/',
    languages: ['en'],
    hosts: ['mangadot.net'],
    browserCheck: true,
    settings: [
      {
        key: 'languages', type: 'text', label: 'Chapter languages', default: '',
        help: 'Language codes, separated by commas: en, es, fr… Empty = every language. Only changes what is fetched: the chapter filter on a series page in Hon hides languages and groups without fetching again',
      },
      {
        key: 'deduplicate', type: 'toggle', label: 'One copy of each chapter', default: false,
        help: 'When several groups upload the same chapter, keep one: from the group with most chapters of the series, then the newest. The chapter filter on a series page in Hon can do this per series, with groups you prefer',
      },
    ],
    // Not documented; the site's own pages back off on 429s. Kept well under what a reader does.
    rateLimits: [
      { host: 'mangadot.net', path: '^/(api|view-all)/', requests: 3, seconds: 1 },
      { host: 'mangadot.net', requests: 8, seconds: 1 },
    ],
    links: [{ match: '^https?://(?:www\\.)?mangadot\\.net/(?:manga|series)/(\\d+)', id: '$1' }],
    sorts: [
      { key: 'latest', label: 'Latest update' },
      { key: 'relevance', label: 'Relevance' },
      { key: 'views', label: 'Most viewed' },
      { key: 'tracked', label: 'Most tracked' },
      { key: 'rating', label: 'Top rated' },
      { key: 'chapters', label: 'Most chapters' },
      { key: 'alphabetical', label: 'Title' },
    ],
    feeds: [
      { key: 'latest', label: 'Latest updates' },
      { key: 'new', label: 'Recently added' },
      { key: 'popular', label: 'Most viewed' },
      { key: 'tracked', label: 'Most tracked' },
      { key: 'top', label: 'Top rated' },
    ],
    filters: [
      {
        key: 'ratings', type: 'multiselect', label: 'Content ratings', default: RATINGS,
        help: 'All of them by default: what to leave out is up to you',
        options: RATINGS.map((r) => ({ value: r, label: r[0].toUpperCase() + r.slice(1) })),
      },
      {
        key: 'status', type: 'select', label: 'Publication status', default: '',
        options: [{ value: '', label: 'Any' }, ...STATUSES.map((s) => ({ value: s, label: s }))],
      },
      {
        key: 'origin', type: 'multiselect', label: 'Type', default: [],
        help: 'None picked = any',
        options: [['JP', 'Manga (Japanese)'], ['KR', 'Manhwa (Korean)'], ['CN', 'Manhua (Chinese)'], ['EN', 'Comics (English)']].map(([value, label]) => ({ value, label })),
      },
      { key: 'longstrip', type: 'toggle', label: 'Only long strips', default: false, help: 'Read by scrolling, as webtoons are' },
      { key: 'minRating', type: 'number', label: 'Lowest score', help: "The site's readers' average, 1 to 10. Empty = any" },
      { key: 'minChapters', type: 'number', label: 'Fewest chapters', help: 'Empty = any' },
      { key: 'yearFrom', type: 'number', label: 'From year', help: 'Of publication. Empty = any' },
      { key: 'yearTo', type: 'number', label: 'To year', help: 'Of publication. Empty = any' },
    ],
    capabilities: ['suggest'],
  },

  /** @param {Hon.Query} q @param {number | null} cursor @returns {Promise<Hon.Page<number>>} */
  async search(q, cursor) {
    const page = cursor || 1;
    if (q.feed === 'new') {
      // Only the site's own page lists by date added. adult=both: it hides nothing (guests' default hides adult titles).
      const r = await host.fetch(SITE + '/view-all/recently-added.data', { query: { adult: 'both', page, _routes: 'pages/ViewAllPage' } });
      if (!r.ok) await checked(r);
      const d = routeData(await r.text())?.['pages/ViewAllPage']?.data?.data;
      if (!d?.manga_list) throw host.error('site', 'MangaDot changed its Recently added page; this extension needs an update.');
      const p = d.pagination || {};
      return { items: d.manga_list.map((/** @type {any} */ m) => toItem(m)), next: page < (p.total_pages || 0) ? page + 1 : null, total: p.total_manga };
    }

    const f = q.filters || {};
    /** @param {ExtensionHost.Json | undefined} v @returns {string[]} */
    const list = (v) => (Array.isArray(v) ? v.map(String) : []);
    /** @type {string[]} */ const genres = [];
    /** @type {string[]} */ const tags = [];
    let ratings = list(f.ratings).length ? list(f.ratings) : RATINGS;
    /** @type {string[]} */ const notRatings = [];
    let status = String(f.status || '');
    let origins = list(f.origin);
    let author = '', artist = '';
    const index = q.include.length || q.exclude.length ? await names() : null;
    for (const [given, on] of /** @type {const} */ ([[q.include, true], [q.exclude, false]])) {
      for (const t of given) {
        const at = t.indexOf(':'), ns = at < 0 ? '' : t.slice(0, at), name = (at < 0 ? t : t.slice(at + 1)).trim().toLowerCase();
        const sign = on ? '' : '-';
        if (ns === 'rating') on ? (ratings = ratings.filter((r) => r === name)) : notRatings.push(name);
        else if (ns === 'status' && on) status = STATUSES.find((s) => s.toLowerCase() === name) || status;
        else if (ns === 'type' && on) origins = Object.keys(CATEGORY).filter((k) => CATEGORY[k].toLowerCase() === name);
        else if (ns === 'author' && on) author = name;
        else if (ns === 'artist' && on) artist = name;
        else if (index && (ns === 'genre' || (!ns && index.genre[name]))) {
          if (index.genre[name]) genres.push(sign + index.genre[name]);
          else if (on) throw host.error('site', 'MangaDot has no genre "' + name + '".');
        } else if (index && (ns === 'tag' || (!ns && index.tag[name]))) {
          if (index.tag[name]) tags.push(sign + index.tag[name]);
          else if (on) throw host.error('site', 'MangaDot has no tag "' + name + '".');
        }
        // Hon applies what the site can't (excluding a status or an author) through the user's own rules.
        else if (on) throw host.error('site', 'MangaDot has no tag "' + t + '".');
      }
    }
    ratings = ratings.filter((r) => !notRatings.includes(r));
    if (!ratings.length) return { items: [], next: null, total: 0 };

    const feedSort = /** @type {Record<string, string>} */ ({ latest: 'latest', popular: 'views', tracked: 'tracked', top: 'rating' })[q.feed];
    const sort = feedSort || q.sort || (q.text.trim() ? 'relevance' : 'latest');
    const j = await get('/api/search', {
      search: q.text.trim() || null,
      genres: genres.length ? genres.join(',') : null,
      tags: tags.length ? tags.join(',') : null,
      // Every rating is the site's default too; only send a narrower choice.
      content_rating: ratings.length < RATINGS.length ? ratings.join(',') : null,
      status: status || null,
      origin: origins.length ? origins.join(',') : null,
      author: author || null,
      artist: artist || null,
      format: f.longstrip ? 'longstrip' : null,
      min_rating: f.minRating ? Number(f.minRating) : null,
      min_chapters: f.minChapters ? Number(f.minChapters) : null,
      year_min: f.yearFrom ? Number(f.yearFrom) : null,
      year_max: f.yearTo ? Number(f.yearTo) : null,
      sortBy: sort,
      sortOrder: sort === 'alphabetical' ? 'asc' : 'desc',
      filters: 'off',
      limit: LIMIT,
      page,
    });
    const p = j.pagination || {};
    return { items: (j.manga_list || []).map((/** @type {any} */ m) => toItem(m)), next: page < (p.total_pages || 0) ? page + 1 : null, total: p.total_results };
  },

  /** @param {string} id @returns {Promise<Hon.Item>} */
  async item(id) {
    const [j, list] = await Promise.all([get('/api/manga/' + id), chapters(id)]);
    const item = toItem(j.manga, true);
    item.chapters = list;
    if (!list.length) {
      const langs = languages();
      const have = (j.manga.chapter_languages || []).filter((/** @type {string} */ l) => !langs.includes(l));
      const where = langs.length ? ' in ' + langs.join(', ') : '';
      item.description = 'No chapters' + where + ' on MangaDot' +
        (langs.length && have.length ? '; there are some in ' + have.join(', ') + " (Chapter languages, on the extension's page)" : '') + '.' +
        (item.description ? '\n\n' + item.description : '');
    }
    return item;
  },

  /** @param {{ id: string, chapter: string | null }} req @returns {Promise<Hon.Image[]>} */
  async pages(req) {
    const m = /^([uc])(\d+)$/.exec(req.chapter || '');
    if (!m) throw host.error('site', 'Pick a chapter of this series.');
    const type = m[1] === 'u' ? 'upload' : 'chapter';
    const path = (type === 'upload' ? '/api/uploads/' : '/api/chapters/') + m[2] + '/images';
    // Cloudflare refuses page lists asked for without a Referer.
    let r = await host.fetch(SITE + path, { headers: { Accept: 'application/json', Referer: SITE + '/' } });
    if (r.status === 403) r = (await signedGet(path, m[2], type)) || r;
    const j = await checked(r);
    const images = j.images || [];
    if (!images.length) throw host.error('site', 'MangaDot has no pages for this chapter.');
    return images.map((/** @type {any} */ i) => (/^https?:\/\//.test(i.url) ? i.url : SITE + (String(i.url).startsWith('/') ? '' : '/') + i.url));
  },

  /** @param {string} text */
  async suggest(text) {
    const t = text.trim().toLowerCase();
    if (!t) return [];
    const index = await names();
    const extra = [...RATINGS.map((r) => 'rating:' + r), ...STATUSES.map((s) => 'status:' + s.toLowerCase()),
      ...Object.values(CATEGORY).map((c) => 'type:' + c.toLowerCase())];
    return [...Object.keys(index.genre).map((g) => 'genre:' + g), ...Object.keys(index.tag).map((g) => 'tag:' + g), ...extra]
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
      const r = await this.search({ text: '', include: ['genre:action'], exclude: [], sort: 'tracked', feed: '', minPages: 0, maxPages: 0, filters: {} }, null);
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
var mangadotInternals = { when, upload, smallCover, people, routeData, toChapter, onePerNumber, uuid, toItem, signature };

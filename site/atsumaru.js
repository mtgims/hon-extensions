// @ts-check
// Atsumaru (atsu.moe), through the API and the search index its own pages use. Its pages are
// AVIF pictures only.

const VERSION = '1.1.2';
const SITE = 'https://atsu.moe';
const CDN = 'https://cdn.atsu.moe/static/';
const LIMIT = 40;
// The site spells Manhwa "Manwha" in its data.
const TYPES = ['Manga', 'Manhwa', 'Manhua', 'OEL'];
const STATUSES = ['Ongoing', 'Completed', 'Hiatus', 'Canceled'];

/** @param {ExtensionHost.Response} r */
async function checked(r) {
  if (r.ok) return r.json();
  if (r.status === 404) throw host.error('notFound', 'Not on Atsumaru (removed, or a wrong link).');
  if (r.status === 429) throw host.error('limit', 'Atsumaru asks to slow down. Try again in a minute.');
  throw host.error('site', 'Atsumaru answered ' + r.status + '.');
}

/**
 * The site mixes up a chapter's pages, with nothing in the answer to tell, for a request that
 * doesn't say it comes from its own pages as a browser's does.
 * @param {string} path @param {ExtensionHost.FetchOptions['query']} [query]
 */
async function get(path, query) {
  return checked(await host.fetch(SITE + path, { query, headers: { Accept: 'application/json', 'Sec-Fetch-Site': 'same-origin' } }));
}

/** @param {unknown} p */
function image(p) {
  const s = String(p || '');
  if (!s) return undefined;
  if (/^https?:\/\//.test(s)) return s;
  return CDN + s.replace(/^\/+/, '').replace(/^static\//, '');
}

/** @param {unknown} t */
const typeName = (t) => (String(t) === 'Manwha' ? 'Manhwa' : String(t || ''));

/** A list entry (home lists, search documents, related titles). @param {any} m @returns {Hon.Item} */
function toItem(m) {
  /** @type {string[]} */
  const tags = [];
  const type = typeName(m.type);
  if (type) tags.push('type:' + type.toLowerCase());
  if (m.status) tags.push('status:' + String(m.status).toLowerCase());
  if (m.isAdult) tags.push('other:adult');
  if (m.officialTranslation) tags.push('other:official translation');
  for (const a of m.authors || []) if (typeof a === 'string') tags.push('author:' + a.toLowerCase());
  for (const t of m.tags || []) if (typeof t === 'string') tags.push('tag:' + t.toLowerCase());
  const cover = m.largeImage || (m.posterMedium ? String(m.posterMedium).replace('-medium.', '-large.') : m.poster || m.image);
  const year = Number(m.releaseYear || m.year);
  return {
    id: String(m.id),
    title: m.title || '',
    thumb: image(cover),
    url: SITE + '/manga/' + m.id,
    kind: 'series',
    tags: [...new Set(tags)],
    category: type || undefined,
    rating: Number(m.mbRating) > 0 ? Math.round(Number(m.mbRating) * 5) / 10 : undefined,
    posted: year > 1900 ? year + '-01-01' : undefined,
    description: m.synopsis || undefined,
  };
}

/** Genre and tag ids by lowercase name; kept a day. @returns {Promise<{ genre: Record<string, string>, tag: Record<string, string> }>} */
async function names() {
  /** @type {{ genre: Record<string, string>, tag: Record<string, string> } | null} */
  let index = await host.cache.get('names');
  if (!index) {
    const j = await get('/api/explore/availableFilters');
    index = { genre: {}, tag: {} };
    for (const g of j.genres || []) index.genre[String(g.name).toLowerCase()] = String(g.id);
    for (const t of j.tags || []) index.tag[String(t.name).toLowerCase()] = String(t.id);
    await host.cache.set('names', index, 86400);
  }
  return index;
}

/** Backticks quote values in the index's filters. @param {string[]} list */
const quoted = (list) => list.map((v) => '`' + v.replace(/`/g, '') + '`').join(',');

/**
 * One of the site's home lists, merged from its safe and its adult list (it serves no mixed
 * one): each keeps its own place, and a page takes the newest of both.
 * @param {string} path @param {string} adult @param {{ s: number, a: number } | null} at
 */
async function homeList(path, adult, at) {
  const s = at?.s ?? 0, a = at?.a ?? 0;
  /** @param {boolean} grown @param {number} offset */
  const list = async (grown, offset) => (offset < 0 ? [] : (await get('/api/home2/' + path, {
    offset, limit: LIMIT, mediums: 'Comic', types: 'Manga,Manwha,Manhua,OEL', adult: grown ? 1 : null,
  })).items || []);
  const [safe, grown] = await Promise.all([adult === 'only' ? [] : list(false, s), adult === 'none' ? [] : list(true, a)]);
  /** @type {any[]} */
  const merged = [];
  let i = 0, j = 0;
  while (merged.length < LIMIT && (i < safe.length || j < grown.length)) {
    const takeSafe = j >= grown.length || (i < safe.length && Number(safe[i].updatedAt) >= Number(grown[j].updatedAt));
    merged.push(takeSafe ? safe[i++] : grown[j++]);
  }
  const safeLeft = adult !== 'only' && (i < safe.length || safe.length === LIMIT);
  const grownLeft = adult !== 'none' && (j < grown.length || grown.length === LIMIT);
  return {
    items: merged.map(toItem),
    next: safeLeft || grownLeft ? { s: safeLeft ? s + i : -1, a: grownLeft ? a + j : -1 } : null,
  };
}

/** @type {Hon.Extension<any>} */
var extension = {
  manifest: {
    id: 'moe.atsu',
    name: 'Atsumaru',
    version: VERSION,
    support: 'https://github.com/mtgims/hon-extensions',
    api: 1,
    description: 'Search, read and download manga, manhwa and manhua from atsu.moe, chapter by chapter. Its pages are AVIF pictures',
    icon: 'data:image/webp;base64,UklGRg4CAABXRUJQVlA4IAICAADQDQCdASpgAGAAPlEmkkWjoiITmwS4OAUEtIAK8Y7GP6zybp5x+Qrn67FqBXR3GDTD/7j6JefL6LIGc3FpJn7SrMtsi3aRPAQPxsN9EcbDutx7UG9v91TidJTKLZxVyjcenvdHW5R+9jNnczuihtIcazX9LeOHAAD++y5HDyAz4qQNUH5zH+r/dfjd1HGdfJASFO2avo41K7NfkRCa9jEqfl4hxwraWWFlThMuxl3UrEMC1D2vRieCI4w7n+rVo/5cx1bLsbAYiQ4oz9UBiJ3bgbf7MGQ92vlYuw74muh3swabCJ2G12Vc2syeFH8/KD57eFGHcvO+YJ1Up0bLDAO+PV8GjUhLTLaKszF97SGoLZ/QLC4ss5wRSdfo278Wfd5CPNT4gZvECdiuhaOz4ejnk0tIhfeGK/TV/Y01ZTW7Ee3sP4KgfLVo5MuPvTsUwyUmuDHXKuH/Jf+r0rmOaBn37U+tJWOtK3jWN0IPz7S22nh/PS6JO5z+itwOQBZ2xwpRT280TJGupvtrLWBthwziS1h2RGIoKM+/c9Bg/8Ry/FICfL/6rrKgh7NEPz9L3gXkiAXKIYnER64NqTAVgqrGB8k1WXH7PR+aRZUv/IEk2y9pPuAmRNHReJv780T5YEzH/Rt/uErXkhipJjNEDLD9e9kDexRQbjUJqkKmJ8vsAAAA',
    site: SITE + '/',
    languages: ['en'],
    hosts: ['atsu.moe'],
    // Its own pages sit behind Cloudflare's check; the API it reads doesn't, so far.
    browserCheck: true,
    // Not documented; Mihon's extension keeps to two requests a second.
    rateLimits: [{ host: 'atsu.moe', path: '^/(api|collections)/', requests: 2, seconds: 1 }],
    links: [{ match: '^https?://(?:www\\.)?atsu\\.moe/(?:manga|read)/([A-Za-z0-9_-]+)', id: '$1' }],
    settings: [
      {
        key: 'deduplicate', type: 'toggle', label: 'One copy of each chapter', default: false,
        help: "When several groups uploaded the same chapter, keep the best-voted group's",
      },
    ],
    sorts: [
      { key: 'views:desc', label: 'Most viewed' },
      { key: 'trending:desc', label: 'Trending' },
      { key: 'dateAdded:desc', label: 'Recently added' },
      { key: 'releaseDate:desc', label: 'Newest release' },
      { key: 'mbRating:desc', label: 'Top rated' },
      { key: 'chapterCount:desc', label: 'Most chapters' },
      { key: 'title:asc', label: 'Title' },
    ],
    feeds: [
      { key: 'latest', label: 'Latest updates' },
      { key: 'trending', label: 'Trending' },
      { key: 'popular', label: 'Most viewed' },
      { key: 'new', label: 'Recently added' },
      { key: 'top', label: 'Top rated' },
      { key: 'hot', label: 'Hot updates' },
      { key: 'gems', label: 'Hidden gems' },
    ],
    filters: [
      {
        key: 'adult', type: 'select', label: 'Adult titles', default: 'all',
        help: 'All of them by default: what to leave out is up to you',
        options: [{ value: 'all', label: 'Included' }, { value: 'only', label: 'Only adult titles' }, { value: 'none', label: 'Left out' }],
      },
      { key: 'types', type: 'multiselect', label: 'Type', default: [], help: 'None picked = any', options: TYPES.map((t) => ({ value: t, label: t })) },
      { key: 'statuses', type: 'multiselect', label: 'Publication status', default: [], help: 'None picked = any', options: STATUSES.map((t) => ({ value: t, label: t })) },
      { key: 'official', type: 'toggle', label: 'Only official translations', default: false },
      { key: 'minChapters', type: 'number', label: 'Fewest chapters', help: 'Empty = any' },
      { key: 'year', type: 'number', label: 'Release year', help: 'Empty = any' },
    ],
    capabilities: ['suggest'],
  },

  /** @param {Hon.Query} q @param {any} cursor @returns {Promise<Hon.Page<any>>} */
  async search(q, cursor) {
    const f = q.filters || {};
    let adult = String(f.adult || 'all');
    /** @param {ExtensionHost.Json | undefined} v @returns {string[]} */
    const list = (v) => (Array.isArray(v) ? v.map(String) : []);
    let types = list(f.types), statuses = list(f.statuses);
    /** @type {string[]} */ const filter = [];
    const index = q.include.length || q.exclude.length ? await names() : { genre: {}, tag: {} };
    /** @type {string[]} */ const outGenres = [];
    /** @type {string[]} */ const outTags = [];
    let author = '';
    for (const [given, on] of /** @type {const} */ ([[q.include, true], [q.exclude, false]])) {
      for (const t of given) {
        const i = t.indexOf(':'), ns = i < 0 ? '' : t.slice(0, i), name = (i < 0 ? t : t.slice(i + 1)).trim().toLowerCase();
        if ((ns === 'genre' || (!ns && index.genre[name])) && index.genre[name]) on ? filter.push('genreIds:=`' + index.genre[name] + '`') : outGenres.push(index.genre[name]);
        else if ((ns === 'tag' || !ns) && index.tag[name]) on ? filter.push('tagIds:=`' + index.tag[name] + '`') : outTags.push(index.tag[name]);
        else if (ns === 'type' && on) types = TYPES.filter((x) => x.toLowerCase() === name);
        else if (ns === 'status' && on) statuses = STATUSES.filter((x) => x.toLowerCase() === name);
        else if (ns === 'other' && name === 'adult') adult = on ? 'only' : 'none';
        else if (ns === 'other' && name === 'official translation' && on) f.official = true;
        else if ((ns === 'author' || ns === 'artist') && on && !author) author = name;
        // Leaving out what the index can't filter on (an author, a status) is up to the user's own rules in Hon.
        else if (on) throw host.error('site', 'Atsumaru has no tag "' + t + '".');
      }
    }

    const home = /** @type {Record<string, string>} */ ({ latest: 'recentlyUpdated', hot: 'hotUpdates', gems: 'hiddenGems' })[q.feed];
    if (home) return homeList(home, adult, cursor);

    const page = Number(cursor) || 1;
    // Authors can't be filtered on, only searched: their names are written either way round.
    const text = author || q.text.trim();
    const feedSort = /** @type {Record<string, string>} */ ({ trending: 'trending:desc', popular: 'views:desc', new: 'dateAdded:desc', top: 'mbRating:desc' })[q.feed];
    const sort = feedSort || q.sort || (text ? '' : 'views:desc');
    if (outGenres.length) filter.push('genreIds:!=[' + quoted(outGenres) + ']');
    if (outTags.length) filter.push('tagIds:!=[' + quoted(outTags) + ']');
    if (types.length) filter.push('type:=[' + quoted(types.flatMap((x) => (x === 'Manhwa' ? [x, 'Manwha'] : [x]))) + ']');
    if (statuses.length) filter.push('status:=[' + quoted(statuses) + ']');
    if (adult === 'only') filter.push('isAdult:=true');
    if (adult === 'none') filter.push('isAdult:=false');
    if (f.official) filter.push('officialTranslation:=true');
    if (f.minChapters) filter.push('chapterCount:>=' + Number(f.minChapters));
    if (f.year) filter.push('releaseYear:=' + Number(f.year));
    if (sort === 'mbRating:desc') filter.push('mbRating:>0');
    filter.push('medium:!=[`Novel`]', 'hidden:!=true');
    const j = await get('/collections/manga/documents/search', {
      q: text || '*',
      query_by: author ? 'authors' : 'title,englishTitle,otherNames,authors,acronyms',
      query_by_weights: author ? null : '4,3,2,2,1',
      num_typos: author ? '1' : '4,3,2,1,0',
      prefix: author ? 'false' : 'true,true,true,true,false',
      infix: text && !author ? 'off,off,fallback,off,off' : null,
      include_fields: 'id,title,posterMedium,poster,type,status,isAdult,officialTranslation,mbRating,releaseYear,authors,tags',
      filter_by: filter.join(' && '),
      sort_by: sort || null,
      page,
      per_page: LIMIT,
    });
    const found = Number(j.found) || 0;
    return { items: (j.hits || []).map((/** @type {any} */ h) => toItem(h.document)), next: page * LIMIT < found ? page + 1 : null, total: found };
  },

  /** @param {string} id @returns {Promise<Hon.Item>} */
  async item(id) {
    const [p, c] = await Promise.all([get('/api/manga/page', { id }), get('/api/manga/allChapters', { mangaId: id })]);
    const m = p.mangaPage;
    if (!m?.id) throw host.error('notFound', 'Not on Atsumaru (removed, or a wrong link).');
    /** @type {string[]} */
    const tags = [];
    for (const g of m.genres || []) tags.push('genre:' + String(g.name).toLowerCase());
    for (const t of m.tags || []) if (!t.isSpoiler) tags.push('tag:' + String(t.name).toLowerCase());
    for (const a of m.authors || []) tags.push((a.type === 'Artist' ? 'artist:' : 'author:') + String(a.name).toLowerCase());
    const type = typeName(m.type);
    if (type) tags.push('type:' + type.toLowerCase());
    if (m.status) tags.push('status:' + String(m.status).toLowerCase());
    if (m.isAdult) tags.push('other:adult');
    /** @type {Map<string, { name: string, score: number }>} */
    const groups = new Map((m.scanlators || []).map((/** @type {any} */ s) => [String(s.id), { name: String(s.name), score: Number(s.score) || 0 }]));
    /** @type {any[]} */
    let rows = c.chapters || [];
    if (host.settings.deduplicate) {
      /** @type {Map<number, any>} */
      const best = new Map();
      for (const r of rows) {
        const had = best.get(r.number);
        const score = (/** @type {any} */ x) => groups.get(String(x.scanlationMangaId))?.score ?? -1e9;
        if (!had || score(r) > score(had) || (score(r) === score(had) && Number(r.createdAt) > Number(had.createdAt))) best.set(r.number, r);
      }
      rows = rows.filter((r) => best.get(r.number) === r);
    }
    rows.sort((x, y) => Number(x.number) - Number(y.number) || Number(x.createdAt) - Number(y.createdAt));
    const alts = (m.otherNames || []).filter((/** @type {string} */ n) => n && n !== m.title);
    const year = m.released > 0 ? new Date(Number(m.released)).getUTCFullYear() : 0;
    return {
      id: String(m.id),
      title: m.title || '',
      altTitle: m.englishTitle && m.englishTitle !== m.title ? m.englishTitle : alts[0],
      altTitles: [...(m.englishTitle && m.englishTitle !== m.title ? [{ title: m.englishTitle, lang: 'en' }] : []), ...alts],
      thumb: image(m.poster?.largeImage || m.poster?.image),
      url: SITE + '/manga/' + m.id,
      kind: 'series',
      tags: [...new Set(tags)],
      category: type || undefined,
      rating: Number(m.avgRating) > 0 ? Math.round(Number(m.avgRating) * 5) / 10 : undefined,
      posted: year > 1900 ? year + '-01-01' : undefined,
      description: [m.synopsis || '', alts.length ? 'Also known as: ' + alts.join(' · ') : ''].filter(Boolean).join('\n\n') || undefined,
      chapters: rows.map((r) => ({
        id: String(r.id),
        title: String(r.title || 'Chapter ' + r.number),
        number: Number.isFinite(Number(r.number)) ? Number(r.number) : undefined,
        posted: Number(r.createdAt) || undefined,
        language: 'en',
        groups: groups.get(String(r.scanlationMangaId)) ? [/** @type {any} */ (groups.get(String(r.scanlationMangaId))).name] : [],
      })),
    };
  },

  /** @param {{ id: string, chapter: string | null }} req @returns {Promise<Hon.Image[]>} */
  async pages(req) {
    if (!req.chapter) throw host.error('site', 'Pick a chapter of this series.');
    const read = async () => (await get('/api/read/chapter', { mangaId: req.id, chapterId: req.chapter })).readChapter?.pages || [];
    /** @param {any[]} p */
    const promo = (p) => p.length === 1 && String(p[0].image).startsWith('/static/promo/');
    let pages = await read();
    if (promo(pages)) {
      // After a number of chapters the site shows its app's ad instead; it lets you on as its own pages do.
      await host.fetch(SITE + '/api/android/download', { method: 'HEAD' });
      pages = await read();
      if (promo(pages)) throw host.error('limit', 'Atsumaru wants a pause before more chapters. Try again later.');
    }
    if (!pages.length) throw host.error('site', 'Atsumaru has no pages for this chapter.');
    return pages.map((/** @type {any} */ p) => /** @type {string} */ (image(p.image)));
  },

  /** @param {string} text */
  async suggest(text) {
    const t = text.trim().toLowerCase();
    if (!t) return [];
    const index = await names();
    const extra = [...TYPES.map((x) => 'type:' + x.toLowerCase()), ...STATUSES.map((x) => 'status:' + x.toLowerCase()), 'other:adult', 'other:official translation'];
    return [...Object.keys(index.genre).map((g) => 'genre:' + g), ...Object.keys(index.tag).map((g) => 'tag:' + g), ...extra]
      .filter((k) => k.includes(t))
      .sort((a, b) => Number(!a.split(':')[1].startsWith(t)) - Number(!b.split(':')[1].startsWith(t)) || a.length - b.length || a.localeCompare(b))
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
      // A title can be listed before its first chapter: take the first of five that has some.
      let item;
      for (const i of r.items.slice(0, 5)) {
        item = await this.item(i.id);
        if (item.chapters?.length) break;
      }
      if (!item?.chapters?.length) throw new Error('no chapters');
      const pages = await this.pages({ id: item.id, chapter: item.chapters[item.chapters.length - 1].id });
      if (!pages.length || !String(pages[0]).startsWith('https://')) throw new Error('bad pages');
    },
    async "a chapter's pages come in order"() {
      // One upload whose files are numbered as they're read; most are named by a hash.
      const pages = await this.pages({ id: 'N7JpR', chapter: 'K0pE5ORo' });
      const files = pages.map((/** @type {any} */ p) => Number(String(p).replace(/^.*\/(\d+)\.\w+$/, '$1')));
      if (files.some(Number.isNaN)) throw new Error('the files are not numbered any more: pick another chapter');
      if (files.some((n, i) => n !== i)) throw new Error('out of order: ' + files.slice(0, 8).join(', ') + '…');
    },
  },
};

// For the offline tests.
var atsumaruInternals = { image, toItem, quoted, typeName };

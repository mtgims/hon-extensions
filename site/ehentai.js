// @ts-check
// E-Hentai, and ExHentai: tool/build.sh writes exhentai.js from this file with EX = true.
// Listings are read for their links only; details, with every tag, come from the JSON API
// (https://ehwiki.org/wiki/API).

const EX = false;
const NAME = EX ? 'ExHentai' : 'E-Hentai';
const BASE = EX ? 'https://exhentai.org' : 'https://e-hentai.org';
const API = 'https://api.e-hentai.org/api.php';

/** @type {Record<string, number>} */
const CATEGORIES = {
  misc: 1, doujinshi: 2, manga: 4, 'artist cg': 8, 'game cg': 16,
  'image set': 32, cosplay: 64, 'asian porn': 128, 'non-h': 256, western: 512,
};
// In the site's order.
const CATEGORY_LABELS = [
  ['doujinshi', 'Doujinshi'], ['manga', 'Manga'], ['artist cg', 'Artist CG'], ['game cg', 'Game CG'], ['western', 'Western'],
  ['non-h', 'Non-H'], ['image set', 'Image Set'], ['cosplay', 'Cosplay'], ['asian porn', 'Asian Porn'], ['misc', 'Misc'],
];

/** @param {string} s */
function unescape(s) {
  return s.replace(/&(#x?[0-9a-f]+|amp|lt|gt|quot|apos|#39);/gi, (m, e) => {
    const k = e.toLowerCase();
    if (k[0] === '#') return String.fromCodePoint(k[1] === 'x' ? parseInt(k.slice(2), 16) : parseInt(k.slice(1), 10));
    return /** @type {Record<string, string>} */ ({ amp: '&', lt: '<', gt: '>', quot: '"', apos: "'" })[k] ?? m;
  });
}

/** ExHentai takes the sign-in made on e-hentai.org. */
async function signInCookies() {
  if (!EX) return;
  const here = await host.cookies.get(BASE + '/');
  if (here.ipb_pass_hash) return;
  const there = await host.cookies.get('https://e-hentai.org/');
  if (!there.ipb_member_id || !there.ipb_pass_hash) throw host.error('login', 'Sign in with your E-Hentai account to use ExHentai.');
  for (const name of ['ipb_member_id', 'ipb_pass_hash']) {
    await host.cookies.set(BASE + '/', { name, value: there[name], domain: 'exhentai.org', secure: true, maxAge: 365 * 86400 });
  }
}

let warningsSet = false;
async function warnings() {
  if (warningsSet) return;
  warningsSet = true;
  // nw=1 skips the content warning some galleries show before their pages.
  await host.cookies.set(BASE + '/', { name: 'nw', value: '1', maxAge: host.settings.skipWarnings ? 365 * 86400 : 0 });
}

/** A page of the site, with its failures turned into messages. */
async function page(/** @type {string} */ url, /** @type {ExtensionHost.FetchOptions} */ options = {}) {
  await signInCookies();
  await warnings();
  const r = await host.fetch(url, { ...options, redirect: 'manual' });
  if (r.status >= 300 && r.status < 400) {
    throw host.error('login', EX ? 'ExHentai refused your sign-in. Sign in again with your E-Hentai account.' : NAME + ' wants you to sign in for this.');
  }
  if (r.status === 404 || r.status === 451) throw host.error('notFound', 'Not available on ' + NAME + '.');
  if (!r.ok) throw host.error('site', NAME + ' answered ' + r.status + '.');
  const text = await r.text();
  if (!text.trim()) throw host.error('login', EX ? 'Your account can\'t open ExHentai yet.' : NAME + ' sent an empty page.');
  if (text.length < 3000 && text.includes('temporarily banned')) {
    const ends = /expires in ([^.<]+)/.exec(text)?.[1];
    throw host.error('limit', NAME + ' has blocked this IP address for a while after too many requests.' + (ends ? ' It ends in ' + ends + '.' : ''));
  }
  return { r, text };
}

const ORIGIN = /^https?:\/\/[^/]+/;

/** @param {string} link @param {string} base */
function absolute(link, base) {
  if (/^https?:\/\//.test(link)) return link;
  if (link.startsWith('//')) return 'https:' + link;
  return (ORIGIN.exec(base)?.[0] ?? BASE) + (link.startsWith('/') ? '' : '/') + link;
}

/** @param {string} link */
const onSite = (link) => ORIGIN.exec(link)?.[0] === BASE;

/** @param {any} body */
async function apiCall(body) {
  // The API host is a subdomain, so leave the sign-in cookies out.
  const r = await host.fetch(API, { json: body, cookies: false });
  if (!r.ok) throw host.error('site', 'The E-Hentai API answered ' + r.status + '.');
  return r.json();
}

/** @param {any} m an entry of gmetadata @returns {Hon.Item} */
function toItem(m) {
  return {
    id: m.gid + '/' + m.token,
    title: unescape(m.title || ''),
    altTitle: m.title_jpn ? unescape(m.title_jpn) : undefined,
    category: m.category,
    uploader: m.uploader,
    thumb: m.thumb,
    url: BASE + '/g/' + m.gid + '/' + m.token + '/',
    pages: Number(m.filecount) || 0,
    rating: Number(m.rating) || undefined,
    posted: Number(m.posted) * 1000 || undefined,
    tags: (m.tags || []).map((/** @type {string} */ t) => unescape(t)),
  };
}

/** @param {Array<[number, string]>} ids */
async function metadata(ids) {
  /** @type {Map<number, Hon.Item>} */
  const got = new Map();
  for (let i = 0; i < ids.length; i += 25) {
    const j = await apiCall({ method: 'gdata', gidlist: ids.slice(i, i + 25), namespace: 1 });
    for (const m of j.gmetadata || []) if (!m.error) got.set(m.gid, toItem(m));
  }
  return ids.map(([gid]) => got.get(gid)).filter((x) => x !== undefined);
}

/** Galleries linked from a listing, in order, and the link to the next page. */
async function listing(/** @type {string} */ url, /** @type {ExtensionHost.FetchOptions} */ options = {}) {
  const { r, text } = await page(url, options);
  let links = await r.select('.itg a[href*="/g/"]', { href: '@href' });
  if (!links.length) links = await r.select('a[href*="/g/"]', { href: '@href' });
  const next = (await r.select('a#unext, a#dnext', { href: '@href' }))[0]?.href ?? null;
  /** @type {Array<[number, string]>} */
  const ids = [];
  const seen = new Set();
  for (const { href } of links) {
    const m = /\/g\/(\d+)\/([0-9a-f]{10})/.exec(href || '');
    if (m && !seen.has(m[1])) {
      seen.add(m[1]);
      ids.push([Number(m[1]), m[2]]);
    }
  }
  if (!ids.length) {
    // The site explains a search it rejects in plain words.
    const why = /([^<>]{5,200}(?:too narrow|too short|too long|too many|cannot be|must be)[^<>]*)</.exec(text);
    if (why) throw host.error('search', NAME + ': ' + unescape(why[1].trim()));
  }
  const more = next ? absolute(next, BASE) : null;
  return { items: await metadata(ids), next: more && onSite(more) ? more : null };
}

/** `tag:` searches every namespace; `$` asks for the whole tag. */
function term(/** @type {string} */ raw) {
  const i = raw.indexOf(':');
  const ns = i > 0 ? raw.slice(0, i) : 'tag';
  const name = (i > 0 ? raw.slice(i + 1) : raw).replace(/"/g, '');
  return (ns === 'tag' ? '' : ns + ':') + '"' + name + '$"';
}

/** @param {string} raw @returns {string | null} */
function category(raw) {
  const i = raw.indexOf(':');
  if (raw.slice(0, i).toLowerCase() !== 'category') return null;
  const n = raw.slice(i + 1).toLowerCase();
  return Object.keys(CATEGORIES).find((c) => c === n || c.replace(/ /g, '') === n.replace(/ /g, '')) ?? null;
}

/** @param {Hon.Query} q @returns {Record<string, string>} */
function compile(q) {
  const search = [
    q.text,
    ...q.include.filter((t) => !category(t)).map(term),
    ...q.exclude.filter((t) => !category(t)).map((t) => '-' + term(t)),
  ].map((s) => s.trim()).filter(Boolean).join(' ');
  const f = q.filters || {};
  // There's no category: term, only a mask of the categories to hide.
  const only = q.include.map(category).filter((c) => c !== null);
  const shown = /** @type {string[]} */ (Array.isArray(f.categories) ? f.categories : Object.keys(CATEGORIES));
  const hidden = new Set([
    ...Object.keys(CATEGORIES).filter((c) => !shown.includes(c)),
    ...(only.length ? Object.keys(CATEGORIES).filter((c) => !only.includes(c)) : []),
    ...q.exclude.map(category).filter((c) => c !== null),
  ]);
  const mask = [...hidden].reduce((m, c) => m | CATEGORIES[c], 0);
  const ignore = /** @type {string[]} */ (Array.isArray(f.ignoreFilters) ? f.ignoreFilters : []);
  /** @type {Record<string, string>} */
  const p = {};
  if (search) p.f_search = search;
  if (mask) p.f_cats = String(mask);
  if (f.minRating && f.minRating !== '0') p.f_srdd = String(f.minRating);
  // A narrow page range is refused, and so is a maximum under 10: ask for a wider one, and Hon
  // keeps the exact range.
  if (q.minPages > 0) p.f_spf = String(q.minPages);
  if (q.maxPages > 0) p.f_spt = String(Math.max(q.maxPages, 10, q.minPages * 2, q.minPages ? q.minPages + 30 : 0));
  if (f.expunged === true) p.f_sh = 'on';
  if (f.torrent === true) p.f_sto = 'on';
  if (ignore.includes('language')) p.f_sfl = 'on';
  if (ignore.includes('uploader')) p.f_sfu = 'on';
  if (ignore.includes('tags')) p.f_sft = 'on';
  if (['f_srdd', 'f_spf', 'f_spt', 'f_sh', 'f_sto', 'f_sfl', 'f_sfu', 'f_sft'].some((k) => k in p)) p.advsearch = '1';
  return p;
}

/** For Popular, which the site can't search: the query, checked here. */
function matches(/** @type {Hon.Item} */ item, /** @type {Hon.Query} */ q) {
  const f = q.filters || {};
  if (Array.isArray(f.categories) && item.category && !f.categories.includes(item.category.toLowerCase())) return false;
  if (f.minRating && f.minRating !== '0' && item.rating !== undefined && item.rating < Number(f.minRating) - 0.5) return false;
  const tags = (item.tags || []).map((t) => t.toLowerCase());
  const has = (/** @type {string} */ raw) => {
    const c = category(raw);
    if (c) return (item.category || '').toLowerCase() === c;
    const t = raw.toLowerCase(), i = t.indexOf(':');
    const ns = i > 0 ? t.slice(0, i) : 'tag', name = i > 0 ? t.slice(i + 1) : t;
    return tags.some((x) => (ns === 'tag' ? x === name || x.endsWith(':' + name) : x === ns + ':' + name));
  };
  const words = q.text.toLowerCase().split(/\s+/).filter(Boolean);
  const text = [item.title, item.altTitle || '', ...tags].join(' ').toLowerCase();
  return q.include.every(has) && !q.exclude.some(has) && words.every((w) => (w.startsWith('-') ? !text.includes(w.slice(1)) : text.includes(w)));
}

/** @param {string} id `gid/token` */
function parseId(id) {
  const m = /^(\d+)\/([0-9a-f]{10})$/.exec(id);
  if (!m) throw host.error('notFound', 'Not a gallery of ' + NAME + ': ' + id);
  return { gid: m[1], token: m[2] };
}

/** @typedef {{ per: number, links: Record<string, string> }} Viewer */

/**
 * Reads a gallery page's links to its viewer pages into `v`; how many it found. Comments can link
 * to pages of other galleries, so only this one's count.
 */
async function viewerLinks(/** @type {ExtensionHost.Response} */ r, /** @type {string} */ id, /** @type {Viewer} */ v) {
  const { gid } = parseId(id);
  let n = 0;
  for (const { href } of await r.select('a[href*="/s/"]', { href: '@href' })) {
    const m = /\/s\/[0-9a-f]{10}\/(\d+)-(\d+)/.exec(href || '');
    if (m && href && m[1] === gid) {
      v.links[Number(m[2]) - 1] = href;
      n++;
    }
  }
  return n;
}

/**
 * Whether a gallery is in the account's favorites, from its page, which says "Add to Favorites"
 * or the folder's name. The page's viewer links are kept for reading, so it isn't fetched twice.
 * @returns {Promise<boolean | undefined>}
 */
async function favoriteOf(/** @type {string} */ id) {
  if (!(await host.cookies.get(EX ? 'https://e-hentai.org/' : BASE + '/')).ipb_pass_hash) return undefined;
  try {
    const { r } = await page(BASE + '/g/' + id + '/');
    /** @type {Viewer} */
    const v = (await host.cache.get('viewer.' + id)) || { per: 0, links: {} };
    const n = await viewerLinks(r, id, v);
    if (n) {
      if (!v.per) v.per = n;
      await host.cache.set('viewer.' + id, v, 3600);
    }
    const [fav] = await r.select('#favoritelink');
    if (!fav) return undefined;
    return !/^add to favou?rites$/i.test(fav.text.trim());
  } catch (e) {
    // Only the heart depends on it; the reader reports what went wrong.
    return undefined;
  }
}

/** Links to each page's viewer, read 20 or 40 at a time from the gallery's own pages. */
async function viewer(/** @type {string} */ id, /** @type {number} */ index) {
  const k = 'viewer.' + id;
  /** @type {{ per: number, links: Record<string, string> }} */
  const v = (await host.cache.get(k)) || { per: 0, links: {} };
  if (!v.links[index]) {
    const p = v.per ? Math.floor(index / v.per) : 0;
    const { r } = await page(BASE + '/g/' + id + '/', { query: p ? { p } : {} });
    const n = await viewerLinks(r, id, v);
    if (!n) {
      throw host.error('site', 'Could not read this gallery\'s pages.' + (host.settings.skipWarnings ? '' : ' If it shows a content warning, turn on "Skip content warnings".'));
    }
    if (!v.per) v.per = n;
    if (!v.links[index] && p === 0 && index >= v.per) return viewer(id, index); // now that per is known
    await host.cache.set(k, v, 3600);
  }
  const link = v.links[index];
  if (!link) throw host.error('notFound', 'This gallery has no page ' + (index + 1) + '.');
  return link;
}

/** @type {Hon.Extension<string>} */
var extension = {
  manifest: {
    id: EX ? 'org.exhentai' : 'org.e-hentai',
    name: NAME,
    version: '1.5.0',
    support: 'https://github.com/mtgims/hon-extensions',
    api: 1,
    adult: true,
    description: EX
      ? 'Search, read and download from exhentai.org. Needs an E-Hentai account with access'
      : 'Search, read and download from e-hentai.org. Sign in for favorites, Watched and original images',
    icon: EX ? 'data:image/webp;base64,UklGRgYDAABXRUJQVlA4IPoCAACQFgCdASpgAGAAPlEijESjoiEXitWsOAUEswBnOSY/Jezo/p1nkGOKyBf469Kv+AxAH6AeRn7gPQA/pP9m9Cv2gPQA/gHnY/sp8HN+czJr8Vf2AzgDiBMiszv+zeApziv8R/AP4B/bjarDk4L28vQzdu2NPSXFqcaJkx2tdM8n2hrO7jOgmyib/Wku3RG1CCML3KrXddszejfVbaJ7xWiZfHYe0ZcQp+a36bDFpNtD4peG5JFlAEfp1lsYi7gA/vdwqEDpXIq3/jwLzsVbX5mDS1V+2beEXjh06zlxgr7BvYrkuH+yKJUzX2PBRXRz5KH+9JqSub2HdCrGhHReHD5XP/XVMNR2v5ws7rBSAt7FyKTsbv+E+VKhKLIFsTmLR//ojiLPJlb/9dUw1Ha/nCZlmCvVFiX6n6befcLF3XW0vvXdPdGuPa//6I4izyZ6Wx3/Gsjy3YsSCf0u4TRx5UXbzv71qXksREORwZZPyrM3foN+Hqs1zMqZYNX+dBwJIebFg5BS0ACjGBFSBYBpQgDNAYdUD8Yn8XW/v/3oKJaD3/5WV9PL1UhZb/5e7O9xjNV266nMsyp7fHf/2MP/2+wLvAlzKyZQTQqfdiX/vYREYMCuUJtJxvJAM41D2Aog0RLmbwTKmjUOPABMhqd+1TuAW2JRlOgQ+SvEiiYLDAxJ+t+sY4Ghwwb08gLli75PLvg7McZttL7Z9WX0TidvPsE744dVs5on//RDwvr6wPyMKQGvvZREZc9H/mSBStzBH1QNQP62zwnHoWEcXCq5BJDOW37Wl33//aZOXUNJSJh6rgzhw4XA4KIond+6FyEOGCssLYwVurNgDOQIT1N+9+1j5Qb6xhCQfVQc5xD0o3xhHBfSHoYyssZf9dNPk7Nz3g30ATXUG0SG7xF0vycT+9i+hgiL0K/LW0ZehIq86ov1dnr+R4JSGAhZ+8jCZi7o3W4rGLBmsAk6Nf8nX5+p/bqcgYrkJafqDw61DgTYSWsAGT+O0x/fekAAAAA=' : 'data:image/webp;base64,UklGRgYDAABXRUJQVlA4IPoCAACQFgCdASpgAGAAPlEijESjoiEXitWsOAUEswBnOSY/Jezo/p1nkGOKyBf469Kv+AxAH6AeRn7gPQA/pP9m9Cv2gPQA/gHnY/sp8HN+czJr8Vf2AzgDiBMiszv+zeApziv8R/AP4B/bjarDk4L28vQzdu2NPSXFqcaJkx2tdM8n2hrO7jOgmyib/Wku3RG1CCML3KrXddszejfVbaJ7xWiZfHYe0ZcQp+a36bDFpNtD4peG5JFlAEfp1lsYi7gA/vdwqEDpXIq3/jwLzsVbX5mDS1V+2beEXjh06zlxgr7BvYrkuH+yKJUzX2PBRXRz5KH+9JqSub2HdCrGhHReHD5XP/XVMNR2v5ws7rBSAt7FyKTsbv+E+VKhKLIFsTmLR//ojiLPJlb/9dUw1Ha/nCZlmCvVFiX6n6befcLF3XW0vvXdPdGuPa//6I4izyZ6Wx3/Gsjy3YsSCf0u4TRx5UXbzv71qXksREORwZZPyrM3foN+Hqs1zMqZYNX+dBwJIebFg5BS0ACjGBFSBYBpQgDNAYdUD8Yn8XW/v/3oKJaD3/5WV9PL1UhZb/5e7O9xjNV266nMsyp7fHf/2MP/2+wLvAlzKyZQTQqfdiX/vYREYMCuUJtJxvJAM41D2Aog0RLmbwTKmjUOPABMhqd+1TuAW2JRlOgQ+SvEiiYLDAxJ+t+sY4Ghwwb08gLli75PLvg7McZttL7Z9WX0TidvPsE744dVs5on//RDwvr6wPyMKQGvvZREZc9H/mSBStzBH1QNQP62zwnHoWEcXCq5BJDOW37Wl33//aZOXUNJSJh6rgzhw4XA4KIond+6FyEOGCssLYwVurNgDOQIT1N+9+1j5Qb6xhCQfVQc5xD0o3xhHBfSHoYyssZf9dNPk7Nz3g30ATXUG0SG7xF0vycT+9i+hgiL0K/LW0ZehIq86ov1dnr+R4JSGAhZ+8jCZi7o3W4rGLBmsAk6Nf8nX5+p/bqcgYrkJafqDw61DgTYSWsAGT+O0x/fekAAAAA=',
    site: BASE + '/',
    hosts: EX ? ['e-hentai.org', 'exhentai.org'] : ['e-hentai.org'],
    login: { url: 'https://forums.e-hentai.org/index.php?act=Login', cookies: ['ipb_member_id', 'ipb_pass_hash'] },
    // Not documented; this pace has kept clear of the site's temporary bans.
    rateLimits: [
      { host: 'e-hentai.org', requests: 4, seconds: 6 },
      { host: 'exhentai.org', requests: 4, seconds: 6 },
    ],
    links: [{ match: EX ? '^https?://exhentai\\.org/g/(\\d+)/([0-9a-f]{10})' : '^https?://(?:g\\.)?e-hentai\\.org/g/(\\d+)/([0-9a-f]{10})', id: '$1/$2' }],
    feeds: [{ key: 'popular', label: 'Popular' }, { key: 'watched', label: 'Watched', login: true }],
    // One gallery database: favorites list galleries the other site has and this one may not.
    alsoOn: [EX ? 'org.e-hentai' : 'org.exhentai'],
    capabilities: ['favorites', 'favoriteFolders', 'editFavorites', 'suggest'],
    filters: [
      { key: 'categories', type: 'multiselect', label: 'Categories', default: CATEGORY_LABELS.map(([value]) => value),
        options: CATEGORY_LABELS.map(([value, label]) => ({ value, label })) },
      { key: 'minRating', type: 'select', label: 'Minimum rating', default: '0', options: [
        { value: '0', label: 'Any' }, { value: '2', label: '2 stars' }, { value: '3', label: '3 stars' }, { value: '4', label: '4 stars' }, { value: '5', label: '5 stars' }] },
      { key: 'expunged', type: 'toggle', label: 'Include expunged galleries', default: false },
      { key: 'torrent', type: 'toggle', label: 'Only galleries with a torrent', default: false },
      { key: 'ignoreFilters', type: 'multiselect', label: 'Ignore my account\'s filters', default: [],
        help: 'Filters set in your account settings on the site, which it applies to every search',
        options: [{ value: 'language', label: 'Languages' }, { value: 'uploader', label: 'Uploaders' }, { value: 'tags', label: 'Tags' }] },
    ],
    settings: [
      { key: 'skipWarnings', type: 'toggle', label: 'Skip content warnings', default: true, help: 'Otherwise galleries with a warning page fail to open' },
      { key: 'favoriteFolder', type: 'select', label: 'Favorites folder for new favorites', default: '0',
        help: 'When you don\'t pick one', options: [...Array(10).keys()].map((i) => ({ value: String(i), label: 'Folder ' + i })) },
    ],
  },

  async search(q, cursor) {
    if (cursor && onSite(cursor)) return listing(cursor);
    if (q.feed === 'popular') {
      const r = await listing(BASE + '/popular');
      return { items: r.items.filter((i) => matches(i, q)) };
    }
    return listing(BASE + (q.feed === 'watched' ? '/watched' : '/'), { query: compile(q) });
  },

  async item(id) {
    const { gid, token } = parseId(id);
    const [item] = await metadata([[Number(gid), token]]);
    if (!item) throw host.error('notFound', 'This gallery is gone from ' + NAME + ', or the link is wrong.');
    const favorite = await favoriteOf(id);
    return favorite === undefined ? item : { ...item, favorite };
  },

  async page({ id, index, attempt, original }) {
    const k = 'reload.' + id + '.' + index;
    const link = await viewer(id, index);
    /** @type {string | null} */
    const reload = attempt > 0 ? await host.cache.get(k) : null;
    const { r, text } = await page(link, { query: reload ? { nl: reload } : {} });
    const [img] = await r.select('img#img', { src: '@src' });
    const [full] = await r.select('a[href*="/fullimg"]', { href: '@href' });
    const nl = /nl\('([^']+)'\)/.exec(text);
    if (nl) await host.cache.set(k, nl[1], 3600);
    const src = original && full?.href ? full.href : img?.src;
    if (!src) throw host.error('site', 'No image on page ' + (index + 1) + '.');
    if (/\/509s?\.gif$/.test(src)) throw host.error('limit', 'Your ' + NAME + ' image limit is used up. It refills over time.');
    return absolute(src, link);
  },

  async favorites(query, cursor) {
    if (cursor && onSite(cursor)) return listing(cursor);
    return listing(BASE + '/favorites.php', { query: { favcat: query.folder || null, f_search: query.text || null } });
  },

  async favoriteFolders() {
    const { r } = await page(BASE + '/favorites.php');
    const folders = [];
    for (const f of await r.select('div.fp')) {
      const cat = /favcat=(\d)/.exec(f.attrs.onclick || '');
      if (!cat) continue;
      const texts = [...f.html.matchAll(/<div[^>]*>([^<]*)<\/div>/g)].map((m) => unescape(m[1].trim())).filter(Boolean);
      const count = Number((texts.find((t) => /^[\d,]+$/.test(t)) || '0').replace(/,/g, ''));
      folders.push({ id: cat[1], name: texts.filter((t) => !/^[\d,]+$/.test(t)).pop() || 'Folder ' + cat[1], count });
    }
    return folders;
  },

  async setFavorite({ id, on, folder }) {
    const { gid, token } = parseId(id);
    await page(BASE + '/gallerypopups.php', {
      query: { gid, t: token, act: 'addfav' },
      form: { favcat: on ? folder || host.settings.favoriteFolder || '0' : 'favdel', favnote: '', apply: on ? 'Add to Favorites' : 'Apply Changes', update: '1' },
    });
  },

  async suggest(text) {
    const j = await apiCall({ method: 'tagsuggest', text });
    return Object.values(j.tags || {}).map((/** @type {any} */ t) => ({ tag: t.ns + ':' + t.tn }));
  },

  tests: {
    async 'the front page lists galleries with tags'() {
      /** @type {Hon.Page} */
      const r = await this.search({ text: '', include: [], exclude: [], sort: '', feed: '', minPages: 0, maxPages: 0 }, null);
      if (!r.items.length) throw new Error('nothing listed');
      if (!r.items.some((i) => i.tags?.length)) throw new Error('no tags');
      if (!r.next) throw new Error('no next page');
    },
    async 'a search finds galleries, and a page opens'() {
      /** @type {Hon.Page} */
      const r = await this.search({ text: '', include: ['language:english'], exclude: ['category:misc'], sort: '', feed: '', minPages: 10, maxPages: 0, filters: { minRating: '3' } }, null);
      if (!r.items.length) throw new Error('no results');
      const url = await this.page({ id: r.items[0].id, chapter: null, index: 0, attempt: 0, original: false });
      if (!/^https?:\/\//.test(url)) throw new Error('bad page url ' + url);
    },
  },
};

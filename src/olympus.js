// @ts-check
// Olympus Scanlation (olympusbiblioteca.com, now served from olympusxyz.com), from the JSON its own pages load.

const VERSION = '1.1.1';
const SITE = 'https://olympusxyz.com';
// The site's numeric ids stay put; its slugs change now and then, so items are known by id.
const PER_PAGE = 20;

/** @param {ExtensionHost.Response} r */
async function checked(r) {
  if (r.ok) return r;
  if (r.status === 404) throw host.error('notFound', 'Not on Olympus (removed, or a wrong link).');
  if (r.status === 429) throw host.error('limit', 'Olympus asks to slow down. Try again in a minute.');
  throw host.error('site', 'Olympus answered ' + r.status + '.');
}

/** @param {string} path @param {ExtensionHost.FetchOptions['query']} [query] */
async function api(path, query) {
  const r = await checked(await host.fetch(SITE + '/api/' + path, { query, headers: { Accept: 'application/json' } }));
  return r.json();
}

/** Lowercase, without accents or extra spaces: how names are compared. @param {string} s */
const plain = (s) => String(s || '').normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/\s+/g, ' ').trim().toLowerCase();

/** "Acción " → "acción". @param {string} s */
const tagName = (s) => String(s || '').replace(/\s+/g, ' ').trim().toLowerCase();

/**
 * Every comic on the site, by id: { slug, name, cover }. Kept an hour.
 * @returns {Promise<Record<string, { slug: string, name: string, cover: string }>>}
 */
async function catalog() {
  const cached = await host.cache.get('catalog');
  if (cached) return /** @type {any} */ (cached);
  const d = await api('series/list');
  /** @type {Record<string, { slug: string, name: string, cover: string }>} */
  const out = {};
  for (const s of d.data || []) if (s.type === 'comic') out[String(s.id)] = { slug: s.slug, name: s.name, cover: s.cover || '' };
  await host.cache.set('catalog', out, 3600);
  return out;
}

/** Genres and statuses by lowercase name, as the site's ids; kept a day. @returns {Promise<{ genres: Record<string, number>, statuses: Record<string, number> }>} */
async function vocabulary() {
  const cached = await host.cache.get('vocabulary');
  if (cached) return /** @type {any} */ (cached);
  const d = await api('genres-statuses');
  /** @type {{ genres: Record<string, number>, statuses: Record<string, number> }} */
  const out = { genres: {}, statuses: {} };
  for (const g of d.genres || []) out.genres[tagName(g.name)] = g.id;
  for (const s of d.statuses || []) out.statuses[tagName(s.name)] = s.id;
  await host.cache.set('vocabulary', out, 86400);
  return out;
}

/** Covers come as paths on the site ("/img/240/…"). @param {string | undefined} c */
const cover = (c) => (!c ? undefined : c.startsWith('/') ? SITE + c : c);

/** The same at 1080 px. @param {string | undefined} c */
const large = (c) => (c?.includes('/img/240/') ? cover(c.replace('/img/240/', '/img/1080/')) : undefined);

/** @param {string} slug @param {string | number} id */
const link = (slug, id) => SITE + '/series/comic-' + slug + '#' + id;

/** A listing's entry. @returns {Hon.Item} */
function brief(/** @type {any} */ s) {
  const status = typeof s.status === 'string' ? s.status : s.status?.name;
  return {
    id: String(s.id),
    title: String(s.name || '').trim(),
    thumb: cover(s.cover),
    cover: large(s.cover),
    url: link(s.slug, s.id),
    kind: 'series',
    tags: status ? ['status:' + tagName(status)] : [],
  };
}

/** "190", "12.5", "Extra 3": the number in it. @param {string} name */
function chapterNumber(name) {
  const m = /(\d+(?:\.\d+)?)/.exec(String(name || ''));
  return m ? Number(m[1]) : undefined;
}

/** @param {string} slug @returns {Promise<Hon.Chapter[]>} */
async function chapters(slug) {
  /** @type {any[]} */
  const all = [];
  for (let page = 1; page < 200; page++) {
    const d = await api('series/' + slug + '/chapters', { page, direction: 'desc', type: 'comic' });
    all.push(...(d.data || []));
    if (!d.data?.length || all.length >= (d.meta?.total || 0)) break;
  }
  return all.reverse().map((c) => ({
    id: String(c.id),
    title: /^\d+(\.\d+)?$/.test(String(c.name).trim()) ? '' : String(c.name || '').trim(),
    number: chapterNumber(c.name),
    posted: c.published_at || undefined,
    language: 'es',
    groups: c.team?.name ? [String(c.team.name).trim()] : [],
  }));
}

/** @type {Hon.Extension<number>} */
var extension = {
  manifest: {
    id: 'com.olympusbiblioteca',
    name: 'Olympus Scanlation',
    version: VERSION,
    support: 'https://github.com/mtgims/hon-extensions',
    api: 1,
    description: 'Read and download manhwa, manga and manhua in Spanish from Olympus Scanlation, chapter by chapter',
    icon: '@icon:olympus.png',
    site: SITE + '/',
    languages: ['es'],
    hosts: ['olympusxyz.com', 'olympusbiblioteca.com'],
    // Not documented; kept gentle.
    rateLimits: [{ host: 'olympusxyz.com', requests: 2, seconds: 1 }],
    // Hon's own links carry the id after a #; a link from the site has only the slug, which item() looks up.
    links: [
      { match: '^https?://(?:www\\.)?olympus(?:xyz|biblioteca)\\.com/series/comic-[^/?#]+#(\\d+)$', id: '$1' },
      { match: '^https?://(?:www\\.)?olympus(?:xyz|biblioteca)\\.com/series/comic-([^/?#]+)', id: '$1' },
    ],
    feeds: [
      { key: 'latest', label: 'Latest chapters' },
      { key: 'popular', label: 'Most read' },
      { key: 'monthly', label: 'Most read this month' },
    ],
    capabilities: ['suggest'],
  },

  /** @param {Hon.Query} q @param {number | null} cursor @returns {Promise<Hon.Page<number>>} */
  async search(q, cursor) {
    const page = cursor || 1;
    const feed = { latest: 'new-chapters', popular: 'rankings', monthly: 'rankings' }[q.feed];
    if (feed) {
      const d = await api(feed, { page, period: q.feed === 'latest' ? null : q.feed === 'monthly' ? 'monthly_ranking' : 'total_ranking' });
      const items = (d.data || []).filter((/** @type {any} */ s) => s.type === 'comic').map(brief);
      return { items, next: d.current_page < d.last_page ? page + 1 : null, total: d.total };
    }

    const v = await vocabulary();
    let genre = null, status = null;
    for (const t of q.include) {
      const at = t.indexOf(':'), ns = at < 0 ? 'tag' : t.slice(0, at), name = tagName(at < 0 ? t : t.slice(at + 1));
      if (ns === 'tag' && v.genres[name] && genre == null) genre = v.genres[name];
      else if (ns === 'status' && v.statuses[name] && status == null) status = v.statuses[name];
      else throw host.error('site', 'Olympus searches one genre and one status at a time; it can\'t add "' + t + '".');
    }
    // Hon applies left-out tags through the user's own rules: listings don't carry genres.
    const text = plain(q.text);
    if (text) {
      if (genre != null || status != null) throw host.error('site', 'Olympus can\'t search text together with a genre or status.');
      const all = Object.entries(await catalog())
        .filter(([, s]) => plain(s.name).includes(text))
        .sort(([, a], [, b]) => Number(!plain(a.name).startsWith(text)) - Number(!plain(b.name).startsWith(text)));
      const items = all.slice((page - 1) * PER_PAGE, page * PER_PAGE).map(([id, s]) => brief({ id, ...s }));
      return { items, next: page * PER_PAGE < all.length ? page + 1 : null, total: all.length };
    }
    const d = (await api('series', { page, type: 'comic', genres: genre, status })).data.series;
    return { items: (d.data || []).map(brief), next: d.current_page < d.last_page ? page + 1 : null, total: d.total };
  },

  /** @param {string} id @returns {Promise<Hon.Item>} */
  async item(id) {
    const all = await catalog();
    // A link names the slug; ids are numbers.
    const found = all[id] ? id : Object.keys(all).find((k) => all[k].slug === id);
    if (!found) throw host.error('notFound', 'Not on Olympus (removed, or a wrong link).');
    const slug = all[found].slug;
    const [d, list] = await Promise.all([api('series/' + slug, { type: 'comic' }), chapters(slug)]);
    const s = d.data;
    const tags = (s.genres || []).map((/** @type {any} */ g) => 'tag:' + tagName(g.name));
    if (s.status?.name) tags.push('status:' + tagName(s.status.name));
    if (s.team?.name) tags.push('group:' + tagName(s.team.name));
    if (s.is_mature) tags.push('other:mature');
    return {
      id: found,
      title: String(s.name || '').trim(),
      thumb: cover(s.cover || all[found].cover),
      cover: large(s.cover || all[found].cover),
      url: link(slug, found),
      kind: 'series',
      tags: [...new Set(tags)],
      favorites: s.bookmark_count || undefined,
      posted: s.created_at || undefined,
      description: s.summary || undefined,
      chapters: list,
    };
  },

  /** @param {{ id: string, chapter: string | null }} req @returns {Promise<Hon.Image[]>} */
  async pages(req) {
    if (!req.chapter) throw host.error('site', 'Pick a chapter of this series.');
    // The site sends a chapter's own address on from its id, whatever the slug.
    const r = await checked(await host.fetch(SITE + '/capitulo/' + req.chapter + '/comic-x'));
    const imgs = await r.select('main.strip img', { src: '@src' });
    const urls = imgs.map((i) => String(i.src || '')).filter((s) => /^https?:\/\//.test(s));
    if (!urls.length) throw host.error('site', 'Olympus has no pages for this chapter.');
    return urls;
  },

  /** @param {string} text */
  async suggest(text) {
    const t = plain(text);
    if (!t) return [];
    const v = await vocabulary();
    return [...Object.keys(v.genres).map((g) => 'tag:' + g), ...Object.keys(v.statuses).map((s) => 'status:' + s)]
      .filter((k) => plain(k.slice(k.indexOf(':') + 1)).includes(t))
      .slice(0, 20)
      .map((tag) => ({ tag }));
  },

  tests: {
    async 'latest chapters list series with covers'() {
      /** @type {Hon.Page} */
      const r = await this.search({ text: '', include: [], exclude: [], sort: '', feed: 'latest', minPages: 0, maxPages: 0, filters: {} }, null);
      if (r.items.length < 10) throw new Error('only ' + r.items.length + ' listed');
      if (!r.next) throw new Error('no next page');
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
  },
};

// For the offline tests.
var olympusInternals = { plain, tagName, chapterNumber, cover };

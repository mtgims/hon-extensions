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
    icon: 'data:image/webp;base64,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',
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

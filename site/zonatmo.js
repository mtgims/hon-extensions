// @ts-check
// Zonatmo.to, from the JSON API its pages use. Not the original TuMangaOnline/ZonaTMO, which closed
// in 2026; this site copied its catalog. otakuteca.net is the same site.

const VERSION = '1.0.0';
const SITE = 'https://zonatmo.to';
const API = SITE + '/wp-api/api';
const CDN = 'https://cdn.zonatmo.to/manga/';
const PER_PAGE = 30;
/** [id, name] */
const GENRES = [
  ['2', 'Acción'], ['6198', 'Animación'], ['861', 'Apocalíptico'], ['26', 'Artes Marciales'], ['3', 'Aventura'], ['103', 'Boys Love'],
  ['356', 'Ciberpunk'], ['21', 'Ciencia Ficción'], ['4', 'Comedia'], ['41', 'Crimen'], ['88', 'Demonios'], ['37', 'Deporte'],
  ['15', 'Drama'], ['32', 'Ecchi'], ['1168', 'Extranjero'], ['1027', 'Familia'], ['5', 'Fantasia'], ['22', 'Girls Love'], ['181', 'Gore'],
  ['1109', 'Guerra'], ['183', 'Género Bender'], ['8', 'Harem'], ['81', 'Historia'], ['82', 'Horror'], ['6', 'Magia'], ['144', 'Mecha'],
  ['342', 'Militar'], ['40', 'Misterio'], ['403', 'Musica'], ['219', 'Niños'], ['141', 'Oeste'], ['820', 'Parodia'], ['111', 'Policiaco'],
  ['36', 'Psicológico'], ['147', 'Realidad'], ['27', 'Realidad Virtual'], ['33', 'Recuentos de la vida'], ['60', 'Reencarnación'],
  ['16', 'Romance'], ['99', 'Samurái'], ['7', 'Sobrenatural'], ['116', 'Superpoderes'], ['112', 'Supervivencia'], ['470', 'Telenovela'],
  ['49', 'Thriller'], ['46', 'Tragedia'], ['1464', 'Traps'], ['345', 'Vampiros'], ['23', 'Vida Escolar'],
];
const TYPES = [['14', 'Manga'], ['87', 'Manhwa'], ['31', 'Manhua'], ['207', 'Doujinshi'], ['12312', 'One shot'], ['976', 'OEL'], ['214', 'Novel']];
const STATUSES = [['12', 'ongoing'], ['19', 'finished'], ['174', 'paused'], ['198', 'cancelled']];

/** @param {ExtensionHost.Response} r */
async function checked(r) {
  if (r.ok) return r;
  if (r.status === 404) throw host.error('notFound', 'Not on Zonatmo.to (removed, or a wrong link).');
  if (r.status === 429) throw host.error('limit', 'Zonatmo.to asks to slow down. Try again in a minute.');
  throw host.error('site', 'Zonatmo.to answered ' + r.status + '.');
}

/** @param {string} path @param {ExtensionHost.FetchOptions['query']} [query] */
async function api(path, query) {
  return (await checked(await host.fetch(API + path, { query, headers: { Accept: 'application/json' } }))).json();
}

/** @param {string} s */
const tagName = (s) => String(s || '').replace(/\s+/g, ' ').trim().toLowerCase();

/** @param {string[][]} table @param {any} id */
const nameOf = (table, id) => table.find(([k]) => k === String(id))?.[1];

/** @param {any} m @returns {Hon.Item | null} */
function brief(m) {
  const slug = String(m.slug || '').trim(), title = String(m.title || '').trim();
  if (!slug || !title) return null;
  const tags = [];
  for (const g of m.genres || []) if (nameOf(GENRES, g)) tags.push('tag:' + tagName(String(nameOf(GENRES, g))));
  for (const t of m.types || []) if (nameOf(TYPES, t)) tags.push('type:' + tagName(String(nameOf(TYPES, t))));
  for (const s of m.status || []) if (nameOf(STATUSES, s)) tags.push('status:' + nameOf(STATUSES, s));
  for (const a of m.author || []) if (String(a?.name || '').trim()) tags.push('author:' + tagName(a.name));
  const cover = String(m.cover || '').trim();
  return {
    id: slug,
    title,
    thumb: !cover ? undefined : /^https?:/i.test(cover) ? cover : SITE + '/wp-content/uploads/' + cover.replace(/^\//, ''),
    url: SITE + '/manga/' + slug,
    kind: 'series',
    category: nameOf(TYPES, (m.types || [])[0]),
    tags: [...new Set(tags)],
    posted: m.updated_at ? String(m.updated_at).replace(' ', 'T') : undefined,
  };
}

/** @param {[string, string][] | string[][]} table @param {string} label @param {string} key */
const select = (table, label, key) => ({
  key, type: /** @type {const} */ ('select'), label, default: '',
  options: [{ value: '', label: 'Any' }, ...table.map(([value, name]) => ({ value, label: name.charAt(0).toUpperCase() + name.slice(1) }))],
});

/** @type {Hon.Extension<number>} */
var extension = {
  manifest: {
    id: 'to.zonatmo',
    name: 'Zonatmo.to',
    version: VERSION,
    support: 'https://github.com/mtgims/hon-extensions',
    api: 1,
    description: 'Search, read and download manga, manhwa and manhua in Spanish from zonatmo.to (a copy of the closed TuMangaOnline catalog, not the original site)',
    icon: 'data:image/png;base64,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',
    site: SITE + '/',
    languages: ['es'],
    hosts: ['zonatmo.to'],
    // Not documented; kept gentle.
    rateLimits: [{ host: 'zonatmo.to', requests: 3, seconds: 1 }],
    links: [{ match: '^https?://(?:www\\.)?(?:zonatmo\\.to|otakuteca\\.net)/manga/([^/?#]+)', id: '$1' }],
    sorts: [
      { key: 'post_modified', label: 'Latest update' },
      { key: 'views', label: 'Most viewed' },
    ],
    feeds: [
      { key: 'latest', label: 'Latest updates' },
      { key: 'popular', label: 'Most viewed this month' },
    ],
    filters: [select(TYPES, 'Type', 'type'), select(STATUSES, 'Status', 'status')],
    capabilities: ['suggest'],
  },

  /** @param {Hon.Query} q @param {number | null} cursor @returns {Promise<Hon.Page<number>>} */
  async search(q, cursor) {
    const page = cursor || 1;
    if (q.feed === 'popular') {
      const d = await api('/tops/views/month', { postType: 'any', postsPerPage: 50 });
      return { items: (d.data?.items || []).map(brief).filter(Boolean) };
    }
    /** @type {Record<string, any>} */
    const query = { page, postsPerPage: PER_PAGE };
    const text = q.feed ? '' : q.text.trim();
    if (text) query.search = text;
    else query.orderBy = q.sort || 'post_modified';
    if (!q.feed) {
      if (q.filters?.type) query['type[]'] = q.filters.type;
      if (q.filters?.status) query['status[]'] = q.filters.status;
      const picked = [];
      for (const t of q.include) {
        const at = t.indexOf(':'), ns = at < 0 ? 'tag' : t.slice(0, at), name = tagName(at < 0 ? t : t.slice(at + 1));
        const g = ns === 'tag' || ns === 'genre' ? GENRES.find(([, n]) => tagName(n) === name) : null;
        // Hon applies left-out tags through the user's own rules.
        if (!g) throw host.error('site', 'Zonatmo.to has no genre "' + t + '".');
        picked.push(g[0]);
      }
      // The site lists series with any of the genres asked for, not all of them.
      if (picked.length > 1) throw host.error('site', 'Zonatmo.to searches one genre at a time.');
      if (picked.length) query['genres[]'] = picked[0];
    }
    const d = (await api('/listing/manga', query)).data;
    const items = /** @type {Hon.Item[]} */ ((d?.items || []).map(brief).filter(Boolean));
    return { items, next: d?.pagination?.has_next ? page + 1 : null };
  },

  /** @param {string} id @returns {Promise<Hon.Item>} */
  async item(id) {
    const base = '/single/manga/' + id;
    const [m, first] = await Promise.all([api(base), api(base + '/chapters', { page: 1, postsPerPage: 50, order: 'asc' })]);
    const item = m?.data ? brief(m.data) : null;
    if (!item) throw host.error('notFound', 'Not on Zonatmo.to (removed, or a wrong link).');
    // 25 chapters a page, whatever is asked for.
    const pages = Number(first?.data?.pagination?.total_pages) || 1;
    const rest = [];
    for (let p = 2; p <= pages; p++) rest.push(api(base + '/chapters', { page: p, postsPerPage: 50, order: 'asc' }));
    const all = [first, ...(await Promise.all(rest))].flatMap((r) => r?.data?.items || []);
    /** @type {Map<string, Hon.Chapter>} */
    const chapters = new Map();
    for (const c of all) {
      if (!c?.slug || chapters.has(String(c.id))) continue;
      const number = Number(c.chapter_number);
      const title = String(c.title || '').trim();
      chapters.set(String(c.id), {
        id: c.slug,
        // Most titles only repeat the number, some after the series' name.
        title: /^(.*\s)?cap[ií]tulo\s*[\d.]+$/i.test(title) ? '' : title,
        number: Number.isFinite(number) ? number : undefined,
        posted: c.release_date ? String(c.release_date).replace(' ', 'T') : undefined,
        language: c.language || 'es',
        groups: c.group?.name ? [String(c.group.name).trim()] : [],
      });
    }
    const d = m.data;
    const alts = [d.subtitle, ...(d.alt_titles || []), ...(d.synonyms || []).map((/** @type {any} */ s) => s?.text)]
      .map((x) => String(x || '').trim()).filter((x, i, a) => x && x !== item.title && a.indexOf(x) === i);
    return {
      ...item,
      altTitle: alts[0],
      description: [String(d.overview || '').trim(), alts.length ? 'Also known as: ' + alts.join(' · ') : ''].filter(Boolean).join('\n\n') || undefined,
      chapters: [...chapters.values()].sort((a, b) => (a.number ?? 0) - (b.number ?? 0)),
    };
  },

  /** @param {{ id: string, chapter: string | null }} req @returns {Promise<Hon.Image[]>} */
  async pages(req) {
    if (!req.chapter) throw host.error('site', 'Pick a chapter of this series.');
    const c = (await api('/single/manga/' + req.id + '/' + req.chapter)).data?.chapter;
    if (!c?.jit || !c.images?.length) throw host.error('site', 'Zonatmo.to has no pages for this chapter.');
    return [...c.images]
      .sort((/** @type {any} */ a, /** @type {any} */ b) => a.page_number - b.page_number)
      .map((/** @type {any} */ i) => CDN + c.jit + '/' + i.image_url);
  },

  /** @param {string} text */
  async suggest(text) {
    const t = tagName(text);
    return t ? GENRES.map(([, n]) => tagName(n)).filter((g) => g.includes(t)).map((g) => ({ tag: 'tag:' + g })) : [];
  },

  tests: {
    async 'every page of chapters comes in, in order'() {
      const item = await this.item('solo-leveling');
      const ch = item.chapters || [];
      if (ch.length < 150) throw new Error('only ' + ch.length + ' chapters');
      if ((ch[0].number ?? 1) > (ch[ch.length - 1].number ?? 0)) throw new Error('out of order');
      const pages = await this.pages({ id: item.id, chapter: ch[0].id });
      if (pages.length < 5) throw new Error('only ' + pages.length + ' pages');
    },
    async 'a genre and a type narrow the list'() {
      /** @type {Hon.Page} */
      const r = await this.search({ text: '', include: ['tag:romance'], exclude: [], sort: '', feed: '', minPages: 0, maxPages: 0, filters: { type: '87' } }, null);
      if (r.items.length < 20 || !r.next) throw new Error('only ' + r.items.length + ' listed');
    },
  },
};

// For the offline tests.
var zonatmoInternals = { brief };

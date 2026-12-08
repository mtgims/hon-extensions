// @ts-check
// Lectormanga (lector-mangas.lat), from the JSON API its pages use (api.zerocomics.net).

const VERSION = '1.0.0';
const SITE = 'https://lector-mangas.lat';
const API = 'https://api.zerocomics.net/api';
const GENRES = [
  '+18', 'Accion', 'Adulto', 'Artes Marciales', 'Aventura', 'Boys Love', 'Ciencia ficción', 'Comedia', 'Deporte', 'Drama',
  'Ecchi', 'Familia', 'Fantasía', 'Girls Love', 'Harem', 'Harem Inverso', 'Histórico', 'Horror', 'Josei', 'Maduro', 'Magia',
  'Militar', 'Misterio', 'Psicológico', 'Recuentos de la vida', 'Reencarnación', 'Regresion', 'Romance', 'Seinen', 'Shoujo',
  'Shounen Ai', 'Smut', 'Sobrenatural', 'Supervivencia', 'Tragedia', 'Vida Escolar',
];

/** @param {ExtensionHost.Response} r */
async function checked(r) {
  if (r.ok) return r;
  if (r.status === 404) throw host.error('notFound', 'Not on Lectormanga (removed, or a wrong link).');
  if (r.status === 429) throw host.error('limit', 'Lectormanga asks to slow down. Try again in a minute.');
  throw host.error('site', 'Lectormanga answered ' + r.status + '.');
}

/** @param {string} path @param {ExtensionHost.FetchOptions['query']} [query] */
async function api(path, query) {
  return (await checked(await host.fetch(API + path, { query, headers: { Accept: 'application/json' } }))).json();
}

/** @param {string} s */
const tagName = (s) => String(s || '').replace(/\s+/g, ' ').trim().toLowerCase();

/** @param {any} s @returns {Hon.Item} */
function brief(s) {
  const tags = (s.generos || []).map((/** @type {string} */ g) => 'tag:' + tagName(g));
  if (s.tipo) tags.push('type:' + tagName(s.tipo));
  if (s.estado) tags.push('status:' + tagName(s.estado));
  if (s.grupo?.nombre) tags.push('group:' + tagName(s.grupo.nombre));
  return {
    id: String(s.slug),
    title: String(s.titulo || '').trim(),
    thumb: s.portada || undefined,
    url: SITE + '/comics/' + s.slug,
    kind: 'series',
    category: s.tipo || undefined,
    tags: [...new Set(tags)],
    posted: s.updated_at || undefined,
  };
}

/** @type {Hon.Extension<number>} */
var extension = {
  manifest: {
    id: 'lat.lector-mangas',
    name: 'Lectormanga',
    version: VERSION,
    support: 'https://github.com/mtgims/hon-extensions',
    api: 1,
    description: 'Search, read and download manga, manhwa and comics in Spanish from lector-mangas.lat',
    icon: 'data:image/png;base64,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',
    site: SITE + '/',
    languages: ['es'],
    hosts: ['lector-mangas.lat', 'zerocomics.net'],
    // Mihon's extension keeps to two requests a second.
    rateLimits: [{ host: 'api.zerocomics.net', requests: 2, seconds: 1 }],
    links: [{ match: '^https?://(?:www\\.)?lector-mangas\\.lat/comics/([^/?#]+)', id: '$1' }],
    sorts: [
      { key: '', label: 'Latest update' },
      { key: 'views', label: 'Popular' },
      { key: 'rating', label: 'Rating' },
      { key: 'created_at', label: 'Recently added' },
    ],
    feeds: [
      { key: 'latest', label: 'Latest updates' },
      { key: 'popular', label: 'Popular' },
      { key: 'new', label: 'Recently added' },
    ],
    filters: [
      {
        key: 'type', type: 'select', label: 'Type', default: '',
        options: [{ value: '', label: 'Any' }, { value: 'Manga', label: 'Manga' }, { value: 'Comics', label: 'Comics (manhwa, manhua)' }],
      },
      {
        key: 'status', type: 'select', label: 'Status', default: '',
        options: [{ value: '', label: 'Any' }, { value: 'En emisión', label: 'Ongoing' }, { value: 'Finalizado', label: 'Finished' }],
      },
    ],
    capabilities: ['suggest'],
  },

  /** @param {Hon.Query} q @param {number | null} cursor @returns {Promise<Hon.Page<number>>} */
  async search(q, cursor) {
    const page = cursor || 1;
    /** @type {Record<string, any>} */
    const query = { page };
    if (q.feed) query.sort = /** @type {Record<string, string | null>} */ ({ latest: null, popular: 'views', new: 'created_at' })[q.feed] ?? null;
    else {
      query.q = q.text.trim() || null;
      query.sort = q.sort || null;
      query.tipo = q.filters?.type || null;
      query.estado = q.filters?.status || null;
      /** @type {Record<string, string>} */
      const byName = {};
      for (const g of GENRES) byName[tagName(g)] = g;
      const picked = [];
      for (const t of q.include) {
        const at = t.indexOf(':'), ns = at < 0 ? 'tag' : t.slice(0, at), name = tagName(at < 0 ? t : t.slice(at + 1));
        if ((ns === 'tag' || ns === 'genre') && byName[name]) picked.push(byName[name]);
        else if (ns === 'type' && (name === 'manga' || name === 'comics')) query.tipo = name === 'manga' ? 'Manga' : 'Comics';
        // Hon applies left-out tags through the user's own rules.
        else throw host.error('site', 'Lectormanga can\'t search for "' + t + '".');
      }
      if (picked.length) query['generos[]'] = picked;
    }
    const d = await api('/series', query);
    const items = (d.data || []).filter((/** @type {any} */ s) => s.slug).map(brief);
    // meta is left out when everything fits on one page.
    return { items, next: d.meta && d.meta.current_page < d.meta.last_page ? page + 1 : null };
  },

  /** @param {string} id @returns {Promise<Hon.Item>} */
  async item(id) {
    const s = (await api('/series/' + id)).data;
    if (!s?.slug) throw host.error('notFound', 'Not on Lectormanga (removed, or a wrong link).');
    const alt = String(s.titulo_alternativo || '').trim();
    const group = s.grupo?.nombre ? String(s.grupo.nombre).trim() : '';
    return {
      ...brief(s),
      altTitle: alt || undefined,
      posted: s.publicada_en || undefined,
      description: [String(s.sinopsis || '').trim(), alt ? 'Also known as: ' + alt : ''].filter(Boolean).join('\n\n') || undefined,
      chapters: (s.capitulos || [])
        .map((/** @type {any} */ c) => ({
          id: String(c.id),
          title: String(c.titulo || '').trim(),
          number: Number.isFinite(Number(c.numero)) ? Number(c.numero) : undefined,
          posted: c.publicado_en || undefined,
          language: 'es',
          groups: group ? [group] : [],
        }))
        .reverse(),
    };
  },

  /** @param {{ id: string, chapter: string | null }} req @returns {Promise<Hon.Image[]>} */
  async pages(req) {
    if (!req.chapter) throw host.error('site', 'Pick a chapter of this series.');
    const urls = (await api('/capitulos/' + req.chapter)).data?.paginas || [];
    if (!urls.length) throw host.error('site', 'Lectormanga has no pages for this chapter.');
    return urls;
  },

  /** @param {string} text */
  async suggest(text) {
    const t = tagName(text);
    return t ? GENRES.map(tagName).filter((g) => g.includes(t)).map((g) => ({ tag: 'tag:' + g })) : [];
  },

  tests: {
    async 'genres combine'() {
      /** @type {Hon.Page} */
      const r = await this.search({ text: '', include: ['tag:romance', 'tag:drama'], exclude: [], sort: '', feed: '', minPages: 0, maxPages: 0, filters: {} }, null);
      if (r.items.length < 10 || !r.next) throw new Error('only ' + r.items.length + ' listed');
    },
    async 'a long series opens in reading order'() {
      const item = await this.item('tokyo-ghoul-re');
      const ch = item.chapters || [];
      if (ch.length < 100 || (ch[0].number ?? 1) > (ch[ch.length - 1].number ?? 0)) throw new Error('chapters out of order');
    },
  },
};

// For the offline tests.
var lectormangaInternals = { brief };

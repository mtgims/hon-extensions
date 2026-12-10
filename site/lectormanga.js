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
    icon: 'data:image/webp;base64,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',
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

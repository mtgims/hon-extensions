// @ts-check
// ShadeManga (shademanga.com), from the JSON API its own pages use. Its adult catalog also
// lists one-shots it shows from another site (smhentai); those are galleries here, "o<id>".

const VERSION = '1.1.1';
const SITE = 'https://shademanga.com';
const PER_PAGE = 30;

/** @param {ExtensionHost.Response} r */
async function checked(r) {
  if (r.ok) return r;
  if (r.status === 404) throw host.error('notFound', 'Not on ShadeManga (removed, or a wrong link).');
  if (r.status === 429) throw host.error('limit', 'ShadeManga asks to slow down. Try again in a minute.');
  throw host.error('site', 'ShadeManga answered ' + r.status + '.');
}

/** @param {string} path @param {ExtensionHost.FetchOptions['query']} [query] */
async function api(path, query) {
  return (await checked(await host.fetch(SITE + '/api/series-locales' + path, { query, headers: { Accept: 'application/json' } }))).json();
}

/** @param {string} s */
const tagName = (s) => String(s || '').replace(/\s+/g, ' ').trim().toLowerCase();

/** "Acción, Comedia" → tags. @param {string | null | undefined} s */
const genres = (s) => String(s || '').split(',').map(tagName).filter(Boolean).map((g) => 'tag:' + g);

/** @param {any} s */
function tagsOf(s) {
  const tags = genres(s.generos);
  if (s.tipo) tags.push('type:' + tagName(s.tipo));
  if (s.estado) tags.push('status:' + tagName(s.estado));
  for (const a of String(s.autor || '').split(',')) if (a.trim()) tags.push('author:' + tagName(a));
  if (s.esMayorDeEdad) tags.push('other:adult');
  return [...new Set(tags)];
}

/** A catalog entry: a series of the site's own, or a one-shot from elsewhere. @returns {Hon.Item} */
function brief(/** @type {any} */ s) {
  const external = (s.externo || !s.id) && s.smId;
  const id = external ? 'o' + s.smId : String(s.id);
  return {
    id,
    title: String(s.titulo || '').trim(),
    thumb: s.portadaUrl || undefined,
    url: external ? SITE + '/adultos/manga/o/' + s.smId : SITE + '/serie/local/' + s.id,
    kind: external ? 'gallery' : 'series',
    tags: tagsOf(s),
    posted: s.fechaActualizacion || undefined,
  };
}

/** The adult catalog pages by token; `null` starts it. @param {Record<string, any>} query @param {string | null} token */
async function adult(query, token) {
  const d = await api('/adultos', { ...query, pageSize: PER_PAGE, p: token });
  return { items: (d.items || []).map(brief), next: d.pageTokens?.next || null, total: d.total };
}

/** @type {Hon.Extension<string | number>} */
var extension = {
  manifest: {
    id: 'com.shademanga',
    name: 'ShadeManga',
    version: VERSION,
    support: 'https://github.com/mtgims/hon-extensions',
    api: 1,
    description: 'Search, read and download manga, manhwa and manhua in Spanish from shademanga.com, with its adult catalog and one-shots',
    icon: '@icon:shademanga.png',
    site: SITE + '/',
    languages: ['es'],
    hosts: ['shademanga.com'],
    // Mihon's extension keeps to two requests a second.
    rateLimits: [{ host: 'shademanga.com', requests: 2, seconds: 1 }],
    links: [
      { match: '^https?://(?:www\\.)?shademanga\\.com/serie/local/(\\d+)', id: '$1' },
      { match: '^https?://(?:www\\.)?shademanga\\.com/adultos/manga/o/(\\d+)', id: 'o$1' },
    ],
    feeds: [
      { key: 'latest', label: 'Latest chapters' },
      { key: 'popular', label: 'Popular' },
      { key: 'adultLatest', label: 'Adult: recent' },
      { key: 'adultPopular', label: 'Adult: most read' },
    ],
    filters: [
      {
        key: 'catalog', type: 'select', label: 'Catalog', default: 'all',
        help: 'The adult catalog also has one-shots the site shows from smhentai',
        options: [
          { value: 'all', label: 'Everything in the main catalog' },
          { value: 'noAdult', label: 'Main catalog without adult series' },
          { value: 'adult', label: 'Adult catalog' },
        ],
      },
    ],
    capabilities: ['suggest'],
  },

  /** @param {Hon.Query} q @param {string | number | null} cursor @returns {Promise<Hon.Page<string | number>>} */
  async search(q, cursor) {
    const catalog = String(q.filters?.catalog || 'all');
    // The catalog's own order starts with dozens of series that have no chapters yet; with nothing
    // asked for, recent chapters make a better first page.
    if (q.feed === 'latest' || (!q.feed && !q.text.trim() && !q.include.length && catalog === 'all')) {
      const page = Number(cursor) || 1;
      const d = await api('/capitulos/recientes', { page, pageSize: PER_PAGE });
      /** @type {Map<string, Hon.Item>} */
      const seen = new Map();
      for (const c of d.items || []) {
        const item = brief({ ...c.serie, fechaActualizacion: c.fechaSubida });
        if (!seen.has(item.id)) seen.set(item.id, item);
      }
      return { items: [...seen.values()], next: page < (d.totalPages || 0) ? page + 1 : null };
    }
    if (q.feed === 'popular') {
      const d = await api('/popular');
      /** @type {Map<string, Hon.Item>} */
      const seen = new Map();
      for (const g of d || []) for (const s of g.series || []) if (!seen.has(String(s.id))) seen.set(String(s.id), brief(s));
      return { items: [...seen.values()] };
    }
    if (q.feed === 'adultLatest' || q.feed === 'adultPopular') {
      return adult({ orden: q.feed === 'adultPopular' ? 'vistos' : null }, cursor ? String(cursor) : null);
    }

    const tags = [];
    for (const t of q.include) {
      const at = t.indexOf(':'), ns = at < 0 ? 'tag' : t.slice(0, at), name = (at < 0 ? t : t.slice(at + 1)).trim();
      if (ns === 'tag' || ns === 'genre') tags.push(name);
      // Hon applies left-out tags through the user's own rules.
      else throw host.error('site', 'ShadeManga searches by genre only, not "' + t + '".');
    }
    if (catalog === 'adult') return adult({ q: q.text.trim() || null, generos: tags.length ? tags.join(',') : null }, cursor ? String(cursor) : null);
    const page = Number(cursor) || 1;
    const d = await api('', {
      q: q.text.trim() || null, tags, excludeAdult: catalog === 'noAdult' ? true : null, excludeNoCover: true, pageSize: PER_PAGE, page,
    });
    const list = Array.isArray(d) ? d : d?.items || [];
    return { items: list.map(brief), next: list.length >= PER_PAGE ? page + 1 : null };
  },

  /** @param {string} id @returns {Promise<Hon.Item>} */
  async item(id) {
    if (id.startsWith('o')) {
      const s = await api('/ext/' + id.slice(1));
      if (!s?.smId) throw host.error('notFound', 'Not on ShadeManga (removed, or a wrong link).');
      return {
        ...brief({ ...s, externo: true }),
        description: s.descripcion || undefined,
        pages: s.totalPaginas || undefined,
      };
    }
    const [s, chapters] = await Promise.all([api('/' + id), api('/' + id + '/capitulos', { todos: true })]);
    const alts = String(s.titulosAlternativos || '').split(',').map((x) => x.trim()).filter(Boolean);
    return {
      ...brief(s),
      altTitle: alts[0],
      altTitles: alts,
      category: s.tipo || undefined,
      posted: s.fechaCreacion || undefined,
      description: [s.descripcion || '', alts.length ? 'Also known as: ' + alts.join(' · ') : ''].filter(Boolean).join('\n\n') || undefined,
      chapters: (Array.isArray(chapters) ? chapters : s.capitulos || [])
        .filter((/** @type {any} */ c) => c.visible !== false)
        .sort((/** @type {any} */ a, /** @type {any} */ b) => a.numeroCapitulo - b.numeroCapitulo || (a.orden || 0) - (b.orden || 0))
        .map((/** @type {any} */ c) => ({
          id: String(c.id),
          title: /^cap\.?\s*[\d.]+$/i.test(String(c.titulo || '').trim()) ? '' : String(c.titulo || '').trim(),
          number: c.numeroCapitulo,
          posted: c.fechaSubida || undefined,
          pages: c.totalPaginas || undefined,
          language: 'es',
          groups: c.grupoScan?.nombre ? [String(c.grupoScan.nombre).trim()] : [],
        })),
    };
  },

  /** @param {{ id: string, chapter: string | null }} req @returns {Promise<Hon.Image[]>} */
  async pages(req) {
    const d = req.id.startsWith('o')
      ? await api('/ext/' + req.id.slice(1) + '/paginas')
      : req.chapter ? await api('/' + req.id + '/capitulos/' + req.chapter + '/paginas') : null;
    if (!d) throw host.error('site', 'Pick a chapter of this series.');
    const urls = (d.paginas || []).filter((/** @type {string} */ u) => /^https?:\/\//.test(u));
    if (!urls.length) throw host.error('site', 'ShadeManga has no pages for this.');
    return urls;
  },

  /** @param {string} text */
  async suggest(text) {
    const t = tagName(text);
    if (!t) return [];
    let all = await host.cache.get('tags');
    if (!Array.isArray(all)) {
      all = (await api('/tags')).map((/** @type {string} */ x) => tagName(x));
      await host.cache.set('tags', all, 86400);
    }
    return /** @type {string[]} */ (all).filter((x) => x.includes(t)).slice(0, 20).map((x) => ({ tag: 'tag:' + x }));
  },

  tests: {
    async 'latest chapters list series with covers'() {
      /** @type {Hon.Page} */
      const r = await this.search({ text: '', include: [], exclude: [], sort: '', feed: 'latest', minPages: 0, maxPages: 0, filters: {} }, null);
      if (r.items.length < 5) throw new Error('only ' + r.items.length + ' listed');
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
      if (!pages.length) throw new Error('no pages');
    },
    async 'the adult catalog pages on'() {
      /** @type {Hon.Page} */
      const r = await this.search({ text: '', include: [], exclude: [], sort: '', feed: 'adultLatest', minPages: 0, maxPages: 0, filters: {} }, null);
      if (r.items.length < 10 || !r.next) throw new Error('only ' + r.items.length + ' listed');
    },
  },
};

// For the offline tests.
var shademangaInternals = { brief, tagsOf };

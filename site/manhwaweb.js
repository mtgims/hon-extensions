// @ts-check
// ManhwaWeb (manhwaweb.com), from the JSON API its own pages use (api.manhwaweb.com).

const VERSION = '1.0.0';
const SITE = 'https://manhwaweb.com';
const API = 'https://api.manhwaweb.com';
// Its image hosts refuse requests that don't come from the site.
const REFERER = { Referer: SITE + '/' };
/** The site's genre ids, from its search page. */
const GENRES = /** @type {Record<string, number>} */ ({
  'acción': 3, 'aventura': 29, 'comedia': 18, 'drama': 1, 'recuentos de la vida': 42, 'romance': 2, 'venganza': 5,
  'harem': 6, 'fantasía': 23, 'sobrenatural': 31, 'tragedia': 25, 'psicológico': 43, 'horror': 32, 'thriller': 44,
  'historias cortas': 28, 'ecchi': 30, 'gore': 34, 'girls love': 27, 'boys love': 45, 'reencarnación': 41,
  'sistema de niveles': 37, 'ciencia ficción': 33, 'apocalíptico': 38, 'artes marciales': 39, 'superpoderes': 40,
  'cultivación (cultivo)': 35, 'milf': 8,
});
const GENRE_NAMES = Object.fromEntries(Object.entries(GENRES).map(([k, v]) => [v, k]));
const TYPES = ['manhwa', 'manga', 'manhua'];
const DEMOGRAPHICS = ['seinen', 'shonen', 'josei', 'shojo'];
const STATUSES = [['publicandose', 'publicándose'], ['finalizado', 'finalizado']];

/** @param {ExtensionHost.Response} r */
async function checked(r) {
  if (r.ok) return r;
  if (r.status === 404) throw host.error('notFound', 'Not on ManhwaWeb (removed, or a wrong link).');
  if (r.status === 429) throw host.error('limit', 'ManhwaWeb asks to slow down. Try again in a minute.');
  throw host.error('site', 'ManhwaWeb answered ' + r.status + '.');
}

/** @param {string} path @param {ExtensionHost.FetchOptions['query']} [query] */
async function api(path, query) {
  const r = await host.fetch(API + path, { query, headers: { Accept: 'application/json', Origin: SITE, ...REFERER } });
  return (await checked(r)).json();
}

/** @param {string | undefined} url @returns {Hon.Image | undefined} */
const image = (url) => (url && /^https?:\/\//.test(url) ? { url, headers: REFERER } : undefined);

/** Lowercase, without extra spaces. @param {string} s */
const tagName = (s) => String(s || '').replace(/\s+/g, ' ').trim().toLowerCase();

/** @param {any} s */
function tagsOf(s) {
  /** @type {string[]} */
  const tags = [];
  for (const c of s._categoris || []) {
    // Listings give ids; a series page gives { id: name }.
    if (typeof c === 'object' && c) for (const n of Object.values(c)) tags.push('tag:' + tagName(String(n)));
    else if (GENRE_NAMES[c]) tags.push('tag:' + GENRE_NAMES[c]);
  }
  if (s._tipo) tags.push('type:' + tagName(s._tipo));
  if (s._demografi) tags.push('demographic:' + tagName(s._demografi));
  const status = STATUSES.find(([v]) => v === s._status);
  if (status) tags.push('status:' + status[1]);
  if (s._erotico === 'si') tags.push('other:erotic');
  for (const a of s.autor || []) if (a?.name) tags.push('author:' + tagName(a.name));
  for (const a of s.artista || []) if (a?.name) tags.push('artist:' + tagName(a.name));
  return [...new Set(tags)];
}

/** A series id from a site link ("/manhwa/ID" or "/manga/ID"). @param {string} link */
const idOf = (link) => String(link || '').replace(/\/+$/, '').split('/').pop() || '';

/** @param {string} id */
const seriesUrl = (id) => SITE + '/manhwa/' + id;

/** A search result. @returns {Hon.Item} */
function brief(/** @type {any} */ s) {
  const id = s.real_id || s._id;
  return {
    id,
    title: String(s.the_real_name || s.name_esp || '').trim(),
    thumb: image(s._imagen),
    url: seriesUrl(id),
    kind: 'series',
    category: s._tipo ? s._tipo[0].toUpperCase() + s._tipo.slice(1) : undefined,
    tags: tagsOf(s),
  };
}

/** Lists that put the same series in several groups, merged and sorted. @param {any[]} list @param {(x: any) => number} by */
function merged(list, by) {
  /** @type {Map<string, any>} */
  const seen = new Map();
  for (const x of list.sort((a, b) => by(b) - by(a))) {
    const id = idOf(x.id_rel || x.link || x.real_id || '');
    if (id && !seen.has(id)) seen.set(id, x);
  }
  return [...seen.entries()];
}

/** @type {Hon.Extension<number>} */
var extension = {
  manifest: {
    id: 'com.manhwaweb',
    name: 'ManhwaWeb',
    version: VERSION,
    support: 'https://github.com/mtgims/hon-extensions',
    api: 1,
    description: 'Read and download manhwa, manga and manhua in Spanish from manhwaweb.com, with every group\'s version of each chapter',
    icon: 'data:image/png;base64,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',
    site: SITE + '/',
    languages: ['es'],
    hosts: ['manhwaweb.com'],
    // Not documented; kept gentle.
    rateLimits: [{ host: 'manhwaweb.com', requests: 2, seconds: 1 }],
    links: [{ match: '^https?://(?:www\\.)?manhwaweb\\.com/(?:manhwa|manga)/([^/?#]+)', id: '$1' }],
    sorts: [
      { key: 'alfabetico', label: 'Title' },
      { key: 'creacion', label: 'Recently added' },
      { key: 'num_chapter', label: 'Chapters' },
    ],
    feeds: [
      { key: 'latest', label: 'Latest chapters' },
      { key: 'popular', label: 'Popular' },
      { key: 'new', label: 'Recently added' },
    ],
    filters: [
      {
        key: 'type', type: 'select', label: 'Type', default: '',
        options: [{ value: '', label: 'Any' }, ...TYPES.map((t) => ({ value: t, label: t[0].toUpperCase() + t.slice(1) }))],
      },
      {
        key: 'demographic', type: 'select', label: 'Demographic', default: '',
        options: [{ value: '', label: 'Any' }, ...DEMOGRAPHICS.map((t) => ({ value: t, label: t[0].toUpperCase() + t.slice(1) }))],
      },
      {
        key: 'status', type: 'select', label: 'Status', default: '',
        options: [{ value: '', label: 'Any' }, { value: 'publicandose', label: 'Ongoing' }, { value: 'finalizado', label: 'Finished' }],
      },
      {
        key: 'erotic', type: 'select', label: 'Erotic', default: '',
        options: [{ value: '', label: 'Any' }, { value: 'si', label: 'Only erotic' }, { value: 'no', label: 'No erotic' }],
      },
      { key: 'ascending', type: 'toggle', label: 'Ascending order', default: false },
    ],
    capabilities: ['suggest'],
  },

  /** @param {Hon.Query} q @param {number | null} cursor @returns {Promise<Hon.Page<number>>} */
  async search(q, cursor) {
    if (q.feed === 'latest') {
      const d = (await api('/latest/new-manhwa')).manhwas || {};
      const all = merged([...(d.manhwas_esp || []), ...(d._manhwas || []), ...(d.manhwas_raw || [])], (x) => x.create || 0);
      return {
        items: all.map(([id, x]) => ({
          id, title: String(x.name_manhwa || '').trim(), thumb: image(x.img), url: seriesUrl(id), kind: /** @type {const} */ ('series'),
          posted: x.create || undefined, tags: tagsOf(x),
        })),
      };
    }
    if (q.feed === 'popular' || q.feed === 'new') {
      const d = await api('/manhwa/nuevos');
      if (q.feed === 'new') {
        const all = merged([...(d.utimos_mangas_creados || []), ...(d.utimos_mangas_creados_18 || [])],
          (x) => Number(/_(\d{13})$/.exec(x.real_id || '')?.[1] || 0));
        return { items: all.map(([, x]) => brief(x)) };
      }
      const top = d.top || {};
      const all = merged([...(top.manhwas_esp || []), ...(top._manhwas || []), ...(top.manhwas_raw || []), ...(top.manhwas_ || [])], (x) => x.numero || 0);
      return {
        items: all.map(([id, x]) => ({
          id, title: String(x.name || '').trim(), thumb: image(x.imagen), url: seriesUrl(id), kind: /** @type {const} */ ('series'),
          tags: tagsOf(x),
        })),
      };
    }

    const page = cursor || 0;
    const f = q.filters || {};
    let type = String(f.type || ''), demographic = String(f.demographic || ''), status = String(f.status || ''), erotic = String(f.erotic || '');
    /** @type {number[]} */
    const genres = [];
    for (const t of q.include) {
      const at = t.indexOf(':'), ns = at < 0 ? 'tag' : t.slice(0, at), name = tagName(at < 0 ? t : t.slice(at + 1));
      if ((ns === 'tag' || ns === 'genre') && GENRES[name]) genres.push(GENRES[name]);
      else if (ns === 'type' && TYPES.includes(name)) type = name;
      else if (ns === 'demographic' && DEMOGRAPHICS.includes(name)) demographic = name;
      else if (ns === 'status' && STATUSES.some(([, n]) => n === name)) status = STATUSES.find(([, n]) => n === name)?.[0] || '';
      else if (ns === 'other' && name === 'erotic') erotic = 'si';
      else throw host.error('site', 'ManhwaWeb can\'t search for "' + t + '".');
    }
    // The site can only leave out erotic series; Hon applies other left-out tags through the user's own rules.
    if (q.exclude.some((t) => tagName(t) === 'other:erotic')) erotic = 'no';
    const d = await api('/manhwa/library', {
      buscar: q.text.trim(), estado: status, tipo: type, erotico: erotic, demografia: demographic,
      order_item: q.sort || 'alfabetico', order_dir: f.ascending ? 'asc' : 'desc', page, generes: genres.join('a'),
    });
    return { items: (d.data || []).map(brief), next: d.next ? page + 1 : null };
  },

  /** @param {string} id @returns {Promise<Hon.Item>} */
  async item(id) {
    const s = await api('/manhwa/see/' + encodeURIComponent(id));
    if (!s || !s._id) throw host.error('notFound', 'Not on ManhwaWeb (removed, or a wrong link).');
    const realId = s.real_id || id;
    /** @type {Hon.Chapter[]} */
    const list = [];
    for (const c of [...(s.chapters || [])].sort((a, b) => a.chapter - b.chapter)) {
      for (const v of c.versions || [{ link: c.link, create: c.create, joint: [] }]) {
        // Chapters not out yet have no date.
        if (!v.create || !v.link) continue;
        const groups = (v.joint || []).map((/** @type {any} */ j) => String(j.name || '').trim()).filter(Boolean);
        list.push({
          id: idOf(String(v.link).replace(s._id, realId)),
          title: '',
          number: Number(c.chapter),
          posted: v.create,
          language: 'es',
          groups: groups.length ? groups : ['ManhwaWeb'],
        });
      }
    }
    const others = [...new Set([s._name, s.name_raw, ...(s.others_name || [])].map((x) => String(x || '').trim()).filter(Boolean))];
    return {
      id: realId,
      title: String(s.the_real_name || s.name_esp || '').trim(),
      altTitle: others[0],
      thumb: image(s._imagen),
      url: seriesUrl(realId),
      kind: 'series',
      category: s._tipo ? s._tipo[0].toUpperCase() + s._tipo.slice(1) : undefined,
      tags: tagsOf(s),
      favorites: s.popularidad || undefined,
      posted: s._creation || undefined,
      description: [s._sinopsis || '', others.length ? 'Also known as: ' + others.join(' · ') : ''].filter(Boolean).join('\n\n') || undefined,
      chapters: list,
    };
  },

  /** @param {{ id: string, chapter: string | null }} req @returns {Promise<Hon.Image[]>} */
  async pages(req) {
    if (!req.chapter) throw host.error('site', 'Pick a chapter of this series.');
    const d = await api('/chapters/see_new/' + encodeURIComponent(req.chapter));
    const urls = (d.img || []).map((/** @type {string} */ u) => image(u)).filter(Boolean);
    if (!urls.length) throw host.error('site', 'ManhwaWeb has no pages for this chapter.');
    return urls;
  },

  /** @param {string} text */
  async suggest(text) {
    const t = tagName(text);
    if (!t) return [];
    return [
      ...Object.keys(GENRES).map((g) => 'tag:' + g), ...TYPES.map((x) => 'type:' + x), ...DEMOGRAPHICS.map((x) => 'demographic:' + x),
      ...STATUSES.map(([, x]) => 'status:' + x), 'other:erotic',
    ].filter((k) => k.slice(k.indexOf(':') + 1).includes(t)).slice(0, 20).map((tag) => ({ tag }));
  },

  tests: {
    async 'latest chapters list series with covers'() {
      /** @type {Hon.Page} */
      const r = await this.search({ text: '', include: [], exclude: [], sort: '', feed: 'latest', minPages: 0, maxPages: 0, filters: {} }, null);
      if (r.items.length < 20) throw new Error('only ' + r.items.length + ' listed');
    },
    async 'a series opens with chapters, and a chapter has pages'() {
      /** @type {Hon.Page} */
      const r = await this.search({ text: 'solo leveling', include: [], exclude: [], sort: '', feed: '', minPages: 0, maxPages: 0, filters: {} }, null);
      const item = await this.item(r.items[0].id);
      if (!item.chapters?.length) throw new Error('no chapters');
      const pages = await this.pages({ id: item.id, chapter: item.chapters[0].id });
      if (!pages.length) throw new Error('no pages');
    },
  },
};

// For the offline tests.
var manhwawebInternals = { tagsOf, idOf, merged };

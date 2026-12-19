// @ts-check
// ManhwaWeb (manhwaweb.com), from the JSON API its own pages use (api.manhwaweb.com).

const VERSION = '1.1.0';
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
    icon: 'data:image/webp;base64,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',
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
      altTitles: others,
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

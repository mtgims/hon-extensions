// @ts-check
// LeerCapitulo (leercapitulo.co), from its HTML pages.

const VERSION = '1.1.0';
const SITE = 'https://www.leercapitulo.co';
/** The site's search options: [value, name]. */
const GENRES = [
  ['action', 'Action'], ['adventure', 'Adventure'], ['boys-love', "Boys' Love"], ['comedy', 'Comedy'], ['crime', 'Crime'],
  ['drama', 'Drama'], ['fantasy', 'Fantasy'], ['girls-love', "Girls' Love"], ['historical', 'Historical'], ['horror', 'Horror'],
  ['isekai', 'Isekai'], ['magical-girls', 'Magical Girls'], ['mecha', 'Mecha'], ['medical', 'Medical'], ['mystery', 'Mystery'],
  ['philosophical', 'Philosophical'], ['psychological', 'Psychological'], ['romance', 'Romance'], ['sci-fi', 'Sci-Fi'],
  ['slice-of-life', 'Slice of Life'], ['sports', 'Sports'], ['superhero', 'Superhero'], ['thriller', 'Thriller'],
  ['tragedy', 'Tragedy'], ['wuxia', 'Wuxia'], ['seinen', 'Seinen'], ['shounen', 'Shounen'], ['ecchi', 'Ecchi'],
  ['shoujo', 'Shoujo'], ['mature', 'Mature'], ['adult', 'Adult'], ['shounen-ai', 'Shounen Ai'], ['gender-bender', 'Gender Bender'],
  ['shotacon', 'Shotacon'], ['josei', 'Josei'], ['yaoi', 'Yaoi'], ['smut', 'Smut'], ['ciberpunk', 'Ciberpunk'],
  ['vida-escolar', 'Vida Escolar'], ['realidad-virtual', 'Realidad Virtual'], ['fantasia', 'Fantasia'], ['comedia', 'Comedia'],
  ['recuentos-de-la-vida', 'Recuentos de la vida'], ['yuri', 'Yuri'], ['sobrenatural', 'Sobrenatural'], ['magia', 'Magia'],
  ['tragedia', 'Tragedia'], ['historia', 'Historia'], ['guerra', 'Guerra'], ['misterio', 'Misterio'], ['policiaco', 'Policiaco'],
  ['artes-marciales', 'Artes Marciales'], ['gore', 'Gore'], ['superpoderes', 'Superpoderes'], ['familia', 'Familia'],
  ['aventura', 'Aventura'], ['supervivencia', 'Supervivencia'], ['demonios', 'Demonios'], ['realidad', 'Realidad'],
  ['telenovela', 'Telenovela'], ['crimen', 'Crimen'], ['parodia', 'Parodia'], ['deporte', 'Deporte'], ['traps', 'Traps'],
  ['militar', 'Militar'], ['musica', 'Musica'], ['vampiros', 'Vampiros'], ['extranjero', 'Extranjero'], ['oeste', 'Oeste'],
  ['shoujo-ai', 'Shoujo Ai'], ['doujinshi', 'Doujinshi'], ['psicologico', 'Psicológico'], ['accion', 'Acción'],
  ['ciencia-ficcion', 'Ciencia Ficción'], ['genero-bender', 'Género Bender'], ['apocaliptico', 'Apocalíptico'],
  ['reencarnacion', 'Reencarnación'], ['ninos', 'Niños'], ['lolicon', 'Lolicon'], ['hentai', 'Hentai'], ['animacion', 'Animación'],
];
const THEMES = [
  ['aliens', 'Aliens'], ['animals', 'Animals'], ['cooking', 'Cooking'], ['cross-dressing', 'Cross-dressing'],
  ['delinquents', 'Delinquents'], ['demons', 'Demons'], ['genderswap', 'Genderswap'], ['ghosts', 'Ghosts'], ['gyaru', 'Gyaru'],
  ['harem', 'Harem'], ['incest', 'Incest'], ['loli', 'Loli'], ['mafia', 'Mafia'], ['magic', 'Magic'], ['martial-arts', 'Martial Arts'],
  ['military', 'Military'], ['monster-girls', 'Monster Girls'], ['monsters', 'Monsters'], ['music', 'Music'], ['ninja', 'Ninja'],
  ['office-workers', 'Office Workers'], ['police', 'Police'], ['post-apocalyptic', 'Post-Apocalyptic'],
  ['reincarnation', 'Reincarnation'], ['reverse-harem', 'Reverse Harem'], ['samurai', 'Samurai'], ['school-life', 'School Life'],
  ['shota', 'Shota'], ['supernatural', 'Supernatural'], ['survival', 'Survival'], ['time-travel', 'Time Travel'],
  ['traditional-games', 'Traditional Games'], ['vampires', 'Vampires'], ['video-games', 'Video Games'],
  ['villainess', 'Villainess'], ['virtual-reality', 'Virtual Reality'], ['zombies', 'Zombies'],
];
const TYPES = ['manga', 'manhwa', 'manhua', 'comic'];
const STATUSES = ['completed', 'ongoing', 'paused', 'cancelled'];

/** @param {ExtensionHost.Response} r */
async function checked(r) {
  if (r.ok) return r;
  if (r.status === 404) throw host.error('notFound', 'Not on LeerCapitulo (removed, or a wrong link).');
  if (r.status === 429) throw host.error('limit', 'LeerCapitulo asks to slow down. Try again in a minute.');
  throw host.error('site', 'LeerCapitulo answered ' + r.status + '.');
}

/** @param {string} path @param {ExtensionHost.FetchOptions['query']} [query] */
async function get(path, query) {
  return checked(await host.fetch(SITE + path, { query }));
}

/** @param {string | null | undefined} src */
function absolute(src) {
  const s = String(src || '').trim();
  if (!s) return undefined;
  if (/^https?:\/\//.test(s)) return s;
  return s.startsWith('//') ? 'https:' + s : SITE + (s.startsWith('/') ? '' : '/') + s;
}

/** The series id from a link (/manga/ID/slug/ or /leer/ID/slug/N/). @param {string | null | undefined} href */
const idOf = (href) => /\/(?:manga|leer)\/([0-9a-z]+)\//i.exec(String(href || ''))?.[1] || '';

/** @param {string} s */
const tagName = (s) => String(s || '').replace(/\s+/g, ' ').trim().toLowerCase();

/** @param {string} name @param {string[][]} list */
const valueOf = (name, list) => list.find(([v, n]) => tagName(n) === name || v === name)?.[0];

/** Cards on a listing. @param {ExtensionHost.Response} r @param {string} card @param {string} name @returns {Promise<Hon.Item[]>} */
async function cards(r, card, name) {
  const rows = await r.select(card, { href: name + '@href', title: name, img: 'img@src', badge: '.lc-card-badge', status: 'span.lc-muted' });
  /** @type {Set<string>} */
  const seen = new Set();
  return rows.flatMap((row) => {
    const id = idOf(row.href);
    if (!id || seen.has(id)) return [];
    seen.add(id);
    const tags = [];
    if (row.badge) tags.push('type:' + tagName(row.badge));
    if (row.status) tags.push('status:' + tagName(row.status));
    return [{
      id,
      title: String(row.title || '').trim(),
      thumb: absolute(row.img),
      url: absolute(row.href),
      kind: /** @type {const} */ ('series'),
      category: row.badge || undefined,
      tags,
    }];
  });
}

/** "Capitulo 183.5" → 183.5. @param {string} s */
function chapterNumber(s) {
  const m = /(\d+(?:\.\d+)?)/.exec(String(s || ''));
  return m ? Number(m[1]) : undefined;
}

/** @type {Hon.Extension<number>} */
var extension = {
  manifest: {
    id: 'co.leercapitulo',
    name: 'LeerCapitulo',
    version: VERSION,
    support: 'https://github.com/mtgims/hon-extensions',
    api: 1,
    description: 'Search, read and download manga, manhwa and manhua in Spanish from leercapitulo.co, chapter by chapter',
    site: SITE + '/',
    languages: ['es'],
    hosts: ['leercapitulo.co'],
    // Not documented; Mihon's extension keeps to one request every 3 seconds.
    rateLimits: [{ host: 'leercapitulo.co', requests: 1, seconds: 3 }],
    links: [{ match: '^https?://(?:www\\.)?leercapitulo\\.co/(?:manga|leer)/([0-9a-z]+)/', id: '$1' }],
    sorts: [{ key: 'az', label: 'Title, A–Z' }, { key: 'za', label: 'Title, Z–A' }],
    feeds: [
      { key: 'latest', label: 'Latest chapters' },
      { key: 'popular', label: 'Popular' },
    ],
    filters: [
      {
        key: 'type', type: 'select', label: 'Type', default: '',
        options: [{ value: '', label: 'Any' }, ...TYPES.map((t) => ({ value: t, label: t[0].toUpperCase() + t.slice(1) }))],
      },
      {
        key: 'status', type: 'select', label: 'Status', default: '',
        options: [{ value: '', label: 'Any' }, ...STATUSES.map((t) => ({ value: t, label: t[0].toUpperCase() + t.slice(1) }))],
      },
    ],
    capabilities: ['suggest'],
  },

  /** @param {Hon.Query} q @param {number | null} cursor @returns {Promise<Hon.Page<number>>} */
  async search(q, cursor) {
    if (q.feed === 'latest' || q.feed === 'popular') {
      const r = await get('/');
      const items = q.feed === 'latest'
        ? await cards(r, 'article.lc-release', 'a.lc-release-title')
        : await cards(r, '.lc-slide', 'a.lc-slide-name');
      return { items };
    }
    const page = cursor || 1;
    const f = q.filters || {};
    let type = String(f.type || ''), status = String(f.status || ''), genre = '', theme = '';
    for (const t of q.include) {
      const at = t.indexOf(':'), ns = at < 0 ? 'tag' : t.slice(0, at), name = tagName(at < 0 ? t : t.slice(at + 1));
      const g = (ns === 'tag' || ns === 'genre') && valueOf(name, GENRES), th = ns === 'theme' && valueOf(name, THEMES);
      if (g && !genre) genre = g;
      else if (th && !theme) theme = th;
      else if (ns === 'type' && TYPES.includes(name)) type = name;
      else if (ns === 'status' && STATUSES.includes(name)) status = name;
      // Hon applies left-out tags through the user's own rules.
      else throw host.error('site', 'LeerCapitulo searches one genre and one theme at a time; it can\'t add "' + t + '".');
    }
    const r = await get('/manga/', {
      q: q.text.trim() || null, genre: genre || null, theme: theme || null, type: type || null, status: status || null,
      sort: q.sort || null, page: page > 1 ? page : null,
    });
    const items = await cards(r, 'article.lc-card', 'a.lc-card-name');
    const more = (await r.select('a.page-link[rel="next"]')).length > 0;
    return { items, next: more ? page + 1 : null };
  },

  /** @param {string} id @returns {Promise<Hon.Item>} */
  async item(id) {
    // Any slug after the id leads to the series' own address.
    const r = await get('/manga/' + id + '/x/');
    const [d] = await r.select('main', {
      title: 'h1', alt: 'h1 + p.lc-muted', cover: '.lc-cover-lg img@src', description: '#sinopsis p:not(.lc-muted)',
      genres: ['a.badge[href*="genre="]'], themes: ['a.badge[href*="theme="]'],
    });
    if (!d?.title) throw host.error('site', 'LeerCapitulo changed its series page; this extension needs an update.');
    const facts = await r.select('.lc-facts li', { k: '.k', a: 'a', v: 'span:not(.k)' });
    /** @param {string} k */
    const fact = (k) => { const f = facts.find((x) => x.k === k); return String(f?.a || f?.v || '').trim(); };
    const tags = [
      ...d.genres.map((g) => 'tag:' + tagName(g)), ...d.themes.map((t) => 'theme:' + tagName(t)),
    ];
    if (fact('Estado')) tags.push('status:' + tagName(fact('Estado')));
    if (fact('Tipo')) tags.push('type:' + tagName(fact('Tipo')));
    for (const a of fact('Autor').split(',')) if (a.trim()) tags.push('author:' + tagName(a));
    for (const a of fact('Dibujo').split(',')) if (a.trim()) tags.push('artist:' + tagName(a));
    const alts = String(d.alt || '').split(' · ').map((x) => x.trim()).filter((x) => x && x !== d.title);
    const rows = await r.select('a.lc-chapter-row', { href: '@href', name: '.n', date: '.d' });
    /** @type {Hon.Chapter[]} */
    const chapters = rows.flatMap((row) => {
      const n = /\/leer\/[0-9a-z]+\/[^/]+\/([^/]+)\/?$/i.exec(String(row.href || ''))?.[1];
      return n ? [{
        id: n, title: '', number: chapterNumber(row.name || n), posted: row.date || undefined, language: 'es',
      }] : [];
    }).reverse();
    return {
      id,
      title: d.title.trim(),
      altTitle: alts[0],
      altTitles: alts,
      thumb: absolute(d.cover),
      url: r.url,
      kind: 'series',
      category: fact('Tipo') || undefined,
      tags: [...new Set(tags)],
      description: [d.description?.trim() || '', alts.length ? 'Also known as: ' + alts.join(' · ') : ''].filter(Boolean).join('\n\n') || undefined,
      chapters,
    };
  },

  /** @param {{ id: string, chapter: string | null }} req @returns {Promise<Hon.Image[]>} */
  async pages(req) {
    if (!req.chapter) throw host.error('site', 'Pick a chapter of this series.');
    const r = await get('/leer/' + req.id + '/x/' + req.chapter + '/');
    const imgs = await r.select('#lcPages img[data-src]', { src: '@data-src' });
    const urls = imgs.map((i) => absolute(i.src) || '').filter((s) => /^https?:\/\//.test(s));
    if (!urls.length) throw host.error('site', 'LeerCapitulo has no pages for this chapter.');
    return urls;
  },

  /** @param {string} text */
  async suggest(text) {
    const t = tagName(text);
    if (!t) return [];
    return [
      ...GENRES.map(([, n]) => 'tag:' + tagName(n)), ...THEMES.map(([, n]) => 'theme:' + tagName(n)),
      ...TYPES.map((x) => 'type:' + x), ...STATUSES.map((x) => 'status:' + x),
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
      const r = await this.search({ text: 'blue lock', include: [], exclude: [], sort: '', feed: '', minPages: 0, maxPages: 0, filters: {} }, null);
      const item = await this.item(r.items[0].id);
      if (!item.chapters?.length) throw new Error('no chapters');
      const pages = await this.pages({ id: item.id, chapter: item.chapters[0].id });
      if (!pages.length) throw new Error('no pages');
    },
  },
};

// For the offline tests.
var leercapituloInternals = { idOf, chapterNumber, valueOf };

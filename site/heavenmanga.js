// @ts-check
// HeavenManga (heavenmanga.com), from its HTML pages and the chapter table its pages load.

const VERSION = '1.0.1';
const SITE = 'https://heavenmanga.com';
/** The site's genre pages: [slug, name]. Types (Manga, Manhwa…) are genres there too. */
const GENRES = [
  ['accion', 'Accion'], ['adulto', 'Adulto'], ['amateur', 'Amateur'], ['animacion', 'Animación'], ['apocaliptico', 'Apocaliptico'],
  ['artes-marciales', 'Artes Marciales'], ['aventura', 'Aventura'], ['bakunyuu', 'Bakunyuu'], ['boys-love', 'Boys Love'],
  ['ciencia-ficcion', 'Ciencia Ficcion'], ['comedia', 'Comedia'], ['crimen', 'Crimen'], ['demonios', 'Demonios'], ['deporte', 'Deporte'],
  ['drama', 'Drama'], ['ecchi', 'Ecchi'], ['familia', 'Familia'], ['fantasia', 'Fantasia'], ['gender-bender', 'Gender Bender'],
  ['genero-bender', 'Género Bender'], ['girls-love', 'Girls Love'], ['gore', 'Gore'], ['guerra', 'Guerra'], ['harem', 'Harem'],
  ['harem-inverso', 'Harem Inverso'], ['hentai', 'Hentai'], ['historia', 'Historia'], ['historico', 'Historico'], ['horror', 'Horror'],
  ['humor', 'Humor'], ['josei', 'Josei'], ['light', 'Light'], ['loli', 'Loli'], ['lucha-libre', 'Lucha Libre'], ['magia', 'Magia'],
  ['manga', 'Manga'], ['manhua', 'Manhua'], ['manhwa', 'Manhwa'], ['matrimonio', 'Matrimonio'], ['mature', 'Mature'], ['mecha', 'Mecha'],
  ['militar', 'Militar'], ['misterio', 'Misterio'], ['moderno', 'Moderno'], ['musica', 'Musica'], ['mutantes', 'Mutantes'],
  ['netorare', 'Netorare'], ['oneshot', 'OneShot'], ['parodia', 'Parodia'], ['psicologico', 'Psicologico'], ['realidad', 'Realidad'],
  ['recuentos-de-la-vida', 'Recuentos de la vida'], ['reencarnacion', 'Reencarnación'], ['regresion', 'Regresion'], ['romance', 'Romance'],
  ['samurai', 'Samurái'], ['school-life', 'School Life'], ['seinen', 'Seinen'], ['shojo', 'Shojo'], ['shonen', 'Shonen'],
  ['shoujo', 'Shoujo'], ['shounen', 'Shounen'], ['sistema', 'Sistema'], ['slice-of-life', 'Slice of Life'], ['smut', 'Smut'],
  ['sobrenatural', 'Sobrenatural'], ['super-poderes', 'Super Poderes'], ['superheroes', 'SuperHeroes'], ['supernatural', 'Supernatural'],
  ['superpoderes', 'Superpoderes'], ['supervivencia', 'Supervivencia'], ['suspenso', 'Suspenso'], ['thriller', 'Thriller'],
  ['torneo', 'Torneo'], ['tragedia', 'Tragedia'], ['transexual', 'Transexual'], ['transmigracion', 'Transmigración'],
  ['vampiros', 'Vampiros'], ['venganza', 'Venganza'], ['vida-cotidiana', 'Vida Cotidiana'], ['vida-de-escuela', 'Vida de Escuela'],
  ['vida-pasadas', 'Vida Pasadas'], ['violencia', 'Violencia'], ['webtoon', 'Webtoon'], ['yaoi', 'Yaoi'], ['yuri', 'Yuri'],
  ['zombies', 'Zombies'],
];

/** @param {ExtensionHost.Response} r */
async function checked(r) {
  if (r.ok) return r;
  if (r.status === 404) throw host.error('notFound', 'Not on HeavenManga (removed, or a wrong link).');
  if (r.status === 429) throw host.error('limit', 'HeavenManga asks to slow down. Try again in a minute.');
  throw host.error('site', 'HeavenManga answered ' + r.status + '.');
}

/** @param {string} path @param {ExtensionHost.FetchOptions['query']} [query] @param {Record<string, string>} [headers] */
async function get(path, query, headers) {
  return checked(await host.fetch(SITE + path, { query, headers }));
}

// Where the site's uploads keep their images, as far as seen.
const IMAGE_HOSTS = ['calameoassets.com', 'ibb.co', 'rinconandropple.com', 'googleusercontent.com', 'imgbox.com', 'imageshack.com'];

/** @param {string} url */
const hostOf = (url) => /^https?:\/\/([^/:?#]+)/.exec(url)?.[1]?.toLowerCase() || '';

/** @param {string} s */
const tagName = (s) => String(s || '').replace(/\s+/g, ' ').trim().toLowerCase();

/** @param {string | null | undefined} href */
const slugOf = (href) => /\/manga\/(?!ver\/)([^/?#]+)/.exec(String(href || ''))?.[1];

/** @param {string} slug */
const coverOf = (slug) => SITE + '/uploads/manga/' + slug + '/cover/cover_250x350.jpg';

/** The cover grids of /top, /genero and /letra. @param {string} path @param {number} page @param {Record<string, any>} [query] */
async function grid(path, page, query) {
  const r = await get(path, { ...query, pages: page > 1 ? page : null });
  const rows = await r.select('div.page-item-detail', { href: 'a@href', title: 'div.manga-name', img: 'img@src', type: '.book-type' });
  /** @type {Hon.Item[]} */
  const items = [];
  for (const row of rows) {
    const slug = slugOf(row.href);
    if (!slug) continue;
    items.push({
      id: slug, title: String(row.title || '').trim(), thumb: row.img || coverOf(slug), url: SITE + '/manga/' + slug, kind: 'series',
      tags: row.type ? ['type:' + tagName(row.type)] : [],
    });
  }
  const more = (await r.select('ul.pagination a[rel="next"]')).length > 0;
  return { items, next: more && items.length ? page + 1 : null };
}

/** @type {Hon.Extension<number>} */
var extension = {
  manifest: {
    id: 'com.heavenmanga',
    name: 'HeavenManga',
    version: VERSION,
    support: 'https://github.com/mtgims/hon-extensions',
    api: 1,
    description: 'Search, read and download manga, manhwa and manhua in Spanish from heavenmanga.com, with every scan group\'s version of a chapter',
    icon: 'data:image/png;base64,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',
    site: SITE + '/',
    languages: ['es'],
    hosts: ['heavenmanga.com'],
    // Old chapters' images were on Calaméo, which no longer serves them.
    fetchHosts: IMAGE_HOSTS,
    // Not documented; kept gentle.
    rateLimits: [{ host: 'heavenmanga.com', requests: 2, seconds: 1 }],
    links: [{ match: '^https?://(?:www\\.)?heavenmanga\\.com/manga/(?!ver/)([^/?#]+)', id: '$1' }],
    feeds: [
      { key: 'latest', label: 'Latest chapters' },
      { key: 'popular', label: 'Most read' },
    ],
    filters: [
      {
        key: 'letter', type: 'select', label: 'Starts with', default: '',
        options: [{ value: '', label: 'Any' }, ...'abcdefghijklmnopqrstuvwxyz'.split('').map((l) => ({ value: l, label: l.toUpperCase() })),
          { value: '0-9', label: '0–9' }, { value: 'Other', label: 'Other' }],
      },
    ],
    capabilities: ['suggest'],
  },

  /** @param {Hon.Query} q @param {number | null} cursor @returns {Promise<Hon.Page<number>>} */
  async search(q, cursor) {
    const page = cursor || 1;
    if (q.feed === 'latest') {
      const r = await get('/', { pages: page > 1 ? page : null });
      const rows = await r.select('div.col-lg-8 > div#loop-content div.list-group-item', { href: 'a@href', title: '.captitle', type: 'div.bg-primary' });
      /** @type {Map<string, Hon.Item>} */
      const seen = new Map();
      for (const row of rows) {
        const slug = slugOf(row.href);
        // Novels are text, not pictures.
        if (!slug || seen.has(slug) || /novela/i.test(row.type || '')) continue;
        seen.set(slug, {
          id: slug, title: String(row.title || '').trim(), thumb: coverOf(slug), url: SITE + '/manga/' + slug, kind: 'series',
          tags: row.type ? ['type:' + tagName(row.type)] : [],
        });
      }
      const more = (await r.select('ul.pagination a[rel="next"]')).length > 0;
      return { items: [...seen.values()], next: more ? page + 1 : null };
    }
    if (q.feed === 'popular') return grid('/top', page, { orderby: 'views' });

    const text = q.text.trim(), letter = String(q.filters?.letter || '');
    /** @type {string[]} */
    const picked = [];
    for (const t of q.include) {
      const at = t.indexOf(':'), ns = at < 0 ? 'tag' : t.slice(0, at), name = tagName(at < 0 ? t : t.slice(at + 1));
      const g = ns === 'tag' || ns === 'genre' || ns === 'type' ? GENRES.find(([slug, label]) => slug === name || tagName(label) === name) : null;
      // Hon applies left-out tags through the user's own rules.
      if (!g) throw host.error('site', 'HeavenManga has no genre "' + t + '".');
      picked.push(g[0]);
    }
    if ([text, letter, ...picked].filter(Boolean).length > 1) {
      throw host.error('site', 'HeavenManga searches by one thing at a time: text, one genre, or a first letter.');
    }
    if (picked.length) return grid('/genero/' + picked[0] + '.html', page);
    if (letter) return grid('/letra/manga.html', page, { alpha: letter });
    if (!text) return grid('/top', page, { orderby: 'views' });
    if (text.length < 3) throw host.error('site', 'HeavenManga searches need at least 3 letters.');
    const r = await get('/buscar', { query: text, pages: page > 1 ? page : null });
    const rows = await r.select('div.c-tabs-item__content', { href: 'h4 a@href', title: 'h4 a', img: 'img@data-src' });
    /** @type {Map<string, Hon.Item>} */
    const seen = new Map();
    for (const row of rows) {
      const slug = slugOf(row.href);
      if (slug && !seen.has(slug)) seen.set(slug, { id: slug, title: String(row.title || '').trim(), thumb: row.img || coverOf(slug), url: SITE + '/manga/' + slug, kind: 'series' });
    }
    const more = (await r.select('ul.pagination a[rel="next"]')).length > 0;
    return { items: [...seen.values()], next: more ? page + 1 : null };
  },

  /** @param {string} id @returns {Promise<Hon.Item>} */
  async item(id) {
    const [r, c] = await Promise.all([
      get('/manga/' + id),
      // The chapter table the page fills in; one row per scan group's upload.
      get('/manga/' + id, {
        'columns[0][data]': 'number', 'columns[0][orderable]': 'true', 'columns[1][data]': 'created_at', 'columns[1][searchable]': 'true',
        'order[0][column]': '1', 'order[0][dir]': 'desc', start: 0, length: 10000,
      }, { 'X-Requested-With': 'XMLHttpRequest' }),
    ]);
    const [d] = await r.select('body', { title: '.post-title .manga-title', cover: '.summary_image img@data-src', description: '.description-summary' });
    if (!d?.title) throw host.error('notFound', 'Not on HeavenManga (removed, or a wrong link).');
    const facts = await r.select('.post-content_item', { k: '.summary-heading h5', v: '.summary-content' });
    /** @param {string} k */
    const fact = (k) => String(facts.find((f) => tagName(f.k || '').startsWith(k))?.v || '').replace(/\s+/g, ' ').trim();
    const tags = (await r.select('.genres-content a', { name: '' })).map((g) => 'tag:' + tagName(g.name || ''));
    if (fact('type')) tags.push('type:' + tagName(fact('type')));
    if (fact('estado')) tags.push('status:' + tagName(fact('estado')));
    for (const a of fact('autor').split(',')) if (a.trim()) tags.push('author:' + tagName(a));
    for (const a of fact('artist').split(',')) if (a.trim()) tags.push('artist:' + tagName(a));
    const alt = fact('titulo alt').replace(/^-\s*/, '');
    const born = /^(\d{2})-(\d{2})-(\d{4})$/.exec(fact('fecha'));

    const rows = /** @type {any[]} */ ((await c.json())?.data || []);
    /** @type {Hon.Chapter[]} */
    const chapters = rows.map((x) => {
      const number = Number(/^\d+(?:\.\d+)?/.exec(String(x.slug || ''))?.[0]);
      const group = /class="pull-right greenSpan">\s*([^<]*?)\s*</.exec(String(x.number || ''))?.[1] || '';
      return {
        id: String(x.id),
        title: String(x.name || '').trim() === String(x.slug || '').trim() ? '' : String(x.name || '').trim(),
        number: Number.isFinite(number) ? number : undefined,
        posted: x.created_at ? String(x.created_at).replace(' ', 'T') : undefined,
        language: 'es',
        groups: group ? [group] : [],
      };
    }).sort((a, b) => (a.number ?? 0) - (b.number ?? 0) || String(a.posted).localeCompare(String(b.posted)));
    return {
      id,
      title: String(d.title).trim(),
      altTitle: alt || undefined,
      thumb: d.cover || coverOf(id),
      url: SITE + '/manga/' + id,
      kind: 'series',
      category: fact('type') || undefined,
      tags: [...new Set(tags)],
      posted: born ? born[3] + '-' + born[2] + '-' + born[1] : undefined,
      description: [String(d.description || '').trim(), alt ? 'Also known as: ' + alt : ''].filter(Boolean).join('\n\n') || undefined,
      chapters,
    };
  },

  /** @param {{ id: string, chapter: string | null }} req @returns {Promise<Hon.Image[]>} */
  async pages(req) {
    if (!req.chapter) throw host.error('site', 'Pick a chapter of this series.');
    const html = await (await get('/manga/ver/' + req.chapter)).text();
    const list = /pUrl\s*=\s*(\[[\s\S]*?\])\s*;/.exec(html)?.[1];
    if (!list) throw host.error('site', 'HeavenManga changed its reader; this extension needs an update.');
    /** @type {{ imgURL: string }[]} */
    const pages = JSON.parse(list.replace(/,\s*([}\]])/g, '$1'));
    const urls = pages.map((p) => String(p.imgURL || '').replace(/^http:\/\//, 'https://')).filter(Boolean);
    if (!urls.length) throw host.error('site', 'HeavenManga has no pages for this chapter.');
    // Uploads point at image hosts that drop files (ImgBB, an ImageShack proxy that now wants
    // payment, Calaméo): a quarter of a sample in 2026-12. Say so instead of a reader of 404s.
    const at = hostOf(urls[0]);
    if (IMAGE_HOSTS.some((h) => at === h || at.endsWith('.' + h))) {
      const first = await host.fetch(urls[0], { method: 'HEAD' });
      if ([402, 403, 404, 410].includes(first.status)) {
        throw host.error('site', 'This upload\'s images are gone from ' + at + ' (HeavenManga\'s own reader shows none either). Another group\'s upload of the chapter may work.');
      }
    }
    return urls;
  },

  /** @param {string} text */
  async suggest(text) {
    const t = tagName(text);
    return t ? GENRES.map(([, n]) => tagName(n)).filter((g) => g.includes(t)).slice(0, 20).map((g) => ({ tag: 'tag:' + g })) : [];
  },

  tests: {
    async 'a long series opens with each group\'s uploads, and a recent chapter has pages'() {
      const item = await this.item('one-piece');
      const ch = item.chapters || [];
      if (ch.length < 1000) throw new Error('only ' + ch.length + ' chapters');
      if (!ch.some((/** @type {Hon.Chapter} */ c) => c.groups?.length)) throw new Error('no groups');
      const pages = await this.pages({ id: item.id, chapter: ch[ch.length - 1].id });
      if (pages.length < 5) throw new Error('only ' + pages.length + ' pages');
    },
    async 'a genre lists series'() {
      /** @type {Hon.Page} */
      const r = await this.search({ text: '', include: ['tag:romance'], exclude: [], sort: '', feed: '', minPages: 0, maxPages: 0, filters: {} }, null);
      if (r.items.length < 20) throw new Error('only ' + r.items.length + ' listed');
    },
  },
};

// For the offline tests.
var heavenmangaInternals = { slugOf };

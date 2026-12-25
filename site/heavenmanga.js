// @ts-check
// HeavenManga (heavenmanga.com), from its HTML pages and the chapter table its pages load.

const VERSION = '1.0.2';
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
    icon: 'data:image/webp;base64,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',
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
      // The newest uploads can be a page of spoilers, or gone from their image host.
      let last = '';
      for (const c of ch.slice(-6).reverse()) {
        try {
          const pages = await this.pages({ id: item.id, chapter: c.id });
          if (pages.length >= 5) return;
          last = 'only ' + pages.length + ' pages';
        } catch (e) {
          last = e instanceof Error ? e.message : String(e);
        }
      }
      throw new Error(last);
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

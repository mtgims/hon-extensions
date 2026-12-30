// @ts-check
// ManhwaShot (manhwashox.org, before that manhwashot.lat), from the JSON each page carries for its client-side app.

const VERSION = '1.2.1';
const SITE = 'https://manhwashox.org';
const TYPES = [['adult', '+18'], ['bl', 'BL'], ['shoujo', 'Shoujo'], ['manga', 'Manga']];
const STATUSES = [['on-going', 'Ongoing'], ['end', 'Finished'], ['on-hold', 'On hold'], ['canceled', 'Cancelled'], ['upcoming', 'Upcoming']];
// Status tags keep the site's Spanish words, as they were when they came from its pages.
/** @type {Record<string, string>} */
const STATUS_TAGS = { 'on-going': 'en emisión', end: 'completado', 'on-hold': 'en pausa', canceled: 'cancelado', upcoming: 'próximamente' };
/** @type {Record<string, string>} */
const LOCKS = { login: 'needs signing in on the site', vip: 'VIP', pago: 'paid VIP' };

/** @param {ExtensionHost.Response} r */
async function checked(r) {
  if (r.ok) return r;
  if (r.status === 404) throw host.error('notFound', 'Not on ManhwaShot (removed, or a wrong link).');
  if (r.status === 429) throw host.error('limit', 'ManhwaShot asks to slow down. Try again in a minute.');
  throw host.error('site', 'ManhwaShot answered ' + r.status + '.');
}

/** The page's data: the site sends no HTML content, only this JSON for its app. @param {string} html */
function initialData(html) {
  const open = /<script[^>]*\bid="initial-data"[^>]*>/.exec(html);
  if (!open) return null;
  const start = open.index + open[0].length, end = html.indexOf('</script>', start);
  try {
    const d = JSON.parse(html.slice(start, end < 0 ? undefined : end));
    return d && typeof d === 'object' ? d : null;
  } catch {
    return null;
  }
}

/** @param {string} path @param {ExtensionHost.FetchOptions['query']} [query] @returns {Promise<Record<string, any>>} */
async function pageData(path, query) {
  const d = initialData(await (await checked(await host.fetch(SITE + path, { query }))).text());
  if (!d) throw host.error('site', 'ManhwaShot changed its pages; this extension needs an update.');
  if (d.page === 'error') {
    if (d.error?.code === 404) throw host.error('notFound', 'Not on ManhwaShot (removed, or a wrong link).');
    throw host.error('site', 'ManhwaShot answered ' + (d.error?.code || 'with an error') + '.');
  }
  return d;
}

/** @param {string} s */
const tagName = (s) => String(s || '').replace(/\s+/g, ' ').trim().toLowerCase();

/** Lists ask for small covers; the full size as webp (some originals are huge GIFs). @param {string | null | undefined} src */
function cover(src) {
  const s = String(src || '').replace(/&amp;/g, '&').trim();
  if (!s) return undefined;
  const [base, query = ''] = (s.startsWith('/') ? SITE + s : s).split('?');
  const keep = query.split('&').filter((p) => p && !/^(w|f)=/.test(p));
  return base + '?' + [...keep, 'f=webp'].join('&');
}

/** @param {any} row @returns {Hon.Item | null} */
function card(row) {
  const slug = String(row?.slug || '');
  if (!slug) return null;
  return { id: slug, title: String(row.title || '').trim(), thumb: cover(row.cover), url: SITE + '/manga/' + slug + '/', kind: 'series' };
}

/** @param {any[] | undefined} rows */
const cards = (rows) => /** @type {Hon.Item[]} */ ((rows || []).map(card).filter(Boolean));

/** The site's genres as slug → name. @returns {Promise<Record<string, string>>} */
async function genres() {
  const cached = await host.cache.get('genres');
  if (cached && typeof cached === 'object' && Object.keys(cached).length) return /** @type {Record<string, string>} */ (cached);
  /** @type {Record<string, string>} */
  const all = {};
  for (const g of (await pageData('/explorar/')).genreList || []) if (g?.slug) all[String(g.slug)] = String(g.name || g.slug).trim();
  await host.cache.set('genres', all, 86400);
  return all;
}

/** @param {string} path @param {number} n @param {Record<string, any>} [query] @returns {Promise<Hon.Page<number>>} */
async function list(path, n, query) {
  const d = await pageData(path + (n > 1 ? 'page/' + n + '/' : ''), query);
  const items = cards(d.items);
  return { items, next: items.length && Number(d.pages) > n ? n + 1 : null };
}

/** @type {Hon.Extension<number>} */
var extension = {
  manifest: {
    id: 'lat.manhwashot',
    name: 'ManhwaShot',
    version: VERSION,
    support: 'https://github.com/mtgims/hon-extensions',
    api: 1,
    description: 'Search, read and download manhwa, manga and manhua in Spanish from manhwashox.org',
    icon: '@icon:manhwashot.png',
    site: SITE + '/',
    languages: ['es'],
    hosts: ['manhwashox.org'],
    // Not documented; kept gentle.
    rateLimits: [{ host: 'manhwashox.org', requests: 2, seconds: 1 }],
    links: [{ match: '^https?://(?:www\\.)?(?:manhwashox\\.org|manhwashots?\\.(?:com|lat))/manga/([^/?#]+)', id: '$1' }],
    feeds: [
      { key: 'latest', label: 'Latest updates' },
      { key: 'popular', label: 'Most read, all time' },
    ],
    filters: [
      {
        key: 'type', type: 'select', label: 'Section', default: '',
        options: [{ value: '', label: 'Any' }, ...TYPES.map(([value, label]) => ({ value, label }))],
      },
      {
        key: 'status', type: 'select', label: 'Status', default: '',
        options: [{ value: '', label: 'Any' }, ...STATUSES.map(([value, label]) => ({ value, label }))],
      },
    ],
    capabilities: ['suggest'],
  },

  /** @param {Hon.Query} q @param {number | null} cursor @returns {Promise<Hon.Page<number>>} */
  async search(q, cursor) {
    const page = cursor || 1;
    if (q.feed === 'latest') return list('/ultimas-actualizaciones/', page);
    if (q.feed === 'popular') {
      return { items: cards((await pageData('/ranking/')).all) };
    }
    const type = String(q.filters?.type || ''), status = String(q.filters?.status || ''), text = q.text.trim();
    const picked = [];
    if (q.include.length) {
      const known = await genres();
      /** @type {Record<string, string>} */
      const byName = {};
      for (const [slug, name] of Object.entries(known)) byName[tagName(name)] = slug;
      for (const t of q.include) {
        const at = t.indexOf(':'), ns = at < 0 ? 'tag' : t.slice(0, at), name = tagName(at < 0 ? t : t.slice(at + 1));
        const slug = ns === 'tag' || ns === 'genre' ? byName[name] || (known[name] ? name : '') : '';
        // Hon applies left-out tags through the user's own rules.
        if (!slug) throw host.error('site', 'ManhwaShot has no genre "' + t + '".');
        picked.push(slug);
      }
    }
    /** @type {Record<string, any>} */
    // Comma-joined genres trip the site's Cloudflare rules; repeated ones don't.
    const query = { q: text || null, genero: picked.length ? picked : null, estado: status || null };
    // With nothing asked for, the catalog shows only part of the series.
    if (!type && !text && !picked.length && !status) query.ver = 'todos';
    return list('/explorar/' + (type ? type + '/' : ''), page, query);
  },

  /** @param {string} id @returns {Promise<Hon.Item>} */
  async item(id) {
    const d = await pageData('/manga/' + id + '/');
    const m = d.m;
    if (!m?.title) throw host.error('notFound', 'Not on ManhwaShot (removed, or a wrong link).');
    const title = String(m.title).trim();
    const tags = (m.genres || []).map((/** @type {any} */ g) => 'tag:' + tagName(g?.name || g?.slug));
    if (STATUS_TAGS[m.status]) tags.push('status:' + STATUS_TAGS[m.status]);
    const alts = String(m.altTitles || '').split(',').map((x) => x.trim()).filter((x) => x && x !== title);
    const synopsis = String(m.description || '').trim();
    const dates = d.chDates && typeof d.chDates === 'object' ? d.chDates : {};
    const levels = d.chLevels && typeof d.chLevels === 'object' && !Array.isArray(d.chLevels) ? d.chLevels : {};
    /** @type {Hon.Chapter[]} */
    const chapters = [];
    for (const c of [...(d.chapters || [])].reverse()) {
      const num = String(c);
      const lock = LOCKS[levels[num]];
      const n = Number(num);
      chapters.push({
        id: num,
        title: lock ? 'Locked: ' + lock : '',
        number: Number.isFinite(n) ? n : undefined,
        posted: dates[num] ? new Date(dates[num] * 1000).toISOString() : undefined,
        language: 'es',
      });
    }
    return {
      id,
      title,
      altTitle: alts[0],
      altTitles: alts,
      thumb: cover(m.cover),
      url: SITE + '/manga/' + id + '/',
      kind: 'series',
      tags: [...new Set(tags)],
      description: [/todav[ií]a no tiene sinopsis/i.test(synopsis) ? '' : synopsis, alts.length ? 'Also known as: ' + alts.join(' · ') : ''].filter(Boolean).join('\n\n') || undefined,
      chapters,
    };
  },

  /** @param {{ id: string, chapter: string | null }} req @returns {Promise<Hon.Image[]>} */
  async pages(req) {
    if (!req.chapter) throw host.error('site', 'Pick a chapter of this series.');
    const d = await pageData('/manga/' + req.id + '/capitulo-' + req.chapter + '/');
    const images = (Array.isArray(d.images) ? d.images : []).filter((/** @type {any} */ u) => typeof u === 'string' && u);
    if (d.allowed === false || !images.length) {
      throw host.error('site', 'This chapter is locked on ManhwaShot (for signed-in or VIP readers).');
    }
    return images;
  },

  /** @param {string} text */
  async suggest(text) {
    const t = tagName(text);
    if (!t) return [];
    return Object.values(await genres()).map(tagName).filter((g) => g.includes(t)).slice(0, 20).map((g) => ({ tag: 'tag:' + g }));
  },

  tests: {
    async 'a series opens with dated chapters, and a chapter has pages'() {
      /** @type {Hon.Page} */
      const r = await this.search({ text: '', include: [], exclude: [], sort: '', feed: 'popular', minPages: 0, maxPages: 0, filters: {} }, null);
      if (r.items.length < 10) throw new Error('only ' + r.items.length + ' ranked');
      // A title can have no chapters yet, or only locked ones: take the first of five with an open one.
      let item, open;
      for (const i of r.items.slice(0, 5)) {
        item = await this.item(i.id);
        open = item.chapters?.find((/** @type {Hon.Chapter} */ c) => !c.title);
        if (open) break;
      }
      if (!open?.posted) throw new Error('no dated, open chapter');
      const pages = await this.pages({ id: item.id, chapter: open.id });
      if (pages.length < 3) throw new Error('only ' + pages.length + ' pages');
    },
    async 'genres combine'() {
      /** @type {Hon.Page} */
      const r = await this.search({ text: '', include: ['tag:romance', 'tag:drama'], exclude: [], sort: '', feed: '', minPages: 0, maxPages: 0, filters: {} }, null);
      if (r.items.length < 10) throw new Error('only ' + r.items.length + ' listed');
    },
  },
};

// For the offline tests.
var manhwashotInternals = { cover, initialData };

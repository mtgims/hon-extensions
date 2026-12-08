// @ts-check
// ManhwaShot (manhwashot.lat), from its HTML pages and the Next.js data in them.

const VERSION = '1.0.0';
const SITE = 'https://manhwashot.lat';
const TYPES = [['adult', '+18'], ['bl', 'BL'], ['shoujo', 'Shoujo'], ['manga', 'Manga']];
const STATUSES = [['on-going', 'Ongoing'], ['end', 'Finished'], ['on-hold', 'On hold'], ['canceled', 'Cancelled'], ['upcoming', 'Upcoming']];
/** @type {Record<string, string>} */
const LOCKS = { login: 'needs signing in on the site', vip: 'VIP', pago: 'paid VIP' };

/** @param {ExtensionHost.Response} r */
async function checked(r) {
  if (r.ok) return r;
  if (r.status === 404) throw host.error('notFound', 'Not on ManhwaShot (removed, or a wrong link).');
  if (r.status === 429) throw host.error('limit', 'ManhwaShot asks to slow down. Try again in a minute.');
  throw host.error('site', 'ManhwaShot answered ' + r.status + '.');
}

/** @param {string} path @param {ExtensionHost.FetchOptions['query']} [query] @param {Record<string, string>} [headers] */
async function get(path, query, headers) {
  return checked(await host.fetch(SITE + path, { query, headers }));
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

/** "/manga/slug/" → "slug". @param {string | null | undefined} href */
const slugOf = (href) => /\/manga\/([^/?#]+)/.exec(String(href || ''))?.[1];

/** The site's genres as slug → name, from its catalog page. @returns {Promise<Record<string, string>>} */
async function genres() {
  const cached = await host.cache.get('genres');
  if (cached && typeof cached === 'object') return /** @type {Record<string, string>} */ (cached);
  const r = await get('/explorar/');
  /** @type {Record<string, string>} */
  const all = {};
  for (const g of await r.select('a.exp-genre', { href: '@href', name: '' })) {
    const slug = /[?&]genero=([^&]+)/.exec(String(g.href || ''))?.[1];
    if (slug) all[decodeURIComponent(slug)] = String(g.name || '').trim();
  }
  await host.cache.set('genres', all, 86400);
  return all;
}

/** @param {string} path @param {number} page @param {Record<string, any>} [query] @returns {Promise<Hon.Page<number>>} */
async function list(path, page, query) {
  const r = await get(path + (page > 1 ? 'page/' + page + '/' : ''), query);
  const rows = await r.select('.series-grid .s-card', { href: 'a.s-card-title@href', self: '@href', title: '.s-card-title', img: 'img@src' });
  /** @type {Hon.Item[]} */
  const items = [];
  for (const row of rows) {
    const slug = slugOf(row.href || row.self);
    if (!slug) continue;
    items.push({ id: slug, title: String(row.title || '').trim(), thumb: cover(row.img), url: SITE + '/manga/' + slug + '/', kind: 'series' });
  }
  const more = (await r.select('.pager a.pager-btn', { text: '' })).some((a) => String(a.text || '').includes('Siguiente'));
  return { items, next: more && items.length ? page + 1 : null };
}

/** A JSON object written into the page's Next.js data, as `"key":{…}`. @param {string} html @param {string} key */
function nextData(html, key) {
  const m = new RegExp('\\\\"' + key + '\\\\":(\\{[^{}]*\\})').exec(html);
  if (!m) return {};
  try {
    return JSON.parse(m[1].replace(/\\"/g, '"'));
  } catch {
    return {};
  }
}

/** @type {Hon.Extension<number>} */
var extension = {
  manifest: {
    id: 'lat.manhwashot',
    name: 'ManhwaShot',
    version: VERSION,
    support: 'https://github.com/mtgims/hon-extensions',
    api: 1,
    description: 'Search, read and download manhwa, manga and manhua in Spanish from manhwashot.lat',
    icon: '@icon:manhwashot.png',
    site: SITE + '/',
    languages: ['es'],
    hosts: ['manhwashot.lat'],
    // Not documented; kept gentle.
    rateLimits: [{ host: 'manhwashot.lat', requests: 2, seconds: 1 }],
    links: [{ match: '^https?://(?:www\\.)?manhwashot\\.lat/manga/([^/?#]+)', id: '$1' }],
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
      const r = await get('/ranking/');
      // Week, month and all time, in that order.
      const panels = await r.select('div[role="tabpanel"]', { hrefs: ['a.trx-row@href'], names: ['a.trx-row .trx-row-name'], imgs: ['a.trx-row img@src'] });
      const last = panels[panels.length - 1];
      /** @type {Hon.Item[]} */
      const items = (last?.hrefs || []).flatMap((href, i) => {
        const slug = slugOf(href);
        return slug ? [{ id: slug, title: String(last.names[i] || '').trim(), thumb: cover(last.imgs[i]), url: SITE + '/manga/' + slug + '/', kind: /** @type {const} */ ('series') }] : [];
      });
      return { items };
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
    const r = await get('/manga/' + id + '/');
    const html = await r.text();
    const [d] = await r.select('body', {
      title: 'h1.series-title', cover: '.series-cover img@src', alts: '.series-alt-titles', status: '.series-badges a[href*="estado="]',
      // The first paragraph is the same text on every series.
      synopsis: '.series-desc.rd-syn',
    });
    if (!d?.title) throw host.error('notFound', 'Not on ManhwaShot (removed, or a wrong link).');
    const tags = (await r.select('.series-genres a.genre-tag', { name: '' })).map((g) => 'tag:' + tagName(g.name || ''));
    if (d.status) tags.push('status:' + tagName(d.status));
    const alts = String(d.alts || '').replace(/^\s*Títulos alternativos:\s*/i, '').split(' · ').map((x) => x.trim()).filter((x) => x && x !== String(d.title).trim());
    const synopsis = String(d.synopsis || '').trim();
    const dates = nextData(html, 'dates'), levels = nextData(html, 'levels');
    const rows = await r.select('.chapters-grid a.ch-row', { href: '@href', name: '.ch-num' });
    /** @type {Hon.Chapter[]} */
    const chapters = [];
    for (const row of rows.reverse()) {
      const num = /capitulo-([^/?#]+)/.exec(String(row.href || ''))?.[1];
      if (!num) continue;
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
      title: String(d.title).trim(),
      altTitle: alts[0],
      thumb: cover(d.cover),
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
    const text = await (await get('/manga/' + req.id + '/capitulo-' + req.chapter + '/', undefined, { RSC: '1' })).text();
    const at = text.indexOf('"images":[');
    if (at < 0) throw host.error('site', 'ManhwaShot changed its reader; this extension needs an update.');
    const end = text.indexOf(']', at);
    /** @type {string[]} */
    const images = JSON.parse(text.slice(at + 9, end + 1));
    if (/"locked":true/.test(text.slice(end, end + 40)) || !images.length) {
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
      const item = await this.item(r.items[0].id);
      const open = item.chapters?.find((/** @type {Hon.Chapter} */ c) => !c.title);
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
var manhwashotInternals = { cover, nextData };

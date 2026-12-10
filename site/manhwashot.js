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
    icon: 'data:image/webp;base64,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',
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

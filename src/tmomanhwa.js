// @ts-check
// TmoManhwa (tmomanhwa.com), from its HTML pages. Mostly adult manhwa.

const VERSION = '1.1.1';
const SITE = 'https://tmomanhwa.com';

/** @param {ExtensionHost.Response} r */
async function checked(r) {
  if (r.ok) return r;
  if (r.status === 404) throw host.error('notFound', 'Not on TmoManhwa (removed, or a wrong link).');
  if (r.status === 429) throw host.error('limit', 'TmoManhwa asks to slow down. Try again in a minute.');
  throw host.error('site', 'TmoManhwa answered ' + r.status + '.');
}

/** @param {string} path @param {ExtensionHost.FetchOptions['query']} [query] */
async function get(path, query) {
  return checked(await host.fetch(SITE + path, { query }));
}

/** @param {string} s */
const tagName = (s) => String(s || '').replace(/\s+/g, ' ').trim().toLowerCase();

/** "Ciencia Ficción" → "ciencia-ficcion", as the site's genre pages are named. @param {string} s */
const slugify = (s) => tagName(s).normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');

/** @param {string | null | undefined} href */
const slugOf = (href) => /\/manhwa\/([^/?#]+)/.exec(String(href || ''))?.[1];

/** The site's lists all use the same rows. @param {string} path @param {number} page @param {Record<string, any>} [query] */
async function list(path, page, query) {
  const r = await get(path + (page > 1 ? 'page/' + page + '/' : ''), query);
  const rows = await r.select('.latest-item', { href: '.latest-left a@href', title: 'h3', img: 'img@data-src' });
  /** @type {Map<string, Hon.Item>} */
  const seen = new Map();
  for (const row of rows) {
    const slug = slugOf(row.href);
    if (slug && !seen.has(slug)) seen.set(slug, { id: slug, title: String(row.title || '').trim(), thumb: row.img || undefined, url: SITE + '/manhwa/' + slug + '/', kind: 'series' });
  }
  const more = (await r.select('.pagination li.next a')).length > 0;
  return { items: [...seen.values()], next: more && seen.size ? page + 1 : null };
}

/** @type {Hon.Extension<number>} */
var extension = {
  manifest: {
    id: 'com.tmomanhwa',
    name: 'TmoManhwa',
    version: VERSION,
    support: 'https://github.com/mtgims/hon-extensions',
    api: 1,
    description: 'Search, read and download manhwa in Spanish, mostly for adults, from tmomanhwa.com',
    icon: '@icon:tmomanhwa.png',
    site: SITE + '/',
    languages: ['es'],
    hosts: ['tmomanhwa.com'],
    // Not documented; kept gentle.
    rateLimits: [{ host: 'tmomanhwa.com', requests: 2, seconds: 1 }],
    links: [{ match: '^https?://(?:www\\.)?tmomanhwa\\.com/manhwa/([^/?#]+)', id: '$1' }],
    feeds: [
      { key: 'latest', label: 'Latest chapters' },
      { key: 'adult', label: 'Manhwa 18+' },
    ],
  },

  /** @param {Hon.Query} q @param {number | null} cursor @returns {Promise<Hon.Page<number>>} */
  async search(q, cursor) {
    const page = cursor || 1;
    if (q.feed === 'adult') return list('/leer-manhwa-18/', page);
    if (q.feed === 'latest') return list('/biblioteca/', page);
    const text = q.text.trim();
    if (text) {
      if (q.include.length) throw host.error('site', 'TmoManhwa searches by text or by one genre, not both.');
      return list('/search/', page, { s: text });
    }
    if (q.include.length > 1) throw host.error('site', 'TmoManhwa searches one genre at a time.');
    if (q.include.length) {
      const t = q.include[0], at = t.indexOf(':'), ns = at < 0 ? 'tag' : t.slice(0, at);
      // Hon applies left-out tags through the user's own rules.
      if (ns !== 'tag' && ns !== 'genre') throw host.error('site', 'TmoManhwa searches by genre only, not "' + t + '".');
      return list('/genero/' + slugify(at < 0 ? t : t.slice(at + 1)) + '/', page);
    }
    return list('/biblioteca/', page);
  },

  /** @param {string} id @returns {Promise<Hon.Item>} */
  async item(id) {
    const r = await get('/manhwa/' + id + '/');
    // From html, not body: og:image is in the head.
    const [d] = await r.select('html', {
      title: 'h1.main-info-title', cover: 'meta[property="og:image"]@content', small: '.img-cover@data-src', alts: '.main-info-list li h4', description: '.short-desc-content',
    });
    if (!d?.title) throw host.error('notFound', 'Not on TmoManhwa (removed, or a wrong link).');
    const facts = await r.select('.main-info-list li', { k: 'h5', v: 'span, div', all: ['div p, div a'] });
    /** @param {string} k */
    const fact = (k) => facts.find((f) => tagName(f.k || '') === k);
    const tags = [];
    for (const g of fact('géneros')?.all || []) tags.push('tag:' + tagName(g));
    for (const a of fact('autores')?.all || []) tags.push('author:' + tagName(a));
    for (const a of fact('artistas')?.all || []) tags.push('artist:' + tagName(a));
    const type = String(fact('tipo')?.v || '').trim(), status = String(fact('estado')?.v || '').trim();
    if (type) tags.push('type:' + tagName(type));
    if (status) tags.push('status:' + tagName(status));
    const title = String(d.title).trim();
    const alts = String(d.alts || '').split('/').map((x) => x.trim()).filter((x) => x && x !== title);
    const rows = await r.select('ul.chapter-list li a', { href: '@href', name: '.chapter-name', date: '.ct-update' });
    /** @type {Hon.Chapter[]} */
    const chapters = [];
    for (const row of rows.reverse()) {
      const ch = /\/manhwa\/[^/]+\/([^/?#]+)/.exec(String(row.href || ''))?.[1];
      if (!ch) continue;
      const number = Number(/capitulo-(\d+(?:[.-]\d+)?)/.exec(ch)?.[1]?.replace('-', '.'));
      const name = String(row.name || '').trim();
      const date = Date.parse(String(row.date || '').trim() + ' UTC');
      chapters.push({
        id: ch,
        title: /^cap[ií]tulo\s*[\d.]+$/i.test(name) ? '' : name,
        number: Number.isFinite(number) ? number : undefined,
        posted: Number.isFinite(date) ? new Date(date).toISOString().slice(0, 10) : undefined,
        language: 'es',
      });
    }
    return {
      id,
      title,
      altTitle: alts[0],
      altTitles: alts,
      thumb: d.cover || d.small || undefined,
      url: SITE + '/manhwa/' + id + '/',
      kind: 'series',
      category: type || undefined,
      tags: [...new Set(tags)],
      description: [String(d.description || '').trim(), alts.length ? 'Also known as: ' + alts.join(' · ') : ''].filter(Boolean).join('\n\n') || undefined,
      chapters,
    };
  },

  /** @param {{ id: string, chapter: string | null }} req @returns {Promise<Hon.Image[]>} */
  async pages(req) {
    if (!req.chapter) throw host.error('site', 'Pick a chapter of this series.');
    const r = await get('/manhwa/' + req.id + '/' + req.chapter + '/');
    const urls = (await r.select('.reading-content img', { src: '@data-src', alt: '@src' })).map((i) => String(i.src || i.alt || '').trim()).filter(Boolean);
    if (!urls.length) throw host.error('site', 'TmoManhwa has no pages for this chapter.');
    return urls;
  },

  tests: {
    async 'a series opens with a cover and dated chapters, and a chapter has pages'() {
      /** @type {Hon.Page} */
      const r = await this.search({ text: '', include: [], exclude: [], sort: '', feed: 'latest', minPages: 0, maxPages: 0, filters: {} }, null);
      // A title can be listed before its first chapter: take the first of five that has some.
      let item;
      for (const i of r.items.slice(0, 5)) {
        item = await this.item(i.id);
        if (item.chapters?.length) break;
      }
      if (!item?.thumb) throw new Error('no cover');
      const ch = item.chapters || [];
      if (!ch.length || !ch.some((/** @type {Hon.Chapter} */ c) => c.posted)) throw new Error('no dated chapters');
      // A chapter 0 is often a two-page prologue.
      const first = ch.find((/** @type {Hon.Chapter} */ c) => (c.number ?? 1) >= 1) || ch[0];
      const pages = await this.pages({ id: item.id, chapter: first.id });
      if (pages.length < 3) throw new Error('only ' + pages.length + ' pages');
    },
    async 'a genre lists series'() {
      /** @type {Hon.Page} */
      const r = await this.search({ text: '', include: ['tag:romance'], exclude: [], sort: '', feed: '', minPages: 0, maxPages: 0, filters: {} }, null);
      if (r.items.length < 10 || !r.next) throw new Error('only ' + r.items.length + ' listed');
    },
  },
};

// For the offline tests.
var tmomanhwaInternals = { slugify };

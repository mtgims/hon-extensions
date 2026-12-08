// @ts-check
// TmoManhwa (tmomanhwa.com), from its HTML pages. Mostly adult manhwa.

const VERSION = '1.0.1';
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
    icon: 'data:image/png;base64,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',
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
      const item = await this.item(r.items[0].id);
      if (!item.thumb) throw new Error('no cover');
      const ch = item.chapters || [];
      if (!ch.length || !ch.some((/** @type {Hon.Chapter} */ c) => c.posted)) throw new Error('no dated chapters');
      const pages = await this.pages({ id: item.id, chapter: ch[0].id });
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

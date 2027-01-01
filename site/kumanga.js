// @ts-check
// KuManga (kumanga.com), from its HTML pages. Its reader builds the page list in obfuscated
// script, so pages come from the reader run in a hidden browser page.

const VERSION = '1.2.8';
const SITE = 'https://www.kumanga.com';
/** Where its pictures are. */
const PICTURE_HOSTS = ['kumanga.com', 'kmcdn.top', 'manga.tel'];
/** The site's search options: [value, name]. */
const TYPES = [['1', 'Manga'], ['2', 'Manhwa'], ['3', 'Manhua'], ['4', 'One shot'], ['5', 'Doujinshi']];
const STATUSES = [['1', 'En emisión'], ['2', 'Finalizado'], ['3', 'Inconcluso']];
const GENRES = [
  ['1', 'Acción'], ['2', 'Artes marciales'], ['3', 'Automóviles'], ['4', 'Aventura'], ['44', 'Boys Love'], ['5', 'Ciencia Ficción'],
  ['6', 'Comedia'], ['7', 'Demonios'], ['8', 'Deportes'], ['9', 'Doujinshi'], ['10', 'Drama'], ['11', 'Ecchi'],
  ['12', 'Espacio exterior'], ['13', 'Fantasía'], ['14', 'Gender bender'], ['45', 'Girls Love'], ['46', 'Gore'], ['15', 'Harem'],
  ['17', 'Histórico'], ['18', 'Horror'], ['51', 'Isekai'], ['19', 'Josei'], ['20', 'Juegos'], ['21', 'Locura'], ['22', 'Magia'],
  ['23', 'Mecha'], ['24', 'Militar'], ['25', 'Misterio'], ['26', 'Música'], ['27', 'Niños'], ['28', 'Parodia'], ['29', 'Policía'],
  ['30', 'Psicológico'], ['31', 'Recuentos de la vida'], ['49', 'Reencarnación'], ['32', 'Romance'], ['33', 'Samurai'],
  ['34', 'Seinen'], ['35', 'Shoujo'], ['36', 'Shoujo Ai'], ['37', 'Shounen'], ['38', 'Shounen Ai'], ['39', 'Sobrenatural'],
  ['41', 'Súperpoderes'], ['50', 'Supervivencia'], ['40', 'Suspenso'], ['47', 'Terror'], ['48', 'Tragedia'], ['42', 'Vampiros'],
  ['43', 'Vida escolar'],
];
// Run in the reader once its own script has decoded the pages (Alpine.js data on #rkx).
const PAGES_JS = `(() => {
  const el = document.getElementById('rkx');
  if (!el || !window.Alpine) return null;
  const d = window.Alpine.$data(el);
  const list = d && d.images;
  return Array.isArray(list) && list.length && list.every((s) => typeof s === 'string') ? [...list] : null;
})()`;

/** @param {ExtensionHost.Response} r */
async function checked(r) {
  if (r.ok) return r;
  if (r.status === 404) throw host.error('notFound', 'Not on KuManga (removed, or a wrong link).');
  if (r.status === 429) throw host.error('limit', 'KuManga asks to slow down. Try again in a minute.');
  throw host.error('site', 'KuManga answered ' + r.status + '.');
}

/** @param {string} path @param {string} [from] the page whose link leads there */
async function get(path, from = '/') {
  // Without a Referer of its own, the site drops the words of a search and sends the whole list.
  return checked(await host.fetch(SITE + path, { headers: { Referer: SITE + from } }));
}

/** @param {string} s */
const tagName = (s) => String(s || '').replace(/\s+/g, ' ').trim().toLowerCase();

/** The series id from a link (manga/ID/slug). @param {string | null | undefined} href */
const idOf = (href) => /(?:^|\/)manga\/(\d+)(?:\/|$)/.exec(String(href || ''))?.[1] || '';

/** @param {string} id */
const cover = (id) => 'https://static.kumanga.com/manga/' + Math.floor((Number(id) + 2499) / 2500) + '/' + id + '.jpg';

/** @param {string} id @param {string} title @returns {Hon.Item} */
const brief = (id, title) => ({ id, title: title.trim(), thumb: cover(id), url: SITE + '/manga/' + id, kind: 'series' });

/** "Capítulo 12.5" → 12.5. @param {string} s */
function chapterNumber(s) {
  const m = /(\d+(?:\.\d+)?)/.exec(String(s || ''));
  return m ? Number(m[1]) : undefined;
}

/** The address in hex that the site's own one for a page (/image.php) sends on to, if it is one. @param {string} url */
function sentOnTo(url) {
  const hex = /[?&]src=((?:[0-9a-fA-F]{2})+)(?:&|$)/.exec(url)?.[1];
  const to = hex?.match(/../g)?.map((h) => String.fromCharCode(parseInt(h, 16))).join('') || '';
  return /^https?:\/\//.test(to) ? to : null;
}

/** @param {string} src as the site's reader has it @returns {Hon.Image} */
function pageImage(src) {
  let url = src.trim();
  if (url.startsWith('//')) url = 'https:' + url;
  else if (url.startsWith('/')) url = SITE + url;
  url = sentOnTo(url) || url;
  // Without the Referer its picture servers send on to a notice against hotlinking, and their cache
  // then gives that to everyone for a year; an address of our own gets past a page so spoiled.
  return { url: url.includes('?') ? url : url + '?r=1', headers: { Referer: SITE + '/' } };
}

// What the reader needs to make its list: the site's scripts and Alpine.js. Not its ads and trackers.
const POLICY = "default-src 'none'; script-src 'unsafe-inline' 'unsafe-eval' " + SITE + ' https://cdn.jsdelivr.net';

/** @param {string} html */
const withoutAds = (html) => html.replace(/<link\b[^>]*>/gi, '').replace(/<html[^>]*>/i, (tag) => tag + '<meta http-equiv="Content-Security-Policy" content="' + POLICY + '">');

/**
 * The chapters a script lists, as [{"kxN":"487","kxT":null}, …] or [["487",null], …]. The site
 * renames the keys now and then, so the number is the first that holds one in every entry.
 * @param {string} script @returns {{ n: string, title: string }[]}
 */
function listedIn(script) {
  const json = /=\s*(\[[[{].*[\]}]\])\s*[;.]/.exec(script)?.[1];
  if (!json) return [];
  /** @type {Record<string, unknown>[]} a pair's keys are 0 and 1 */
  let list;
  try {
    list = JSON.parse(json);
  } catch (_) {
    return [];
  }
  const key = Object.keys(list[0]).find((k) => list.every((c) => typeof c[k] === 'string' && /^\d+(\.\d+)?$/.test(String(c[k]))));
  if (!key) return [];
  return list.map((c) => ({ n: String(c[key]), title: String(Object.entries(c).find(([k, v]) => k !== key && typeof v === 'string')?.[1] || '').trim() }));
}

/** @param {string[][]} list @param {string} name */
const valueOf = (list, name) => list.find(([, n]) => tagName(n) === name)?.[0];

/** @type {Hon.Extension<number>} */
var extension = {
  manifest: {
    id: 'com.kumanga',
    name: 'KuManga',
    version: VERSION,
    support: 'https://github.com/mtgims/hon-extensions',
    api: 1,
    description: 'Search, read and download manga, manhwa and manhua in Spanish from kumanga.com, chapter by chapter',
    icon: 'data:image/webp;base64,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',
    site: SITE + '/',
    languages: ['es'],
    hosts: ['kumanga.com'],
    // Mihon's extension keeps to two requests a second.
    rateLimits: [{ host: 'kumanga.com', requests: 2, seconds: 1 }],
    // Its picture servers send a request without it on to a notice against hotlinking.
    images: PICTURE_HOSTS.map((host) => ({ host, headers: { Referer: SITE + '/' } })),
    links: [{ match: '^https?://(?:www\\.)?kumanga\\.com/manga/(\\d+)(?:[/?#]|$)', id: '$1' }],
    feeds: [
      { key: 'latest', label: 'Latest chapters' },
      { key: 'top', label: 'Top' },
    ],
    filters: [
      {
        key: 'types', type: 'multiselect', label: 'Type', default: [], help: 'None picked = any',
        options: TYPES.map(([value, label]) => ({ value, label })),
      },
      {
        key: 'status', type: 'multiselect', label: 'Status', default: [], help: 'None picked = any',
        options: STATUSES.map(([value, label]) => ({ value, label })),
      },
    ],
    capabilities: ['suggest'],
  },

  /** @param {Hon.Query} q @param {number | null} cursor @returns {Promise<Hon.Page<number>>} */
  async search(q, cursor) {
    if (q.feed === 'latest' || q.feed === 'top') {
      const r = await get('/');
      const rows = q.feed === 'latest'
        ? await r.select('.update_item h4 a', { href: '@href', title: '' })
        : await r.select('.s_general a.s_atag2', { href: '@href', title: '' });
      /** @type {Map<string, Hon.Item>} */
      const seen = new Map();
      for (const row of rows) {
        const id = idOf(row.href);
        if (id && !seen.has(id)) seen.set(id, brief(id, row.title || ''));
      }
      return { items: [...seen.values()] };
    }
    const page = cursor || 1;
    const f = q.filters || {};
    /** @param {ExtensionHost.Json | undefined} v @returns {string[]} */
    const list = (v) => (Array.isArray(v) ? v.map(String) : []);
    const types = list(f.types), statuses = list(f.status);
    /** @type {string[]} */
    const genres = [];
    for (const t of q.include) {
      const at = t.indexOf(':'), ns = at < 0 ? 'tag' : t.slice(0, at), name = tagName(at < 0 ? t : t.slice(at + 1));
      const g = (ns === 'tag' || ns === 'genre') && valueOf(GENRES, name);
      const ty = ns === 'type' && valueOf(TYPES, name), st = ns === 'status' && valueOf(STATUSES, name);
      if (g) genres.push(g);
      else if (ty) types.push(ty);
      else if (st) statuses.push(st);
      // Hon applies left-out tags through the user's own rules.
      else throw host.error('site', 'KuManga has no tag "' + t + '".');
    }
    const query = Object.entries({
      keywords: q.text.trim(),
      types: [...new Set(types)].join('-'),
      status: [...new Set(statuses)].join('-'),
      categories: genres.join('-'),
    }).filter(([, v]) => v).map(([k, v]) => k + '=' + encodeURIComponent(v) + '&').join('');
    /** @param {number} n */
    const listPage = (n) => '/mangalist?' + query + 'page=' + n;
    const r = await get(listPage(page), page > 1 ? listPage(page - 1) : '/');
    // The card's heading is cut short; the cover's alt has the whole title. The site renames
    // its classes now and then (kk_s_li became kk_s_eli), so the cards are found by their links.
    const rows = await r.select('li[class^="kk_s_"]', { href: 'a[href*="/manga/"]@href', alt: 'img@alt', title: 'h3', img: 'img@data-src' });
    /** @type {Hon.Item[]} */
    const items = rows.flatMap((row) => {
      const id = idOf(row.href);
      if (!id) return [];
      return [{ ...brief(id, row.alt || row.title || ''), thumb: row.img || cover(id) }];
    });
    const more = (await r.select('.section-nav-pagination a[href] .fa-chevron-right')).length > 0;
    return { items, next: more ? page + 1 : null };
  },

  /** @param {string} id @returns {Promise<Hon.Item>} */
  async item(id) {
    const r = await get('/manga/' + id);
    const [d] = await r.select('body', {
      title: 'h1.media-name__main', small: 'h1.media-name__main small', alt: '.media-name__alt', cover: '.media-sidebar__cover img@data-src',
      description: '#idesc', genres: ['.media-cats a'], url: 'meta[property="og:url"]@content',
    });
    if (!d?.title) throw host.error('notFound', 'Not on KuManga (removed, or a wrong link).');
    const title = d.small && d.title.endsWith(d.small) ? d.title.slice(0, -d.small.length).trim() : d.title.trim();
    const info = await r.select('.media-info-list__item', { k: '.media-info-list__title', v: '.media-info-list__value' });
    /** @param {string} k */
    const fact = (k) => String(info.find((x) => String(x.k || '').startsWith(k))?.v || '').trim();
    const tags = d.genres.map((g) => 'tag:' + tagName(g));
    if (fact('Tipo')) tags.push('type:' + tagName(fact('Tipo')));
    if (fact('Estado')) tags.push('status:' + tagName(fact('Estado')));
    // By the link, not its class (media-chapter__link became media-chapter__elink).
    const rows = await r.select('.media-chapter a[href*="/capitulo/"]', { href: '@href', line: '.media-chapter__name' });
    /** @type {Map<string, Hon.Chapter>} */
    const chapters = new Map();
    for (const row of rows) {
      const n = /\/capitulo\/([^/?#]+)/.exec(String(row.href || ''))?.[1];
      const sub = String(row.line || '').replace(/\s+/g, ' ').trim().replace(/^Cap[ií]tulo\s+\d+(?:\.\d+)?\s*/i, '');
      if (n && !chapters.has(n)) chapters.set(n, { id: n, title: sub, number: chapterNumber(n), language: 'es' });
    }
    // Only the latest 15 are links; a script has the older ones.
    for (const { js } of await r.select('script', { js: '' })) {
      for (const { n, title: name } of listedIn(String(js || ''))) {
        if (!chapters.has(n)) chapters.set(n, { id: n, title: name, number: chapterNumber(n), language: 'es' });
      }
    }
    const year = Number(fact('Año'));
    const alts = String(d.alt || '').split(', ').map((x) => x.trim()).filter((x) => x && x !== title);
    const description = String(d.description || '').trim();
    return {
      id,
      title,
      altTitle: alts[0],
      altTitles: alts,
      thumb: d.cover || cover(id),
      url: d.url || SITE + '/manga/' + id,
      kind: 'series',
      category: fact('Tipo') || undefined,
      tags: [...new Set(tags)],
      posted: year > 1900 ? year + '-01-01' : undefined,
      description: [description === 'Sin descripción.' ? '' : description, alts.length ? 'Also known as: ' + alts.join(' · ') : '']
        .filter(Boolean).join('\n\n') || undefined,
      chapters: [...chapters.values()].sort((a, b) => (a.number ?? 0) - (b.number ?? 0)),
    };
  },

  /** @param {{ id: string, chapter: string | null }} req @returns {Promise<Hon.Image[]>} */
  async pages(req) {
    if (!req.chapter) throw host.error('site', 'Pick a chapter of this series.');
    // A chapter's address leads to its upload (/manga/c/N), whose reader is /manga/leer/N, or
    // shows a Read button for each when several groups uploaded it.
    const series = '/manga/' + req.id, chapter = series + '/capitulo/' + req.chapter;
    const r = await host.fetch(SITE + chapter, { redirect: 'manual', headers: { Referer: SITE + series } });
    let from = series, upload = /\/manga\/c\/(\d+)/.exec(r.headers.location || '')?.[1];
    if (!upload) {
      const [read] = await (await checked(r)).select('a#leer, a.readButton', { href: '@href' });
      upload = /manga\/(?:leer|c)\/(\d+)/.exec(String(read?.href || ''))?.[1];
      from = chapter;
    }
    // Some chapters the site lists open its own error page ("¡Oops! ¡Error nuestro!").
    if (!upload) throw host.error('site', 'KuManga has no upload of this chapter: its own page for it shows an error.');
    // The site takes whoever opens its reader from nowhere for a bot, and hides its titles from them.
    await get('/manga/c/' + upload, from);
    const reader = '/manga/leer/' + upload;
    const html = await (await get(reader, '/manga/c/' + upload)).text();
    const list = await host.browser.run({ url: SITE + reader, html: withoutAds(html), expression: PAGES_JS, timeout: 30000 });
    if (!Array.isArray(list) || !list.length) throw host.error('site', 'KuManga\'s reader gave no pages for this chapter.');
    return list.map((src) => pageImage(String(src)));
  },

  /** @param {string} text */
  async suggest(text) {
    const t = tagName(text);
    if (!t) return [];
    return [
      ...GENRES.map(([, n]) => 'tag:' + tagName(n)), ...TYPES.map(([, n]) => 'type:' + tagName(n)), ...STATUSES.map(([, n]) => 'status:' + tagName(n)),
    ].filter((k) => k.slice(k.indexOf(':') + 1).includes(t)).slice(0, 20).map((tag) => ({ tag }));
  },

  tests: {
    async 'latest chapters list series with covers'() {
      /** @type {Hon.Page} */
      const r = await this.search({ text: '', include: [], exclude: [], sort: '', feed: 'latest', minPages: 0, maxPages: 0, filters: {} }, null);
      if (r.items.length < 10) throw new Error('only ' + r.items.length + ' listed');
    },
    async 'a series opens with chapters, and a chapter has pages'() {
      /** @type {Hon.Page} */
      const r = await this.search({ text: '', include: [], exclude: [], sort: '', feed: 'top', minPages: 0, maxPages: 0, filters: {} }, null);
      // The page itself has the latest 15 chapters: one of the first five titles must have more.
      let item;
      for (const i of r.items.slice(0, 5)) {
        item = await this.item(i.id);
        if (item.chapters?.length > 15) break;
      }
      if (!item?.chapters?.length) throw new Error('no chapters');
      if (item.chapters.length <= 15) throw new Error('only the latest chapters of the first five titles');
      const pages = await this.pages({ id: item.id, chapter: item.chapters[item.chapters.length - 1].id });
      if (!pages.length) throw new Error('no pages');
    },
  },
};

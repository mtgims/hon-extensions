// @ts-check
// KuManga (kumanga.com), from its HTML pages. Its reader builds the page list in obfuscated
// script, so pages come from the reader run in a hidden browser page.

const VERSION = '1.0.0';
const SITE = 'https://www.kumanga.com';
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

/** @param {string} path @param {ExtensionHost.FetchOptions['query']} [query] */
async function get(path, query) {
  return checked(await host.fetch(SITE + path, { query }));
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

/** A page's address: some go through an image proxy with the real one in hex. @param {string} src */
function pageUrl(src) {
  let url = String(src || '').trim();
  if (url.startsWith('//')) url = 'https:' + url;
  else if (url.startsWith('/')) url = SITE + url;
  const hex = /[?&]src=((?:[0-9a-fA-F]{2})+)(?:&|$)/.exec(url)?.[1];
  if (hex) {
    const decoded = hex.match(/../g)?.map((h) => String.fromCharCode(parseInt(h, 16))).join('') || '';
    if (/^https?:\/\//.test(decoded)) return decoded;
  }
  return url;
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
    icon: 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAIAAAACACAYAAADDPmHLAAAEMElEQVR42u3dv4sdVRwF8Lnf751Zsk8Liw02KbRIsRAsBCsVQQgEkSSVhVjZrRZGsBYLK3800bWxs0wTAsEUitiEEILGwlVEwV8ggc0zwSXv7c6de/0Pzl0YHrN6zqc982bufZx34c2bN9M0IiIiIiIiIsIiTD2Asdq2fQflfd+/PfUYjzKbegAyLRWAnApATgUgpwKQUwHIqQDkqucBuhjfRPlQhlPwAMFvojyl9AnK2zb+gvK+T4+j3N3/RHkp5RYef5ijfC3GSyh/sL9/rRlhc3PzIZTv7Ozsjdm/VgByKgA5FYCcCkBOBSCnApBTAciFtvWLaIOU8usod/erKM85v1AZQ668/j9dUnffQXkp5WRl/hHlZnaA8vX19Sfg66d+g2RaKgA5FYCcCkBOBSCnApBTAcgFM/sObWAh/IjyNAwvobxt269Q3vf9c1O/CVNy9zso395+9QTKt7Y+hddblNL8hnKtAORUAHIqADkVgJwKQE4FIKcCkAtmdgNtYGbwe2qM9gfKl8uD16ae5FEWAv5rxmw2ewbli8XiRZSXUp5HuVYAcioAORWAnApATgUgpwKQUwHIBXf/GG2Qc95CeSll6jn8r5nZPygPIfyA8lLKfbj/qSco01IByKkA5FQAcioAORWAnApALmxsbDyKNtjd3f0L5as+D1D7vdxC+Layg+8r4z+N8pzz8ZVOcMVijBdQrhWAnApATgUgpwKQUwHIqQDkVABy1ecFmNkXKM85w+vOa9/jo/tllPcpnR8zwWNddw5u4PYhiheL5WNw/BHexq9JKY0ZfpWZwech5Jzh/QW0ApBTAcipAORUAHIqADkVgJwKQC7WNggh/D7mAGtra2+hfLlcvr/KCeYQnkJ5Ouj/Rrm7w+shotlPKLeuuw1zs1nl/XkX5SGEK2PeH60A5FQAcioAORWAnApATgUgpwKQO8x5AHy/ebN9lNe+58cY4X0EU0ofVYb4Cgpns9lnKN/b27tbOT7848NB6j9Aec7lycr4v0GhmdXOA/zajKAVgJwKQE4FIKcCkFMByKkA5FQActXzAO7+Ncpzzm+MGUDO+R4+vi1RPgx5F+Xz+fzpyhDg7/Fm9gDltdsjxBjhh+wQ/xuYo7Drui/H7F8rADkVgJwKQE4FIKcCkFMByKkA5Kr3B6hxd3hd/TAMj0w5QXd/D+U555MoL6WcnXj88HkBwzA8PGb/WgHIqQDkVAByKgA5FYCcCkBOBSBXvR6gxj3A++yZtZ+jvO/7M6ucoLtfR3kp5edKvsrhNW2Lr7dommYbhcMw7vhaAcipAORUAHIqADkVgJwKQE4FIDf6eoCatm1fhgMIzbOVXfQozLl0KDezDr8+j/qib4Y/Q4d47uA1FKaULo4ZX3X8q9y5HH0qADkVgJwKQE4FIKcCkFMBRERERERERERI/AsZIfU481nuDQAAAABJRU5ErkJggg==',
    site: SITE + '/',
    languages: ['es'],
    hosts: ['kumanga.com'],
    // Mihon's extension keeps to two requests a second.
    rateLimits: [{ host: 'kumanga.com', requests: 2, seconds: 1 }],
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
    const r = await get('/mangalist', {
      keywords: q.text.trim() || null,
      types: types.length ? [...new Set(types)].join('-') : null,
      status: statuses.length ? [...new Set(statuses)].join('-') : null,
      categories: genres.length ? genres.join('-') : null,
      page,
    });
    const rows = await r.select('li.km-li-crd', { click: '@onclick', title: '.km-title-p-card', img: 'img.km-img-crd@src' });
    /** @type {Hon.Item[]} */
    const items = rows.flatMap((row) => {
      const id = idOf(/'([^']*)'/.exec(String(row.click || ''))?.[1]);
      if (!id) return [];
      return [{ ...brief(id, row.title || ''), thumb: row.img || cover(id) }];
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
    const rows = await r.select('.media-chapters-list a.media-chapter__link', { href: '@href', name: '.media-chapter__name strong', sub: '.media-chapter__name .no_mobil' });
    /** @type {Map<string, Hon.Chapter>} */
    const chapters = new Map();
    for (const row of rows) {
      const n = /\/capitulo\/([^/?#]+)/.exec(String(row.href || ''))?.[1];
      if (n && !chapters.has(n)) chapters.set(n, { id: n, title: String(row.sub || '').trim(), number: chapterNumber(row.name || n), language: 'es' });
    }
    // Long series list only their latest chapters as links; the rest come in a script.
    const others = /OTHER_CHAPTERS\s*=\s*(\[[\s\S]*?\])\s*;/.exec(await r.text())?.[1];
    if (others) {
      for (const c of JSON.parse(others)) {
        const n = String(c.NumCap || '');
        if (n && !chapters.has(n)) chapters.set(n, { id: n, title: String(c.title || '').trim(), number: chapterNumber(n), language: 'es' });
      }
    }
    const year = Number(fact('Año'));
    const alts = String(d.alt || '').split(', ').map((x) => x.trim()).filter((x) => x && x !== title);
    const description = String(d.description || '').trim();
    return {
      id,
      title,
      altTitle: alts[0],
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
    // A chapter's address leads to its upload (/manga/c/N), whose reader is /manga/leer/N.
    const r = await host.fetch(SITE + '/manga/' + req.id + '/capitulo/' + req.chapter, { redirect: 'manual' });
    let upload = /\/manga\/c\/(\d+)/.exec(r.headers.location || '')?.[1];
    if (!upload) {
      const [read] = await (await checked(r)).select('a#leer, a.readButton', { href: '@href' });
      upload = /manga\/leer\/(\d+)/.exec(String(read?.href || ''))?.[1];
    }
    // Some chapters the site lists open its own error page ("¡Oops! ¡Error nuestro!").
    if (!upload) throw host.error('site', 'KuManga has no upload of this chapter: its own page for it shows an error.');
    const list = await host.browser.run({ url: SITE + '/manga/leer/' + upload, expression: PAGES_JS, timeout: 30000 });
    if (!Array.isArray(list) || !list.length) throw host.error('site', 'KuManga\'s reader gave no pages for this chapter.');
    return list.map((s) => pageUrl(String(s)));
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
      const item = await this.item(r.items[0].id);
      if (!item.chapters?.length) throw new Error('no chapters');
      const pages = await this.pages({ id: item.id, chapter: item.chapters[item.chapters.length - 1].id });
      if (!pages.length) throw new Error('no pages');
    },
  },
};

// For the offline tests.
var kumangaInternals = { idOf, cover, pageUrl, chapterNumber };

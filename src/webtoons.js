// @ts-check
// WEBTOONS (webtoons.com), the official site: Originals and Canvas, in each language the site
// has. Lists come from its pages, episodes from the API its mobile pages use.

const VERSION = '1.0.5';
const SITE = 'https://www.webtoons.com';
const MOBILE = 'https://m.webtoons.com';
const LANGUAGES = [
  ['en', 'English'], ['es', 'Español'], ['fr', 'Français'], ['de', 'Deutsch'], ['id', 'Bahasa Indonesia'],
  ['th', 'ภาษาไทย'], ['zh-hant', '中文 (繁體)'],
];
/** The site's locale cookie for each language. @type {Record<string, string>} */
const LOCALE = { 'zh-hant': 'zh_TW' };
/** Every series here is a vertical strip, in slices too short for Hon to know it by their shape. */
const STRIP = 'format:webtoon';
const DAYS = ['monday', 'tuesday', 'wednesday', 'thursday', 'friday', 'saturday', 'sunday'];

/** The language the user picked. */
function lang() {
  const l = String(host.settings.language || 'en');
  return LANGUAGES.some(([k]) => k === l) ? l : 'en';
}

/** Mature titles otherwise sit behind an age question; the locale picks the site's language. */
async function cookies() {
  const l = lang();
  const set = await host.cache.get('cookies');
  if (set === l) return;
  for (const [name, value] of [['ageGatePass', 'true'], ['locale', LOCALE[l] || l], ['needGDPR', 'false']]) {
    await host.cookies.set(SITE + '/', { name, value, domain: 'webtoons.com' });
  }
  await host.cache.set('cookies', l, 3600);
}

/** @param {ExtensionHost.Response} r */
async function checked(r) {
  if (r.ok) return r;
  if (r.status === 404) throw host.error('notFound', 'Not on WEBTOONS (removed, or a wrong link).');
  if (r.status === 429) throw host.error('limit', 'WEBTOONS asks to slow down. Try again in a minute.');
  throw host.error('site', 'WEBTOONS answered ' + r.status + '.');
}

/** A page of the site in the chosen language. @param {string} path @param {ExtensionHost.FetchOptions['query']} [query] */
async function page(path, query) {
  await cookies();
  return checked(await host.fetch(SITE + '/' + lang() + '/' + path, { query }));
}

/** An item id: the title number, with "c" in front for Canvas. @param {string | null | undefined} href */
function idFrom(href) {
  const no = /[?&]title_?no=(\d+)/i.exec(String(href || ''))?.[1];
  if (!no) return '';
  return (/\/(?:canvas|challenge)\//.test(String(href)) ? 'c' : '') + no;
}

/** @param {string} id */
const canvas = (id) => id.startsWith('c');
/** @param {string} id */
const titleNo = (id) => id.replace(/^c/, '');
/** @param {string} id */
const listUrl = (id) => SITE + (canvas(id) ? '/challenge' : '') + '/episodeList?titleNo=' + titleNo(id);

/** @param {string} s */
const unescape = (s) => s.replace(/&#39;/g, "'").replace(/&quot;/g, '"').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&amp;/g, '&');

/** The title cards of a list page. @param {ExtensionHost.Response} r @returns {Promise<Hon.Item[]>} */
async function cards(r) {
  const rows = await r.select('.webtoon_list li a, .challenge_lst li a, ul.card_lst li a', {
    href: '@href', title: '.title, .subj', img: 'img@src', alt: 'img@alt', genre: '.genre', author: '.author', mature: '[data-title-unsuitable-for-children]@data-title-unsuitable-for-children',
  });
  /** @type {Hon.Item[]} */
  const items = [];
  const seen = new Set();
  for (const c of rows) {
    const id = idFrom(c.href);
    if (!id || seen.has(id)) continue;
    seen.add(id);
    /** @type {string[]} */
    const tags = [];
    if (c.genre) tags.push('genre:' + c.genre.toLowerCase());
    if (c.author) tags.push('author:' + unescape(c.author).toLowerCase());
    if (c.mature === 'true') tags.push('other:mature');
    tags.push('type:' + (canvas(id) ? 'canvas' : 'originals'));
    tags.push(STRIP);
    items.push({
      id,
      title: unescape(c.title || c.alt || ''),
      thumb: c.img || undefined,
      url: listUrl(id),
      kind: 'series',
      tags,
      category: canvas(id) ? 'Canvas' : 'Originals',
    });
  }
  return items;
}

/** Whether a paged list goes on after the page it shows. @param {ExtensionHost.Response} r */
async function more(r) {
  const current = await r.select('.list_pagination a[aria-current="true"], .paginate a[aria-current="true"]', { n: '' });
  const pages = await r.select('.list_pagination a.pagination, .paginate a.pg_page', { n: '' });
  const at = Number(current[0]?.n || 0);
  return pages.some((p) => Number(p.n) > at) || (await r.select('.paginate a.pg_next, .list_pagination a.next')).length > 0;
}

/**
 * Genres by lowercase name: their Originals page and Canvas tab, in the chosen language; kept a day.
 * @returns {Promise<Record<string, { name: string, originals?: string, canvas?: string }>>}
 */
async function genres() {
  const key = 'genres-' + lang();
  /** @type {Record<string, { name: string, originals?: string, canvas?: string }> | null} */
  let index = await host.cache.get(key);
  if (index) return index;
  index = {};
  const o = await page('genres');
  for (const a of await o.select('a[data-genre][href*="/genres/"]', { href: '@href', name: '' })) {
    const slug = /\/genres\/([^/?#]+)/.exec(String(a.href))?.[1];
    if (slug && a.name) index[a.name.toLowerCase()] = { ...index[a.name.toLowerCase()], name: a.name, originals: slug };
  }
  const c = await page('canvas/list', { genreTab: 'ALL' });
  for (const a of await c.select('a[href*="genreTab="]', { href: '@href', name: '' })) {
    const tab = /genreTab=([A-Z_]+)/.exec(String(a.href))?.[1];
    if (tab && tab !== 'ALL' && a.name && !/^\d+$/.test(a.name)) index[a.name.toLowerCase()] = { ...index[a.name.toLowerCase()], name: a.name, canvas: tab };
  }
  await host.cache.set(key, index, 86400);
  return index;
}

/** @type {Hon.Extension<number>} */
var extension = {
  manifest: {
    id: 'com.webtoons',
    name: 'WEBTOONS',
    version: VERSION,
    support: 'https://github.com/mtgims/hon-extensions',
    api: 1,
    description: 'Read and download Originals and Canvas series from webtoons.com, the official site, in English and six more languages',
    icon: '@icon:webtoons.png',
    site: SITE + '/',
    languages: LANGUAGES.map(([k]) => k),
    hosts: ['webtoons.com'],
    // Pages and covers refuse requests from other sites.
    images: [{ host: 'pstatic.net', headers: { Referer: SITE + '/' } }],
    // Not documented; Mihon's extension keeps the mobile API to one request a second.
    rateLimits: [
      { host: 'm.webtoons.com', requests: 1, seconds: 1 },
      { host: 'www.webtoons.com', requests: 3, seconds: 1 },
    ],
    links: [
      { match: '^https?://(?:www\\.|m\\.)?webtoons\\.com/[a-z-]+/(?!canvas/)[^/]+/[^/]+/(?:list|[^/]+/viewer)\\?(?:.*&)?title_no=(\\d+)', id: '$1' },
      { match: '^https?://(?:www\\.|m\\.)?webtoons\\.com/[a-z-]+/canvas/[^/]+/(?:list|[^/]+/viewer)\\?(?:.*&)?title_no=(\\d+)', id: 'c$1' },
      // The short form this extension gives its titles; the site redirects it.
      { match: '^https?://(?:www\\.|m\\.)?webtoons\\.com/episodeList\\?(?:.*&)?titleNo=(\\d+)', id: '$1' },
      { match: '^https?://(?:www\\.|m\\.)?webtoons\\.com/challenge/episodeList\\?(?:.*&)?titleNo=(\\d+)', id: 'c$1' },
    ],
    settings: [
      {
        key: 'language', type: 'select', label: 'Language', default: 'en',
        help: 'Which edition of the site to read: each language has its own series',
        options: LANGUAGES.map(([value, label]) => ({ value, label })),
      },
      {
        key: 'original', type: 'toggle', label: 'Full-quality pages', default: false,
        help: "The site's pages as uploaded, instead of the slightly compressed copies its reader shows",
      },
    ],
    sorts: [
      { key: 'MANA', label: 'Popularity' },
      { key: 'LIKEIT', label: 'Likes' },
      { key: 'UPDATE', label: 'Latest update' },
    ],
    feeds: [
      { key: 'trending', label: 'Trending' },
      { key: 'popular', label: 'Popular' },
      { key: 'today', label: "Today's updates" },
      { key: 'originals', label: 'Top Originals' },
      { key: 'canvas', label: 'Top Canvas' },
      { key: 'canvasNew', label: 'Canvas: latest updates' },
      { key: 'completed', label: 'Completed Originals' },
    ],
    filters: [
      {
        key: 'kind', type: 'select', label: 'Searched', default: 'originals',
        help: 'Originals are published by the site; Canvas is where anyone can post',
        options: [{ value: 'originals', label: 'Originals' }, { value: 'canvas', label: 'Canvas' }],
      },
      {
        key: 'day', type: 'select', label: 'Update day (Originals)', default: '',
        options: [{ value: '', label: 'Any' }, ...DAYS.map((d) => ({ value: d, label: d[0].toUpperCase() + d.slice(1) })), { value: 'complete', label: 'Completed' }],
      },
    ],
    capabilities: ['suggest'],
  },

  /** @param {Hon.Query} q @param {number | null} cursor @returns {Promise<Hon.Page<number>>} */
  async search(q, cursor) {
    const at = cursor || 1;
    const f = q.filters || {};
    let kind = String(f.kind || 'originals');
    let day = String(f.day || '');
    const text = q.text.trim();
    const sort = q.sort || null;

    const ranking = /** @type {Record<string, string>} */ ({ trending: 'trending', popular: 'popular', originals: 'originals', canvas: 'canvas' })[q.feed];
    if (ranking) return { items: await cards(await page('ranking/' + ranking)), next: null };
    if (q.feed === 'today') day = 'today';
    if (q.feed === 'completed') day = 'complete';
    if (q.feed === 'canvasNew') {
      const r = await page('canvas/list', { genreTab: 'ALL', sortOrder: 'UPDATE', page: at > 1 ? at : null });
      return { items: await cards(r), next: (await more(r)) ? at + 1 : null };
    }

    /** @type {{ name: string, originals?: string, canvas?: string } | undefined} */
    let genre;
    /** @type {string[]} */
    const wanted = [];
    /** @type {string[]} */
    const unwanted = [];
    const index = q.include.length || q.exclude.length ? await genres() : {};
    for (const [given, on] of /** @type {const} */ ([[q.include, true], [q.exclude, false]])) {
      for (const t of given) {
        const i = t.indexOf(':'), ns = i < 0 ? 'genre' : t.slice(0, i), name = (i < 0 ? t : t.slice(i + 1)).trim().toLowerCase();
        if (ns === 'type' && on && (name === 'canvas' || name === 'originals')) kind = name;
        else if ((ns === 'genre' || ns === 'tag') && on && !genre && index[name]) genre = index[name];
        else if ((ns === 'genre' || ns === 'tag') && !index[name]) {
          if (on) throw host.error('site', 'WEBTOONS has no genre "' + t + '".');
        } else (on ? wanted : unwanted).push((ns === 'tag' ? 'genre' : ns) + ':' + name);
      }
    }
    // The site lists one genre at a time; more are checked here on what it lists.
    /** @param {Hon.Item[]} items */
    const keep = (items) => items.filter((it) => wanted.every((t) => it.tags?.includes(t)) && !unwanted.some((t) => it.tags?.includes(t)));

    if (text) {
      const r = await page('search/' + kind, { keyword: text, page: at > 1 ? at : null });
      return { items: keep(await cards(r)), next: (await more(r)) ? at + 1 : null };
    }
    if (day && kind === 'originals' && !genre) {
      // Without a day the site lists its own today's.
      const path = day === 'today' ? 'originals' : 'originals/' + day;
      return { items: keep(await cards(await page(path, { sortOrder: sort || 'UPDATE' }))), next: null };
    }
    if (genre && kind === 'canvas' && !genre.canvas) throw host.error('site', 'Canvas has no genre "' + genre.name + '".');
    if (kind === 'canvas' || (genre && !genre.originals)) {
      const r = await page('canvas/list', { genreTab: genre?.canvas || 'ALL', sortOrder: sort || 'UPDATE', page: at > 1 ? at : null });
      return { items: keep(await cards(r)), next: (await more(r)) ? at + 1 : null };
    }
    if (genre?.originals) return { items: keep(await cards(await page('genres/' + genre.originals, { sortOrder: sort || 'MANA' }))), next: null };
    return { items: keep(await cards(await page('ranking/originals'))), next: null };
  },

  /** @param {string} id @returns {Promise<Hon.Item>} */
  async item(id) {
    if (!/^c?\d+$/.test(id)) throw host.error('notFound', 'Not a WEBTOONS series.');
    await cookies();
    const api = MOBILE + '/api/v1/' + (canvas(id) ? 'canvas' : 'webtoon') + '/' + titleNo(id) + '/episodes';
    const [r, e] = await Promise.all([
      checked(await host.fetch(listUrl(id))),
      host.fetch(api, { query: { pageSize: 99999, readingLanguageCode: canvas(id) ? lang() : null }, headers: { Referer: MOBILE + '/' } }),
    ]);
    const [d] = await r.select('html', {
      title: 'h1.subj, h3.subj', genres: ['.detail_header .info .genre'], author: 'meta[property="com-linewebtoon:webtoon:author"]@content',
      authorArea: '.author_area', summary: '#_asideDetail p.summary', day: '#_asideDetail p.day_info', cover: 'meta[property="og:image"]@content',
      mature: '[data-title-unsuitable-for-children]@data-title-unsuitable-for-children',
    });
    if (!d?.title) throw host.error('site', 'WEBTOONS changed its series page; this extension needs an update.');
    const authors = String(d.author || d.authorArea || '').replace(/author info/i, '').split(/\s*[/,]\s*/).map((s) => s.replace(/\.\.\.$/, '').trim()).filter(Boolean);
    const status = /END|COMPLETED|TERMINÉ|TAMAT|จบแล้ว|完結|ABGESCHLOSSEN|FINALIZADO/i.test(d.day || '') ? 'completed'
      : /UP|EVERY|NOUVEAU|NUEVO|SETIAP|ทุก|每|JEDEN/i.test(d.day || '') ? 'ongoing' : '';
    /** @type {string[]} */
    const tags = [];
    for (const g of d.genres) tags.push('genre:' + g.toLowerCase());
    for (const a of authors) tags.push('author:' + unescape(a).toLowerCase());
    if (status) tags.push('status:' + status);
    if (d.mature === 'true') tags.push('other:mature');
    tags.push('type:' + (canvas(id) ? 'canvas' : 'originals'), STRIP);
    const episodes = (await checked(e).then((x) => x.json())).result?.episodeList || [];
    return {
      id,
      title: unescape(d.title),
      thumb: d.cover || undefined,
      url: listUrl(id),
      kind: 'series',
      tags: [...new Set(tags)],
      category: canvas(id) ? 'Canvas' : 'Originals',
      description: [d.summary ? unescape(d.summary) : '', d.day ? d.day.replace(/^UP\s*/, '').trim() : ''].filter(Boolean).join('\n\n') || undefined,
      chapters: episodes.map((/** @type {any} */ x) => ({
        id: String(x.episodeNo),
        title: unescape(String(x.episodeTitle || 'Episode ' + x.episodeNo)) + (x.hasBgm ? ' ♫' : ''),
        // The site's own running number: seasons and specials count on.
        number: Number(x.episodeNo),
        posted: x.exposureDateMillis || undefined,
        language: lang(),
      })),
    };
  },

  /** @param {{ id: string, chapter: string | null }} req @returns {Promise<Hon.Image[]>} */
  async pages(req) {
    if (!req.chapter) throw host.error('site', 'Pick an episode of this series.');
    // The site sends the reader to the right address from any slug.
    const r = await page((canvas(req.id) ? 'canvas/' : 'x/') + 'x/x/viewer', {
      title_no: titleNo(req.id), episode_no: req.chapter, readingLanguageCode: canvas(req.id) ? lang() : null,
    });
    const urls = (await r.select('#_imageList img', { url: '@data-url' })).map((i) => String(i.url || '')).filter(Boolean);
    if (urls.length) {
      return host.settings.original ? urls.map((u) => u.replace(/([?&])type=q90(&|$)/, (_, a, b) => (b ? a : '')).replace(/[?&]$/, '')) : urls;
    }
    // Motion comics: their layers, from the document the page names.
    const html = await r.text();
    const doc = /documentURL:\s*'([^']+)'/.exec(html)?.[1];
    const base = /jpg:\s*'([^{']*)\{/.exec(html)?.[1];
    if (doc && base) {
      const j = await (await checked(await host.fetch(doc))).json();
      const layers = Object.entries(j.assets?.images || {}).filter(([k]) => k.includes('layer')).map(([, v]) => base + v);
      if (layers.length) return layers;
    }
    throw host.error('site', 'WEBTOONS has no pages for this episode (it may need the app, or to be bought there).');
  },

  /** @param {string} text */
  async suggest(text) {
    const t = text.trim().toLowerCase();
    if (!t) return [];
    const index = await genres();
    return [...Object.keys(index).map((g) => 'genre:' + g), 'type:originals', 'type:canvas', 'status:ongoing', 'status:completed', 'other:mature']
      .filter((k) => k.includes(t))
      .sort((a, b) => Number(!a.split(':')[1].startsWith(t)) - Number(!b.split(':')[1].startsWith(t)) || a.localeCompare(b))
      .slice(0, 20)
      .map((tag) => ({ tag }));
  },

  tests: {
    async 'trending lists series with covers'() {
      /** @type {Hon.Page} */
      const r = await this.search({ text: '', include: [], exclude: [], sort: '', feed: 'trending', minPages: 0, maxPages: 0, filters: {} }, null);
      if (r.items.length < 10) throw new Error('only ' + r.items.length + ' listed');
      if (!r.items.every((i) => i.thumb)) throw new Error('no covers');
    },
    async 'a series opens with episodes, and an episode has pages'() {
      /** @type {Hon.Page} */
      const r = await this.search({ text: '', include: [], exclude: [], sort: '', feed: 'popular', minPages: 0, maxPages: 0, filters: {} }, null);
      // A title can be listed before its first chapter: take the first of five that has some.
      let item;
      for (const i of r.items.slice(0, 5)) {
        item = await this.item(i.id);
        if (item.chapters?.length) break;
      }
      if (!item?.chapters?.length) throw new Error('no episodes');
      const pages = await this.pages({ id: item.id, chapter: item.chapters[0].id });
      if (!pages.length || !String(pages[0]).startsWith('https://')) throw new Error('bad pages');
    },
  },
};

// For the offline tests.
var webtoonsInternals = { idFrom, listUrl, unescape };

// @ts-check
// Ikigai Mangas: /series/?pagina=&generos[]=&estados[]=&tipos[]=, /series/nuevas/, /clasificacion/,
// /buscar/?q= (one page), /series/<name>/?pagina= and /capitulo/<number>/, which leads to its
// reader's own address. Both addresses change now and then. A chapter's page has only its first
// pages, and all of them once its own script has checked the browser (cookie rk, for a day).
// Based on Keiyoushi's extension (Apache-2.0) for what marks a chapter cut short.

const IKIGAI_REVISION = 1;

/** Its genres' numbers, which it shows only on titles' pages. @type {Record<string, string>} */
const IKIGAI_GENRES = {
  '+18': '906409351272792067', 'acción': '906397904327999491', 'adulto': '906409527934582787', 'apocalíptico': '906409378635186179',
  'artes marciales': '906397904169861123', 'aventura': '906397904061530115', 'boys love': '906409351330037763', 'comedia': '906398112851165187',
  'crimen': '1233713882551681027', 'demonios': '906397904115531779', 'drama': '906397903933407235', 'ecchi': '906409370648543235',
  'familia': '906409382485884931', 'fantasía': '906397894348570627', 'harem': '906397904221962243', 'histórico': '906398112923385859',
  'isekai': '906409454067646467', 'josei': '906409501957390339', 'maduro': '906409612041551875', 'magia': '906409459593347075',
  'manga': '1187155307072782337', 'manhua': '1240252084976549891', 'misterio': '906409374254727171', 'psicológico': '906409351382073347',
  'realidad virtual': '906424676182294530', 'recuentos de la vida': '906409508165124099', 'reencarnación': '906409400553046019', 'regresion': '906397894469255171',
  'romance': '906397894527549443', 'seinen': '906397903999959043', 'shonen': '906398112991150083', 'shoujo': '906397894408372227',
  'sistema': '906409408107216899', 'smut': '906409419999641603', 'supernatural': '906410027513937923', 'supervivencia': '906409454130921475',
  'thriller': '1228686020846092291', 'transmigración': '906409378688663555', 'vida escolar': '906409508232822787', 'yaoi': '906409432216403971',
};

/** @param {{ file: string, id: string, name: string, site: string, readers: string[], languages: string[], about: string, icon?: string, rev?: number }} c @returns {Hon.Extension<number>} */
function ikigai(c) {
  const SITE = c.site;
  const BARE = SITE.replace(/^https?:\/\//, '');
  const REF = { Referer: SITE + '/' };
  // Its image servers refuse a request that doesn't say it is for an image.
  const IMAGE = { ...REF, Accept: 'image/avif,image/webp,image/*,*/*;q=0.8', 'Sec-Fetch-Dest': 'image', 'Sec-Fetch-Mode': 'no-cors', 'Sec-Fetch-Site': 'cross-site' };
  const gone = () => host.error('notFound', 'Not on ' + c.name + ' (removed, or a wrong link).');
  /** @param {Array<[string, string]>} list */
  const options = (list) => list.map(([value, label]) => ({ value, label }));

  /** @param {string} url @param {ExtensionHost.FetchOptions['query']} [query] */
  async function get(url, query) {
    const r = await host.fetch(url, { query, headers: REF });
    if (r.status === 404) throw gone();
    if (r.status === 429) throw host.error('limit', c.name + ' asks to slow down. Try again in a minute.');
    if (!r.ok) throw host.error('site', c.name + ' answered ' + r.status + '.');
    return r;
  }
  const seriesUrl = (/** @type {string} */ id) => SITE + '/series/' + id + '/';

  return {
    manifest: {
      id: c.id,
      name: c.name,
      version: '1.' + IKIGAI_REVISION + '.' + (c.rev || 0),
      support: 'https://github.com/mtgims/hon-extensions',
      api: 1,
      description: c.about + ' from Ikigai',
      icon: c.icon,
      site: SITE + '/',
      languages: c.languages,
      hosts: [BARE, ...c.readers],
      rateLimits: [{ host: BARE, requests: 2, seconds: 1 }],
      links: [{ match: '^https?://visualikigai\\.cmpunjabrashancard\\.pk/series/(?!nuevas)([^/?#]+)', id: '$1' }],
      feeds: [
        { key: 'latest', label: 'Latest updates' },
        { key: 'popular', label: 'Ranking' },
        { key: 'new', label: 'Recently added' },
      ],
      filters: [
        { key: 'type', type: 'select', label: 'Type', default: '', options: options([['', 'Any'], ['comic', 'Comic'], ['manga', 'Manga'], ['novel', 'Novel']]) },
        { key: 'status', type: 'select', label: 'Status', default: '', options: options([['', 'Any'], ['911437469204086787', 'Ongoing'], ['906409532796731395', 'Completed'], ['906426661911756802', 'Cancelled']]) },
      ],
      capabilities: ['suggest'],
    },

    async search(q, cursor) {
      const page = cursor || 1;
      const text = q.text.trim(), f = q.filters;
      if (text && (q.include.length || f.type || f.status)) throw host.error('site', c.name + ' can’t search a title together with a genre or a filter.');
      /** @type {Record<string, string | number | string[]>} */
      const p = page > 1 ? { pagina: page } : {};
      let path = '/series/';
      if (q.feed === 'popular') path = '/clasificacion/';
      else if (q.feed === 'new') path = '/series/nuevas/';
      else if (text) {
        path = '/buscar/';
        p.q = text;
      } else {
        const ids = q.include.map((t) => {
          const id = /^(?:genre:|tag:|[^:]*$)/.test(t) ? IKIGAI_GENRES[tagName(t.slice(t.indexOf(':') + 1))] : '';
          if (!id) throw host.error('site', c.name + ' has no genre "' + t + '".');
          return id;
        });
        if (ids.length) p['generos[]'] = ids;
        if (f.type) p['tipos[]'] = String(f.type);
        if (f.status) p['estados[]'] = String(f.status);
      }
      const r = await get(SITE + path, p);
      /** @type {Map<string, Hon.Item>} */
      const seen = new Map();
      for (const row of await r.select('a[href*="/series/"]', { href: '@href', title: 'h3, h2', name: 'img@alt', ...imgFields('img') })) {
        const id = /\/series\/([^/?#]+)\/$/.exec(String(row.href || ''))?.[1];
        const title = clean(row.title) || clean(row.name), cover = bestImage(row, SITE + '/');
        if (id && id !== 'nuevas' && title && cover && !seen.has(id)) seen.set(id, { id, title, url: seriesUrl(id), kind: 'series', thumb: { url: cover, headers: IMAGE } });
      }
      const more = (await r.select('a[href*="pagina=' + (page + 1) + '"]')).length > 0;
      return { items: [...seen.values()], next: more && seen.size ? page + 1 : null };
    },

    async item(id) {
      const url = seriesUrl(id);
      let r = await get(url);
      const [d] = await r.select('html', { title: 'h1', about: 'h1 ~ p', cover: 'img[alt^="Portada de"]@src' });
      const title = clean(d?.title);
      if (!title) throw gone();
      /** @type {string[]} */
      const tags = [];
      for (const [kind, key] of [['genre', 'generos'], ['type', 'tipos'], ['status', 'estados']]) {
        for (const a of await r.select('a[href*="?' + key + '[]="]')) if (clean(a.text)) tags.push(kind + ':' + tagName(a.text || ''));
      }
      /** @type {Hon.Chapter[]} */
      const chapters = [];
      for (let page = 1; ; page++) {
        const before = chapters.length;
        for (const row of await r.select('li a[href*="/capitulo/"]', { href: '@href', name: 'h3', time: 'time@datetime' })) {
          const ch = /\/capitulo\/(\d+)/.exec(String(row.href || ''))?.[1];
          const name = clean(row.name);
          if (!ch || !name || chapters.some((x) => x.id === ch)) continue;
          const date = /[A-Z][a-z]{2} \d{1,2} \d{4}/.exec(String(row.time || ''))?.[0];
          chapters.push({ id: ch, title: name, number: chapterNumber(name, ''), posted: parseDate(date), language: 'es' });
        }
        if (chapters.length === before || !(await r.select('a[href*="pagina=' + (page + 1) + '"]')).length) break;
        r = await get(url, { pagina: page + 1 });
      }
      chapters.reverse();
      readingOrder(chapters);
      return {
        id, title, url, kind: 'series', chapters,
        thumb: d.cover ? { url: resolveUrl(d.cover, url), headers: IMAGE } : undefined,
        tags: [...new Set(tags)],
        description: clean(d.about) || undefined,
      };
    },

    async pages(req) {
      if (!req.chapter) throw host.error('site', 'Pick a chapter of this series.');
      const url = SITE + '/capitulo/' + req.chapter + '/';
      const cut = async (/** @type {ExtensionHost.Response} */ r) => (await r.select('section[aria-label="Resto del capítulo"]')).length > 0;
      let r = await get(url);
      if (await cut(r)) {
        await host.browser.check(r.url.replace(/[?#].*$/, ''), { cookies: ['rk'] });
        r = await get(url);
        if (await cut(r)) throw host.error('site', c.name + ' gave only the first pages of this chapter. Try again in a minute.');
      }
      const urls = (await r.select('#reader-pages img[alt^="Página"]', imgFields(''))).map((i) => bestImage(i, url, 5000)).filter((u) => !!u);
      if (!urls.length) throw host.error('site', c.name + ' has no pages for this chapter. A novel’s are text.');
      return urls.map((u) => ({ url: /** @type {string} */ (u), headers: IMAGE }));
    },

    async suggest(text) {
      const t = plain(tagName(text));
      return Object.keys(IKIGAI_GENRES).filter((g) => plain(g).includes(t)).slice(0, 20).map((g) => ({ tag: 'genre:' + g }));
    },

    tests: {
      async 'the latest list has covers, and a series opens with chapters and pages'() {
        const r = await this.search(query({ feed: 'latest' }), null);
        if (r.items.length < 10) throw new Error('only ' + r.items.length + ' listed');
        await opensOne(this, r.items, 'last');
      },
    },
  };
}

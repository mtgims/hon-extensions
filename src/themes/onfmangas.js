// @ts-check
// ONF Mangas: /mangas.php?page=&q=&tab=&generos[]=, /manga/<number>/<name> with every chapter as
// data in its script, /lector/<number>/<name> and /reader_pages.php.
// Based on Keiyoushi's extension (Apache-2.0) for the headers its reader's request needs.

const ONFMANGAS_REVISION = 1;

/** @param {{ file: string, id: string, name: string, site: string, languages: string[], about: string, icon?: string, rev?: number }} c @returns {Hon.Extension<number>} */
function onfmangas(c) {
  const SITE = c.site;
  const BARE = SITE.replace(/^https?:\/\//, '');
  const REF = { Referer: SITE + '/' };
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
  // An id is "<number>/<name>".
  const seriesUrl = (/** @type {string} */ id) => SITE + '/manga/' + id;

  /** Its genres' numbers, by name, from the catalogue's own form. @returns {Promise<Record<string, string>>} */
  async function genres() {
    /** @type {Record<string, string> | null} */
    const kept = await host.cache.get('genres');
    if (kept) return kept;
    /** @type {Record<string, string>} */
    const list = {};
    for (const row of await (await get(SITE + '/mangas.php')).select('label:has(input[name="generos[]"])', { id: 'input@value', name: '' })) {
      const name = tagName(row.name || '');
      if (name && row.id && !list[name]) list[name] = String(row.id);
    }
    if (Object.keys(list).length) await host.cache.set('genres', list, 86400);
    return list;
  }

  return {
    manifest: {
      id: c.id,
      name: c.name,
      version: '1.' + ONFMANGAS_REVISION + '.' + (c.rev || 0),
      support: 'https://github.com/mtgims/hon-extensions',
      api: 1,
      description: c.about + ' from ' + BARE,
      icon: c.icon,
      site: SITE + '/',
      languages: c.languages,
      hosts: [BARE],
      rateLimits: [{ host: BARE, requests: 2, seconds: 1 }],
      links: [{ match: '^https?://(?:www\\.)?onfmangas\\.com/manga/(\\d+/[^/?#]+)', id: '$1' }],
      feeds: [{ key: 'latest', label: 'Latest updates' }],
      filters: [
        { key: 'tab', type: 'select', label: 'Section', default: '', options: options([['', 'Any'], ['manga', 'Manga'], ['manhwa', 'Manhwa'], ['yuri', 'Yuri'], ['yaoi', 'Yaoi']]) },
      ],
      capabilities: ['suggest'],
    },

    async search(q, cursor) {
      const page = cursor || 1;
      /** @type {Record<string, string | number | string[]>} */
      const p = page > 1 ? { page } : {};
      if (q.text.trim()) p.q = q.text.trim();
      if (q.filters.tab) p.tab = String(q.filters.tab);
      const ids = [];
      for (const t of q.include) {
        const id = /^(?:genre:|tag:|[^:]*$)/.test(t) ? (await genres())[tagName(t.slice(t.indexOf(':') + 1))] : '';
        if (!id) throw host.error('site', c.name + ' has no genre "' + t + '".');
        ids.push(id);
      }
      if (ids.length) p['generos[]'] = ids;
      const r = await get(SITE + '/mangas.php', p);
      /** @type {Map<string, Hon.Item>} */
      const seen = new Map();
      for (const row of await r.select('article.manga-card', { href: 'a[href^="/manga/"]@href', alt: 'img@alt', cover: 'img@src', type: '.card-badge' })) {
        const id = /\/manga\/(\d+\/[^/?#]+)/.exec(String(row.href || ''))?.[1];
        const title = clean(row.alt).replace(/^Portada de /, '');
        if (id && title && !seen.has(id)) seen.set(id, { id, title, url: seriesUrl(id), kind: 'series', category: clean(row.type) || undefined, thumb: row.cover ? { url: resolveUrl(row.cover, SITE + '/'), headers: REF } : undefined });
      }
      const more = (await r.select('a[href*="page=' + (page + 1) + '"]')).length > 0;
      return { items: [...seen.values()], next: more && seen.size ? page + 1 : null };
    },

    async item(id) {
      const url = seriesUrl(id);
      const r = await get(url);
      const [d] = await r.select('html', { title: 'h1.manga-title', cover: 'img.manga-poster@src', about: '#mangaSynopsisText', type: '.manga-type-pill', state: '.manga-status-pill' });
      const title = clean(d?.title);
      if (!title) throw gone();
      const tags = (await r.select('a.genre-tag')).map((a) => 'genre:' + tagName(a.text || ''));
      for (const a of await r.select('a.author-link')) if (clean(a.text) && !/^desconocido$/i.test(clean(a.text))) tags.push('author:' + tagName(a.text || ''));
      if (clean(d.type)) tags.push('type:' + tagName(d.type || ''));
      if (clean(d.state)) tags.push('status:' + tagName(d.state || ''));
      const data = /chaptersData\s*=\s*(\[[\s\S]*?\]);\s*(?:const|let|var|<\/script)/.exec(await r.text())?.[1];
      /** @type {Hon.Chapter[]} */
      const chapters = [];
      for (const first of data ? JSON.parse(data) : []) {
        for (const v of [first, ...(first.otras_versiones || [])]) {
          const ch = /\/lector\/([^?#]+)/.exec(String(v.url || ''))?.[1];
          if (!ch || chapters.some((x) => x.id === ch)) continue;
          const number = Number(v.numero ?? first.numero), name = clean(v.titulo_str || v.titulo);
          chapters.push({
            id: ch, title: name || 'Capítulo ' + number, number: Number.isFinite(number) ? number : undefined, language: 'es',
            posted: v.fecha_subida ? String(v.fecha_subida).replace(' ', 'T') : undefined,
            groups: (v.grupos_list || []).map((/** @type {any} */ g) => clean(g.nombre)).filter(Boolean),
          });
        }
      }
      chapters.sort((x, y) => (x.number ?? 0) - (y.number ?? 0));
      return {
        id, title, url, kind: 'series', chapters,
        thumb: d.cover ? { url: resolveUrl(d.cover, url), headers: REF } : undefined,
        tags: [...new Set(tags)],
        description: clean(d.about) || undefined,
      };
    },

    async pages(req) {
      if (!req.chapter) throw host.error('site', 'Pick a chapter of this series.');
      const url = SITE + '/lector/' + req.chapter;
      // The page carries a ticket, which its script trades for the list of images.
      const html = await (await get(url)).text();
      const ticket = /onfReaderPagesPromise[\s\S]*?\}\)\("([^"]+)"\)/.exec(html)?.[1];
      if (!ticket) throw host.error('site', c.name + ' has no pages for this chapter.');
      const r = await host.fetch(SITE + '/reader_pages.php', {
        method: 'POST', json: { access: ticket },
        headers: { Referer: url, Origin: SITE, Accept: 'application/json', 'Sec-Fetch-Dest': 'empty', 'Sec-Fetch-Mode': 'cors', 'Sec-Fetch-Site': 'same-origin' },
      });
      if (!r.ok) throw host.error('site', c.name + ' answered ' + r.status + ' for this chapter’s pages.');
      const urls = ((await r.json()).pages || []).map((/** @type {any} */ p) => p?.src || p?.fallback).filter(Boolean);
      if (!urls.length) throw host.error('site', c.name + ' has no pages for this chapter.');
      return urls.map((/** @type {string} */ u) => {
        const at = resolveUrl(u, url);
        return at.startsWith(SITE + '/') ? { url: at, headers: { Referer: url } } : { url: at };
      });
    },

    async suggest(text) {
      const t = tagName(text);
      return Object.keys(await genres()).filter((g) => g.includes(t)).slice(0, 20).map((g) => ({ tag: 'genre:' + g }));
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

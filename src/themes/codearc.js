// @ts-check
// Code Arc (mangas.codearctraducciones.com, Next.js): /list and /ranking pages, a search API by
// name, and series whose data is in the page. Its pages answer only to a reader pass, a cookie the
// site gives in its own reader once it has checked the browser.
// Where the lists, the series data and the page API are: from Keiyoushi's Code Arc extension
// (https://github.com/keiyoushi/extensions-source, Apache License 2.0).

const CODEARC_REVISION = 1;

/** @param {{ file: string, id: string, name: string, site: string, languages: string[], about: string, icon?: string, rev?: number }} c @returns {Hon.Extension<number>} */
function codearc(c) {
  const SITE = c.site;
  const BARE = SITE.replace(/^https?:\/\/(?:www\.)?/, '');
  const DOMAIN = BARE.split('.').slice(-2).join('.');
  const PASS = 'codearc_reader';
  const gone = () => host.error('notFound', 'Not on ' + c.name + ' (removed, or a wrong link).');
  const seriesUrl = (/** @type {string} */ id) => SITE + '/' + id;
  /** @param {Array<[string, string]>} list */
  const options = (list) => list.map(([value, label]) => ({ value, label }));

  /** @param {ExtensionHost.Response} r */
  function checked(r) {
    if (r.ok) return r;
    if (r.status === 404) throw gone();
    if (r.status === 429) throw host.error('limit', c.name + ' asks to slow down. Try again in a minute.');
    throw host.error('site', c.name + ' answered ' + r.status + '.');
  }
  /** @param {string} path @param {ExtensionHost.FetchOptions['query']} [q] */
  const get = async (path, q) => checked(await host.fetch(SITE + path, { query: q, headers: { Referer: SITE + '/' } }));

  /** The page data Next.js sends in pieces, joined. @param {string} html */
  function flight(html) {
    let out = '';
    for (const m of html.matchAll(/self\.__next_f\.push\(\[1,("(?:[^"\\]|\\.)*")\]\)/g)) out += JSON.parse(m[1]);
    return out;
  }

  /** The object or list in `data` that starts at `from`. @param {string} data @param {number} from @returns {any} */
  function jsonAt(data, from) {
    let depth = 0;
    let quoted = false;
    for (let i = from; i < data.length; i++) {
      const ch = data[i];
      if (quoted) {
        if (ch === '\\') i++;
        else if (ch === '"') quoted = false;
      } else if (ch === '"') quoted = true;
      else if (ch === '{' || ch === '[') depth++;
      else if ((ch === '}' || ch === ']') && --depth === 0) return JSON.parse(data.slice(from, i + 1));
    }
    return null;
  }

  /** A long text the data keeps apart, as `$ref`. @param {string} data @param {any} value */
  function longText(data, value) {
    const ref = /^\$([0-9a-f]+)$/.exec(String(value || ''));
    if (!ref) return String(value || '');
    const at = new RegExp('(?:^|\\n)' + ref[1] + ':T([0-9a-f]+),').exec(data);
    if (!at) return '';
    // Its length is in UTF-8 bytes.
    let left = parseInt(at[1], 16);
    let out = '';
    for (const ch of data.slice(at.index + at[0].length)) {
      const code = ch.codePointAt(0) || 0;
      left -= code < 0x80 ? 1 : code < 0x800 ? 2 : code < 0x10000 ? 3 : 4;
      if (left < 0) break;
      out += ch;
    }
    return out;
  }

  /** The number its lists use, in six digits; the search gives a name too, for the same title. @param {any} m */
  const idOf = (m) => (Number.isInteger(m.id) ? String(m.id).padStart(6, '0') : String(m.slug));

  /** @param {string} url */
  const coverUrl = (url) => (url.startsWith('r2://data/') ? 'https://data.' + DOMAIN + '/' + url.slice(10) : url.startsWith('/uploads/') ? 'https://cdn.' + DOMAIN + '/' + url.slice(9) : resolveUrl(url, SITE + '/'));

  /** Its genres, from its list page. @returns {Promise<Array<{ slug: string, nombre: string }>>} */
  async function genres() {
    const kept = await host.cache.get('genres');
    if (kept) return /** @type {any} */ (kept);
    const data = flight(await (await get('/list')).text());
    const at = data.indexOf('"genres":[{"slug"');
    const list = at < 0 ? [] : jsonAt(data, at + 9);
    if (list.length) await host.cache.set('genres', list, 86400);
    return list;
  }

  /** @param {string} id @param {string} number @param {number} offset */
  const readerPages = (id, number, offset) => host.fetch(SITE + '/api/mangas/reader-pages', {
    query: { slug: id, capitulo: number, offset, limit: 100 }, headers: { Referer: SITE + '/reader/' + id + '/' + number + '/cascade' },
  });

  return {
    manifest: {
      id: c.id,
      name: c.name,
      version: '1.' + CODEARC_REVISION + '.' + (c.rev || 0),
      support: 'https://github.com/mtgims/hon-extensions',
      api: 1,
      description: c.about + ' from ' + BARE,
      icon: c.icon,
      site: SITE + '/',
      languages: c.languages,
      adult: true,
      hosts: [DOMAIN],
      rateLimits: [{ host: BARE, requests: 2, seconds: 1 }],
      links: [
        { match: '^https?://mangas\\.codearctraducciones\\.com/reader/([^/?#]+)', id: '$1' },
        { match: '^https?://mangas\\.codearctraducciones\\.com/(?!(?:list|ranking|generos|random|suscripcion|creador|serie|personaje|scan|traductor|contacto-scan|api)(?:[/?#]|$))([^/?#]+)/?(?:[?#]|$)', id: '$1' },
      ],
      sorts: [
        { key: 'latest', label: 'Latest' },
        { key: 'popular_day', label: 'Popular today' },
        { key: 'popular_week', label: 'Popular this week' },
        { key: 'popular_month', label: 'Popular this month' },
        { key: 'popular_all', label: 'Popular of all time' },
      ],
      feeds: [
        { key: 'latest', label: 'Latest updates' },
        { key: 'popular_week', label: 'Popular this week' },
        { key: 'popular_all', label: 'Popular of all time' },
      ],
      filters: [
        { key: 'type', type: 'select', label: 'Type', default: '', options: options([['', 'Any'], ['1', 'Doujinshi'], ['2', 'Manga'], ['3', 'Manhwa'], ['4', 'Manhua'], ['5', 'Comic'], ['6', 'Collection'], ['7', 'Artist CG']]) },
        { key: 'format', type: 'select', label: 'Format', default: '', options: options([['', 'Any'], ['serie', 'Series'], ['oneshot', 'One-shot']]) },
      ],
      capabilities: ['suggest'],
    },

    async search(q, cursor) {
      const text = q.text.trim();
      if (text) {
        if (q.include.length || q.filters.type || q.filters.format) throw host.error('site', c.name + ' searches by name alone, or by genres and filters without a name.');
        const d = await (await get('/api/mangas/search', { q: text, limit: 50 })).json();
        /** @type {Hon.Item[]} */
        const items = (d.items || []).map((/** @type {any} */ m) => ({ id: idOf(m), title: clean(m.titulo), url: seriesUrl(idOf(m)), kind: 'series', thumb: m.portada ? { url: coverUrl(m.portada) } : undefined }));
        return { items, next: null };
      }
      const page = cursor || 1;
      const sort = q.feed || q.sort || 'latest';
      /** @type {Record<string, string | number>} */
      const p = { page };
      if (sort !== 'latest') p.sort = sort;
      if (q.filters.type) p.tipo = String(q.filters.type);
      if (q.filters.format) p.formato = String(q.filters.format);
      const wanted = [];
      for (const t of q.include) {
        const slug = slugify(t.slice(t.indexOf(':') + 1));
        const g = /^(?:genre:|tag:|[^:]*$)/.test(t) && (await genres()).find((x) => x.slug === slug || slugify(x.nombre) === slug);
        if (!g) throw host.error('site', c.name + ' has no genre "' + t + '".');
        wanted.push(g.slug);
      }
      if (wanted.length) p.generos = wanted.join(',');
      const r = await get('/list', p);
      /** @type {Map<string, Hon.Item>} */
      const seen = new Map();
      for (const a of await r.select('a.group.overflow-hidden[href][aria-label]', { href: '@href', title: '@aria-label', src: 'picture img@src' })) {
        const id = /^https?:\/\/[^/]+\/([^/?#]+)$/.exec(resolveUrl(String(a.href || ''), SITE + '/'))?.[1];
        if (id && !seen.has(id)) seen.set(id, { id, title: clean(a.title), url: seriesUrl(id), kind: 'series', thumb: a.src ? { url: resolveUrl(a.src, SITE + '/') } : undefined });
      }
      const more = (await r.select('button[aria-label="Pagina siguiente"]:not([disabled])')).length > 0;
      return { items: [...seen.values()], next: more && seen.size ? page + 1 : null };
    },

    async item(id) {
      let html = await (await get('/' + id)).text();
      // A name's address answers with the number's one, inside the page.
      const moved = /NEXT_REDIRECT;[a-z]+;([^;"\\]+);/.exec(html)?.[1];
      if (moved) {
        const path = resolveUrl(moved, SITE + '/').slice(SITE.length);
        if (path.startsWith('/')) html = await (await get(path)).text();
      }
      const data = flight(html);
      const at = data.search(/\{(?:"empresaId":\d+,)?"mangaId":\d+,"mangaSlugValue":/);
      const m = at < 0 ? null : jsonAt(data, at);
      if (!m?.titulo) throw gone();
      const slug = String(m.mangaSlugValue);
      const title = clean(m.titulo);
      /** @type {string[]} */
      const tags = [];
      /** @type {Array<[string, any]>} */
      const lists = [['genre', m.tagsData], ['artist', m.artistaData], ['parody', m.seriesData], ['character', m.personajesData]];
      for (const [ns, list] of lists) for (const x of Array.isArray(list) ? list : []) if (clean(x.name)) tags.push(ns + ':' + tagName(x.name));
      if (m.tipoLabel) tags.push('type:' + tagName(m.tipoLabel));
      if (m.estadoLabel) tags.push('status:' + tagName(m.estadoLabel));
      const group = clean(m.mainGrupo);
      /** @type {Hon.Chapter[]} */
      const chapters = (Array.isArray(m.chapters) ? m.chapters : []).map((/** @type {any} */ ch) => {
        const number = Number(ch.numero);
        const name = clean(ch.titulo);
        const label = 'Capítulo ' + ch.numero + (name && name !== title ? ': ' + name : '');
        return { id: String(ch.numero), title: ch.is_exclusive ? 'Locked: ' + label : label, number: Number.isFinite(number) ? number : undefined, posted: ch.created_at || undefined, language: 'es', groups: group ? [group] : undefined };
      });
      chapters.sort((a, b) => (a.number ?? Infinity) - (b.number ?? Infinity));
      return {
        id: slug, title, url: seriesUrl(slug), kind: 'series', chapters,
        thumb: m.portadaUrl ? { url: coverUrl(m.portadaUrl) } : undefined,
        tags: [...new Set(tags)],
        description: textOf(longText(data, m.sipnosis)) || undefined,
      };
    },

    async pages(req) {
      if (!req.chapter) throw host.error('site', 'Pick a chapter of this series.');
      const [id, number] = [req.id, req.chapter];
      let r = await readerPages(id, number, 0);
      if (r.status === 403) {
        const why = (await r.json().catch(() => null))?.error;
        if (why !== 'READER_ACCESS_REQUIRED') throw host.error('site', c.name + ' refused this chapter' + (why ? ' (' + why + ').' : '.'));
        await host.browser.check(SITE + '/reader/' + id + '/' + number + '/cascade', { cookies: [PASS] });
        r = await readerPages(id, number, 0);
      }
      const first = await checked(r).json();
      const items = [...(first.items || [])];
      while (items.length && items.length < Number(first.total)) {
        const more = (await checked(await readerPages(id, number, items.length)).json()).items || [];
        if (!more.length) break;
        items.push(...more);
      }
      if (!items.length) throw host.error('site', c.name + ' has no pages for this chapter.');
      const urls = items.sort((a, b) => a.orden - b.orden).map((p) => resolveUrl(p.imagen_url, SITE + '/'));
      // The picture server wants the pass too, and a check leaves it for the site's own host alone.
      const pass = (await host.cookies.get(SITE + '/'))[PASS];
      const servers = new Set(urls.map((u) => /^https:\/\/[^/]+\//.exec(u)?.[0]).filter((u) => u && u !== SITE + '/' && u.endsWith('.' + DOMAIN + '/')));
      if (pass) for (const server of servers) await host.cookies.set(String(server), { name: PASS, value: pass, path: '/', secure: true });
      return urls.map((url) => ({ url, headers: { Referer: SITE + '/' } }));
    },

    async suggest(text) {
      const t = slugify(text);
      return (await genres()).filter((g) => g.slug.includes(t)).slice(0, 20).map((g) => ({ tag: 'genre:' + tagName(g.nombre) }));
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

// @ts-check
// Ritto (ritto.cc), a Next.js site: the catalogue's cards are HTML; a series' chapters and a
// chapter's pages are in the page's flight data (self.__next_f). Built with what Keiyoushi's Ritto
// extension for Mihon (src/es/ritto) learned about the site.

// Raised when this file changes in a way users should get: the version is
// 1.<RITTO_REVISION>.<its own rev>.
const RITTO_REVISION = 0;

/**
 * @typedef {object} RittoSite
 * @property {string} file
 * @property {string} id
 * @property {string} name
 * @property {string} site  https://host, no trailing slash
 * @property {string[]} languages
 * @property {number} [rev]
 * @property {string} [icon]  a file in icons/, built in by tool/themes.py
 * @property {string[]} [moreHosts]  image hosts
 */

/** @param {RittoSite} c @returns {Hon.Extension<number>} */
function ritto(c) {
  const SITE = c.site.replace(/\/+$/, '');
  const BARE = SITE.replace(/^https?:\/\//, '').replace(/^www\./, '');
  const REF = { Referer: SITE + '/' };
  const seriesUrl = (/** @type {string} */ id) => SITE + '/obra/' + id;
  const STATUS = /** @type {Record<string, string>} */ ({ 'en emisión': 'ongoing', finalizado: 'completed', pausado: 'hiatus', cancelado: 'cancelled' });

  /** @param {string} url @param {ExtensionHost.FetchOptions['query']} [query] */
  async function get(url, query) {
    const r = await host.fetch(url, { query, headers: REF });
    if (r.status === 404) throw host.error('notFound', 'Not on ' + c.name + ' (removed, or a wrong link).');
    if (r.status === 429) throw host.error('limit', c.name + ' asks to slow down. Try again in a minute.');
    if (!r.ok) throw host.error('site', c.name + ' answered ' + r.status + '.');
    return r;
  }

  /** The page's Next.js flight data as one text. @param {string} html */
  function flight(html) {
    let out = '';
    for (const m of html.matchAll(/self\.__next_f\.push\(\[1,("(?:[^"\\]|\\.)*")\]\)/g)) {
      try { out += JSON.parse(m[1]); } catch { /* a broken chunk: skip it */ }
    }
    return out;
  }

  /** The JSON value right after `"key":` in a text. @param {string} text @param {string} key */
  function jsonAt(text, key) {
    const at = text.indexOf('"' + key + '":');
    if (at < 0) return undefined;
    const start = at + key.length + 3;
    const open = text[start], close = open === '[' ? ']' : open === '{' ? '}' : '';
    if (!close) return undefined;
    let depth = 0, inString = false;
    for (let i = start; i < text.length; i++) {
      const ch = text[i];
      if (inString) {
        if (ch === '\\') i++;
        else if (ch === '"') inString = false;
      } else if (ch === '"') inString = true;
      else if (ch === open) depth++;
      else if (ch === close && --depth === 0) {
        try { return JSON.parse(text.slice(start, i + 1)); } catch { return undefined; }
      }
    }
    return undefined;
  }

  /** The catalogue's genres, categories and labels. @returns {Promise<Array<{ ns: string, slug: string, name: string }>>} */
  async function options() {
    /** @type {any} */
    const kept = await host.cache.get('options');
    if (kept) return kept;
    const t = flight(await (await get(SITE + '/catalogo')).text());
    /** @type {Array<{ ns: string, slug: string, name: string }>} */
    const out = [];
    // Cards also carry "generos" (plain names); the filter's list is the one of objects.
    for (const [key, ns] of [['generos', 'genre'], ['categorias', 'category'], ['etiquetas', 'label']]) {
      const at = t.indexOf('"' + key + '":[{');
      /** @type {any} */
      const list = at >= 0 ? jsonAt(t.slice(at), key) : undefined;
      for (const o of Array.isArray(list) ? list : []) if (o?.slug && o.slug !== 'novela-original') out.push({ ns, slug: String(o.slug), name: clean(o.nombre) });
    }
    if (out.length) await host.cache.set('options', /** @type {any} */ (out), 86400);
    return out;
  }

  /** @param {string | null | undefined} src */
  const thumb = (src) => (src ? { url: String(src), headers: REF } : undefined);
  const rev = c.rev || 0;

  return {
    manifest: {
      id: c.id,
      name: c.name,
      version: '1.' + RITTO_REVISION + '.' + rev,
      support: 'https://github.com/mtgims/hon-extensions',
      api: 1,
      description: 'Manga, manhwa and manhua in Spanish from ' + BARE,
      icon: c.icon,
      site: SITE + '/',
      languages: c.languages,
      hosts: [BARE, ...(c.moreHosts || [])],
      rateLimits: [{ host: BARE, requests: 2, seconds: 1 }],
      links: [{ match: '^https?://(?:www\\.)?' + BARE.replace(/\./g, '\\.') + '/obra/([^/?#]+)', id: '$1' }],
      sorts: [
        { key: 'reciente', label: 'Latest update' },
        { key: 'vistas', label: 'Most viewed' },
        { key: 'nuevas', label: 'Recently added' },
        { key: 'favoritos', label: 'Most favorited' },
        { key: 'titulo', label: 'A–Z' },
      ],
      feeds: [
        { key: 'latest', label: 'Latest updates' },
        { key: 'popular', label: 'Popular' },
      ],
      filters: [
        {
          key: 'tipo', type: 'select', label: 'Type', default: '',
          options: [['', 'Any'], ['MANGA', 'Manga'], ['MANHWA', 'Manhwa'], ['MANHUA', 'Manhua'], ['ONE_SHOT', 'One-shot'], ['DOUJINSHI', 'Doujinshi'], ['OEL', 'OEL'], ['OTRO', 'Other']].map(([value, label]) => ({ value, label })),
        },
        {
          key: 'estado', type: 'select', label: 'Status', default: '',
          options: [['', 'Any'], ['EN_EMISION', 'Ongoing'], ['FINALIZADO', 'Completed'], ['PAUSADO', 'Hiatus'], ['CANCELADO', 'Cancelled']].map(([value, label]) => ({ value, label })),
        },
        { key: 'soloConCapitulos', type: 'toggle', label: 'Only with chapters', default: false },
      ],
      capabilities: ['suggest'],
    },

    async search(q, cursor) {
      const page = cursor || 1;
      /** @type {Record<string, string | number>} */
      const p = { pagina: page, orden: q.feed === 'popular' ? 'vistas' : q.feed === 'latest' ? 'reciente' : q.sort || 'reciente' };
      if (q.text.trim()) p.busqueda = q.text.trim();
      if (q.filters.tipo) p.tipo = String(q.filters.tipo);
      if (q.filters.estado) p.estado = String(q.filters.estado);
      if (q.filters.soloConCapitulos === true) p.soloConCapitulos = 'true';
      const PARAM = /** @type {Record<string, string>} */ ({ genre: 'genero', category: 'categoria', label: 'etiqueta' });
      for (const t of q.include) {
        const at = t.indexOf(':'), ns0 = at < 0 ? 'genre' : t.slice(0, at), name = tagName(at < 0 ? t : t.slice(at + 1));
        const ns = ns0 === 'tag' ? 'genre' : ns0;
        if (!PARAM[ns]) throw host.error('site', c.name + ' searches by genre, category or label, not "' + t + '".');
        if (p[PARAM[ns]]) throw host.error('site', c.name + ' searches one ' + ns + ' at a time.');
        const o = (await options()).find((x) => x.ns === ns && tagName(x.name) === name);
        if (!o) throw host.error('site', c.name + ' has no ' + ns + ' "' + name + '".');
        p[PARAM[ns]] = o.slug;
      }
      const r = await get(SITE + '/catalogo', p);
      const html = await r.text();
      const rows = await r.select('div.ot', { href: 'a.ot__titulo@href', title: 'a.ot__titulo', src: 'img@src', kind: '.ot__etq .etiqueta' });
      /** @type {Hon.Item[]} */
      const items = [];
      for (const row of rows) {
        const id = /\/obra\/([^/?#]+)/.exec(String(row.href || ''))?.[1];
        if (id && clean(row.kind) !== 'Novela') items.push({ id, title: clean(row.title), url: seriesUrl(id), kind: 'series', thumb: thumb(row.src) });
      }
      /** @type {any} */
      const pag = /"pagina":(\d+),"totalPaginas":(\d+)/.exec(flight(html));
      const more = pag ? Number(pag[1]) < Number(pag[2]) : rows.length >= 20;
      return { items, next: more && rows.length ? page + 1 : null };
    },

    async item(id) {
      const url = seriesUrl(id);
      const r = await get(url);
      const html = await r.text();
      const t = flight(html);
      const [m] = await r.select('html', { title: 'meta[property="og:title"]@content', desc: '.sinopsis__texto', og: 'meta[property="og:description"]@content' });
      const head = /"className":"obra-head__titulo","children":("(?:[^"\\]|\\.)*")/.exec(t)?.[1];
      const title = clean(head ? JSON.parse(head) : m?.title);
      if (!title) throw host.error('notFound', 'Not on ' + c.name + ' (removed, or a wrong link).');
      /** @type {Record<string, string>} */
      const info = {};
      for (const f of t.matchAll(/"dt",null,\{"children":"([^"]+)"\}\],\["\$","dd",null,\{"children":\[?"((?:[^"\\]|\\.)*)"/g)) if (!f[2].startsWith('$')) info[f[1]] = f[2];
      const tags = [];
      for (const g of t.matchAll(/"href":"\/catalogo\?(genero|categoria|etiqueta)=[^"]+","children":"((?:[^"\\]|\\.)*)"/g)) {
        tags.push((g[1] === 'genero' ? 'genre:' : g[1] === 'categoria' ? 'category:' : 'label:') + tagName(g[2]));
      }
      if (info.Tipo) tags.push('type:' + tagName(info.Tipo));
      const st = STATUS[(info.Estado || '').toLowerCase()];
      if (st) tags.push('status:' + st);
      const author = /"className":"obra-head__autor","children":\["((?:[^"\\]|\\.)*)"/.exec(t)?.[1];
      if (author) tags.push('author:' + tagName(author));
      const cover = /"className":"obra-head__cover","children":\["\$","\$L\w+",null,\{"src":"([^"]+)"/.exec(t)?.[1];
      /** @type {any[]} */
      const rows = jsonAt(t, 'filas') || [];
      /** @type {Hon.Chapter[]} */
      const chapters = [];
      for (const row of rows) {
        const name = [clean(row.etiqueta), clean(row.titulo)].filter(Boolean).join(' - ');
        for (const v of row.versiones || []) {
          const mm = /\/capitulo\/([^/?#]+)(?:\?scan=([^&#]+))?/.exec(String(v.href || ''));
          if (!mm) continue;
          chapters.push({
            id: mm[1] + (mm[2] ? '@' + mm[2] : ''),
            title: v.bloqueo != null ? 'Locked: ' + name : name,
            number: Number.isFinite(Number(row.numero)) ? Number(row.numero) : chapterNumber(name, mm[1]),
            posted: v.publicado ? String(v.publicado).slice(0, 10) : undefined,
            language: c.languages[0],
            groups: [v.scan, ...(v.colaboradores || [])].filter(Boolean).map(String),
          });
        }
      }
      chapters.sort((a, b) => (a.number ?? 0) - (b.number ?? 0));
      const alt = /"className":"obra-head__autor","children":\[[^\]]*?\["\$","i",null,\{"children":"((?:[^"\\]|\\.)*)"/.exec(t)?.[1];
      return {
        id,
        title,
        altTitle: alt ? clean(alt) : undefined,
        thumb: thumb(cover),
        url,
        kind: 'series',
        category: info.Tipo || undefined,
        tags: [...new Set(tags)],
        description: clean(m?.desc || m?.og) || undefined,
        chapters,
      };
    },

    async pages(req) {
      if (!req.chapter) throw host.error('site', 'Pick a chapter of this series.');
      const [ch, scan] = req.chapter.split('@');
      const url = seriesUrl(req.id) + '/capitulo/' + ch + (scan ? '?scan=' + scan : '');
      const r = await get(url);
      const html = await r.text();
      const t = flight(html);
      /** @type {any[]} */
      const servers = jsonAt(t, 'servidores') || [];
      /** @type {string[]} */
      const urls = (servers[0]?.paginas || []).map(String).filter((/** @type {string} */ u) => /^https?:/.test(u));
      if (!urls.length) {
        const why = clean((await r.select('.puerta-scan .aviso-scan__txt > span'))[0]?.text);
        throw host.error('site', why ? 'This chapter is locked on ' + c.name + ': ' + why : c.name + ' has no pages for this chapter.');
      }
      return urls.map((u) => ({ url: u, headers: REF }));
    },

    async suggest(text) {
      const t = tagName(text);
      return (await options()).filter((o) => tagName(o.name).includes(t)).slice(0, 20).map((o) => ({ tag: o.ns + ':' + tagName(o.name) }));
    },

    tests: {
      async 'the latest list has covers, and a series opens with a free chapter'() {
        const r = await this.search(query({ feed: 'latest' }), null);
        if (r.items.length < 10) throw new Error('only ' + r.items.length + ' listed');
        const item = await this.item(r.items[0].id);
        const free = (item.chapters || []).filter((/** @type {Hon.Chapter} */ ch) => !ch.title.startsWith('Locked'));
        if (!free.length) throw new Error('no free chapters');
        if (!(await this.pages({ id: item.id, chapter: free[0].id })).length) throw new Error('no pages');
      },
    },
  };
}

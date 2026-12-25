// @ts-check
// Ritto (ritto.cc), a Next.js site: the catalogue, a series' chapters and a chapter's pages are
// in the page's flight data (self.__next_f). Built with what Keiyoushi's Ritto extension for
// Mihon (src/es/ritto) learned about the site.

// Raised when this file changes in a way users should get: the version is
// 1.<RITTO_REVISION>.<its own rev>.
const RITTO_REVISION = 2;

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
    // Each title carries "generos" too; the filters' lists come after the titles.
    const lists = t.slice(Math.max(0, t.indexOf('"porTanda":')));
    for (const [key, ns] of [['generos', 'genre'], ['categorias', 'category'], ['etiquetas', 'label']]) {
      /** @type {any} */
      const list = jsonAt(lists, key);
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
      const t = flight(await (await get(SITE + '/catalogo', p)).text());
      /** @type {any[] | undefined} */
      const all = jsonAt(t, 'obras');
      const count = /"total":(\d+),"porTanda":(\d+)/.exec(t);
      if (!all || !count) throw host.error('site', c.name + ' changed how it lists its titles.');
      // Page 3 holds pages 1 and 2 as well.
      const total = Number(count[1]), size = Number(count[2]);
      const rows = all.slice((page - 1) * size, page * size);
      /** @type {Hon.Item[]} */
      const items = [];
      for (const row of rows) {
        const id = /\/obra\/([^/?#]+)/.exec(String(row.href || ''))?.[1];
        if (id && row.tipo !== 'NOVELA') items.push({ id, title: clean(row.titulo), url: seriesUrl(id), kind: 'series', thumb: thumb(row.portada) });
      }
      return { items, next: rows.length && page * size < total ? page + 1 : null };
    },

    async item(id) {
      const url = seriesUrl(id);
      const r = await get(url);
      const html = await r.text();
      const t = flight(html);
      const [m] = await r.select('html', {
        title: '.v-fi-t h1', ogTitle: 'meta[property="og:title"]@content', facts: '.v-fi-t > p', by: '.v-fi-aut', alt: '.v-fi-aut .v-solo-e',
        cover: '.v-fi-d img@src', desc: '.v-sino', og: 'meta[property="og:description"]@content',
      });
      const title = clean(m?.title || m?.ogTitle);
      if (!title) throw host.error('notFound', 'Not on ' + c.name + ' (removed, or a wrong link).');
      // "Manga · En emisión · 2014"
      const [type, state] = clean(m?.facts).split(' · ');
      const tags = [];
      for (const g of await r.select('a.v-tag', { href: '@href', name: '' })) {
        const by = /\/catalogo\?(genero|categoria|etiqueta)=/.exec(String(g.href || ''))?.[1];
        if (by) tags.push((by === 'genero' ? 'genre:' : by === 'categoria' ? 'category:' : 'label:') + tagName(String(g.name)));
      }
      if (type) tags.push('type:' + tagName(type));
      const st = STATUS[(state || '').toLowerCase()];
      if (st) tags.push('status:' + st);
      // "Other title · Author, arte de Artist"
      const alt = clean(m?.alt).replace(/ ·$/, '');
      const author = clean(clean(m?.by).slice(clean(m?.alt).length)).split(/, arte de /)[0];
      if (author) tags.push('author:' + tagName(author));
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
            posted: v.iso ? String(v.iso).slice(0, 10) : undefined,
            language: c.languages[0],
            groups: [v.scan, ...(v.con || [])].filter((g) => typeof g === 'string' && g),
          });
        }
      }
      chapters.sort((a, b) => (a.number ?? 0) - (b.number ?? 0));
      return {
        id,
        title,
        altTitle: alt || undefined,
        thumb: thumb(m?.cover),
        url,
        kind: 'series',
        category: type || undefined,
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
        // A group can lock every chapter of a series: one of the first five must have a free one.
        for (const listed of r.items.slice(0, 5)) {
          const item = await this.item(listed.id);
          const free = (item.chapters || []).find((/** @type {Hon.Chapter} */ ch) => !ch.title.startsWith('Locked'));
          if (!free) continue;
          if (!(await this.pages({ id: item.id, chapter: free.id })).length) throw new Error('no pages');
          return;
        }
        throw new Error('no free chapters');
      },
      async 'the second page goes on from the first, and every genre is offered'() {
        const first = await this.search(query({}), null);
        const second = await this.search(query({}), first.next ?? null);
        const ids = new Set(first.items.map((/** @type {Hon.Item} */ i) => i.id));
        if (!second.items.length || second.items.some((/** @type {Hon.Item} */ i) => ids.has(i.id))) throw new Error('the second page repeats the first');
        const all = await options();
        for (const ns of ['genre', 'category', 'label']) if (!all.some((o) => o.ns === ns)) throw new Error('no ' + ns + ' to search by');
        if (all.filter((o) => o.ns === 'genre').length < 10) throw new Error('only a few genres');
      },
    },
  };
}

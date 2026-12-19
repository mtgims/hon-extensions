// @ts-check
// Sites on MoonlightTL's engine: every series from /api/comics, a series and its chapters from
// /api/showProject/<slug>, pages on the chapter page. Each site is a line in
// moonlighttl.sites.json. Built with what Keiyoushi's MoonlightTL theme for Mihon
// (lib-multisrc/moonlighttl) learned about these sites.

// Raised when this file changes in a way users should get: every site's version is
// 1.<MOONLIGHT_REVISION>.<its own rev>.
const MOONLIGHT_REVISION = 1;

/**
 * @typedef {object} MoonlightSite
 * @property {string} file
 * @property {string} id
 * @property {string} name
 * @property {string} site  https://host, no trailing slash
 * @property {string[]} languages
 * @property {number} [rev]
 * @property {string} [icon]  a file in icons/, built in by tool/themes.py
 * @property {string} [about]
 * @property {string[]} [moreHosts]  where its pictures are
 */

/** @param {MoonlightSite} c @returns {Hon.Extension<number>} */
function moonlighttl(c) {
  const SITE = c.site.replace(/\/+$/, '');
  const BARE = SITE.replace(/^https?:\/\//, '').replace(/^www\./, '');
  const PER_PAGE = 30;
  const REF = { Referer: SITE + '/' };
  const XHR = { ...REF, Accept: 'application/json', 'X-Requested-With': 'XMLHttpRequest' };
  const seriesUrl = (/** @type {string} */ id) => SITE + '/ver/' + id;
  const STATUS = /** @type {Record<string, string>} */ ({ 1: 'ongoing', 2: 'completed', 3: 'hiatus', 4: 'dropped' });

  /** @param {string} path */
  async function api(path) {
    const r = await host.fetch(SITE + '/api/' + path, { headers: XHR });
    if (r.status === 404) throw host.error('notFound', 'Not on ' + c.name + ' (removed, or a wrong link).');
    if (r.status === 429) throw host.error('limit', c.name + ' asks to slow down. Try again in a minute.');
    if (!r.ok) throw host.error('site', c.name + ' answered ' + r.status + '.');
    return (await r.json()).response;
  }

  /** @returns {Promise<any[]>} */
  async function comics() {
    /** @type {any} */
    const kept = await host.cache.get('all');
    if (kept) return kept;
    const list = ((await api('comics')) || []).filter((/** @type {any} */ s) => s.slug && s.type !== 'novela').map((/** @type {any} */ s) => ({
      slug: String(s.slug), name: clean(s.name), alt: clean(s.alternativeName), cover: String(s.urlImg || ''),
      status: Number(s.state_id) || 0, views: Number(s.trending?.visitas) || 0, monthly: Number(s.trending?.mensual) || 0,
      updated: String(s.actualizacionCap || ''), created: String(s.created_at || ''),
    }));
    await host.cache.set('all', list, 600);
    return list;
  }

  /** @param {any} s @returns {Hon.Item} */
  const card = (s) => ({ id: s.slug, title: s.name, url: seriesUrl(s.slug), kind: 'series', thumb: s.cover ? { url: s.cover, headers: REF } : undefined });

  /** Pictures go through an image proxy (wsrv.nl/?url=…): read the original. @param {string} u */
  function original(u) {
    const m = /^https?:\/\/(?:[a-z0-9-]+\.)*wsrv\.nl\/\?(?:.*&)?url=([^&]+)/.exec(u);
    if (!m) return u;
    const inner = decodeURIComponent(m[1]);
    return /^https?:\/\//.test(inner) ? inner : 'https://' + inner;
  }

  const rev = c.rev || 0;

  return {
    manifest: {
      id: c.id,
      name: c.name,
      version: '1.' + MOONLIGHT_REVISION + '.' + rev,
      support: 'https://github.com/mtgims/hon-extensions',
      api: 1,
      description: (c.about || 'Manhwa and manhua in Spanish') + ' from ' + BARE,
      icon: c.icon,
      site: SITE + '/',
      languages: c.languages,
      hosts: [BARE, 'media.' + BARE, 'wsrv.nl', ...(c.moreHosts || [])],
      rateLimits: [{ host: BARE, requests: 2, seconds: 1 }],
      links: [{ match: '^https?://(?:www\\.)?' + BARE.replace(/\./g, '\\.') + '/ver/([^/?#]+)', id: '$1' }],
      sorts: [
        { key: 'updated', label: 'Latest update' },
        { key: 'monthly', label: 'Popular this month' },
        { key: 'views', label: 'Most viewed' },
        { key: 'created', label: 'Newest' },
        { key: 'name', label: 'A–Z' },
      ],
      feeds: [
        { key: 'latest', label: 'Latest updates' },
        { key: 'popular', label: 'Popular' },
      ],
      filters: [
        {
          key: 'status', type: 'select', label: 'Status', default: '',
          options: [['', 'Any'], ['1', 'Ongoing'], ['2', 'Completed'], ['3', 'Hiatus'], ['4', 'Dropped']].map(([value, label]) => ({ value, label })),
        },
      ],
    },

    async search(q, cursor) {
      const page = cursor || 1;
      if (q.include.length) throw host.error('site', c.name + ' searches by title only.');
      const text = plain(q.text.trim());
      const status = Number(q.filters.status) || 0;
      const sort = q.feed === 'popular' ? 'monthly' : q.feed === 'latest' ? 'updated' : q.sort || 'updated';
      const words = text.split(/\s+/).filter(Boolean);
      /** @param {string} t */
      const has = (t) => { const p = plain(t); return words.every((w) => p.includes(w)); };
      const found = (await comics()).filter((s) => (has(s.name) || has(s.alt)) && (!status || s.status === status));
      if (sort === 'name') found.sort((a, b) => a.name.localeCompare(b.name));
      else if (sort === 'views' || sort === 'monthly') found.sort((a, b) => b[sort] - a[sort]);
      else found.sort((a, b) => String(b[sort]).localeCompare(String(a[sort])));
      const items = found.slice((page - 1) * PER_PAGE, page * PER_PAGE).map(card);
      return { items, next: page * PER_PAGE < found.length ? page + 1 : null, total: found.length };
    },

    async item(id) {
      const s = await api('showProject/' + encodeURIComponent(id));
      if (!s?.slug) throw host.error('notFound', 'Not on ' + c.name + ' (removed, or a wrong link).');
      if (s.type === 'novela') throw host.error('site', 'This is a novel: Hon reads pictures only.');
      const tags = [];
      for (const g of s.genders || []) if (g.gender?.name) tags.push('genre:' + tagName(g.gender.name));
      for (const a of s.autors || []) if (a.autor?.name) tags.push('author:' + tagName(a.autor.name));
      for (const a of s.artists || []) if (a.artist?.name) tags.push('artist:' + tagName(a.artist.name));
      if (STATUS[s.state_id]) tags.push('status:' + STATUS[s.state_id]);
      const now = Date.now();
      /** @type {Hon.Chapter[]} */
      const chapters = (s.lastChapters || []).map((/** @type {any} */ ch) => {
        const n = Number(ch.num);
        const name = 'Capítulo ' + String(ch.num).replace(/\.0+$/, '') + (ch.name ? ' - ' + clean(ch.name) : '');
        const locked = Number(ch.price_coins) > 0 || (ch.release_at && Date.parse(ch.release_at) > now);
        return {
          id: String(ch.slug),
          title: locked ? 'Locked: ' + name : name,
          number: Number.isFinite(n) ? n : undefined,
          posted: ch.created_at ? String(ch.created_at).slice(0, 10) : undefined,
          language: c.languages[0],
        };
      });
      chapters.sort((a, b) => (a.number ?? 0) - (b.number ?? 0));
      const alt = clean(s.alternativeName);
      return {
        id,
        title: clean(s.name),
        altTitle: alt ? alt.split(/\s*,\s*/)[0] : undefined,
        altTitles: alt ? alt.split(/\s*,\s*/).filter(Boolean) : undefined,
        thumb: s.urlImg ? { url: String(s.urlImg), headers: REF } : undefined,
        url: seriesUrl(id),
        kind: 'series',
        tags: [...new Set(tags)],
        description: [clean(s.sinopsis), alt ? 'Also known as: ' + alt : ''].filter(Boolean).join('\n\n') || undefined,
        chapters,
      };
    },

    async pages(req) {
      if (!req.chapter) throw host.error('site', 'Pick a chapter of this series.');
      const url = seriesUrl(req.id) + '/' + req.chapter;
      let r = await host.fetch(url, { headers: REF });
      if (r.status === 404) throw host.error('notFound', 'This chapter is no longer on ' + c.name + '.');
      if (!r.ok) throw host.error('site', c.name + ' answered ' + r.status + '.');
      // Some chapters first ask to confirm (an age or spoiler notice) with a form.
      const [form] = await r.select('form[method=post], form[method=POST]', { action: '@action' });
      if (form?.action) {
        /** @type {Record<string, string>} */
        const fields = {};
        for (const i of await r.select('form[method=post] input, form[method=POST] input', { name: '@name', value: '@value' })) if (i.name) fields[String(i.name)] = String(i.value || '');
        r = await host.fetch(resolveUrl(String(form.action), url), { method: 'POST', form: fields, headers: { Referer: url } });
      }
      const rows = await r.select('main.contenedor.read img, main > img, main img[alt*="pagina"], main img[alt*="página"]', { src: '@src', data: '@data-src', lazy: '@data-lazy-src', cf: '@data-cfsrc' });
      const urls = [...new Set(rows.map((i) => String(i.lazy || i.data || i.cf || i.src || '')).filter((u) => /^https?:/.test(u)).map(original))];
      if (!urls.length) throw host.error('site', 'This chapter is locked on ' + c.name + ', or has no pages.');
      return urls.map((u) => ({ url: u, headers: REF }));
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

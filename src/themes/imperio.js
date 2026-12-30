// @ts-check
// Imperio Manhwa and Coffee Manga, on the same reader. Each page carries its data as JSON; a
// chapter's page names only the first picture, and the reader itself asks for the rest, so those
// are read from the reader, in a page out of sight.

const IMPERIO_REVISION = 1;

/** @param {{ file: string, id: string, name: string, site: string, languages: string[], about: string, icon?: string, rev?: number, searchPath: string, chapterList: string, extended?: string, sections?: Array<[string, string]>, byChapters?: boolean }} c @returns {Hon.Extension<number>} */
function imperio(c) {
  const SITE = c.site;
  const BARE = SITE.replace(/^https?:\/\/(?:www\.)?/, '');
  const gone = () => host.error('notFound', 'Not on ' + c.name + ' (removed, or a wrong link).');
  const seriesUrl = (/** @type {string} */ id) => SITE + '/manga/' + id + '/';
  /** @param {Array<[string, string]>} list */
  const options = (list) => list.map(([value, label]) => ({ value, label }));
  /**
   * Every picture's address, once the reader has them all. A title the site opens page by page has
   * only one of them in the page, so it's read in the vertical mode of the reader's own menu.
   */
  const PAGES_JS = `(() => {
    const data = document.querySelector('script[data-page="app"]');
    if (!data) return document.readyState === 'complete' && document.title ? { refused: document.title } : null;
    const page = JSON.parse(data.textContent);
    if (page.component !== 'Reader/Chapter') return { locked: true };
    const mode = 'reader:mode:' + page.props.series.slug;
    if (localStorage.getItem(mode) !== 'vertical') {
      localStorage.setItem(mode, 'vertical');
      if (page.props.mode_default !== 'vertical') location.reload();
      return null;
    }
    const want = page.props.pages.length + (page.props.dims || []).length;
    const urls = [...document.querySelectorAll('.reader-pages img')].map((i) => (i.getAttribute('srcset') || '').split(',')
      .map((s) => s.trim().split(' ')).sort((x, y) => parseInt(y[1]) - parseInt(x[1]))[0][0]);
    return want && urls.length >= want && urls.every((u) => u.startsWith('https:')) ? { urls } : null;
  })()`;

  /** @param {string} path @param {ExtensionHost.FetchOptions['query']} [q] */
  async function get(path, q) {
    // The site's own switch for its second catalogue, so a search finds those titles too.
    if (c.extended) await host.cookies.set(SITE + '/', { name: 'cp', value: '3' });
    const r = await host.fetch(SITE + path, { query: q });
    if (r.ok) return r;
    if (r.status === 404) throw gone();
    if (r.status === 429) throw host.error('limit', c.name + ' asks to slow down. Try again in a minute.');
    throw host.error('site', c.name + ' answered ' + r.status + '.');
  }

  /** @param {string} path @param {ExtensionHost.FetchOptions['query']} [q] @returns {Promise<any>} the props of the page */
  async function props(path, q) {
    const [data] = await (await get(path, q)).select('script[data-page="app"]');
    if (!data) throw host.error('site', c.name + "'s pages have changed. The extension needs an update.");
    return JSON.parse(data.text || data.html).props;
  }

  /** @returns {Promise<Array<{ slug: string, name: string }>>} */
  async function genres() {
    const kept = await host.cache.get('genres');
    if (kept) return /** @type {any} */ (kept);
    const list = ((await props('/')).genres || []).map((/** @type {any} */ g) => ({ slug: g.slug, name: clean(g.name) }));
    if (list.length) await host.cache.set('genres', list, 86400);
    return list;
  }

  /** @param {any} s @param {'small' | 'large'} size */
  function picture(s, size) {
    const large = s.cover_canonical || s.cover_lg;
    const url = size === 'large' && large ? large : bestImage({ srcset: s.cover_srcset, src: s.cover }, SITE + '/', 400);
    return url ? { url } : undefined;
  }

  return {
    manifest: {
      id: c.id,
      name: c.name,
      version: '1.' + IMPERIO_REVISION + '.' + (c.rev || 0),
      support: 'https://github.com/mtgims/hon-extensions',
      api: 1,
      description: c.about + ' from ' + BARE,
      icon: c.icon,
      site: SITE + '/',
      languages: c.languages,
      hosts: [BARE],
      rateLimits: [{ host: BARE, requests: 1, seconds: 1 }],
      links: [{ match: '^https?://(?:www\\.)?' + BARE.replace(/\./g, '\\.') + '/manga/(?!page/)([^/?#]+)', id: '$1' }],
      sorts: [
        { key: 'reciente', label: 'Latest update' },
        { key: 'nuevas', label: 'Newest' },
        { key: 'vistas', label: 'Most viewed' },
        { key: 'valoradas', label: 'Top rated' },
        { key: 'seguidas', label: 'Most followed' },
        ...(c.byChapters ? [{ key: 'capitulos', label: 'Most chapters' }] : []),
        { key: 'alfabetico', label: 'A–Z' },
      ],
      feeds: [
        { key: 'reciente', label: 'Latest updates' },
        { key: 'vistas', label: 'Popular' },
        { key: 'nuevas', label: 'New titles' },
      ],
      filters: [
        { key: 'type', type: 'select', label: 'Type', default: '', options: options([['', 'Any'], ['manga', 'Manga'], ['manhwa', 'Manhwa'], ['manhua', 'Manhua'], ['webtoon', 'Webtoon'], ['novel', 'Novel']]) },
        { key: 'status', type: 'select', label: 'Status', default: '', options: options([['', 'Any'], ['ongoing', 'Ongoing'], ['completed', 'Completed'], ['hiatus', 'Hiatus'], ['cancelled', 'Cancelled']]) },
        ...(c.sections ? [/** @type {Hon.Filter} */ ({ key: 'section', type: 'select', label: 'Section', default: '', options: options([['', 'Any'], ...c.sections]) })] : []),
        ...(c.extended ? [/** @type {Hon.Filter} */ ({ key: 'catalogue', type: 'select', label: 'Catalogue', default: '', options: options([['', 'Main'], ['extended', 'Extended']]) })] : []),
      ],
      capabilities: ['suggest'],
    },

    async search(q, cursor) {
      const page = cursor || 1;
      const text = q.text.trim();
      /** @type {any} */
      let d;
      if (text) {
        if (q.include.length || ['type', 'status', 'section', 'catalogue'].some((k) => q.filters[k])) throw host.error('site', c.name + ' searches by name alone, or by genre and filters without a name.');
        d = await props('/' + c.searchPath + '/', { q: text, page: page > 1 ? page : null });
      } else {
        /** @type {Record<string, string>} */
        const p = { orden: q.feed || q.sort || 'reciente' };
        for (const [key, name] of [['type', 'tipo'], ['status', 'estado'], ['section', 'seccion']]) if (q.filters[key]) p[name] = String(q.filters[key]);
        for (const t of q.include) {
          const g = /^(?:genre:|tag:|[^:]*$)/.test(t) && (await genres()).find((x) => tagName(x.name) === tagName(t.slice(t.indexOf(':') + 1)));
          if (!g) throw host.error('site', c.name + ' has no genre "' + t + '".');
          if (p.genero) throw host.error('site', c.name + ' lists one genre at a time.');
          p.genero = g.slug;
        }
        const base = q.filters.catalogue === 'extended' && c.extended ? '/' + c.extended + '/' : '/manga/';
        d = await props(base + (page > 1 ? 'page/' + page + '/' : ''), p);
      }
      /** @type {Hon.Item[]} */
      const items = (Array.isArray(d.series) ? d.series : []).map((/** @type {any} */ s) => ({ id: s.slug, title: clean(s.title), url: seriesUrl(s.slug), kind: 'series', thumb: picture(s, 'small') }));
      return { items, next: d.pagination?.next && items.length ? page + 1 : null, total: d.pagination?.total };
    },

    async item(id) {
      const path = '/manga/' + id + '/';
      const [d, all] = await Promise.all([props(path), get(path + c.chapterList + '.json').then((r) => r.json())]);
      const s = d.series;
      if (!s?.slug) throw gone();
      const title = clean(s.title);
      const tags = (s.genres || []).map((/** @type {any} */ g) => 'genre:' + tagName(g.name));
      // Imperio Manhwa uses its tags for the group that translates the series.
      const groups = d.tags_label ? (s.tags || []).map((/** @type {any} */ g) => clean(g.name)).filter(Boolean) : [];
      if (!d.tags_label) for (const g of s.tags || []) tags.push('tag:' + tagName(g.name));
      for (const name of groups) tags.push('group:' + tagName(name));
      if (s.type) tags.push('type:' + tagName(s.type));
      if (s.status) tags.push('status:' + tagName(s.status));
      for (const [ns, list] of [['author', s.authors], ['artist', s.artists]]) for (const x of list || []) if (clean(x?.name ?? x)) tags.push(ns + ':' + tagName(x?.name ?? x));
      const altTitles = (s.alt_titles || []).map((/** @type {any} */ t) => clean(t?.title ?? t?.name ?? t)).filter((/** @type {string} */ t) => t && t !== title);
      // Only the newest chapters come with a full date; the list of all has day and month alone.
      const dated = new Map((d.chapters || []).map((/** @type {any} */ ch) => [ch.slug, ch]));
      /** @type {Hon.Chapter[]} */
      const chapters = (all.items || []).map((/** @type {any} */ ch) => {
        const known = dated.get(ch.slug);
        const name = clean(known?.title);
        const label = clean(ch.label) + (name && plain(name) !== plain(ch.label) ? ': ' + name : '');
        return { id: ch.slug, title: ch.locked ? 'Locked: ' + label : label, number: chapterNumber(ch.label, ch.slug), posted: known?.published_at || parseDate(ch.published_label), language: c.languages[0], groups: groups.length ? groups : undefined };
      });
      chapters.reverse();
      readingOrder(chapters);
      return {
        id, title, url: seriesUrl(id), kind: 'series', chapters,
        altTitle: altTitles[0],
        altTitles: altTitles.length ? altTitles : undefined,
        thumb: picture(s, 'small'),
        cover: picture(s, 'large'),
        tags: [...new Set(tags)],
        description: textOf(s.synopsis || '') || undefined,
      };
    },

    async pages(req) {
      if (!req.chapter) throw host.error('site', 'Pick a chapter of this series.');
      const got = /** @type {any} */ (await host.browser.run({ url: seriesUrl(req.id) + req.chapter + '/', expression: PAGES_JS, timeout: 30000 }));
      if (got?.locked) throw host.error('login', c.name + ' keeps this chapter locked.');
      if (got?.refused) throw host.error('site', c.name + ' refused the reader page ("' + clean(got.refused) + '").');
      if (!got?.urls?.length) throw host.error('site', c.name + "'s reader didn't give its pages. Try again.");
      return got.urls.map((/** @type {string} */ url) => ({ url }));
    },

    async suggest(text) {
      const t = tagName(text);
      return (await genres()).filter((g) => tagName(g.name).includes(t)).slice(0, 20).map((g) => ({ tag: 'genre:' + tagName(g.name) }));
    },

    tests: {
      async 'the latest list has covers, and a series opens with chapters and pages'() {
        const r = await this.search(query({ feed: 'reciente' }), null);
        if (r.items.length < 10) throw new Error('only ' + r.items.length + ' listed');
        await opensOne(this, r.items, 'last');
      },
    },
  };
}

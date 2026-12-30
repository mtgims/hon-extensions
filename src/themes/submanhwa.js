// @ts-check
// SubManhwa: /capitulos (latest updates, one page), /api/series-search?q= (titles), /serie/<name>,
// /serie/<name>/<number>. Its library page answers only browsers.

const SUBMANHWA_REVISION = 1;

/** @param {{ file: string, id: string, name: string, site: string, languages: string[], about: string, icon?: string, rev?: number }} c @returns {Hon.Extension<number>} */
function submanhwa(c) {
  const SITE = c.site;
  const BARE = SITE.replace(/^https?:\/\//, '');
  const REF = { Referer: SITE + '/' };
  const gone = () => host.error('notFound', 'Not on ' + c.name + ' (removed, or a wrong link).');

  /** @param {string} url @param {ExtensionHost.FetchOptions['query']} [query] */
  async function get(url, query) {
    const r = await host.fetch(url, { query, headers: REF });
    if (r.status === 404) throw gone();
    if (r.status === 429) throw host.error('limit', c.name + ' asks to slow down. Try again in a minute.');
    if (!r.ok) throw host.error('site', c.name + ' answered ' + r.status + '.');
    return r;
  }
  const seriesUrl = (/** @type {string} */ id) => SITE + '/serie/' + id;
  const idOf = (/** @type {unknown} */ url) => /\/serie\/([^/?#]+)/.exec(String(url || ''))?.[1];

  /** @param {string} id @param {unknown} title @param {string | null | undefined} cover @returns {Hon.Item} */
  const card = (id, title, cover) => ({ id, title: clean(title), url: seriesUrl(id), kind: 'series', thumb: cover ? { url: resolveUrl(cover, SITE + '/'), headers: REF } : undefined });

  return {
    manifest: {
      id: c.id,
      name: c.name,
      version: '1.' + SUBMANHWA_REVISION + '.' + (c.rev || 0),
      support: 'https://github.com/mtgims/hon-extensions',
      api: 1,
      description: c.about + ' from ' + BARE,
      icon: c.icon,
      site: SITE + '/',
      languages: c.languages,
      hosts: [BARE],
      rateLimits: [{ host: BARE, requests: 2, seconds: 1 }],
      links: [{ match: '^https?://(?:www\\.)?submanhwa\\.com/serie/([^/?#]+)', id: '$1' }],
      feeds: [{ key: 'latest', label: 'Latest updates' }],
    },

    async search(q) {
      if (q.include.length) throw host.error('site', c.name + ' can’t be searched by genre.');
      const text = q.text.trim();
      /** @type {Map<string, Hon.Item>} */
      const seen = new Map();
      if (text) {
        const found = await (await get(SITE + '/api/series-search', { q: text })).json();
        for (const s of found.items || []) {
          const id = idOf(s.url);
          if (id) seen.set(id, card(id, s.name, s.cover));
        }
      } else {
        for (const row of await (await get(SITE + '/capitulos')).select('.lc-card', { href: '.lc-cv@href', title: '.lc-nm', cover: '.lc-cv img@src' })) {
          const id = idOf(row.href);
          if (id && !seen.has(id)) seen.set(id, card(id, row.title, row.cover));
        }
      }
      return { items: [...seen.values()], next: null };
    },

    async item(id) {
      const r = await get(seriesUrl(id));
      const [d] = await r.select('html', { title: '.sr-info h1', alt: '.sr-alt', cover: 'img.sr-cover@src', state: '.sr-badge:not(.type)', type: '.sr-badge.type', about: '.sr-summary p' });
      if (!clean(d?.title)) throw gone();
      const tags = [];
      for (const a of await r.select('.sr-cat, .sr-tag')) tags.push('genre:' + tagName(a.text || ''));
      for (const a of await r.select('.sr-meta a[href*="author="]')) tags.push('author:' + tagName(a.text || ''));
      if (clean(d.type)) tags.push('type:' + tagName(d.type || ''));
      if (clean(d.state)) tags.push('status:' + tagName(d.state || ''));
      const altTitles = clean(d.alt).split(/\s+\/\s+/).filter((x) => x && x !== clean(d.title));
      /** @type {Hon.Chapter[]} */
      const chapters = [];
      /** @param {string} html */
      const read = (html) => {
        for (const row of html.split(/class="lc-row[ "]/).slice(1)) {
          const ch = /\/serie\/[^/"]+\/([^/?#"]+)"/.exec(row)?.[1];
          const number = Number(/data-num="([^"]+)"/.exec(row)?.[1] || NaN);
          const name = textOf(/class="lc-t"[^>]*>([\s\S]*?)<\/a>/.exec(row)?.[1] || '');
          const time = textOf(/class="lc-d"[^>]*>([\s\S]*?)<\/div>/.exec(row)?.[1] || '');
          if (ch) chapters.push({ id: ch, title: name, number: Number.isFinite(number) ? number : undefined, posted: parseDate(/\d{1,2} [a-z]{3,}\.? \d{4}|hace .*/i.exec(time)?.[0], 'dmy'), language: 'es' });
        }
      };
      // The page holds only the newest chapters of a long list; the address in its script has them all.
      const list = /"url":"(https:[^"]+lista-capitulos[^"]+)"/.exec((await r.text()).replace(/\\\//g, '/'))?.[1];
      let more = !!list;
      while (list && more) {
        const block = await (await get(list, { orden: 'desc', offset: chapters.length, limit: 200, vol: 0, dl: 0, up: 0 })).json();
        const before = chapters.length;
        read(String(block.html || ''));
        more = !!block.mas && chapters.length > before;
      }
      if (!chapters.length) read(await r.text());
      chapters.reverse();
      readingOrder(chapters);
      return {
        ...card(id, d.title, d.cover),
        altTitle: altTitles[0],
        altTitles: altTitles.length ? altTitles : undefined,
        tags: [...new Set(tags)],
        description: clean(d.about) || undefined,
        chapters,
      };
    },

    async pages(req) {
      if (!req.chapter) throw host.error('site', 'Pick a chapter of this series.');
      const r = await get(seriesUrl(req.id) + '/' + req.chapter);
      const list = /var pages = (\[.*?\]);/s.exec(await r.text())?.[1];
      const urls = /** @type {Array<{ page_image: string }>} */ (JSON.parse(list || '[]')).map((p) => p.page_image).filter(Boolean);
      if (!urls.length) throw host.error('site', c.name + ' has no pages for this chapter.');
      return urls.map((u) => ({ url: resolveUrl(u, SITE + '/'), headers: REF }));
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

// @ts-check
// YupManga (www.yupmanga.com): lists, genres and tags as pages, chapters at
// /ajax/load_chapters.php. A chapter opens with the answer to a question that the site's script
// reads from the styles of its own series page, and sometimes only after an ad page's countdown.
// How a chapter is opened: from Keiyoushi's Yupmanga extension
// (https://github.com/keiyoushi/extensions-source, Apache License 2.0).

const YUPMANGA_REVISION = 1;

/** @param {{ file: string, id: string, name: string, site: string, languages: string[], about: string, icon?: string, rev?: number }} c @returns {Hon.Extension<number>} */
function yupmanga(c) {
  const SITE = c.site;
  const BARE = SITE.replace(/^https?:\/\/(?:www\.)?/, '');
  const gone = () => host.error('notFound', 'Not on ' + c.name + ' (removed, or a wrong link).');
  const seriesUrl = (/** @type {string} */ id) => SITE + '/series.php?id=' + id;
  const AJAX = { 'X-Requested-With': 'XMLHttpRequest' };

  /** @param {ExtensionHost.Response} r */
  function checked(r) {
    if (r.ok) return r;
    if (r.status === 404) throw gone();
    if (r.status === 429) throw host.error('limit', c.name + ' asks to slow down. Try again in a few minutes.');
    throw host.error('site', c.name + ' answered ' + r.status + '.');
  }
  /** @param {string} path @param {ExtensionHost.FetchOptions['query']} [q] @param {Record<string, string>} [headers] */
  const get = async (path, q, headers) => checked(await host.fetch(SITE + path, { query: q, headers: { Referer: SITE + '/', ...headers } }));

  /** @param {ExtensionHost.Response} r @returns {Promise<Hon.Item[]>} */
  async function cards(r) {
    /** @type {Map<string, Hon.Item>} */
    const seen = new Map();
    for (const x of await r.select('div.comic-card', { href: 'a@href', title: 'h3', src: 'img@src' })) {
      const id = /[?&]id=([^&#]+)/.exec(String(x.href || ''))?.[1];
      if (id && !seen.has(id)) seen.set(id, { id, title: clean(x.title), url: seriesUrl(id), kind: 'series', thumb: x.src ? { url: resolveUrl(x.src, SITE + '/') } : undefined });
    }
    return [...seen.values()];
  }

  /** What the challenge answers on the series page, opened without its scripts and pictures.
   * @param {string} url @param {string} html @param {string} challenge */
  async function answerTo(url, html, challenge) {
    const page = html.replace(/<script\b[^>]*>[\s\S]*?<\/script>/gi, '').replace(/<(?:img|iframe|link)\b[^>]*>/gi, '');
    const answer = await host.browser.run({
      url, html: page, timeout: 20000,
      expression: `(() => {
        if (document.readyState !== 'complete') return null;
        if (!window.honAnswer) {
          const a = window.honAnswer = { value: null };
          const failed = () => { a.value = { failed: true }; };
          try {
            Promise.resolve(new Function(${JSON.stringify(challenge)})()).then((v) => { a.value = { answer: String(v) }; }, failed);
          } catch (e) { failed(); }
        }
        return window.honAnswer.value;
      })()`,
    });
    const said = /** @type {{ answer?: string } | null} */ (answer);
    if (!said?.answer) throw host.error('site', c.name + "'s check of the page didn't work. Try again.");
    return said.answer;
  }

  /** Waits out the ad page's countdown and says so, as that page does. @param {string} html @param {string} at */
  async function passAd(html, at) {
    const ticket = /adTicket\s*=\s*(\{[^}]*\})/.exec(html)?.[1];
    if (!ticket) throw host.error('site', c.name + ' put a page before this chapter that Hon cannot pass.');
    const { chapter, nonce } = JSON.parse(ticket);
    await host.sleep(Number(/let\s+countdown\s*=\s*(\d+)/.exec(html)?.[1] || 8) * 1000);
    for (let i = 0; i < 3; i++) {
      const r = await host.fetch(SITE + '/ajax/complete_ad_interstitial.php', { method: 'POST', headers: { ...AJAX, Referer: at }, form: { identifier: 'chapter_entrance', chapter: String(chapter), nonce: String(nonce) } });
      // 409: the site's own clock hasn't reached the end yet.
      if (r.status !== 409) return;
      await host.sleep(1500);
    }
  }

  return {
    manifest: {
      id: c.id,
      name: c.name,
      version: '1.' + YUPMANGA_REVISION + '.' + (c.rev || 0),
      support: 'https://github.com/mtgims/hon-extensions',
      api: 1,
      description: c.about + ' from ' + BARE,
      icon: c.icon,
      site: SITE + '/',
      languages: c.languages,
      hosts: [BARE],
      rateLimits: [{ host: BARE, requests: 1, seconds: 1 }],
      links: [{ match: '^https?://(?:www\\.)?yupmanga\\.com/series\\.php\\?(?:[^#]*&)?id=([^&#]+)', id: '$1' }],
      feeds: [{ key: 'latest', label: 'Latest updates' }, { key: 'popular', label: 'Most read' }],
      filters: [{ key: 'type', type: 'select', label: 'Type', default: '', options: [{ value: '', label: 'Any' }, { value: 'MANGA', label: 'Manga' }, { value: 'MANHWA', label: 'Manhwa' }, { value: 'NOVELA', label: 'Novel' }] }],
    },

    async search(q, cursor) {
      const page = cursor || 1;
      const text = q.text.trim();
      const type = String(q.filters.type || '');
      if (q.include.length && (text || type || q.include.length > 1)) throw host.error('site', c.name + ' searches by one genre or tag, or by name.');
      let path = '/';
      /** @type {Record<string, string | number>} */
      const p = { page };
      if (q.include.length) {
        const [, ns, name] = /^(?:([a-z]+):)?(.*)$/.exec(q.include[0]) || [];
        if (ns && ns !== 'genre' && ns !== 'tag') throw host.error('site', c.name + ' searches by genre, tag or name, not by ' + ns + '.');
        path = (ns === 'tag' ? '/tag/' : '/genero/') + encodeURIComponent(name);
      } else if (text) {
        if (text.length < 3) throw host.error('site', c.name + ' needs three letters or more.');
        path = '/search.php';
        p.q = text;
        if (type) p.type = type;
      } else if (q.feed === 'popular' || type) {
        if (type === 'NOVELA') throw host.error('site', c.name + ' lists novels only for a name.');
        path = '/top';
        delete p.page;
        if (type) p.filter_type = type;
      }
      const r = await get(path, p);
      const items = await cards(r);
      const next = '&page=' + (page + 1);
      const more = (await r.select('div.flex a[href]', { href: '@href' })).some((a) => ('&' + String(a.href).split('?')[1] + '&').includes(next + '&'));
      return { items, next: more && items.length ? page + 1 : null };
    },

    async item(id) {
      const r = await get('/series.php', { id });
      const [d] = await r.select('main > div.container', { title: 'h1', about: 'p#synopsisText', state: 'span:has(> i[title="Estado"])', author: 'i[title="Autor"] + span' });
      if (!d?.title) throw gone();
      const title = clean(d.title);
      const tags = [];
      for (const t of await r.select('#genres-tags-container a[href]', { href: '@href', name: '' })) tags.push((String(t.href).startsWith('/tag/') ? 'tag:' : 'genre:') + tagName(t.name || ''));
      if ((await r.select('#genres-tags-container i.fa-exclamation-triangle')).length) tags.push('genre:+18');
      const author = clean(d.author);
      if (author && author !== 'Desconocido') tags.push('author:' + tagName(author));
      if (clean(d.state)) tags.push('status:' + tagName(d.state || ''));
      const [cover] = await r.select('meta[property="og:image"]', { src: '@content' });
      /** @type {Hon.Chapter[]} */
      const chapters = [];
      for (let page = 1, last = 1; page <= last; page++) {
        const list = await (await get('/ajax/load_chapters.php', { series_id: id, page, order: 'newest_first' }, AJAX)).json();
        last = Number(list.totalPages) || 1;
        // Its own ids change with every visit; the number is what stays.
        for (const x of await host.select(String(list.html || ''), 'div.comic-card', { key: 'a[data-chapter-key]@data-chapter-key', pages: 'a@data-pages', title: 'h3' })) {
          if (x.key) chapters.push({ id: String(x.key), title: clean(x.title), number: Number(x.key), pages: Number(x.pages) || undefined, language: 'es' });
        }
      }
      chapters.reverse();
      return { id, title, url: seriesUrl(id), kind: 'series', chapters, thumb: cover?.src ? { url: resolveUrl(cover.src, SITE + '/') } : undefined, tags: [...new Set(tags)], description: clean(d.about) || undefined };
    },

    async pages(req) {
      if (!req.chapter) throw host.error('site', 'Pick a chapter of this series.');
      const url = seriesUrl(req.id);
      const headers = { ...AJAX, Referer: url };
      const form = { chapter_key: req.chapter, s: req.id };
      const html = await (await get('/series.php', { id: req.id })).text();
      const asked = await checked(await host.fetch(SITE + '/ajax/get_challenge.php', { method: 'POST', headers, form })).json();
      if (!asked.success || !asked.challenge_js || !asked.challenge_id) throw host.error('site', c.name + " didn't open this chapter. Refresh its chapters.");
      const answer = await answerTo(url, html, String(asked.challenge_js));
      const opened = await host.fetch(SITE + '/ajax/open_chapter.php', { method: 'POST', headers, form: { ...form, challenge_id: String(asked.challenge_id), answer } });
      const access = await opened.json().catch(() => ({}));
      if (opened.status === 429 || access.error === 'quota_exceeded') throw host.error('limit', c.name + ' lets visitors open only so many chapters' + (access.message ? ': ' + clean(access.message) : '.'));
      if (!access.success || !access.token || !access.chapter_id) throw host.error('site', c.name + " didn't open this chapter" + (access.error ? ' (' + clean(access.error) + ').' : '.'));

      const reader = { chapter: String(access.chapter_id), token: String(access.token), page: 1 };
      let r = await get('/reader_v2.php', reader, { Referer: url });
      if (r.url.includes('/box-modal.php')) {
        await passAd(await r.text(), r.url);
        r = await get('/reader_v2.php', reader, { Referer: r.url });
      }
      const total = Number(/totalPages:\s*(\d+)/.exec(await r.text())?.[1]);
      if (!total) throw host.error('site', c.name + ' has no pages for this chapter.');
      return Array.from({ length: total }, (_, i) => ({
        url: SITE + '/image-proxy-v2.php?chapter=' + encodeURIComponent(reader.chapter) + '&page=' + (i + 1) + '&token=' + encodeURIComponent(reader.token) + '&context=reader',
        headers: { Referer: r.url },
      }));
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

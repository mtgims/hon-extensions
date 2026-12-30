// @ts-check
// MangaVault: an Astro site. Lists come from /api/mangas/search; a series' and a chapter's page
// carry a token in an island's props for /api/v1/series-chapters and /api/v1/reader-pages.
// Its API answers only with the cookie its own small sum gives, for two hours.
// How the sum and the tokens work: from Keiyoushi's MangaVault extension
// (https://github.com/keiyoushi/extensions-source, Apache License 2.0).

const MANGAVAULT_REVISION = 1;

/** @param {{ file: string, id: string, name: string, site: string, languages: string[], about: string, icon?: string, rev?: number }} c @returns {Hon.Extension<number>} */
function mangavault(c) {
  const SITE = c.site;
  const BARE = SITE.replace(/^https?:\/\/(?:www\.)?/, '');
  const gone = () => host.error('notFound', 'Not on ' + c.name + ' (removed, or a wrong link).');
  const seriesUrl = (/** @type {string} */ id) => SITE + '/manga/' + id;
  /** @param {Array<[string, string]>} list */
  const options = (list) => list.map(([value, label]) => ({ value, label }));

  /** @param {string} path @param {string} from the page that asks @param {ExtensionHost.FetchOptions} [more] */
  const ask = (path, from, more) => host.fetch(SITE + path, { ...more, headers: { Referer: SITE + from } });

  /** @param {ExtensionHost.Response} r */
  function checked(r) {
    if (r.ok) return r;
    if (r.status === 404) throw gone();
    if (r.status === 429) throw host.error('limit', c.name + ' asks to slow down. Try again in a minute.');
    throw host.error('site', c.name + ' answered ' + r.status + '.');
  }

  /** The number whose SHA-256 with the site's nonce starts with enough zeros. */
  async function passShield() {
    const s = await checked(await ask('/api/v1/shield', '/explore')).json();
    const zeros = '0'.repeat(Number(s.difficulty) || 0);
    if (zeros.length > 4) throw host.error('site', c.name + ' changed its check. The extension needs an update.');
    for (let from = 0; from < 2000000; from += 256) {
      const hashes = await Promise.all(Array.from({ length: 256 }, (_, i) => host.crypto.digest('sha256', s.nonce + ':' + (from + i))));
      const at = hashes.findIndex((h) => h.startsWith(zeros));
      if (at < 0) continue;
      checked(await ask('/api/v1/shield', '/explore', { method: 'POST', json: { nonce: s.nonce, ts: s.ts, sol: String(from + at), sig: s.sig } }));
      return;
    }
    throw host.error('site', c.name + "'s check found no answer.");
  }
  /** @type {Promise<void> | null} */
  let passing = null;

  /** @param {string} path @param {string} from @param {ExtensionHost.FetchOptions['query']} query */
  async function api(path, from, query) {
    for (let again = false; ; again = true) {
      if (again || !(await host.cookies.get(SITE + '/')).__mv_sh) await (passing ??= passShield().finally(() => { passing = null; }));
      const r = await ask(path, from, { query });
      if (r.status !== 403) return checked(r).json();
      const why = (await r.json().catch(() => null))?.error;
      if (why === 'registration_required') throw host.error('login', c.name + ' lets visitors read three chapters. Sign in to read more.');
      if (again) throw host.error('site', c.name + ' refused (403).');
    }
  }

  /** Astro writes [0, value] and [1, list]. @param {any} v @returns {any} */
  function fromAstro(v) {
    if (Array.isArray(v) && v.length === 2 && typeof v[0] === 'number') return v[0] === 1 ? v[1].map(fromAstro) : fromAstro(v[1]);
    if (v && typeof v === 'object' && !Array.isArray(v)) return Object.fromEntries(Object.entries(v).map(([k, x]) => [k, fromAstro(x)]));
    return v;
  }

  /** @param {ExtensionHost.Response} r @param {string} key @returns {Promise<any>} what the page's island has under key */
  async function island(r, key) {
    for (const i of await r.select('astro-island[props]', { props: '@props' })) {
      if (!i.props?.includes('"' + key + '"')) continue;
      const found = fromAstro(JSON.parse(i.props))[key];
      if (found) return found;
    }
    return null;
  }

  /** @returns {Promise<Array<{ value: string, label: string }>>} */
  async function genres() {
    const kept = await host.cache.get('genres');
    if (kept) return /** @type {any} */ (kept);
    const list = (await island(checked(await ask('/explore', '/')), 'taxonomyOptions')) || [];
    if (list.length) await host.cache.set('genres', list, 86400);
    return list;
  }

  /** @param {any} m */
  const names = (m) => Object.values(m.alternative_titles || {}).map(clean).filter((t) => t && t !== clean(m.title));

  return {
    manifest: {
      id: c.id,
      name: c.name,
      version: '1.' + MANGAVAULT_REVISION + '.' + (c.rev || 0),
      support: 'https://github.com/mtgims/hon-extensions',
      api: 1,
      description: c.about + ' from ' + BARE,
      icon: c.icon,
      site: SITE + '/',
      languages: c.languages,
      hosts: [BARE],
      rateLimits: [{ host: BARE, requests: 3, seconds: 1 }],
      links: [{ match: '^https?://(?:www\\.)?mangavault\\.lat/manga/([^/?#]+)', id: '$1' }],
      login: { url: SITE + '/auth/login', cookies: ['authjs.session-token'] },
      feeds: [
        { key: 'latest', label: 'Latest updates' },
        { key: 'popular', label: 'Popular this week' },
      ],
      filters: [
        { key: 'type', type: 'select', label: 'Type', default: '', options: options([['', 'Any'], ['manga', 'Manga'], ['manhwa', 'Manhwa'], ['manhua', 'Manhua'], ['comic', 'Comic'], ['novel', 'Novel']]) },
        { key: 'demographic', type: 'select', label: 'Demographic', default: '', options: options([['', 'Any'], ['shonen', 'Shonen'], ['seinen', 'Seinen'], ['shojo', 'Shojo'], ['josei', 'Josei']]) },
        { key: 'status', type: 'select', label: 'Status', default: '', options: options([['', 'Any'], ['Publishing', 'Ongoing'], ['Finished', 'Completed'], ['On Hiatus', 'Hiatus']]) },
        { key: 'nsfw', type: 'select', label: '+18', default: 'include', options: options([['include', 'Shown'], ['exclude', 'Left out'], ['only', 'Only +18']]) },
      ],
      capabilities: ['suggest'],
    },

    async search(q, cursor) {
      if (q.feed === 'popular') {
        const r = checked(await ask('/', '/'));
        /** @type {Map<string, Hon.Item>} */
        const seen = new Map();
        for (const s of await r.select('section', { head: 'h2', links: ['a[href^="/manga/"]@href'], titles: ['a[href^="/manga/"] h3'], covers: ['a[href^="/manga/"] img@src'] })) {
          if (!/^popular/i.test(clean(s.head)) || s.links.length !== s.titles.length) continue;
          s.links.forEach((href, i) => {
            const id = /^\/manga\/([^/?#]+)/.exec(href)?.[1];
            if (id && !seen.has(id)) seen.set(id, { id, title: clean(s.titles[i]), url: seriesUrl(id), kind: 'series', thumb: s.covers.length === s.links.length ? { url: resolveUrl(s.covers[i], SITE + '/') } : undefined });
          });
        }
        if (!seen.size) throw host.error('site', c.name + "'s home page has changed. The extension needs an update.");
        return { items: [...seen.values()], next: null };
      }
      const page = cursor || 1;
      /** @type {Record<string, string | number>} */
      const p = { nsfwMode: String(q.filters.nsfw || 'include') };
      if (q.text.trim()) p.q = q.text.trim().slice(0, 100);
      for (const key of ['type', 'demographic', 'status']) if (q.filters[key]) p[key] = String(q.filters[key]);
      for (const t of q.include) {
        const g = /^(?:genre:|tag:|[^:]*$)/.test(t) && (await genres()).find((x) => tagName(x.label) === tagName(t.slice(t.indexOf(':') + 1)));
        if (!g) throw host.error('site', c.name + ' has no genre "' + t + '".');
        if (p.genres) throw host.error('site', c.name + ' lists one genre at a time.');
        p.genres = g.value;
      }
      if (page > 1) p.page = page;
      const r = await api('/api/mangas/search', '/explore', p);
      /** @type {Hon.Item[]} */
      const items = (r.results || []).map((/** @type {any} */ m) => ({ id: m.slug, title: clean(m.title), altTitles: names(m), url: seriesUrl(m.slug), kind: 'series', thumb: m.cover_url ? { url: m.cover_url } : undefined }));
      return { items, next: r.hasMore && items.length ? page + 1 : null };
    },

    async item(id) {
      const r = checked(await ask('/manga/' + id, '/explore'));
      const [d] = await r.select('main', { title: 'h1', cover: 'img[fetchpriority="high"]@src', about: 'details p', facts: ['p'], chips: ['span.rounded-full.capitalize'] });
      const title = clean(d?.title);
      if (!title) throw gone();
      const by = d.facts.findIndex((t) => /^por\s/.test(clean(t)));
      const altTitles = by >= 0 ? clean(d.facts[by + 1]).split(' · ').filter((x) => x && x !== title && x !== clean(d.about)) : [];
      /** @type {string[]} */
      const tags = [];
      const known = new Set((await genres()).map((g) => tagName(g.label)));
      for (const chip of d.chips.map(tagName)) {
        if (/^(?:manga|manhwa|manhua|comic|novel|novela)$/.test(chip)) tags.push('type:' + chip);
        else if (/^(?:en emisión|finalizado|pausado)$/.test(chip)) tags.push('status:' + chip);
        else if (known.has(chip)) tags.push('genre:' + chip);
        else tags.push('demographic:' + chip);
      }
      if (by >= 0) for (const name of clean(d.facts[by]).replace(/^por\s+/, '').split(/\s*,\s*/)) if (name) tags.push('author:' + tagName(name));
      const token = await island(r, 'chaptersToken');
      const list = token ? (await api('/api/v1/series-chapters', '/manga/' + id, { t: token })).chapters || [] : [];
      /** @type {Hon.Chapter[]} */
      const chapters = list.map((/** @type {any} */ ch) => {
        const number = Number(ch.chapter_number);
        const name = clean(ch.title);
        return { id: String(ch.chapter_number), title: name && !/^cap[ií]tulo\s*[\d.]+$/i.test(name) ? 'Capítulo ' + ch.chapter_number + ': ' + name : 'Capítulo ' + ch.chapter_number, number: Number.isFinite(number) ? number : undefined, posted: ch.created_at || undefined, language: 'es' };
      });
      chapters.sort((a, b) => (a.number ?? Infinity) - (b.number ?? Infinity));
      return {
        id, title, url: seriesUrl(id), kind: 'series', chapters,
        altTitle: altTitles[0],
        altTitles: altTitles.length ? altTitles : undefined,
        thumb: d.cover ? { url: resolveUrl(d.cover, SITE + '/') } : undefined,
        tags: [...new Set(tags)],
        description: clean(d.about) || undefined,
      };
    },

    async pages(req) {
      if (!req.chapter) throw host.error('site', 'Pick a chapter of this series.');
      const path = '/manga/' + req.id + '/' + req.chapter;
      const token = await island(checked(await ask(path, '/manga/' + req.id)), 'readerToken');
      if (!token) throw host.error('site', c.name + ' has no pages for this chapter.');
      const pages = (await api('/api/v1/reader-pages', path, { t: token })).pages || [];
      if (!pages.length) throw host.error('site', c.name + ' has no pages for this chapter.');
      return pages.map((/** @type {string} */ url) => ({ url: resolveUrl(url, SITE + '/') }));
    },

    async suggest(text) {
      const t = tagName(text);
      return (await genres()).filter((g) => tagName(g.label).includes(t)).slice(0, 20).map((g) => ({ tag: 'genre:' + tagName(g.label) }));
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

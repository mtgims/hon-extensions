// @ts-check
// LectorTMO's WordPress copy (lectortmo.vip): lists from admin-ajax's mn_archive_filter (with a
// nonce from /manga/), chapters on the series page, pages in #reader-strip. Built with what
// Keiyoushi's LectorTMO (unoriginal) extension for Mihon (src/es/lectortmounoriginal) learned.

// Raised when this file changes in a way users should get: the version is
// 1.<LECTORTMO_REVISION>.<its own rev>.
const LECTORTMO_REVISION = 0;

/**
 * @typedef {object} LectorTmoSite
 * @property {string} file
 * @property {string} id
 * @property {string} name
 * @property {string} site  https://host, no trailing slash
 * @property {string[]} languages
 * @property {number} [rev]
 * @property {string} [icon]  a file in icons/, built in by tool/themes.py
 */

/** @param {LectorTmoSite} c @returns {Hon.Extension<number>} */
function lectortmo(c) {
  const SITE = c.site.replace(/\/+$/, '');
  const BARE = SITE.replace(/^https?:\/\//, '').replace(/^www\./, '');
  const REF = { Referer: SITE + '/' };
  const seriesUrl = (/** @type {string} */ id) => SITE + '/manga/' + id + '/';
  const STATUS = /** @type {Record<string, string>} */ ({ 'en emisión': 'ongoing', finalizado: 'completed', 'en pausa': 'hiatus', descontinuado: 'cancelled' });

  /** @param {string} url */
  async function get(url) {
    const r = await host.fetch(url, { headers: REF });
    if (r.status === 404) throw host.error('notFound', 'Not on ' + c.name + ' (removed, or a wrong link).');
    if (r.status === 429) throw host.error('limit', c.name + ' asks to slow down. Try again in a minute.');
    if (!r.ok) throw host.error('site', c.name + ' answered ' + r.status + '.');
    return r;
  }

  /** The archive page's nonce and genres. @param {boolean} [fresh] @returns {Promise<{ nonce: string, genres: Array<{ value: string, name: string }> }>} */
  async function archive(fresh) {
    /** @type {any} */
    const kept = fresh ? null : await host.cache.get('archive');
    if (kept) return kept;
    const r = await get(SITE + '/manga/');
    const html = await r.text();
    const nonce = /nonce:\s*"(\w+)"/.exec(html)?.[1] || '';
    const genres = (await r.select('#filter-genre option', { value: '@value', text: '' })).filter((o) => o.value).map((o) => ({ value: decodeURIComponent(String(o.value)), name: clean(o.text) }));
    const out = { nonce, genres };
    await host.cache.set('archive', /** @type {any} */ (out), 3600);
    return out;
  }

  /** @param {string | null | undefined} href */
  const idOf = (href) => /\/manga\/([^/?#]+)/.exec(String(href || ''))?.[1];

  const rev = c.rev || 0;

  return {
    manifest: {
      id: c.id,
      name: c.name,
      version: '1.' + LECTORTMO_REVISION + '.' + rev,
      support: 'https://github.com/mtgims/hon-extensions',
      api: 1,
      description: 'Manga, manhwa and manhua in Spanish from ' + BARE,
      icon: c.icon,
      site: SITE + '/',
      languages: c.languages,
      hosts: [BARE],
      rateLimits: [{ host: BARE, requests: 2, seconds: 1 }],
      links: [{ match: '^https?://(?:www\\.)?' + BARE.replace(/\./g, '\\.') + '/manga/([^/?#]+)', id: '$1' }],
      sorts: [
        { key: 'date', label: 'Newest' },
        { key: 'views', label: 'Most viewed' },
        { key: 'title', label: 'A–Z' },
        { key: 'title-desc', label: 'Z–A' },
      ],
      feeds: [
        { key: 'latest', label: 'Latest' },
        { key: 'popular', label: 'Popular' },
      ],
      filters: [
        {
          key: 'status', type: 'select', label: 'Status', default: '',
          options: [['', 'Any'], ['currently publishing', 'Ongoing'], ['finished', 'Completed'], ['on hiatus', 'Hiatus'], ['not yet published', 'Not out yet'], ['discontinued', 'Discontinued']].map(([value, label]) => ({ value, label })),
        },
      ],
      capabilities: ['suggest'],
    },

    async search(q, cursor) {
      const page = cursor || 1;
      if (q.include.length > 1) throw host.error('site', c.name + ' searches one genre at a time.');
      let genre = '';
      for (const t of q.include) {
        const at = t.indexOf(':'), ns = at < 0 ? 'genre' : t.slice(0, at), name = tagName(at < 0 ? t : t.slice(at + 1));
        if (ns !== 'genre' && ns !== 'tag') throw host.error('site', c.name + ' searches by genre only, not "' + t + '".');
        const g = (await archive()).genres.find((x) => tagName(x.name) === name);
        if (!g) throw host.error('site', c.name + ' has no genre "' + name + '".');
        genre = g.value;
      }
      const form = {
        action: 'mn_archive_filter', paged: String(page), search: q.text.trim(),
        orderby: q.feed === 'popular' ? 'views' : q.feed === 'latest' ? 'date' : q.sort || 'date',
        media_type: '', genre, demographic: '', status: String(q.filters.status || ''),
      };
      let d;
      for (let attempt = 0; attempt < 2; attempt++) {
        const { nonce } = await archive(attempt > 0);
        const r = await host.fetch(SITE + '/wp-admin/admin-ajax.php', { method: 'POST', form: { ...form, nonce }, headers: { Referer: SITE + '/manga/', 'X-Requested-With': 'XMLHttpRequest' } });
        if (r.status === 429) throw host.error('limit', c.name + ' asks to slow down. Try again in a minute.');
        d = r.ok ? await r.json().catch(() => null) : null;
        if (d?.success !== false && d?.data?.html != null) break;
      }
      if (d?.data?.html == null) throw host.error('site', c.name + ' refused the search. Try again in a minute.');
      const html = String(d.data.html);
      const rows = await host.select(html, 'div.manga-card-wrapper > a', { href: '@href', title: 'h3.manga-title', src: '.manga-cover-wrap img@src', data: '.manga-cover-wrap img@data-src' });
      /** @type {Map<string, Hon.Item>} */
      const seen = new Map();
      for (const row of rows) {
        const id = idOf(row.href);
        const src = row.data || row.src;
        if (id && !seen.has(id)) seen.set(id, { id, title: clean(row.title), url: seriesUrl(id), kind: 'series', thumb: src ? { url: String(src), headers: REF } : undefined });
      }
      const more = (await host.select(html, '#manga-pagination a.next')).length > 0;
      return { items: [...seen.values()], next: more ? page + 1 : null };
    },

    async item(id) {
      const url = seriesUrl(id);
      const r = await get(url);
      const [d] = await r.select('html', { title: 'main h1', orig: 'main h1 + p', cover: 'main section img@src', og: 'meta[property="og:image"]@content' });
      const title = clean(d?.title);
      if (!title) throw host.error('notFound', 'Not on ' + c.name + ' (removed, or a wrong link).');
      const tags = [];
      for (const g of await r.select('main a[href*="/manga-genre/"]')) tags.push('genre:' + tagName(g.text));
      const badges = (await r.select('main div.flex.flex-wrap.gap-2.mb-4 > span')).map((s) => clean(s.text));
      for (const b of badges) {
        const st = STATUS[b.toLowerCase()];
        tags.push(st ? 'status:' + st : 'type:' + tagName(b));
      }
      const group = clean((await r.select('a[href*="/grupo/"] p.font-bold'))[0]?.text);
      const syn = (await r.select('[data-syn-full], [data-syn-short]'))[0]?.html || '';
      const rows = await r.select('#mn-chapters-list a.chapter-card', { href: '@href', name: 'span.font-bold', date: 'div:last-child > span' });
      /** @type {Hon.Chapter[]} */
      const chapters = [];
      for (const row of rows) {
        const ch = /\/manga-chapter\/([^/?#]+)/.exec(String(row.href || ''))?.[1];
        if (!ch) continue;
        const name = clean(row.name);
        chapters.push({ id: ch, title: name, number: chapterNumber(name, ch), posted: parseDate(row.date, 'dmy'), language: c.languages[0], groups: group ? [group] : undefined });
      }
      if (chapters.length > 1 && (chapters[0].number ?? 0) > (chapters[chapters.length - 1].number ?? 0)) chapters.reverse();
      readingOrder(chapters);
      const cover = d?.cover || d?.og;
      const orig = clean(d?.orig);
      return {
        id,
        title,
        altTitle: orig || undefined,
        thumb: cover ? { url: String(cover), headers: REF } : undefined,
        url,
        kind: 'series',
        tags: [...new Set(tags)],
        description: textOf(syn.replace(/<\/p>\s*<p[^>]*>/gi, '\n\n')) || undefined,
        chapters,
      };
    },

    async pages(req) {
      if (!req.chapter) throw host.error('site', 'Pick a chapter of this series.');
      const url = SITE + '/manga-chapter/' + req.chapter + '/';
      const r = await get(url);
      const urls = (await r.select('main#reader-strip img, #reader-strip img', { src: '@src', data: '@data-src' })).map((i) => String(i.data || i.src || '')).filter((u) => /^https?:/.test(u));
      if (!urls.length) throw host.error('site', c.name + ' has no pages for this chapter.');
      return urls.map((u) => ({ url: u, headers: { Referer: url } }));
    },

    async suggest(text) {
      const t = tagName(text);
      return (await archive()).genres.filter((g) => tagName(g.name).includes(t)).slice(0, 20).map((g) => ({ tag: 'genre:' + tagName(g.name) }));
    },

    tests: {
      async 'the latest list has covers, and a series opens with chapters and pages'() {
        const r = await this.search(query({ feed: 'latest' }), null);
        if (r.items.length < 10) throw new Error('only ' + r.items.length + ' listed');
        const item = await this.item(r.items[0].id);
        const ch = item.chapters || [];
        if (!ch.length) throw new Error('no chapters');
        if (!(await this.pages({ id: item.id, chapter: ch[0].id })).length) throw new Error('no pages');
      },
    },
  };
}

// @ts-check
// Blogger sites on the ZeistManga template: series and chapters are posts, found through
// Blogger's JSON feeds (/feeds/posts/default/-/<label>). Each site is a line in
// zeistmanga.sites.json. Built with what Keiyoushi's ZeistManga theme for Mihon
// (lib-multisrc/zeistmanga) learned about where these sites keep each series' chapter label.

// Raised when this file changes in a way users should get: every site's version is
// 1.<ZEIST_REVISION>.<its own rev>.
const ZEIST_REVISION = 2;

/**
 * @typedef {object} ZeistSite
 * @property {string} file
 * @property {string} id
 * @property {string} name
 * @property {string} site  https://host, no trailing slash
 * @property {string[]} languages
 * @property {boolean} [adult]  everything on the site is
 * @property {number} [rev]
 * @property {string} [icon]  a file in icons/, built in by tool/themes.py
 * @property {string} [about]
 * @property {string} [seriesLabel]  default 'Series'
 * @property {string} [chapterLabel]  default 'Chapter'
 * @property {number} [requests]  per second, default 2
 */

/** @param {ZeistSite} c @returns {Hon.Extension<number>} */
function zeistmanga(c) {
  const SITE = c.site.replace(/\/+$/, '');
  const HOST = SITE.replace(/^https?:\/\//, '');
  const BARE = HOST.replace(/^www\./, '');
  const SERIES = c.seriesLabel || 'Series';
  const CHAPTER = c.chapterLabel || 'Chapter';
  const PER_PAGE = 24;
  const REF = { Referer: SITE + '/' };
  // Text-only series: Hon reads pictures.
  const NOVEL = /^(novel|novela|ln|light novel|web novel.*|anime)$/i;
  // Labels that say what a post is rather than what it's about.
  const STRUCTURE = /^(series|project|chapter|cap[ií]tulo|update|estreno|popular|futuro|\d+(\.\d+)?|[a-z#])$/i;
  const TYPES = /^(manga|manhwa|manhua|doujinshi|one ?shot|webtoon)$/i;
  const STATUS = /^(ongoing|completed?|dropped|hiatus|cancell?ed|en curso|en emisi[oó]n|activo|finalizado|completo|pausado|cancelado|abandonado)$/i;
  const postUrl = (/** @type {string} */ id) => SITE + '/' + id + '.html';

  /** @param {string} path @param {ExtensionHost.FetchOptions['query']} [query] */
  async function feed(path, query) {
    const r = await host.fetch(SITE + '/feeds/posts/default' + path, { query: { alt: 'json', ...query }, headers: REF });
    if (r.status === 404) throw host.error('notFound', 'Not on ' + c.name + ' (removed, or a wrong link).');
    if (r.status === 429) throw host.error('limit', c.name + ' asks to slow down. Try again in a minute.');
    if (!r.ok) throw host.error('site', c.name + ' answered ' + r.status + '.');
    return (await r.json()).feed || {};
  }

  /** @param {string} label */
  const labelPath = (label) => '/-/' + encodeURIComponent(label);

  /** @param {any} e @returns {string[]} */
  const labelsOf = (e) => (e.category || []).map((/** @type {any} */ x) => String(x.term));

  /** The post's path without .html, as its id. @param {any} e */
  const idOf = (e) => {
    const href = (e.link || []).find((/** @type {any} */ l) => l.rel === 'alternate')?.href || '';
    return /^https?:\/\/[^/]+\/(.+?)\.html/.exec(String(href))?.[1] || '';
  };

  /** Blogger thumbnails are tiny squares; ask for a 600 px wide one. @param {any} e */
  function thumbOf(e) {
    let u = e['media$thumbnail']?.url;
    if (!u) u = /<img[^>]+src="([^"]+)"/.exec(String(e.content?.$t || ''))?.[1];
    if (!u) return undefined;
    u = String(u).replace(/\/s\d+(-[a-z0-9-]+)?-c\//, '/w600/').replace(/=s\d+(-[a-z0-9-]+)?-c$/, '=w600');
    return { url: u, headers: REF };
  }

  /** The same picture up to 1600 px, which Blogger never makes larger than the upload. @param {{ url: string } | undefined} thumb */
  function coverOf(thumb) {
    const url = thumb?.url.replace(/\/w600\//, '/s1600/').replace(/=w600$/, '=s1600');
    return url && url !== thumb?.url ? { url, headers: REF } : undefined;
  }

  /** @param {any} e @returns {Hon.Item} */
  function card(e) {
    const thumb = thumbOf(e);
    return { id: idOf(e), title: clean(e.title?.$t), url: postUrl(idOf(e)), kind: 'series', thumb, cover: coverOf(thumb) };
  }

  /** @param {string} t */
  const words = (t) => new Set(plain(t).split(/\W+/).filter(Boolean));

  /**
   * Where a series page says its chapters are: the label of its chapter feed. A few series name
   * another series' label; the site then goes by the label that shares most words with the title.
   * @param {string} html @param {string[]} labels @param {string} title
   */
  function chapterLabel(html, labels, title) {
    const found = [
      /clwd\.run\(\s*["'](.*?)["']\s*\)/.exec(html)?.[1],
      /data-labelchapter="([^"]+)"/.exec(html)?.[1],
      /(?<![\w-])label\s*=\s*'([^']+)'\s*[,;]/.exec(html)?.[1],
      /<script[^>]+src="\/feeds\/posts\/default\/-\/([^"?]+)/.exec(html)?.[1],
    ].filter(Boolean).map((x) => decodeURIComponent(String(x).replace(/\+/g, ' ')));
    const own = found.find((l) => labels.includes(l));
    if (own) return own;
    const tw = words(title);
    let best = '', most = 0;
    for (const l of labels) {
      if (STRUCTURE.test(l) || TYPES.test(l) || STATUS.test(l) || NOVEL.test(l)) continue;
      const n = [...words(l)].filter((w) => tw.has(w)).length;
      if (n > most) [best, most] = [l, n];
    }
    return best || found[0] || '';
  }

  /** A post's pictures, as its author put them in, minus hidden ones and icons. @param {string} content */
  async function picturesIn(content) {
    const rows = await host.select(content, 'img', { src: '@src', data: '@data-src', hidden: '@hidden', cls: '@class', style: '@style' });
    return [...new Set(rows.filter((i) => i.hidden == null && !/\bhidden\b/.test(i.cls || '') && !/display\s*:\s*none/i.test(i.style || ''))
      .map((i) => String(i.data || i.src || '')).filter((u) => /^https?:/.test(u) && !/iconify|\.svg(\?|$)/i.test(u)))];
  }

  const rev = c.rev || 0;

  return {
    manifest: {
      id: c.id,
      name: c.name,
      version: '1.' + ZEIST_REVISION + '.' + rev,
      support: 'https://github.com/mtgims/hon-extensions',
      api: 1,
      description: (c.about || 'Manga and manhwa') + ' from ' + BARE,
      icon: c.icon,
      site: SITE + '/',
      languages: c.languages,
      ...(c.adult ? { adult: true } : {}),
      hosts: [BARE, 'googleusercontent.com', 'blogspot.com', 'blogger.com'],
      rateLimits: [{ host: BARE, requests: c.requests || 2, seconds: 1 }],
      links: [{ match: '^https?://(?:www\\.)?' + BARE.replace(/\./g, '\\.') + '/(\\d{4}/\\d{2}/[^/?#]+)\\.html', id: '$1' }],
      feeds: [
        { key: 'latest', label: 'Latest updates' },
        { key: 'new', label: 'Recently added' },
      ],
    },

    async search(q, cursor) {
      const page = cursor || 1;
      const labels = [SERIES];
      for (const t of q.include) {
        const at = t.indexOf(':'), ns = at < 0 ? 'genre' : t.slice(0, at);
        if (!['genre', 'tag', 'type', 'status'].includes(ns)) throw host.error('site', c.name + ' searches by label only, not "' + t + '".');
        labels.push(at < 0 ? t : t.slice(at + 1));
      }
      /** @type {Record<string, string | number>} */
      const p = { 'max-results': PER_PAGE + 1, 'start-index': (page - 1) * PER_PAGE + 1, orderby: q.feed === 'new' ? 'published' : 'updated' };
      if (q.text.trim()) p.q = q.text.trim();
      // Blogger matches labels by their exact case: try them as typed, then capitalised.
      const path = labels.map((l) => '/' + encodeURIComponent(l)).join('');
      let f = await feed('/-' + path, p);
      if (!(f.entry || []).length && labels.length > 1) {
        const cap = labels.map((l) => '/' + encodeURIComponent(l.replace(/(^|\s)\p{L}/gu, (m) => m.toUpperCase()))).join('');
        if (cap !== path) f = await feed('/-' + cap, p);
      }
      const entries = f.entry || [];
      const items = entries.slice(0, PER_PAGE).filter((/** @type {any} */ e) => !labelsOf(e).some((l) => NOVEL.test(l)) && idOf(e)).map(card);
      return { items, next: entries.length > PER_PAGE ? page + 1 : null };
    },

    async item(id) {
      const f = await feed('', { path: '/' + id + '.html' });
      const e = (f.entry || [])[0];
      if (!e) throw host.error('notFound', 'Not on ' + c.name + ' (removed, or a wrong link).');
      const labels = labelsOf(e);
      if (labels.some((l) => NOVEL.test(l))) throw host.error('site', 'This is a novel: Hon reads pictures only.');
      const url = postUrl(id);
      const r = await host.fetch(url, { headers: REF });
      if (!r.ok) throw host.error('site', c.name + ' answered ' + r.status + '.');
      const html = await r.text();
      const label = chapterLabel(html, labels, clean(e.title?.$t));
      const tags = [];
      for (const l of labels) {
        if (l === label || l === clean(e.title?.$t) || STRUCTURE.test(l) || NOVEL.test(l)) continue;
        tags.push((TYPES.test(l) ? 'type:' : STATUS.test(l) ? 'status:' : 'genre:') + tagName(l));
      }
      const [d] = await r.select('html', { syn: '#synopsis, #syn_bod, .entry-content #synopsis', og: 'meta[property="og:description"]@content', cover: 'meta[property="og:image"]@content' });
      /** @type {any[]} */
      const raw = [];
      if (label) {
        for (let start = 1; start < 5000; start += 150) {
          const cf = await feed(labelPath(label), { 'max-results': 150, 'start-index': start, orderby: 'published' });
          const got = cf.entry || [];
          raw.push(...got);
          if (got.length < 150) break;
        }
      }
      /** @type {Hon.Chapter[]} */
      const chapters = [];
      const seen = new Set();
      for (const ch of raw) {
        const ls = labelsOf(ch);
        if (ls.includes(SERIES) && !ls.some((l) => l === CHAPTER || /^cap[ií]tulo$/i.test(l))) continue;
        const cid = idOf(ch);
        if (!cid || cid === id || seen.has(cid)) continue;
        seen.add(cid);
        const name = clean(ch.title?.$t);
        chapters.push({ id: cid, title: name, number: chapterNumber(name, cid), posted: String(ch.published?.$t || '').slice(0, 10) || undefined, language: c.languages[0] });
      }
      chapters.reverse();
      readingOrder(chapters);
      // One-shots show their pages on the series post itself.
      if (!chapters.length && String(e.content?.$t || '').includes('capitulo-one-shot')) chapters.push({ id, title: 'One-shot', language: c.languages[0] });
      const thumb = thumbOf(e) || (d?.cover ? { url: d.cover, headers: REF } : undefined);
      return {
        id,
        title: clean(e.title?.$t),
        thumb,
        cover: coverOf(thumb),
        url,
        kind: 'series',
        tags: [...new Set(tags)],
        description: clean(d?.syn) || clean(d?.og) || undefined,
        chapters,
      };
    },

    async pages(req) {
      if (!req.chapter) throw host.error('site', 'Pick a chapter of this series.');
      const f = await feed('', { path: '/' + req.chapter + '.html' });
      const e = (f.entry || [])[0];
      if (!e) throw host.error('notFound', 'This chapter is no longer on ' + c.name + '.');
      let content = String(e.content?.$t || '');
      const one = /<[^>]+id=["']capitulo-one-shot["'][\s\S]*$/.exec(content);
      if (req.chapter === req.id && one) content = one[0];
      let urls = await picturesIn(content);
      if (!urls.length) {
        // Some readers put the pictures in the page rather than the post.
        const r = await host.fetch(postUrl(req.chapter), { headers: REF });
        if (r.ok) {
          const html = await r.text();
          for (const sel of ['article#reader', 'div.check-box', '.chapter-raw-content', '#reader', '.post-body', '.entry-content']) {
            const block = (await host.select(html, sel))[0]?.html || '';
            urls = block ? await picturesIn(block) : [];
            if (urls.length) break;
          }
        }
      }
      if (!urls.length) throw host.error('site', c.name + ' has no pages for this chapter.');
      return urls.map((u) => ({ url: u, headers: REF }));
    },

    tests: {
      async 'the series list has covers, and one opens with chapters and pages'() {
        const r = await this.search(query({ feed: 'latest' }), null);
        if (r.items.length < 3) throw new Error('only ' + r.items.length + ' listed');
        for (const it of r.items.slice(0, 3)) {
          const item = await this.item(it.id);
          const ch = item.chapters || [];
          if (!ch.length) continue;
          if (!(await this.pages({ id: item.id, chapter: ch[ch.length - 1].id })).length) throw new Error('no pages');
          return;
        }
        throw new Error('no chapters in the first three series');
      },
    },
  };
}

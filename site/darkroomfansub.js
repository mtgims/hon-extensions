// @ts-check
// Helpers every theme shares; tool/build.sh puts this file first in each themed extension.

const MONTHS = {
  jan: 0, january: 0, ene: 0, enero: 0,
  feb: 1, february: 1, febrero: 1,
  mar: 2, march: 2, marzo: 2,
  apr: 3, april: 3, abr: 3, abril: 3,
  may: 4, mayo: 4,
  jun: 5, june: 5, junio: 5,
  jul: 6, july: 6, julio: 6,
  aug: 7, august: 7, ago: 7, agosto: 7,
  sep: 8, sept: 8, september: 8, set: 8, septiembre: 8, setiembre: 8,
  oct: 9, october: 9, octubre: 9,
  nov: 10, november: 10, noviembre: 10,
  dec: 11, december: 11, dic: 11, diciembre: 11,
};

/** @type {Array<[RegExp, number]>} */
const UNITS = [
  [/^(?:sec|second|segundo)s?$/, 1000],
  [/^(?:min|mins|minute|minuto)s?$/, 60000],
  [/^(?:h|hr|hrs|hour|hora)s?$/, 3600000],
  [/^(?:d|day|dia|día)s?$/, 86400000],
  [/^(?:w|week|semana)s?$/, 604800000],
  [/^(?:mes|meses|month|months)$/, 2592000000],
  [/^(?:year|años?|anos?)s?$/, 31536000000],
];

/** @param {string} s */
const plain = (s) => String(s || '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();

/** @param {unknown} s */
const clean = (s) => String(s ?? '').replace(/\s+/g, ' ').trim();

/** "Ciencia Ficción" → "ciencia-ficcion". @param {string} s */
const slugify = (s) => plain(clean(s)).replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');

/** @param {string} s */
const tagName = (s) => clean(s).toLowerCase();

/** @param {string} html */
const textOf = (html) => clean(String(html || '').replace(/<br\s*\/?>/gi, '\n').replace(/<[^>]+>/g, ' ').replace(/&nbsp;/g, ' ').replace(/&amp;/g, '&').replace(/&#0?39;|&apos;/g, "'").replace(/&quot;/g, '"').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&#(\d+);/g, (_, n) => String.fromCharCode(Number(n))));

/**
 * A chapter's date as YYYY-MM-DD, from what sites write: "December 5, 2025", "5 diciembre, 2025",
 * "05/12/2025", "2025-12-05", "2 hours ago", "hace 3 días", "yesterday", "hoy".
 * @param {string | null | undefined} text @param {'mdy' | 'dmy'} [order] for 05/12/2025
 * @returns {string | undefined}
 */
function parseDate(text, order = 'mdy') {
  const s = plain(clean(text)).replace(/[,]/g, ' ').replace(/\s+/g, ' ').trim();
  if (!s) return undefined;
  const day = (/** @type {number} */ ms) => new Date(ms).toISOString().slice(0, 10);
  const now = Date.now();
  if (/^(?:today|hoy|just now|ahora|now)\b/.test(s)) return day(now);
  if (/^(?:yesterday|ayer)\b/.test(s)) return day(now - 86400000);
  const rel = /(\d+|an?|un|una)\s+([a-z]+)\s*(?:ago)?/.exec(s.replace(/^hace\s+/, ''));
  if (rel && (/ago\b/.test(s) || /^hace\b/.test(s))) {
    const n = /^\d+$/.test(rel[1]) ? Number(rel[1]) : 1;
    const unit = UNITS.find(([re]) => re.test(rel[2]));
    if (unit) return day(now - n * unit[1]);
  }
  let m = /(\d{4})[-/.](\d{1,2})[-/.](\d{1,2})/.exec(s);
  if (m) return ymd(+m[1], +m[2] - 1, +m[3]);
  m = /(\d{1,2})[-/.](\d{1,2})[-/.](\d{2,4})/.exec(s);
  if (m) {
    const year = +m[3] < 100 ? 2000 + +m[3] : +m[3];
    const [a, b] = [+m[1], +m[2]];
    const [mo, d] = order === 'dmy' || a > 12 ? [b, a] : [a, b];
    return ymd(year, mo - 1, d);
  }
  const words = s.replace(/\bde(?:l)?\b/g, ' ').replace(/(\d)(?:st|nd|rd|th)\b/g, '$1').split(/[\s.]+/).filter(Boolean);
  let mo = -1, d = 0, y = 0;
  for (const w of words) {
    if (/^\d{4}$/.test(w)) y = +w;
    else if (/^\d{1,2}$/.test(w)) d = d || +w;
    else if (mo < 0 && w in MONTHS) mo = MONTHS[/** @type {keyof typeof MONTHS} */ (w)];
  }
  if (mo >= 0 && d && y) return ymd(y, mo, d);
  return undefined;
}

/** @param {number} y @param {number} m @param {number} d */
function ymd(y, m, d) {
  const t = Date.UTC(y, m, d);
  if (!Number.isFinite(t) || m < 0 || m > 11 || d < 1 || d > 31 || y < 1990 || y > 2100) return undefined;
  return new Date(t).toISOString().slice(0, 10);
}

/**
 * The chapter number in a name or a link: "Chapter 12.5", "Capítulo 3", "Ep. 7", ".../chapter-12-5/".
 * @param {string} name @param {string} [slug]
 * @returns {number | undefined}
 */
function chapterNumber(name, slug) {
  const n = plain(name);
  let m = /(?:chapter|chap|cap[a-z]*|ch|ep[a-z]*|episodio|#)\.?\s*(\d+(?:[.,]\d+)?)/.exec(n);
  if (!m && slug) m = /(?:chapter|capitulo|cap|ch|episode|episodio|ep)[-_]?(\d+(?:[-.]\d+)?)/.exec(plain(slug));
  if (!m) m = /^\s*(\d+(?:[.,]\d+)?)\s*(?:$|[-:–])/.exec(n);
  if (!m) return undefined;
  const v = Number(m[1].replace(',', '.').replace('-', '.'));
  return Number.isFinite(v) ? v : undefined;
}

/**
 * The best picture of an <img>: the widest srcset entry up to `max` px, or its lazy-load
 * attributes, or src. Placeholders (data: links, "lazy" GIFs) are skipped.
 * @param {Record<string, string | null | undefined>} img fields named src, data, lazy, srcset, datasrcset
 * @param {string} base for relative links
 * @param {number} [max]
 */
function bestImage(img, base, max = 600) {
  /** @param {string | null | undefined} u */
  const ok = (u) => !!u && !/^data:|dflazy|lazy[-_]?load|placeholder|loading\.(?:gif|svg)|blank\.(?:gif|png)/i.test(u);
  const sets = [img.datasrcset, img.srcset].filter((s) => s && /\s\d+w/.test(String(s)));
  for (const set of sets) {
    const list = String(set).split(/,\s+(?=\S)/).map((p) => {
      const [u, w] = p.trim().split(/\s+/);
      return { u, w: parseInt(w, 10) || 0 };
    }).filter((p) => ok(p.u)).sort((a, b) => a.w - b.w);
    const fit = list.filter((p) => p.w <= max);
    const pick = fit[fit.length - 1] || list[0];
    if (pick) return resolveUrl(pick.u, base);
  }
  for (const u of [img.data, img.lazy, img.src]) if (ok(u)) return resolveUrl(clean(u), base);
  return undefined;
}

/** @param {string} url @param {string} base */
function resolveUrl(url, base) {
  const u = clean(url);
  if (/^https?:\/\//i.test(u)) return u;
  if (u.startsWith('//')) return 'https:' + u;
  const origin = /^https?:\/\/[^/]+/i.exec(base)?.[0] || '';
  if (u.startsWith('/')) return origin + u;
  return base.replace(/[^/]*$/, '') + u;
}

/**
 * The fields bestImage reads, for host.select.
 * @param {string} sel
 * @returns {{ src: string, data: string, lazy: string, srcset: string, datasrcset: string }}
 */
const imgFields = (sel) => ({
  src: sel + '@src', data: sel + '@data-src', lazy: sel + '@data-lazy-src', srcset: sel + '@srcset', datasrcset: sel + '@data-srcset',
});

/** A blank query, for self-tests. @param {Partial<Hon.Query>} [q] @returns {Hon.Query} */
const query = (q) => ({ text: '', include: [], exclude: [], sort: '', feed: '', minPages: 0, maxPages: 0, filters: {}, ...q });

/**
 * Some sites pin a chapter on top of their list: put chapters in number order when the list goes
 * back by more than a chapter, but leave small steps back (5.4, then 5.11) as the site has them.
 * @param {Hon.Chapter[]} out oldest first
 */
function readingOrder(out) {
  const numbered = out.filter((ch) => ch.number != null);
  const jumpsBack = numbered.some((ch, i) => i > 0 && /** @type {number} */ (ch.number) < /** @type {number} */ (numbered[i - 1].number) - 1);
  if (!jumpsBack || numbered.length < out.length * 0.9) return;
  const at = new Map(out.map((ch, i) => [ch, i]));
  out.sort((a, b) => (a.number ?? Infinity) - (b.number ?? Infinity) || /** @type {number} */ (at.get(a)) - /** @type {number} */ (at.get(b)));
}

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

var theme = { manifest: {"id": "zeistmanga", "name": "ZeistManga", "version": "1.2.0", "fields": []}, extension: zeistmanga };

;var extension = theme.extension({"id":"com.blogspot.lector-darkroomfansub","name":"Dark Room Fansub","site":"https://lector-darkroomfansub.blogspot.com","languages":["es"],"adult":true,"about":"Manga para adultos","requests":3,"version":"1.2.0"});

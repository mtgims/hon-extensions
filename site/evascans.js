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
// Sites on the MangaThemesia WordPress theme (MangaReader, "ts_reader"). Each site is a line in
// mangathemesia.sites.json; tool/build.sh writes one extension per line. Built with what
// Keiyoushi's MangaThemesia theme for Mihon (lib-multisrc/mangathemesia) learned about these sites.

// Raised when this file changes in a way users should get: every site's version is
// 1.<THEMESIA_REVISION>.<its own rev>.
const THEMESIA_REVISION = 5;

/**
 * @typedef {object} ThemesiaSite
 * @property {string} file
 * @property {string} id
 * @property {string} name
 * @property {string} site  https://host or https://host/folder, no trailing slash
 * @property {string[]} languages
 * @property {boolean} [adult]  everything on the site is
 * @property {number} [rev]
 * @property {string} [icon]  a file in icons/, built in by tool/themes.py
 * @property {string} [about]
 * @property {string} [path]  where series live: 'manga' (default), 'series', 'comics'…
 * @property {number} [requests]
 * @property {string[]} [moreHosts]
 */

/** @param {ThemesiaSite} c @returns {Hon.Extension<number>} */
function mangathemesia(c) {
  const SITE = c.site.replace(/\/+$/, '');
  const ORIGIN = /^https?:\/\/[^/]+/.exec(SITE)?.[0] || SITE;
  const HOST = ORIGIN.replace(/^https?:\/\//, '');
  const BARE = HOST.replace(/^www\./, '');
  const PATH = c.path || 'manga';
  const ES = c.languages[0] === 'es';
  const REF = { Referer: SITE + '/' };
  const seriesUrl = (/** @type {string} */ id) => SITE + '/' + PATH + '/' + id + '/';

  /** @param {ExtensionHost.Response} r */
  function checked(r) {
    if (r.ok) return r;
    if (r.status === 404) throw host.error('notFound', 'Not on ' + c.name + ' (removed, or a wrong link).');
    if (r.status === 429) throw host.error('limit', c.name + ' asks to slow down. Try again in a minute.');
    throw host.error('site', c.name + ' answered ' + r.status + '.');
  }

  /** @param {string} url @param {ExtensionHost.FetchOptions} [o] */
  async function get(url, o) {
    return checked(await host.fetch(url, { ...o, headers: { ...REF, ...o?.headers } }));
  }

  /** @param {string | null | undefined} href */
  function idOf(href) {
    const m = new RegExp('^(?:https?://[^/]+)?(?:/[^/]+)*?/' + PATH + '/([^/?#]+)').exec(String(href || ''));
    return m ? decodeURIComponent(m[1]) : undefined;
  }

  /** @param {Hon.Query} q */
  function orderOf(q) {
    if (q.feed === 'popular') return 'popular';
    if (q.feed === 'latest') return 'update';
    if (q.feed === 'new') return 'latest';
    return q.sort || (q.text.trim() ? '' : 'update');
  }

  /**
   * Name → the site's numbers for it. Arena Scans has some genres twice, each with titles of its own.
   * @returns {Promise<Record<string, string[]>>}
   */
  async function genreList() {
    /** @type {Record<string, string[]> | null} */
    const kept = await host.cache.get('genreIds');
    if (kept) return kept;
    const r = await get(SITE + '/' + PATH + '/');
    /** @type {Record<string, string[]>} */
    const out = {};
    for (const g of await r.select('ul.genrez li, .genrez .genre-item, ul.dropdown-menu.c4 li, .mrc-chips__list label', { value: 'input@value', label: 'label', chip: 'span' })) {
      const name = tagName(g.label || g.chip || '');
      if (g.value && name && !out[name]?.includes(g.value)) (out[name] ||= []).push(g.value);
    }
    await host.cache.set('genreIds', out, 86400);
    return out;
  }

  /** @param {Hon.Query} q @param {number} page @returns {Promise<Hon.Page<number>>} */
  async function list(q, page) {
    /** @type {Record<string, string | number | string[]>} */
    const p = { page };
    const text = q.text.trim();
    if (text) p.title = text;
    const order = orderOf(q);
    if (order) p.order = order;
    const status = String(q.filters.status ?? '');
    if (status) p.status = status;
    const type = String(q.filters.type ?? '');
    if (type) p.type = type;
    // The site shows only titles with every number asked for, so each mix of them is a list.
    /** @type {string[][]} */
    let mixes = [[]];
    for (const t of q.include) {
      const at = t.indexOf(':'), ns = at < 0 ? 'genre' : t.slice(0, at), name = at < 0 ? t : t.slice(at + 1);
      if (ns === 'author') p.author = name;
      else if (ns === 'genre' || ns === 'tag') {
        const ids = (await genreList())[tagName(name)] || [slugify(name)];
        mixes = mixes.flatMap((m) => ids.map((id) => [...m, id]));
      } else throw host.error('site', c.name + ' searches by genre or author, not "' + t + '".');
    }
    /** @type {Map<string, Hon.Item>} */
    const seen = new Map();
    let more = false;
    for (const genres of mixes) {
      const r = await get(SITE + '/' + PATH + '/', { query: genres.length ? { ...p, 'genre[]': genres } : p });
      // Arena Scans' own design lists li.mrc-title.
      const rows = await r.select('.utao .uta .imgu, .listupd .bs .bsx, .listo .bs .bsx, .mrc-titles .mrc-title', {
        href: 'a@href', title: 'a@title', name: '.tt, .mrc-title__name', novel: '.novelabel', ...imgFields('img'),
      });
      for (const row of rows) {
        const id = idOf(row.href);
        // Novels are text, not pictures.
        if (!id || seen.has(id) || row.novel) continue;
        const thumb = bestImage(row, SITE + '/');
        seen.set(id, {
          id, title: clean(row.title || row.name), url: seriesUrl(id), kind: 'series',
          thumb: thumb ? { url: thumb, headers: REF } : undefined,
        });
      }
      if (rows.length && (await r.select('div.pagination .next, div.hpage .r')).length) more = true;
    }
    return { items: [...seen.values()], next: more ? page + 1 : null };
  }

  /** @param {string} html */
  function readerImages(html) {
    let src = /ts_reader\.run\((\{[\s\S]*?\})\);/.exec(html)?.[1];
    if (!src) {
      const b64 = /src="data:text\/javascript;base64,(dHNfcmVhZGVyLnJ1bih7[^"]+)"/.exec(html)?.[1];
      if (b64) src = /ts_reader\.run\((\{[\s\S]*\})\)/.exec(atobText(b64))?.[1];
    }
    if (!src) return [];
    const images = /"images"\s*:\s*(\[[^\]]*\])/.exec(src)?.[1];
    if (!images) return [];
    try {
      return /** @type {string[]} */ (JSON.parse(images)).map(String);
    } catch (e) {
      return [];
    }
  }

  const rev = c.rev || 0;
  const hosts = [BARE, ...(c.moreHosts || [])];
  const requests = c.requests || 2;

  return {
    manifest: {
      id: c.id,
      name: c.name,
      version: '1.' + THEMESIA_REVISION + '.' + rev,
      support: 'https://github.com/mtgims/hon-extensions',
      api: 1,
      description: (c.about || (ES ? 'Manga, manhwa and manhua in Spanish' : 'Manga, manhwa and manhua')) + ' from ' + BARE,
      icon: c.icon,
      site: SITE + '/',
      languages: c.languages,
      ...(c.adult ? { adult: true } : {}),
      hosts,
      rateLimits: hosts.map((h) => ({ host: h, requests, seconds: 1, path: '^/(?!wp-content/)' })),
      links: [{ match: '^https?://(?:www\\.)?' + BARE.replace(/\./g, '\\.') + SITE.slice(ORIGIN.length) + '/' + PATH + '/([^/?#]+)', id: '$1' }],
      sorts: [
        { key: 'update', label: 'Latest update' },
        { key: '', label: 'Relevance' },
        { key: 'popular', label: 'Popular' },
        { key: 'latest', label: 'Newest' },
        { key: 'title', label: 'A–Z' },
        { key: 'titlereverse', label: 'Z–A' },
      ],
      feeds: [
        { key: 'latest', label: 'Latest updates' },
        { key: 'popular', label: 'Popular' },
        { key: 'new', label: 'Recently added' },
      ],
      filters: [
        {
          key: 'status', type: 'select', label: 'Status', default: '',
          options: [['', 'Any'], ['ongoing', 'Ongoing'], ['completed', 'Completed'], ['hiatus', 'Hiatus'], ['dropped', 'Dropped']].map(([value, label]) => ({ value, label })),
        },
        {
          key: 'type', type: 'select', label: 'Type', default: '',
          options: [['', 'Any'], ['Manga', 'Manga'], ['Manhwa', 'Manhwa'], ['Manhua', 'Manhua'], ['Comic', 'Comic']].map(([value, label]) => ({ value, label })),
        },
      ],
      capabilities: ['suggest'],
    },

    async search(q, cursor) {
      return list(q, cursor || 1);
    },

    async item(id) {
      const r = await get(seriesUrl(id));
      const [d] = await r.select('html', {
        title: '.entry-title', crumb: '.ts-breadcrumb li:last-child span', og: 'meta[property="og:image"]@content',
        ...imgFields('.infomanga > div[itemprop=image] img, .thumb img'),
        alt: '.alternative, .seriestualt, .alter, .wd-full .alt',
      });
      const title = clean(d?.title || d?.crumb);
      if (!title) throw host.error('notFound', 'Not on ' + c.name + ' (removed, or a wrong link).');
      const tags = [];
      for (const g of await r.select('div.gnr a, .mgen a, .seriestugenre a')) tags.push('genre:' + tagName(g.text));
      const facts = await r.select('.infotable tr, .tsinfo .imptdt, .fmed', { k: 'td:first-child, b', v: 'td:last-child, i, span', html: '' });
      /** @param {RegExp} re */
      const fact = (re) => {
        for (const f of facts) {
          const k = plain(clean(f.k || textOf(f.html || '').split(' ')[0]));
          if (re.test(k) || re.test(plain(textOf(f.html || '')))) {
            const v = clean(f.v || textOf(f.html || '').replace(/^\S+\s*/, ''));
            if (v && !/^(?:-|n\/a|unknown|desconocido)$/i.test(v)) return v;
          }
        }
        return '';
      };
      const author = fact(/^(?:author|autor)/), artist = fact(/^(?:artist|artista)/);
      const type = fact(/^(?:type|tipo)/), status = fact(/^(?:status|estado)/);
      if (/^novela?$/i.test(type)) throw host.error('site', 'This is a novel: Hon reads pictures only.');
      for (const a of author.split(/\s*,\s*/).filter(Boolean)) tags.push('author:' + tagName(a));
      for (const a of artist.split(/\s*,\s*/).filter(Boolean)) tags.push('artist:' + tagName(a));
      if (type) tags.push('type:' + tagName(type));
      if (status) tags.push('status:' + tagName(status));
      const descHtml = (await r.select('.entry-content[itemprop=description], .desc'))[0]?.html || '';
      const description = textOf(descHtml.replace(/<\/p>\s*<p[^>]*>/gi, '\n\n'));
      const cover = bestImage(d || {}, SITE + '/', 1000) || d?.og || undefined;
      const rows = await r.select('div.bxcl li, div.cl li, #chapterlist li', { href: 'a@href', num: '.chapternum', name: '.lch a', link: 'a', date: '.chapterdate' });
      /** @type {Hon.Chapter[]} */
      const chapters = [];
      const seen = new Set();
      for (const row of rows) {
        const href = String(row.href || '').trim();
        const slug = /\/([^/?#]+)\/?(?:[?#].*)?$/.exec(href)?.[1];
        if (!slug || href.startsWith('#') || seen.has(slug)) continue;
        seen.add(slug);
        const name = clean(row.num || row.name || row.link);
        chapters.push({ id: decodeURIComponent(slug), title: name, number: chapterNumber(name, slug), posted: parseDate(row.date, ES ? 'dmy' : 'mdy'), language: c.languages[0] });
      }
      chapters.reverse();
      const alt = clean(d?.alt);
      return {
        id,
        title,
        altTitle: alt && alt !== title ? alt.split(/\s*[,|/]\s*/)[0] : undefined,
        altTitles: alt && alt !== title ? alt.split(/\s*[,|/]\s*/).filter(Boolean) : undefined,
        thumb: cover ? { url: cover, headers: REF } : undefined,
        url: seriesUrl(id),
        kind: 'series',
        category: type || undefined,
        tags: [...new Set(tags)],
        description: [description, alt && alt !== title ? 'Also known as: ' + alt : ''].filter(Boolean).join('\n\n') || undefined,
        chapters,
      };
    },

    async pages(req) {
      if (!req.chapter) throw host.error('site', 'Pick a chapter of this series.');
      const url = SITE + '/' + req.chapter + '/';
      const r = await get(url);
      /** @type {string[]} */
      let urls = readerImages(await r.text());
      if (!urls.length) {
        for (const i of await r.select('div#readerarea img', { src: '@src', data: '@data-src', lazy: '@data-lazy-src' })) {
          const u = bestImage({ src: i.src, data: i.data, lazy: i.lazy }, url, 100000);
          if (u && !urls.includes(u)) urls.push(u);
        }
      }
      urls = urls.filter((u) => /^https?:\/\//.test(u));
      if (!urls.length) throw host.error('site', c.name + ' has no pages for this chapter.');
      return urls.map((u) => ({ url: u, headers: REF }));
    },

    async suggest(text) {
      const t = tagName(text);
      return Object.keys(await genreList()).filter((g) => g.includes(t)).slice(0, 20).map((g) => ({ tag: 'genre:' + g }));
    },

    tests: {
      async 'the latest list has covers, and a series opens with chapters and pages'() {
        const r = await this.search(query({ feed: 'latest' }), null);
        if (r.items.length < 5) throw new Error('only ' + r.items.length + ' listed');
        if (!r.items.some((/** @type {Hon.Item} */ i) => i.thumb)) throw new Error('no covers');
        // A site can list a title before its first chapter: one of the first five must have some.
        for (const listed of r.items.slice(0, 5)) {
          const item = await this.item(listed.id);
          const ch = item.chapters || [];
          if (!ch.length) continue;
          if (!(await this.pages({ id: item.id, chapter: ch[0].id })).length) throw new Error('no pages');
          return;
        }
        throw new Error('no chapters');
      },
    },
  };
}

/** Base64 to text, for the theme's inline reader script. @param {string} b64 */
function atobText(b64) {
  const chars = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/';
  let bits = 0, value = 0, out = '';
  for (const ch of b64.replace(/[^A-Za-z0-9+/]/g, '')) {
    value = (value << 6) | chars.indexOf(ch);
    bits += 6;
    if (bits >= 8) {
      bits -= 8;
      out += String.fromCharCode((value >> bits) & 255);
    }
  }
  try {
    return decodeURIComponent(escape(out));
  } catch (e) {
    return out;
  }
}

var theme = { manifest: {"id": "mangathemesia", "name": "MangaThemesia", "version": "1.5.0", "fields": []}, extension: mangathemesia };

;var extension = theme.extension({"id":"net.evascans","name":"Eva Scans","site":"https://evascans.net","languages":["en"],"path":"series","icon":"data:image/webp;base64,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","version":"1.5.0"});

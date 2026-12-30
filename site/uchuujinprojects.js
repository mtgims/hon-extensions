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

;var extension = theme.extension({"id":"com.uchuujinmangas","name":"Uchuujin Projects","site":"https://uchuujinmangas.com","languages":["es"],"icon":"data:image/webp;base64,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","version":"1.5.0"});

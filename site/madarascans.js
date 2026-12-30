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

;var extension = theme.extension({"id":"net.madarascans","name":"Madara Scans","site":"https://madarascans.net","languages":["en"],"path":"series","icon":"data:image/webp;base64,UklGRqAOAABXRUJQVlA4WAoAAAAQAAAAXwAAXwAAQUxQSPQEAAABoHZtmyFJ3lBUczxr27Zt27Zt27bNsW3bnvWO7Xb187zvh8yMjIjMiJgAE2SznU66692u0xevryfJujXzpvT89IGz9mhpcrFky+Mf/nXSouoiRZgowsaa5VM7PHPW9mVZ2+SUV4ctLaqKMLWIKtZOfP/crQrZKex6d99lUKFHUVk74qkDyrNRus8zk+pU6F208c8PjqzMwM5PzyyqMEzlvI8OLQ1s41vGNCgDVvnr+R1DKjmq7Xpl4FocdmFlMBs/MFeEwYsufXunQPb5sUqZSW0cfEJJAKVnjoYwq/rnTU28Vdz4nzLDuvzpVp6aP7pUmWmpenczL62eX6vMuNR/s5WHVq9sEGZeGr7dylmLl9cLc1Aavt7MUZNH1wlzUereb+Wk5LqlypyU9Y9UuDhprjI3dckVDnYeKAxcfFCnHZyq2XtF5mubTdNcvULyRaofKbXbY6zSvWSCOvdQq8p3Gpm/37ewOWm+WokzADEAEICsutSi1S/CABG1gD9q/62SLloTAgDGAgxUqm5OaNVJ6RMRRAmAZDDUgVvGnbJUfACIECQJICRZe3lMxWdCTyAZAQDaAr6o7VpG9pmrXuKRyMAWHh25o168IZbpgTRIxcbnCsY076j0H2EWdegWxhzwXwCItUA4XH6SMdfVSo4VHzPlHyoDjDAeYMjaoeUWg5yJDQAwmzpjzyPmObMHsyorL7pmnYSQ4bqnX6pnXoobfP8b813GDFc7EQcAiQzNnyt2KREBQADICmtWWEkq+8ywhu6RE7YSJ04I5nQM8zznkJhbSKRLCaraiZBEIjM/X1xE82OKD0aQtapePuK9SADyz+eNPhiBjxBl0AM14ogEADKdBFb86IwVzhDPbEvV7btM1VRix4zrvGOat/HDZBDZGL6VebSYKjkNgCzIh+Xm+KXiKiUAZlCqrzFmy6GaRuIAwCajOmtPY0peakxDErEMFT5+aGqMOXWV2IgFQwXoXqquMsaYTfprKoAkEQZAjzphp4i5p1YsbAEgCPosPlsSs8skTYdEwhe86N8HmdjCC3BG/37wQUWc2Xe2WgEBAfSofx5sEkufrBcLACDBBGSn+Ep5ktl1rCYhAQARtQNSEe504p7G9pYNksBIPOkMSCAAV7L+FmO9SRuNQxJdgEwC4jxKm43tzNFzNQJbOgQQQQw86cxDTcrC7RvEho4BMBYkgAhc6aobCmlM628QYYQekAaupOHd5ib9boOEAAjQHwGAPthxa+PyuBkC0KsDgLFIo6P3M27P/1/oFRZIlVanH2ccl1w7X70xBJ1zhnFeduMC8UGCyQCd6dzzCu5M2XXz1AdsLGElJHXGGQXjs/SSWeqDQAoAdqTo2OOM58JJoyke0qeSYvdDjf992tRqGgCIxMOKoLWu/3BbE+KWzy0WsUBiEgAra5E/7mhhwqw4a0CDxoEAGUECnWlVhyNKTLDbPf+PaAwiBG0cK6betpkJuezIr5erAmAy4EM5/519TOhNT/1lQVHoBGlEMe/L4ypMBpsd/ebMWlWJswVsRLVu1utHNDEZLd/jtvb/1KlKiihAUlTr/+l4++5lJsstDrr39+lri6oqdhTV4roZbe85qIXJfrNdznn8p2Fzllc1gBQVNNZXLZ8z7MdHzt2tqcnNys32POGye5995bXX33v9uUdvv+yEPTerNHlcKCkpKTGBA1ZQOCCGCQAAsCYAnQEqYABgAD5RII5Eo6IhFHs2dDgFBKAMI7Y81Mmi6/6DffjYW0PRRtyPMr5wXnO+lH1O3oAdLLaVHG3Hdzp+svcLmNs0f3H9v9FO/v4z5Q/9HwOoBPzX+18UGlc+Z+wJ4qmgl6n9gz9c+uT6HLR38BhbcipTdiR6wgf/e35Ur9OQCqvUaRwEQHvnk31mXyYMa3f6Fn7X/PXgZwZ3eBA1ijh4ZwDiMBp+Vxppu7IM3g0eZqWnVx4ZPW8TQ0P3lQLxOObLQ4OGIWboBPscQFaauJjKXaBNIVUBFKP5RDUr6bCQaYdcD3g1qUn+1gtmlf54jAIsg78L1PXLwkAsotphja44yq0MaS+kpvKEVATWSfnhfmJLXgVj1QdwQ3E/N2TvCWQwd9+zvyTPdcek03Om8rsJr3CWgX6dZSIAAP7//k4TN//5SKR2X7AjmN5fOIpmH8W4tt84QXBVIkr9XL4R1rfoQWz+LexcO1/Nc7CCbHZgAxZDc/b10casTqVbdigXdPqQrx2/0rX7rIdVVY0n1A1HIi2xj7K/mu3Cer+AWjZ0J09x5bDK1b4QU8SJmi9W0p1QmFYTgZryAZ0EjKcyYZy/J38f8Ud6b1WDoGNwL5el4fxO/Fi0O9FSBD2jvP1X+fh+JXdQ/Odz/FTsZmXAOBIbg0+1UbmnAp3PUgP10mD3xjVghDguxnL7x5Nofv+angw9UYHYM9jLMY6GfNphalKYr4/R+IzmKHQh2QrDHbPC+1KQPsYYK24r3dWUz+T/rkCnPesSlx/IvcRIUVx/uzDbFYlApmH34FofnNHQbxxbvoR2tNEHRYDTh9IkZ+SeGPcMoOkYO+LI95HDhBdMhDWJzYf8LLYPoXN/zVt5yJlZe81+xVtMyuZB7+VXiMbpZjvK7Wf3WRq8NTNXuR5N/nP1Wi0kDN/nXPlMewZFIwmtaD6yNrP2UZoMMhevIDed6flJoqdKq3RRwn3ixySxRqrRb4XsFGsO63n0GM+2rsB0+kx+k6sFl/crn/zXd22JmQIcpzK5NWgy9KGsKxYN6KkFq5xP8aMkoTm7fY9Lx4gCNuS0VvJh9nfTzJmEQ+me2Tkjehz0VeL40h4mu8/gM/x6B7D9RRG+0BcQP2n32ohGLjUFbqICgBnpzTHWLxYkVsgJjS7UA2qj+MAYfinu7JaRBar/iB8a/YdzwSXVpwrhTrkSBX+rs3rUbcxwxL94Ulpxem1QMVbH6CqUAej/cV03qdVXZ8Aewy9jNz6B/mpcJIQ8Q7WFcREOmtgH1uryb92D5uhxF2Ovma6c0v9f/ILv3Gbjoua52HQk7JoZ+jrDDA5RTlS6L8SdgzBWPCHFq9VdvZ6r/AIrRobv04U80O+LFpHhrrYiv7Y1sih4pZRXJ7UMkHhkXnEhgJukm6PeiMg1exCuprU3l1rDlj/e1+1hVHJdIF410eBrmrjx4X86SGLMy1JTNA84nkjDK67FfTvFQCwcGAcm/y/Hbl4LUhK+UAh3tJ4j/wfWtDS3p0o2/rZXvl/5MBZ9bhnFu0w0C6eWdbNoGVBzVxBVrHPsYw6abcWqvyB1mimaCaNTuXU+zsfANDCipNBm8xiEn0mHN3iojTcoPO2XPM8fTTS4VL/+BIxRHRgY3nUlKNGi+Q1aRZwidsvDNzEeX8ve5/R2/6cDt93dZC2ki2hH9guImNCXFiZoPQ7/T2uZ2VQ2P6QMHHq2X5OI5nPbH2rXU+CRvUkuJNEavedUR+asBIYGcKc0UvEj4l0fBWU9h1CIAi/zrzEJvVnlkqqRKXEGAtqZwtaX8xou9Fp4zCDcp14CA/knTNt1Pu4MURnuc9h88w5wFVTrZU2x5EL7wh5N7nsmHfz+Ob4Gg8exv2Lftdyzmkh7UXa8UuBpmVpCVGhWmuWS2eSpwhiXYs9qGEMHFXiVWAERRe+Q4FQ/6wtIAytZwdE3WPg6Yy5Q/9bNn2eGoHHRQFYUYVryT1doSftV8IFRqGaKMr+KNH4MCxgL4Sr8GUMx0cKJ8qRwKnXkcaa0P6aHWkotaB1wYftRDD+P0tRt/yHtdVY8CYWGuo7TNDrj5jH8L9RELa3+5Xy5DD9xuNzxa8li3SBBMeHZSDAvuRYXSTMwMp1xtya3XGO6RGQG0eYJYG+et5Byz2kBg1MEc4lPc735qhUPh1SJ7hdNuXp4l6Ql04LuBbfr90t48J1ffRN7VBTvCRMwP0sGqgwFCW/yyA75tj/+fbpIX5ED9nOv55cjf/ak73xilGjjL2WBIp2bSSq/5GbSH1XqvZEzl9awWLAu1NkqBCRHzXYOSDEbwwCZYk/dy3q293XPHagxs1AGDJDzPaBFc9H5vZtnLBgURKVt77tRCu5I8y9dgcfpouvwruFZ8iJpIWPRAoJeN7/7zlKgw2RuPvX2nlM9ohHY/dTeNCG1kLOWeC575tJna1puZD8h6BbOT8D/kbnyk3nktQlAaHrZHtiCc325UmtKZoVJcMhvfVhm3ufSqg72/SqkccD8UKHI/xnwUA43aOPiCaQrJM9wFLTZYSk8RMzn7xFJLGvJoR2LNrxPaP1FfYX04TFWaM3WAihzrWU/P3s4NnXNTklaOyrue8lRp+5Y6E/orE/ngqcFb1Eb40QUl9kVODzngzssw75LS2KA9CCW/zeUMBOZZt+FURXnMFrN99F2j7yo01tg3yR/Q3pWYD7NnJr/g6VJSMki0aIZzKz3fusi8bk/TFox1xF1oXzFHZf1cgAZxqtfzxI52XeNWA//g0t7Xtqnuhq/312mfBBVhSXeJkSUzSU7Nb+L46kHG4kYtwU7gSSW53rvl7Q1GEvOooby6XtZubuglecdRR87jQUPBoWJhIhuR70mb7o3Pi/ih//3/9Df/58OiWzRMy/M1aT1KzXZOJOJuA321PptoLlIyKpr5TqqyqzXIPJuj0s17YBBo/8qPjQ3mv1pv+/DV6Isa5UCAG8j9TUnWjF6kd5rIPumc9pRAuIknLA/sJYlto1mBYcntLOwD20H37+NATVI0Nf6Kzn7fdx+7eN/Crtn42sMQcYh+HbdDZh/+JsfIQK9kcN3YI772+FKnekwGtyp+llddSmu0wlXmO/+f8MqawP0abxKHDfAHV1nxa1Qef3RsWkj3/j9zYbCtNX5I0SrQCm4/L5a7GL8LH247+v7OpY47/49t6vAtS40h9/f4p9qC+dnIxrH84iOpj+AKIc8z9liTn1H40vCufxoKWK+swGJnWkD5vTkSIqAAAA=","version":"1.5.0"});

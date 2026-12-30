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

;var extension = theme.extension({"id":"com.asterscans","name":"Aster Scans","site":"https://asterscans.com","languages":["en"],"icon":"data:image/webp;base64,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","version":"1.5.0"});

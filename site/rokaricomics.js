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

;var extension = theme.extension({"id":"com.rokaricomics","name":"RokariComics","site":"https://rokaricomics.com","languages":["en"],"icon":"data:image/webp;base64,UklGRloQAABXRUJQVlA4WAoAAAAQAAAAXwAAXwAAQUxQSAcDAAABkATbtmk7++nbiG3btm3btm3btm3bTr5im9942sHDveesVloRMQEkpDYwb6MRK4/dffMr0Wo1Rn8IObNxYptiKV0Io2eutgvOvYoysZOWmA831/Yu5i+dW95+B94kseKWLxcmlPWVKbjxlrdmVvv7iZ6ZNJKk7nEhloU0hkzKo5UgWY8bRhb32ZRsork3OpfEQlvD+icTKs/qSBbeeLKqXhj3dqEs5ecJyQRJuziGJTUfKSpEsdNWljeiuV41Tb0wlvrbEA+V9B3es+Rxs/xUMfT6ztIblwSqoO/1kwGalvkrpu30nSEaF3gr1fAjg0wY56pMyccMM7KLRokM5xnomyoKeK5kqFczOdctDguv8HCm8FMGG9POCe+tDPdBdsfaxOLh+QZH0txgwF8qODLEjIh3eNnL/IghR9axN8yCiXd72Upzh0H/qGyrYyIqXm74x/sww36Z459SX3GZ+/4znoEf8SYKuIDsYyGiEl+RWXoT9bMi4y1urpsYekjGNPew/ahR9gs24/Du8dh481wruJv7GPzXW+isb9FxHLz/PxPhfYR3H94RdL8Wo7vfLxHcrirfsZknZAzFFtnQcze2J9loBLa9XlTpF7RhRMluIftWhkg7G9l5fyKqFonLOoqIKOACro+F/6EBZljb3G1ke4wqpiHZ1M5AdSrAFhV4iSm+LdnVTcd0MtAeZQ9HFN2IHB1gBLTZ06FkJ/C8LEaOV/mExjhE44R+nAnMvkByNvgAlojC5HzBECQ/W5GSDT7hSBprUETXKwqFZYUvKes6Lh7E7hSktOf0RAgH05Py3tPjARzIRGp6jYuWzbw9Hanr2vuzXAmLk5HaugahMn0d6k0CFjpkkuZBQx0JmWz8ZzniN+UiUfXVThklCOnqTQInH/JEtK+LcpHguWa/EenntoouJLy+8JxnFkG+bK3hSVLqcg27Gq1eYtjcMu4kb3DtRfej1Uh4vqVdBh3JrUtVc8LhZ5Em5ywxby/Mb5HFlSD65GgwasPFl3H2kj7c2jm1dcEgLYkIAFZQOCAsDQAAkDMAnQEqYABgAD5RIo1Eo6IhFOumFDgFBLYAXG1xwGvnf5t6E9Qfs/4641gvXYn/X/uHtf/tX+l9gn6U/4H85+Ab9d/EA9xXmA/Xz/q/6T3kPQ7/cPUA/sP+F6xv9r/YA/ZL0yv3D+Eb9uf229qj/8Zx7/MO1z+x/kT2LPnP2c9cHKH145mvtz+X/tf7Z+xvgX6ovUC/H/5n/gfy04eMAX6B/W/9pxmeIF+sn+s/MrmRfKPYA/Pf/Z9Qz/o/xfnx/P/8p/3f9H8Bn80/rH/C9cv2IejH+0TMrDl0Oi0n3nso/y/v7TTTOOw0yGChalY7vdIiD+mJIbF5zqeRuJxhFnuAnMgfCBdXMgEXKmg2FEUmjgvNLS85QrnUO5sXY9hCmf2rjlgKzyeYPn5Xv+OfaTIvpeHG7LXAzoPELazKy81LG0jS0Y3WYpysiADrFye9OWcC6VneMqGukoeNxcEPvb+ZcegjU3TpXd7s6HdvrLAekd0/9jbpcTeORNoZzTJdejHvOEx14LSJqS/qGHiJpGWoEfNHai4uQ3rEWZD53nAPk89ZgAD+/5OFz2AeX5lkF21gZ56ULdUyIJN9KiKmujaJnLTUTnu4aN/6Ux8JUnxMn+HTGSKPhlL9d3Mx5yQUY5W8+yxDdqrtugSl/cwTIsyhGTjeBKy4tPaLpf9VFf/KnA35tpa/c5G6YAb5cpp0g3wm2AzbBdvbeSOJLU21kNFMD1m7iClzj7M57aLfxOCWYqhWqdRiSXG40/r3/+oNJXPNrgSDB8fFydFoKI+oUz/mwvNZS5DAs48jP4YVARmT35MJM58EIiX+IVfjw6gHf8vVDF/xl4JDxNaM6l7sijvifClHSKA/38FChvoxPx2vZgmYQ/2jk5OA8DPnl76hrr7ZsY3s9c3vWLL7SgzVDP35W7MVF6ReHPPKhCVKGIEFVmwzsuQ+GrQBcIhZ18kaGlko51x6b1eql+2HzvVkmqdADz5em2Xz+2Mtl2y8kyxEWB4LNfM8CZwP54CTwy54nEwN852rc3iRK3WhY6fw0EWnCYV0lvGs9QN3slHa6GwTk9PeyZjh3FSNyhIRBFPF/BTBZ79Slr6vrAHmk6YAt99r5G2bvoqoSaApNW7Hn0vrwXUaV/9E5iX4BMLLEvrwjfKysy8fvA1/y9b5CK03pge0x+gngwinWl/14Kx741DeAfq+gZUD1m+Yyim06Os9l/EOwqbvtIq1bbSHUosM8GbQE2SbhAllLciKUprrjpG+yi6mNYgCwxqh0wjLu1+2hmKRa9JDJHQh2nLu24hId+uaEQM238EroNdEzdtr2/8QOUQqkaTD/r/67n+ogWHax8w2w44ByFD7eD3JiZ6Q+hdCZ+O4IpNLVs9vPHpxjJgc66KAtJ4SPF1YFjpvCtFSGtplWQxuerHYPIx3bBx3u3cev06ueqp9O/+HO/rbORh3iGacbSrPy52qxYK9T+c+5qE/lzkGgtiaec5GspLfE/fwU3PcZIo/vZJFdu97Pdnnr/4pCvQd27aT4nrJAGGt/bQS+twKV+qZ6aGulrwbehR9J1FAkFRioe/UUXnZIROLu0VrXbgg62G9ojbppMRE1U49dgic0aE0WeEx/r2kf26A4wIEpTVN7DRraLd5b9CdrPB+41YRVlICf7EqmC0m2lu/9AQnviqad2tAn4jPBb5xQ8s88u9Z2NDLyTxLPF8f4X8D/9aGM3Q3rGyoFJnxZjvtMCJNHccD2hYE/Fd1RfUxoA2EGytDQE9lm4ubXFaTcodQr/7PgJxhwV40vhnhgOan8fcjrnrgvr9L5zebqEG395jVvvxdHeWr+FHUmf7UayQT9MP3xtOfil7/k7R4z+RW/oFzlJTtyZ286d7ppEGxIBDpbOcvP1o3WSwALsFw52jQnDaPaUEV9r+ID+l6ABXF2z9UscTEz478yOSjmN5qN5HfiRo56O8F8CcbUaqYLmNrjlkvgFy8xfdjsSWbQUP1FliU4o05XrGfxOvp+c9m9y84WCOwk5bRbx9NmlvRHbRjPwc+fRf5a6xWy9fd90cd7pfv+gVRJQjRhJQkG0uuPBc/ztTTo14ExpaxHIeD9f0iEia1rq7F7+HthL+VRlIk+A5afb7d0mn6urXpNzDE3WPvanaEfV+yaCGCu+OX+0BqKdMcmQkzElFIL7akGzRlD5LuXlzed5pPvY+4zKyq5J/FS/xCPIcc13uIzZnpd2/vzhWerE6LWUrZPgWT0HysDooKBMyVfZilWrMqQBDeBH8sFx4wRDdFszGqRWB8X4bDeWf+awcId8sHAEXWnmIuLl2XUhqh7OqvTnZhS+NGwrf+tzr2RtgWMqibfAhrDruH76yhK9Kth32xgDdd7rPMT2Qxa6xn8CFU7uBq91H7Df9LLKr9bQaqSIf+MuO8Nag5qqHmkZb3ee9W/0Vyp/gWcUPNa76//w/C4+QrOEZEWKg6033cbDjU8zeUWXG7V9/gM0yP74q/FALluc3bEK7MLxAUHcnASwH+nmLegF2kuQx3hC+Ci60GkukhfHJZAFYXCuFLr7jOg8GCZ+Ch8w4YM9agQ2BDya4Oh505HyEctZI+0sd/gKOCkbmdxAQ9n0O9n972R4dJ5466LywNHhtz5unZlbuhXEzxwQniN5ARC2d8ou35H+daG/TX8YamX4lADRsV3g56oirCIi4UpF81MB8HEHhb89mPGr/rev9eo4chC/5eEM//iaLWVM6jxBx/D1YGxX0UTEOJrcSeMeVcifMxq9K/DA5+WHre8UPeL26UDm34sEe1ogXAMzLypZnLr9AVcr+mV3gqguIVm2BhhSze1DqoH0BjLnA/I87qyUh5eCdw2twrZfhNei2bT+pXxcFNoYpqteAg/WGTOoGEvpU8EI0JXbv949gzN7ax7RXnT0Shd/q2RcKTMHA3yzgDVkNvxEvi0Y64YsVOcpdw5sud+e3Lv7jNDvQTMDTLM3/8/Eh+SkWWa09eHoeKGloox/83YB1XDGPqnCP9c9rfHDSwPkS/SU5duwH+uZ0iImRnt1pE7fDNR93V8LffvwDJKKbsbdcck14dXM/nXPs46+pUlFG6q2/ZTHDsNwJCaYsTZhIUaH7OxHRbxj1elXOk8sRB6re7A5vLdkdD8EfgtEl27rCfoZFLiVWihGYKnevZWmSsJi9MTYl+q2VGVYEn3pZBVU/BUIbYS1xDtSH+yNlOA0OY7mLcEwNBMhFfg+Jt6eeHtxe87dPPoXXZ0pgjwTJJpojp3OfCwrNKv7b0B4fjJvETspUQPaV+wSDmogvuXYHfXsUu3o2Z43vtOAUrd9OFiB/ag8AeA9sBbC/cNMx3joVmJT534aXg5NsCfJhLlf040JAk/N0h5lJNPqbJoeVgMTeENjDU0uAfKLTqn52exBeazov/g68dtPTwdt+033tSkkkJqIzTRUcALctgE0APJ0Vjk767kt4YT2fUK2Km2EIfN+er6SkQbBD/Pcix2WYrlXNTDA8N4pg1TSL2pptAAK4ZTjag6jmMP4hGc5DMbtiQKemjXrj1ZeBveU2hpZSRBF34v/pHpI0x/uhDZq9uiTbI2NjTzG7yqxwuR09Em/iJx44r+eZAOs+BUl3PDj3pYgvCeTHSPFaEWBnZFEEnNlDTI7YBt4BNgVUKHD0oNyDhJ8TNpsX1+S6CbMgGxoY+ic6v/xgE14kQ5dGNFHLF/Lgs9q18Ge7Kngu6zn8V7xtLhvO2XtL32yg71xIqEtzl1oGTGfg3Zwb3kI4YT2vmGj9G8GIZ+DvK5F3T410ngqqsZLc6M9OBmM3M3P6/4GoFhWoI6k2AB7bHjJ1eawZFv4jyYt3mheLnF3kWDDx8BOq8ZnqO+MC27zQwXyPy8ixikkIl9BEt9K2UyHR4wt9z78FIDECYmTTX6ptdYThlRRb+fImmxUB+6PrLeq+wm0yPRS8HENoLtpii3DWd3MLDBst1ZeEFU9/Jbte3FIlpuyp7B+n0JW5VX2IpFQlLi6Z+FlnlLaquEqMIAPV9V/4XiZF0P9TXoo52ATmiHBOmTfe5S+6Ohi7EWkYBfe5pwL+bF64entEUnaH5B3oeOX2e6195++I3Jr8NNQe+5IbzZKL/bf7Sojw2Wph3G0isqFP6zrEpkShNf7f2NFzUCkG7GZcX3KYEyld+eKA8b6d/wWN8KAUSLfeywjKyyHa3YIQ3U1zK9qVR292hxcAPgQRvUjlGnxDHPHehfRNz2l4cADn9mi6dY/5Ikf2yct9Lvt5JL3XnfszLiXnJJ5y/V86Hklu1H9SfIQ+KeMdPyrEB40X/zM0oM23oKNh8L132PHXuut5ikf4U0xs3+VbUT5G04Ids1Ck0EP5IEdfOcUO6rKM6I+FRkfFeCip4YJKYEcCqwG3KWe/dvhLqU6piXirBZLbQLV2ulMKvxJUtwm3vE4WfDCqdexwtb4S1sWAraUuhvZQ4v71kCyDSRH7wuw3up4w01joGGlf0mnmeEetp0EvsAAAA","version":"1.5.0"});

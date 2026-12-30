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

;var extension = theme.extension({"id":"com.legionscans","name":"Cerberus Series","site":"https://legionscans.com/wp","languages":["es"],"icon":"data:image/webp;base64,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","version":"1.5.0"});

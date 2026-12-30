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

;var extension = theme.extension({"id":"com.undertranslations","name":"UnderTranslations","site":"https://undertranslations.com","languages":["es"],"icon":"data:image/webp;base64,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","version":"1.5.0"});

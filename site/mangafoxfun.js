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
// For themes' self-tests; tool/themes.py puts it only in the themes that call it.

/**
 * A site can list a title before its first chapter, or lock all of one's chapters: one of the
 * first five must open.
 * @param {any} source the extension @param {Hon.Item[]} items @param {'first' | 'last'} [which] of a title's chapters
 */
async function opensOne(source, items, which = 'first') {
  for (const listed of items.slice(0, 5)) {
    const item = await source.item(listed.id);
    const free = (item.chapters || []).filter((/** @type {Hon.Chapter} */ ch) => !ch.title.startsWith('Locked'));
    if (!free.length) continue;
    const ch = free[which === 'last' ? free.length - 1 : 0];
    if (!(await source.pages({ id: item.id, chapter: ch.id })).length) throw new Error('no pages');
    return;
  }
  throw new Error('no chapters to open in the first five titles');
}

// @ts-check
// The MangaHub family: one GraphQL API (<site>/graphql) serving several catalogues, each site
// showing one (x: m01, mf01…). Each site is a line in mangahub.sites.json. Built with what
// Keiyoushi's MangaHub theme for Mihon (lib-multisrc/mangahub) learned: the access key, the
// queries and how page lists are encrypted.

// Raised when this file changes in a way users should get: every site's version is
// 1.<MANGAHUB_REVISION>.<its own rev>.
const MANGAHUB_REVISION = 3;

/**
 * @typedef {object} MangaHubSite
 * @property {string} file
 * @property {string} id
 * @property {string} name
 * @property {string} site  https://host, no trailing slash
 * @property {string} source  the catalogue: m01, mf01, mh01…
 * @property {string[]} languages
 * @property {number} [rev]
 * @property {string} [icon]  a file in icons/, built in by tool/themes.py
 */

/** @param {MangaHubSite} c @returns {Hon.Extension<number>} */
function mangahub(c) {
  const SITE = c.site.replace(/\/+$/, '');
  const BARE = SITE.replace(/^https?:\/\//, '').replace(/^www\./, '');
  const IMG = 'https://imgx.mghcdn.com/';
  const THUMB = 'https://thumb.mghcdn.com/';
  const PER_PAGE = 30;
  const REF = { Referer: SITE + '/' };
  const seriesUrl = (/** @type {string} */ id) => SITE + '/manga/' + id;

  /** The site's access key, kept in its mhub_access cookie; any random one works to start. */
  async function accessKey(fresh = false) {
    const jar = await host.cookies.get(SITE + '/');
    if (jar.mhub_access && !fresh) return jar.mhub_access;
    const key = await host.crypto.random(16, 'hex');
    await host.cookies.set(SITE + '/', { name: 'mhub_access', value: key, maxAge: 86400 * 30 });
    return key;
  }

  /** @param {string} q @param {string} [refresh] a page that hands out a new key @param {number} [timeout] */
  async function gql(q, refresh, timeout) {
    for (let attempt = 0; attempt < 3; attempt++) {
      const key = await accessKey(attempt === 2);
      // The API refuses a query without the site as its Origin (403 from the server itself).
      const r = await host.fetch(SITE + '/graphql', { method: 'POST', json: { query: q }, timeout, headers: { ...REF, Origin: SITE, Accept: 'application/json', 'x-mhub-access': key } });
      if (r.status === 429) throw host.error('limit', c.name + ' asks to slow down. Try again in a minute.');
      if (!r.ok) throw host.error('site', c.name + ' answered ' + r.status + '.');
      const d = await r.json();
      const err = (d.errors || []).map((/** @type {any} */ e) => String(e.message)).join('; ');
      if (!err) return d.data;
      if (!/rate\s*limit|api\s*key|encryption/i.test(err)) throw host.error('site', c.name + ': ' + err);
      if (attempt === 0) {
        // The site sets a new key on a chapter page.
        await host.fetch((refresh || SITE + '/chapter/martial-peak/chapter-' + (1000 + Math.floor(Math.random() * 2000))) + '?reloadKey=1', { headers: REF, redirect: 'manual' });
      }
    }
    throw host.error('site', c.name + ' refused its access key. Try again in a minute.');
  }

  /** @param {string} s */
  const str = (s) => JSON.stringify(String(s));

  /** @returns {Promise<Array<{ title: string, slug: string }>>} */
  async function genres() {
    /** @type {Array<{ title: string, slug: string }> | null} */
    const kept = await host.cache.get('genres');
    if (kept) return kept;
    // A slow query on the shared server.
    const d = await gql('{ genres { title, slug, group } }', undefined, 60000);
    const list = (d.genres || []).map((/** @type {any} */ g) => ({ title: String(g.title), slug: String(g.slug) }));
    await host.cache.set('genres', list, 86400);
    return list;
  }

  /** "enc:v1:<keyId>:<iv>:<tag>:<data>", AES-GCM with a key from /api/chapter-crypto. @param {string} pages */
  async function decrypt(pages) {
    const [, , keyId, iv, tag, data] = pages.split(':');
    const r = await host.fetch(SITE + '/api/chapter-crypto', { headers: { ...REF, Accept: 'application/json', 'x-mhub-access': await accessKey() } });
    if (!r.ok) throw host.error('site', c.name + ' answered ' + r.status + ' for its page key.');
    const k = await r.json();
    const key = k.keys?.[keyId] || ((k.keyId == null || k.keyId === keyId) ? k.key : null);
    if (!key) throw host.error('site', c.name + ' sent no key for these pages. Try again in a minute.');
    /** @param {string} s */
    const b64 = (s) => ({ base64: s.replace(/-/g, '+').replace(/_/g, '/') + '==='.slice((s.length + 3) % 4) });
    return host.crypto.decrypt({ algorithm: 'aes-gcm', key: b64(key), iv: b64(iv), tag: b64(tag), data: b64(data), output: 'utf8' });
  }

  const rev = c.rev || 0;

  return {
    manifest: {
      id: c.id,
      name: c.name,
      version: '1.' + MANGAHUB_REVISION + '.' + rev,
      support: 'https://github.com/mtgims/hon-extensions',
      api: 1,
      description: 'Manga, manhwa and manhua from ' + BARE,
      icon: c.icon,
      site: SITE + '/',
      languages: c.languages,
      hosts: [BARE, 'mghcdn.com'],
      rateLimits: [{ host: BARE, requests: 2, seconds: 1 }],
      links: [{ match: '^https?://(?:www\\.)?' + BARE.replace(/\./g, '\\.') + '/(?:manga|chapter)/([^/?#]+)', id: '$1' }],
      sorts: [
        { key: 'POPULAR', label: 'Popular' },
        { key: 'LATEST', label: 'Latest update' },
        { key: 'ALPHABET', label: 'A–Z' },
        { key: 'COMPLETED', label: 'Completed' },
      ],
      feeds: [
        { key: 'latest', label: 'Latest updates' },
        { key: 'popular', label: 'Popular' },
      ],
      capabilities: ['suggest'],
    },

    async search(q, cursor) {
      const page = cursor || 1;
      const mod = q.feed === 'latest' ? 'LATEST' : q.feed === 'popular' ? 'POPULAR' : q.sort || 'POPULAR';
      let genre = 'all';
      if (q.include.length > 1) throw host.error('site', c.name + ' searches one genre at a time.');
      for (const t of q.include) {
        const at = t.indexOf(':'), ns = at < 0 ? 'genre' : t.slice(0, at), name = tagName(at < 0 ? t : t.slice(at + 1));
        if (ns !== 'genre' && ns !== 'tag') throw host.error('site', c.name + ' searches by genre only, not "' + t + '".');
        genre = (await genres()).find((g) => tagName(g.title) === name)?.slug || slugify(name);
      }
      const d = await gql(`{ search(x: ${c.source}, q: ${str(q.text.trim())}, genre: ${str(genre)}, mod: ${mod}, offset: ${(page - 1) * PER_PAGE}) { rows { title, slug, image } } }`);
      const rows = d.search?.rows || [];
      return {
        items: rows.map((/** @type {any} */ m) => ({
          id: String(m.slug), title: clean(m.title), url: seriesUrl(m.slug), kind: 'series',
          thumb: m.image ? { url: THUMB + m.image, headers: REF } : undefined,
        })),
        next: rows.length >= PER_PAGE ? page + 1 : null,
      };
    },

    async item(id) {
      const d = await gql(`{ manga(x: ${c.source}, slug: ${str(id)}) { title, slug, status, image, author, artist, genres, description, alternativeTitle, chapters { number, title, date } } }`, seriesUrl(id));
      const m = d.manga;
      if (!m?.title) throw host.error('notFound', 'Not on ' + c.name + ' (removed, or a wrong link).');
      const tags = [];
      for (const g of String(m.genres || '').split(',').map((x) => x.trim()).filter(Boolean)) tags.push('genre:' + tagName(g));
      for (const a of String(m.author || '').split(/\s*[,;]\s*/).filter(Boolean)) tags.push('author:' + tagName(a));
      for (const a of String(m.artist || '').split(/\s*[,;]\s*/).filter(Boolean)) tags.push('artist:' + tagName(a));
      if (m.status) tags.push('status:' + tagName(m.status));
      const alts = String(m.alternativeTitle || '').split(';').map((x) => x.trim()).filter(Boolean);
      /** @type {Hon.Chapter[]} */
      const chapters = (m.chapters || []).map((/** @type {any} */ ch) => {
        const n = Number(ch.number);
        const title = clean(ch.title);
        return {
          id: String(ch.number),
          title: title && !title.includes(String(n)) ? title : '',
          number: Number.isFinite(n) ? n : undefined,
          posted: ch.date ? String(ch.date).slice(0, 10) : undefined,
          language: 'en',
        };
      });
      chapters.sort((a, b) => (a.number ?? 0) - (b.number ?? 0));
      return {
        id,
        title: clean(m.title),
        altTitle: alts[0],
        altTitles: alts,
        thumb: m.image ? { url: THUMB + m.image, headers: REF } : undefined,
        url: seriesUrl(id),
        kind: 'series',
        tags: [...new Set(tags)],
        description: [clean(m.description), alts.length ? 'Also known as: ' + alts.join(' · ') : ''].filter(Boolean).join('\n\n') || undefined,
        chapters,
      };
    },

    async pages(req) {
      if (!req.chapter) throw host.error('site', 'Pick a chapter of this series.');
      const d = await gql(`{ chapter(x: ${c.source}, slug: ${str(req.id)}, number: ${Number(req.chapter)}) { pages, mangaID, number } }`, SITE + '/chapter/' + req.id + '/chapter-' + req.chapter);
      let pages = String(d.chapter?.pages || '');
      if (pages.startsWith('enc:v1')) pages = await decrypt(pages);
      if (!pages) throw host.error('site', c.name + ' has no pages for this chapter.');
      const j = JSON.parse(pages);
      /** @type {string[]} */
      const paths = Array.isArray(j) ? j.map(String) : j.i ? j.i.map((/** @type {any} */ x) => String(j.p || '') + x) : Object.values(j).map(String);
      if (!paths.length) throw host.error('site', c.name + ' has no pages for this chapter.');
      return paths.map((p) => ({ url: /^https?:\/\//.test(p) ? p : IMG + p.replace(/^\//, ''), headers: REF }));
    },

    async suggest(text) {
      const t = tagName(text);
      return (await genres()).filter((g) => tagName(g.title).includes(t)).slice(0, 20).map((g) => ({ tag: 'genre:' + tagName(g.title) }));
    },

    tests: {
      async 'the latest list has covers, and a series opens with chapters and pages'() {
        const r = await this.search(query({ feed: 'latest' }), null);
        if (r.items.length < 10) throw new Error('only ' + r.items.length + ' listed');
        await opensOne(this, r.items, 'last');
      },
    },
  };
}

var theme = { manifest: {"id": "mangahub", "name": "MangaHub", "version": "1.3.0", "fields": [{"key": "source", "type": "text", "label": "Catalogue code", "default": "m01"}]}, extension: mangahub };

;var extension = theme.extension({"id":"fun.mangafox","name":"MangaFox.fun","site":"https://mangafox.fun","source":"mf01","languages":["en"],"icon":"data:image/webp;base64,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","version":"1.3.0"});

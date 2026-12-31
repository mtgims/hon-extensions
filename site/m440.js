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
// M440.in, on the MMRCMS reader: /lasted?p= (JSON), /search?q= (JSON) and /manga/<slug>, whose
// chapter list is encrypted in the page with a key that only the site's own script knows. The full
// list (/filterList) and its genres (/manga-list) ask for a browser check.
// How the full list is asked and laid out: from Keiyoushi's MMRCMS theme
// (https://github.com/keiyoushi/extensions-source, Apache License 2.0).

const M440_REVISION = 1;

/** @param {{ file: string, id: string, name: string, site: string, languages: string[], about: string, icon?: string, rev?: number }} c @returns {Hon.Extension<number>} */
function m440(c) {
  const SITE = c.site;
  const BARE = SITE.replace(/^https?:\/\/(?:www\.)?/, '');
  const REF = { Referer: SITE + '/' };
  const gone = () => host.error('notFound', 'Not on ' + c.name + ' (removed, or a wrong link).');
  const seriesUrl = (/** @type {string} */ id) => SITE + '/manga/' + id;
  const cover = (/** @type {string} */ id) => ({ url: SITE + '/uploads/manga/' + id + '/cover/cover_250x350.jpg', headers: REF });
  /** What the page's script leaves once it has decrypted its list, and the key it used. */
  const LIST_JS = `(() => {
    if (typeof jschaptertemp === 'undefined' || !Array.isArray(jschaptertemp)) return null;
    return { key: typeof Gmacks === 'string' ? Gmacks : null, list: jschaptertemp };
  })()`;

  /** @param {string} path @param {ExtensionHost.FetchOptions['query']} [q] */
  async function get(path, q) {
    const r = await host.fetch(SITE + path, { query: q, headers: REF });
    if (r.status === 404) throw gone();
    if (r.status === 429) throw host.error('limit', c.name + ' asks to slow down. Try again in a minute.');
    if (!r.ok) throw host.error('site', c.name + ' answered ' + r.status + '.');
    return r;
  }

  /** The value of `const name = …;` in a page's script. @param {string} html @param {string} name @returns {any} */
  function constant(html, name) {
    const m = new RegExp('\\b' + name + '\\s*=\\s*([{"].*[}"]);?[ \\t\\r]*$', 'm').exec(html);
    try {
      return m ? JSON.parse(m[1]) : null;
    } catch {
      return null;
    }
  }

  /** @param {{ ct: string, iv: string, s: string }} sealed as CryptoJS writes it @param {string} key @returns {Promise<any[] | null>} */
  async function open(sealed, key) {
    try {
      const body = await host.crypto.encode({ base64: sealed.ct }, 'hex');
      const said = JSON.parse(await host.crypto.decrypt({ passphrase: key, data: { hex: '53616c7465645f5f' + sealed.s + body } }));
      const list = typeof said === 'string' ? JSON.parse(said) : said;
      return Array.isArray(list) ? list : null;
    } catch {
      return null;
    }
  }

  /** @param {string} id @param {string} html @returns {Promise<any[]>} */
  async function chaptersOf(id, html) {
    const sealed = constant(html, 'UsaPoncho');
    const parts = typeof sealed === 'string' ? JSON.parse(sealed) : sealed;
    const key = await host.storage.get('key');
    const list = parts?.ct && key ? await open(parts, String(key)) : null;
    if (list) return list;
    const run = /** @type {any} */ (await host.browser.run({ url: seriesUrl(id), expression: LIST_JS, timeout: 25000 }));
    if (!run) throw host.error('site', c.name + "'s page didn't give its chapters. Try again.");
    if (run.key) await host.storage.set('key', run.key);
    return run.list;
  }

  /** Its genres and the numbers its list wants for them. @returns {Promise<Array<{ cat: string, name: string }>>} */
  async function genres() {
    const kept = await host.cache.get('genres');
    if (kept) return /** @type {any} */ (kept);
    const list = (await (await get('/manga-list')).select('a.category', { href: '@href', name: '' })).map((a) => ({ cat: /[?&]cat=(\d+)/.exec(String(a.href))?.[1] || '', name: clean(a.name) })).filter((g) => g.cat && g.name);
    if (list.length) await host.cache.set('genres', list, 7 * 86400);
    return list;
  }

  return {
    manifest: {
      id: c.id,
      name: c.name,
      version: '1.' + M440_REVISION + '.' + (c.rev || 0),
      support: 'https://github.com/mtgims/hon-extensions',
      api: 1,
      description: c.about + ' from ' + BARE,
      icon: c.icon,
      site: SITE + '/',
      languages: c.languages,
      hosts: [BARE],
      rateLimits: [{ host: BARE, requests: 2, seconds: 1 }],
      images: [{ host: BARE, headers: REF }],
      links: [{ match: '^https?://(?:www\\.)?m440\\.in/manga/([^/?#]+)', id: '$1' }],
      sorts: [{ key: 'latest', label: 'Latest' }, { key: 'views', label: 'Most read' }, { key: 'name', label: 'Name' }],
      feeds: [{ key: 'latest', label: 'Latest updates' }, { key: 'views', label: 'Most read' }],
      capabilities: ['suggest'],
    },

    async search(q, cursor) {
      const text = q.text.trim();
      if (text) {
        if (q.include.length) throw host.error('site', c.name + ' searches by name or by genre, not both.');
        if (text.length < 3) throw host.error('site', c.name + ' needs three letters or more.');
        const found = await (await get('/search', { q: text })).json();
        /** @type {Hon.Item[]} */
        const items = (Array.isArray(found) ? found : []).map((m) => ({ id: m.data, title: textOf(m.value), url: seriesUrl(m.data), kind: 'series', thumb: cover(m.data) }));
        return { items, next: null };
      }
      const page = cursor || 1;
      const sort = q.feed || q.sort || 'latest';
      if (sort !== 'latest' || q.include.length) {
        if (q.include.length > 1) throw host.error('site', c.name + ' searches one genre at a time.');
        /** @type {Record<string, string | number>} */
        const p = { page, sortBy: sort === 'name' ? 'name' : 'views', asc: String(sort === 'name') };
        if (q.include.length) {
          const wanted = plain(q.include[0].replace(/^genre:/, ''));
          const g = (await genres()).find((x) => plain(x.name) === wanted);
          if (!g) throw host.error('site', c.name + ' has no genre "' + q.include[0] + '".');
          p.cat = g.cat;
        }
        const r = await get('/filterList', p);
        /** @type {Hon.Item[]} */
        const items = [];
        for (const m of await r.select('div.media', { href: '.media-heading a, .manga-heading a@href', title: '.media-heading a, .manga-heading a' })) {
          const id = /\/manga\/([^/?#]+)/.exec(String(m.href || ''))?.[1];
          if (id) items.push({ id, title: clean(m.title), url: seriesUrl(id), kind: 'series', thumb: cover(id) });
        }
        return { items, next: items.length && (await r.select('.pagination a[rel="next"]')).length ? page + 1 : null };
      }
      const d = await (await get('/lasted', { p: page })).json();
      /** @type {Map<string, Hon.Item>} */
      const seen = new Map();
      for (const m of d.data || []) {
        const id = String(m.manga_slug || '');
        if (id && !seen.has(id)) seen.set(id, { id, title: textOf(m.manga_name), url: seriesUrl(id), kind: 'series', thumb: cover(id) });
      }
      return { items: [...seen.values()], next: page < Number(d.totalPages) && seen.size ? page + 1 : null };
    },

    async item(id) {
      const html = await (await get('/manga/' + id)).text();
      const m = constant(html, 'jsmangas');
      if (!m?.slug) throw gone();
      const title = textOf(m.name);
      const [about] = m.summary ? await host.select('<main>' + m.summary + '</main>', 'main', { text: '' }) : [];
      const altTitles = textOf(m.otherNames || '').split(/\s*[,;]\s*/).filter((x) => x && x !== title);
      const tags = (m.categories || []).map((/** @type {any} */ g) => 'genre:' + tagName(g.name));
      for (const g of m.tags || []) if (!tags.includes('genre:' + tagName(g.name))) tags.push('tag:' + tagName(g.name));
      if (m.type?.label) tags.push('type:' + tagName(m.type.label));
      if (m.status?.label) tags.push('status:' + tagName(m.status.label));
      for (const [ns, names] of [['author', m.author], ['artist', m.artist]]) for (const name of textOf(names || '').split(/\s*[,;]\s*/)) if (name) tags.push(ns + ':' + tagName(name));
      /** @type {Hon.Chapter[]} */
      const chapters = (await chaptersOf(id, html)).map((ch) => {
        const number = Number(ch.number);
        const name = textOf(ch.name || '');
        const plainName = 'Capítulo ' + ch.number;
        return { id: String(ch.slug), title: !name || name === String(ch.number) || plain(name) === plain(plainName) ? plainName : plainName + ': ' + name, number: Number.isFinite(number) ? number : undefined, posted: parseDate(ch.created_at), language: 'es' };
      });
      if (chapters.length > 1 && (chapters[0].number ?? 0) > (chapters[chapters.length - 1].number ?? 0)) chapters.reverse();
      readingOrder(chapters);
      return {
        id, title, url: seriesUrl(id), kind: 'series', chapters,
        altTitle: altTitles[0],
        altTitles: altTitles.length ? altTitles : undefined,
        thumb: cover(id),
        tags,
        description: clean(about?.text) || undefined,
      };
    },

    async pages(req) {
      if (!req.chapter) throw host.error('site', 'Pick a chapter of this series.');
      const r = await get('/manga/' + req.id + '/' + req.chapter);
      const urls = (await r.select('#all img', { src: '@data-src' })).map((i) => clean(i.src)).filter(Boolean);
      if (!urls.length) throw host.error('site', c.name + ' has no pages for this chapter.');
      return urls.map((u) => ({ url: resolveUrl(u, SITE + '/'), headers: REF }));
    },

    async suggest(text) {
      const t = plain(text);
      return (await genres()).filter((g) => plain(g.name).includes(t)).slice(0, 20).map((g) => ({ tag: 'genre:' + tagName(g.name) }));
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

var extension = m440({"file": "m440", "id": "in.m440", "name": "M440", "site": "https://m440.in", "languages": ["es"], "about": "Manga, manhwa and manhua in Spanish", "icon": "data:image/webp;base64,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", "version": "1.1.0"});

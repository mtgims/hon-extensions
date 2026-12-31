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
// Komiwa: lists and series from its JSON API, and a chapter's pages from the data in its page
// (Next.js), where they are packed under names and a key made from a word in the site's script.

const KOMIWA_REVISION = 1;

/** @param {{ file: string, id: string, name: string, site: string, languages: string[], about: string, icon?: string, rev?: number }} c @returns {Hon.Extension<number>} */
function komiwa(c) {
  const SITE = c.site;
  const BARE = SITE.replace(/^https?:\/\/(?:www\.)?/, '');
  const API = 'https://b78sk.' + BARE;
  /** Where the site sends its signed pictures through, one of these for each. */
  const PROXIES = ['e5d7', 'h9s2', 'n7t9', 'x4v1'];
  /** The word in the site's script on 2026-12-30; read again from the script when it changes. */
  const WORD = 'srgDybi0Gl3eCeNx';
  const gone = () => host.error('notFound', 'Not on ' + c.name + ' (removed, or a wrong link).');
  const seriesUrl = (/** @type {string} */ id) => SITE + '/manga/' + id;
  /** @param {Array<[string, string]>} list */
  const options = (list) => list.map(([value, label]) => ({ value, label }));

  /** @param {string} url @param {ExtensionHost.FetchOptions} [more] */
  async function get(url, more) {
    const r = await host.fetch(url, { ...more, headers: { Origin: SITE, Referer: SITE + '/' } });
    if (r.ok) return r;
    if (r.status === 404) throw gone();
    if (r.status === 429) throw host.error('limit', c.name + ' asks to slow down. Try again in a minute.');
    throw host.error('site', c.name + ' answered ' + r.status + '.');
  }

  /** @param {Record<string, any>} body */
  async function catalog(body) {
    const d = (await (await get(API + '/manga/catalog', { method: 'POST', json: { page: 1, limit: 24, ...body } })).json()).data;
    if (d?.filters?.genres) await host.cache.set('terms', d.filters, 86400);
    return d;
  }

  /** The site's own lists of genres, types and demographics: {id, name, slug}. */
  const terms = async () => /** @type {any} */ (await host.cache.get('terms')) || (await catalog({ sortBy: 'views', sortOrder: 'desc' })).filters;

  /** @param {string} s @param {number} [h] */
  function fnv(s, h = 0x811c9dc5) {
    for (let i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 0x1000193) >>> 0;
    return h;
  }

  /** @param {string} s @returns {Promise<number[]>} */
  const unbase = (s) => host.crypto.encode({ base64: s.replace(/-/g, '+').replace(/_/g, '/') + '='.repeat((4 - (s.length % 4)) % 4) }, 'bytes');

  /** The page data Next.js sends in pieces, joined. @param {string} html */
  function flight(html) {
    let out = '';
    for (const m of html.matchAll(/self\.__next_f\.push\(\[1,("(?:[^"\\]|\\.)*")\]\)/g)) out += JSON.parse(m[1]);
    return out;
  }

  /** A string field of the data; long ones are kept apart, as `$ref`. @param {string} data @param {string} name */
  async function field(data, name) {
    const value = new RegExp('"' + name + '":"([^"]+)"').exec(data)?.[1];
    const ref = value && /^\$([0-9a-f]+)$/.exec(value);
    if (!ref) return value;
    const at = new RegExp('(?:^|\\n)' + ref[1] + ':T([0-9a-f]+),').exec(data);
    return at ? data.slice(at.index + at[0].length, at.index + at[0].length + parseInt(at[1], 16)) : undefined;
  }

  /** @param {string} data @param {string} word @param {string} purpose @returns {Promise<{ p: string[], s?: Record<string, string> } | null>} */
  async function unpack(data, word, purpose) {
    const named = (/** @type {string} */ n) => '_' + fnv(n + '|' + word).toString(36).slice(0, 4);
    const [pack, part] = [await field(data, named('pack')), await field(data, named('key'))];
    if (!pack || !part) return null;
    const secret = (await unbase(part)).map((x, i) => String.fromCharCode((x ^ (word.charCodeAt(i % word.length) ^ (31 * i + 131))) & 255)).join('');
    const seed = word + '\x01' + secret + '\x01' + purpose;
    let h = 0x811c9dc5;
    let key = '';
    for (let round = 0; round < 32 && key.length < 43; round++) {
      h = fnv(seed, h);
      h = Math.imul(h ^ round, 0x1000193) >>> 0;
      key += h.toString(36);
    }
    key = (key + 'komiwa').slice(0, 43);
    const bytes = (await unbase(pack)).map((x, i) => (x ^ key.charCodeAt(i % key.length) ^ (i & 255)) & 255);
    try {
      const out = JSON.parse(await host.crypto.encode(bytes, 'utf8'));
      return Array.isArray(out.p) ? out : null;
    } catch {
      return null;
    }
  }

  /** The word as the site's scripts have it now. @param {string} html a chapter's page */
  async function wordNow(html) {
    const scripts = [...new Set([...html.matchAll(/\/_next\/static\/chunks\/[\w.~-]+\.js/g)].map((m) => m[0]))];
    for (let i = 0; i < scripts.length; i += 4) {
      const codes = await Promise.all(scripts.slice(i, i + 4).map(async (s) => (await get(SITE + s)).text()));
      for (const code of codes) {
        const m = /\^\s*7\s*\*\s*\w+\s*\+\s*13\)\s*&\s*255[\s\S]{0,80}?\}\("([0-9a-f]{8,})"\)/.exec(code);
        if (m) return (m[1].match(/../g) || []).map((x, n) => String.fromCharCode((parseInt(x, 16) ^ (7 * n + 13)) & 255)).join('');
      }
    }
    return null;
  }

  /** The site's own address for a picture it signed; others are used as they are. @param {string} url @param {string | undefined} sig */
  async function through(url, sig) {
    if (url.startsWith('/')) return SITE + url;
    if (!sig) return url;
    return 'https://' + PROXIES[fnv(url) % PROXIES.length] + '.' + BARE + '/v/' + (await host.crypto.encode(url, 'base64url')).replace(/=+$/, '') + '?s=' + sig;
  }

  return {
    manifest: {
      id: c.id,
      name: c.name,
      version: '1.' + KOMIWA_REVISION + '.' + (c.rev || 0),
      support: 'https://github.com/mtgims/hon-extensions',
      api: 1,
      description: c.about + ' from ' + BARE,
      icon: c.icon,
      site: SITE + '/',
      languages: c.languages,
      hosts: [BARE],
      rateLimits: [{ host: BARE, requests: 3, seconds: 1 }],
      links: [{ match: '^https?://(?:www\\.)?komiwa\\.net/manga/([^/?#]+)', id: '$1' }],
      sorts: [
        { key: 'updatedAt', label: 'Latest update' },
        { key: 'views', label: 'Most viewed' },
        { key: 'rating', label: 'Top rated' },
        { key: 'createdAt', label: 'Newest' },
        { key: 'numChapters', label: 'Most chapters' },
        { key: 'title', label: 'A–Z' },
      ],
      feeds: [
        { key: 'updatedAt', label: 'Latest updates' },
        { key: 'views', label: 'Popular' },
        { key: 'createdAt', label: 'New titles' },
      ],
      filters: [
        { key: 'type', type: 'select', label: 'Type', default: '', options: options([['', 'Any'], ['manga', 'Manga'], ['manhwa', 'Manhwa'], ['manhua', 'Manhua'], ['doujinshi', 'Doujinshi'], ['oneshot', 'One-shot'], ['oel', 'OEL'], ['western', 'Western'], ['novela', 'Novel']]) },
        { key: 'status', type: 'select', label: 'Status', default: '', options: options([['', 'Any'], ['ongoing', 'Ongoing'], ['completed', 'Completed'], ['hiatus', 'Hiatus'], ['cancelled', 'Cancelled']]) },
        { key: 'rating', type: 'select', label: 'Erotic content', default: '', options: options([['', 'Shown'], ['SAFE', 'Left out'], ['EROTIC', 'Only erotic']]) },
      ],
      capabilities: ['suggest'],
    },

    async search(q, cursor) {
      const page = cursor || 1;
      const sortBy = q.feed || q.sort || 'updatedAt';
      /** @type {Record<string, any>} */
      const body = { page, sortBy, sortOrder: sortBy === 'title' ? 'asc' : 'desc' };
      if (q.text.trim()) body.q = q.text.trim();
      if (q.filters.status) body.status = String(q.filters.status);
      if (q.filters.rating) body.ageRating = String(q.filters.rating);
      if (q.filters.type) body.types = (await terms()).types.filter((/** @type {any} */ x) => x.slug === q.filters.type).map((/** @type {any} */ x) => x.id);
      for (const t of q.include) {
        const name = slugify(t.slice(t.indexOf(':') + 1));
        const [list, into] = t.startsWith('demographic:') ? ['demographics', 'demographics'] : ['genres', 'genres'];
        const found = /^(?:genre:|tag:|demographic:|[^:]*$)/.test(t) && (await terms())[list].find((/** @type {any} */ x) => x.slug === name || slugify(x.name) === name);
        if (!found) throw host.error('site', c.name + ' has no genre "' + t + '".');
        (body[into] ??= []).push(found.id);
      }
      const d = await catalog(body);
      /** @type {Hon.Item[]} */
      const items = (d.items || []).map((/** @type {any} */ m) => ({ id: m.slug, title: clean(m.title), url: seriesUrl(m.slug), kind: 'series', thumb: m.cover ? { url: resolveUrl(m.cover, SITE + '/') } : undefined }));
      return { items, next: d.hasMore && items.length ? page + 1 : null, total: d.total };
    },

    async item(id) {
      const m = (await (await get(API + '/manga/' + encodeURIComponent(id))).json()).data;
      if (!m?.id) throw gone();
      const list = (await (await get(API + '/manga/' + m.id + '/chapters', { query: { page: 1, limit: 99999, sort: 'desc' } })).json()).data?.chapters || [];
      const named = (/** @type {any} */ x) => tagName(typeof x === 'string' ? x : x?.name ?? x?.genre?.name ?? '');
      const tags = (m.genres || []).map((/** @type {any} */ g) => 'genre:' + named(g));
      for (const [ns, x] of [['type', m.type], ['status', m.status], ['demographic', m.demography]]) if (named(x)) tags.push(ns + ':' + named(x));
      for (const [ns, xs] of [['author', m.authors], ['artist', m.artists]]) for (const x of Array.isArray(xs) ? xs : []) for (const name of named(x).split(/\s*;\s*/)) if (name) tags.push(ns + ':' + name);
      const altTitles = (Array.isArray(m.altTitles) ? m.altTitles : []).map((/** @type {any} */ t) => clean(typeof t === 'string' ? t : t?.title)).filter(Boolean);
      /** @type {Hon.Chapter[]} */
      const chapters = list.map((/** @type {any} */ ch) => {
        const number = Number(ch.number);
        const group = named(ch.group) && clean(typeof ch.group === 'string' ? ch.group : ch.group.name);
        return { id: ch.id, title: clean(ch.title) || 'Capítulo ' + ch.number, number: ch.number != null && Number.isFinite(number) ? number : undefined, posted: ch.publishedAt || ch.createdAt || undefined, language: 'es', groups: group ? [group] : undefined };
      });
      chapters.reverse();
      readingOrder(chapters);
      return {
        id, title: clean(m.title), url: seriesUrl(id), kind: 'series', chapters,
        altTitle: altTitles[0],
        altTitles: altTitles.length ? altTitles : undefined,
        thumb: m.cover ? { url: resolveUrl(m.cover, SITE + '/') } : undefined,
        tags: [...new Set(tags.filter((/** @type {string} */ t) => !t.endsWith(':')))],
        rating: Number(m.ratingAvg) > 0 ? Number(m.ratingAvg) / 2 : undefined,
        description: textOf(m.synopsis || '') || undefined,
      };
    },

    async pages(req) {
      if (!req.chapter) throw host.error('site', 'Pick a chapter of this series.');
      const html = await (await get(SITE + '/chapter/' + req.chapter)).text();
      const data = flight(html);
      const number = new RegExp('"id":"' + req.chapter + '","number":"?([\\d.]+)').exec(data)?.[1];
      if (!number) throw host.error('site', c.name + ' has no pages for this chapter.');
      const purpose = req.chapter + '|' + number;
      const kept = String((await host.storage.get('word')) || WORD);
      let found = await unpack(data, kept, purpose);
      if (!found) {
        const word = await wordNow(html);
        found = word ? await unpack(data, word, purpose) : null;
        if (!found) throw host.error('site', c.name + ' changed how it packs its pages. The extension needs an update.');
        await host.storage.set('word', word);
      }
      // The site's own reader leaves these two folders out.
      const urls = found.p.filter((u) => !/\/_mihon\/|\/_m1h0n\//.test(u));
      if (!urls.length) throw host.error('site', c.name + ' has no pages for this chapter.');
      const sigs = found.s || {};
      return Promise.all(urls.map(async (u) => ({ url: await through(u, sigs[u]) })));
    },

    async suggest(text) {
      const t = slugify(text);
      const all = await terms();
      return [...all.genres.map((/** @type {any} */ g) => 'genre:' + tagName(g.name)), ...all.demographics.map((/** @type {any} */ g) => 'demographic:' + tagName(g.name))]
        .filter((tag) => slugify(tag.slice(tag.indexOf(':') + 1)).includes(t)).slice(0, 20).map((tag) => ({ tag }));
    },

    tests: {
      async 'the latest list has covers, and a series opens with chapters and pages'() {
        const r = await this.search(query({ feed: 'updatedAt' }), null);
        if (r.items.length < 10) throw new Error('only ' + r.items.length + ' listed');
        await opensOne(this, r.items, 'last');
      },
    },
  };
}

var extension = komiwa({"file": "komiwa", "id": "net.komiwa", "name": "Komiwa", "site": "https://www.komiwa.net", "languages": ["es"], "about": "Manga, manhwa and manhua in Spanish", "icon": "data:image/webp;base64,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", "version": "1.1.0"});

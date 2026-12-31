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
// MangaVault: an Astro site. Lists come from /api/mangas/search; a series' and a chapter's page
// carry a token in an island's props for /api/v1/series-chapters and /api/v1/reader-pages.
// Its API answers only with the cookie its own small sum gives, for two hours.
// How the sum and the tokens work: from Keiyoushi's MangaVault extension
// (https://github.com/keiyoushi/extensions-source, Apache License 2.0).

const MANGAVAULT_REVISION = 1;

/** @param {{ file: string, id: string, name: string, site: string, languages: string[], about: string, icon?: string, rev?: number }} c @returns {Hon.Extension<number>} */
function mangavault(c) {
  const SITE = c.site;
  const BARE = SITE.replace(/^https?:\/\/(?:www\.)?/, '');
  const gone = () => host.error('notFound', 'Not on ' + c.name + ' (removed, or a wrong link).');
  const seriesUrl = (/** @type {string} */ id) => SITE + '/manga/' + id;
  /** @param {Array<[string, string]>} list */
  const options = (list) => list.map(([value, label]) => ({ value, label }));

  /** @param {string} path @param {string} from the page that asks @param {ExtensionHost.FetchOptions} [more] */
  const ask = (path, from, more) => host.fetch(SITE + path, { ...more, headers: { Referer: SITE + from } });

  /** @param {ExtensionHost.Response} r */
  function checked(r) {
    if (r.ok) return r;
    if (r.status === 404) throw gone();
    if (r.status === 429) throw host.error('limit', c.name + ' asks to slow down. Try again in a minute.');
    throw host.error('site', c.name + ' answered ' + r.status + '.');
  }

  /** The number whose SHA-256 with the site's nonce starts with enough zeros. */
  async function passShield() {
    const s = await checked(await ask('/api/v1/shield', '/explore')).json();
    const zeros = '0'.repeat(Number(s.difficulty) || 0);
    if (zeros.length > 4) throw host.error('site', c.name + ' changed its check. The extension needs an update.');
    for (let from = 0; from < 2000000; from += 256) {
      const hashes = await Promise.all(Array.from({ length: 256 }, (_, i) => host.crypto.digest('sha256', s.nonce + ':' + (from + i))));
      const at = hashes.findIndex((h) => h.startsWith(zeros));
      if (at < 0) continue;
      checked(await ask('/api/v1/shield', '/explore', { method: 'POST', json: { nonce: s.nonce, ts: s.ts, sol: String(from + at), sig: s.sig } }));
      return;
    }
    throw host.error('site', c.name + "'s check found no answer.");
  }
  /** @type {Promise<void> | null} */
  let passing = null;

  /** @param {string} path @param {string} from @param {ExtensionHost.FetchOptions['query']} query */
  async function api(path, from, query) {
    for (let again = false; ; again = true) {
      if (again || !(await host.cookies.get(SITE + '/')).__mv_sh) await (passing ??= passShield().finally(() => { passing = null; }));
      const r = await ask(path, from, { query });
      if (r.status !== 403) return checked(r).json();
      const why = (await r.json().catch(() => null))?.error;
      if (why === 'registration_required') throw host.error('login', c.name + ' lets visitors read three chapters. Sign in to read more.');
      if (again) throw host.error('site', c.name + ' refused (403).');
    }
  }

  /** Astro writes [0, value] and [1, list]. @param {any} v @returns {any} */
  function fromAstro(v) {
    if (Array.isArray(v) && v.length === 2 && typeof v[0] === 'number') return v[0] === 1 ? v[1].map(fromAstro) : fromAstro(v[1]);
    if (v && typeof v === 'object' && !Array.isArray(v)) return Object.fromEntries(Object.entries(v).map(([k, x]) => [k, fromAstro(x)]));
    return v;
  }

  /** @param {ExtensionHost.Response} r @param {string} key @returns {Promise<any>} what the page's island has under key */
  async function island(r, key) {
    for (const i of await r.select('astro-island[props]', { props: '@props' })) {
      if (!i.props?.includes('"' + key + '"')) continue;
      const found = fromAstro(JSON.parse(i.props))[key];
      if (found) return found;
    }
    return null;
  }

  /** @returns {Promise<Array<{ value: string, label: string }>>} */
  async function genres() {
    const kept = await host.cache.get('genres');
    if (kept) return /** @type {any} */ (kept);
    const list = (await island(checked(await ask('/explore', '/')), 'taxonomyOptions')) || [];
    if (list.length) await host.cache.set('genres', list, 86400);
    return list;
  }

  /** @param {any} m */
  const names = (m) => Object.values(m.alternative_titles || {}).map(clean).filter((t) => t && t !== clean(m.title));

  return {
    manifest: {
      id: c.id,
      name: c.name,
      version: '1.' + MANGAVAULT_REVISION + '.' + (c.rev || 0),
      support: 'https://github.com/mtgims/hon-extensions',
      api: 1,
      description: c.about + ' from ' + BARE,
      icon: c.icon,
      site: SITE + '/',
      languages: c.languages,
      hosts: [BARE],
      rateLimits: [{ host: BARE, requests: 3, seconds: 1 }],
      links: [{ match: '^https?://(?:www\\.)?mangavault\\.lat/manga/([^/?#]+)', id: '$1' }],
      login: { url: SITE + '/auth/login', cookies: ['authjs.session-token'] },
      feeds: [
        { key: 'latest', label: 'Latest updates' },
        { key: 'popular', label: 'Popular this week' },
      ],
      filters: [
        { key: 'type', type: 'select', label: 'Type', default: '', options: options([['', 'Any'], ['manga', 'Manga'], ['manhwa', 'Manhwa'], ['manhua', 'Manhua'], ['comic', 'Comic'], ['novel', 'Novel']]) },
        { key: 'demographic', type: 'select', label: 'Demographic', default: '', options: options([['', 'Any'], ['shonen', 'Shonen'], ['seinen', 'Seinen'], ['shojo', 'Shojo'], ['josei', 'Josei']]) },
        { key: 'status', type: 'select', label: 'Status', default: '', options: options([['', 'Any'], ['Publishing', 'Ongoing'], ['Finished', 'Completed'], ['On Hiatus', 'Hiatus']]) },
        { key: 'nsfw', type: 'select', label: '+18', default: 'include', options: options([['include', 'Shown'], ['exclude', 'Left out'], ['only', 'Only +18']]) },
      ],
      capabilities: ['suggest'],
    },

    async search(q, cursor) {
      if (q.feed === 'popular') {
        const r = checked(await ask('/', '/'));
        /** @type {Map<string, Hon.Item>} */
        const seen = new Map();
        for (const s of await r.select('section', { head: 'h2', links: ['a[href^="/manga/"]@href'], titles: ['a[href^="/manga/"] h3'], covers: ['a[href^="/manga/"] img@src'] })) {
          if (!/^popular/i.test(clean(s.head)) || s.links.length !== s.titles.length) continue;
          s.links.forEach((href, i) => {
            const id = /^\/manga\/([^/?#]+)/.exec(href)?.[1];
            if (id && !seen.has(id)) seen.set(id, { id, title: clean(s.titles[i]), url: seriesUrl(id), kind: 'series', thumb: s.covers.length === s.links.length ? { url: resolveUrl(s.covers[i], SITE + '/') } : undefined });
          });
        }
        if (!seen.size) throw host.error('site', c.name + "'s home page has changed. The extension needs an update.");
        return { items: [...seen.values()], next: null };
      }
      const page = cursor || 1;
      /** @type {Record<string, string | number>} */
      const p = { nsfwMode: String(q.filters.nsfw || 'include') };
      if (q.text.trim()) p.q = q.text.trim().slice(0, 100);
      for (const key of ['type', 'demographic', 'status']) if (q.filters[key]) p[key] = String(q.filters[key]);
      for (const t of q.include) {
        const g = /^(?:genre:|tag:|[^:]*$)/.test(t) && (await genres()).find((x) => tagName(x.label) === tagName(t.slice(t.indexOf(':') + 1)));
        if (!g) throw host.error('site', c.name + ' has no genre "' + t + '".');
        if (p.genres) throw host.error('site', c.name + ' lists one genre at a time.');
        p.genres = g.value;
      }
      if (page > 1) p.page = page;
      const r = await api('/api/mangas/search', '/explore', p);
      /** @type {Hon.Item[]} */
      const items = (r.results || []).map((/** @type {any} */ m) => ({ id: m.slug, title: clean(m.title), altTitles: names(m), url: seriesUrl(m.slug), kind: 'series', thumb: m.cover_url ? { url: m.cover_url } : undefined }));
      return { items, next: r.hasMore && items.length ? page + 1 : null };
    },

    async item(id) {
      const r = checked(await ask('/manga/' + id, '/explore'));
      const [d] = await r.select('main', { title: 'h1', cover: 'img[fetchpriority="high"]@src', about: 'details p', facts: ['p'], chips: ['span.rounded-full.capitalize'] });
      const title = clean(d?.title);
      if (!title) throw gone();
      const by = d.facts.findIndex((t) => /^por\s/.test(clean(t)));
      const altTitles = by >= 0 ? clean(d.facts[by + 1]).split(' · ').filter((x) => x && x !== title && x !== clean(d.about)) : [];
      /** @type {string[]} */
      const tags = [];
      const known = new Set((await genres()).map((g) => tagName(g.label)));
      for (const chip of d.chips.map(tagName)) {
        if (/^(?:manga|manhwa|manhua|comic|novel|novela)$/.test(chip)) tags.push('type:' + chip);
        else if (/^(?:en emisión|finalizado|pausado)$/.test(chip)) tags.push('status:' + chip);
        else if (known.has(chip)) tags.push('genre:' + chip);
        else tags.push('demographic:' + chip);
      }
      if (by >= 0) for (const name of clean(d.facts[by]).replace(/^por\s+/, '').split(/\s*,\s*/)) if (name) tags.push('author:' + tagName(name));
      const token = await island(r, 'chaptersToken');
      const list = token ? (await api('/api/v1/series-chapters', '/manga/' + id, { t: token })).chapters || [] : [];
      /** @type {Hon.Chapter[]} */
      const chapters = list.map((/** @type {any} */ ch) => {
        const number = Number(ch.chapter_number);
        const name = clean(ch.title);
        return { id: String(ch.chapter_number), title: name && !/^cap[ií]tulo\s*[\d.]+$/i.test(name) ? 'Capítulo ' + ch.chapter_number + ': ' + name : 'Capítulo ' + ch.chapter_number, number: Number.isFinite(number) ? number : undefined, posted: ch.created_at || undefined, language: 'es' };
      });
      chapters.sort((a, b) => (a.number ?? Infinity) - (b.number ?? Infinity));
      return {
        id, title, url: seriesUrl(id), kind: 'series', chapters,
        altTitle: altTitles[0],
        altTitles: altTitles.length ? altTitles : undefined,
        thumb: d.cover ? { url: resolveUrl(d.cover, SITE + '/') } : undefined,
        tags: [...new Set(tags)],
        description: clean(d.about) || undefined,
      };
    },

    async pages(req) {
      if (!req.chapter) throw host.error('site', 'Pick a chapter of this series.');
      const path = '/manga/' + req.id + '/' + req.chapter;
      const token = await island(checked(await ask(path, '/manga/' + req.id)), 'readerToken');
      if (!token) throw host.error('site', c.name + ' has no pages for this chapter.');
      const pages = (await api('/api/v1/reader-pages', path, { t: token })).pages || [];
      if (!pages.length) throw host.error('site', c.name + ' has no pages for this chapter.');
      return pages.map((/** @type {string} */ url) => ({ url: resolveUrl(url, SITE + '/') }));
    },

    async suggest(text) {
      const t = tagName(text);
      return (await genres()).filter((g) => tagName(g.label).includes(t)).slice(0, 20).map((g) => ({ tag: 'genre:' + tagName(g.label) }));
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

var extension = mangavault({"file": "mangavault", "id": "lat.mangavault", "name": "MangaVault", "site": "https://mangavault.lat", "languages": ["es"], "about": "Manga, manhwa and manhua in Spanish", "icon": "data:image/webp;base64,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", "version": "1.1.0"});

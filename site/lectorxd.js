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
// Lector XD: /api/catalog (search and filters), whose genres are on /catalogo, /<type>/<name> with
// every chapter in its list's data, and /<type>/<name>/leer/<number>?g=<group>.

const LECTORXD_REVISION = 1;

/** @param {{ file: string, id: string, name: string, site: string, languages: string[], about: string, icon?: string, rev?: number }} c @returns {Hon.Extension<number>} */
function lectorxd(c) {
  const SITE = c.site;
  const BARE = SITE.replace(/^https?:\/\//, '');
  const REF = { Referer: SITE + '/' };
  const PER_PAGE = 24;
  const gone = () => host.error('notFound', 'Not on ' + c.name + ' (removed, or a wrong link).');
  /** @param {Array<[string, string]>} list */
  const options = (list) => list.map(([value, label]) => ({ value, label }));

  /** @param {string} url @param {ExtensionHost.FetchOptions['query']} [query] */
  async function get(url, query) {
    const r = await host.fetch(url, { query, headers: REF });
    if (r.status === 404) throw gone();
    if (r.status === 429) throw host.error('limit', c.name + ' asks to slow down. Try again in a minute.');
    if (!r.ok) throw host.error('site', c.name + ' answered ' + r.status + '.');
    return r;
  }

  /** Its genres' numbers. @returns {Promise<Record<string, string>>} */
  async function genres() {
    /** @type {Record<string, string> | null} */
    const kept = await host.cache.get('genres');
    if (kept) return kept;
    /** @type {Record<string, string>} */
    const list = {};
    for (const g of await (await get(SITE + '/catalogo')).select('label[data-category-name]', { name: '@data-category-name', id: 'input[name="tags"]@value' })) {
      const name = tagName(g.name || '');
      if (g.id && name && !list[name]) list[name] = String(g.id);
    }
    if (!Object.keys(list).length) throw host.error('site', c.name + '’s genres could not be read.');
    await host.cache.set('genres', list, 86400);
    return list;
  }

  /** What Astro wrote as [kind, value]. @param {any} v @returns {any} */
  function plainValue(v) {
    if (!Array.isArray(v)) return v;
    if (v[0] === 1) return v[1].map(plainValue);
    if (v[0] !== 0 || !v[1] || typeof v[1] !== 'object') return v[1];
    return Object.fromEntries(Object.entries(v[1]).map(([key, x]) => [key, plainValue(x)]));
  }

  return {
    manifest: {
      id: c.id,
      name: c.name,
      version: '1.' + LECTORXD_REVISION + '.' + (c.rev || 0),
      support: 'https://github.com/mtgims/hon-extensions',
      api: 1,
      description: c.about + ' from ' + BARE,
      icon: c.icon,
      site: SITE + '/',
      languages: c.languages,
      hosts: [BARE],
      rateLimits: [{ host: BARE, requests: 2, seconds: 1 }],
      links: [{ match: '^https?://(?:www\\.)?lectorxd\\.com/((?:manga|manhwa|manhua|novela|one_shot|doujinshi)/[^/?#]+)', id: '$1' }],
      feeds: [
        { key: 'latest', label: 'Latest updates' },
        { key: 'popular', label: 'Most read' },
        { key: 'rating', label: 'Best rated' },
      ],
      filters: [
        { key: 'type', type: 'multiselect', label: 'Type', default: [], options: options([['manga', 'Manga'], ['manhwa', 'Manhwa'], ['manhua', 'Manhua'], ['novela', 'Novel'], ['one_shot', 'One shot'], ['doujinshi', 'Doujinshi']]) },
        { key: 'demographic', type: 'multiselect', label: 'Demographic', default: [], options: options([['shounen', 'Shounen'], ['seinen', 'Seinen'], ['shoujo', 'Shoujo'], ['josei', 'Josei'], ['ninguno', 'None']]) },
        { key: 'status', type: 'select', label: 'Status', default: '', options: options([['', 'Any'], ['en_emision', 'Ongoing'], ['completado', 'Completed']]) },
        { key: 'adult', type: 'select', label: 'Adult titles', default: 'all', options: options([['all', 'With the others'], ['safe', 'Left out'], ['adult', 'Only them']]) },
      ],
      sorts: options([['', 'Latest update'], ['views', 'Most read'], ['rating', 'Best rated'], ['chapters', 'Most chapters'], ['leyendo', 'Being read most'], ['por_leer', 'Most planned'], ['completado', 'Most finished']]).map((o) => ({ key: o.value, label: o.label })),
      capabilities: ['suggest'],
    },

    async search(q, cursor) {
      const page = cursor || 1, f = q.filters;
      const many = (/** @type {unknown} */ v) => (Array.isArray(v) ? v : []).join(',');
      /** @type {Record<string, string | number>} */
      const p = { page, adult: String(f.adult || 'all') };
      if (q.text.trim()) p.search = q.text.trim();
      if (many(f.type)) p.types = many(f.type);
      if (many(f.demographic)) p.demographics = many(f.demographic);
      if (f.status) p.status = String(f.status);
      const order = q.sort || (q.feed === 'popular' ? 'views' : q.feed === 'rating' ? 'rating' : '');
      if (order) p.orderBy = order;
      for (const [list, key] of /** @type {Array<[string[], string]>} */ ([[q.include, 'tags'], [q.exclude, 'excludeTags']])) {
        const numbers = [];
        for (const t of list) {
          const id = /^(?:genre:|tag:|[^:]*$)/.test(t) && (await genres())[tagName(t.slice(t.indexOf(':') + 1))];
          if (!id) throw host.error('site', c.name + ' has no genre "' + t + '".');
          numbers.push(id);
        }
        if (numbers.length) p[key] = numbers.join(',');
      }
      if (q.include.length > 1) p.exactTags = 1;
      const r = await (await get(SITE + '/api/catalog', p)).json();
      const items = (r.mangas || []).map((/** @type {any} */ m) => {
        const id = m.type + '/' + m.slug;
        const tags = (m.tags || []).map((/** @type {any} */ t) => 'genre:' + tagName(t.tag?.name || '')).filter((/** @type {string} */ t) => t !== 'genre:');
        if (m.adult) tags.push('other:adult');
        return /** @type {Hon.Item} */ ({ id, title: clean(m.title), url: SITE + '/' + id, kind: 'series', thumb: m.coverImage ? { url: m.coverImage, headers: REF } : undefined, tags: [...new Set(tags)] });
      });
      return { items, next: items.length && page * PER_PAGE < (r.totalCount || 0) ? page + 1 : null };
    },

    async item(id) {
      const url = SITE + '/' + id;
      const r = await get(url);
      const [d] = await r.select('html', { title: 'h1', cover: 'meta[property="og:image"]@content', about: '#main-content section .prose', community: 'astro-island[component-url*="MangaCommunityAccess"]@props' });
      const [list] = await r.select('astro-island[component-url*="ChapterList"]', { props: '@props' });
      const title = clean(d?.title);
      if (!title) throw gone();
      const data = list?.props ? plainValue([0, JSON.parse(String(list.props))]) : {};
      const tags = (await r.select('#manga-tags a')).map((a) => 'genre:' + tagName(a.text || '')).filter((t) => t !== 'genre:');
      tags.push('type:' + id.split('/')[0].replace('_', ' '));
      if (data.mangaStatus) tags.push('status:' + tagName(String(data.mangaStatus).replace('_', ' ')));
      if (d.community && plainValue([0, JSON.parse(String(d.community))]).adult) tags.push('other:adult');
      /** @type {Hon.Chapter[]} */
      const chapters = (data.chapters || []).map((/** @type {any} */ ch) => {
        const number = Number(ch.chapter);
        return {
          id: ch.chapter + (ch.groupId ? '?g=' + ch.groupId : ''),
          title: 'Capítulo ' + ch.chapter + (clean(ch.title) ? ': ' + clean(ch.title) : ''),
          number: ch.chapter !== null && ch.chapter !== '' && Number.isFinite(number) ? number : undefined,
          posted: ch.publishAt || ch.createdAt || undefined,
          language: 'es',
          groups: ch.group?.name ? [clean(ch.group.name)] : [],
        };
      });
      chapters.reverse();
      readingOrder(chapters);
      return {
        id, title, url, kind: 'series', chapters,
        thumb: d.cover ? { url: resolveUrl(d.cover, url), headers: REF } : undefined,
        tags: [...new Set(tags)],
        description: clean(d.about) || undefined,
      };
    },

    async pages(req) {
      if (!req.chapter) throw host.error('site', 'Pick a chapter of this series.');
      const [number, group] = req.chapter.split('?g=');
      const r = await get(SITE + '/' + req.id + '/leer/' + encodeURIComponent(number), group ? { g: group } : undefined);
      const urls = (await r.select('img.page-image', { src: '@data-original-src' })).map((i) => String(i.src || '')).filter((u) => /^https:/.test(u));
      if (!urls.length) throw host.error('site', c.name + ' has no pages for this chapter. A novel’s are text.');
      return urls.map((u) => ({ url: u, headers: REF }));
    },

    async suggest(text) {
      const t = tagName(text);
      return Object.keys(await genres()).filter((g) => g.includes(t)).slice(0, 20).map((g) => ({ tag: 'genre:' + g }));
    },

    tests: {
      async 'the latest list has covers, and a series opens with chapters and pages'() {
        const r = await this.search(query({ feed: 'latest', filters: { type: ['manga', 'manhwa'] } }), null);
        if (r.items.length < 10) throw new Error('only ' + r.items.length + ' listed');
        await opensOne(this, r.items, 'last');
      },
    },
  };
}

var extension = lectorxd({"file": "lectorxd", "id": "com.lectorxd", "name": "Lector XD", "site": "https://lectorxd.com", "languages": ["es"], "about": "Manga, manhwa and manhua in Spanish", "icon": "data:image/webp;base64,UklGRsoDAABXRUJQVlA4WAoAAAAQAAAAPwAAPwAAQUxQSFsBAAABgFvbtmrl3JT33ftwtxR36cKtA5dQO3D3iMgpwYkc7n3YG+9cXN6JGSMiJgC+ZPZ469T+qYryj1E93Z9qjdkZ/NRV0rOwc3QptL/TxOXR9vxgne97pmDL8o00tNjsCClfMXNuTKA0OPLRrJl9Zq5cEigNj3yxwvyJKbfEJUm+mFU+hMaEJMpHAwDgbhVIBXmzC1j5GkqyuFLK7L13kvBtjy2xIEnPR9t2aG03Tx7ROhw/uKJ1uXuu0hKnqkZLU3WkhSj//Uakhbqq0XrhZ4KWONm/pHWxO3lE63C8ZZvWVlNsntZcxN57S+mm28bKVpGOvlzCwNXCkQryJicA+IfuqfCRAABAXmqB0+CLGeUDmCsWORoP+WK5GT5l5uwo142m8+GMmX0GoPjr566Mdb/R7Ffg27b8zvntwwuh4V+hJi4Ot+f7Kl3wU2aLNk/snqh/p57sjjdFbQy+BABWUDggSAIAABARAJ0BKkAAQAA+USCLRCOiIRgKBnw4BQSzAE6ZUuN74z5APltrK89f2PSz8TDcAfsB6N37Ae5b0AP2A61X0Hv2d9MT9jPhc/a70a45ANsdN+pYO07WzmQCH2EqfClEn/EpyMgPp0Vsv8BfMaV8OvrwixxMNoW4FXr7YZfuNxlfwhfw1FXGTcAVu+NhSdULYUAA/u5uDFmTv/P9YcPA0R6VOh5Hxg//StVaXy/ev5x408afzYIXBtj12OtNVbh8SAHFjdcM7cOdbceJITbM98Bd4nk5Eu5pP1RMWjNEDQsp6mNKOwOKyRu+Tw41ZYcYJnxLDOu7/4GNjt+bhmJlfTSEMduZWyNTvmqOKURvS/TxcQ4qPl4rK3EUBG9Wd4Gyn0Wot2Cs3HxP924zCK6oP+s5El89I6fMP2BM32yyhL3RRHf8uUAUqBeSXw187b69bpF2z/Hj9Kr3AWdpEF3ROnF/GZfpsErgivFeHux2zNb3OzGcktcHnt9fNBhbJx0eRT4YhX7106UuqYH1krxftN38JBPV3EA8ekyQC9SbiL4Okr5oRm7wPK7hsmXfyX+YKvv86BQKEcFkHtM2WQ8ZJfNllOpPjfkXwmqV16gCrDTiVJv/3Z84Y8sHi1rxqBUR+rVqXBFZZ9tGH//gil3IuyDbgEE2RXb5zDzZreU9hg4f1mUKYHGAUPCRfHbQ1iajFDGI0e3Zmmk7QDbu/aLuIpneXkm0Q+/Ytxa0+PZQ14IUlJSfm4KSSHd/gZHyfi5bgLU59yKEAAAA", "version": "1.1.0"});

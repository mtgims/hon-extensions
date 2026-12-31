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
// MangaLect: /api/buscar_mangas/ (search and filters), /api/generos/, /info/<name>/ with every
// chapter and /lectura/<name>/<number>/.

const MANGALECT_REVISION = 1;

/** @param {{ file: string, id: string, name: string, site: string, languages: string[], about: string, icon?: string, rev?: number }} c @returns {Hon.Extension<number>} */
function mangalect(c) {
  const SITE = c.site;
  const BARE = SITE.replace(/^https?:\/\//, '');
  const REF = { Referer: SITE + '/' };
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
  const seriesUrl = (/** @type {string} */ id) => SITE + '/info/' + id + '/';
  const COVERS = 'https://images.mangalect.org/file/leermangaesp/';

  /** Its genres; several are there twice, written differently. @returns {Promise<Array<{ id: number, name: string }>>} */
  async function genres() {
    /** @type {Array<{ id: number, name: string }> | null} */
    const kept = await host.cache.get('genres');
    if (kept) return kept;
    const list = (await (await get(SITE + '/api/generos/')).json()).map((/** @type {any} */ g) => ({ id: g.id, name: tagName(g.nombre) }));
    await host.cache.set('genres', list, 86400);
    return list;
  }

  return {
    manifest: {
      id: c.id,
      name: c.name,
      version: '1.' + MANGALECT_REVISION + '.' + (c.rev || 0),
      support: 'https://github.com/mtgims/hon-extensions',
      api: 1,
      description: c.about + ' from ' + BARE,
      icon: c.icon,
      site: SITE + '/',
      languages: c.languages,
      hosts: [BARE],
      rateLimits: [{ host: BARE, requests: 2, seconds: 1 }],
      links: [{ match: '^https?://(?:www\\.)?mangalect\\.org/(?:info|lectura)/([^/?#]+)', id: '$1' }],
      feeds: [
        { key: 'latest', label: 'Latest updates' },
        { key: 'new', label: 'Recently added' },
      ],
      filters: [
        { key: 'type', type: 'select', label: 'Type', default: '', options: options([['', 'Any'], ['manga', 'Manga'], ['manhwa', 'Manhwa'], ['manhua', 'Manhua']]) },
      ],
      capabilities: ['suggest'],
    },

    async search(q, cursor) {
      const page = cursor || 1;
      if (q.feed === 'latest') {
        /** @type {Map<string, Hon.Item>} */
        const seen = new Map();
        for (const a of await (await get(SITE + '/')).select('a[href*="/lectura/"], a[href*="/info/"]', { href: '@href', title: 'h3', ...imgFields('img') })) {
          const id = /\/(?:lectura|info)\/([^/?#]+)/.exec(String(a.href || ''))?.[1];
          const cover = bestImage(a, SITE + '/');
          if (id && clean(a.title) && cover && !seen.has(id)) seen.set(id, { id, title: clean(a.title), url: seriesUrl(id), kind: 'series', thumb: { url: cover, headers: REF } });
        }
        return { items: [...seen.values()], next: null };
      }
      /** @type {Record<string, string | number>} */
      const p = { page, page_size: 20 };
      if (q.text.trim()) p.query = q.text.trim();
      if (q.filters.type) p.tipo = String(q.filters.type);
      const ids = [];
      for (const t of q.include) {
        const g = /^(?:genre:|tag:|[^:]*$)/.test(t) && (await genres()).find((x) => x.name === tagName(t.slice(t.indexOf(':') + 1)));
        if (!g) throw host.error('site', c.name + ' has no genre "' + t + '".');
        ids.push(g.id);
      }
      if (ids.length) p.generos = ids.join(',');
      const r = await (await get(SITE + '/api/buscar_mangas/', p)).json();
      const items = (r.resultados || []).map((/** @type {any} */ s) => (/** @type {Hon.Item} */ ({
        id: s.slug, title: clean(s.titulo), url: seriesUrl(s.slug), kind: 'series', thumb: s.portada ? { url: resolveUrl(s.portada, COVERS), headers: REF } : undefined,
        tags: [...new Set((s.generos || []).map((/** @type {string} */ g) => 'genre:' + tagName(g)))],
      })));
      return { items, next: items.length && page < (r.total_pages || 1) ? page + 1 : null };
    },

    async item(id) {
      const url = seriesUrl(id);
      const r = await get(url);
      const [d] = await r.select('html', { title: '#manga-info h1', state: '#info-block', about: '#synopsis-text', cover: 'meta[property="og:image"]@content' });
      const title = clean(d?.title);
      if (!title) throw gone();
      const tags = (await r.select('#info-generos a, #info-generos span')).map((a) => 'genre:' + tagName(a.text || '')).filter((t) => t !== 'genre:');
      if (clean(d.state)) tags.push('status:' + tagName(d.state || ''));
      const cover = (await r.select('header img', { src: '@src' })).map((i) => i.src).find((u) => /portadas\//.test(String(u))) || d.cover;
      /** @type {Hon.Chapter[]} */
      const chapters = [];
      for (const a of await r.select('a[data-chapter]', { href: '@href', number: '@data-chapter', text: '' })) {
        const ch = /\/lectura\/[^/]+\/([^/?#]+)/.exec(String(a.href || ''))?.[1];
        const number = Number(a.number);
        if (!ch || chapters.some((x) => x.id === ch)) continue;
        const date = /[A-Za-z]{3,}\.? \d{1,2}, \d{4}|\d{1,2} de [a-z]+ de \d{4}/.exec(clean(a.text))?.[0];
        chapters.push({ id: ch, title: 'Capítulo ' + (Number.isFinite(number) ? number : a.number), number: Number.isFinite(number) ? number : undefined, posted: parseDate(date), language: 'es' });
      }
      chapters.reverse();
      readingOrder(chapters);
      return {
        id, title, url, kind: 'series', chapters,
        thumb: cover ? { url: resolveUrl(cover, url), headers: REF } : undefined,
        tags: [...new Set(tags)],
        description: clean(d.about) || undefined,
      };
    },

    async pages(req) {
      if (!req.chapter) throw host.error('site', 'Pick a chapter of this series.');
      const url = SITE + '/lectura/' + req.id + '/' + req.chapter + '/';
      const urls = (await (await get(url)).select('img', imgFields(''))).map((i) => bestImage(i, url, 5000)).filter((u) => !!u && /\/mangas\//.test(u));
      if (!urls.length) throw host.error('site', c.name + ' has no pages for this chapter.');
      return [...new Set(urls)].map((u) => ({ url: /** @type {string} */ (u), headers: REF }));
    },

    async suggest(text) {
      const t = tagName(text);
      return [...new Set((await genres()).map((g) => g.name))].filter((g) => g.includes(t)).slice(0, 20).map((g) => ({ tag: 'genre:' + g }));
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

var extension = mangalect({"file": "mangalect", "id": "org.mangalect", "name": "MangaLect", "site": "https://mangalect.org", "languages": ["es"], "about": "Manga, manhwa and manhua in Spanish", "icon": "data:image/webp;base64,UklGRkQGAABXRUJQVlA4WAoAAAAQAAAAPwAAPwAAQUxQSKsBAAABkAQAjCFJGc/atm17z7Zt27Zt27Zt27btu54b5Hyp7G9fETEBkI9dZhFZpnH7Lh2bV06yk+cBu4ID9919q0NE/YdHJydV9GRmU3vTR/x36WhHT0aKotu+4P/rT9ez5GLf5yXSfp0XwMNzvh7JD6Zw8F5rRIFnMsW5rECxp+NEmY/VC8KtXoJqfEbRpqFKIQEnUPyzQiJkfU0McFeLZi2btWrR2o3C7wpyNEnfpG+6bwudKFpKLP580B8IbTcg3/s5QBl1n8/7xnKScjo2+iEaIO2GXPXLnYFUPoXNxWCgVS5nc9aTah2byz5Uq9lc9CZSzGVzwoNINpjNdgciqG/kMlNLlf6eib4NUBf/zORJOpVsBDLdYUXlfJyJoQ1Ql3jN5Gwglaw/8pTaALXTHsTvz43itjmRZb43nO9U4ICwhwWAvMfBpj4A2dcFvW2iIJMlucPvZR8K+dRNCeLL3RDwtrMGOOYcJrtdTwU8fSe+JpHWJANbdbG1b/7r86F6tsDZvPCUM1/+QXdjcU074K70Ldx17uZ9hw9sXzKwfIg55E2FSq1Wq5QyyM8OAFZQOCByBAAAEBgAnQEqQABAAD5RJo9FI6IhFA38rDgFBLGAO+KYI6re4NkAuqrzQN6k9kDykruP+5c+H5V9ntxizHfXf7j+UumHfzD+vflVwTGPP83+UvMZ3Hf+d4wbwr2APxd/rfuq+kz+I/7/+J863z//2fcH/j/9H/1n5wd4X9sfYu/ZFfmE8W49vLXeV/LwQD9zH9R9T1y4XhodNqssSNuvO1DL+cocL10tLEf+3PLuf0XZRDCwgKbtH+9FuUEUutdlml2NfE0vNjwCU2N4AP7+0CNf/veU2+wUu+FQgldLEaYZMUyuNwi+g47exfJoNctKDv44UH/if623dCkMiPy2YY9QStJvo8OHdDNMCCXbOBKcnv8V75vC4jLZfQDflNiNORzoImvST6RRinh25eS9Pp+gZQv+LLN/+4HNk18lGlOY+gveSj0995iOWuyfIuehWMAecx5/j9DvJnOwDI8E98//XKmQw0IxYv6rnGtmeEXk4f+HhV767LRMZ4OYWWpI1nOpHhw7VGWHSKwOr3fRyUWT8RsAEH3+FmxXhZDNaKVQfSvvvkc0fYDD4QwZEAELRmGpbH1hdZG0cy7wrDBxnL8tOzMQnSmMfwEGPkXQw1Vm1uDLK2pj5g2+3Zf6eaR6QP3rCQvNlcU5qiS4MMkALJ3auQPZcyLFpX6NOU3g4toetsdEHleCNgxc7gCVsS4dJnTK9DgzHieDieUScsrRQm9+tiMOEREjlO50VvUawup3bnnCxYSTVa1u658n8Qd65pwf83yiS/Ev/9i7fb/GNZ8hL5DxRBnap2X1uhq7zBUkh1n3aHEl0G78piYWp0J87gjMPG8XB0sW3qHkw39984kCMT9gyZ51jmNQQlHgtbEmfU+Foy/RzlUIPj099Ce4IRf/x2GEMcGMfK6QHsBE9oX3Ac+dcBGG9pKgktORjbL5tShuu3Zo0D+f7ffJHEA3iht/LLizOF5/9HBas1SqZrr6qOmWfp/KolJXKYH71GWH6dm/PnLaEX4zPUdEvQXtGsj0yk13ImLPnxP7Eu14xweeknPnKvB9ngZ42dq3wBQ6OTeps6F//s6T7r6+43mgW7xk5DvmuVMJUZncTZloY/BTR9/KDlTiTzrqucG7xU+KRTd6u8F3IBg3T10ssa+yFxZLfRoOYkSJgF79SuN9ktnOHibpDyqS3PxssmkpEl766fNfsqmRq6Mu2gCvoLIzN8/tT3b9oikevyrktRzVWP0OP/zsFHtuTLXTbLhpA4dymVlknxbLJ9Gtf/SznXMXjFk59yZR/rcBtKUuIsR/5O/aK0ehHnslcqaw83/WNCfBL3/xqAZ5v0IX4NcxQTcdZfB/kXZ3sdg1uQlUbOvLQoBS7Lj30PzsD0EnTjidM/QDxBlGU21/eehoR1YGaHdOlBY0U73/nrP6LhCEa1ef/coESGQr9agq3q1TaxzhtOCGdWzCvqyRWUbcifUHyk/4Dn/qtspg5osLR8/pz99Yslh2aP18BOSPbwMIz9fCG/5XMAAAAA==", "version": "1.1.0"});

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
// Dynasty Scans (dynasty-scans.com): its pages answer as JSON with .json added, except the search
// and the home page, whose HTML has the newest chapters' thumbnails.

// Raised when this file changes in a way users should get: every site's version is
// 1.<DYNASTY_REVISION>.<its own rev>.
const DYNASTY_REVISION = 0;

/** Its kinds of page that hold chapters, by the name search gives them. @type {Record<string, string>} */
const DYNASTY_KINDS = { Series: 'series', Anthology: 'anthologies', Issue: 'issues' };
/** @type {Record<string, string>} */
const DYNASTY_TAGS = { General: 'tag', Author: 'author', Pairing: 'pairing', Doujin: 'parody', Scanlator: 'group', Status: 'status', Series: 'series', Anthology: 'series', Issue: 'series' };

/**
 * @typedef {object} DynastySite
 * @property {string} file
 * @property {string} id
 * @property {string} name
 * @property {string} site  https://host, no trailing slash
 * @property {string[]} languages
 * @property {number} [rev]
 * @property {string} [icon]  a file in icons/, built in by tool/themes.py
 * @property {string} [about]
 */

/** @param {DynastySite} c @returns {Hon.Extension<number>} */
function dynasty(c) {
  const SITE = c.site.replace(/\/+$/, '');
  const BARE = SITE.replace(/^https?:\/\//, '').replace(/^www\./, '');
  const REF = { Referer: SITE + '/' };
  const gone = () => host.error('notFound', 'Not on ' + c.name + ' (removed, or a wrong link).');

  /** @param {string} path @param {ExtensionHost.FetchOptions['query']} [q] */
  async function get(path, q) {
    const r = await host.fetch(SITE + path, { query: q, headers: REF });
    if (r.status === 404) throw gone();
    if (r.status === 429) throw host.error('limit', c.name + ' asks to slow down. Try again in a minute.');
    if (!r.ok) throw host.error('site', c.name + ' answered ' + r.status + '.');
    return r;
  }

  /** @param {string | null | undefined} src */
  const picture = (src) => (src ? { url: resolveUrl(src, SITE + '/'), headers: REF } : undefined);
  /** An id is a path, like series/bloom_into_you or chapters/subarus_great_rehab_strategy. @param {string} id */
  const pathOf = (id) => '/' + id.split('/').map(encodeURIComponent).join('/');
  /** @param {Array<{ type: string, name: string }>} [list] */
  const tagsOf = (list) => (list || []).filter((t) => DYNASTY_TAGS[t.type] && t.name !== '???').map((t) => DYNASTY_TAGS[t.type] + ':' + tagName(t.name));

  /** The site's tag with this name, which search asks for by number. @param {string} text @returns {Promise<Array<{ id: number, name: string, type: string }>>} */
  async function suggested(text) {
    const r = await host.fetch(SITE + '/tags/suggest', { method: 'POST', form: { query: text }, headers: REF });
    if (!r.ok) throw host.error('site', c.name + ' answered ' + r.status + '.');
    return r.json();
  }

  /** @param {string} t */
  async function tagId(t) {
    const at = t.indexOf(':'), ns = at < 0 ? '' : t.slice(0, at), name = tagName(at < 0 ? t : t.slice(at + 1));
    const types = { genre: 'tag', artist: 'author', scanlator: 'group', doujin: 'parody' };
    const want = types[/** @type {keyof typeof types} */ (ns)] || ns;
    const g = (await suggested(name)).find((x) => tagName(x.name) === name && (!want || DYNASTY_TAGS[x.type] === want));
    if (!g) throw host.error('site', c.name + ' has no tag "' + t + '".');
    return g.id;
  }

  /** The newest chapters, as the series they belong to or on their own. @param {number} page @returns {Promise<Hon.Page<number>>} */
  async function newest(page) {
    const [html, added] = await Promise.all([get('/', { page }), get('/chapters/added.json', { page })]);
    /** @type {Map<string, string>} */
    const thumbs = new Map();
    for (const x of await html.select('a.chapter[href^="/chapters/"]', { href: '@href', src: 'img@src' })) if (x.src) thumbs.set(String(x.href).slice('/chapters/'.length), x.src);
    const d = await added.json();
    /** @type {Map<string, Hon.Item>} */
    const items = new Map();
    for (const ch of d.chapters || []) {
      const parent = (ch.tags || []).find((/** @type {any} */ t) => DYNASTY_KINDS[t.type]);
      const id = parent ? DYNASTY_KINDS[parent.type] + '/' + parent.permalink : 'chapters/' + ch.permalink;
      if (items.has(id)) continue;
      items.set(id, {
        id, title: clean(parent ? parent.name : ch.title), url: SITE + pathOf(id), kind: parent ? 'series' : 'gallery', thumb: picture(thumbs.get(ch.permalink)), tags: tagsOf(ch.tags),
      });
    }
    return { items: [...items.values()], next: page < d.total_pages ? page + 1 : null };
  }

  return {
    manifest: {
      id: c.id,
      name: c.name,
      version: '1.' + DYNASTY_REVISION + '.' + (c.rev || 0),
      support: 'https://github.com/mtgims/hon-extensions',
      api: 1,
      description: (c.about || 'Yuri manga and doujinshi') + ' from ' + BARE,
      icon: c.icon,
      site: SITE + '/',
      languages: c.languages,
      hosts: [BARE],
      rateLimits: [{ host: BARE, requests: 2, seconds: 1 }],
      links: [{ match: '^https?://(?:www\\.)?' + BARE.replace(/\./g, '\\.') + '/((?:series|anthologies|issues|chapters)/[^/?#.]+)', id: '$1' }],
      sorts: [
        { key: 'created_at', label: 'Recently added' },
        { key: 'released_on', label: 'Release date' },
        { key: 'name', label: 'Name' },
        { key: 'best', label: 'Best match' },
      ],
      feeds: [
        { key: 'latest', label: 'New chapters' },
        { key: 'series', label: 'Series, A to Z' },
        { key: 'anthologies', label: 'Anthologies, A to Z' },
      ],
      filters: [
        {
          key: 'kinds', type: 'multiselect', label: 'Look for', help: 'None: all of them', default: [],
          options: [['Series', 'Series'], ['Chapter', 'Chapters and one-shots'], ['Anthology', 'Anthologies'], ['Issue', 'Magazine issues']].map(([value, label]) => ({ value, label })),
        },
      ],
      capabilities: ['suggest'],
    },

    async search(q, cursor) {
      const page = cursor || 1;
      const text = q.text.trim();
      const kinds = /** @type {string[]} */ (Array.isArray(q.filters.kinds) ? q.filters.kinds : []);
      if (q.feed === 'latest' || (!q.feed && !text && !q.include.length && !q.exclude.length && !kinds.length && !q.sort)) return newest(page);
      /** @type {Hon.Item[]} */
      const items = [];
      if (q.feed) {
        const r = await get('/' + q.feed, { view: 'cover', page });
        for (const x of await r.select('ul.cover-list a.thumbnail', { href: '@href', title: '.caption', src: 'img@src' })) {
          const id = String(x.href || '').slice(1);
          items.push({ id, title: clean(x.title), url: SITE + '/' + id, kind: 'series', thumb: /cover_missing/i.test(String(x.src)) ? undefined : picture(x.src) });
        }
        return { items, next: items.length && (await r.select('.pagination a[rel="next"]')).length ? page + 1 : null };
      }
      /** @type {number[]} */
      const wanted = [];
      /** @type {number[]} */
      const unwanted = [];
      for (const t of q.include) wanted.push(await tagId(t));
      for (const t of q.exclude) unwanted.push(await tagId(t));
      const r = await get('/search', {
        q: text, 'classes[]': kinds.length ? kinds : ['Series', 'Chapter', 'Anthology', 'Issue'], 'with[]': wanted, 'without[]': unwanted,
        sort: q.sort === 'best' ? '' : q.sort || (text ? '' : 'created_at'), page,
      });
      for (const x of await r.select('dl.chapter-list > dd', { href: 'a.name@href', title: 'a.name' })) {
        const id = String(x.href || '').slice(1);
        if (id) items.push({ id, title: clean(x.title), url: SITE + '/' + id, kind: id.startsWith('chapters/') ? 'gallery' : 'series' });
      }
      return { items, next: items.length && (await r.select('.pagination a[rel="next"]')).length ? page + 1 : null };
    },

    async item(id) {
      const d = await (await get(pathOf(id) + '.json')).json();
      if (id.startsWith('chapters/')) {
        return {
          id, title: clean(d.long_title || d.title), url: SITE + pathOf(id), kind: 'gallery', thumb: picture(d.pages?.[0]?.url), pages: (d.pages || []).length, tags: tagsOf(d.tags),
          posted: d.released_on || undefined,
        };
      }
      const names = (d.aliases || []).map(clean).filter(Boolean);
      /** @type {Hon.Chapter[]} */
      const chapters = [];
      let volume = '';
      for (const x of d.taggings || []) {
        if (x.header) volume = clean(x.header);
        if (!x.permalink) continue;
        const groups = (x.tags || []).filter((/** @type {any} */ t) => t.type === 'Scanlator').map((/** @type {any} */ t) => clean(t.name));
        chapters.push({
          id: x.permalink, title: (/^volume \d/i.test(volume) ? volume.replace(/^volume/i, 'Vol.') + ' ' : '') + clean(x.title), number: chapterNumber(clean(x.title)),
          posted: x.released_on || undefined, language: c.languages[0], groups: groups.length ? groups : undefined,
        });
      }
      return {
        id, title: clean(d.name), altTitle: names[0], altTitles: names.length ? names : undefined, url: SITE + pathOf(id), kind: 'series',
        thumb: picture(d.cover), cover: picture(d.cover?.replace('/medium/', '/original/')), tags: tagsOf(d.tags), description: textOf(d.description) || undefined, chapters,
      };
    },

    async pages(req) {
      const path = req.id.startsWith('chapters/') ? pathOf(req.id) : req.chapter ? pathOf('chapters/' + req.chapter) : '';
      if (!path) throw host.error('site', 'Pick a chapter of this series.');
      const urls = ((await (await get(path + '.json')).json()).pages || []).map((/** @type {any} */ p) => picture(p.url)).filter(Boolean);
      if (!urls.length) throw host.error('site', c.name + ' has no pages for this chapter.');
      return urls;
    },

    async suggest(text) {
      if (text.trim().length < 2) return [];
      return (await suggested(text.trim())).filter((t) => DYNASTY_TAGS[t.type]).slice(0, 20).map((t) => ({ tag: DYNASTY_TAGS[t.type] + ':' + tagName(t.name) }));
    },

    tests: {
      async 'the newest chapters have pictures, and one opens with pages'() {
        const r = await this.search(query({ feed: 'latest' }), null);
        if (r.items.length < 5) throw new Error('only ' + r.items.length + ' listed');
        const item = await this.item(r.items[0].id);
        const ch = item.chapters?.[item.chapters.length - 1];
        if (!(await /** @type {any} */ (this).pages({ id: item.id, chapter: ch?.id ?? null })).length) throw new Error('no pages');
      },
    },
  };
}

var extension = dynasty({"file": "dynastyscans", "id": "com.dynastyscans", "name": "Dynasty Scans", "site": "https://dynasty-scans.com", "languages": ["en"], "icon": "data:image/webp;base64,UklGRrYCAABXRUJQVlA4IKoCAADwDQCdASogACAAPkUYiUQioaEb9AAoBES2AE6ZQj/AVbrd4HAA2224P3kb0AOlOswTbjiC4ufLZ/Z9orgXQvp0P9H6Wv+H5XPnj/j+4X+r3+07AHoUfroVozUH0j8PHgx2dXphmfl9SRSbe7Bxh+ix+6FD/E/7iwAA/v7IeGZeFHofNexXffR8VzbXdqJr5lrgc215CL98dWLzLH2b3wj9PXk87mZY6t4h+/56e0DI0jzj9JxXp57J/gSMw54e1X97ksIvVD0glf5/cVpktNm/faX9aPBuHSlEiooZedY+X/dFYv8CofKJLtOtI9HHsBHsM/yDeo/YChumZ66x2L3W3k/7qt+yB+wm+GxPUDGObqP8C8ytfqy1N63Zp0K5i3mM7fWSaVUheFH2fD5fc57NeHAWof9WAHe/IJ1KdirnaiFilvFbaqfjbS++QIH5cb/E+8xIPFdf/pe1JLD/J49kTTmqzjef0BgyZvwo+d3x/To4BZWQXnfMvHASRhA703eRDs7nl+B/zWnfkmGuFXtNO4zYqRzlvlf08/r3LJRdPZS/x9+tgdwfhq4im6lm3/8/ynltLoXsY39H//g9bjpLkdXhIMdqGnq2kl9Aysax34RuMJmk16HiT05cYoz/jTtP/VM4rJKK1apYn9KFFP4kWo21PUwRoB1vYxQCbEkW9KxM5w1amjx+x90v/vXv679SkERXNW+IqFi5DbIilYhRUmQhL7+UVyqs1V7IqP6uae6bEf/I8VGzKcQ1l7SbWwib4BDb11DRXMmba73go8bz/j+bL726/cou9jJLITFQYlsq/xMjbSY/S9+M18SJBA0lE6OJ9RADqefLR3I4u665yJH23Em/HULyKar48Nnk3j/zROyr3Kxeg9eRMNkxuW5kV8incQ78AAAA", "version": "1.0.0"});

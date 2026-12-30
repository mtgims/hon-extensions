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
// VyvyManga (mangavyvy.net), from its HTML pages. A chapter's link leads to its reader on another
// host and is encrypted anew each time, so a chapter is known by its place on the series page.

// Raised when this file changes in a way users should get: every site's version is
// 1.<VYVYMANGA_REVISION>.<its own rev>.
const VYVYMANGA_REVISION = 0;

// Where its chapter links lead.
const VYVYMANGA_READER = 'aovheroes.com';

/** As its search form sends them: name, number, slug. */
const VYVYMANGA_GENRES = [
  'Action-1-action', 'Adventure-2-adventure', 'Bara-116-bara', 'Boys Love-213-boys_love', 'Comedy-15-comedy', 'Cooking-63-cooking', 'Crime-81-crime',
  'Demons-3-demons', 'Doujinshi-55-doujinshi', 'Drama-4-drama', 'Ecchi-27-ecchi', 'Erotica-146-erotica', 'Fantasy-7-fantasy',
  'Full color-82-full_color', 'Game-33-game', 'Gender Bender-39-gender_bender', 'Girls Love-254-girls_love', 'Harem-38-harem',
  'Historical-12-historical', 'Horror-5-horror', 'Isekai-69-isekai', 'Josei-35-josei', 'Long strip-76-long_strip', 'Magic-34-magic',
  'Manga-127-manga', 'Manhua-62-manhua', 'Manhwa-61-manhwa', 'Martial Arts-37-martial_arts', 'Mature-60-mature', 'Mecha-36-mecha',
  'Medical-66-medical', 'Military-8-military', 'Monsters-84-monsters', 'Music-32-music', 'Mystery-11-mystery', 'Office-126-office',
  'Omegaverse-154-omegaverse', 'One Shot-67-one_shot', 'Psychological-9-psychological', 'Reincarnation-74-reincarnation', 'Romance-25-romance',
  'School life-59-school_life', 'Sci-fi-148-scifi', 'Seinen-10-seinen', 'Shoujo-28-shoujo', 'Shoujo Ai-40-shoujo_ai', 'Shounen-13-shounen',
  'Shounen Ai-44-shounen_ai', 'Slice of Life-19-slice_of_life', 'Smut-65-smut', 'Sports-22-sports', 'Super Power-17-super_power',
  'Supernatural-6-supernatural', 'Survival-85-survival', 'Thriller-31-thriller', 'Tragedy-68-tragedy', 'Underworld-294-underworld',
  'Villainess-119-villainess', 'Webtoons-141-webtoons', 'Yaoi-51-yaoi', 'Yuri-54-yuri',
];

/** @param {string[][]} pairs */
const vyvymangaOptions = (pairs) => pairs.map(([value, label]) => ({ value, label }));

/**
 * @typedef {object} VyvyMangaSite
 * @property {string} file
 * @property {string} id
 * @property {string} name
 * @property {string} site  https://host, no trailing slash
 * @property {string[]} languages
 * @property {number} [rev]
 * @property {string} [icon]  a file in icons/, built in by tool/themes.py
 * @property {string} [about]
 */

/** @param {VyvyMangaSite} c @returns {Hon.Extension<number>} */
function vyvymanga(c) {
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
  /** @param {string} g */
  const nameOf = (g) => tagName(g.replace(/-\d+-[^-]*$/, ''));

  /** @param {ExtensionHost.Response} r oldest first @returns {Promise<Array<{ chapter: Hon.Chapter, href: string }>>} */
  async function chaptersOf(r) {
    const out = [];
    /** @type {Map<string, number>} */
    const used = new Map();
    const rows = await r.select('a.list-chapter', { href: '@href', at: '@id', name: '.v2-ch-name', time: '.v2-ch-date' });
    for (const x of rows.reverse()) {
      if (!x.href) continue;
      const name = clean(x.name).replace(/\s+:/g, ':');
      const at = /^chapter-(\d+(?:\.\d+)?)$/.exec(String(x.at || ''))?.[1];
      const base = at || slugify(name) || 'chapter';
      const n = (used.get(base) || 0) + 1;
      used.set(base, n);
      out.push({
        href: String(x.href),
        chapter: { id: n > 1 ? base + '~' + n : base, title: name, number: at ? Number(at) : chapterNumber(name), posted: parseDate(x.time), language: c.languages[0] },
      });
    }
    return out;
  }

  return {
    manifest: {
      id: c.id,
      name: c.name,
      version: '1.' + VYVYMANGA_REVISION + '.' + (c.rev || 0),
      support: 'https://github.com/mtgims/hon-extensions',
      api: 1,
      description: (c.about || 'Manga, manhwa and manhua') + ' from ' + BARE,
      icon: c.icon,
      site: SITE + '/',
      languages: c.languages,
      hosts: [BARE, VYVYMANGA_READER],
      rateLimits: [{ host: BARE, requests: 2, seconds: 1 }],
      links: [{ match: '^https?://(?:www\\.)?' + BARE.replace(/\./g, '\\.') + '/manga/([^/?#]+)', id: '$1' }],
      sorts: [
        { key: 'updated_at', label: 'Latest update' },
        { key: 'viewed', label: 'Most viewed' },
        { key: 'scored', label: 'Rating' },
        { key: 'created_at', label: 'Recently added' },
      ],
      feeds: [
        { key: 'latest', label: 'Latest updates' },
        { key: 'viewed', label: 'Most viewed' },
        { key: 'created_at', label: 'Recently added' },
      ],
      filters: [
        { key: 'status', type: 'select', label: 'Status', default: '', options: vyvymangaOptions([['', 'Any'], ['0', 'Ongoing'], ['1', 'Completed']]) },
        { key: 'match', type: 'select', label: 'Name', default: '0', options: vyvymangaOptions([['0', 'Contains'], ['1', 'Begins with'], ['2', 'Ends with']]) },
        { key: 'about', type: 'toggle', label: 'Search descriptions too', default: false },
        { key: 'empty', type: 'toggle', label: 'Titles without chapters too', default: false },
        { key: 'ascending', type: 'toggle', label: 'Reverse order', default: false },
      ],
      capabilities: ['suggest'],
    },

    async search(q, cursor) {
      const page = cursor || 1;
      const f = q.filters;
      /** @type {Record<string, string | number | string[]>} */
      const p = { q: q.text.trim(), sort: q.feed === 'latest' ? 'updated_at' : q.sort || q.feed || 'updated_at', page };
      if (!q.feed) {
        /** @type {string[]} */
        const genre = [];
        /** @type {string[]} */
        const without = [];
        for (const [list, out] of /** @type {Array<[string[], string[]]>} */ ([[q.include, genre], [q.exclude, without]])) {
          for (const t of list) {
            const at = t.indexOf(':'), ns = at < 0 ? 'genre' : t.slice(0, at), name = tagName(at < 0 ? t : t.slice(at + 1));
            const g = ns === 'genre' || ns === 'tag' ? VYVYMANGA_GENRES.find((x) => nameOf(x) === name) : undefined;
            if (g) out.push(g);
            else if (ns === 'author' && out === genre && !p.author) p.author = name;
            else throw host.error('site', c.name + ' can’t search for "' + (out === without ? '-' : '') + t + '" here.');
          }
        }
        if (genre.length) p['genre[]'] = genre;
        if (without.length) p['exclude_genre[]'] = without;
        if (f.status) p.completed = String(f.status);
        if (f.match && f.match !== '0') p.search_po = String(f.match);
        if (f.about) p.check_search_desc = 1;
        if (f.empty) p.has_chapter = 0;
        if (f.ascending) p.sort_type = 'asc';
      }
      const r = await get('/search', p);
      /** @type {Hon.Item[]} */
      const items = [];
      for (const x of await r.select('article.comic-card', { href: 'a@href', title: 'h3', src: 'img@src', data: 'img@data-src' })) {
        const id = /\/manga\/([^/?#]+)/.exec(String(x.href || ''))?.[1];
        if (id) items.push({ id, title: clean(x.title), url: SITE + '/manga/' + id, kind: 'series', thumb: picture(x.data || x.src) });
      }
      const more = (await r.select('a.page-link[href*="page="]', { href: '@href' })).some((a) => Number(/[?&]page=(\d+)/.exec(String(a.href))?.[1]) > page);
      return { items, next: items.length && more ? page + 1 : null };
    },

    async item(id) {
      const r = await get('/manga/' + encodeURIComponent(id));
      const [d] = await r.select('html', { title: 'h1.title', alt: 'h1.title + p', about: '.summary .content' });
      const title = clean(d?.title);
      if (!title) throw gone();
      const cover = (await r.select('img[src*="/web/cover/"][fetchpriority="high"]', { src: '@src' }))[0]?.src;
      const alt = clean(d?.alt);
      const names = alt.split(alt.includes(';') ? /\s*;\s*/ : /\s*,\s*/).map(clean).filter((n) => n && n !== title);
      const tags = [];
      for (const a of await r.select('dl a[href*="/genre/"]')) tags.push('genre:' + tagName(a.text));
      const labels = (await r.select('dl dt')).map((x) => tagName(x.text || ''));
      for (const [ns, label] of [['author', 'authors'], ['artist', 'artists']]) {
        const at = labels.indexOf(label) + 1;
        if (at) for (const a of await r.select('dl dd:nth-of-type(' + at + ') a')) tags.push(ns + ':' + tagName(a.text || ''));
      }
      const status = clean((await r.select('.v2-hero-head span.tw\\:rounded-full'))[0]?.text);
      if (status) tags.push('status:' + tagName(status));
      const chapters = (await chaptersOf(r)).map((x) => x.chapter);
      return {
        id, title, altTitle: names[0], altTitles: names.length ? names : undefined, thumb: picture(cover), url: SITE + '/manga/' + id, kind: 'series',
        tags: [...new Set(tags)], description: clean(d?.about) || undefined, chapters,
      };
    },

    async pages(req) {
      if (!req.chapter) throw host.error('site', 'Pick a chapter of this series.');
      const list = await chaptersOf(await get('/manga/' + encodeURIComponent(req.id)));
      const href = list.find((x) => x.chapter.id === req.chapter)?.href;
      if (!href) throw host.error('notFound', c.name + ' no longer has this chapter.');
      // The link itself goes on to one of several other hosts; this path has the same pages here.
      const r = await host.fetch(href.replace('/rds/br/', '/rds/'), { headers: REF });
      if (!r.ok) throw host.error('site', c.name + '’s reader answered ' + r.status + '.');
      const urls = (await r.select('img.lozad[data-src]', { src: '@data-src' })).map((i) => String(i.src || '')).filter(Boolean);
      if (!urls.length) throw host.error('site', c.name + ' has no pages for this chapter.');
      return urls;
    },

    async suggest(text) {
      const t = tagName(text);
      return VYVYMANGA_GENRES.map(nameOf).filter((n) => n.includes(t)).map((n) => ({ tag: 'genre:' + n }));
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

var extension = vyvymanga({"file": "vyvymanga", "id": "net.mangavyvy", "name": "VyvyManga", "site": "https://mangavyvy.net", "languages": ["en"], "icon": "data:image/webp;base64,UklGRvQEAABXRUJQVlA4WAoAAAAQAAAAOwAAOwAAQUxQSJgCAAABkC1Jtmlbfa5t27Zt27Zt27Zt27Zt49i2zxkPa60x5lxfEBETAGOTk/f+vFpdAtpLDtt0+tLxZS2Tgv2bTI/qKb/Lkyyjd2VmpAs1o7saOnwn4UirPGTdRFVDR5LPsWjMmKEm+01SWsFsLWOmkmGkeHNRk5eMsQqSXiXVL3sYihNzkKyoFyn/OtQwlNNb1JA0Pupo2MvpKOlFOp91NXzhtBAMIq3OUwDkSOA04PUgvR6zADQiblVWa9LstxBIN5JVmVOBdAevAEqvYVVnZPbTFrEOaH6K1YTxiLR7zgYGPGa1s9pC+tcWBiZ9YfWz6ET63wHAYhfWZLOc4foSSxjW+LBWmV0l/b1h3BTAOmIyjYROXgp2wnQj75EhVYDAe6C/7C3MV3mxHA2ZowQFVpA4vojFAkdWQg4A2WJ5NcqQvBssx39kUT0A44jdF86ybbDu+4A3AUjlzVqKOSR+BWbTE7y9wAriXkKOOFFCCU7JVbyvwD3OL2A/ifuBm3Y4j8piPqcsKpD4JPgNBTNRmTEYuCzyTivIlch7Dny0OAHUInFfSH/wqBDmmrmmAq6ILkJ8VDABpcyaAQ1JGp9fNknwBnhtWA/ghmgR5HUEVAsLiOgXgCokdYJKT8F2lCSiBgBOigYoOSwIT49btBxASZK+hdJuAlqAnsHJAawRtVKTMUIQmhG5AaQPljyB4tMCWgvjVJI2U9VWQrUN3yU3ofyPxDE50J2kzdQtldCXpHgtuQX1RUTkeJGkDTTgkEh+FzoraGuuBRc03YHeKppaacIBLU+gu6iW1tqwSMNr2NBRXWc7VFb2AbZsrGqkPVBHTUQWm6B0gIpZsG3qZ7KdsPMYyRrYO93GWIZzfdg+Re+zvwMjAn4cbADNVlA4IDYCAABQDQCdASo8ADwAPk0ejUQioaGYCQd8KATEsQBm9uAczFyeQ251e2T3Cm8AegB0rv+fYMi0GWZpAmfkRbh4KOTmRS3EKb+iEUsYaKIb0vsa3duAQM4fRBGR8oiJ8Pb/iHMyV34ig7GqYTWXPaxgTCmhlTlwAP6NN5V26ePmVi1HVR51UML9SXZOsSsyvk3rtlXq6pP/+8DxyRGcx/8Vv/3A7xoM/wv7KBteBXigbbFpd5z2QDSL1zxhmHSRpf2HN0yIvLTBu8HZurrvjOecvNv5WeMduT7bZ1WEXngq383MJ37ROni3Q57CDh0ja6Ya3eBaD2fM+BCzr8HHeJPuOtsP7jy3DNwGZBxGX//K5nTWSsE2cHDXH/0dmEasplC4g70eDU7diAXGaETlhVbymI8iGXjCvZPp8upnXIJkThtHjSntfWEfpt6/nN4RIZIv7hsrj0cwsZGAnvkSWjNV+p3F7QrnNZ6MBuzFZB6fDgfhANfTu4dskcUT3PcepEw6KpLYpwQ/Sw/8dv/6Yo1RfTMSRE3jTiCeEFcW8gU58yL7VUaMb5yYCCPrD2PBmEsdsE3V1ZzX/tOQFZdt6CPm8Q+BpYvQQiu+1AhuvW2GTluwVxNOQ+2+kss4I2iYM2dA1zT/ClhACOMrs3RcviyTLr+HeoikV/7SjB9SoftT/9Arv/k2//WB0m+KqXOawThtxHEMqQITCT7Uw4Tg/wpXWblXU79Bj3hh31N7Mp0tqEkqOyg0wAAAAA==", "version": "1.0.0"});

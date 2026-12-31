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
// SubManhwa: /capitulos (latest updates, one page), /api/series-search?q= (titles), /serie/<name>,
// /serie/<name>/<number>. Its library page answers only browsers.

const SUBMANHWA_REVISION = 1;

/** @param {{ file: string, id: string, name: string, site: string, languages: string[], about: string, icon?: string, rev?: number }} c @returns {Hon.Extension<number>} */
function submanhwa(c) {
  const SITE = c.site;
  const BARE = SITE.replace(/^https?:\/\//, '');
  const REF = { Referer: SITE + '/' };
  const gone = () => host.error('notFound', 'Not on ' + c.name + ' (removed, or a wrong link).');

  /** @param {string} url @param {ExtensionHost.FetchOptions['query']} [query] */
  async function get(url, query) {
    const r = await host.fetch(url, { query, headers: REF });
    if (r.status === 404) throw gone();
    if (r.status === 429) throw host.error('limit', c.name + ' asks to slow down. Try again in a minute.');
    if (!r.ok) throw host.error('site', c.name + ' answered ' + r.status + '.');
    return r;
  }
  const seriesUrl = (/** @type {string} */ id) => SITE + '/serie/' + id;
  const idOf = (/** @type {unknown} */ url) => /\/serie\/([^/?#]+)/.exec(String(url || ''))?.[1];

  /** @param {string} id @param {unknown} title @param {string | null | undefined} cover @returns {Hon.Item} */
  const card = (id, title, cover) => ({ id, title: clean(title), url: seriesUrl(id), kind: 'series', thumb: cover ? { url: resolveUrl(cover, SITE + '/'), headers: REF } : undefined });

  return {
    manifest: {
      id: c.id,
      name: c.name,
      version: '1.' + SUBMANHWA_REVISION + '.' + (c.rev || 0),
      support: 'https://github.com/mtgims/hon-extensions',
      api: 1,
      description: c.about + ' from ' + BARE,
      icon: c.icon,
      site: SITE + '/',
      languages: c.languages,
      hosts: [BARE],
      rateLimits: [{ host: BARE, requests: 2, seconds: 1 }],
      links: [{ match: '^https?://(?:www\\.)?submanhwa\\.com/serie/([^/?#]+)', id: '$1' }],
      feeds: [{ key: 'latest', label: 'Latest updates' }],
    },

    async search(q) {
      if (q.include.length) throw host.error('site', c.name + ' can’t be searched by genre.');
      const text = q.text.trim();
      /** @type {Map<string, Hon.Item>} */
      const seen = new Map();
      if (text) {
        const found = await (await get(SITE + '/api/series-search', { q: text })).json();
        for (const s of found.items || []) {
          const id = idOf(s.url);
          if (id) seen.set(id, card(id, s.name, s.cover));
        }
      } else {
        for (const row of await (await get(SITE + '/capitulos')).select('.lc-card', { href: '.lc-cv@href', title: '.lc-nm', cover: '.lc-cv img@src' })) {
          const id = idOf(row.href);
          if (id && !seen.has(id)) seen.set(id, card(id, row.title, row.cover));
        }
      }
      return { items: [...seen.values()], next: null };
    },

    async item(id) {
      const r = await get(seriesUrl(id));
      const [d] = await r.select('html', { title: '.sr-info h1', alt: '.sr-alt', cover: 'img.sr-cover@src', state: '.sr-badge:not(.type)', type: '.sr-badge.type', about: '.sr-summary p' });
      if (!clean(d?.title)) throw gone();
      const tags = [];
      for (const a of await r.select('.sr-cat, .sr-tag')) tags.push('genre:' + tagName(a.text || ''));
      for (const a of await r.select('.sr-meta a[href*="author="]')) tags.push('author:' + tagName(a.text || ''));
      if (clean(d.type)) tags.push('type:' + tagName(d.type || ''));
      if (clean(d.state)) tags.push('status:' + tagName(d.state || ''));
      const altTitles = clean(d.alt).split(/\s+\/\s+/).filter((x) => x && x !== clean(d.title));
      /** @type {Hon.Chapter[]} */
      const chapters = [];
      /** @param {string} html */
      const read = (html) => {
        for (const row of html.split(/class="lc-row[ "]/).slice(1)) {
          const ch = /\/serie\/[^/"]+\/([^/?#"]+)"/.exec(row)?.[1];
          const number = Number(/data-num="([^"]+)"/.exec(row)?.[1] || NaN);
          const name = textOf(/class="lc-t"[^>]*>([\s\S]*?)<\/a>/.exec(row)?.[1] || '');
          const time = textOf(/class="lc-d"[^>]*>([\s\S]*?)<\/div>/.exec(row)?.[1] || '');
          if (ch) chapters.push({ id: ch, title: name, number: Number.isFinite(number) ? number : undefined, posted: parseDate(/\d{1,2} [a-z]{3,}\.? \d{4}|hace .*/i.exec(time)?.[0], 'dmy'), language: 'es' });
        }
      };
      // The page holds only the newest chapters of a long list; the address in its script has them all.
      const list = /"url":"(https:[^"]+lista-capitulos[^"]+)"/.exec((await r.text()).replace(/\\\//g, '/'))?.[1];
      let more = !!list;
      while (list && more) {
        const block = await (await get(list, { orden: 'desc', offset: chapters.length, limit: 200, vol: 0, dl: 0, up: 0 })).json();
        const before = chapters.length;
        read(String(block.html || ''));
        more = !!block.mas && chapters.length > before;
      }
      if (!chapters.length) read(await r.text());
      chapters.reverse();
      readingOrder(chapters);
      return {
        ...card(id, d.title, d.cover),
        altTitle: altTitles[0],
        altTitles: altTitles.length ? altTitles : undefined,
        tags: [...new Set(tags)],
        description: clean(d.about) || undefined,
        chapters,
      };
    },

    async pages(req) {
      if (!req.chapter) throw host.error('site', 'Pick a chapter of this series.');
      const r = await get(seriesUrl(req.id) + '/' + req.chapter);
      const list = /var pages = (\[.*?\]);/s.exec(await r.text())?.[1];
      const urls = /** @type {Array<{ page_image: string }>} */ (JSON.parse(list || '[]')).map((p) => p.page_image).filter(Boolean);
      if (!urls.length) throw host.error('site', c.name + ' has no pages for this chapter.');
      return urls.map((u) => ({ url: resolveUrl(u, SITE + '/'), headers: REF }));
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

var extension = submanhwa({"file": "submanhwa", "id": "com.submanhwa", "name": "SubManhwa", "site": "https://submanhwa.com", "languages": ["es"], "about": "Manhwa and manga in Spanish", "icon": "data:image/webp;base64,UklGRgQFAABXRUJQVlA4IPgEAADQFgCdASpAAEAAPkUaikQioaEb/K4AKAREtQBOmYJgo96/ED2Iq3+nH6A5q85fZXO3213mA6EPm5dRx6AHS2fuP6R1Y15f/eMoZuO1F+yv9JYFy4PrtsFBm/Rx9SqKCKpjoexePtZJKfquedLSOqEaZSD9kib+VuRWM6KlZnC9WokfG9qv6312mEl0C2rCYsM767ftetC44f4wDxA1FvnCbzGkdlN9m1xqSLqM0xv9X09s4ZCr/7EbiEZNTpcVRAD+932RrwefviL0XTCj03cgOHXQQgEpVQeL8S//PofGZ3hM7lxj//s472yV7eN/Z8Kbl3i/94PV9dN/sT7NkkzmfHWb4Zv7KNylZdD6zvhZArk1X0ORqkcmgk+ZyFs/oqZmN4CN7VwUashr6T4r+5TtZwwwA34/SAB+7H9K7Uxfo0LvJua/vZ97ByvjBG8EUmOSwg6R7s49lUm6Z7M5eLQQ1xaVROJVCA/nhncXZ4yg2y22fmWhqZ0LcXEGmVLvc/SikMyaNUjDWUL0/gwPwhlsO/DbLiVjP6wnd/y4pKxGV8aFcrgL5lubGKAIjBlvG0/0/uV7EaU2YOxov6u21qNnVgnvqmD8T4JvM1XxyEv/5bEHKGQTR+N+Kd/jURPiFNdi8h6oJ6SmK0QURUS7Cf0XSOwBakTVH0tdPQz/Ljb+93V/HM5BBNIOHw135534m9s+MVGwrRbq5zAenip72V/xnNZwc3kK16RTOIAayfpIyjnKx+1E1aVkacyz0ZRZrVhg0+Add+vCZ/HUJpHprYHH6fPtGxZteh0MRZ0QeJh9jsC5zFEmOVQbmxPu4+9jbNzc6/OYnQ9PUr6gXZtDisYEhLldeWqUeXfk/3hY5rMjpTG50d6n6cHUkjOhntg/TMw5/Tc1q/VvfaGAXOgz217Mqt4wR/KE8l2Chz3HBu7U//nv94dX2hnsRJLAN1x4E/Ji7VSRBh4BoIvxjzPfsKUICYLFOBdbuHFsCEXwbXi3bw2tR1sQPXGMh5HmgoSD2p5yJtrm5+r5kcmhaJ29Crec57imIVHdtbRd8mhfmG9HMe15XaUZ4oyyUvmMFiWoLBeec4saNCM+vPT+lwe68Yx5ENcZtQNmCkREfwAO3ys5vqZ071gchsnN4G5RBvkSVudA+DCt6pSHJB4F7AhcVL06Funut3h8P6fDCP+vEr66RIqjkdHE7ILj1d5/vGMvZJX4mJz6Ig8MHvXoIpNsDRBfnMapJHaac3UNvvWRu0Qe7VZY6nJ+nuBuKvzgGeaALiJaLEGzx0w5aAFd4QA7IHsDRCXfYvX+i+q9YBeAAW9/JO64lgPxtqB9LrPH2TjCm5Pfxf/Gqe7/kZFOBzd164QJTLBSR0qRND/dCojrbYQptvo2c1Y5G5znTWmClB/PPDwY3B+KhbQSmUJcN4FYJbD2hvfEjBuOGyhzgOYTT7hwij8BR7UWAsgKiwRXrL/kZ4g5cXjmmgKGumk2/Ob6NqqWjSI4HC/zfVfoRZWFn/5x/z06anWyHBmbGvP9rAyrqALhsXMc2wIwsXKKWiJ9vp3dLWwnbzkqH8EMat5B9kNfSbGGpS9yHwJGGw3SQn73JeNU99Y6TCZK7UWBEe/QJtoXocuTVrXsYtDYC4rBp24iqklmXCDBLtPDasbixgmclWsGn2l2TKmd6rIn74WA/0zNdGEtRXuIAAA=", "version": "1.1.0"});

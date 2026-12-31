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
// YupManga (www.yupmanga.com): lists, genres and tags as pages, chapters at
// /ajax/load_chapters.php. A chapter opens with the answer to a question that the site's script
// reads from the styles of its own series page, and sometimes only after an ad page's countdown.
// How a chapter is opened: from Keiyoushi's Yupmanga extension
// (https://github.com/keiyoushi/extensions-source, Apache License 2.0).

const YUPMANGA_REVISION = 1;

/** @param {{ file: string, id: string, name: string, site: string, languages: string[], about: string, icon?: string, rev?: number }} c @returns {Hon.Extension<number>} */
function yupmanga(c) {
  const SITE = c.site;
  const BARE = SITE.replace(/^https?:\/\/(?:www\.)?/, '');
  const gone = () => host.error('notFound', 'Not on ' + c.name + ' (removed, or a wrong link).');
  const seriesUrl = (/** @type {string} */ id) => SITE + '/series.php?id=' + id;
  const AJAX = { 'X-Requested-With': 'XMLHttpRequest' };

  /** @param {ExtensionHost.Response} r */
  function checked(r) {
    if (r.ok) return r;
    if (r.status === 404) throw gone();
    if (r.status === 429) throw host.error('limit', c.name + ' asks to slow down. Try again in a few minutes.');
    throw host.error('site', c.name + ' answered ' + r.status + '.');
  }
  /** @param {string} path @param {ExtensionHost.FetchOptions['query']} [q] @param {Record<string, string>} [headers] */
  const get = async (path, q, headers) => checked(await host.fetch(SITE + path, { query: q, headers: { Referer: SITE + '/', ...headers } }));

  /** @param {ExtensionHost.Response} r @returns {Promise<Hon.Item[]>} */
  async function cards(r) {
    /** @type {Map<string, Hon.Item>} */
    const seen = new Map();
    for (const x of await r.select('div.comic-card', { href: 'a@href', title: 'h3', src: 'img@src' })) {
      const id = /[?&]id=([^&#]+)/.exec(String(x.href || ''))?.[1];
      if (id && !seen.has(id)) seen.set(id, { id, title: clean(x.title), url: seriesUrl(id), kind: 'series', thumb: x.src ? { url: resolveUrl(x.src, SITE + '/') } : undefined });
    }
    return [...seen.values()];
  }

  /** What the challenge answers on the series page, opened without its scripts and pictures.
   * @param {string} url @param {string} html @param {string} challenge */
  async function answerTo(url, html, challenge) {
    const page = html.replace(/<script\b[^>]*>[\s\S]*?<\/script>/gi, '').replace(/<(?:img|iframe|link)\b[^>]*>/gi, '');
    const answer = await host.browser.run({
      url, html: page, timeout: 20000,
      expression: `(() => {
        if (document.readyState !== 'complete') return null;
        if (!window.honAnswer) {
          const a = window.honAnswer = { value: null };
          const failed = () => { a.value = { failed: true }; };
          try {
            Promise.resolve(new Function(${JSON.stringify(challenge)})()).then((v) => { a.value = { answer: String(v) }; }, failed);
          } catch (e) { failed(); }
        }
        return window.honAnswer.value;
      })()`,
    });
    const said = /** @type {{ answer?: string } | null} */ (answer);
    if (!said?.answer) throw host.error('site', c.name + "'s check of the page didn't work. Try again.");
    return said.answer;
  }

  /** Waits out the ad page's countdown and says so, as that page does. @param {string} html @param {string} at */
  async function passAd(html, at) {
    const ticket = /adTicket\s*=\s*(\{[^}]*\})/.exec(html)?.[1];
    if (!ticket) throw host.error('site', c.name + ' put a page before this chapter that Hon cannot pass.');
    const { chapter, nonce } = JSON.parse(ticket);
    await host.sleep(Number(/let\s+countdown\s*=\s*(\d+)/.exec(html)?.[1] || 8) * 1000);
    for (let i = 0; i < 3; i++) {
      const r = await host.fetch(SITE + '/ajax/complete_ad_interstitial.php', { method: 'POST', headers: { ...AJAX, Referer: at }, form: { identifier: 'chapter_entrance', chapter: String(chapter), nonce: String(nonce) } });
      // 409: the site's own clock hasn't reached the end yet.
      if (r.status !== 409) return;
      await host.sleep(1500);
    }
  }

  return {
    manifest: {
      id: c.id,
      name: c.name,
      version: '1.' + YUPMANGA_REVISION + '.' + (c.rev || 0),
      support: 'https://github.com/mtgims/hon-extensions',
      api: 1,
      description: c.about + ' from ' + BARE,
      icon: c.icon,
      site: SITE + '/',
      languages: c.languages,
      hosts: [BARE],
      rateLimits: [{ host: BARE, requests: 1, seconds: 1 }],
      links: [{ match: '^https?://(?:www\\.)?yupmanga\\.com/series\\.php\\?(?:[^#]*&)?id=([^&#]+)', id: '$1' }],
      feeds: [{ key: 'latest', label: 'Latest updates' }, { key: 'popular', label: 'Most read' }],
      filters: [{ key: 'type', type: 'select', label: 'Type', default: '', options: [{ value: '', label: 'Any' }, { value: 'MANGA', label: 'Manga' }, { value: 'MANHWA', label: 'Manhwa' }, { value: 'NOVELA', label: 'Novel' }] }],
    },

    async search(q, cursor) {
      const page = cursor || 1;
      const text = q.text.trim();
      const type = String(q.filters.type || '');
      if (q.include.length && (text || type || q.include.length > 1)) throw host.error('site', c.name + ' searches by one genre or tag, or by name.');
      let path = '/';
      /** @type {Record<string, string | number>} */
      const p = { page };
      if (q.include.length) {
        const [, ns, name] = /^(?:([a-z]+):)?(.*)$/.exec(q.include[0]) || [];
        if (ns && ns !== 'genre' && ns !== 'tag') throw host.error('site', c.name + ' searches by genre, tag or name, not by ' + ns + '.');
        path = (ns === 'tag' ? '/tag/' : '/genero/') + encodeURIComponent(name);
      } else if (text) {
        if (text.length < 3) throw host.error('site', c.name + ' needs three letters or more.');
        path = '/search.php';
        p.q = text;
        if (type) p.type = type;
      } else if (q.feed === 'popular' || type) {
        if (type === 'NOVELA') throw host.error('site', c.name + ' lists novels only for a name.');
        path = '/top';
        delete p.page;
        if (type) p.filter_type = type;
      }
      const r = await get(path, p);
      const items = await cards(r);
      const next = '&page=' + (page + 1);
      const more = (await r.select('div.flex a[href]', { href: '@href' })).some((a) => ('&' + String(a.href).split('?')[1] + '&').includes(next + '&'));
      return { items, next: more && items.length ? page + 1 : null };
    },

    async item(id) {
      const r = await get('/series.php', { id });
      const [d] = await r.select('main > div.container', { title: 'h1', about: 'p#synopsisText', state: 'span:has(> i[title="Estado"])', author: 'i[title="Autor"] + span' });
      if (!d?.title) throw gone();
      const title = clean(d.title);
      const tags = [];
      for (const t of await r.select('#genres-tags-container a[href]', { href: '@href', name: '' })) tags.push((String(t.href).startsWith('/tag/') ? 'tag:' : 'genre:') + tagName(t.name || ''));
      if ((await r.select('#genres-tags-container i.fa-exclamation-triangle')).length) tags.push('genre:+18');
      const author = clean(d.author);
      if (author && author !== 'Desconocido') tags.push('author:' + tagName(author));
      if (clean(d.state)) tags.push('status:' + tagName(d.state || ''));
      const [cover] = await r.select('meta[property="og:image"]', { src: '@content' });
      /** @type {Hon.Chapter[]} */
      const chapters = [];
      for (let page = 1, last = 1; page <= last; page++) {
        const list = await (await get('/ajax/load_chapters.php', { series_id: id, page, order: 'newest_first' }, AJAX)).json();
        last = Number(list.totalPages) || 1;
        // Its own ids change with every visit; the number is what stays.
        for (const x of await host.select(String(list.html || ''), 'div.comic-card', { key: 'a[data-chapter-key]@data-chapter-key', pages: 'a@data-pages', title: 'h3' })) {
          if (x.key) chapters.push({ id: String(x.key), title: clean(x.title), number: Number(x.key), pages: Number(x.pages) || undefined, language: 'es' });
        }
      }
      chapters.reverse();
      return { id, title, url: seriesUrl(id), kind: 'series', chapters, thumb: cover?.src ? { url: resolveUrl(cover.src, SITE + '/') } : undefined, tags: [...new Set(tags)], description: clean(d.about) || undefined };
    },

    async pages(req) {
      if (!req.chapter) throw host.error('site', 'Pick a chapter of this series.');
      const url = seriesUrl(req.id);
      const headers = { ...AJAX, Referer: url };
      const form = { chapter_key: req.chapter, s: req.id };
      const html = await (await get('/series.php', { id: req.id })).text();
      const asked = await checked(await host.fetch(SITE + '/ajax/get_challenge.php', { method: 'POST', headers, form })).json();
      if (!asked.success || !asked.challenge_js || !asked.challenge_id) throw host.error('site', c.name + " didn't open this chapter. Refresh its chapters.");
      const answer = await answerTo(url, html, String(asked.challenge_js));
      const opened = await host.fetch(SITE + '/ajax/open_chapter.php', { method: 'POST', headers, form: { ...form, challenge_id: String(asked.challenge_id), answer } });
      const access = await opened.json().catch(() => ({}));
      if (opened.status === 429 || access.error === 'quota_exceeded') throw host.error('limit', c.name + ' lets visitors open only so many chapters' + (access.message ? ': ' + clean(access.message) : '.'));
      if (!access.success || !access.token || !access.chapter_id) throw host.error('site', c.name + " didn't open this chapter" + (access.error ? ' (' + clean(access.error) + ').' : '.'));

      const reader = { chapter: String(access.chapter_id), token: String(access.token), page: 1 };
      let r = await get('/reader_v2.php', reader, { Referer: url });
      if (r.url.includes('/box-modal.php')) {
        await passAd(await r.text(), r.url);
        r = await get('/reader_v2.php', reader, { Referer: r.url });
      }
      const total = Number(/totalPages:\s*(\d+)/.exec(await r.text())?.[1]);
      if (!total) throw host.error('site', c.name + ' has no pages for this chapter.');
      return Array.from({ length: total }, (_, i) => ({
        url: SITE + '/image-proxy-v2.php?chapter=' + encodeURIComponent(reader.chapter) + '&page=' + (i + 1) + '&token=' + encodeURIComponent(reader.token) + '&context=reader',
        headers: { Referer: r.url },
      }));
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

var extension = yupmanga({"file": "yupmanga", "id": "com.yupmanga", "name": "YupManga", "site": "https://www.yupmanga.com", "languages": ["es"], "about": "Manga and manhwa in Spanish", "icon": "data:image/webp;base64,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", "version": "1.1.0"});

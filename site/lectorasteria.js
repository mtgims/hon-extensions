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
// Sites on MoonlightTL's engine: every series from /api/comics, a series and its chapters from
// /api/showProject/<slug>, pages on the chapter page. Each site is a line in
// moonlighttl.sites.json. Built with what Keiyoushi's MoonlightTL theme for Mihon
// (lib-multisrc/moonlighttl) learned about these sites.

// Raised when this file changes in a way users should get: every site's version is
// 1.<MOONLIGHT_REVISION>.<its own rev>.
const MOONLIGHT_REVISION = 2;

/**
 * @typedef {object} MoonlightSite
 * @property {string} file
 * @property {string} id
 * @property {string} name
 * @property {string} site  https://host, no trailing slash
 * @property {string[]} languages
 * @property {number} [rev]
 * @property {string} [icon]  a file in icons/, built in by tool/themes.py
 * @property {string} [about]
 * @property {string[]} [moreHosts]  where its pictures are
 */

/** @param {MoonlightSite} c @returns {Hon.Extension<number>} */
function moonlighttl(c) {
  const SITE = c.site.replace(/\/+$/, '');
  const BARE = SITE.replace(/^https?:\/\//, '').replace(/^www\./, '');
  const PER_PAGE = 30;
  const REF = { Referer: SITE + '/' };
  const XHR = { ...REF, Accept: 'application/json', 'X-Requested-With': 'XMLHttpRequest' };
  const seriesUrl = (/** @type {string} */ id) => SITE + '/ver/' + id;
  const STATUS = /** @type {Record<string, string>} */ ({ 1: 'ongoing', 2: 'completed', 3: 'hiatus', 4: 'dropped' });

  /** @param {string} path */
  async function api(path) {
    const r = await host.fetch(SITE + '/api/' + path, { headers: XHR });
    if (r.status === 404) throw host.error('notFound', 'Not on ' + c.name + ' (removed, or a wrong link).');
    if (r.status === 429) throw host.error('limit', c.name + ' asks to slow down. Try again in a minute.');
    if (!r.ok) throw host.error('site', c.name + ' answered ' + r.status + '.');
    return (await r.json()).response;
  }

  /** @returns {Promise<any[]>} */
  async function comics() {
    /** @type {any} */
    const kept = await host.cache.get('all');
    if (kept) return kept;
    const list = ((await api('comics')) || []).filter((/** @type {any} */ s) => s.slug && s.type !== 'novela').map((/** @type {any} */ s) => ({
      slug: String(s.slug), name: clean(s.name), alt: clean(s.alternativeName), cover: String(s.urlImg || ''),
      status: Number(s.state_id) || 0, views: Number(s.trending?.visitas) || 0, monthly: Number(s.trending?.mensual) || 0,
      updated: String(s.actualizacionCap || ''), created: String(s.created_at || ''),
    }));
    await host.cache.set('all', list, 600);
    return list;
  }

  /** @param {any} s @returns {Hon.Item} */
  const card = (s) => ({ id: s.slug, title: s.name, url: seriesUrl(s.slug), kind: 'series', thumb: s.cover ? { url: s.cover, headers: REF } : undefined });

  /** Pictures go through an image proxy (wsrv.nl/?url=…): read the original. @param {string} u */
  function original(u) {
    const m = /^https?:\/\/(?:[a-z0-9-]+\.)*wsrv\.nl\/\?(?:.*&)?url=([^&]+)/.exec(u);
    if (!m) return u;
    const inner = decodeURIComponent(m[1]);
    return /^https?:\/\//.test(inner) ? inner : 'https://' + inner;
  }

  const rev = c.rev || 0;

  return {
    manifest: {
      id: c.id,
      name: c.name,
      version: '1.' + MOONLIGHT_REVISION + '.' + rev,
      support: 'https://github.com/mtgims/hon-extensions',
      api: 1,
      description: (c.about || 'Manhwa and manhua in Spanish') + ' from ' + BARE,
      icon: c.icon,
      site: SITE + '/',
      languages: c.languages,
      hosts: [BARE, 'media.' + BARE, 'wsrv.nl', ...(c.moreHosts || [])],
      rateLimits: [{ host: BARE, requests: 2, seconds: 1 }],
      links: [{ match: '^https?://(?:www\\.)?' + BARE.replace(/\./g, '\\.') + '/ver/([^/?#]+)', id: '$1' }],
      sorts: [
        { key: 'updated', label: 'Latest update' },
        { key: 'monthly', label: 'Popular this month' },
        { key: 'views', label: 'Most viewed' },
        { key: 'created', label: 'Newest' },
        { key: 'name', label: 'A–Z' },
      ],
      feeds: [
        { key: 'latest', label: 'Latest updates' },
        { key: 'popular', label: 'Popular' },
      ],
      filters: [
        {
          key: 'status', type: 'select', label: 'Status', default: '',
          options: [['', 'Any'], ['1', 'Ongoing'], ['2', 'Completed'], ['3', 'Hiatus'], ['4', 'Dropped']].map(([value, label]) => ({ value, label })),
        },
      ],
    },

    async search(q, cursor) {
      const page = cursor || 1;
      if (q.include.length) throw host.error('site', c.name + ' searches by title only.');
      const text = plain(q.text.trim());
      const status = Number(q.filters.status) || 0;
      const sort = q.feed === 'popular' ? 'monthly' : q.feed === 'latest' ? 'updated' : q.sort || 'updated';
      const words = text.split(/\s+/).filter(Boolean);
      /** @param {string} t */
      const has = (t) => { const p = plain(t); return words.every((w) => p.includes(w)); };
      const found = (await comics()).filter((s) => (has(s.name) || has(s.alt)) && (!status || s.status === status));
      if (sort === 'name') found.sort((a, b) => a.name.localeCompare(b.name));
      else if (sort === 'views' || sort === 'monthly') found.sort((a, b) => b[sort] - a[sort]);
      else found.sort((a, b) => String(b[sort]).localeCompare(String(a[sort])));
      const items = found.slice((page - 1) * PER_PAGE, page * PER_PAGE).map(card);
      return { items, next: page * PER_PAGE < found.length ? page + 1 : null, total: found.length };
    },

    async item(id) {
      const s = await api('showProject/' + encodeURIComponent(id));
      if (!s?.slug) throw host.error('notFound', 'Not on ' + c.name + ' (removed, or a wrong link).');
      if (s.type === 'novela') throw host.error('site', 'This is a novel: Hon reads pictures only.');
      const tags = [];
      for (const g of s.genders || []) if (g.gender?.name) tags.push('genre:' + tagName(g.gender.name));
      for (const a of s.autors || []) if (a.autor?.name) tags.push('author:' + tagName(a.autor.name));
      for (const a of s.artists || []) if (a.artist?.name) tags.push('artist:' + tagName(a.artist.name));
      if (STATUS[s.state_id]) tags.push('status:' + STATUS[s.state_id]);
      const now = Date.now();
      /** @type {Hon.Chapter[]} */
      const chapters = (s.lastChapters || []).map((/** @type {any} */ ch) => {
        const n = Number(ch.num);
        const name = 'Capítulo ' + String(ch.num).replace(/\.0+$/, '') + (ch.name ? ' - ' + clean(ch.name) : '');
        const locked = Number(ch.price_coins) > 0 || (ch.release_at && Date.parse(ch.release_at) > now);
        return {
          id: String(ch.slug),
          title: locked ? 'Locked: ' + name : name,
          number: Number.isFinite(n) ? n : undefined,
          posted: ch.created_at ? String(ch.created_at).slice(0, 10) : undefined,
          language: c.languages[0],
        };
      });
      chapters.sort((a, b) => (a.number ?? 0) - (b.number ?? 0));
      const alt = clean(s.alternativeName);
      return {
        id,
        title: clean(s.name),
        altTitle: alt ? alt.split(/\s*,\s*/)[0] : undefined,
        altTitles: alt ? alt.split(/\s*,\s*/).filter(Boolean) : undefined,
        thumb: s.urlImg ? { url: String(s.urlImg), headers: REF } : undefined,
        url: seriesUrl(id),
        kind: 'series',
        tags: [...new Set(tags)],
        description: [clean(s.sinopsis), alt ? 'Also known as: ' + alt : ''].filter(Boolean).join('\n\n') || undefined,
        chapters,
      };
    },

    async pages(req) {
      if (!req.chapter) throw host.error('site', 'Pick a chapter of this series.');
      const url = seriesUrl(req.id) + '/' + req.chapter;
      let r = await host.fetch(url, { headers: REF });
      if (r.status === 404) throw host.error('notFound', 'This chapter is no longer on ' + c.name + '.');
      if (!r.ok) throw host.error('site', c.name + ' answered ' + r.status + '.');
      // Some chapters first ask to confirm (an age or spoiler notice) with a form.
      const [form] = await r.select('form[method=post], form[method=POST]', { action: '@action' });
      if (form?.action) {
        /** @type {Record<string, string>} */
        const fields = {};
        for (const i of await r.select('form[method=post] input, form[method=POST] input', { name: '@name', value: '@value' })) if (i.name) fields[String(i.name)] = String(i.value || '');
        r = await host.fetch(resolveUrl(String(form.action), url), { method: 'POST', form: fields, headers: { Referer: url } });
      }
      const rows = await r.select('main.contenedor.read img, main > img, main img[alt*="pagina"], main img[alt*="página"]', { src: '@src', data: '@data-src', lazy: '@data-lazy-src', cf: '@data-cfsrc' });
      const urls = [...new Set(rows.map((i) => String(i.lazy || i.data || i.cf || i.src || '')).filter((u) => /^https?:/.test(u)).map(original))];
      if (!urls.length) throw host.error('site', 'This chapter is locked on ' + c.name + ', or has no pages.');
      return urls.map((u) => ({ url: u, headers: REF }));
    },

    tests: {
      async 'the latest list has covers, and a series opens with a free chapter'() {
        const r = await this.search(query({ feed: 'latest' }), null);
        if (r.items.length < 10) throw new Error('only ' + r.items.length + ' listed');
        await opensOne(this, r.items);
      },
    },
  };
}

var extension = moonlighttl({"file": "lectorasteria", "id": "online.chifa-tong.visor", "name": "Lector Asteria", "site": "https://visor.chifa-tong.online", "languages": ["es"], "moreHosts": ["lectorasteria.com"], "version": "1.2.0"});

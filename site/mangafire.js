// @ts-check
// MangaFire (mangafire.to), through the API its own pages use. Every API address carries a
// signature its script makes; Cloudflare checks every request, and
// the site sometimes asks for its own picture captcha, which Hon shows.
// The signature is based on Keiyoushi's MangaFire extension for Mihon
// (https://github.com/keiyoushi/extensions-source, src/all/mangafire), Apache-2.0; rewritten for Hon.

const VERSION = '1.1.0';
const SITE = 'https://mangafire.to';
const LIMIT = 50;
const LANGUAGES = [['en', 'English'], ['es', 'Español'], ['es-la', 'Español (Latinoamérica)'], ['fr', 'Français'], ['ja', '日本語'], ['pt', 'Português'], ['pt-br', 'Português (Brasil)']];
const TYPES = ['manga', 'manhwa', 'manhua', 'other'];
const STATUSES = [['ongoing', 'releasing'], ['completed', 'finished'], ['hiatus', 'on_hiatus'], ['cancelled', 'discontinued'], ['upcoming', 'not_yet_released']];
const RATINGS = ['safe', 'suggestive', 'erotica', 'pornographic'];
/** The site's genre ids (demographics are among them). @type {Record<string, string>} */
const GENRES = {
  action: '1', adult: '268929', adventure: '78', 'avant garde': '3', 'boys love': '4', comedy: '5', crime: '268921', demons: '77', drama: '6',
  ecchi: '7', fantasy: '79', 'girls love': '9', gourmet: '10', harem: '11', hentai: '268930', historical: '268922', horror: '530', isekai: '13',
  iyashikei: '531', josei: '15', kids: '532', magic: '539', 'magical girls': '268923', 'mahou shoujo': '533', 'martial arts': '534', mature: '268931',
  mecha: '19', medical: '268924', military: '535', music: '21', mystery: '22', parody: '23', philosophical: '268925', psychological: '536',
  'reverse harem': '25', romance: '26', school: '73', 'sci-fi': '28', seinen: '537', shoujo: '30', shounen: '31', 'slice of life': '538', smut: '268932',
  space: '33', sports: '34', 'super power': '75', superhero: '268926', supernatural: '76', suspense: '37', thriller: '38', tragedy: '268927',
  vampire: '39', wuxia: '268928',
};
/** @type {Record<string, string>} */
const THEMES = {
  aliens: '268933', animals: '268934', cooking: '268935', crossdressing: '268936', delinquents: '268937', demons: '268938', genderswap: '268939',
  ghosts: '268940', gyaru: '268941', harem: '268942', incest: '268943', loli: '268944', mafia: '268945', magic: '268946', 'martial arts': '268947',
  military: '268948', 'monster girls': '268949', monsters: '268950', music: '268951', ninja: '268952', 'office workers': '268953', police: '268954',
  'post-apocalyptic': '268955', reincarnation: '268956', 'reverse harem': '268957', samurai: '268958', 'school life': '268959', shota: '268960',
  supernatural: '268961', survival: '268962', 'time travel': '268963', 'traditional games': '268964', vampires: '268965', 'video games': '268966',
  villainess: '268967', 'virtual reality': '268968', zombies: '268969',
};

// The signature: three rounds of a byte table, a key and a running value over the sorted
// address, then URL-safe base64.
const STAGES = [
  ['yINlmUNho8VYJT+ibTIP+9ESiULpVEtMOoD6U6lRE0R/xwXo/Xp9NrUgC4cw/Lmo33vUyjUE40kUoEWIr/fxfNNcq2s79ShQ5NhNrFnJ4hXPwOu/SuXzIbuTQKGFvfm08E9jvCfqAtoDqvQq3dVWPQFmJjgvkISBeXY3BgANR+yVnjGbcxZ47d6kLNfZPIayTq3/YGySb1KuVZodWp/WGNAO5pfMcpaK53Hhs0allBszaMaxuouOwdxbwgxIw6YunSsXjI05Yi0j9j4eHKfSXR8Ifo/Od+8iamRfCXTyvm7NGRGYdcQ0ywcK/u6RXhrbcCm4t2eCtrDgQVecJGkQ+A==',
    '0Ec58JOY3uBzJK9m3zqIOpdlF7UFiax9DmA=', 0x5a],
  ['IUFltCxD3Oc2cwCgkJffthaOg9cgPUb0LgW6H/VtfcF0kc5F25t+aWj6JH9VOhOaY0rAFdUxlDnl5BLNvwEJvQtP5qcw7vdb/K+chnbwnspSHT8mz5lqwz41TezG0hkO06FTjJZhsyNuFLDpD2ZZxQj/QIRcF90zpmQ7Byu483WsQqUE0C342HL+JXngRB6fRzxRyVTaKu83h7UYTJ0QMt6ixFh6S3F8gqkKwrGTL3jHNBsD45UnifK8+RGtishQV2K3rujLKEkiZxpr2dYcudFW4oFsDKhad3CLBvuyTqsCo4B7mL5IKQ1vXo/MOOvq1I1d8ar9X6Ttu5KF4fZgiA==',
    'AAdjb1iPY8CiDmq9H34tKTBF8a3oDQ==', 0x35],
  ['NQHlu1/wVO5EmkwQymF810qqY2xG1k2obcas4Z9mCsPEIFl9pRIjFxbJ7ybMHbBckT5Ton85E0FOeHezbh/mjlEYpmpnlXOS8dgrqeq2KfxImTh1YK9y0PeMNhzA1OQzSY9brYOJq/l2QnE/hwOeZIhPixVSKIUlDb5vLcH6RWKxkIEMuP0bDwIqQ71AJJaEaMJL7A6YtyIwoRT+L5v4aZzodN/0+3nOGsfblFjgxSfPzVDjNFeNl5P26+kEC/8AHgdrpAbt3hHz3HrRN1Y6e+JHgF7ncFWnoF0y3THL1S71WgWGCa6KtSzTCCG58n68nTyj2T3Sshk7utqCtMi/ZQ==',
    'DELOJgPsVaCcblDtTGMdHzM=', 0xba],
];
const B64 = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/';

/** @param {string} s @returns {number[]} */
function fromBase64(s) {
  /** @type {number[]} */
  const out = [];
  let bits = 0, n = 0;
  for (const c of s.replace(/=+$/, '')) {
    bits = (bits << 6) | B64.indexOf(c);
    n += 6;
    if (n >= 8) {
      n -= 8;
      out.push((bits >> n) & 255);
    }
  }
  return out;
}

/** @param {number[]} bytes */
function toBase64Url(bytes) {
  let s = '';
  for (let i = 0; i < bytes.length; i += 3) {
    const [a, b = 0, c = 0] = bytes.slice(i, i + 3);
    const v = (a << 16) | (b << 8) | c;
    const left = bytes.length - i;
    s += B64[(v >> 18) & 63] + B64[(v >> 12) & 63] + (left > 1 ? B64[(v >> 6) & 63] : '') + (left > 2 ? B64[v & 63] : '');
  }
  return s.replace(/\+/g, '-').replace(/\//g, '_');
}

/** @param {string} s @returns {number[]} */
function utf8(s) {
  /** @type {number[]} */
  const out = [];
  for (const ch of s) {
    const c = /** @type {number} */ (ch.codePointAt(0));
    if (c < 0x80) out.push(c);
    else if (c < 0x800) out.push(0xc0 | (c >> 6), 0x80 | (c & 63));
    else if (c < 0x10000) out.push(0xe0 | (c >> 12), 0x80 | ((c >> 6) & 63), 0x80 | (c & 63));
    else out.push(0xf0 | (c >> 18), 0x80 | ((c >> 12) & 63), 0x80 | ((c >> 6) & 63), 0x80 | (c & 63));
  }
  return out;
}

const tables = STAGES.map(([t, k, iv]) => /** @type {const} */ ([fromBase64(String(t)), fromBase64(String(k)), Number(iv)]));

/** @param {string} text */
function sign(text) {
  let data = utf8(text);
  for (const [table, key, iv] of tables) {
    let prev = iv;
    data = data.map((b, i) => (prev = table[(b ^ key[i % key.length] ^ prev) & 255]));
  }
  return toBase64Url(data);
}

/**
 * The query with its signature: parameters sorted by name, repeated ones numbered (a[] → a[0],
 * a[1]…), values as they are.
 * @param {string} path below /api @param {Array<[string, string | number]>} params
 */
function signedQuery(path, params) {
  const sorted = params.map(([k, v]) => /** @type {[string, string]} */ ([k, String(v)])).sort((a, b) => (a[0] < b[0] ? -1 : a[0] > b[0] ? 1 : 0));
  let last = '', i = 0;
  const text = sorted.map(([k, v]) => {
    let key = k;
    if (k.endsWith('[]')) {
      if (last !== k) i = 0;
      last = k;
      key = k.replace('[]', '[' + i++ + ']');
    }
    return key + '=' + v;
  }).join('&');
  /** @type {Record<string, string | string[]>} */
  const query = {};
  for (const [k, v] of sorted) {
    const had = query[k];
    query[k] = had === undefined ? v : [...(Array.isArray(had) ? had : [had]), v];
  }
  query.vrf = sign(path + (sorted.length ? '?' + text : ''));
  return query;
}

/** @param {string} path @param {Array<[string, string | number]>} [params] @param {boolean} [again] @returns {Promise<any>} */
async function api(path, params = [], again = false) {
  const r = await host.fetch(SITE + '/api' + path, { query: signedQuery(path, params), headers: { Accept: 'application/json', Referer: SITE + '/' } });
  if (r.ok) return r.json();
  if (r.status === 403 && !again) {
    let captcha = false;
    try {
      captcha = (await r.json()).error === 'captcha_required';
    } catch (_) {}
    if (captcha) {
      // The site's own picture captcha, for you to answer; it leaves a waf_pass cookie.
      await host.browser.check(SITE + '/', { cookies: ['waf_pass'] });
      return api(path, params, true);
    }
  }
  if (r.status === 404) throw host.error('notFound', 'Not on MangaFire (removed, or a wrong link).');
  if (r.status === 429) throw host.error('limit', 'MangaFire asks to slow down. Try again in a minute.');
  if (r.status === 403) throw host.error('site', "MangaFire refused (403). If it asked for its captcha, answer it from the extension's page.");
  throw host.error('site', 'MangaFire answered ' + r.status + '.');
}

/** The language the user picked. */
function lang() {
  const l = String(host.settings.language || 'en');
  return LANGUAGES.some(([k]) => k === l) ? l : 'en';
}

/** @param {any} m @returns {Hon.Item} */
function toItem(m) {
  /** @type {string[]} */
  const tags = [];
  if (m.type) tags.push('type:' + String(m.type).toLowerCase());
  const st = STATUSES.find(([, v]) => v === m.status);
  if (st) tags.push('status:' + st[0]);
  return {
    id: String(m.hid),
    title: String(m.title || ''),
    thumb: m.poster?.large || m.poster?.medium || m.poster?.small || undefined,
    url: SITE + '/title/' + m.hid + (m.slug ? '-' + m.slug : ''),
    kind: 'series',
    tags,
    category: m.type ? String(m.type)[0].toUpperCase() + String(m.type).slice(1) : undefined,
    posted: m.year ? m.year + '-01-01' : undefined,
  };
}

/** The ids of people known by this name. @param {string} name */
async function people(name) {
  const key = 'people:' + name;
  /** @type {string[] | null} */
  const known = await host.cache.get(key);
  if (known) return known;
  const j = await api('/tags', [['keyword', name]]);
  const all = (j.data || []).filter((/** @type {any} */ t) => t.type === 'author' || t.type === 'artist');
  const exact = all.filter((/** @type {any} */ t) => String(t.name).toLowerCase().replace(/\s*\(.*\)$/, '') === name);
  const ids = (exact.length ? exact : all.slice(0, 1)).map((/** @type {any} */ t) => String(t.id));
  await host.cache.set(key, ids, 86400);
  return ids;
}

/** @param {any} c */
const chapterLabel = (c) => {
  const n = String(c.number).replace(/\.0$/, '');
  return 'Ch. ' + n + (c.name ? ' – ' + c.name : '');
};

/** @type {Hon.Extension<number>} */
var extension = {
  manifest: {
    id: 'to.mangafire',
    name: 'MangaFire',
    version: VERSION,
    support: 'https://github.com/mtgims/hon-extensions',
    api: 1,
    description: 'Search, read and download manga, manhwa and manhua from mangafire.to, in seven languages',
    icon: 'data:image/webp;base64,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',
    site: SITE + '/',
    languages: LANGUAGES.map(([k]) => k),
    hosts: ['mangafire.to'],
    browserCheck: true,
    images: [{ host: 'mfcdn2.xyz', headers: { Referer: SITE + '/' } }],
    // Not documented; Mihon's extension keeps to two requests a second.
    rateLimits: [{ host: 'mangafire.to', path: '^/api/', requests: 2, seconds: 1 }],
    links: [
      { match: '^https?://(?:www\\.)?mangafire\\.to/title/([a-z0-9]+)(?:[-/?#]|$)', id: '$1' },
      { match: '^https?://(?:www\\.)?mangafire\\.to/(?:manga|read)/[^/?#]*\\.([a-z0-9]+)(?:[/?#]|$)', id: '$1' },
    ],
    settings: [
      { key: 'language', type: 'select', label: 'Language', default: 'en', help: 'The translations to list and read', options: LANGUAGES.map(([value, label]) => ({ value, label })) },
      {
        key: 'volumes', type: 'toggle', label: 'Volumes instead of chapters', default: false,
        help: 'For series the site has as volumes; others keep their chapters',
      },
    ],
    sorts: [
      { key: 'relevance:desc', label: 'Best match' },
      { key: 'chapter_updated_at:desc', label: 'Latest update' },
      { key: 'created_at:desc', label: 'Recently added' },
      { key: 'score:desc', label: 'Top rated' },
      { key: 'views_7d:desc', label: 'Most viewed this week' },
      { key: 'views_30d:desc', label: 'Most viewed this month' },
      { key: 'views_total:desc', label: 'Most viewed' },
      { key: 'follows_total:desc', label: 'Most followed' },
      { key: 'year:desc', label: 'Newest' },
      { key: 'title:asc', label: 'Title' },
    ],
    feeds: [
      { key: 'latest', label: 'Latest updates' },
      { key: 'week', label: 'Popular this week' },
      { key: 'month', label: 'Popular this month' },
      { key: 'new', label: 'Recently added' },
      { key: 'top', label: 'Top rated' },
    ],
    filters: [
      {
        key: 'ratings', type: 'multiselect', label: 'Content rating', default: [],
        help: 'None picked = every rating, adult titles included',
        options: RATINGS.map((r) => ({ value: r, label: r[0].toUpperCase() + r.slice(1) })),
      },
      { key: 'types', type: 'multiselect', label: 'Type', default: [], help: 'None picked = any', options: TYPES.map((t) => ({ value: t, label: t[0].toUpperCase() + t.slice(1) })) },
      { key: 'statuses', type: 'multiselect', label: 'Status', default: [], help: 'None picked = any', options: STATUSES.map(([k]) => ({ value: k, label: k[0].toUpperCase() + k.slice(1) })) },
      { key: 'matchAll', type: 'toggle', label: 'Every genre and theme', default: true, help: 'Off: titles with any of them' },
      { key: 'minChapters', type: 'number', label: 'Fewest chapters', help: 'Empty = any' },
      { key: 'yearFrom', type: 'number', label: 'Released in or after', help: 'Empty = any' },
      { key: 'yearTo', type: 'number', label: 'Released in or before', help: 'Empty = any' },
    ],
    capabilities: ['suggest'],
  },

  /** @param {Hon.Query} q @param {number | null} cursor @returns {Promise<Hon.Page<number>>} */
  async search(q, cursor) {
    const page = cursor || 1;
    const f = q.filters || {};
    /** @param {ExtensionHost.Json | undefined} v @returns {string[]} */
    const list = (v) => (Array.isArray(v) ? v.map(String) : []);
    let ratings = list(f.ratings), types = list(f.types), statuses = list(f.statuses);
    /** @type {Array<[string, string | number]>} */
    const params = [['languages[]', lang()], ['page', page], ['limit', LIMIT]];
    const text = q.text.trim();
    if (text) params.push(['keyword', text]);
    for (const [given, on] of /** @type {const} */ ([[q.include, true], [q.exclude, false]])) {
      for (const t of given) {
        const i = t.indexOf(':'), ns = i < 0 ? '' : t.slice(0, i), name = (i < 0 ? t : t.slice(i + 1)).trim().toLowerCase();
        if ((ns === 'genre' || !ns || (ns === 'theme' && !THEMES[name])) && GENRES[name]) params.push([on ? 'genres_in[]' : 'genres_ex[]', GENRES[name]]);
        else if ((ns === 'theme' || !ns) && THEMES[name] && on) params.push(['theme_ids[]', THEMES[name]]);
        else if ((ns === 'author' || ns === 'artist') && on) {
          const ids = await people(name);
          if (!ids.length) throw host.error('site', 'MangaFire knows nobody called "' + name + '".');
          for (const id of ids) params.push(['authors[]', id]);
        } else if (ns === 'type' && on) types = TYPES.filter((x) => x === name);
        else if (ns === 'status' && on) statuses = STATUSES.filter(([k]) => k === name).map(([k]) => k);
        else if (ns === 'rating' && on) ratings = RATINGS.filter((x) => x === name);
        // Leaving out a theme, an author or a status is up to the user's own rules in Hon.
        else if (on) throw host.error('site', 'MangaFire has no tag "' + t + '".');
      }
    }
    if (params.some(([k]) => k.startsWith('genres_') || k === 'theme_ids[]')) {
      const mode = f.matchAll === false ? 'or' : 'and';
      params.push(['genres_mode', mode], ['theme_mode', mode]);
    }
    for (const r of ratings) params.push(['content_rating[]', r]);
    for (const t of types) params.push(['types[]', t]);
    for (const s of statuses) {
      const v = STATUSES.find(([k]) => k === s)?.[1];
      if (v) params.push(['statuses[]', v]);
    }
    if (f.minChapters) params.push(['min_chap', Number(f.minChapters)]);
    if (f.yearFrom) params.push(['year_from', Number(f.yearFrom)]);
    if (f.yearTo) params.push(['year_to', Number(f.yearTo)]);
    const feedSort = /** @type {Record<string, string>} */ ({
      latest: 'chapter_updated_at:desc', week: 'views_7d:desc', month: 'views_30d:desc', new: 'created_at:desc', top: 'score:desc',
    })[q.feed];
    const sort = feedSort || q.sort || (text ? 'relevance:desc' : 'chapter_updated_at:desc');
    const [key, dir] = sort.split(':');
    params.push(['order[' + key + ']', dir || 'desc']);
    const j = await api('/titles', params);
    return { items: (j.items || []).map(toItem), next: j.meta?.hasNext ? page + 1 : null, total: Number(j.meta?.total) || undefined };
  },

  /** @param {string} id @returns {Promise<Hon.Item>} */
  async item(id) {
    if (!/^[a-z0-9]+$/.test(id)) throw host.error('notFound', 'Not a MangaFire series.');
    const l = lang();
    const d = (await api('/titles/' + id)).data;
    /** @type {string[]} */
    const tags = [];
    for (const g of d.genres || []) tags.push('genre:' + String(g.title).toLowerCase());
    for (const g of d.demographics || []) tags.push('genre:' + String(g.title).toLowerCase());
    for (const g of d.themes || []) tags.push('theme:' + String(g.title).toLowerCase());
    for (const a of d.authors || []) tags.push('author:' + String(a.title).toLowerCase());
    for (const a of d.artists || []) tags.push('artist:' + String(a.title).toLowerCase());
    if (d.type) tags.push('type:' + String(d.type).toLowerCase());
    const st = STATUSES.find(([, v]) => v === d.status);
    if (st) tags.push('status:' + st[0]);
    if (d.contentRating) tags.push('rating:' + String(d.contentRating).toLowerCase());

    /** @type {Hon.Chapter[]} */
    let chapters = [];
    if (host.settings.volumes && d.hasVolumes) {
      const v = await api('/titles/' + id + '/volumes');
      chapters = (v.items || []).filter((/** @type {any} */ x) => x.language === l).map((/** @type {any} */ x) => ({
        id: 'v' + x.id,
        title: 'Vol. ' + x.number + (x.name ? ' – ' + x.name : ''),
        number: Number(x.number),
        language: l,
      }));
    }
    if (!chapters.length) {
      /** @param {number} page */
      const listed = (page) => api('/titles/' + id + '/chapters', [['language', l], ['sort', 'number'], ['order', 'asc'], ['page', page], ['limit', 200]]);
      const first = await listed(1);
      /** @type {any[]} */
      let rows = first.items || [];
      for (let p = 2; p <= Number(first.meta?.lastPage || 1); p++) rows = rows.concat((await listed(p)).items || []);
      chapters = rows.map((c) => ({
        id: String(c.id),
        title: chapterLabel(c),
        number: Number.isFinite(Number(c.number)) ? Number(c.number) : undefined,
        posted: c.createdAt ? Number(c.createdAt) * 1000 : undefined,
        language: c.language || l,
        groups: c.type ? [c.type === 'official' ? 'Official' : 'Unofficial'] : [],
      }));
    }
    const alts = (d.altTitles || []).filter((/** @type {string} */ t) => t && t !== d.title);
    const synopsis = String(d.synopsisHtml || '').replace(/<br\s*\/?>/gi, '\n').replace(/<\/p>\s*<p[^>]*>/gi, '\n\n').replace(/<[^>]+>/g, '')
      .replace(/&amp;/g, '&').replace(/&quot;/g, '"').replace(/&#0?39;/g, "'").replace(/&lt;/g, '<').replace(/&gt;/g, '>').trim();
    return {
      id: String(d.hid),
      title: String(d.title || ''),
      altTitle: alts[0],
      altTitles: alts,
      thumb: d.poster?.large || d.poster?.medium || undefined,
      url: SITE + '/title/' + d.hid + (d.slug ? '-' + d.slug : ''),
      kind: 'series',
      tags: [...new Set(tags)],
      category: d.type ? String(d.type)[0].toUpperCase() + String(d.type).slice(1) : undefined,
      // Out of 10.
      rating: Number(d.ratingCount) > 0 ? Math.round(Number(d.rating) * 5) / 10 : undefined,
      posted: d.year ? d.year + '-01-01' : undefined,
      description: [synopsis, alts.length ? 'Also known as: ' + alts.join(' · ') : ''].filter(Boolean).join('\n\n') || undefined,
      chapters,
    };
  },

  /** @param {{ id: string, chapter: string | null }} req @returns {Promise<Hon.Image[]>} */
  async pages(req) {
    if (!req.chapter) throw host.error('site', 'Pick a chapter of this series.');
    const path = req.chapter.startsWith('v') ? '/volumes/' + req.chapter.slice(1) : '/chapters/' + req.chapter;
    const pages = (await api(path)).data?.pages || [];
    if (!pages.length) throw host.error('site', 'MangaFire has no pages for this chapter.');
    // The image servers (mfcdn1, mfcdn2, …) change; each wants the site as Referer.
    return pages.map((/** @type {any} */ p) => ({ url: String(p.url), headers: { Referer: SITE + '/' } }));
  },

  /** @param {string} text */
  async suggest(text) {
    const t = text.trim().toLowerCase();
    if (!t) return [];
    return [
      ...Object.keys(GENRES).map((g) => 'genre:' + g), ...Object.keys(THEMES).map((g) => 'theme:' + g), ...TYPES.map((x) => 'type:' + x),
      ...STATUSES.map(([k]) => 'status:' + k), ...RATINGS.map((r) => 'rating:' + r),
    ]
      .filter((k) => k.includes(t))
      .sort((a, b) => Number(!a.split(':')[1].startsWith(t)) - Number(!b.split(':')[1].startsWith(t)) || a.length - b.length || a.localeCompare(b))
      .slice(0, 20)
      .map((tag) => ({ tag }));
  },

  tests: {
    async 'latest updates list series with covers'() {
      /** @type {Hon.Page} */
      const r = await this.search({ text: '', include: [], exclude: [], sort: '', feed: 'latest', minPages: 0, maxPages: 0, filters: {} }, null);
      if (r.items.length < LIMIT) throw new Error('only ' + r.items.length + ' listed');
      if (!r.items.every((i) => i.thumb)) throw new Error('no covers');
    },
    async 'a series opens with chapters, and a chapter has pages'() {
      /** @type {Hon.Page} */
      const r = await this.search({ text: '', include: [], exclude: [], sort: '', feed: 'month', minPages: 0, maxPages: 0, filters: {} }, null);
      const item = await this.item(r.items[0].id);
      if (!item.chapters?.length) throw new Error('no chapters');
      const pages = await this.pages({ id: item.id, chapter: item.chapters[0].id });
      if (!pages.length || !String(pages[0].url).startsWith('https://')) throw new Error('bad pages');
    },
  },
};

// For the offline tests.
var mangafireInternals = { sign, signedQuery, toItem };

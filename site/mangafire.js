// @ts-check
// MangaFire (mangafire.to), through the API its own pages use. Every API address carries a
// signature its script makes; Cloudflare checks every request, and
// the site sometimes asks for its own picture captcha, which Hon shows.
// The signature is based on Keiyoushi's MangaFire extension for Mihon
// (https://github.com/keiyoushi/extensions-source, src/all/mangafire), Apache-2.0; rewritten for Hon.

const VERSION = '1.0.2';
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
    icon: 'data:image/png;base64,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',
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

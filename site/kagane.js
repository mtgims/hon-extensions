// @ts-check
// Kagane (kagane.moe), through the API its own pages use. Cloudflare checks every request.

const VERSION = '1.1.0';
const SITE = 'https://kagane.moe';
const API = SITE + '/api/v2';
const SIZE = 35;
const LANGUAGES = ['en', 'ja', 'ko', 'zh', 'es', 'fr', 'de', 'pt', 'pt-BR', 'ru', 'it', 'id', 'vi', 'th', 'pl', 'hi', 'ar'];
const FORMATS = ['Manga', 'Manhwa', 'Manhua', 'Comic', 'Other'];
// The site calls cancelled series "Abandoned".
const STATUSES = [['ongoing', 'Ongoing'], ['completed', 'Completed'], ['hiatus', 'Hiatus'], ['cancelled', 'Abandoned']];
const RATINGS = [['safe', 'Safe'], ['15+', 'FifteenPlus'], ['18+', 'EighteenPlus']];

/** @param {ExtensionHost.Response} r */
async function checked(r) {
  if (r.ok) return r.json();
  if (r.status === 404) throw host.error('notFound', 'Not on Kagane (removed, or a wrong link).');
  if (r.status === 429) throw host.error('limit', 'Kagane asks to slow down. Try again in a minute.');
  throw host.error('site', 'Kagane answered ' + r.status + '.');
}

/** @param {string} path @param {ExtensionHost.FetchOptions} [options] */
async function api(path, options) {
  return checked(await host.fetch(API + path, { ...options, headers: { Accept: 'application/json', Origin: SITE, Referer: SITE + '/', ...options?.headers } }));
}

/** The chapter languages the user picked. @returns {string[]} */
function languages() {
  const picked = String(host.settings.languages || 'en').split(',').map((s) => s.trim()).filter(Boolean);
  return picked.length ? picked : ['en'];
}

/** @param {unknown} id */
const cover = (id) => (id ? API + '/image/' + id : undefined);

/** Ratings and adult flags as tags. @param {any} s @param {string[]} tags */
function ratingTags(s, tags) {
  const r = RATINGS.find(([, v]) => v === s.age_rating);
  if (r) tags.push('rating:' + r[0]);
  if (s.is_pornographic) tags.push('other:pornographic');
  if (s.is_disturbing) tags.push('other:disturbing');
}

/** @param {any} s @returns {Hon.Item} */
function toItem(s) {
  /** @type {string[]} */
  const tags = [];
  if (s.format) tags.push('type:' + String(s.format).toLowerCase());
  const st = STATUSES.find(([, v]) => v === s.upload_status);
  if (st) tags.push('status:' + st[0]);
  ratingTags(s, tags);
  for (const g of s.genre_list || []) tags.push('genre:' + String(g.name).toLowerCase());
  return {
    id: String(s.series_id),
    title: String(s.title || '').trim(),
    altTitle: s.alternate_titles?.[0],
    altTitles: s.alternate_titles,
    thumb: cover(s.cover_image_id),
    url: SITE + '/series/' + (s.slug ? s.slug + '-' : '') + s.series_id,
    kind: 'series',
    tags,
    category: s.format || undefined,
    posted: s.start_year ? s.start_year + '-01-01' : undefined,
  };
}

/** Genre and tag ids by lowercase name; kept a day. @returns {Promise<{ genre: Record<string, string>, tag: Record<string, string> }>} */
async function names() {
  /** @type {{ genre: Record<string, string>, tag: Record<string, string> } | null} */
  let index = await host.cache.get('names');
  if (!index) {
    const [genres, tags] = await Promise.all([api('/genres/list'), api('/tags/list')]);
    index = { genre: {}, tag: {} };
    for (const g of genres) index.genre[String(g.genre_name).trim().toLowerCase()] = String(g.id);
    for (const t of tags) {
      const name = String(t.tag_name).replace(/^[\s,]+|[\s,]+$/g, '').toLowerCase();
      if (name && t.status !== 'Inactive' && !index.tag[name]) index.tag[name] = String(t.id);
    }
    await host.cache.set('names', index, 86400);
  }
  return index;
}

/** The ids of people (or groups) known by exactly this name. @param {'staff' | 'group'} kind @param {string} name */
async function people(kind, name) {
  const key = kind + ':' + name;
  /** @type {string[] | null} */
  const known = await host.cache.get(key);
  if (known) return known;
  const same = (/** @type {unknown} */ n) => String(n || '').toLowerCase() === name;
  /** @type {string[]} */
  let ids;
  if (kind === 'staff') {
    const j = await api('/search/staff', { method: 'POST', json: { name } });
    ids = (j.content || []).filter((/** @type {any} */ s) => same(s.name) || same(s.native_name) || (s.alternate_names || []).some(same)).map((/** @type {any} */ s) => String(s.staff_id));
  } else {
    const j = await api('/groups/search', { query: { q: name, limit: 8 } });
    ids = (j.items || []).filter((/** @type {any} */ g) => same(g.title)).map((/** @type {any} */ g) => String(g.group_id));
  }
  await host.cache.set(key, ids, 86400);
  return ids;
}

/** A short-lived pass the site asks for before it hands out a chapter. */
async function integrity() {
  /** @type {string | null} */
  const known = await host.cache.get('integrity');
  if (known) return known;
  const j = await checked(await host.fetch(SITE + '/api/integrity', { method: 'POST', json: {}, headers: { Accept: 'application/json', Origin: SITE, Referer: SITE + '/' } }));
  const left = Math.floor(Number(j.exp) - Date.now() / 1000) - 30;
  if (left > 30) await host.cache.set('integrity', j.token, left);
  return String(j.token);
}

/** @type {Hon.Extension<string>} */
var extension = {
  manifest: {
    id: 'moe.kagane',
    name: 'Kagane',
    version: VERSION,
    support: 'https://github.com/mtgims/hon-extensions',
    api: 1,
    description: 'Search, read and download manga, manhwa and manhua from kagane.moe, official and fan translations, in 17 languages',
    icon: 'data:image/webp;base64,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',
    site: SITE + '/',
    languages: LANGUAGES,
    hosts: ['kagane.moe'],
    fetchHosts: ['kstatic.to'],
    browserCheck: true,
    // Pages are refused without the site's own address.
    images: [{ host: 'kstatic.to', headers: { Origin: SITE, Referer: SITE + '/' } }],
    // Not documented; Mihon's extension keeps to three requests a second.
    rateLimits: [{ host: 'kagane.moe', path: '^/api/', requests: 3, seconds: 1 }],
    links: [{ match: '^https?://(?:www\\.)?kagane\\.(?:moe|cx|net)/series/(?:[^/?#]*-)?([0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12})', id: '$1' }],
    settings: [
      {
        key: 'languages', type: 'text', label: 'Languages', default: 'en',
        help: 'Language codes of the translations to list, separated by commas: ' + LANGUAGES.join(', '),
      },
      { key: 'dataSaver', type: 'toggle', label: 'Smaller pages', default: false, help: "The site's data saver copies (WebP, about a sixth of the size)" },
    ],
    sorts: [
      { key: 'updated_at,desc', label: 'Latest update' },
      { key: 'total_views,desc', label: 'Most viewed' },
      { key: 'avg_views,desc', label: 'Most viewed per chapter' },
      { key: 'avg_views_today,desc', label: 'Most viewed today' },
      { key: 'avg_views_week,desc', label: 'Most viewed this week' },
      { key: 'avg_views_month,desc', label: 'Most viewed this month' },
      { key: 'created_at,desc', label: 'Recently added' },
      { key: 'current_books,desc', label: 'Most chapters' },
    ],
    feeds: [
      { key: 'latest', label: 'Latest updates' },
      { key: 'today', label: 'Popular today' },
      { key: 'week', label: 'Popular this week' },
      { key: 'popular', label: 'Most viewed' },
      { key: 'new', label: 'Recently added' },
    ],
    filters: [
      {
        key: 'ratings', type: 'multiselect', label: 'Content rating', default: [],
        help: 'None picked = every rating, adult titles included',
        options: RATINGS.map(([value]) => ({ value, label: value === 'safe' ? 'Safe' : value })),
      },
      { key: 'formats', type: 'multiselect', label: 'Format', default: [], help: 'None picked = any', options: FORMATS.map((f) => ({ value: f, label: f })) },
      { key: 'statuses', type: 'multiselect', label: 'Status', default: [], help: 'None picked = any', options: STATUSES.map(([value]) => ({ value, label: value[0].toUpperCase() + value.slice(1) })) },
      { key: 'official', type: 'toggle', label: 'Only official translations', default: false },
      { key: 'matchAll', type: 'toggle', label: 'Every genre and tag', default: true, help: 'Off: titles with any of them' },
      { key: 'minChapters', type: 'number', label: 'Fewest chapters', help: 'Empty = any' },
      { key: 'yearFrom', type: 'number', label: 'Started in or after', help: 'Empty = any' },
    ],
    capabilities: ['suggest'],
  },

  /** @param {Hon.Query} q @param {string | null} cursor @returns {Promise<Hon.Page<string>>} */
  async search(q, cursor) {
    const f = q.filters || {};
    /** @param {ExtensionHost.Json | undefined} v @returns {string[]} */
    const list = (v) => (Array.isArray(v) ? v.map(String) : []);
    let ratings = list(f.ratings), formats = list(f.formats), statuses = list(f.statuses);
    /** @type {Record<string, any>} */
    const body = { content_lang: languages(), source_type: f.official ? ['Official'] : ['Official', 'Unofficial', 'Mixed'] };
    const text = q.text.trim();
    if (text) body.title = text;
    const matchAll = f.matchAll !== false;
    const index = q.include.length || q.exclude.length ? await names() : { genre: {}, tag: {} };
    /** @type {Record<string, { values: string[], exclude: string[] }>} */
    const sets = {};
    /** @param {string} key @param {string[]} ids @param {boolean} on */
    const add = (key, ids, on) => {
      const s = (sets[key] ??= { values: [], exclude: [] });
      (on ? s.values : s.exclude).push(...ids);
    };
    for (const [given, on] of /** @type {const} */ ([[q.include, true], [q.exclude, false]])) {
      for (const t of given) {
        const i = t.indexOf(':'), ns = i < 0 ? '' : t.slice(0, i), name = (i < 0 ? t : t.slice(i + 1)).trim().toLowerCase();
        if ((ns === 'genre' || !ns) && index.genre[name]) add('genres', [index.genre[name]], on);
        else if ((ns === 'tag' || !ns) && index.tag[name]) add('tags', [index.tag[name]], on);
        else if (ns === 'author' || ns === 'artist' || ns === 'staff') {
          const ids = await people('staff', name);
          if (!ids.length && on) throw host.error('site', 'Kagane knows nobody called "' + name + '".');
          add('staff', ids, on);
        } else if (ns === 'group') {
          const ids = await people('group', name);
          if (!ids.length && on) throw host.error('site', 'Kagane knows no group called "' + name + '".');
          add('groups', ids, on);
        } else if (ns === 'type' && on) formats = FORMATS.filter((x) => x.toLowerCase() === name);
        else if (ns === 'status' && on) statuses = STATUSES.filter(([k]) => k === name).map(([k]) => k);
        else if (ns === 'rating' && on) ratings = RATINGS.filter(([k]) => k === name).map(([k]) => k);
        else if (ns === 'other' && (name === 'pornographic' || name === 'disturbing')) body['is_' + name] = on;
        else if (on) throw host.error('site', 'Kagane has no tag "' + t + '".');
      }
    }
    for (const [key, s] of Object.entries(sets)) {
      body[key] = { values: s.values, ...(s.exclude.length ? { exclude: s.exclude } : {}), ...(matchAll && s.values.length > 1 ? { match_all: true } : {}) };
    }
    if (ratings.length) body.age_rating = RATINGS.filter(([k]) => ratings.includes(k)).map(([, v]) => v);
    if (formats.length) body.format = formats;
    if (statuses.length) body.upload_status = STATUSES.filter(([k]) => statuses.includes(k)).map(([, v]) => v);
    if (f.minChapters) body.current_books = { min: Number(f.minChapters) };
    if (f.yearFrom) body.start_year = { min: Number(f.yearFrom) };

    const feedSort = /** @type {Record<string, string>} */ ({
      latest: 'updated_at,desc', today: 'avg_views_today,desc', week: 'avg_views_week,desc', popular: 'total_views,desc', new: 'created_at,desc',
    })[q.feed];
    const sort = feedSort || q.sort || (text ? '' : 'updated_at,desc');
    // Page numbers stop at 1000 titles; the cursor it hands back goes on.
    const j = await api('/search/series', { method: 'POST', json: body, query: { size: SIZE, sort: sort || null, page: cursor ? null : 0, cursor } });
    const items = (j.content || []).map(toItem);
    return { items, next: items.length === SIZE && j.next_cursor ? String(j.next_cursor) : null, total: Number(j.total?.value) || undefined };
  },

  /** @param {string} id @returns {Promise<Hon.Item>} */
  async item(id) {
    if (!/^[0-9a-f-]{36}$/.test(id)) throw host.error('notFound', 'Not a Kagane series.');
    const [s, index] = await Promise.all([api('/series/' + id), api('/series/' + id + '/books/index', { query: { fields: 'List' } })]);
    /** @type {string[]} */
    const tags = [];
    for (const g of s.genres || []) tags.push('genre:' + String(g.genre_name).trim().toLowerCase());
    for (const t of s.tags || []) {
      const name = String(t.tag_name).replace(/^[\s,]+|[\s,]+$/g, '').toLowerCase();
      if (name && !t.is_spoiler) tags.push('tag:' + name);
    }
    for (const p of [...(s.series_staff || [])].sort((a, b) => a.priority - b.priority)) {
      const role = String(p.role || '').toLowerCase();
      const ns = /^(artist|art)$/.test(role) ? 'artist' : /^(author|story|original creator)$/.test(role) ? 'author' : 'staff';
      tags.push(ns + ':' + String(p.name).toLowerCase());
    }
    if (s.format) tags.push('type:' + String(s.format).toLowerCase());
    const st = STATUSES.find(([, v]) => v === s.upload_status);
    if (st) tags.push('status:' + st[0]);
    ratingTags(s, tags);

    /** @type {string[]} */
    const fields = index.fields || [];
    const col = (/** @type {string} */ name) => fields.indexOf(name);
    const [cId, cSort, cNo, cVol, cGroups, cAt, cTitle] = ['book_id', 'sort_no', 'chapter_no', 'volume_no', 'group_ix', 'released_at', 'title'].map(col);
    const groups = (index.groups || []).map((/** @type {any} */ g) => String(g.title));
    const lang = s.translated_language || undefined;
    /** @type {Hon.Chapter[]} */
    const chapters = (index.books || []).map((/** @type {any[]} */ b) => {
      const no = b[cNo] != null && b[cNo] !== '' ? String(b[cNo]) : '';
      const vol = b[cVol] != null && b[cVol] !== '' ? String(b[cVol]) : '';
      const name = String(b[cTitle] || '').trim();
      const label = (vol ? 'Vol. ' + vol + ' ' : '') + (no ? 'Ch. ' + no : '');
      const number = Number.isFinite(parseFloat(no)) ? parseFloat(no) : Number(b[cSort]);
      return {
        id: String(b[cId]),
        title: label && name ? label + ' – ' + name : name || label || 'Chapter ' + b[cSort],
        number: Number.isFinite(number) ? number : undefined,
        posted: b[cAt] ? Number(b[cAt]) * 1000 : undefined,
        language: lang,
        groups: (b[cGroups] || []).map((/** @type {number} */ i) => groups[i]).filter(Boolean),
        _sort: Number(b[cSort]),
      };
    });
    chapters.sort((a, b) => /** @type {any} */ (a)._sort - /** @type {any} */ (b)._sort);
    for (const c of chapters) delete (/** @type {any} */ (c))._sort;

    const alts = (s.series_alternate_titles || []).map((/** @type {any} */ a) => String(a.title)).filter((/** @type {string} */ t) => t && t !== s.title);
    const main = (s.series_covers || []).find((/** @type {any} */ c) => c.is_main) || s.series_covers?.[0];
    const description = String(s.description || '').replace(/<br\s*\/?>/gi, '\n').replace(/<[^>]+>/g, '').trim();
    return {
      id,
      title: String(s.title || '').trim(),
      altTitle: alts[0],
      altTitles: alts,
      thumb: cover(main?.image_id || s.main_cover_id),
      url: SITE + '/series/' + (s.slug ? s.slug + '-' : '') + id,
      kind: 'series',
      tags: [...new Set(tags)],
      category: s.format || undefined,
      // Out of 100.
      rating: Number(s.average_rating) > 0 ? Math.round(Number(s.average_rating) / 2) / 10 : undefined,
      posted: s.start_year ? s.start_year + '-01-01' : undefined,
      description: [description, alts.length ? 'Also known as: ' + alts.join(' · ') : ''].filter(Boolean).join('\n\n') || undefined,
      chapters,
    };
  },

  /** @param {{ id: string, chapter: string | null }} req @returns {Promise<Hon.Image[]>} */
  async pages(req) {
    if (!req.chapter) throw host.error('site', 'Pick a chapter of this series.');
    const book = req.chapter;
    /** @param {string} token */
    const open = async (token) => host.fetch(API + '/books/' + book, {
      method: 'POST', body: '', query: { intent: 'Read' },
      headers: { Accept: 'application/json', Origin: SITE, Referer: SITE + '/', 'x-integrity-token': token },
    });
    let r = await open(await integrity());
    if (r.status === 401 || r.status === 403) {
      await host.cache.set('integrity', null, 1);
      r = await open(await integrity());
    }
    const j = await checked(r);
    const pages = [...(j.manifest?.pages || [])].sort((a, b) => a.page_no - b.page_no);
    if (!pages.length) throw host.error('site', 'Kagane has no pages for this chapter (it may be locked).');
    const saver = !!host.settings.dataSaver;
    // Pages are stored as JPEG XL; this path has the site convert them, as its reader does for
    // browsers that can't show JPEG XL.
    return pages.map((p) => {
      const ext = String(p.ext || 'jxl');
      const kind = saver && ext !== 'avif' ? 'page/datasaver' : 'page';
      return j.cache_url + '/api/v2/books/' + kind + '/' + encodeURIComponent(book) + '/' + encodeURIComponent(p.page_id) + '.' + ext + '?token=' + encodeURIComponent(j.access_token);
    });
  },

  /** @param {string} text */
  async suggest(text) {
    const t = text.trim().toLowerCase();
    if (!t) return [];
    const index = await names();
    const extra = [...FORMATS.map((x) => 'type:' + x.toLowerCase()), ...STATUSES.map(([k]) => 'status:' + k), ...RATINGS.map(([k]) => 'rating:' + k), 'other:pornographic', 'other:disturbing'];
    return [...Object.keys(index.genre).map((g) => 'genre:' + g), ...Object.keys(index.tag).map((g) => 'tag:' + g), ...extra]
      .filter((k) => k.includes(t))
      .sort((a, b) => Number(!a.split(':')[1].startsWith(t)) - Number(!b.split(':')[1].startsWith(t)) || a.length - b.length || a.localeCompare(b))
      .slice(0, 20)
      .map((tag) => ({ tag }));
  },

  tests: {
    async 'latest updates list series with covers'() {
      /** @type {Hon.Page} */
      const r = await this.search({ text: '', include: [], exclude: [], sort: '', feed: 'latest', minPages: 0, maxPages: 0, filters: {} }, null);
      if (r.items.length < SIZE) throw new Error('only ' + r.items.length + ' listed');
      if (!r.items.every((i) => i.thumb)) throw new Error('no covers');
    },
    async 'a series opens with chapters, and a chapter has pages'() {
      /** @type {Hon.Page} */
      const r = await this.search({ text: '', include: [], exclude: [], sort: '', feed: 'popular', minPages: 0, maxPages: 0, filters: {} }, null);
      const item = await this.item(r.items[0].id);
      if (!item.chapters?.length) throw new Error('no chapters');
      const pages = await this.pages({ id: item.id, chapter: item.chapters[0].id });
      if (!pages.length || !String(pages[0]).startsWith('https://')) throw new Error('bad pages');
    },
  },
};

// For the offline tests.
var kaganeInternals = { toItem, cover };

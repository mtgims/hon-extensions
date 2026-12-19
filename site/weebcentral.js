// @ts-check
// Weeb Central (weebcentral.com), from the HTML fragments its own pages load (htmx).

const VERSION = '1.1.0';
const SITE = 'https://weebcentral.com';
const STATUSES = ['Ongoing', 'Complete', 'Hiatus', 'Canceled'];
const TYPES = ['Manga', 'Manhwa', 'Manhua', 'OEL'];
const TAGS = [
  'Action', 'Adult', 'Adventure', 'Comedy', 'Doujinshi', 'Drama', 'Ecchi', 'Fantasy', 'Gender Bender', 'Harem', 'Hentai',
  'Historical', 'Horror', 'Isekai', 'Josei', 'Lolicon', 'Martial Arts', 'Mature', 'Mecha', 'Mystery', 'Psychological',
  'Romance', 'School Life', 'Sci-fi', 'Seinen', 'Shotacon', 'Shoujo', 'Shoujo Ai', 'Shounen', 'Shounen Ai',
  'Slice of Life', 'Smut', 'Sports', 'Supernatural', 'Tragedy', 'Yaoi', 'Yuri', 'Other',
];
// The site ignores other limits and always sends 32.
const LIMIT = 32;

/** Author names as the site spells them: its author search only matches the exact case. */
const authorNames = new Map();

/** @param {string} name */
function rememberAuthor(name) {
  authorNames.set(name.toLowerCase(), name);
}

/** "redice studio" → "Redice Studio", when the name wasn't seen spelled out. @param {string} lower */
function authorFor(lower) {
  return authorNames.get(lower) || lower.replace(/(^|[\s-])(\p{L})/gu, (_, a, b) => a + b.toUpperCase());
}

/** @param {ExtensionHost.Response} r */
async function checked(r) {
  if (r.ok) return r;
  if (r.status === 404) throw host.error('notFound', 'Not on Weeb Central (removed, or a wrong link).');
  if (r.status === 429) throw host.error('limit', 'Weeb Central asks to slow down. Try again in a minute.');
  throw host.error('site', 'Weeb Central answered ' + r.status + '.');
}

/** @param {string} path @param {ExtensionHost.FetchOptions['query']} [query] */
async function get(path, query) {
  return checked(await host.fetch(SITE + path, { query }));
}

/** "Label: a, b," lines of the lists, as { label: text }. @param {string[]} lines */
function labelled(lines) {
  /** @type {Record<string, string>} */
  const out = {};
  for (const l of lines) {
    const m = /^\s*([^:]+):\s*([\s\S]*)$/.exec(l);
    if (m) out[m[1].trim().toLowerCase()] = m[2].replace(/\s+/g, ' ').trim();
  }
  return out;
}

/** "Action, Adventure," as names. @param {string | undefined} s */
const names = (s) => String(s || '').split(',').map((x) => x.trim()).filter(Boolean);

/** The series id from a link (/series/ID/Slug). @param {string | null | undefined} href */
function seriesId(href) {
  return /\/series\/([0-9A-Z]{26})/i.exec(String(href || ''))?.[1] || '';
}

/** @param {string} id */
const cover = (id) => 'https://temp.compsci88.com/cover/normal/' + id + '.webp';

/**
 * @param {{ type?: string, status?: string, authors?: string[], tags?: string[], adult?: boolean, official?: boolean, anime?: boolean }} d
 */
function tagsOf(d) {
  /** @type {string[]} */
  const tags = [];
  for (const t of d.tags || []) tags.push('tag:' + t.toLowerCase());
  for (const a of d.authors || []) {
    rememberAuthor(a);
    tags.push('author:' + a.toLowerCase());
  }
  if (d.type) tags.push('type:' + d.type.toLowerCase());
  if (d.status) tags.push('status:' + d.status.toLowerCase());
  if (d.adult) tags.push('other:adult');
  if (d.official) tags.push('other:official translation');
  if (d.anime) tags.push('other:anime adaptation');
  return [...new Set(tags)];
}

/** A search page's results ("Full Display"). @param {ExtensionHost.Response} r @returns {Promise<Hon.Item[]>} */
async function results(r) {
  const rows = await r.select('article.bg-base-300', {
    href: 'a@href', title: 'div.text-lg a', tips: ['span.tooltip@data-tip'], lines: ['div.opacity-70'], authors: ['a.link-info'],
  });
  return rows.flatMap((row) => {
    const id = seriesId(row.href);
    if (!id) return [];
    const info = labelled(row.lines);
    const year = Number(info.year);
    return [{
      id,
      title: row.title || '',
      thumb: cover(id),
      url: SITE + '/series/' + id,
      kind: /** @type {const} */ ('series'),
      category: info.type || undefined,
      tags: tagsOf({
        type: info.type, status: info.status, authors: row.authors, tags: names(info['tag(s)']),
        official: row.tips.includes('Official Translation'), anime: row.tips.includes('Anime Adaptation'),
      }),
      posted: year > 1900 ? year + '-01-01' : undefined,
    }];
  });
}

/** "Chapter 12.5", "Episode 3", "Season 2 Chapter 4": the last number. @param {string} name */
function chapterNumber(name) {
  const all = [...name.matchAll(/(\d+(?:\.\d+)?)/g)];
  return all.length ? Number(all[all.length - 1][1]) : undefined;
}

/** @param {string} id @returns {Promise<Hon.Chapter[]>} */
async function chapters(id) {
  const r = await get('/series/' + id + '/full-chapter-list');
  const rows = await r.select('a[href*="/chapters/"]', { href: '@href', name: 'span.grow > span', time: 'time@datetime', badges: ['img@src'] });
  // Newest first on the site; series with seasons restart their numbers, so those count up instead.
  const seasons = rows.some((row) => /\b(?:season|s)\s*\d+/i.test(row.name || ''));
  const list = rows.map((row, i) => {
    const name = String(row.name || '').trim();
    const official = row.badges.some((b) => b.toLowerCase().includes('official'));
    return {
      id: /\/chapters\/([0-9A-Z]+)/i.exec(String(row.href))?.[1] || '',
      title: name || 'Chapter',
      number: seasons ? rows.length - i : chapterNumber(name),
      posted: row.time || undefined,
      language: 'en',
      groups: official ? ['Official'] : [],
    };
  }).filter((c) => c.id);
  return list.reverse();
}

/** @type {Hon.Extension<number>} */
var extension = {
  manifest: {
    id: 'com.weebcentral',
    name: 'Weeb Central',
    version: VERSION,
    support: 'https://github.com/mtgims/hon-extensions',
    api: 1,
    description: 'Search, read and download manga, manhwa and manhua from weebcentral.com, chapter by chapter',
    icon: 'data:image/webp;base64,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',
    site: SITE + '/',
    languages: ['en'],
    hosts: ['weebcentral.com'],
    // Covers and pages come from other hosts the site names in its pages; Hon loads those itself.
    // Not documented; Mihon's extension keeps to one request every 2 seconds.
    rateLimits: [{ host: 'weebcentral.com', requests: 1, seconds: 2 }],
    links: [{ match: '^https?://(?:www\\.)?weebcentral\\.com/series/([0-9A-Za-z]{26})', id: '$1' }],
    sorts: [
      { key: 'Best Match', label: 'Best match' },
      { key: 'Latest Updates', label: 'Latest update' },
      { key: 'Popularity', label: 'Popularity' },
      { key: 'Subscribers', label: 'Subscribers' },
      { key: 'Recently Added', label: 'Recently added' },
      { key: 'Alphabet', label: 'Title' },
    ],
    feeds: [
      { key: 'latest', label: 'Latest updates' },
      { key: 'popular', label: 'Popular' },
      { key: 'new', label: 'Recently added' },
      { key: 'subscribers', label: 'Most subscribed' },
    ],
    filters: [
      {
        key: 'adult', type: 'select', label: 'Adult content', default: 'Any',
        options: [{ value: 'Any', label: 'Any' }, { value: 'True', label: 'Only adult' }, { value: 'False', label: 'No adult' }],
      },
      {
        key: 'official', type: 'select', label: 'Official translation', default: 'Any',
        options: [{ value: 'Any', label: 'Any' }, { value: 'True', label: 'Only official' }, { value: 'False', label: 'Only unofficial' }],
      },
      {
        key: 'anime', type: 'select', label: 'Anime adaptation', default: 'Any',
        options: [{ value: 'Any', label: 'Any' }, { value: 'True', label: 'Has one' }, { value: 'False', label: 'Has none' }],
      },
      {
        key: 'status', type: 'multiselect', label: 'Publication status', default: [], help: 'None picked = any',
        options: STATUSES.map((s) => ({ value: s, label: s })),
      },
      {
        key: 'type', type: 'multiselect', label: 'Type', default: [], help: 'None picked = any',
        options: TYPES.map((s) => ({ value: s, label: s })),
      },
      { key: 'ascending', type: 'toggle', label: 'Oldest or A–Z first', default: false },
    ],
    capabilities: ['suggest'],
  },

  /** @param {Hon.Query} q @param {number | null} cursor @returns {Promise<Hon.Page<number>>} */
  async search(q, cursor) {
    const page = cursor || 1;
    const f = q.filters || {};
    /** @param {ExtensionHost.Json | undefined} v @returns {string[]} */
    const list = (v) => (Array.isArray(v) ? v.map(String) : []);
    /** @type {string[]} */ const included = [];
    /** @type {string[]} */ const excluded = [];
    let statuses = list(f.status), types = list(f.type);
    let author = '';
    let adult = String(f.adult || 'Any'), official = String(f.official || 'Any'), anime = String(f.anime || 'Any');
    for (const [given, on] of /** @type {const} */ ([[q.include, true], [q.exclude, false]])) {
      for (const t of given) {
        const at = t.indexOf(':'), ns = at < 0 ? 'tag' : t.slice(0, at), name = (at < 0 ? t : t.slice(at + 1)).trim().toLowerCase();
        const tag = TAGS.find((x) => x.toLowerCase() === name);
        if ((ns === 'tag' || ns === 'genre') && tag) (on ? included : excluded).push(tag);
        else if (ns === 'type' && on) types = TYPES.filter((x) => x.toLowerCase() === name);
        else if (ns === 'status' && on) statuses = STATUSES.filter((x) => x.toLowerCase() === name);
        else if (ns === 'author' && on) author = authorFor(name);
        else if (ns === 'other' && name === 'adult') adult = on ? 'True' : 'False';
        else if (ns === 'other' && name === 'official translation') official = on ? 'True' : 'False';
        else if (ns === 'other' && name === 'anime adaptation') anime = on ? 'True' : 'False';
        // Hon applies what the site can't (leaving out a status, an author) through the user's own rules.
        else if (on) throw host.error('site', 'Weeb Central has no tag "' + t + '".');
      }
    }
    const feedSort = /** @type {Record<string, string>} */ ({ latest: 'Latest Updates', popular: 'Popularity', new: 'Recently Added', subscribers: 'Subscribers' })[q.feed];
    const text = q.text.replace(/[!#:(),-]/g, ' ').replace(/\s+/g, ' ').trim();
    const sort = feedSort || q.sort || (text ? 'Best Match' : 'Popularity');
    const r = await get('/search/data', {
      text,
      sort,
      order: !feedSort && f.ascending ? 'Ascending' : 'Descending',
      official, anime, adult,
      author: author || null,
      included_status: statuses,
      included_type: types,
      included_tag: included,
      excluded_tag: excluded,
      display_mode: 'Full Display',
      limit: LIMIT,
      offset: (page - 1) * LIMIT,
    });
    const items = await results(r);
    const more = (await r.select('button[hx-get*="offset="]')).length > 0;
    return { items, next: more ? page + 1 : null };
  },

  /** @param {string} id @returns {Promise<Hon.Item>} */
  async item(id) {
    const [r, list] = await Promise.all([get('/series/' + id), chapters(id)]);
    const [d] = await r.select('main', {
      title: 'h1', lines: ['section ul > li'], authors: ['a[href*="author="]'], tags: ['a[href*="included_tag="]'],
      description: 'li p', alt: ['li ul.list-disc > li'],
    });
    if (!d?.title) throw host.error('site', 'Weeb Central changed its series page; this extension needs an update.');
    const info = labelled(d.lines.filter((l) => !/^\s*(description|associated|related)/i.test(l)));
    const related = (await r.select('li ul.list-disc a[href*="/series/"]', { href: '@href', name: '' }));
    const alts = d.alt.filter((a) => !related.some((x) => a.startsWith(x.name || '\0')));
    const year = Number(info.released);
    return {
      id,
      title: d.title,
      altTitle: alts[0],
      altTitles: alts,
      thumb: cover(id),
      url: SITE + '/series/' + id,
      kind: 'series',
      category: info.type || undefined,
      tags: tagsOf({
        type: info.type, status: info.status, authors: d.authors, tags: d.tags,
        adult: /^yes/i.test(info['adult content'] || ''), official: /^yes/i.test(info['official translation'] || ''),
        anime: /^yes/i.test(info['anime adaptation'] || ''),
      }),
      posted: year > 1900 ? year + '-01-01' : undefined,
      description: [
        d.description || '',
        alts.length ? 'Also known as: ' + alts.join(' · ') : '',
        related.length ? 'Related: ' + related.map((x) => x.name).join(' · ') : '',
      ].filter(Boolean).join('\n\n') || undefined,
      chapters: list,
    };
  },

  /** @param {{ id: string, chapter: string | null }} req @returns {Promise<Hon.Image[]>} */
  async pages(req) {
    if (!req.chapter) throw host.error('site', 'Pick a chapter of this series.');
    const r = await get('/chapters/' + req.chapter + '/images', { is_prev: 'False', current_page: 1, reading_style: 'long_strip' });
    const imgs = await r.select('section#chapter-images img', { src: '@src' });
    const urls = imgs.map((i) => String(i.src || '')).filter((s) => /^https?:\/\//.test(s));
    if (!urls.length) throw host.error('site', 'Weeb Central has no pages for this chapter.');
    return urls;
  },

  /** @param {string} text */
  async suggest(text) {
    const t = text.trim().toLowerCase();
    if (!t) return [];
    const all = [
      ...TAGS.map((x) => 'tag:' + x.toLowerCase()), ...TYPES.map((x) => 'type:' + x.toLowerCase()),
      ...STATUSES.map((x) => 'status:' + x.toLowerCase()), 'other:adult', 'other:official translation', 'other:anime adaptation',
    ];
    return all
      .filter((k) => k.includes(t))
      .sort((a, b) => Number(!a.split(':')[1].startsWith(t)) - Number(!b.split(':')[1].startsWith(t)) || a.localeCompare(b))
      .slice(0, 20)
      .map((tag) => ({ tag }));
  },

  tests: {
    async 'latest updates list series with covers'() {
      /** @type {Hon.Page} */
      const r = await this.search({ text: '', include: [], exclude: [], sort: '', feed: 'latest', minPages: 0, maxPages: 0, filters: {} }, null);
      if (r.items.length < 20) throw new Error('only ' + r.items.length + ' listed');
      if (!r.next) throw new Error('no next page');
    },
    async 'a series opens with chapters, and a chapter has pages'() {
      /** @type {Hon.Page} */
      const r = await this.search({ text: 'solo leveling', include: [], exclude: [], sort: '', feed: '', minPages: 0, maxPages: 0, filters: {} }, null);
      const item = await this.item(r.items[0].id);
      if (!item.chapters?.length) throw new Error('no chapters');
      const pages = await this.pages({ id: item.id, chapter: item.chapters[0].id });
      if (!pages.length || !String(pages[0]).startsWith('https://')) throw new Error('bad pages');
    },
  },
};

// For the offline tests.
var weebcentralInternals = { labelled, names, seriesId, chapterNumber, authorFor, tagsOf };

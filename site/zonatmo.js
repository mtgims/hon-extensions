// @ts-check
// Zonatmo.to, from the JSON API its pages use. Not the original TuMangaOnline/ZonaTMO, which closed
// in 2026; this site copied its catalog. Its other addresses have the same series and chapters.

const VERSION = '1.2.0';
const HOSTS = ['zonatmo.to', 'zonatmo.net', 'otakuteca.net'];
/** The address picked in its settings. */
const site = () => 'https://' + (HOSTS.includes(String(host.settings.mirror)) ? host.settings.mirror : HOSTS[0]);
const CDN = 'https://cdn.zonatmo.to/manga/';
const PER_PAGE = 30;
/** [id, name] */
const GENRES = [
  ['2', 'Acción'], ['6198', 'Animación'], ['861', 'Apocalíptico'], ['26', 'Artes Marciales'], ['3', 'Aventura'], ['103', 'Boys Love'],
  ['356', 'Ciberpunk'], ['21', 'Ciencia Ficción'], ['4', 'Comedia'], ['41', 'Crimen'], ['88', 'Demonios'], ['37', 'Deporte'],
  ['15', 'Drama'], ['32', 'Ecchi'], ['1168', 'Extranjero'], ['1027', 'Familia'], ['5', 'Fantasia'], ['22', 'Girls Love'], ['181', 'Gore'],
  ['1109', 'Guerra'], ['183', 'Género Bender'], ['8', 'Harem'], ['81', 'Historia'], ['82', 'Horror'], ['6', 'Magia'], ['144', 'Mecha'],
  ['342', 'Militar'], ['40', 'Misterio'], ['403', 'Musica'], ['219', 'Niños'], ['141', 'Oeste'], ['820', 'Parodia'], ['111', 'Policiaco'],
  ['36', 'Psicológico'], ['147', 'Realidad'], ['27', 'Realidad Virtual'], ['33', 'Recuentos de la vida'], ['60', 'Reencarnación'],
  ['16', 'Romance'], ['99', 'Samurái'], ['7', 'Sobrenatural'], ['116', 'Superpoderes'], ['112', 'Supervivencia'], ['470', 'Telenovela'],
  ['49', 'Thriller'], ['46', 'Tragedia'], ['1464', 'Traps'], ['345', 'Vampiros'], ['23', 'Vida Escolar'],
];
const TYPES = [['14', 'Manga'], ['87', 'Manhwa'], ['31', 'Manhua'], ['207', 'Doujinshi'], ['12312', 'One shot'], ['976', 'OEL'], ['214', 'Novel']];
const STATUSES = [['12', 'ongoing'], ['19', 'finished'], ['174', 'paused'], ['198', 'cancelled']];

/** @param {ExtensionHost.Response} r */
async function checked(r) {
  if (r.ok) return r;
  if (r.status === 404) throw host.error('notFound', 'Not on Zonatmo.to (removed, or a wrong link).');
  if (r.status === 429) throw host.error('limit', 'Zonatmo.to asks to slow down. Try again in a minute.');
  throw host.error('site', 'Zonatmo.to answered ' + r.status + '.');
}

/** @param {string} path @param {ExtensionHost.FetchOptions['query']} [query] */
async function api(path, query) {
  return (await checked(await host.fetch(site() + '/wp-api/api' + path, { query, headers: { Accept: 'application/json' } }))).json();
}

/** @param {string} s */
const tagName = (s) => String(s || '').replace(/\s+/g, ' ').trim().toLowerCase();

/** @param {string[][]} table @param {any} id */
const nameOf = (table, id) => table.find(([k]) => k === String(id))?.[1];

/** @param {any} m @returns {Hon.Item | null} */
function brief(m) {
  const slug = String(m.slug || '').trim(), title = String(m.title || '').trim();
  if (!slug || !title) return null;
  const tags = [];
  for (const g of m.genres || []) if (nameOf(GENRES, g)) tags.push('tag:' + tagName(String(nameOf(GENRES, g))));
  for (const t of m.types || []) if (nameOf(TYPES, t)) tags.push('type:' + tagName(String(nameOf(TYPES, t))));
  for (const s of m.status || []) if (nameOf(STATUSES, s)) tags.push('status:' + nameOf(STATUSES, s));
  for (const a of m.author || []) if (String(a?.name || '').trim()) tags.push('author:' + tagName(a.name));
  const cover = String(m.cover || '').trim();
  return {
    id: slug,
    title,
    thumb: !cover ? undefined : /^https?:/i.test(cover) ? cover : site() + '/wp-content/uploads/' + cover.replace(/^\//, ''),
    url: site() + '/manga/' + slug,
    kind: 'series',
    category: nameOf(TYPES, (m.types || [])[0]),
    tags: [...new Set(tags)],
    posted: m.updated_at ? String(m.updated_at).replace(' ', 'T') : undefined,
  };
}

/** @param {[string, string][] | string[][]} table @param {string} label @param {string} key */
const select = (table, label, key) => ({
  key, type: /** @type {const} */ ('select'), label, default: '',
  options: [{ value: '', label: 'Any' }, ...table.map(([value, name]) => ({ value, label: name.charAt(0).toUpperCase() + name.slice(1) }))],
});

/** @type {Hon.Extension<number>} */
var extension = {
  manifest: {
    id: 'to.zonatmo',
    name: 'Zonatmo.to',
    version: VERSION,
    support: 'https://github.com/mtgims/hon-extensions',
    api: 1,
    description: 'Search, read and download manga, manhwa and manhua in Spanish from zonatmo.to (a copy of the closed TuMangaOnline catalog, not the original site)',
    icon: 'data:image/webp;base64,UklGRoIFAABXRUJQVlA4WAoAAAAQAAAAXwAAXwAAQUxQSP4AAAABgGPb2rHniW27clJZ5V/FmIHTsmb3J3PI+rrYZscB2Lat5/P3V7dOImICSNfK39Q4tP7EEkTxbXfKXBBmQ5Z6lQgbrywBFT/2+0uDLIhsPxYlvLdCqo1e4sCnBPl3MdtGEznwJYHmlSwrIs+2Twk290QQFR1JwJ9q7P06GJk0F2dal6BfVTW+YPvtHGRs0s6aBP77EZ3E8P79/wdYEd4rvB10PCWCOzG/Y+PR/D1sDw1hfdhWkq1Lb5B9tDhTkPALbD6BiFIXGdZ2kS0R2WSvMKjtckfS2mT1PCH6WChyJH2riJr5618s/LDammBLFtrHVXftfuPg07GGFBfSBVZQOCBeBAAAsBUAnQEqYABgAD5NII1EIqIhmOpuACgExKAMDZ+F4efP3HzpLM+n3HN2zzh/MA5yfOyf5L1a7yX6F/PVZTYwb+18qqkV+yv5LhBlA/bPN7S4zOfJD9OFfEKNHa/ONbaYS+G7+hajbAWpLrk9beTrAJ+hZSysMFz3Za4wKguKFlLZjLKvZ1K4odOS4yKqZKl63//XqVRX/RKN6FXq67L6NZZE0LWxQ08CPj0SdrtC91RD7+lgkggA/vUnX8BQnFPFOq77MLGcmA/lqUQDX1E783P3xvybYzF0Ox36x8YmhjFTHEmNIJEj3I0eBqwdLrgGqZPQ0wVZ+43OF+69uY+AK2tJUPl6pAIIFJlU7AP2mtkppl17mH3jTv2VB89a0HRRG8fZ+DsxawfyDDIm6Id/hU9bwWkqDaGGjUN+WtSThRji0yFocZ3U2m5e+8VfKrovG3MYXOZ1IU+VP74NPi1CugKxFTGRHVsOBfypMGhleejvd7x858WoDZv8Q7+MDpuY/ct5jP88PUpaOzGFFBfv97nq1f0fqOWyczEqetHHzm2FrH/VbA1kLSWKfKAr8/K4JDnQ4N2xvkEpuGbKZQaPP2Jk9Gy/FvysZiklSPQ7BfyhR4leG4lVNn0PQ/sJqur0D3bl+b2gAmNrrDuVDHh7unFHkgMfZw5d38OhFYrPMEZyPs/uiq/8F7kSVHdPHPrG2PRgatqVlECrI+ng2LWoBhczJ8vuVOJ0mBfY/gW+jv8HHGhxN3TgofKX1x938laxRyBlsfrc7pVKWGv++7Ih4XC2eYjL9brpowZY9UUP7GkTSEzL4D1VQlSRDeTpGzDXFU7nJKfqcBmAEjh0AYkCKu8zGRS7yIKTZQzoDMAXNCTMak3HoZqyzgTgznEZktng+4ixsjjzDS/p5jkIXxCxc3EhwBJ/IY8Yh6wqI7x52/VwZq6XZjiHYVHIemzyTrr4xpwdNMvJvb8NGVPYiZC5W1LytJxsq+UDTnh24UgnFa8eNVWMbtu+rcSqvdPu2KrIC7f8gK3jftv1TnAgRcnIWfNueRbSaWf7lKtnIyGyJAKJuJYP5iAsT5stfO4+kEJB/A7MyH6WCb0qadX/6uGyPedjrnch+R46cmiWJdf07pHfReGG3Y/JCeJCj0VEqW5WZ/JJLi1OsjJVxBJvRaJ5s+tlE6OZoTrfAMM+OIKQM42h+WBc9FnbMlrvTRJ7fS6N2EnJ4hEMEZZwGPrFl4+sEFg82aiicWu1FHpzuFi78rEHC0qCEO6LXMedj/zW90S4ztl3kP2pp5rwSntdV/xraY9+camfZGMWFrXHGq0w6hjPE/5zMoc9xBT9paDL39aeBLLePUdSY4/LycTx6r/3P1xho756nkFOscEZK9gCG9N/jXAgy27ykXO59D9V0Ialm+p/OjYD2IoUdf/Mf30Xm5Fm+N2OtTszG7io2Xwaq2929Yt28Z+fHashQnfYxWF7sp/Nh5gY6k01OguAAAA=',
    site: 'https://' + HOSTS[0] + '/',
    languages: ['es'],
    hosts: HOSTS,
    // Not documented; kept gentle.
    rateLimits: HOSTS.map((h) => ({ host: h, requests: 3, seconds: 1 })),
    links: [{ match: '^https?://(?:www\\.)?(?:zonatmo\\.(?:to|net)|otakuteca\\.net)/manga/([^/?#]+)', id: '$1' }],
    settings: [{
      key: 'mirror', type: 'select', label: 'Address', default: HOSTS[0], help: 'The same series under another address, for when one does not load',
      options: HOSTS.map((h) => ({ value: h, label: h })),
    }],
    sorts: [
      { key: 'post_modified', label: 'Latest update' },
      { key: 'views', label: 'Most viewed' },
    ],
    feeds: [
      { key: 'latest', label: 'Latest updates' },
      { key: 'popular', label: 'Most viewed this month' },
    ],
    filters: [select(TYPES, 'Type', 'type'), select(STATUSES, 'Status', 'status')],
    capabilities: ['suggest'],
  },

  /** @param {Hon.Query} q @param {number | null} cursor @returns {Promise<Hon.Page<number>>} */
  async search(q, cursor) {
    const page = cursor || 1;
    if (q.feed === 'popular') {
      const d = await api('/tops/views/month', { postType: 'any', postsPerPage: 50 });
      return { items: (d.data?.items || []).map(brief).filter(Boolean) };
    }
    /** @type {Record<string, any>} */
    const query = { page, postsPerPage: PER_PAGE };
    const text = q.feed ? '' : q.text.trim();
    if (text) query.search = text;
    else query.orderBy = q.sort || 'post_modified';
    if (!q.feed) {
      if (q.filters?.type) query['type[]'] = q.filters.type;
      if (q.filters?.status) query['status[]'] = q.filters.status;
      const picked = [];
      for (const t of q.include) {
        const at = t.indexOf(':'), ns = at < 0 ? 'tag' : t.slice(0, at), name = tagName(at < 0 ? t : t.slice(at + 1));
        const g = ns === 'tag' || ns === 'genre' ? GENRES.find(([, n]) => tagName(n) === name) : null;
        // Hon applies left-out tags through the user's own rules.
        if (!g) throw host.error('site', 'Zonatmo.to has no genre "' + t + '".');
        picked.push(g[0]);
      }
      // The site lists series with any of the genres asked for, not all of them.
      if (picked.length > 1) throw host.error('site', 'Zonatmo.to searches one genre at a time.');
      if (picked.length) query['genres[]'] = picked[0];
    }
    const d = (await api('/listing/manga', query)).data;
    const items = /** @type {Hon.Item[]} */ ((d?.items || []).map(brief).filter(Boolean));
    return { items, next: d?.pagination?.has_next ? page + 1 : null };
  },

  /** @param {string} id @returns {Promise<Hon.Item>} */
  async item(id) {
    const base = '/single/manga/' + id;
    const [m, first] = await Promise.all([api(base), api(base + '/chapters', { page: 1, postsPerPage: 50, order: 'asc' })]);
    const item = m?.data ? brief(m.data) : null;
    if (!item) throw host.error('notFound', 'Not on Zonatmo.to (removed, or a wrong link).');
    // 25 chapters a page, whatever is asked for.
    const pages = Number(first?.data?.pagination?.total_pages) || 1;
    const rest = [];
    for (let p = 2; p <= pages; p++) rest.push(api(base + '/chapters', { page: p, postsPerPage: 50, order: 'asc' }));
    const all = [first, ...(await Promise.all(rest))].flatMap((r) => r?.data?.items || []);
    /** @type {Map<string, Hon.Chapter>} */
    const chapters = new Map();
    for (const c of all) {
      if (!c?.slug || chapters.has(String(c.id))) continue;
      const number = Number(c.chapter_number);
      const title = String(c.title || '').trim();
      chapters.set(String(c.id), {
        id: c.slug,
        // Most titles only repeat the number, some after the series' name.
        title: /^(.*\s)?cap[ií]tulo\s*[\d.]+$/i.test(title) ? '' : title,
        number: Number.isFinite(number) ? number : undefined,
        posted: c.release_date ? String(c.release_date).replace(' ', 'T') : undefined,
        language: c.language || 'es',
        groups: c.group?.name ? [String(c.group.name).trim()] : [],
      });
    }
    const d = m.data;
    const alts = [d.subtitle, ...(d.alt_titles || []), ...(d.synonyms || []).map((/** @type {any} */ s) => s?.text)]
      .map((x) => String(x || '').trim()).filter((x, i, a) => x && x !== item.title && a.indexOf(x) === i);
    return {
      ...item,
      altTitle: alts[0],
      altTitles: alts,
      description: [String(d.overview || '').trim(), alts.length ? 'Also known as: ' + alts.join(' · ') : ''].filter(Boolean).join('\n\n') || undefined,
      chapters: [...chapters.values()].sort((a, b) => (a.number ?? 0) - (b.number ?? 0)),
    };
  },

  /** @param {{ id: string, chapter: string | null }} req @returns {Promise<Hon.Image[]>} */
  async pages(req) {
    if (!req.chapter) throw host.error('site', 'Pick a chapter of this series.');
    const c = (await api('/single/manga/' + req.id + '/' + req.chapter)).data?.chapter;
    if (!c?.jit || !c.images?.length) throw host.error('site', 'Zonatmo.to has no pages for this chapter.');
    return [...c.images]
      .sort((/** @type {any} */ a, /** @type {any} */ b) => a.page_number - b.page_number)
      .map((/** @type {any} */ i) => CDN + c.jit + '/' + i.image_url);
  },

  /** @param {string} text */
  async suggest(text) {
    const t = tagName(text);
    return t ? GENRES.map(([, n]) => tagName(n)).filter((g) => g.includes(t)).map((g) => ({ tag: 'tag:' + g })) : [];
  },

  tests: {
    async 'every page of chapters comes in, in order'() {
      const item = await this.item('solo-leveling');
      const ch = item.chapters || [];
      if (ch.length < 150) throw new Error('only ' + ch.length + ' chapters');
      if ((ch[0].number ?? 1) > (ch[ch.length - 1].number ?? 0)) throw new Error('out of order');
      const pages = await this.pages({ id: item.id, chapter: ch[0].id });
      if (pages.length < 5) throw new Error('only ' + pages.length + ' pages');
    },
    async 'a genre and a type narrow the list'() {
      /** @type {Hon.Page} */
      const r = await this.search({ text: '', include: ['tag:romance'], exclude: [], sort: '', feed: '', minPages: 0, maxPages: 0, filters: { type: '87' } }, null);
      if (r.items.length < 20 || !r.next) throw new Error('only ' + r.items.length + ' listed');
    },
  },
};

// For the offline tests.
var zonatmoInternals = { brief };

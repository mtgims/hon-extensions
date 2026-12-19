// @ts-check
// InManga (inmanga.com), from the HTML fragments and JSON its own pages load.

const VERSION = '1.1.0';
const SITE = 'https://inmanga.com';
const CDN = 'https://cdn1.intomanga.com';
const PER_PAGE = 30;

/** @param {ExtensionHost.Response} r */
async function checked(r) {
  if (r.ok) return r;
  if (r.status === 404) throw host.error('notFound', 'Not on InManga (removed, or a wrong link).');
  if (r.status === 429) throw host.error('limit', 'InManga asks to slow down. Try again in a minute.');
  throw host.error('site', 'InManga answered ' + r.status + '.');
}

/** "One Piece" → "One-Piece", as the site's links spell titles (any spelling opens the page). @param {string} title */
const slug = (title) => String(title || '').trim().replace(/[^\p{L}\p{N}]+/gu, '-').replace(/^-|-$/g, '') || 'manga';

/** @param {string} id @param {string} title */
const seriesUrl = (id, title) => SITE + '/ver/manga/' + slug(title) + '/' + id;

/** "En emisión" → "ongoing". @param {string | null | undefined} s */
function status(s) {
  const t = String(s || '').toLowerCase();
  if (t.includes('emisi')) return 'ongoing';
  if (t.includes('finaliz')) return 'finished';
  return '';
}

/** "dd/mm/yyyy" → ISO date. @param {string | null | undefined} s */
function date(s) {
  const m = /^(\d{1,2})\/(\d{1,2})\/(\d{4})$/.exec(String(s || '').trim());
  return m ? m[3] + '-' + m[2].padStart(2, '0') + '-' + m[1].padStart(2, '0') : undefined;
}

/** @param {{ text?: string, sort: number, status?: number, page: number }} o */
async function consult(o) {
  const r = await checked(await host.fetch(SITE + '/manga/getMangasConsultResult', {
    method: 'POST',
    headers: { 'X-Requested-With': 'XMLHttpRequest' },
    form: {
      'filter[generes][]': [-1],
      'filter[queryString]': o.text || '',
      'filter[skip]': (o.page - 1) * PER_PAGE,
      'filter[take]': PER_PAGE,
      'filter[sortby]': o.sort,
      'filter[broadcastStatus]': o.status || 0,
      'filter[onlyFavorites]': 'false',
      d: '',
    },
  }));
  const rows = await r.select('a.manga-result', { href: '@href', title: 'h4.m0', img: 'img@data-src', labels: ['span.label'] });
  /** @type {Hon.Item[]} */
  const items = rows.flatMap((row) => {
    const id = /\/ver\/manga\/[^/]+\/([0-9a-f-]{36})/i.exec(String(row.href || ''))?.[1];
    if (!id) return [];
    const st = status(row.labels[0]);
    return [{
      id,
      title: String(row.title || '').trim(),
      thumb: row.img || CDN + '/i/m/' + id + '/t/o/' + id + '.jpg',
      url: seriesUrl(id, row.title || ''),
      kind: /** @type {const} */ ('series'),
      tags: st ? ['status:' + st] : [],
      posted: date(row.labels[1]),
    }];
  });
  return { items, next: rows.length >= PER_PAGE ? o.page + 1 : null };
}

/** @type {Hon.Extension<number>} */
var extension = {
  manifest: {
    id: 'com.inmanga',
    name: 'InManga',
    version: VERSION,
    support: 'https://github.com/mtgims/hon-extensions',
    api: 1,
    description: 'Search, read and download manga in Spanish from inmanga.com, chapter by chapter',
    icon: '@icon:inmanga.png',
    site: SITE + '/',
    languages: ['es'],
    hosts: ['inmanga.com'],
    fetchHosts: ['intomanga.com'],
    // Not documented; kept gentle.
    rateLimits: [{ host: 'inmanga.com', requests: 2, seconds: 1 }],
    links: [{ match: '^https?://(?:www\\.)?inmanga\\.com/ver/manga/[^/]+/([0-9a-fA-F-]{36})', id: '$1' }],
    sorts: [
      { key: '2', label: 'Relevance' },
      { key: '1', label: 'Most read' },
      { key: '3', label: 'Latest update' },
      { key: '4', label: 'Recently added' },
      { key: '5', label: 'Title' },
      { key: '6', label: 'Most chapters' },
      { key: '7', label: 'Fewest chapters' },
    ],
    feeds: [
      { key: 'latest', label: 'Latest updates' },
      { key: 'popular', label: 'Most read' },
      { key: 'new', label: 'Recently added' },
    ],
    filters: [
      {
        key: 'status', type: 'select', label: 'Status', default: '0',
        options: [{ value: '0', label: 'Any' }, { value: '1', label: 'Ongoing' }, { value: '2', label: 'Finished' }],
      },
    ],
  },

  /** @param {Hon.Query} q @param {number | null} cursor @returns {Promise<Hon.Page<number>>} */
  async search(q, cursor) {
    const page = cursor || 1;
    const feed = /** @type {Record<string, number>} */ ({ latest: 3, popular: 1, new: 4 })[q.feed];
    if (feed) return consult({ sort: feed, page });
    let st = Number(q.filters?.status || 0);
    for (const t of q.include) {
      const name = t.toLowerCase().trim();
      if (name === 'status:ongoing') st = 1;
      else if (name === 'status:finished') st = 2;
      // The site's genre search does nothing, and its series carry no genres.
      else throw host.error('site', 'InManga can only search by text and status, not "' + t + '".');
    }
    const text = q.text.trim();
    return consult({ text, sort: Number(q.sort) || (text ? 2 : 3), status: st, page });
  },

  /** @param {string} id @returns {Promise<Hon.Item>} */
  async item(id) {
    const [r, c] = await Promise.all([
      host.fetch(SITE + '/ver/manga/manga/' + id).then(checked),
      host.fetch(SITE + '/chapter/getall', { query: { mangaIdentification: id }, headers: { 'X-Requested-With': 'XMLHttpRequest' } }).then(checked),
    ]);
    const [d] = await r.select('body', {
      title: '.panel-heading h1', alt: '.panel-heading p.text-muted', cover: '.manga-index-detail-cover-photo-layout img@src',
      description: '.manga-index-sinopsis-detail-cover-photo-layout .panel-body',
    });
    if (!d?.title) throw host.error('notFound', 'Not on InManga (removed, or a wrong link).');
    const facts = await r.select('.manga-index-detail-cover-photo-layout a.list-group-item', { label: 'span.label', all: '' });
    /** @param {string} k */
    const fact = (k) => facts.find((f) => String(f.all || '').includes(k))?.label || '';
    const st = status(fact('Estado'));
    const body = await c.json();
    const result = body?.data ? JSON.parse(body.data) : null;
    /** @type {Hon.Chapter[]} */
    const chapters = (result?.success ? result.result : [])
      .sort((/** @type {any} */ a, /** @type {any} */ b) => (a.Number ?? 0) - (b.Number ?? 0))
      .map((/** @type {any} */ x) => ({
        id: String(x.Identification || '').toLowerCase(),
        title: x.Description ? String(x.Description).trim() : '',
        number: x.Number ?? undefined,
        posted: x.RegistrationDate ? String(x.RegistrationDate).replace(/(\.\d{3})\d*$/, '$1') : undefined,
        pages: x.PagesCount || undefined,
        language: 'es',
      }))
      .filter((/** @type {Hon.Chapter} */ x) => x.id);
    const alts = String(d.alt || '').split(/[,;]/).map((x) => x.trim()).filter(Boolean);
    const tags = [];
    if (st) tags.push('status:' + st);
    if (fact('Periodicidad')) tags.push('schedule:' + fact('Periodicidad').toLowerCase());
    return {
      id,
      title: d.title.trim(),
      altTitle: alts[0],
      altTitles: alts,
      thumb: d.cover || CDN + '/i/m/' + id + '/t/o/' + id + '.jpg',
      url: seriesUrl(id, d.title),
      kind: 'series',
      tags,
      posted: date(fact('Publicación')),
      description: String(d.description || '').trim() || undefined,
      chapters,
    };
  },

  /** @param {{ id: string, chapter: string | null }} req @returns {Promise<Hon.Image[]>} */
  async pages(req) {
    if (!req.chapter) throw host.error('site', 'Pick a chapter of this series.');
    const r = await checked(await host.fetch(SITE + '/chapter/chapterIndexControls', { query: { identification: req.chapter } }));
    const [ids] = await r.select('body', { chapter: '#ChapterIdentification@value', manga: '#MangaIdentification@value' });
    const imgs = await r.select('img.ImageContainer', { id: '@id' });
    const chapter = String(ids?.chapter || req.chapter).toLowerCase(), manga = String(ids?.manga || req.id).toLowerCase();
    const urls = imgs.filter((i) => i.id).map((i) => CDN + '/i/m/' + manga + '/c/' + chapter + '/o/' + i.id + '.jpg');
    if (!urls.length) throw host.error('site', 'InManga has no pages for this chapter.');
    // Many chapters from the site's first years lost their images; its own reader shows none either.
    const first = await host.fetch(urls[0], { method: 'HEAD', headers: { Referer: SITE + '/' } });
    if (first.status === 404) throw host.error('site', 'InManga has lost this chapter\'s images (its own reader shows none either).');
    return urls;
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
      const r = await this.search({ text: 'one piece', include: [], exclude: [], sort: '', feed: '', minPages: 0, maxPages: 0, filters: {} }, null);
      const item = await this.item(r.items[0].id);
      if ((item.chapters?.length || 0) < 1000) throw new Error('only ' + item.chapters?.length + ' chapters');
      const pages = await this.pages({ id: item.id, chapter: item.chapters[item.chapters.length - 1].id });
      if (!pages.length) throw new Error('no pages');
    },
  },
};

// For the offline tests.
var inmangaInternals = { slug, status, date };

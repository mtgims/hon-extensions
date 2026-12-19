// @ts-check
// MangaTV (mangatv.net), from its HTML pages. The reader packs its page list with P.A.C.K.E.R.
// and encrypts it with AES-GCM; both come undone here without running the site's code.

const VERSION = '1.1.0';
const SITE = 'https://mangatv.net';
const REFERER = { Referer: SITE + '/' };
const TYPES = ['Manga', 'MANHWA', 'Manhua', 'Webtoon', 'Comic', 'Doujinshi', 'One-Shot', 'ONE SHOT', 'Oel', 'Novela'];
const DEMOGRAPHICS = ['Josei', 'Kodomo', 'Seinen', 'Shoujo', 'Shounen'];

/** @param {ExtensionHost.Response} r */
async function checked(r) {
  if (r.ok) return r;
  if (r.status === 404) throw host.error('notFound', 'Not on MangaTV (removed, or a wrong link).');
  if (r.status === 429) throw host.error('limit', 'MangaTV asks to slow down. Try again in a minute.');
  throw host.error('site', 'MangaTV answered ' + r.status + '.');
}

/** @param {string} path @param {ExtensionHost.FetchOptions['query']} [query] */
async function get(path, query) {
  return checked(await host.fetch(SITE + path, { query }));
}

/** @param {string | null | undefined} src @returns {Hon.Image | undefined} */
function image(src) {
  const s = String(src || '').trim();
  if (!s) return undefined;
  return { url: s.startsWith('//') ? 'https:' + s : /^https?:/.test(s) ? s : SITE + (s.startsWith('/') ? '' : '/') + s, headers: REFERER };
}

/** @param {string} s */
const tagName = (s) => String(s || '').replace(/\s+/g, ' ').trim().toLowerCase();

/** Dean Edwards' packer, undone by substitution. @param {string} src */
function unpack(src) {
  const m = /\}\s*\(\s*'((?:\\'|[^'])*)'\s*,\s*(\d+)\s*,\s*(\d+)\s*,\s*'((?:\\'|[^'])*)'\.split\('\|'\)/.exec(src);
  if (!m) return null;
  const a = Number(m[2]), words = m[4].split('|');
  /** @param {number} n @returns {string} */
  const enc = (n) => (n < a ? '' : enc(Math.floor(n / a))) + ((n %= a) > 35 ? String.fromCharCode(n + 29) : n.toString(36));
  /** @type {Record<string, string>} */
  const dict = {};
  for (let c = Number(m[3]) - 1; c >= 0; c--) dict[enc(c)] = words[c] || enc(c);
  return m[1].replace(/\\'/g, "'").replace(/\b\w+\b/g, (w) => (Object.hasOwn(dict, w) ? dict[w] : w));
}

/** The site's genre names, by lowercase name. @returns {Promise<Record<string, string>>} */
async function genres() {
  const cached = await host.cache.get('genres');
  if (cached && typeof cached === 'object') return /** @type {Record<string, string>} */ (cached);
  const r = await get('/lista');
  /** @type {Record<string, string>} */
  const all = {};
  for (const g of await r.select('input[name="genre[]"]', { v: '@value' })) {
    const v = String(g.v || '').trim();
    if (v) all[tagName(v)] = v;
  }
  await host.cache.set('genres', all, 86400);
  return all;
}

/** @param {ExtensionHost.Response} r */
async function cards(r) {
  const rows = await r.select('.listupd .bs .bsx > a', { href: '@href', title: '@title', name: '.tt', img: 'img@src', type: 'span.type' });
  /** @type {Hon.Item[]} */
  const items = [];
  for (const row of rows) {
    const id = /\/manga\/(\d+)/.exec(String(row.href || ''))?.[1];
    if (!id) continue;
    items.push({
      id,
      title: String(row.title || row.name || '').trim(),
      thumb: image(row.img),
      url: String(row.href),
      kind: 'series',
      tags: row.type ? ['type:' + tagName(row.type)] : [],
    });
  }
  const next = (await r.select('a[rel="next"]')).length > 0;
  return { items, next };
}

/** @type {Hon.Extension<number>} */
var extension = {
  manifest: {
    id: 'net.mangatv',
    name: 'MangaTV',
    version: VERSION,
    support: 'https://github.com/mtgims/hon-extensions',
    api: 1,
    description: 'Search, read and download manga, manhwa and manhua in Spanish from mangatv.net, with every scan group\'s version of a chapter',
    icon: 'data:image/webp;base64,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',
    site: SITE + '/',
    languages: ['es'],
    hosts: ['mangatv.net'],
    // Not documented; kept gentle.
    rateLimits: [{ host: 'mangatv.net', requests: 2, seconds: 1 }],
    links: [{ match: '^https?://(?:www\\.)?mangatv\\.net/manga/(\\d+)', id: '$1' }],
    sorts: [
      { key: 'latest', label: 'Latest update' },
      { key: 'popular', label: 'Popular' },
      { key: 'title', label: 'Title A–Z' },
      { key: 'titlereverse', label: 'Title Z–A' },
    ],
    feeds: [
      { key: 'latest', label: 'Latest updates' },
      { key: 'popular', label: 'Popular' },
    ],
    filters: [
      {
        key: 'type', type: 'select', label: 'Type', default: '',
        options: [{ value: '', label: 'Any' }, ...TYPES.map((t) => ({ value: t, label: t === 'MANHWA' ? 'Manhwa' : t }))],
      },
      {
        key: 'demographic', type: 'select', label: 'Demographic', default: '',
        options: [{ value: '', label: 'Any' }, ...DEMOGRAPHICS.map((d) => ({ value: d, label: d }))],
      },
    ],
    capabilities: ['suggest'],
  },

  /** @param {Hon.Query} q @param {number | null} cursor @returns {Promise<Hon.Page<number>>} */
  async search(q, cursor) {
    const page = cursor || 1;
    const text = q.text.trim();
    /** @type {Record<string, any>} */
    const query = { page };
    if (q.feed) query.order = q.feed === 'popular' ? 'popular' : 'latest';
    else if (text) {
      // The site searches by text alone.
      if (q.include.length || q.filters?.type || q.filters?.demographic) throw host.error('site', 'MangaTV searches by text alone, or by genres and filters without text.');
      query.s = text;
    } else {
      query.order = q.sort || 'latest';
      if (q.filters?.type) query['tipos[]'] = q.filters.type;
      if (q.filters?.demographic) query.demografia = q.filters.demographic;
      const known = q.include.length ? await genres() : {};
      const picked = [];
      for (const t of q.include) {
        const at = t.indexOf(':'), ns = at < 0 ? 'tag' : t.slice(0, at), name = tagName(at < 0 ? t : t.slice(at + 1));
        if ((ns === 'tag' || ns === 'genre') && known[name]) picked.push(known[name]);
        // Hon applies left-out tags through the user's own rules.
        else throw host.error('site', 'MangaTV has no genre "' + t + '".');
      }
      if (picked.length) query['genre[]'] = picked;
    }
    const { items, next } = await cards(await get('/lista', query));
    return { items, next: next && items.length ? page + 1 : null };
  },

  /** @param {string} id @returns {Promise<Hon.Item>} */
  async item(id) {
    // Any slug redirects to the right one.
    const r = await get('/manga/' + id + '/x');
    const [d] = await r.select('body', {
      title: 'h1.entry-title', cover: '.thumb img@src', canonical: 'link[rel="canonical"]@href',
    });
    if (!d?.title) throw host.error('notFound', 'Not on MangaTV (removed, or a wrong link).');
    const blocks = await r.select('.wd-full', { label: 'b', text: 'span', links: ['span a'] });
    /** @param {string} k */
    const block = (k) => blocks.find((b) => String(b.label || '').toLowerCase().startsWith(k));
    const facts = await r.select('.tsinfo .imptdt', { all: '', value: 'i, a' });
    /** @param {string} k */
    const fact = (k) => String(facts.find((f) => String(f.all || '').trim().startsWith(k))?.value || '').trim();
    const tags = (block('generos')?.links || []).map((g) => 'tag:' + tagName(g)).filter((t) => t !== 'tag:');
    if (fact('Tipo')) tags.push('type:' + tagName(fact('Tipo')));
    if (fact('Demografia')) tags.push('demographic:' + tagName(fact('Demografia')));
    if (fact('Estado')) tags.push('status:' + tagName(fact('Estado')));
    // Other names come one per link, with repeats.
    const alts = [...new Set((block('sinonimos')?.links || []).map((x) => String(x).trim()).filter((x) => x && x !== String(d.title).trim()))];

    const rows = await r.select('#chapterlist li', { num: '@data-num', names: ['.chapternum'], date: '.chapterdate', href: '.dt a@href' });
    /** @type {Hon.Chapter[]} */
    const chapters = [];
    for (const row of rows.reverse()) {
      const code = /\/leer\/([^/?#]+)/.exec(String(row.href || ''))?.[1];
      if (!code) continue;
      const [label, group] = row.names.map((x) => String(x).trim());
      const number = Number(row.num);
      chapters.push({
        id: code,
        title: /^cap[ií]tulo\s*[\d.]+$/i.test(label || '') ? '' : label || '',
        number: Number.isFinite(number) ? number : undefined,
        posted: /^\d{4}-\d{2}-\d{2}$/.test(String(row.date || '').trim()) ? String(row.date).trim() : undefined,
        language: 'es',
        groups: group ? [group] : [],
      });
    }
    return {
      id,
      title: d.title.trim(),
      altTitle: alts[0],
      altTitles: alts,
      thumb: image(d.cover),
      url: d.canonical || SITE + '/manga/' + id,
      kind: 'series',
      category: fact('Tipo') || undefined,
      tags: [...new Set(tags)],
      description: [String(block('sinopsis')?.text || '').trim(), alts.length ? 'Also known as: ' + alts.join(' · ') : ''].filter(Boolean).join('\n\n') || undefined,
      chapters,
    };
  },

  /** @param {{ id: string, chapter: string | null }} req @returns {Promise<Hon.Image[]>} */
  async pages(req) {
    if (!req.chapter) throw host.error('site', 'Pick a chapter of this series.');
    const html = await (await get('/leer/' + req.chapter)).text();
    const packed = [...html.matchAll(/<script(?![^>]*\bsrc=)[^>]*>([\s\S]*?)<\/script>/g)].map((m) => m[1]).find((t) => t.includes('eval(function(p,a,c,k'));
    const script = packed ? unpack(packed) : null;
    if (!script) throw host.error('site', 'MangaTV changed its reader; this extension needs an update.');
    const blob = /ReaderBlob\.start\((\{.+?\})\)/.exec(script)?.[1];
    /** @type {string[]} */
    let urls = [];
    if (blob) {
      const b = JSON.parse(blob);
      const plain = JSON.parse(await host.crypto.decrypt({ algorithm: 'aes-gcm', key: { base64: b.k }, iv: { base64: b.iv }, data: { base64: b.c } }));
      // "s" lists decoys the site's reader skips: links to nothing, one in every chapter.
      const skip = new Set(plain.s || []);
      urls = (plain.p || []).filter((/** @type {string} */ _, /** @type {number} */ i) => !skip.has(i));
    } else {
      // The older reader: a list of base64 links.
      const list = /\[\s*("[^\]]*)\]/.exec(script)?.[1] || '';
      for (const m of list.matchAll(/"([A-Za-z0-9+/=]+)"/g)) urls.push('https:' + (await host.crypto.encode({ base64: m[1] }, 'utf8')));
    }
    if (!urls.length) throw host.error('site', 'MangaTV has no pages for this chapter.');
    return urls.map((u) => /** @type {Hon.Image} */ (image(u)));
  },

  /** @param {string} text */
  async suggest(text) {
    const t = tagName(text);
    if (!t) return [];
    return Object.keys(await genres()).filter((g) => g.includes(t)).slice(0, 20).map((g) => ({ tag: 'tag:' + g }));
  },

  tests: {
    async 'the reader\'s page list unpacks and decrypts'() {
      /** @type {Hon.Page} */
      const r = await this.search({ text: 'solo leveling', include: [], exclude: [], sort: '', feed: '', minPages: 0, maxPages: 0, filters: {} }, null);
      const item = await this.item(r.items.find((i) => i.title === 'Solo Leveling')?.id || r.items[0].id);
      if ((item.chapters?.length || 0) < 50) throw new Error('only ' + item.chapters.length + ' chapters');
      const pages = await this.pages({ id: item.id, chapter: item.chapters?.[0].id || null });
      if (pages.length < 5) throw new Error('only ' + pages.length + ' pages');
    },
    async 'genres combine'() {
      /** @type {Hon.Page} */
      const r = await this.search({ text: '', include: ['tag:romance', 'tag:comedia'], exclude: [], sort: '', feed: '', minPages: 0, maxPages: 0, filters: {} }, null);
      if (r.items.length < 10) throw new Error('only ' + r.items.length + ' listed');
    },
  },
};

// For the offline tests.
var mangatvInternals = { unpack, image };

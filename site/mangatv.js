// @ts-check
// MangaTV (mangatv.net), from its HTML pages. The reader packs its page list with P.A.C.K.E.R.
// and encrypts it with AES-GCM; both come undone here without running the site's code.

const VERSION = '1.0.1';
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
    icon: 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAIAAAACACAYAAADDPmHLAAAI3klEQVR42u2dbWxV5R3Af7e3L0ihLbWVdm1RtxbZkEwmDgkRCswwlkmGM27O6QdnyDKzLOuWQJZsMXEfNDMky3QanPuyqPtgIJlR40tt6UYcSoJTq4UyqKWluEJpaQu0t/fefTjnofa+9J5zb3ue0v//9+WQ8/Lc59zy/J7nnvM8/z8oiqIoiiKRkI9zr3O397jbjQBly266HSA/HFriluiUGbd7R3GYAJiIRAcBhk51vueeccDdvuxu/2eppnOCPNsVUOzixQCPAJTUNewCWHfn5jqAohWNAPQvXgVAJFRk+15SUhi/BEDFcDsAYx2tALz71junAC6c6nzCPfVp23W1gRpAOKFp9j0JcMumLU0AlTt+C8D5whrbdZ4Rloz3AtC//zEAPmhp3uMe+rW7tTWKCRQ1gHBSGeBhgJXrNzwHsOiBvQBECduu66wQJgrAyN92AtB+sG2ne+g523ULAjWAcPITdxTXLH8IoH670xB6A2r5IbfLjft6NJE7xmz1238KQFfXmYcARnuPqQGU+U+SAYoK8hoAekvXBlqRoFt+Ir2lt5n7rwcYtVqb4FADCCfJAHkhFtioSDg+AUA0lJ9jSblh6/6t3a/tCih2ybq5jfZ0APDp7+/ydH7Vjt0A1G79ScrjXlt+/+HXAPjsL7/wdP6aZztn6Kuan6gBhBNYh9t/4CUAqhvvAyBctNDX9dGxiwD07Nvj6zpletQAwgnMANGBzwAY+KgVgMo13/F1/VDn4SnlKDODGkA4WRsgXFSc1XV9LS8C/g3Q8/reAL8WOagBhJO1ARZU1mV13fh/DwGTzxGKa1dMe/7Ax21TrlNmFjWAcKw9eO9//3UgswGy7fvL7rjf1q1dVagBhGPNAGff+DMANVseBKCg5Nopx80YQfv+2UUNIBy7L9+Bc/9pBqDqjnun7O878HfbVROBGkA41g3Q547yjQFM3z/4zxdsV00EagDhWDeAebtnZvoMHX1v2vOLVzvvEEaPvGa76vMCNYBwAjNAuPx6IP37/Exz/Aq/4qxTqLh1K6AGmCnUAMIJzACVG525gGf2P57V9bXbnLWK0csjQVVZBGoA4QRmgCUr1wPQf2D6sUAiZuxQ2rAGmJxTqMwMagDhBP4coPbuJsD7yh4zdvC7jkDxhhpAOFkb4HL/qayuK1vu/J73Ort/6brvZfU5w+3/yumLkYIaQDgpDOAtUkd0LLsYGmbmT8XWnwGTM4MSMXP6EmcKeUVXEHlDDSCcZAOEgonVU75qA5DeAOVf32zvWxGEGkA41uYDlNTfCky+5TOzf82Tv/KbN9j+bkSgBhBOCgMEGyTbvOU78ZRjgOptO3MpTvGJGkA4SUP+ihtXDAPcsOuVRUFUwMT+udzfDcCCymWAvWf/Jx//7gRANMZpgPxwnpMLKc/5eRRKaDPxeMz8w+yZnYrNUi4kNYBwrM8KNi090yphv2QbfTy/sCgfYPkvX1wGczoXUhlAxXD7DQBjHa33Arz71ju7wXsuJDWAcJIMEItfCZQdyBhg5nBafF4s4txHXmFWpcTCTqjgudryDeOhawA4XeLMlOKbznbtLffVAfTvf+wpgA9amr/sXpIyF5IaQDhJBhiLxE4A1AweWgrQWxZs3oDscfr6bFt+zdD7AHQtrrJ9IzlhsroV/cDp+leO72wCaD/Y1uGeMiUTihpAOEkGGO099leA46/sXQew6AGnb5nvWcOO/+NZABY3bLFdJZ+YLn3qrx2vuZDUAMJJ9RzgeYD2g21fBVhd+EgTQMXdvwPgfMGXbNd5RiiLnAHg3L5HATh7TT0Adet/aLtqPnFafh7OE8lYQpvOlAtJDSCcVAYwncqvAI60NHcBlB7v3gVw+52bawAKv/YtAPqLVwIwESqwfS+pbzDuPBeoHHWyh0c+eRuAw4c+AmDhzU6fX7fpQdtVzYlYhracLheSGkA4fh6UL3W397jbRoCyZTetBcgPh8rcEp0ybeXeNncUd2owEY0PAlw8e7oaoGp7Uz7Akm98G4CCkgpLFQ2WrifuGgE4e7Jj8Rf3qwGE4+dt4Ofu9ukvbge7j9q+B0+YeQ7XNf74KnvHMbuoAYRjfT5A0Bz5jfPrxawcyjWqeGTkPJAcs8iUW73Rea6QKb+iOb/+/kc9fa5Zm9nz5vPA5FrIdCuiKm5MPd9CDSAccQZIbCFzJSLplXp4NIBZm5lr/dUAwhFjgOhERP+zp0C/FOGIMcD4pYvzc0JDjqgBhCPGAOGCghjA9Q//MeXxhVXO5NnuV58BMscirtqxG5iMf5j0eW5m1WwjqQSFGkA4YgxQuGBhFDLnLC5YVOapvKJrq4HMK5pMBpS5ihpAOGIM4Blb8xgsoQYQjhpgliksqfR1fuTCOSBzfMThkx96Ks/kWGLwRMrjagDhqAFmGa+RUQ2Dx5xYSZl+rfR5zKq+dP33Abjw6h9SHlcDCEcNkMgsBUqtvG0bkNkAPfv2AFC+qhFIjpU08HEbkDkWsom/aOItqgGUlKgBkpgdBZgnhmbuX7qZPKZlm9xIiWOBHo99f/WmH3k6Tw0gHDVAwJhZwpnm8iWOBYY6DwOTMZXTcSXWsntdJtQAwlEDBIzfsUBf60sADHzY4ql8k5XNa6RVNYBw1AAJmJU+mYheyi2HsdexgNdcy377foMaQDhqgAQyzQU0jHR/ktPneB0LeMVv329QAwhHDWAZr2OBdJhn/pneHqZDDSAcNYBlch0L1OaYY0kNIBw1wBzB71gg8X1/yI0UGvfZptUAwlEDzBH8jgUS+/6wGxF1wmemEzWAcMQYwGsupDXPuGv5QnbCCVyJEuYxVhCxCQDCTjrBtAaIxbmcar8aQDhiDOA5F5Kllp81ec6fcCzNn9LkQvo0Ejue8nLb9VfsIsYA0nMhmftPRA0gnFlaBzMnMff6JMDqTVtE5EI60tK8xz2kmUOVZCQZIJGfA5TWNcyrXEj/fru1F2Cw+6jJHv6n6cpRAwhHsgEMV3UupMHuo2apUKu7fdndfu6lWDWAoiiKoiiKQP4PFsqG+yYf8GkAAAAASUVORK5CYII=',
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

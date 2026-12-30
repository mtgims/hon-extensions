// @ts-check
// Komiwa: lists and series from its JSON API, and a chapter's pages from the data in its page
// (Next.js), where they are packed under names and a key made from a word in the site's script.

const KOMIWA_REVISION = 1;

/** @param {{ file: string, id: string, name: string, site: string, languages: string[], about: string, icon?: string, rev?: number }} c @returns {Hon.Extension<number>} */
function komiwa(c) {
  const SITE = c.site;
  const BARE = SITE.replace(/^https?:\/\/(?:www\.)?/, '');
  const API = 'https://b78sk.' + BARE;
  /** Where the site sends its signed pictures through, one of these for each. */
  const PROXIES = ['e5d7', 'h9s2', 'n7t9', 'x4v1'];
  /** The word in the site's script on 2026-12-30; read again from the script when it changes. */
  const WORD = 'srgDybi0Gl3eCeNx';
  const gone = () => host.error('notFound', 'Not on ' + c.name + ' (removed, or a wrong link).');
  const seriesUrl = (/** @type {string} */ id) => SITE + '/manga/' + id;
  /** @param {Array<[string, string]>} list */
  const options = (list) => list.map(([value, label]) => ({ value, label }));

  /** @param {string} url @param {ExtensionHost.FetchOptions} [more] */
  async function get(url, more) {
    const r = await host.fetch(url, { ...more, headers: { Origin: SITE, Referer: SITE + '/' } });
    if (r.ok) return r;
    if (r.status === 404) throw gone();
    if (r.status === 429) throw host.error('limit', c.name + ' asks to slow down. Try again in a minute.');
    throw host.error('site', c.name + ' answered ' + r.status + '.');
  }

  /** @param {Record<string, any>} body */
  async function catalog(body) {
    const d = (await (await get(API + '/manga/catalog', { method: 'POST', json: { page: 1, limit: 24, ...body } })).json()).data;
    if (d?.filters?.genres) await host.cache.set('terms', d.filters, 86400);
    return d;
  }

  /** The site's own lists of genres, types and demographics: {id, name, slug}. */
  const terms = async () => /** @type {any} */ (await host.cache.get('terms')) || (await catalog({ sortBy: 'views', sortOrder: 'desc' })).filters;

  /** @param {string} s @param {number} [h] */
  function fnv(s, h = 0x811c9dc5) {
    for (let i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 0x1000193) >>> 0;
    return h;
  }

  /** @param {string} s @returns {Promise<number[]>} */
  const unbase = (s) => host.crypto.encode({ base64: s.replace(/-/g, '+').replace(/_/g, '/') + '='.repeat((4 - (s.length % 4)) % 4) }, 'bytes');

  /** The page data Next.js sends in pieces, joined. @param {string} html */
  function flight(html) {
    let out = '';
    for (const m of html.matchAll(/self\.__next_f\.push\(\[1,("(?:[^"\\]|\\.)*")\]\)/g)) out += JSON.parse(m[1]);
    return out;
  }

  /** A string field of the data; long ones are kept apart, as `$ref`. @param {string} data @param {string} name */
  async function field(data, name) {
    const value = new RegExp('"' + name + '":"([^"]+)"').exec(data)?.[1];
    const ref = value && /^\$([0-9a-f]+)$/.exec(value);
    if (!ref) return value;
    const at = new RegExp('(?:^|\\n)' + ref[1] + ':T([0-9a-f]+),').exec(data);
    return at ? data.slice(at.index + at[0].length, at.index + at[0].length + parseInt(at[1], 16)) : undefined;
  }

  /** @param {string} data @param {string} word @param {string} purpose @returns {Promise<{ p: string[], s?: Record<string, string> } | null>} */
  async function unpack(data, word, purpose) {
    const named = (/** @type {string} */ n) => '_' + fnv(n + '|' + word).toString(36).slice(0, 4);
    const [pack, part] = [await field(data, named('pack')), await field(data, named('key'))];
    if (!pack || !part) return null;
    const secret = (await unbase(part)).map((x, i) => String.fromCharCode((x ^ (word.charCodeAt(i % word.length) ^ (31 * i + 131))) & 255)).join('');
    const seed = word + '\x01' + secret + '\x01' + purpose;
    let h = 0x811c9dc5;
    let key = '';
    for (let round = 0; round < 32 && key.length < 43; round++) {
      h = fnv(seed, h);
      h = Math.imul(h ^ round, 0x1000193) >>> 0;
      key += h.toString(36);
    }
    key = (key + 'komiwa').slice(0, 43);
    const bytes = (await unbase(pack)).map((x, i) => (x ^ key.charCodeAt(i % key.length) ^ (i & 255)) & 255);
    try {
      const out = JSON.parse(await host.crypto.encode(bytes, 'utf8'));
      return Array.isArray(out.p) ? out : null;
    } catch {
      return null;
    }
  }

  /** The word as the site's scripts have it now. @param {string} html a chapter's page */
  async function wordNow(html) {
    const scripts = [...new Set([...html.matchAll(/\/_next\/static\/chunks\/[\w.~-]+\.js/g)].map((m) => m[0]))];
    for (let i = 0; i < scripts.length; i += 4) {
      const codes = await Promise.all(scripts.slice(i, i + 4).map(async (s) => (await get(SITE + s)).text()));
      for (const code of codes) {
        const m = /\^\s*7\s*\*\s*\w+\s*\+\s*13\)\s*&\s*255[\s\S]{0,80}?\}\("([0-9a-f]{8,})"\)/.exec(code);
        if (m) return (m[1].match(/../g) || []).map((x, n) => String.fromCharCode((parseInt(x, 16) ^ (7 * n + 13)) & 255)).join('');
      }
    }
    return null;
  }

  /** The site's own address for a picture it signed; others are used as they are. @param {string} url @param {string | undefined} sig */
  async function through(url, sig) {
    if (url.startsWith('/')) return SITE + url;
    if (!sig) return url;
    return 'https://' + PROXIES[fnv(url) % PROXIES.length] + '.' + BARE + '/v/' + (await host.crypto.encode(url, 'base64url')).replace(/=+$/, '') + '?s=' + sig;
  }

  return {
    manifest: {
      id: c.id,
      name: c.name,
      version: '1.' + KOMIWA_REVISION + '.' + (c.rev || 0),
      support: 'https://github.com/mtgims/hon-extensions',
      api: 1,
      description: c.about + ' from ' + BARE,
      icon: c.icon,
      site: SITE + '/',
      languages: c.languages,
      hosts: [BARE],
      rateLimits: [{ host: BARE, requests: 3, seconds: 1 }],
      links: [{ match: '^https?://(?:www\\.)?komiwa\\.net/manga/([^/?#]+)', id: '$1' }],
      sorts: [
        { key: 'updatedAt', label: 'Latest update' },
        { key: 'views', label: 'Most viewed' },
        { key: 'rating', label: 'Top rated' },
        { key: 'createdAt', label: 'Newest' },
        { key: 'numChapters', label: 'Most chapters' },
        { key: 'title', label: 'A–Z' },
      ],
      feeds: [
        { key: 'updatedAt', label: 'Latest updates' },
        { key: 'views', label: 'Popular' },
        { key: 'createdAt', label: 'New titles' },
      ],
      filters: [
        { key: 'type', type: 'select', label: 'Type', default: '', options: options([['', 'Any'], ['manga', 'Manga'], ['manhwa', 'Manhwa'], ['manhua', 'Manhua'], ['doujinshi', 'Doujinshi'], ['oneshot', 'One-shot'], ['oel', 'OEL'], ['western', 'Western'], ['novela', 'Novel']]) },
        { key: 'status', type: 'select', label: 'Status', default: '', options: options([['', 'Any'], ['ongoing', 'Ongoing'], ['completed', 'Completed'], ['hiatus', 'Hiatus'], ['cancelled', 'Cancelled']]) },
        { key: 'rating', type: 'select', label: 'Erotic content', default: '', options: options([['', 'Shown'], ['SAFE', 'Left out'], ['EROTIC', 'Only erotic']]) },
      ],
      capabilities: ['suggest'],
    },

    async search(q, cursor) {
      const page = cursor || 1;
      const sortBy = q.feed || q.sort || 'updatedAt';
      /** @type {Record<string, any>} */
      const body = { page, sortBy, sortOrder: sortBy === 'title' ? 'asc' : 'desc' };
      if (q.text.trim()) body.q = q.text.trim();
      if (q.filters.status) body.status = String(q.filters.status);
      if (q.filters.rating) body.ageRating = String(q.filters.rating);
      if (q.filters.type) body.types = (await terms()).types.filter((/** @type {any} */ x) => x.slug === q.filters.type).map((/** @type {any} */ x) => x.id);
      for (const t of q.include) {
        const name = slugify(t.slice(t.indexOf(':') + 1));
        const [list, into] = t.startsWith('demographic:') ? ['demographics', 'demographics'] : ['genres', 'genres'];
        const found = /^(?:genre:|tag:|demographic:|[^:]*$)/.test(t) && (await terms())[list].find((/** @type {any} */ x) => x.slug === name || slugify(x.name) === name);
        if (!found) throw host.error('site', c.name + ' has no genre "' + t + '".');
        (body[into] ??= []).push(found.id);
      }
      const d = await catalog(body);
      /** @type {Hon.Item[]} */
      const items = (d.items || []).map((/** @type {any} */ m) => ({ id: m.slug, title: clean(m.title), url: seriesUrl(m.slug), kind: 'series', thumb: m.cover ? { url: resolveUrl(m.cover, SITE + '/') } : undefined }));
      return { items, next: d.hasMore && items.length ? page + 1 : null, total: d.total };
    },

    async item(id) {
      const m = (await (await get(API + '/manga/' + encodeURIComponent(id))).json()).data;
      if (!m?.id) throw gone();
      const list = (await (await get(API + '/manga/' + m.id + '/chapters', { query: { page: 1, limit: 99999, sort: 'desc' } })).json()).data?.chapters || [];
      const named = (/** @type {any} */ x) => tagName(typeof x === 'string' ? x : x?.name ?? x?.genre?.name ?? '');
      const tags = (m.genres || []).map((/** @type {any} */ g) => 'genre:' + named(g));
      for (const [ns, x] of [['type', m.type], ['status', m.status], ['demographic', m.demography]]) if (named(x)) tags.push(ns + ':' + named(x));
      for (const [ns, xs] of [['author', m.authors], ['artist', m.artists]]) for (const x of Array.isArray(xs) ? xs : []) for (const name of named(x).split(/\s*;\s*/)) if (name) tags.push(ns + ':' + name);
      const altTitles = (Array.isArray(m.altTitles) ? m.altTitles : []).map((/** @type {any} */ t) => clean(typeof t === 'string' ? t : t?.title)).filter(Boolean);
      /** @type {Hon.Chapter[]} */
      const chapters = list.map((/** @type {any} */ ch) => {
        const number = Number(ch.number);
        const group = named(ch.group) && clean(typeof ch.group === 'string' ? ch.group : ch.group.name);
        return { id: ch.id, title: clean(ch.title) || 'Capítulo ' + ch.number, number: ch.number != null && Number.isFinite(number) ? number : undefined, posted: ch.publishedAt || ch.createdAt || undefined, language: 'es', groups: group ? [group] : undefined };
      });
      chapters.reverse();
      readingOrder(chapters);
      return {
        id, title: clean(m.title), url: seriesUrl(id), kind: 'series', chapters,
        altTitle: altTitles[0],
        altTitles: altTitles.length ? altTitles : undefined,
        thumb: m.cover ? { url: resolveUrl(m.cover, SITE + '/') } : undefined,
        tags: [...new Set(tags.filter((/** @type {string} */ t) => !t.endsWith(':')))],
        rating: Number(m.ratingAvg) > 0 ? Number(m.ratingAvg) / 2 : undefined,
        description: textOf(m.synopsis || '') || undefined,
      };
    },

    async pages(req) {
      if (!req.chapter) throw host.error('site', 'Pick a chapter of this series.');
      const html = await (await get(SITE + '/chapter/' + req.chapter)).text();
      const data = flight(html);
      const number = new RegExp('"id":"' + req.chapter + '","number":"?([\\d.]+)').exec(data)?.[1];
      if (!number) throw host.error('site', c.name + ' has no pages for this chapter.');
      const purpose = req.chapter + '|' + number;
      const kept = String((await host.storage.get('word')) || WORD);
      let found = await unpack(data, kept, purpose);
      if (!found) {
        const word = await wordNow(html);
        found = word ? await unpack(data, word, purpose) : null;
        if (!found) throw host.error('site', c.name + ' changed how it packs its pages. The extension needs an update.');
        await host.storage.set('word', word);
      }
      // The site's own reader leaves these two folders out.
      const urls = found.p.filter((u) => !/\/_mihon\/|\/_m1h0n\//.test(u));
      if (!urls.length) throw host.error('site', c.name + ' has no pages for this chapter.');
      const sigs = found.s || {};
      return Promise.all(urls.map(async (u) => ({ url: await through(u, sigs[u]) })));
    },

    async suggest(text) {
      const t = slugify(text);
      const all = await terms();
      return [...all.genres.map((/** @type {any} */ g) => 'genre:' + tagName(g.name)), ...all.demographics.map((/** @type {any} */ g) => 'demographic:' + tagName(g.name))]
        .filter((tag) => slugify(tag.slice(tag.indexOf(':') + 1)).includes(t)).slice(0, 20).map((tag) => ({ tag }));
    },

    tests: {
      async 'the latest list has covers, and a series opens with chapters and pages'() {
        const r = await this.search(query({ feed: 'updatedAt' }), null);
        if (r.items.length < 10) throw new Error('only ' + r.items.length + ' listed');
        await opensOne(this, r.items, 'last');
      },
    },
  };
}

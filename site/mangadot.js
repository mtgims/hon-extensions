// @ts-check
// MangaDot (mangadot.net), through the JSON API its own pages use. Every request, page images
// included, passes Cloudflare's browser check first; Hon shows it when the site asks.

const VERSION = '1.1.1';
const SITE = 'https://mangadot.net';
const RATINGS = ['safe', 'suggestive', 'erotica', 'pornographic'];
const STATUSES = ['Ongoing', 'Completed', 'Hiatus', 'Cancelled'];
/** @type {Record<string, string>} */
const CATEGORY = { JP: 'Manga', KR: 'Manhwa', CN: 'Manhua', EN: 'Comic' };
const LIMIT = 30;

/** The API's problem details, as a message. @param {ExtensionHost.Response} r */
async function problem(r) {
  try {
    const j = await r.json();
    return j.detail || j.title || '';
  } catch {
    return '';
  }
}

/** @param {ExtensionHost.Response} r */
async function checked(r) {
  if (r.ok) return r.json();
  if (r.status === 404) throw host.error('notFound', 'Not on MangaDot (removed, or a wrong link).');
  if (r.status === 429) throw host.error('limit', 'MangaDot asks to slow down. Try again in a minute.');
  const why = await problem(r);
  throw host.error('site', 'MangaDot answered ' + r.status + (why ? ': ' + why : '') + '.');
}

/** @param {string} path @param {ExtensionHost.FetchOptions['query']} [query] */
async function get(path, query) {
  return checked(await host.fetch(SITE + path, { query, headers: { Accept: 'application/json' } }));
}

/** The site's dates ("2026-11-28 17:37:44.99178+00", sometimes without a zone) as ISO 8601. @param {unknown} s */
function when(s) {
  const m = /^(\d{4}-\d\d-\d\d)[ T](\d\d:\d\d:\d\d)(?:\.(\d+))?\s*(Z|[+-]\d\d(?::?\d\d)?)?$/.exec(String(s || ''));
  if (!m) return undefined;
  let zone = m[4] || 'Z';
  if (/^[+-]\d\d$/.test(zone)) zone += ':00';
  else if (/^[+-]\d{4}$/.test(zone)) zone = zone.slice(0, 3) + ':' + zone.slice(3);
  return m[1] + 'T' + m[2] + '.' + (m[3] || '').padEnd(3, '0').slice(0, 3) + zone;
}

/** An uploaded file's address, as the site's own pages write it. @param {unknown} p */
function upload(p) {
  const s = String(p || '');
  if (!s) return '';
  if (/^https?:\/\//.test(s)) return s;
  let n = s.replace(/^\/+/, '');
  while (n.startsWith('uploads/uploads/')) n = n.slice(8);
  if (!n.startsWith('uploads/')) n = 'uploads/' + n;
  return SITE + '/' + n;
}

/** The site's 640 px copy of a cover. @param {unknown} p */
function smallCover(p) {
  const full = upload(p);
  const at = SITE + '/uploads/';
  if (!full.startsWith(at) || full.startsWith(at + 'thumbs/')) return full;
  return at + 'thumbs/640/' + full.slice(at.length) + '.webp';
}

/** Authors and artists come as a JSON list in a string, several names to an entry ("A/ B"). @param {unknown} v */
function people(v) {
  /** @type {unknown[]} */
  let list = [];
  if (Array.isArray(v)) list = v;
  else if (typeof v === 'string' && v) {
    try {
      const j = JSON.parse(v);
      list = Array.isArray(j) ? j : [v];
    } catch {
      list = [v];
    }
  }
  return list.flatMap((x) => String(x || '').split('/')).map((x) => x.trim()).filter(Boolean);
}

/** @param {any} m @param {boolean} [full] the whole cover, for a series' own page @returns {Hon.Item} */
function toItem(m, full = false) {
  /** @type {string[]} */
  const tags = [];
  for (const g of m.genres || []) tags.push('genre:' + String(g).toLowerCase());
  for (const group of m.tags || []) for (const t of group.tags || []) tags.push('tag:' + String(t.name).toLowerCase());
  for (const p of people(m.authors)) tags.push('author:' + p.toLowerCase());
  for (const p of people(m.artists)) tags.push('artist:' + p.toLowerCase());
  if (m.status) tags.push('status:' + String(m.status).toLowerCase());
  if (m.content_rating) tags.push('rating:' + m.content_rating);
  const category = CATEGORY[m.country_of_origin] || 'Comic';
  if (CATEGORY[m.country_of_origin]) tags.push('type:' + category.toLowerCase());
  const alt = m.title_native || m.title_romanized;
  const score = Number(m.avg_rating);
  return {
    id: String(m.id),
    title: m.title || '',
    altTitle: alt && alt !== m.title ? alt : undefined,
    thumb: (full ? upload(m.photo) : smallCover(m.photo)) || undefined,
    url: SITE + '/manga/' + m.id,
    kind: 'series',
    tags: [...new Set(tags)],
    category,
    rating: score > 0 ? Math.round(score * 5) / 10 : undefined,
    favorites: m.tracked_count || undefined,
    posted: when(m.date_added),
    description: m.description || undefined,
  };
}

/** Genre and tag names as the site spells them (it matches them exactly), by lowercase name; kept a day. */
async function names() {
  /** @type {{ genre: Record<string, string>, tag: Record<string, string> } | null} */
  let index = await host.cache.get('names');
  if (!index) {
    const [facets, tags] = await Promise.all([
      get('/api/search', { facets: 1, limit: 1, lang: 'all', filters: 'off' }),
      get('/api/manga/tags', { in_use: 1, adult: 1 }),
    ]);
    index = { genre: {}, tag: {} };
    for (const g of facets.facets?.genres || []) index.genre[String(g.key).toLowerCase()] = g.key;
    for (const c of tags.categories || []) for (const t of c.tags || []) index.tag[String(t.name).toLowerCase()] = t.name;
    await host.cache.set('names', index, 86400);
  }
  return index;
}

/** React Router's answer for a page (".data"): one JSON array that points into itself. @param {string} text */
function routeData(text) {
  const a = JSON.parse(text.split('\n', 1)[0]);
  const seen = new Map();
  /** @param {number} i @returns {any} */
  const at = (i) => {
    // -5 null, -2 NaN, -3 and -6 the infinities, -4 minus zero; -1 (a hole) and -7 undefined.
    if (i < 0) return ({ [-5]: null, [-2]: NaN, [-3]: -Infinity, [-4]: -0, [-6]: Infinity })[i];
    if (seen.has(i)) return seen.get(i);
    const v = a[i];
    if (Array.isArray(v)) {
      // A typed value (["D", ms] for a date and so on); plain arrays only hold indices.
      if (typeof v[0] === 'string') {
        const out = v[0] === 'D' ? new Date(v[1]).toISOString() : v[1];
        seen.set(i, out);
        return out;
      }
      /** @type {any[]} */
      const out = [];
      seen.set(i, out);
      for (const x of v) out.push(at(x));
      return out;
    }
    if (v && typeof v === 'object') {
      /** @type {Record<string, any>} */
      const out = {};
      seen.set(i, out);
      for (const k of Object.keys(v)) out[a[Number(k.slice(1))]] = at(v[k]);
      return out;
    }
    return v;
  };
  return at(0);
}

/** Chapter languages from the setting; empty means all. */
function languages() {
  return String(host.settings.languages || '')
    .split(/[\s,]+/)
    .map((s) => s.trim().toLowerCase())
    .filter(Boolean);
}

/** "12", "12.5": no trailing zeros. @param {number} n */
const number = (n) => String(Math.round(n * 1000) / 1000);

/** @param {any} c @returns {Hon.Chapter} */
function toChapter(c) {
  const n = Number(c.chapter_number);
  const has = c.chapter_number != null && Number.isFinite(n);
  // Titles often repeat the number ("Chapter 12", "Episode 12: The end").
  const rest = String(c.chapter_title || '').replace(/^\s*(?:chapter|episode|ch\.?|ep\.?)\s*[\d.]+\s*[:.\-–—]?\s*/i, '').trim();
  const named = (c.groups || []).map((/** @type {any} */ g) => g.name).filter(Boolean);
  const groups = named.length ? named : [c.scanlator_name || c.group_name].filter(Boolean);
  const name = has ? 'Chapter ' + number(n) + (rest ? ': ' + rest : '') : String(c.chapter_title || 'Oneshot');
  return {
    id: (c.source === 'user' ? 'u' : 'c') + c.id,
    title: name,
    language: c.language || undefined,
    groups,
    number: has ? n : undefined,
    posted: when(c.date_added),
    pages: c.page_count || undefined,
  };
}

/** Each chapter once: the group with most chapters of the series, then the newest upload. @param {any[]} rows */
function onePerNumber(rows) {
  /** @type {Map<string, number>} */
  const count = new Map();
  for (const r of rows) {
    const g = String(r.group_id ?? r.scanlator_name ?? '');
    count.set(g, (count.get(g) || 0) + 1);
  }
  /** @type {Map<string, any>} */
  const best = new Map();
  for (const r of rows) {
    const key = String(Number(r.chapter_number));
    const had = best.get(key);
    const score = (/** @type {any} */ x) => count.get(String(x.group_id ?? x.scanlator_name ?? '')) || 0;
    if (!had || score(r) > score(had) || (score(r) === score(had) && String(r.date_added) > String(had.date_added))) best.set(key, r);
  }
  return rows.filter((r) => best.get(String(Number(r.chapter_number))) === r);
}

/** @param {string} id */
async function chapters(id) {
  /** @type {any[]} */
  let rows = await get('/api/manga/' + id + '/chapters/list');
  const langs = languages();
  if (langs.length) rows = rows.filter((r) => langs.includes(String(r.language || '').toLowerCase()));
  if (host.settings.deduplicate) rows = onePerNumber(rows);
  const n = (/** @type {any} */ r) => (r.chapter_number == null ? -1 : Number(r.chapter_number));
  rows.sort((x, y) => n(x) - n(y) || String(x.date_added).localeCompare(String(y.date_added)));
  return rows.map((r) => toChapter(r));
}

/** A random UUID, as the site's pages send with signed requests. */
async function uuid() {
  const h = String(await host.crypto.random(16, 'hex')).split('');
  h[12] = '4';
  h[16] = '89ab'[parseInt(h[16], 16) & 3];
  const s = h.join('');
  return s.slice(0, 8) + '-' + s.slice(8, 12) + '-' + s.slice(12, 16) + '-' + s.slice(16, 20) + '-' + s.slice(20);
}

/** @param {string} key @param {string} nonce @param {string} time @param {string} path */
const signature = (key, nonce, time, path) => host.crypto.hmac('sha256', { utf8: key }, { utf8: nonce + '|' + time + '|' + path });

/**
 * When the site wants page lists signed (it answers 403 otherwise), it hands out a token and a key
 * per chapter; each request then carries an HMAC of a nonce, the time and the path.
 * @param {string} path @param {string} id @param {string} type
 */
async function signedGet(path, id, type) {
  const t = await get('/api/token/generate', { chapter_id: id, type });
  if (!t.page_token && !t.signing_key) return null;
  const nonce = await uuid();
  const time = String(Math.floor(Date.now() / 1000));
  return host.fetch(SITE + path, {
    headers: {
      Accept: 'application/json', 'X-Page-Token': t.page_token, 'X-Nonce': nonce, 'X-Timestamp': time,
      'X-Signature': await signature(t.signing_key, nonce, time, path),
    },
  });
}

/** @type {Hon.Extension<number>} */
var extension = {
  manifest: {
    id: 'net.mangadot',
    name: 'MangaDot',
    version: VERSION,
    support: 'https://github.com/mtgims/hon-extensions',
    api: 1,
    description: 'Search, read and download manga, manhwa and manhua from mangadot.net, chapter by chapter',
    icon: 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAMAAAADACAYAAABS3GwHAACAAElEQVR42uz9d5BkWZbeif3uffo916FValUqS3d1ia7WPaJHsQejMAtgoQhyiSVBGpe2RqPBKIy7tmvGP8Cl0cYA7EJyIBZygBmM6OnpaS2qu6tLp6jUGTrC9dPvXv7xnnt4VvVgsa2mepCvLCyzPCM83P2dc+453/nOd4TvB5r71/3rP9JL3v8I7l/3HeD+df+67wD3r/vXfQe4f92/7jvA/ev+dd8B7l/3r/sOcP+6f913gPvX/eu+A9y/7l/3HeD+df+67wD3r/vXfQe4f92/7jvA/et/+hLf4TEDgaj+vH/dd4A/0cYvv4OR6+pLcZ+Ie98B/oQZ/GxUnxj6O11gYvj6nhshsGZux+SUuH/9YC/z/kfw/UlxZBXrJ8Y9ifwWkgJNgUIgpg4hZk4BWRn7rEMUM48r9Lv+/f51/wR4j3yAYmqoBfpdcbs0eIFRfdQCMJGYMx/9xBFyFNZM0qTQUwcx7t+q+yfAeyvyi2m6M4nOEtCVwU5OgqL6W5nSCHRl1Podp8Xk79+pLpAICtQf4YAS9Uf82/3rvgP8ACK+nMbt0piPUpoCjVGdCLoycj3jMCagqscmBj2pG8rnLX9OzFQIE0fRM79fT5/93+8A7/ze7/Q+/qh/v58C/UcZ0Y17DERMI7x4V2k7yef1OyL3xOjNGQMDQY5CakmuNblWCA2GlkgtsLUxNVYAGwMTExcbY+bxWWTJwqgcTU1ft42FhfmudEkip98jZk6i+9d/pCeAgayiqr7HwGWVxKhpXDz699KoDRQFEomFgUIhMdBARo6oHEPMOIKlTWygaZjMWy5t28cxDDJdMMpzdrMx/SwhVBkKMIRJhsbAQCMwkeQztQTTE0dWp4cxTZMEEgNBQoqBxMSioMDCpEChUJiYKBQFRfUTsjrJ1P/sgMFMALjvAD8CacvkJhdV1BQIcvLpLS0oAH1P9J91AhsLPX2uMuUxK2cyp05Rmn+hM9alxQW3zsWgxZmgQ9v2CCwHyzQRUqCkYIxmK415dbDPV/dvczscEwGFKMhQuFi4mOTTZEtXxXEBCFycsu7QklSkKDTGTMQvjb+o6hBjpgI5MuTyfR+dFBnZ/2QAYabemaR+6kfQIcSPsizKO4/yMqJR3e4/2gEmBi6muXppNEVlvgKJhUlGhqzMwqy+Cp0RiwwHC1ubhCJBo7G1iRCSnIKm1pwzbR4N2qw4Hr5pEVgOTcvFNk0QIIRASoFpGLi2h+3VONQ5n9l6m9++c5WtLCNVuoJDjxKYnBxbW7g4DEWIRmNiVlG/PKEEgkAHDMQQBxuBmBp1garqhmIKzU5Og9LBNSnZd0yTjOqEmcC6fyJS3x9VBxCVwat33SQxfWSCn1tY1bFfRn45k0RMHlMUlSMYlTHYU4extUUoomnEm5wONe2TkAKQihxXWzgqYo4Cx/IItSRGkZPTlCanHY+nGvNcaM3j2WXkFkIghcQQgprrUWvN82q/x99986u8PcrpZiFSC5TQFBQY2sTHIybGwCQnJxUpnnbRVR1gYzEmrNIyQS7KU87SFpGIp0bv4ZKTk5Ci0VhY5OSVE8npKTMpzI1punSva0yc4junSe/tM8GwLPv/+qMY+b+T8cspAkNl+AYGJhJBTjHF0yfRsK4DEGWaoKpo6OC8KwUqRIGtbQpRYCBxtE0hFDY2JiYWdplPqphAG/Sky56WJNpgpDWxNhkqya005dpozH7cZ851aXs+wpAIw0AYEtuycAxYCuoc6yxyvXeAUD69YoTUBi4ODjYFBW5lvDYmSihsHDQKB4eMnJQMu4r+Ph65yDGrz6JGgI1FToESZbWSU0x7FAbm9GSchAregUZNDJ8Z1Gv2cbsKNN/pPt13gO+5iP2jkQw1xV3KhKgs73QVycrT4CgNkhiizHlNTHztoYXG0Xb5zAJc7RwZ/hSfMbEx0RRIDBxchE5BKgzZxhMBsiqvShMxcLBxhUeIwWaSc3NwyLxnsVSrI6TENA0Mw6BAE8Yhi0GdRuBxq3+ImddJVYaLi0JhVVFeVafXBP3RVZqXkVeub0IV2bOq1nFwqsfM6hMSCCGq57BmYFumzyfeZfSzKaeomnXynuJ/gpAV7/Ga4EfCASZNJz2T+siZZGQCO06cQiKxp8iHxkLiVpFdIvC0g4WFh4tAkIqMOd2u4MUy2/fx0Ghcyu8tDc3GwSIjxcQkQxEQAArT0FjUAMGIqGqMSUDi46Eo8KoTA2FxUGiujfZYDzwWaw2QAi0gVQW51qRZzFp7gWujQw5jjcogJsLHR1YIVInqSHxcMnJ8XCQGFiYuDh4uPj5iBhlSFKRVbVOmQAU2pcNroTG1hRDlp2piQIVEzX7+egYQpkoLmQlIE6hWvQtCvu8A33W+zzTqHxHMFBq7irRH3dQJbaBsUnk4VbSTFXZSVMbsVBChhRLF1NgnJ4iDTYCHrz0cHGKRICtjLvPlMu2pUyMVMUpIXO1N06w6AQ1dw8fFEx4RcRVjLQIdgBBEhc1wnHBmLiBwXAqhp101hcbQCmUKXt7dQuclzuTgUtM+bVogoKYDxiKaojcBPiZGZeRlb2NSCOsqFWxSq06I8vtSkVGIYlojuNrFwkZMEaUSCJBCYuryxFAzaecsV2li/BOEbPLz8N7kMv1IOEBZfFE1oGY/eKo04CjiT9IBW1s4wp4mQBIDR1toAU0aGAiyqvAVM4WehYWPi61NfHwykZOIlNKU3eq4N1Fo6tqfRj9Peyg0vnZp0CAXBYVQFCLD0w6ZKPB1FY1Fwrzu0KTJbhoi5Jhz8/MgQZcWhBaCQikcy+CN/S5JYpGqHC0KAgJCIgSQiQJNWY9I5BQRsqo8vq5r1KmRkFKIoors5jRQJCREIqapGxgYpCJDi/Izj0RCIlIsYZGLsv9RiLJemCBnhi6bcUJQBQ5zmm5OOuX3JlX3HeB/JoZ/FNH1u04BUR3TVLdEV3h3CRwmIsPEwtUOAk2NWmmkeFUSJXGr479OvTIKQVu3cbCn1YSLQyE0UlevRYCvHTycEjERZVLmaBuJQUqKEpqIhByFFiU64+CQk1dpE4zECI1gEMecnvOpu27pAJSOoACE5uW9bfbCApB42mEsIsYiRGKQi5xA+yQipaWbjEWIpqCpazjYRCIhJavqmPKUcKrTK6fAJ8DFQQA5eZU62dO/l+iTqkAEiRAKqTW21vhK00EyJw1ypUjFvQXxBJae0Dms9+BJ8J5vhE26lJPUZBaGdLTEVTkKSSRUeagLszqwLazKoI0K/DQrmsAkUrZ0eRKMREhKXjlDQUKMWRXLAT4RcYnzIwlFhK0tEpERElVG6ZKIlLGIKiTFwNUugfBJSHC1O2UOuRWKk5ERk2BjcTuNeGVvh+Vmc1p8V55MlubkeUGmBAijwt+rCkCoqtAscHCIiDAxcLQ57VA72iEVCTllIe/j4WobJTRm9Z5MavTFAAGMRYilDZoE9BhXTi+oY6JIaQiDjuXRsW3mLJem5eBIk9eGh3wp7FKIIzDCeAcXKb+HHXXfAf4DHeDexlZZEIPQggXgqfoCtmHQKzJ6eU6oNKNCMVAxtiqJx7Yoi9eUlAXmcLVTNXtkWeDqBFeY1LVPTwymja+UhKEYYWoTB4chQwAyUWLlFhYSk1wUFSYfsqznsTAZMiKvGkYZOWblkjkZEk0iMnztYmIRa4fL3S7P5ymubU+PAAGM8pQ4zrCpEZORioKYmKauY2GRkpcurcvTLNEZiUiJdUImUpq6RUqKh42nPVJSLGwMLeiJAUWFKgXax6JewrraJNMJplDUTViybTq2TcO0aNsedcvBEhI0KK0RWvNgvc3lZMRtVdYeNgZ5FbjEtALhPdc++5GjQpTxXlDT8HRtjodbiygBSggyrSiEJtOKcZFxkMZsRzG7yYgi80oWvihxcYmgK4Yk2mTCiRyKMY52ylyYnEzkFVZengopGXkVbSWyLCCJmNcdclEQ4FWNMQVIHG1iCINC5Bha0BXdKY6lURjCpNAFhVTsRzF74Zg1p0zJhABVKLaGA4YpuDjEFfrU1M2qtigL8lTkhMRl40sLFIpEZNS0R0ZOSERb14lFQkLKAV1q+PjaYyTGFOS0adKjjyoSCjNkPtA83Wyz4gV4wuSe4K3Lv6RZileADSjDYtVy2YlzDGFM6SEZqkp85HuyJfaedIDJSIi6h4ympw0woaEu4FjQAK0YZxnKNHAsG1OAKaDmuKzVGlwUEOucgzjl5nDEndE2W2mfHIFLjUxkTMjJNV2vgD9NKCLGjOnoNi0abIsdmrpBTs5IhDhYSCR1XaMrunhVapGIjFTH+NRwcNjTI1zssjGlHVKR42mHSISYukzOXOGSktCNIxZpgRBoVTCKIq52u3TzAlOOqWuPVChykTFiTC4KajrA1Q6RSBgwxBFlpNdCkwtFxhi76gO42sUQBiEhvg4qGoVFTx+S6i6LvsXFhTqnOx3q0iRNM+Isp9B6St+Y3I9hHLGoDT66cJwwifjccJtjbsDr0YBEiOkgz2RSYtJBvu8A/wHXOz+oSc5f5u4GttCsmRauaTEnTZ5uLPBadMjNdEzgepjSIEeTaw0aTGlwrF7nbKdFITV3x2Ou7Pe50d+jnykaoo2Li41NRlzBoyU9QgmF1opA+2SkJX6uPUwkqRiSiDKuJTpBaUmuMhIxxhBjEqHxjQJHWiQ6J81zcmUxUBaWNIhEhi1zbDOj0AlJoUiKHI0mTjKGUcS13iGFMnAx8fCwqpOqQYOGrhOKMUVV9B6K/hTfV7rARKKFiar4pAKBqQ3aog0iZ6T6FDLm7KLHB8+c5oH2PN2DAw7DiF4UlYFegJByhocKg2jMhrT5sbnjdCyXyHJYTof0i4yONLldkevUDGon3qMo0HvSAd7JLTkisZWoz6KwOOY6GEJyzK1ztjHP8UaH10a7fGW0S+ZY+LZzxAkSEKmCKMkxpcHxWpOH5hdIDcErBwe8emub3jAl1Qm+9MjJsLTDvJinoCAhJRQxrraJRVq2hXQJAcZ6jInCMxVzrk3DN1kKlmi5Lp5l4VnWlP1ZCBikMa9vbxKnGc+dOUPLsbGkyddv3qAAoiwjzQvyXLE1HtKZa9CZdzkcZuwN9yA1GRchgaiRiISkonVoNA3qONqiICcXBRETeNMhp/x/ZRQYQGIe8vBSmxcfeoKnj5/GLgreunmT/SgmLvKSonFPD6Y03+54zCnT5ycXT+ALEwW4zRZrOmI7j6kbJiLPEaKEpiscbHr/xL9nuu2+A0wN/ijqlzxIPSWtmbJE8FtOm7plstpsgwRLGDw1t8ZarcWn929wkEY0vWAKKYoqgOVacxBF7Idjjs/P8b968YMMs5iv3bjFVy/d4vr2DsMoZFGuIEXAnhwSijEpRdnR1Rmh7hET07FtTtZM1utN5v2Auu1iG1aZRAlQlQeqQpSDL6bBstdk6WSDME9oewF5rhhECRQKyzQZJClCwyhN2Y/G/OzFJ5hvNUlUzijP2OqPeGtzi6t39rnb28bIfDpigVDE5ORooWjoGkprRkIRiRGWVuzrA1xlUbNtTq41+OTDz/P4sZPorGBvf4/BeAxScGxxgWEcsj8ckhclvj9Ne6IxpyyXTy6fxpdln0EGATIIWFAJ7dEhG17A9UEKwsbSgkRk0w78ZCbh/gnwHwB9mhUvM6vwZxsLU5s0LJe2TqlbNm03oL28gpllZKMxWsB6rcHPexf4vd3rXI/HNP0achrKBAYa25IV5i64evMm860mP/7ABT7+8AVevXuHT7/yKrfubkMxJo1H5NrEEz6x6pMzYilQXOh0ONGaI7CcMq4ZEtMwsCwD0zSRhoSqmRUlKWGSkkVJCQ9KE8s02RqMkEIwzjISDZZlkyjIi4Jr3X0W6036h33G/RGuYxN4Dg93Orzv2AYxiusH+3zj6k3evLbLoD8i0wZKluxSyxC4IkeaI2qyIBqPWJlv8XOPPcBzFx4ijWJu371DmKRoIZGGRIqyz9Gy6khDcjAckuY5UghGScKqdPjk6llqhoVSGsNzEM06aGj4Pm0/YN2vIwb7pBQgZNWjUdNR0PuNsP+J4nfCPDwiLR+hJjXhs+zUWTEKzjY6nJ5bYm1uAek5CCkQRQ6GwLUsTjfmCNOEW2Ef13WRhiy/RwoCz2Wp08RzHRQwjGMO+n2SMGJjbo5nz55lvVmnaRssuRZxGpMkQ1briidX53lqZZ31ZhvXsrBsi1rNo1kPaDR8gsDD810c18ZxLVzXwvMcXLckr4VZzjhLifMMaZoYpkUvGqPQdGp1CjRvH+xQc12Ozy0Q1DwazQDHc9BSEGcpYRii04zlWoOnTp/k8XOrzLVdxvGYw/GAlIROI+HZjRbn2y3GecYTqxu8f+MUy/UGozBkbzAgUwphyvLLECDLL2kIHNtilMRkRUGSZzS14KfXz9F23PJ7LBPZbiCsiooiJOOsPLW+3d0nEwZZNWcwm/2L6R297wD/HtYPUxjNxMLRJTZuGyY1y+C4Y/NAZ5EzCyvUfR8sieHZoAqE0mAILMvkVHOeNEu5Me7iug5CCEzLoBH4uI6FlOWNl0ZJtYjznN5wxO5hl8EoxLNsWq7PUi3AkAWrQcADiys4loU0JEHNo9NpEAQupm0iTYkwJFTPiRTTvxuVUVmWBUKSq4IwS0i1oheOWW22yFTBne4+ge2yMbdAve4R1FwMy0RKgZaUTjx5vWnKeDTGyBRnFxZ537lThHGfOUvzU+fOs+DVquduMl9rkClNoouSeWoZ09crpKDi7VV/L79MwyBMU1SU8LMb51j2gzKdlAJR8xCBWxbJgBSlc/bjiFcPdhlqUOKIdToZORUzXF19PwW6F+mxq/E9USkkSEwcbeJiEQE1w8fTsOwFtP2Apu9XkauMYma7TnHYr44TiSUEH9k4g7Ep+epgh+W5Dg3fo1n3EVJOb57W1Y3XGrRGSgMlJd3xGENK2r7HC8dPsT8echiPma83aNYD6jUfZGXogKxyrbTIGcUpSZaRFQVKKbSGotBkuQIhCDwPVyluHO5jmgZRntKPxrSCOov1BoYhSfICFcZYpoEQmizPyfKCQhWgwTZNfNvBMS36eweMxhEPNjusrJ8EBYfjkIVmA0NKYqVAChzHAkOUUV+IMscXYhqSRZUqCi3wPAdV5Hxk9STHGk2KokAKAYaBrntgiBKyRSM0uLaNbzvYUoAqeVkTwp2aNsLKwPZeoUmb76XYPysy4kwpAwUuDi4ebauGbYzpuD41x8W2LJACYZSpjfBdyDP0KJoSywwh+eD6adLbitsqodOqVzdezBR45Rk9cYY0raZkq7xYSoklDU7MzxPnZUM/KXICCYZZRtC0KDgcjRhGMUorHNPCcx28wMU0jDKCa0jSnHGUMAwTikyz2mqjhSBME1ba89imSaY1hhBIy8AP7PLUADyt0VqT5zlxmjIKI/aGfYpcY+hyAGi52cI2LeIsxXdtMmWQKoWlJZlS9KMYx7NwzCouyxLfn0Ke4miW4trWNhfsOhfnFtFalcFGabRnIRxz+jMlZUliWdaUSGcjKICEFLsazn8v1gDmeyHyH+WGk1E9C3Q1cC40UpsY2qCQGik0gePiOQ6mZU7TDGGWqYHRDNBpii4KlKzUHKTkY8fO8K/efo3ruzucW19DV80dZvjqWle03rwgyjNM08CzTQLbQhcKFLiOTVoo4rxgGMYoCXvDAVGeUfc85poNAq80+mlRL47Ke8s1CQKHepLSH8WEUUZWKHzHxpAC2zIwDEkjcKnVXGTlqILyhFJaY5gGrmvTrNdQRUGUpAzGI/Z7fS7vhywEDRquhzAElmHQ8H0MyyTOcwZhTKF1GTBElfpM8vLqdUohubt/gDdO+MDJM6U+hSg/Hy1A+zbalEcwl9YIWaY8SZHhSYnUCsTR7LVFCc/Kqro7EiP4j9ABjCmDs5j+/6TktaCi66py7kmXHPpc5NiGAVrhWha2ZVXjhKLKW2VVnNmIho8ejCmEKAcdpcAUEstx2R2F1Ho91uY6R6WZmJwApQXkWmNZFq2aRytwsA2DKIwZDOOqKyoIs5Rbm4ekumBlvsO5lXUCz51GUz0lcN/LlReAMjS+7+D5NuMo4bAXYhoGnVaA41j3QI9KKcIwIS8KDCnxXBvbNEsHVhopTGqmSb3ms7I4zygK2er2uHuwRSAdTiwv0GrXyJXC0hZ+4FIoNU1fJimQqPIfIQSDMOJuP2Td9ugXCYdJTpSmoDSua1OTdWryyClL5ocoUzM0jjQRFXGknGAzqoGaksKeV/d98h6/W2mWH1kHKKr504mBlJNYNkKXoiMObjWkrqbTTUORIQVYaOqOh2NVk0tVwSYkCEOQC82OzuiO+4SqINEaQ2scBYUh+fFnPsbLl19hbzhgqd0qDWlKfC4t1bIMFucb1DynshOB7TsYcUaa5dzuHbIXDllfmufRtVXqnn8Ea1RGNHl3QlcsVilI05Tdbp/BKMKxLOZaNWq10hGEKMcip8R6IE0zbt7dYzSKQUNW5EgDOs0aqwsdPMdGq/L1q4pGWg9qdFpN4mMZV+5ucelgm3OuoFOrIZSq4oRxj8FPT0IhyIqC63tdnnvsWe5cf5uvRiP81VWClRVcv8ko07x+5RWeQNHx62ilp89hGJKG7WIaJnVchI6IRFwNIpXEuGKGsn40M6D+40uBxHSKlGq8MEMKgaMthmKIRNDWDSxMQsZ4eNRlgMuQuuOWDiAnrfoKvjMlW/0u38g0pz/+kyzUPIQlUElEuLVN8/Il6o7Fx5/9IP/287+L54Y0A/8ol62yonrdOyJ9SYEQEqEkvSTijbubuL7DsxcfYL5ZL6N95SSiKoIn9YWuSGOFKrizu8+tzT2ytMC3HSyz7IcGgYNlm9XPyRkHKNOUdjOgXa+RZhnDMGYcxtzdOWT7oMfG8jxrix1MKavfJdBakxYFtrR46vwZuknEa2/fxD3scnp1Gdsyj86jd54AwLW7e5w7eYEz62usLswzd+I4zRPHMC0bgck4guHmDWyrCjpSoKWuinKDWpX++dpFCANbl0oTuZjIcZXRv2TImvekQsXMyfAn3gEmypmq0qGxKrE/iYGlJ7wfm5gUHwcHk0Rk1IWBZVoYhjHB3yposHSCumEw75icf/gRfKcq8gzg0Yd5+OnHGd7aRGh44ann+OI3PscFzy6NYnbQtZqJFVogZBmpXr+7yaU7m1w4sc659TVMw0BN6ojK+CeRsLRhgSEMeqMR3758nW5/TMPzaTfqtOo+zYaH7zsIQ6BF5WRSzn5AKBTNpo9tmSilWVaaPC8YjxMO+0O297qMwoiT60v4rlPVMBXuLjTjKKFmO3z4fY/y5p27fOP6Dc4uL7HUbh7VQNVpJYXk1u4+Xq3DM49cxDRM5s+exFtfKR2rKOcQ7l6/QrB3l8bpU+XrluU90EpjGAa2ZZesXDTzusOB6JGSkFVz0iblZ52KfDrUn1bSMrPKfH9iHaBUJ9NTmT49I1cCUAhFXdewKslYHx9bG4xFxFzhYloCa9pp5egIr25k0zBp7N7i9tVLnLv4AFrnpXaBIXBWFsE2GV2/w7kTJ+iNh1x++9s8cGy5hPfu6VZKDCmJkoSvvHmFME740JMPM9doTJnBciKGOOsAFbYqpWRrr8urV26gc9hYWGC+XaPV8HA9G601o3GE69i4ljn9uakTIbEdh26vT6PmYZpm+R5MietZdDo14niObnfAna09VhY71OvBEapVfSxZkZN3Rzy8scb6+hJf+NqrDOOYM2vL90Cf/XFIL1H89Ieew3YdrFYD7/gKwjDRRVnHjKKcu1/9Ag+bFkKDlhXfQwiE0BiGxDAtCq2IibGEjYNJQU5RdfRzimp+wqiMXb0DCJEzidIPo/n6xwB3yhkFBwMDFxdPe0gkjnYq1r0mIiIjr/RubDztIgHDNJEVjj/5mrE9Tvk+O1/+Q3rDMcIyKoSoRIvcpTn89UUwJU8/+iiLS8e5vr13T0EtpMAwJfvDIb/zjVcwLYOPPXWR+VYDLTRIkIaommhi2ouYQrKG5MbmDq9dukHDDTh7fIUzJxdZWW7h11yEFPSHY5Isx3LMaRNq9v0gwHYsvMCnNxxPnaNQijTLERK8wGF1bYGNtUWSLCdOUuSko1vVR8KQaCE4PBxR1wb/i594kdCVfOvazXKYpVKjeOv2JvNzizTrAdK28DdWkK5zdMJaFq988+sU1y7R8QPQalp/ISazzOXvMrWFIxwO6U6HgTq6TUPXqvFUMRUjNioViwkCKKdK2fzJc4CJSJKqilsqdmc5Syuo6QAflw4tVGX0AsiFpqZrZEKTqEqvTIoZ4xfTClYrRd3x8LY2eflzn0FJY2r8SIEqClSRIwyBUgX1oM5bt7YZhGHZGZYS0zK4tXfAH7zyOmc3lnnhkQvYjkU5lXjkJEIedVJnv25u7XDt5hZLnTanjy+yvtomqAwfKUpeUF5QC9yy8J12XwFRQY2iTAWCoOQsxWk6ff4oyRjHCaKiLQR1j/mFFoZllJ0UQ9z7Oo3SoQfDkPFOl5/+yDN0TizypUtXSfIcwzA4vjzP5etX2e8PygK81y8RrOq1aaE5dvo04vxDvHGwR1Hk1Sx0dQJWp2KqcpK81B9aYA5nIgVTBTuzmqOY6Mupae+nvPIfYvT/oTjArIaPnspU6aojaFYaDiaJSKfKbhExLZpYmFgYeNphREi3GDDMU6I8rWZnxTu6mOVU2KsHu4QPPMTpx59CyuqonhSpRnWrpCAuMl5649ucXV+gUfehivxv3trk61eu8tzDZ3n49PEjpMmQU6Of9B/uacQZkru7B9y5u8/J9WXOnF6iPRdgWEZprGZZrMZJiuvZ2I5ZFdli+lZK5uqRtJSUgmazxnAclVNkpqTe8FBaE6fZ1HGkKXF8+x30BjGN4CXHRzKOE3aubfPxZx/lwlPn+NrlaxwOx+x2Rzzz6BMsznWQroXZCGb4QSB0wcb6Ms//6f+E9PH3c2lnp8RuJNOpX4VmEEcMs7ScnNM2vvYxqw5/QkoqUpxKu4PqFNDvoL7/MFGhHzgXyJiZC5qtA2oEU0lCoxKucnBo6xa5KLB0qWxWSnpkxMRIU2OJjMcWlpir1fDsmV6AKUmLnJe3tpDPfIDHfuKTLCw2QajKaAUYEmGb2PNNijjByBVz7Q7Xbt9Gq5zAc/j2tVtc3d7ix556iIVmk0Kp6oSRR/0GcZT3y+rv0pAc9gZcv7nFsZV5Vlc7FbrDNCURUhJGCYUqkFLi+e6UknFvKjczRiLAtExG4wjTkNi2WcKytkmWFVXeLWe620dfk9Nx9ktKQV4owt6Ixx87h/It/sVvfY6F9jKf/OjHMA0DZ6GNd2y1fA5d0hzK07XAFIKFE2fY3u+R7tyhWW9AoVCFYpikfOvuLT539xaOaOLhEZPQF4Op2NiRWGWV0lU8UVnBovKHvLvgB+4A4h1SeialxqWhDWKR4GgHF7cUmCIjFWmlUlZqdsYiJhPlJJbrOCATTtfrLNTqNDwXWeXhBYpXbt/Gf+oFHnn+OWyjKI3fkNPoTZWfF2FMtL1PkSQsLixQSIMvfO0lbu7s04uH/NwLj+NYHrlS0xNmEqEnJ80EQtSVUaVpyp3NfZYX2iwttcrfJ2a+t+pKD4djbLtcn+F5zkz0r5Cgdxlx+fwIiJIE33Onj5mWQVEoTNOYAQOOnEjIdzhDlToKKchyRdgb8vhjZzBbAa++cYOnL17Ec1xUlmN6DobnHsHB1aGkC41EU18+xo1Ll/CLBNdyyPOCg9GIL1x/mxsHOULY0x0GE2DDxCIRSQWGlqlPUekN6UoF+51QqPwBzxL/UGoAPZ0PhYmEXiqyqdhrVv1nVnIlEkFIRC4KQqKqODLQhSQuYHPUozsekauivNlS8vbWNvrEBR586mkMXQ2mzxjf5M8iihhdu0URx2AaaFVw884dXrt2k5SYX/roUwgs0lwd5dCVAU0kS/T06C/fXaE1w3HE8mKLxcXmUZo1hWlLg8yLHKUKTKOsM6QhygPFkNOTTM4U1qIqjrUA33fJC1W9Z1GlawambVIoPeOkkwL43hRx+vhkvNSQxEnOrddv8skPPMHzH32U3/rcH5IXOaZjQZFDUUwRpVmgQeuCILBYe/+HuHHQo9CKVCkOxkNu9bqkFYAxEH0UVErbBQ7WVKXOxi67+9hT2ck/ynp+5ItgOVV2q8YatYmpDUxdqpjlFVGqpuulwFQlZzhmVIk55WQiI8tzHG1xGI05jMYMkxghJYejAVvS4cH3fwCjUp+ZQk5Cz7AcQdoWwcl1aseXy8cMgwLBseNz/IWf/QB5bhAnWZXp3NspPfLhd0jA6oJa4NBo+jNpx5H9TTKnLM2wLLPqr1UFpBRVqn5UtJZ1QRWtq19rWgaOY5Nl+fTxsvtaOsrk1RRKTd/zPSlVpTg3oTxP0jZVKPav3uGnP/wERkfy6a9+tST/tZtgynsg5ll1Pl3kLG2sodZOs9Xt0o/G3O7uszuOMIRNgxo17ZFWk2qIUlx44gAFqlTvqyRqMrJpYSyr/+AHv0z8h1IEl5i/QYCPhUUsEpRQJCTUCOjQxsSojsdyAYSopsH6DMkqDfueGiAsh+1wTFLkhHlGrgqu7Hc58fQHqPk2uuKjHHU3743e0rZw5lpIx8YwDL595QqXbr3JX/3FD+GaJq3A4NR6A9uUHNXZ4h1/HuHnWmukKOcPJunRNO2ZGf8QCNI0w7FLop805Mxzinv9650kwSo98jyXOMlmojkzKVKZ3iVpRhgm9zhJ6RDvrg981+SBc4sszAU4YcIv/9wHuTO4wzduXkO6LkKUsOaRMx29N0TpH+2zD/Hqzi47/S47oyFJKvFFwJiQvhgTEiMRJEQcih6B9gnw75Fd97Rb4f9HQXIirj67t+1HshE2aYAYVZ938qbquk5CUsn06akvWliEIiQjpUmdPsNKDl0y0iHD3MbRKRiSXApu7O+zZfs8vLKMQFVF5eTmTxLXo1GbSRSz6zXe3NvjX/7ev+VXPnyOCxuLxFGKt1QjTBQ73QSqGuCe6aUZ4liWFSRJRhA409RiooNwz+lRFZFKa2zbIklSDMOo6oL/ELWEkuJg2ybDgaJQCsOQ0wxBzzBGXddhZ/cQhKBWc9FqFiY+kjZBl6mXZVs4rl1KwZuCX/xTH+Wf/MsvsnHxEU6fPI4oMrQQqCQjPRygU4WKM8JRyM3bt7j+2it0DEmoFLeHA1RRqleXxjXZrmMSkuFpi4iQmg5IREpOXg7qC1XR33NcXDLSmXVWxfRE+EEwSH9gRfBsM2MiRVjJTE1nfCcUNLs6GhNiNJoxo+m2k4n0n66U2Hzbw5IZZ9tt5mt1mq5NOOpx/eoleoddiihGRzE6SsiGI4o4wax5CMuoUgCBYVnsbu3wt/6Hv82LD3T44KOnQely8EQKDnoJ+7146kizxeTk/4tCsbPXx/dsHMc6kjScIZYJcZSHaGA8iqjXPPKsnMoyLfM7QAXvOAPEkYNIIYniBMM0SvrG7BBLFe6lUf7und0uNd/FMI3Zp5y+Dw0YQtBouLiejTAMtIK5dgttSf7w01/igQcexK0KYZ0XRJv7bF65zktf+hJXvvZlxLXLPO67LLRb3Oh3+YO3r7MfS0ISDAT5jEqoWd3zsYjLk7gKhCYGqUinAZJpf1h/B+rMj1AKNPuCJ0spXO3i4U4re6fSsAdNSFTBZjEJGQEBtrYrLrmDWe0cibKMVNhcPtghUwrbcXjx+HHep3Lcb73EtX/7r/jcP/51vv3lL5MPxuXHbxmovKAYR5AXjDZ3+Lt/++9yoqP4sfddQKkju8sLTXeUYlkGhiGmVa/gCPLUwPZuF6HB952Z9ypmCrd7V5tqpVFKlcMxYvas0Pc4QXloHf38BC4UlKmObRmEYTzThOIIqaGcaKvVXFzX5uad3ZIfVE36TPzTkIJWzaZVtzHlZBBOgyoohkOevXiGVk3xW//wn5Lu9VBZjrRM3FaD3mjA4aXX+FDg8sHjx1haWaSXJWz1uuyFIWMR42CXynqkpKRVANNkIsXVDq528bU/lXes69q0A1xUJDm7spkf9FrX7/sJMCtide+LF1BtX/HxsTCpEVSreapmmdYUQjGR7o5ENGWKTlaSoqDh1oiSQx5cWi4HQzyPwHNYcl3WXY/D4YDaqbO0Ox2suQbZYES8e4gQgrQ/5Df+x3/NnRsv85d+4gkc80jOGwFZrpBSsLbgkSYZo7hEXRxLYpqSQmkOuyP6vZDV1c40wh6l5TOcjJlOaVEoBoMxrWYdVZS9BdM2SzcQ7wj+70q5SuOXQlIUit5gRLNZuxcjmR3uEeDYFptbXbTWNOs+likwDYlG4DoGZ4+1sG0D27amNGytKWcM8pz1U+t85nNfwc8sGsKiyHLSwRi7kPR3tjnVquEutgkR3DjY5ys3b3CpF6KVjdSShBQPZ5rDmxXXw8GkQR0Dg6EYVeOSR0I4SujpYsK82nRjfAd49D1ZA7zbW2cHoEt9MjEVJpelarIol9CBIBQl7bk8ClUljWJU3WCfQiik0ojcZjtNubq3TavuE+YBDc8FzyLvDYhdn9MLS2RJRn5jC1WUuLbOci69fY2vvPxl/srPPYFrOVPDn4xDmqZgoe1UjS9JzRHMtXw8R7J1GHPYT7h794DlpTbNRslNGif5FN6dRmRKg5KypAlnaU6W5ZimxLIMikIjhURpNa0R3uUDVVojDIElJVJobMtkNIpJkhx30mh7x0ynZxvUfY/lxRY3bu9QCxxWFxscX65XTTgD2zZwbEkYp1iGwNIWWkrAIA0jal7Ahz78GJ/5vS+w1OzgHDpoDY7tYHc6DGxNw3Pp7h+yG4Zc3dklTco9BQUZDe3iCI8BYxJSBmT4ePTEgIiEjIK6rqGEqk79dJoal/sNrOokySh+gNNj8vud9kzYfaWK29Hm8mrHyBT3dXHx8CoekCQWMQ4uXXpV/mfg4ROR4GmPfXFAlz4jQvaTHqmweW17k2Ecsx+NUUIjbIvQkuB75byw1pCV+jRFVjAejPl3n/8MH33/aTp+jSTNShhSSrJc0x3EVFw3DroRSaY5u17n5EqARjAKM+5s7mNKwfJCnePLAZbBdChlNvsRQJbkeJaBbUp0ocuC2ZN4Trm+whAVDjLTaBIzBfQktZdC4jgmTd/EMCSq0IxHIYaU027tJA0qndjg5EqDY2sdbMvk6o0thuOUYZjQaTi06zaGLjBEmZbduttlNBhTxDFFGqPzjK1rd3jg+ArNJYdvvPk6UspKPMDA9Gr0VEGaZdw+POD1zU1SlePKBHQZz+s0EFowJsTBpE2DvFq/mlYEORMDX/szqTDEFTXa1OY9G+6NH1C2bn7/ParkdJdKbmZVySt87VVL2DQ2Fm3doqj2Ux2ILgUFI0bT9aQGkj6DapiuhMhcbDzhMMwGGEmfN1K4uLODbRu0A495p0FsGiSGQbffJ80SRvGI+cUF5jsdfv/LX8LxIp568El2bu1yasWnKDSDMOX23hjXhJpvczBIub45ZHHOp1F3GUUZWwcRewcDBv2Qc6dX2FgOaAYmewdgmYKsOLJ/x5SkuWI8DjmxUmcY5kgpyNIC0zBodxwOswRDQp6/c3eKeFcxDJpmYFJzJfu9GNOQHHaHLMw3adcdAHqDECknNYrA9y1OrzfY3lng1bdusbvXxzIlgWfRqjv0BwlISZYrtvbH7Hcj6oGN75R8/c39MZG+w0c/8Dj/7H/8PDXL5mBrG1tI0mGP9bUFdkYjbh50eXlzkw88/AhRkfMvv/wWyvAZi6SUcadxT0Bs6yYjMa4WfYQUFNTwySnI6OFpB0G59LucExA/UGFd8/tp+BMi09F6zHLDoF0R3sQM42/AgEzk1QbDrGx2kWFXnUMfDwuTESFDMcKj1OwckGGqlONNl7V2m1c377DSbnKn36Ve82n4LsHoFlc++zsUumBnPGLjiaf5wjdf4utvvMRf+ZUPsH3zkDBM2TqQjOOC7jgnzxW2KRhEPZJUkReaIi/oDVPu7I056Mfc2Txgcb7JxkqTpY6HaUhOrzc4GKTc3g3xPZuaV44bvnp5lzxPmW/5+IEiywoKpYnjhJPH6owPBbZr0wg0vXFKlOSVrEo5PtmuO+SFojtMaQQ2y52yEyykwHYsuocDkjDF7bgcW22wd2BhGgLXsbi7NyZOC+bbHmdPznN3q8uNO7u0WjWubw5Z6eTs9mKitOTh5LkiSQtGUToFnZSC9PYe5+fbnLywwue/8nUeyTMeXVykNddE+z7f3NrmdrdLHCfIRPHBh87zys07XNpKGcvxdKRVYtBngI3JWIQlLCpiajooZeZFRo9utUywTIkmfQI93eOcT8GT72dB/H0rgmdzf82RkvPk/8tGWEmAS0jLKFC94aTCDMp1RHalvZ+WrXNtVwvqSsexpaDj5fzZ555hpdbiazeu0/YDTFNiWibL7RYn5jucbjc412yQpBlvXb3Cv/nS5/nYBx/g9OISW9t9cgX9cVnkKlVqYBZKk2alho8QgjAp2B+kRKnixu090jjjzMllzh5rUg8stC55OKrQ5Fpwer1Jp25z0It49dIdTm4scO7UIq5bcnZu3T3ANCXnTy2wf9DHsixOrDewrRKKWWp7OI5Fp+lxbCXAlHA4SKn7FnMtl6JQ7HUjRqOE3b0u7VYNx3WmaY3rmjiuSRJnHPQTmnUHz7E46MXc2Tos5wt8l94oJc0VSimK4p3pW/X+ESiliYchZx44xRe/9i0umA5Pnz2JOd/m1Z0dLm9u8/KtW+hCsVJv0fBcTh9f5ZtXb5EpA0dYVfQuCIlpUSMmqQZkcoQoeWEAhqgW9pFRCDXlBmn0dMXrRCL/PVkDTPbXmjP7ZyfL6SaL68aMq7VC4OFV3d6cAH+GOSqrN6pLxxDlkERKiRWbKuPZ82fYaM8zGIYs1Rq8tbPFQRhzZXeXW4eHCM8ma9fRjYBHFxc45XmcP7XM+y6c4u6dw0qoSqNncu7J/K6QRw20vBKyGgxDdna6rC53mG85+I6kP0zJCxiOc7a6GYFr4khFnhfsdyOiKGVtuVWiN1KyOBdQ9x0uX98mzaHRajDuD0AVzLVcTm20WF3wOL7ksdB2MatZZGkY9Mc5t7bHHA4StAbbNkmynF5vRJQUHA5T0kJzc2vMW9e67A8yDgYZr1/rc9BPWF9t0W7WuHV3j6zK1SZiAOKdVdy0aVeeDoPeiOywz/PPPUy/yAkdm1txxBtb2wySmCjLmWs0kYbkzu4BD68d47EzyyQ6JK92i8UkzNPE1U5VD1a7lrU53VA/pzss6LkyZdKiWvadTiVVJrWA+D4vXjW/30XwkUOULSwTY4rz5hTUCKabDEcVQtCiMd18nhDj4Ey3lWdkFCiaNOmrHm5d8dGHL7J5exOtNKfnF3l5+zZXdnfJ1BwHozHvK06y2e1jS0ENg09v3+HpF84Sj3LSrKjmfGeiiWZadFaN46PZXg237+xT81zarYB64LC5F3I4TPF9h3FckOaaLLeouSWseXurh0bTqtKYPC/I0oxa4PLq1Tu8fWOXuU6dOE4plMbUmjTJMVyDMC7YOhjjuRZRWqC0pihg+yBCCkVeKFzHAgGH3SGrYczWnkkYF+z3E7I0rwp7wXCcMgoTXEuyvNji9Su32d3rsbE6/w6k7o+6oRqEZvvGFhdOr/OPv/Ia+q1LYBgMooTbh13m6w022vMIVRb5Bzt7/MTjj/DS23fJM0UuCnIUETGGMIhJCfCnbJ+sivgKVd3/EgEytclADKfQilmZqp5Sp78/ahLm9zP/Pxp30dPRx8nKoXK/LlVJa+Dh4uKgGdKljwBaNBgxJqqWxznV0jqBYMAIpSM+eP4BakpzN46xLYNCC0zT4urODguNBlFR8Lm3rpa1hlYM4wSzYXFuZZnDbjidJHunZOu90PsRnaHbHdLtjrhwehXbNtnrxSS5QmlBPEinPJ1hVLA7yEiTjDvbByzM1TEti5tbQ5SGwWCM5Ti4ts2rl7e5eN4gKwrGUY5INbe3x3ieRZxpwrigH6myeSWOmmi5KtmZlmXiWCa9/oB4nOJ4GUlWHClkaF0290S5wytKcxpNn1Y94NbdPZYWWpimPHL2e7HXqml29PkkSUreH/PQo+d49UtvsNRsobSiH4asNTtHQhZCsLu3zyMXH+LhtVW+fn2XWKTVbrTyJPBwiIgJqoBXCIGly73Nu2JY1Yj5tCtsVMv+ysfKyqCYmSN+z6RApRPoKddnkvpMaoGYBIEm0EGF+2sOOJxSHRSaqNrDFYmImAhNMT36tFa0AoOPPHiRUX+AYUpUtbD53MISNcelH0XlwIeqlrNJyWa/y2PnN4ijvFRx+I7axPqextP0FFOaW3f3qAelQjMCwiSv6MczpLeK9tAfptzdHjAYhsy3a3SHKVv7Idv7Y8aJwnYd5tpNrt3e4aAfo02b67f22DqIiXLNwSAljLLpaKeqvrQuvyYvUxoS37Hpd7v0B2OKoqh+RldQaPU1+X8Fjm3SadUIo5jD3nBm3dG7B3AQ7xw3lRzsHXL+5DqGb1EohW0anF9ewbVtVKV9VKCJ0gwVhjz/4GkCaWJX7M+YlJh0uqa2QHMoBvToEYuyW+zjYWMT4E/ng6nqR1GhicXMspT3jAOoit8zYfFN1vRIZLVgLqnyubK4jURMSFQupMaseOJmtcHQoqZrKCCuVomaGKAKHtlY5XijRp6npGhSpTCkpO65nF1ZwXMcpCg7nlKWzEjTgqVmk3GY3iNbcqSBKe4x+olArhDQ7Q4ZDCIW51uYllEppkzUH/RM4CxDaZoXHBwOGYxGOJbJQS+imBqxxrJNFhZaxHHOzTu7GLbL3b0RvWFcfo8qiW5FXlAUBUoVaKWP8nVxlLbYlsmCbRMPRkRhMhWZ0jOUiKMQr5FS0mgEuLbDnc19VOXEetpvEN9xhKlEpcp1rVZWcO78BnmeIYWk5roEjnPPMM44zdjd3ed9p0+z2imDnVkFR6valUyV+iRVQawrpQhfe1V1UDKHF/U8vvaRWk45ZJP0J/s+Nce+byfAZGhFTPsAZafPrVaB1qmRkdEXQ2JiBgwJiaZQWVs3p7HZwsDGYEw4VRVzjIyPXHiQZDhkEMeEaUYzcGnX/bK9b9sEtj3D44f90ZBjyx2kNI+IYPeQju9F24/yf4EqNDfv7OK7DrV6NdA+83NCT31lWjjGccbW7iHjcIzWkjjJKsNlWng2mz7L823evrnNYBgihMlgMJ6J+AVKT6J+OWkrqhc26ZcJwDQkZ1aXqAsY9ceovJg2xPQ7eXXVa67VXObaDfa7Q8bj8rS8h0r0rlPxaCU5QtA/6HP+zAmkJTFkOcxjypJbJADHNPA9m1E4xtGas2sLjPSQiAgHkzEhh/To0a9G5S3KBbYWljarPpGqdKJK8uRYjIlFXGUW3/9mmPx+pT8TBYey4WGSUDZCAOoEJbeHeNoptjDJyKtt6jmHog/VQPyI0XSLOwgoNPOdgHMr62we9DkMI0xTsNSulYS1aujEkAJDyEoPp2CURqwvzFMoPR03LLUs1VQ55EjPZ5bCI+j2R3T7IZ1WHdex7jGQSWoxsUqtNUpp+v0xw26ftm1VE2ClUU7hYa1xHYu1lQ6B6/LG5dtIw6A3GJEXRWnwWr/D+Mo/8rw8DcoBOIllGjQaNdbaTaJBSJpkvCuGTw+BSYdY0mnVMKXBzl6v7NfMMEqFuDc8CK1n6iEIwxjfNGjNl1LpovrMLVlC4KYpWWrVEKZka/M2T55Zx3csCjQCWcrci5BMZITElbGn7HHASAwZi3BqG2NCuqI/3WRZ17Xp6fGeI8NN9H0m01uT42oyiJJXWb6FNV0ZCoIawbRTnFfD0WWhbJJX3y+ReI7iF596hBVpcOfggEJqVueaCCnpRwl5xbK0zTIyIaAfRkhLcPbYavnxS8FwMOJgFBMrwXgwxJAwGI4IRyGGcURP1kpz6dpdUJLVxRZBzakMRFby5KU6w2z2lCQZN2/vYsUJnVrAwtpCxdkvIdYj1EnjOCa2YbK732cwCgk8hzTLCQL3KIIfKb0ApfEJKTDNslPbOxjiS8n54+vc2tpFOA6ub99LpXhXulaumA3DhN5wxOpSB0OWJ/Z4MGI0GlNkOVmW0h2EjOOMIktx7HJ3sdIKUwi0JdndOsA2y8ElQwqKQuPZFnP1AMs02N7r8sDxk9zpjjg4yHCFW7VJNQE+qmIEgCISEapiB1sVZB4RY2KhhapmyU200FPb+n41w76PfQA9fVMeLg1dp6YDBIIWzQrxKfUhExLymRE4CxMPhwKNO1WSMbClSd3R/MIT53ims8D29ja9KGRtoTNdb5TlBUY1nSSFIM8L0iynPx5xfHkeyzRBa7qHXVRzngc/9uOcfe5DdB56koPUpHnx/cw99SJbg4TxaFyqI48idvf7NAIP1zWnFAPQRFW3VIp7l/0MBiHhcMy5pQVsx75HIDdLc1RxFM0NQzK/0ODkxjJhlHDj9i637+wyGkdVqqWnU42TX5EkOUVenlwcKbuztLhAwzIY9UZkSVamJkyEKN45VQa2Y9JqBKRJzngcIYDdnQP03Dqrz32UtLnEyGxw5kM/wYVP/DRZc5GDw171GUhGw5BWo4aSFadfCly7RKWkLMl9dd/HtA36+3t88uI5hJOSVEMuskqPjYrynJGXmk9kaHRlF5q8KoqFLvlASqiZZth7JAW6tymhp40sW9sVd8elRkBINJXFE1V3z8ZmVOlFls2xolqPWpCTUsiMuhvzqQdPsm5YXN/dYpAXdNo1Gp5b6uJkOVlRIKXAMCRpPETLCMwYz1OIbMzdW7fY3NlnICxOPfl+ep/5NHu//veYq9d47lM/j3HtKvVRn/Mvfpj9wwFCCLZ3e5jSxK/2fE1mddM0J89yHLtcrzQxtizJ6B2OWHDtUnJwxugAkjRFVaOaE78wbYOVlRZnT6wikOwfDHjjrRtEUVzKNM4M1oAgTjIKpSrHO5pP8B2L48uLpOMx4SAs6cwVddoQM7ItUiKFxLYtAt/FkAb7h0OSOMGaX+Xk+QtEX/kiZ06e4PlP/TzxFz/L7j//p5y88ADduOBw74A0Tel2B4TdLpqMwaDPeDREqQLbKu+rMCSO42DWa3zr7aucrvu8eGaDmnIrWjMkIqUgZ0wEyLIYFhpXO9R0UPHISmjdxiLQ/rRpOuknfb9OgO9bI2wCZ044QBLJqBpqd3AIiahTIyfHxpmqQGTkFVxaFjkmFsIyOF4zeP9ckyQc8a9uvMknH7jIoEh5YnmVLElBlApphVYEjoNlgKNjPvGJCzi2pCgSdm/s8Mqmw+kXP0EQWDi2QXH3DuZoxGBrk+TOTYJXXmJ4tUbj53+ZNM4YDkLubu3TCmp41bSXECUtYDSMqde9UoZkCpUqRoOYYX/I+9eXaHgOSuuS8z8BCLIC4VjvoLmVnJ6V1Q5+4LG702Vrd49vvXqFiw+ephb4M8CUJk0yVOFMNUyVUkhpIrXi1NoSr9y8QziIaDRruL45Xcoh9NEYqK4eDAKHwHO5s71PHoec+tCH6H/768zfvUEvHJaY/VtvYOQ5Vpbz7Kd+nluvvsHWNz/P2eM1ms0OH3n+JCoriMYZb75yF68+TxinaK2wpWJ5vsVvfv2brN24xc8/9ihX7n6GUS/HEWUfwMJCUVSCBwW2thmLES3dwtMuucgrHlDZNDV0WWfmIq9S6PdAJ3jihRMKhKsdcpGTi5xA+xWJSeHjkpETV0j/5HFVlUcakzFJqRQgJU/MNTlfd7ncPeTbwz6n6x5xmnFsYwnfNBhloApNmuf4rs1cK6DQmju3NL/3Gy+T6QzbAKEtLvzSpxi+/E26Vy/R/rEfp/Hxj9O9dYsHPv4J9r/6ZXqGhXXmHAvHl1i9eJHXPv9l0iTBbXfwPbtSbC6NXwhBEHgYQpYGpssm0XAQ0nYtHr1whsFhH6WpHKDU3SyKI37R0VahCuM2TebmGzSbAevr84RRRJ4XoKv5Zko5xyRJybNKEkWVDhYEPsKxmZ/vcGZjlTfv7jAeRLiuXdUootpfUfYCJh7ouA6+YzMIQ4698GFOPHCGvi44fONNnMUllh56hMOLj2LZFoZtsPPbv8XcuYewH38GLn8W11LlJjchyIc5osip1z2SrNyNZknNyflF6p0G//a1V/mzzTZ/6smH+P984UuMUo2pzQrXL1CiwECSi4xUlz0gV/sE2icUEQEeCQZxNS4rEHh4FYRa/PEVwWJm7ncy8ubjTR9vUmdMVOX01lQerzz6SiTAJ8CYcofKnsHFts+TrQaf39rilUGGYUpWHYNTG6s8fGydLApJKPHmUZIy3w6wbZP+aMzhOGdnDK9v9uinLrFwOPfs+9j/+tcwCkXrkUdReYravMPo8hWs9VWWPvFjpEqw/fufZuncBWS7w961G7RaTeYXGliWQZLk9HsRc3N1HMdCGgaGLDu5N27ucPf2Ng2h0bbNpVt3uLazS2ehTS3w0ErRH4S4noNlWUdoy1RvSE6bW45rUQs8XNc+SqOkIElyNrcOqPsOnU6dnYMer126xv5hl8v7h1y6dZf9/QPevrOFNEz8wMGveUeKFNUJprWuUiHBjZt3eegjH2al5rPzG7+Bs7zK+s/9HIkw6H7zWyihWXnxA4xu3mD4h39IpHLMjQ1+67e+wrXNiC+8vskbV3vsdDXzqyvliaUhyXLmGwErcy1GWvAvvv4N4vGY546fxLHg7cMBlnKmNBkPl5yCpJoL9vBwcYhECZUnpGg0iUhRQpFVMwWTVOiP7QQQM4Puk9NgLKKp3OEhPVq6iYdDjsLRBpnIGYqwkj6xjwhumIwYcz5o8PziIp+9vcVbYYGwBKKIMT2fB04eY9jrM85SMikYJTGeb+N5Lru7W7SWfY6dXsbzDUzzBJ5jM7qzw8Fbr3LqV3+VqN9n+NZbuG+/xfF2k+xwixu/cQXxZ/4cd7/xdfxrV9hzPBYfvVhSo+1yakopxWF3jO/b1OseSsNhr8+1G5vc3dzlxuYuZpoSN+pc2t4ljGO2+kO2h0MeefA0D5w+hspL6cApGiNmliZpda8yhJ75nuqhPCtI4pQsK7i7tceXvv4ad7f3UY0aiechXYfozl2GvT6be/tcvnmL82ePsXFshVariSElhVCkcYrj2hhSkhUZzU6T4dUrpLdvs7+wiL2+Tv9zf8CGbxP3h9y5dZvaCx/A/PCLzJ0+z82vfIkPPLmG255j+3BANMrIkoIoCannHoFvk2Y5B6OI+V6Pp04d49jiEp+5tcUo/TKfOHeW/PQxPnNzh/04Idc5dYJp+huJiFj7GMIgIanS6pyimh6MK7TIxiQkwkBOO8M/9BNglpc9oTuYmFVDo1xtWlb7Ek+XJ8NADKs835guTJuwAevC5oWFJm8PB7zaz8nRuIbJYsPhV194lqDQjOMIbZnkWhEmKY26h2EZDHp7PHTCZ8nJMaM+djxGRhFFf8j1b73O/FMvsPvtl3Hfeo2lTgtVdZBdAbuHXZaee46h47D+9Pt4/Q8+z+Cwz+rKAs2GR7c3Jgkz5ufqHPQGXLpykzt3d0BrOkGThm3zU08/yi/+6s/zwZ/+GC+srZCnBSuryywstPFdj8EgxLYMPG8WHZqdhNR8J3WUybcO+iG37u7QadRoN2u0anU2mk3+0w++n5/6T3+JF371F3hxsc3T62ukhaJWaxBHCdv7XXrDEZZl4nsOcZKhCoVlGQx6Qwbb2zz0sQ+jVldYeOxJtn/rN1knwwAsxyEQmhu3bvPQL/08l778ZcKXPsfzjy1yfNXl/FrAQyfrPHg8YNwf0R0p6o0GSmuyrCDPM5YX5sk0fOXqJjfCMXf2u6wGLseDgCjL0EJiCQdDCAZ6jNASr9IPLVNrs5ogKyUzJz2CSfrz/RiW/55qgMnkVjEdbBfEIsHFxtFulaMJdMX2Myu6QyxSDF3mckOGKArWHJ9+HPKVwy4hCqk1jmPxZz/wYRZNlzdv3+TU+hKZKvdYObaFbZkIKfCb8/z2526TZgVX9nY4ubiI79jEWY4XzPFQphi/+hrHOrVpAwchCHyX5OYN2j/7M4TjIf/m7/1DNm9tc+bkSRzbIBwn7O8PcV2DW5s7mIbBmZPr1HyPcJBwsNfnRLvGi+97DO+xh6HmofYO2Zhr0zcE6yuLJGkJX6Zx+m7pE32vKgTiaLxyguGrQhGFMfF4jIGm7rt0D8a0Ao/59WXspQV0zUNcfIg6gg8pzTeu3sRtNKjPBUR5Rq83JElSan7AeBiji4LlxQW+/tJrbN75NX7qL/0Z4v09rN1t7OV5tCpPK8sw0Lc3ufbS69y+u8vm2ODuZ7cp8lvoIkerlOOdBocRNFdOoLXGsUzSJONwFBPs7vOhxx7hN196k7d2h7wWxVy+do0lx8HXgo62iAxFogWWMslFzpAhvnaQQJ9hCYdjkWlBKkoNucmopKo0g74XVqj5vXlP6akTCYuJBqhR8byDqtFV5molTJqKtKQ24BATl+1toZi3DS6NQ/o6BZHzxPIyf+Z9TzMvTT77+uusL7eouw574wilNZ5rTze8J7lABB3C0YiFhQXe9+RDpKpcHNfrDXBdyJsNrh32kc0aRZ7T1gpfCg4HY/ZuXuO3/84/4tpOl7XVFdwKx9/a6ZMXBb7vszjfLoVpNYyGEcPuGMIRTz3zGN6D59BLC2Vi2Gmz3Kqzt7NPkRdljNKKJMnRCgxTMCvQdY8kHAKtC5TSmFbZuc4zRTROMNIUxzTQWhCFCScbPu7yIrrRgLxAr69Bt8+JUcjN25vsDoeYjklnucXCQpvhKCSJU7TWDPoxhiVZWl3ly996mZXf/wInz51lPAo57A05SDISwyQaR3TDlKVGjVrgcuLcWZr1OmmaMQwjPv/y60RODddx8QpJrhTSkKVKntbs7nd5YHGRTz33OP/Nv/k0oS7IgFtxQZMa6AItMrpigKttGrSrlKecAptnbloLZeT09YBClMTJct5EVsu31R8XDHrEz/B0uVguEQm64n+7OAhd7oUqRMFIjJizfdIiJSyKUkBJG9hC08tHHKA5127w7LF1PnDsON3BkH/w1mvML8/xyw+c4+7uIUWlkGZapfMd9sd0B2ME0AvHPP3gGu1Og2GYYBiS0bDPG5/5XR74yQ8TRxnSEQjLoX9nl6tf/irz73+GwdYWeZwy32nTCQIMKRmPU9Ik4/SJJebnm9PhmSzNGfUikuGQx4+vsnrhDPrkCbSsFJo7LdYW5nljc5c8zjAdE60USZySpzmW5TKzk+8d8ieU8wNFgWWbCCFJkowkSTnWbOJYJqoASyuOL84hlxbRllmuKZISzp7G7vV57Pxp/uDl10jGEeOeRb1do1HzyT2XsRXT646Iw4xG4LG6uMDu22/zxEfez96pk9zxPJrnz+LJAm8csmC5kIzZv3adBx8+j1PtU7NNyfWtbVKl6DgOoyhlEMa0a2XzikKR5AV3bt3lY489xBffvMpvX7qKI1x8PBIytFBkIp+m0GrK9izry0LnpKKsMYcMSURWaomKdEYwjSmq+N2kQ9+1A0xSH7vSfYgrw7exSURKXdfQaDx8NHqq6GDmkjaSmshwDYsczbztc6Je48VWm4V6DSXgt17+Jt/a3WacRfw/Pv4CNdskLorpOk6kYBwljMIYwxBkSiNMOHdugzRWJRcezeLSIm+8donL33oDbZkkYUzNdzn92EOc+fDTxKOYz/2rfweejwM0fA+tNFGYsrLYptNplFWOgCIvGPUjxr0+G82AC09chAcvgONM16EyP0d7eYHmWzaj7oj5lQ6WIeh1h6RhShBMNDdn6DqTrZBVWpRn1dFeKMJRjKMUZ06skTs20SiiLmH1+CoszB3BqkqB56EfusB8GPHYYMhL124ROw5SSmrt0rGDwKXICrrpEMswmG+32bx9k2//5u9y+pnHOdg94KXf+wy7Wzu0az6+57C/c8jxs6dxHRtdMVsNQ3Lu5CqvvHG7XOdkGqRZQa5KtQstJBiw3+1Tq9X4S594kbsHY97eH1TzA6rq+lLJokMkRmUfSRd4ulHl+mU/xcBA6rzqD+gpvQb4nlYqfU9FcLnk7qixM9H993EJ8GnoOgUFGSmHok8ucgoNQ13SmX1h0rFs1hyfumVxazziS1t3+fzdTW6NClIpOL0yx5978f2MRmN2h+HRSqJKm992TMZxyiCKmV+u88RDZznYH1Sy5BLTNmi1W+SYYDg02m0wTC69doU3vv4KV1+7QnN+EdN1yLOChVYLQ0p8z2Z5uV1q+YtyS+KwF9Lf71IXiudfeBr/mSeh3UZrdaTf4DhYwyHjzW02D3p0Fjskccadm3do1+v4dX8a3eWM6NUk5y/SgihKCAKXJErZ3j6k41gcX5wnQjPoDlmt+5z54LOwtoqYMEAr1EgEPrg2nSwlGY/Z2u+Wi+syhVFJsiMERV6Q55pRlJALSf+gx6tf+RZX37xGUUiWFhYxLIdcCzZOHmNjfbF8jfrojrc6dV67epuGG+DZJgtztXLX8wyCBTDsjzi+tMjG0gKvXrvDfjrCEBIHk1yUG4SV0JhVsyvAOxJBECWb1MTAoawrU5HdoyI9mUP5oZ4As0pAWfWLc/IK9pQV5ztBVKS3OiFaK8YirApoi81csZmn7OYmqwoujyNClZPrAsfKqOuEn3n6A9Qsm7e7w1m6JkiBa1oMuhFZrojSmHNrJ8iSI554XhSY0sB1LU6fWp3uA9ZacfLkGoe9EYaUdNo1Xr10C99xkKKkGnfaAY5tIJRGqYJRd0z/oI+VJjz77OPUn3oMPT9XzQ7IKWQjAJbmObWxyvXdQ+Ioo9EIiIcjunuHtOeaeF65fE5PaoFKG1gX5eRXNI5R7TL3T8Yh58+eAKVIk4wiijj16HnExhraMO45RoSotravrSGzjEezjFH4Cjf39mm22sRJSq0VYFaKcEaU4doWrWaNU8dXGIYxjmXSbHg4Tumkk6UauhqsmcxE5FnO/FyH9WNLRN0EzzYpcoXjWuVWyelgjaTQimtv3+Di6VP8b3/qQ/yNf/dpbvUHaGFjaqMCT1JMLCIRM9IRPgG5KKr5wXJKYExU8ca8imkspqJZ320d8D2xQfWM4oNAlrCVKFebpmRYwkZU6dEhh9jVdhgEGNogEXlZ0EhJzbHYTsYoBaYwcEzJyaUmf/ljH2J/e5/dwWhmIV35Z64Kdg+HZIXiMBzy9JPnycOMLC9K9EVpbMs4WmJdzcpKKXEci1bDp9HwQAhu3tml7nnUPJeaZ9NqlqxGXWgG3ZDB4RDCMc89/QhLH3wevbZa3uA8Q41GFKMxKi6n3mg0cPOC5OCQnYMujm0z2utCFOG3Wni+i1VRLGZXF2ldCugeHHRxHYfBIKKmFc8+cJZbd7fZ6g7YmG/z4E99HLEwRzEYooZjdJJUCzXk0bRPp4NpGSxnCQf7h+wPRhimTRKnqKIsVvOspGCP45hjG3N02gG1motlG/ecSrM9ijwrxzINIbBNg8ZCk8uXbxE4LrYpqflOlcaUO40n1I08Lxgc9ji/sszF4xvsdA85CIck5IAkIytPJhQBPr45aZ5q/IoWPxAjNJpQRFM+0Heb+39fHMCqODw5BU61BcTQkg4tvGq8La46epFIKihUokWJCGkx6ehpAqecHU7yAts0caycv/CRF1lxPG5s7qClrDanVJtUpGAUJfRGEVGaYnU8nnnsAt3tbllz9Md4vjN1gCNc/R2L9WS1KeXOHp1anbrnUA88HMukKBSjfsywN0RGY55/+iKrH34ejm0gTBNhGDAeofZ2yXf3iW/cInn7OsVBFzPwqSvFtavXwbBAadYDj3GaIS2nKuTLfV+yokyjIRzF7Ox2EQpGh11euHiBhZMnuHT5bfrdHs9cPI9lGgzfuES0s4tQFRvW8xCeW74uAWkYI1pNbM9l3XMJBwM2D7pIaZAlOUVREgtUoemPRiwstDBMo5qQu5eugT6iPMZJRpEXeK6FzgtWN5a4fGsLFSt816FRO+IwDUcxUZziWKWdZFlO/6DLaq3GBy48yILnMR6PGCdpudgDMIQkMMBHI5VD2feHiHgqop+KbJpxTKj4fywo0ISLoaopHgNZIhc6LaVQtM9YlETpCUVCIxEVTKopV4IaStONUhbcgCQriBnxgXNneWrjGLdu3CpxAck96340MI5LGb1xEvP+5y+SDiI0mihOiZKUBbs5/d6pB0wkCMuzHYEgSTJQYBsGllHCj3GckyYZvf0Dmia8+LEXmH/hGVhbZTwcsbe5zf7mNoPDQ2zbYn5pkfb5c6UB7OwwevVNnPGIi2eO8+qNTRrtNkGeMu4PuHPzDuhVmvNNHM8uaQqqxP5d16FQmu3dfR5aaHLqwmnGvstw0OfxB8/gmxaJEnjve4rUddnZO2Tnxm3Gr7yJIQyCZo1aLWB47QaP/tTH8S4+itts8bzn4X7lG7xycxO73pjO8WqtKYpyDFO69j2nu3gHXiWEwDAMuodDfNcpt16GGY89fo4vfebbLKp6uVSw+sA912Zrp0ccZ7Q8F1tKCq25fXebmuPxkfWTPLW4yhtbm9zY32d/0IcspzsasB+auNLDFSlWxSYYihAqgpyNJK/mT/7YGmFiZqmxi4OjbTxcYiJyUlycUhJRmKS6lL8Iq9xNVtRnR9sUomA77THKY1A5D662+dPPPcfB1g5JliGtiXrx0Uxg2Q3OiNMcp+ly9sQqu1e2QAgOe+UiOssw3n04inshSCEgTVJMIbANo1RES3KUyoiHA9ZqLvOtGvudNv0w5uW/8+t8+7Nf4vpbVzjs9kjSDMuQNH2fpaV5Hn/qUZ77mR/n+Cc+gn7zMhs7O2QI3rp+l93hmLppcu3GTXxTljqfmYddpQ1Umj+WBEPlPP/0Y5gXH6L3pa9x8omLnHvgLOYDFxh7Lp/9vT/gD3/z97j+5lVG/T4iz5FCIE0Tz7FZajW4eXuLp3/yE7SW5jnQ8OCF0yzOtfjqa5cZRBF2UKfQmqwoyAv1rvz2aGXrkVNYlsE4TugOxizONRn0xjxwYoM3l28wDCOyrI4qNLZZ1l6ths/2Xo8kTqk7NoFlYQmDYRgy6I9wpMlDXpPHjy0QDge8vn2H3+rHFNJnT/TwdEmjzkVeNcEquLhiEqiKK/RDd4DJVI5ZbfpWKEZiXIkalVo+QzEiqHSAlChISfG1SyLy6bKMyZvJKciylPMLDf7zj38cPQrp9gcYVjmQUhp8ThCUQ9hZWpBlBb1ozLPPP4oOM7IsJ0pzuoOQk8cXjmTZ36F8cjSbVVKE0zTDNiSmUUJ54WiMT8HjZzZ48EPP83qc81//N3+Dg8Mu4fYuRlbuIcsqJKqQkixJ6R92ufPmZV75vc/yoV/+FB/8M79M4+Rxzs53SEdjvrG9S1APeOzCWdxmnZ27WxQLC7hpge3b5fRvoai5DhsLbZrPPIlqtehsrLLywecxgxpXXnuTf/o3fo2vfvHrDKIYwzQxDVFy/7VGJSnZaEx02GPzv/tbfOaf/QbuXIcPfvITnPyFT3Ly0hXa9Tpfe+0yb+4cID2fLM+r3WLlAvijyWMxM6YppiOQQsD2bp+a5yJ8STYIefbZi/zuv/kiS+M6jmmW/R/HolFzORwY9PsRrpBlnmCUQslSCrJCcTAcsj8a8fWd23zpcJe+tlgSZce3EIohQ1JSGjogI69IccWUagPiu94e8z3BoFQ8nolDuNqdYrZWJYVY0z6FKIjMIba27lmEJhAooahJF3TGY2uL/LUf+3HaSHb39sEoF7llSnE4jHBcE8cuB9xHYcJud4DVdnnxfQ+zd2uXrFDc2T4kyTLWV+fKgpl3z/sy04sVAnZ3exweDPBMg2g44FSnxosvPMXJj3+YVwvBr/2tf8A3v/YN+oc9hFIElsXCwgKddgdTCrI8nzIthWHSH465/tK3kAcHHH/6cdwTG8zPd6hrRa/bpbHQ5tTZk9SEZOvuNto0S0dM8rJjrCHNEk59/MOYvoe9sIB0LK5+8cv8k//7f8s3v/YttGVh2za5LodkLCmoex4b6+u0Gw2SKCQtcnYHI65v7rA5HLH8wAU23vcUnuNw3LEIBFzf3mHz4JBjG8v4nlNO+4sj7aQ0LZ291C0tF/KFUcL+4QihBa5jogvN8mKHbhyxdWef+WadKMlLFE0L2jWP67t7vLF5h1GaMEgSelHM5rDP1YM9vrR1i9/dvMEroz4Dyh6JiaCj21iYDMVoqhMVk6KFnnaHJxy075YZ+j3RocV0kUFFeqvo0DY2Lg6edgFBV/RQjKlZDkOVlusQhMAwBA3bYc6x+NjZM/zl517ES3N2D/amqE2YZmz1hghDstCuo6EceRxFbA37fPjj70MMYkbDkOEo5tbmPp12wEKnMS1471nuxr3HOho2tw/YurvNk6fX+PAzj3L+yUcwnnySz16+xv/t//Jf8c0vfw2UxjYMzp46y4/92E9yYn0D1S+H96XlYVa7BjIpWVhfIy8Uvd09Hn36MRonjiMWF5g7fYKluQ72OKR+Yo2Nxx5kzrTobW2zd9Al1wKly9HDQa9Ha2OFuZPHQBgU45C3Pv9lvvj7X6C9vsFCp0OWKUzHp1lv0ag1cEwbz/V4/JlneeqFFxnHCbf294mU4u7dbV766jdYOXWS48++HyyDVcfkWKfNlZt3aC12CHx3ChVPPqkoLuVkTMPgaCum5s7OIUqVe9J8z6IIE06eWuPm9i7pKEEVulwHaxgErsNKp8mnX3uNl7e2eHl/n6/vbfLS/hYv9w64HieE2iCX02VuZfqMx1CMCCsxhYnAlhJ6igCp6aDtD9kBLMypsoNT7Xg1MXEpFySXi5ElSmjGjBkVY4I8Yt40KURGYBqs+z7vW1jkUw9d5GMnzhH3+/RHZRMrVQW9MGJnMEZpWJlv4NgWmVIkac7bWzucffQUZxbnOdg6YDCO2dkfstfvc2JjkcB3713neA8FU9xTA9zdOeBCo8Yv/NTHaP/kj3E7Svi1//ff5O/89/+Q2zdvgRAsdDr8/E//HL/yS7/C/s4uN1+9TMtu0mzMUfMD6n4Nzw1QGgopeObFD5LFMU4j4MyTF8teQRBgr6/S3FjD9T3E+hr1UydYbdWpK0XY7TLs9RiPRqRJxmBzk9UHz+PVa/R7Q/7df//rLGycwGu2GO8PmGsvszK3yHy9RcOv47s1vHqL/Thmbn2NH//Jn8H1Aq7cukGUJgz6A177+jeJd3aZP71B5/RxxN0dvn3lGvWFNr7v3KMqIYQkilOkFFiVLhIaLNPkrRt32TroUXM9kjhFoHEEnDy1xpvXbzEaRvi2TeC75LliY75NVuQUqSIRkjtZQioMkDZKaBKRzQirSSzKTUKhiPFxp6OzOXmZcgs9BV/4HhSjv2sHmMifTNZZTqRRJlTnGjUEkkSkpCQMRQI649nmPJ9aP8cHV47x0bUTPLtynLa0GAz7xHlGrjVhmtIdRwziBIRgvtLk1BWefDAcoZs2Lzz2APs3txmEMdv7Q27u7hNlEY+cO3G0RfEelQVx7yK76t92dg5ZsS0efuYJePABtrf2+PVf+zvc3dlFCMnq6hp/9S/9FX7s45/gtVdexejM8RN/4S+gekOywaCaadFIIHA95o4dp5smfPwTn2B46ybL50/jN+olZ8cwoNGAZgtMC2oBxtoKndMnOXbyGBuLc8zXA5aPrdI+cZxgrkMw1+L6738WIwYWl3CPn+Tjv/KrWP0QT2k8yyrVHbRm4dhxzn/ww/zzf/nP2Fhd48XnP8DyyiqXr15mFI4Z9AbE4Zif+OVP0VxbI7x6nW+++iatlflyEGdmJSwIRuMYq9pqM/kgDVNy0B/y5dcvIQFLWmSZosgKzEKxttxhtzcgGsfUA7eUqlEFp0+s8OrNu7xvcZFUC/aipNIE1CiOdgJbGHToYGORC8WSXqAQBWNCUlEOxIxFSMknYDqZrn9YDlAauZqWk2X+71BUig8ayEWGISS+9lBCMxIjIgHdJKYlLY75DeqGXWpeaoUwTJCCKMsZpSnjNCPXBQvtOnPtGkhBXih2uj0yV/D80w8z3OqyezBk93DE1mGXr1+6wrnjy5w5tnovViXu2bo7s/28bD7t7R6yYDs88OwTHBoG/+j/+f/i6mtvkCJoz83zv/mLf5n3PfYku7u7fPVb3+QX/4//B449/jDdmze4/o2XiLOINEuQukBrxfnnnuflN9+isTjHJ//UT+PUHKwgYLYmr7Zjl48ZBgQBcmkB9+Rx5h5+kKWLD7J08WH8uQ4UBb7vIedX+eabl/nT/6f/gjNPPcHBK9/m9ptvEucpOhsjhaLf63LjzTe4dvMGh9GYp594gpMnTtKoN3j51VfRRU7aH9IKajzyzJOEly7x6mtv0VldKI1c3CuWNeiHOG5JPWfahC/1lXb2B5jSZrffJc1z4qRgOIwRmebE6hK5yrm5vccoSsiygrPHN9gah9y6s8knHnyQy4cHdJO0klIQ2NUMyUQyR4pyNepQjEpxXcodZ7nImWiETu7qd7tA47tCgdSMDlAx3eeqpszQYLLnS+t7lh4LITjU8E92r/GF3iaPNhc415qn7vmYlkmiC/aiEVujAYFrcfHEMeZbNaRhECYJW70eqQNPnT1F7/YBO4cjuv0Rt/f32To4pOa6bCzOT1WdZ3sA5b5cfc8JgC4lSwBSKYmEwb/6//5tvvbZL6KEpGZJfuGnf5anHnscw7F58+Z13r50mf1r10gP9rjy+d/ncLBJ/aGHCe9uIg+6WMLgpX/9L+gdHvDS0jy/+r//z6iZCVoVM+o8s0jLrIQhYFkoyzr6HlWghaB29jzXL/0h1159jZ23LjG+fInB9g2cC8d57Xd/h9Pzc0jTpchyxlFC2zK4ceNtDuOQJcvi/Y8/xeUX3uIzn/5tLFXwO3/vH7GxtsgFx8ayTMxqa7w05HQxX14UpFmBFPJoDWwltLXQadBu+MzV5pHA4WjA1e0dHMPEtywsw8AyJWGS0B1FOIbBeJzx7MMP8ZtfeYlT4zG/+PDD/No3vkk/iTGqPXIlhSavNsnbaAE5KaXYuiIWJYxuYZaSMxXi+EOFQY+WGJfwk0LiCIWhS1rrkBGLzOHiTWc6qfQcMwHSMLiZF2zub/GFgx0QChtJw7bJ0pCHVtd44ewFlIRhHDPoxXTHI1ZW51hbXGDrxh53Dwbsj8Yc9HsIIdlYWGZveMB8q1HpXlYa+JNWfFEO7Vi2MW2EaeDgYECRK3YPDvlnf/Pv8/t/8EVipckLxYUHH+DF557HqijCu5/+bfp3b/NP/vpfZ941keMeB2FI/+Yt0uGAWhozHwTkhaJlmezcuMHhIKQ+74BSlbZnBbC/c+zrnWqG79DrLTB585XX2Lp8iX/6X/4XHKs7ZMDQa2AbgoPxiIankAoccnxDsDsY0DUl508ep3f1Oj/xkY9y/dVvsbe7Q78/4B//t/8d73/wPIYhCIchfs3FMRwm3O8kzcnzvFTf05PXXb4w33NYaAeE45S5Rp11d6GUcywKVFFMRX1Xmh1OLM8RWCaDbpf1kxssrizzO1eu8b9+9v08u7bB71y/QqHVdK/wRFu2SY1Yp2yJHTKy6fis1BIl1FQlWlbM5B9qH2AyoT/Rc8zIS2RHi0oY1yASZfUekRBXkzxmte9LCkkmNHtoDG3iGSYNJ6DtGvy5j3wIkRe8tnmX17e2EAJWOy22t/tcu7HHOE4YJDGZ1nRqdeYbTYZRhGubBJ7DRCk5zxWmXVIDlNLkeY5tT4q5Mme3bQNVKA4Puzhpiqw08aUheeKxx1hYWaJ18SKy2WB/dxdbwnh/i3rNxrEkg3AM16+VIrO2yWnXxLMNtM65FEf0uj2Ozy8dDbxMbF6L72D279Dsn9H1zArNnbubpRbRuIfhBGx1h1w/vIJl23TDkIWaxUrD4/ZhyliCzlIGUUjnkYcwawHCEpw5eYqDnW1sQzDvuYx7fYp6HT/OqDeDUsqxOkKHw6hiq8qjuz5RqBaC5fkWbw0PK41RjSEMDNtEKI0hBaYQqFwRxwmuIYiSApkrHj1xjL95/Yt889ZtPrC2zktbm+xEg6ni84QlMCIkIp6qwXm4lXJEXO2OKz/P72UgRn4vDjD5xQYGtraqZoSc0lbzqkJv61bpuchKCEUQV/thDcAUgrVGg7rKeOzcWZbn5hiEIavtNk+eOEnba6BVuWdYaYVjmhzrzPHQ2hpLzeaUDtEIPEzDKLu7WU4YJlPs3zAkURhXciVHKUez7oM0ELbDz/ypn+Fnf+FnMBA4lsmZ8+foPPIw3vISSinGaUquFDVbcHLJp9O2EFLS8hw6jk3NkZxYDTi7VufkQoBhiCnH5Y/Akd9BLZzk3uKeaUkBFEqRJwlrNYcTCzWWOh6GLUEaGAIsKWk2DJ680Obpc22W6nYpQ2aWtVXj9AkWLz7M4vwcRpFzYmONP/uf/2XOnz+DYVq4XpkKTU6kNCvo9UMs26wcoKJRF9VqJaWY7zSQqOliPssyWF9ucmytzdpyk8X5OqYpGYUJo3FMlivGgyEXN9aRQvP527cIipTj9ca0OjMrk+wzoCdKpwhKehyiAlry6j+nQhwn0ok/tBNgksUaM3xsBLjamVbl5SZ4m6ausS/6lEoy5V1Nq8OuQJNSsOC4PFJvsDXKeOHBBxgPhqAhy3OiOKPhOpxYncMPXPqjmFEUY1oGhmmw2xujCk2WZwRubUrdHY9KBElWKriGIQnDlLFbiltNxF9dy2R5rsGN/QNGoxE/9ed/icM85/f+5W/hb6zjrKyU79U0qXkeDRseXq/x4OkGkVa8dHkLR5XF9FzL4qELDdJUUsgCNxL4gQuzEWqals1WxN8Zw5hIl08aUYHrMDfncW6jQT2w2B6PuLY7whQQq4K5eYu1NZdm2yJH8dVeSHtubtr9thcXqTkWD26s8av/57/G8fkOX/nXv43jedRr3sygpqDXjwjjjLlObcoIFRWhTYhyFWsz8DAqFiuUIJdtW7i2ga6UMDzXpj+M6I5ilKcZDkYsN+vM+x63xiMOophT9Qbf3N+mUKU6oInExS2ziyofzGe6vlbV+CpRIHUPL+2HKo04UYAzkAwYEImYRCTVLrAYW1tEJNNN4DmTec6ZoRphcDyokwmDZqvJyc48vf6wlOMex+wPRthOKbuttKLe8FhdbbO01MSwjDLfhzK9scxp7j8Ok3uaX7JCXfYOBtNTQApwHJP11XmkbXP98tu4tTq/8l/+NT7+cz9Jf39/KlNiWhYLa2ssth2eebTDxoka5y6u8NiFecgyPFnwzAcusProOZZXPYJAU5+bp9OowUQlemaf7+xeuncav+Bovfjkny0paK+s4tdN1lcc1k7Vef/711ioG4zDlFpN8viHH6Xz0HkWlnyWF0zmlhc4dvLU9Dm7d+5AGvPn/+u/zpM/8TE2L11lfxzTWWjjuxZGBW8nccbO/oBCFaU42MxJVW66zNCqHIA3TFEtGSwdoeQUiSr4SDy/7N1EWcEgTAijmJppMhcEhEXBnTCibppYlVXod4iuSWQlnamqNRnlIJaNRUpaUiO+B0q0+d2mPxPkJ60ISi4unnYxMXGw6ej2dFuMqNZeTvhDxcx+rkXbZ81v8M3DbX7mkQsYRYn1j6KEYZiwPx5ybK1ZLmqmzM+1hiLXJBWCg4BMFZhGOb0VpzlJnNFoeEfL7xDUah43bu7QqvsszNWwDAPPMam5FsePLXFnd590MKJ+ep5f+N/9L3n7pTeIB33cZgspJQ8/9TT/4nf/Oe6ZC9SOL0Cyz0/9yhMcf3yXWt3h4cdOYrWOYx1/ACP6JheOL9KqOegivAeSLSXT7xVK1N9hYV15SFQOKArOPPwQ1698kYWP/TRWdJ16tMufnn+aKze6nDzZ4uTZDnL+ERqnnyWNfp9zjsXaxsb0sMkOd/ngn/t5Tr3vKXQYc+XNKzTmWqyudhCGgEJR5Iqd3QEHvQHzrTqOY6KrlUkTYd7BICHwHXzPxDJFhQqWddYkIE3oFL7nggFJnCEpJ9BWFSz4AaY65DCMqEmzWlAuKpkcm4auITGIRYSHS0TMkDGFKOcAUo4aZ7M2+UOXRTE5ojYLStzWxyMTWbUWSeJomzoB3WoHwGwRve7X2Ewi9kZdTi8ukYYxeaEYRimbgz6JSphvlKxFqiUVo1GMaZvkhUJV4ITWupQM1GWEStJyJdKsGGEtKBdd3N46wLct5ubKZp0UgtMnV7n68pvsXbnC2vE12nMdLn7waYxq3k0AT7/wPL2/9NcI1xyIXkbJiLmzi3zo4Y1S4S3JoPcWg9jhbrDBxz72UWyRoe5ZwqePTF7NGH2VR4uZmylmM6Y85vEnHuHNly7SS8Ys5V30fI2HTi/y0AdOgxbowRBx54v0xCr56ffzF3/lw/i1oHy2NGLlxCLiWAOhFAdvX+f22zdZPXMMwzIpinL/wP7hiJ2DPmmWszjXwKyUN4QAuxIiGIxi2omP7xrTDfKzOqazmlGGIVns1Hj75g62kERJTpakGIZAyZKSvhuPySskX1WIYV/0aesmNR2wLw4rQWWHmKjaG6aqVVzfPRHue06BjErYSk+doazMu6JPTEJbN0vasyiq3a+TXQIlFa5uWviGyZX+HnVDslhvkSQpYZwwDiN64xEnluZwbXuaxuSFoj+KK8JYcc+auyzNUXlBHKXEaTm44VpGNcEEgWvRadXY7w25s3VAvx+VG92TAjfwaS3N8+ZXv4kKI3SaYmmF7N6FsI8G5hYXeeDxJ/n1/+HvszvoI1cW0ZaLxkRrCZ6Hml/k33zuNd6+fcCZ40uQZ+9eSVZtohZKlelRnpdfRV7uApuZt5uGizznxGqHldPn+Pv/4B8TBSai3UQbFlpaaMNEtFtkjRr//F/8Hi+99CoLy0vliZMnsH8TEQ0gy9FJzOuf+RzCMujMtykKjdKCw17E1u6Ag/6ATiOg1fRwbANLlviMa0mUKhjHCVGckWdqSk/WupztyIuColDTRR9KK+bqAfWaQz8MSfOSbZtkCaZZzl/cGPTI9VEaY2sbD49QxJUWUF59FpqEDEPLKfSZV42zPxYHmETyrDqOkqo1HWhv+sIC7ZdLkTUzvdjy9rYsh36WMExjPMvCMSRxkpDmBb1wTMtzObY0X03DlFF0FKYkWU6c5kRJPh2QMQyjlEtPc6I4JckylNJ4jokpyu0ozbrDQqdOw/O4u3PIzk6Pfm9MoUoDWFxfYefuFrtvXUHkGcQx9A/h1luMXv0G4dYmDzz2KGc//Ev809+7y9W7A3K/hvZ9CtdnL5b8k9+5xOXRGn/+L/5ZAjNHv5t+V1aL1aYasgydpogsQ+Q5VMYj9BEEOlkaY2Qhn/qZj5FsPM/f/f07bIaa3Kuha01Urc1+ZvP/+7dvcdd6gP/kP/uruK5DfOsG0df+AA53IIoQRcHe1evcvfI25x4+j2lZCGHQ7UVs7QzYOuzi2jbryx1qgct8y8euViLlRdkfGUURo1FEFCXkubqnqx4nebmL+B4FPPH/b++9nixL7vy+T+bx5/ry1V1tpt14C2CwwMCtAbiiuLsSSXEpypAUIyQxQg8KPehBetYfoBdFUN5RpChSdAuSu9hdYOGB8TPdPdPelXfXH38y9ZDn3rrVM7uKIBqLWaDPREWZqa46dU/+Mn/ma7i0toKSOTv9HqNxRBQlLAQ1ojRhK02mmlIC8PCmXODJupkMuzycChjn8iiun5gRNhlE2FjEIsbFpdQlHVwSUnKR09ANuqI37fMWFTWyaXkcpIl5uJUKcl6UDOOUUZ6y0G7QadanPr5Ka4ZjMwnsD2PKUk1FZh3bJs0K4jhnMDadoiwriJKCQikowMkFtZrLylKbW/cSbm/sUJaapSXj3eV5HkunT3D5D79Ne2UJ37JQWYaIIuzeEBn1cXd9/q0vfZZvHOzwD//ONzj78h5W3aHIBYO+pjb3BH/7P/11VuY8VJHPQAumjPyjxa8UuHXE8NCMqj0PpEToWeM+fTQoLgvmHMV/9jd+m2/9/jf53a/fpN3aRkvNeJRweOsQT87xH/+tv8rKwX30wX1knqEPd8BdRjgOcZzw9r/6A+aX5qjVayRZzkF3zPZej639Aywka0vzLC40sW1JViiywoiMxVlBniuiJKU3HNOuueSFMm3S6n5HcYFjZzj2kaOX1hrHtnnl4ll+fPkGVzY3ieOUjrB5Z2+LgSqO2TvJCuagKelVNkkFJYUoDO1W2NPcX85AIn4GwlhMAXEW1rQ/26BGoH0cbCIicgratOjSr6LXtE5TldMvjOZjWpbE0Ri3gJ3hEC0EwyzB813KpJxOJuMkR8GUnK2qJNlxXAZxwmE/YvuwR280Ik0KxnFmgHFKM4pzhJAsLDSJ45zt/S43N7ZJi5I0zum0a7QW5tnf3ObNr3+DT//al/GkQCcJvtCwfQ9d5FiWza89fYpXz/01hhoipfCaLToLc7QX5pCui8pzhGWhK8smfZxlawpLDfrKZfThAfL5px/m7RxzrhMTB8iioO1I/q1f+xLDwxfpHxwy7A1Q7Zy5iz7zroOzfxe1o8zr4rk4nodIEsZRzBvf/C56PKYx12F3r89hP2K/N2Ln4KCCnHdYXGziuDZZrkjztLKXhbLUlIWmKAtG44ThKKUozVBzct9ZUTIYpwSeQ823j5oURUmrXudzLz3F2x/cwtGKSJUMhY1DSaFLtAAXmznaxBhjvDnaJCQcil6lBKQoSKf4f/Wz1Aad0CEnQwyJrKwuLXbFHnUCwKYkJ9ABlrApMMMpWU05U2X+8Lgs2drfY9GpszUccJAMqZcerhREVRUWJRl5aQbg0rLwfZsoNbzgmu+x1x0RRZmRAcxy0rwgzY68tyYpmx+4rKwYtbf93oib69sc7h9yot2i1WpSC1weXLlGNBjyymuvMlcPEEWOLkuzJlWJLQTzzQbzjgO+B4EPjmu+pyjBOY5GFR8RvjWDPToNRCOEIJgQn49NCCZTWaq5BUqjihKR5dQdi8ZcG5p1yDLIMnRegDrqjohSobKc7Z0HvP7DN+jvHeL4AR/c2alMNwr2RmOajQbtZoOF5Rbtdu1ocU0wVUpTltrUXcpgqLrDyIAYheneWJUMe5yajSf07KO/RQriNGN1aRGlJCuNJu93e8j9If0kYz8dkuU5hVKMiJgTLZP7K81QjEFDg4C+GB8V2FU1aU6I4k8/ACZ520Siwojf5oCqnOEloCruZjltcykEDhLX9rCIScjRlsedgwPmVmqsj/o0mx6vnFozqglCUGpNlGRkhcKyJPPtANuSRKnBooe+T6FgGKekhaLUkBeKJMmp1fxjuCAQNBqhAcghkHmJZUPtzCqbH9zE0QLHtth98yp3PrzDxYtnOL28wEIjpNFsIDzPCMhq0ElinrBlmcWg9UfxPFof39tntI3EyvLUxVFMviaOINwTWyWtj4pNqkCgKNGjMaSp2VHiBC0lJCnCddi/t8FWf8Dt+5tsbGxDqaktLyEsi2Rnh7WnLrDy0vO8+a++RbPTYn6pSatdq4w5ZrM2AyvJ85IkNXaGSsPBYETohtO5Xhg4ZNX3xGlOVih0UeI59lQnaNwfc+nSE4yShF9p1Pn0acnr9ze5ceCTKSgLSSuvI8qUvSQiFUfD1khkVW1AdRKUFZrgX18V4ieSRZlggSbRZ+AOAiWgRliZXxifp6yytslFNp0c1x2XQZkhlJEnydMYV4B2BH/ps58mSTKaLWO0l5dGAyhKc+q+y6kTbcZxTl4UFcPMIk4z0Jq4yCm1Zq7ZwHUcGjWfvDBF+ZQnIKRRmHZtRr0+X/sP/zJf+Rt/lfjuXcKzpzn1ygsM19cpDg65deM2/QcbrDYatJYWTL4+jhCeA8Mx1EKE54HjGIy/baOlRFjHBbNm6lqzq4oZ124pq8U/Y179MJHfWM8gZjtH3Z75yWWJTlKE60KaIqRgcP0O7773ARvDEQ00J+Y7/Mrf+G2e//O/Qnn3Pq/9xb/A07/x69x//318qVlY7hy5w8+cVEVeddbSnG4vpjcaIxGMspxOs2UccxCEvsPiXJ04ySlLRbPukaQZtmVhWaYm0KXCKkvWzp7i8t112oXgi6fP8lSzzprrsiLBK3vsDLvIok0hzJwhJyUTOQ4OaYUXnbRTfhIs0E9sk1pQVLY1xgbTIBdLfDwycuwKNp1Vnk9jEVWCppLQdikF5HmOYzuM4ohEZfzFl1+i7gWM0gzLNibYcZqz2x2ilGZ5vkG7GZBkBWHoECUFSoMtJb3hAFtKVCU9GHo+YehCNR/wfWfqmDhRPivQvPZXfgvX9xlsbvLyb/06F197lYbQ7DxY56v/5X9mdIKiiOXzZ81iDXyz6Os18ANwXXBdhGMCQNi2KWhnnBpl9fl0t5/SNY+Ccvo1KY+5QU6gG+iqfaqUgUrblvmdlmUWv2MjwgAhJPdu3SV45kn+3H/9X6ClpBZ6XPzNP4/TbKFGI2qLc9RPneT2e1cZ7e3RmmtOf//kxBRCMB6lFHnJeJxx0B8zjBKyPKVeq9MMa5WzpcCSsLJYx5IQjTMaNQ9LCrK8nIrqAhRJhqsFT1w4z3euX+fbV64i0gJZwt5wwJ1exH4eIoRXFcEKG6fym7ONra4oZwBx+mdTA8zm/hkZgfYJCCoD7MSI5gK5UBV5vnqhKnTMIEumhaKlFM+dWOa3P/Vpot7I4Egcm4PekGYQkOc5eZ7juS6Nho9C024FZKVCH0agoRYEdIdDDvo9FjvzDKLY8Id7Ea2mz2F3iOc5BKFnFqEUpElC0GwQdtpEW5vUajVqnQ6kMZZr8+Jf+g0uvfZZFjst3vs7/xsZ4IaBSQ0s2+z6ngeug3BssC20JY+rtFWDruFghBbQbDdNni7EFDpsO84UhlwUJd3tXTqL81iWnJ4eJjAssG1wFVob+XVycxroaf8dSmmzn6Y8/StfpNZpcenLr7Hz7e+itIGAhCdWyPKiaiDYZEk6zfW1Nrm+41imKzdKsIQgSUqiNDV2qJZNp9GsyPJ6hneh6DQDonFKUZQ06z697niqF6SVRgpJ97BPLcn5jc99lv9p9If8H++/SyQtPNXCFXVyUZAyMooilETECCz6YoRGTQdgE67Jz2QSLGZG+KoyPE5IaeiQsipScgoC/Kk1qqycIUEzLDPals+cEDy1ssB/+uUvE2i40R3RG8cstGscHI5Y7DSNgltm8vnAN+Z1ji0o0nxaUAoBS3Nz7PS6ZoykNHGaMhrZSKFJ04LDwyEnqn+vlWb97jonnryEE9TYP+jhNupI20EVGYP+gOWXXzZt2lod6XtoxzEFr5TVTu+gXRc8cwJoyzaLdDaNAIRlsXn/AW9841u89OXPs7C4QD4aku4dQFnizs/htdskWcrV199Bpxm/+u/9O1P8i5jACywLrZ3qdNAgJNoqzAxBK0TFhSjjBBEE+M0mFDlesw6BT6E0LmDVauT9ARoo05RkNK5OopLhMDZmF27IYJySpqa9XBaCcZzQqtfwXR/XdrCl0TKKksLURMoYgS906uR5gW1JHNeiKEo822IYpQbh6TpkvQGNrOBvfeWXKTT8s8sfUpcNAmpohhWSoBK/EgKlK/Vx4mmB9ZNaJP3EUIgjhpiZzMnqpjy8yivYNRLq0sBaXS25K9YJbYcn6m38PGN+YZ7/6Jd/FT9LGSQR83MNxlnG4ShmMM7YOuizND9HUhbYjsS2jaziJL2QM0Wn5zhcOLlGnKb4YcjOYZe659MbxGil6fZjPG9YtUJTpBAsry4idIlQiqDVQGhl2nuWTb3dAA3JcEgyGCGDABoN8/ssC2yz82vHTGOxbZgEwOwwqCw59/Ql0LB+/Sa9uw9od1qsnD+L32ywf/c+D967zGAc016c55nPvIJjWzMEGpOSaCnBtqrFD1paYJemNlDVCSAlahyRxinY1tSIL5/ME6TR5pm0McIwpCwMRCFOcrrdMYsLDWMO2Den6G53SOB6ZGVJPQiNSoQw0/n5Tg26Y1Shpu3eWuiS56Y49Vyb4SDCb9ZxHYvN3T6ebbHYqNEfjsiTjL/5S7+EzgXvXOuhRUmHNiMx4oD+NM8vRIGt5bEa5Wc6CHtYInFSFCsBiU7xcAxMAIUlNJbb5bzjcN45wZznkeQJRd3nr3/xS4RpxihLKLQmzjIs2yLNS9r1GnuHQ3zPxbUtbOeInjchbusp9sp83K7VCD2jcHB/d8zhaEyrFhCnKYHnsb07QEpJlmXU221arSZobUbzNUMKoSzwwwDX80CVuGFIPBgRbe7SPnXSFKSy2pEtyyx6y5oWs8zQMSfdG9uyePKl57j04rNoVRqRX206QKdf6XDqpRcqyIdEq9K0WiaRPUPkn5w+Whg+gLCVKcwrlKlAsfXOZexmnbDVAK1RRYEbBli2PdUwcmshFDmddoPG3By9wxHDKEdKI4OydzAmTRW3N7fxZcBOr0vo+ViTxS/AsSX1mkNReHR70RECVxhhYjR4rsNhWZJmOZ7rsLLQZHe/z4O9PvM1nyzNEVrwN7/wOf7b8be4vj7GEjAmnVogGb55TizUNOWSPwEX+JFBIWZrgYlIVlHZFzg4pkbQErsIGSeSogTXCdlIYvbI+Wuvfp56VjKMxhyOIjYOewghiOIU17E5e3KRWhhwa2OHhu+bHHXaWTRdnYkevedYBvsjjHSHbdkstjtsHR5SFIr9/oBxklIqzc7ekG43IooT8jg2gg2eh65MOIRtIQUUWYZWiuaJVRaff5q3/sm/YLi5DY06+L5JfxwHHBssaRanEB+BfUyAcLoooCxNPlwqE0haQ6kQukonK1/hqnd4jBmmRRUAlmWEcF3HFOCeB0GACAMOLl/jve/8iIu/9ss4nmHI5b0ejYUFLMdionMeLCxRJhEqSbBcn14vosgNhr83iBmPc3qjmOsPthBaM4oTAs9HTUg+2kglOo5FsxnguDalqorn6nXQaIQUBL5LVpjUt+a7nF2ZY7N/yAcbO4ySjOE4Qg/G/PuvvkKzDn3GlYuomLY5J210q4LgP4pzQP6kC19WNzIBuEmoblySUZCQEIuMnhhTKJfDccgPd3bZKyP+1i99mVZR0hsNeXDY5427dwk9Q7QIfZeV+QaBZ3FyqYOFxWA0ZjCMpwhJrRXSEji2RAgIA5dW3T9GrWsEIb4XsNPtkhclt7e3jYBVXlIqQTxKGDzYJIsS3GaTdG8XrTSW4+AGAfHeAaJSpn7+3/kttGvz5v/699i68gEiDJCuh7Ds6QMXzHLc9R9DdxEfnfpO4G9VEDxsqKcfotBUOoUIx0EEPvgBxXDE3r/8Bm/+g3/K03/tL7P28nPoUlGW0L9zn/qJFRASlReoXg9/vkPUHxN3ewyHEVluqI5loeh2Y4SSvHfrDqXW7A0HLLTaRi0uN9gurRW2LZGWxA8cwtA1ATBFtx7xH3zXIP4taQZ7Ndfl0sl53t64y/vrG+wPx+x1uyzZDr/5/EVskdGiWfX/o8o4SRLgTdecfgQB8BO3QWd3upISV9tYwiYXxTRFcSpfVykshFJ4Muavv/ppnmnNsz/o8cbGOt+9c4PXLp7l0soSUZ7j+66RD5cG398bjvE8hyRNcDyHVrM23RjHUUqelYShi+fZjMbpVP5bC0HoeXRHI6IkYa/boxWG1MMQgZkuy3jMyfNnaJ05yejGbbzlJWzXEEFG9+7TOHMatMLrdAiaDXrvf8C1b/8ALBtnfg4n9LFs+9h+/3Ca+ielrdMOD+IjxbN+mEEpJMKyEJYkTTMOdva59f4HvPsHf8TmH36HvRt3WPryazz9F/7chEpG99YddJExd/E80mnT8yEAAD5LSURBVHIYP9hARSPqT5xi+/W3eXD5GrvdyJwWWhCnOUI43N3ZZ317Cymg1WzRabbICyP9Enrm9Wk1A+p1bzovsCyB5zroSnEjTlJCzzWdvywn9ExL2tKKc0sL3Dk85FvXrlGWmrmghqM05+bnuX24x+YwRgkqF5mykj9RlOiq+J2RvvxZBYCcPhpVqfhOhI6MiZkUgrAqhRWaRPf52lOn+bXT59g+3OeP7tzk925c5bPnT/OXPv0ysSoRsqIDSoGwLPa6Q8ZxwtryAqurc+wd9ggDD9cz8iFZVpAkOZ7jGMBchRgVwprKsXiuzziOGY1HJGlBLQjxXA8tbQ7393B6h5z57KtG3n17i+DECk69TnzvPtK2cdttUIraiVXaT10kPHuavfvr3HnrXe5d+ZD+/iHSdfAadcPDPS7NeyS1//AuPl3Y4li2M9k8xMxAStg2WZ6zefseV777Iy5/87vcvXyVJIqYP3WSC1/5Ime++hVOPP/MtFZIu116H1xj8VMvY/sBRRQx/PA6reefJdrY5MHvfZPLtzcoLQ/bMhwLKR3644Qbm+uUWjHfaHFyccnMeJRCqZJ6EGBZknYroFZzDRxaayxLYFuV5wFw7c4GzdBjvhlQJCm+YzYKS0jagc/Cwjzfvn6LB90hRVGw4NdoOR413+VHW+tE5Li4lRaQURY50hGyfiJNoEcSAPoYgUNW0kXmMYcE2NquimGNVJqzbYt/7/kX6Y+G/LMP3+Wbd65zYXWF//zXv0rNUniejdKaTClDmtCa/nBUSR3C8mKb+Uoj1JJGYRgN41FiPLaUJskKoiTFsZ2pQ4klJQhJbzzm0tppsrIkL3IaQUg/ybnzzvss+S6nX/ss8cYmbmcOy3Nx201EUWDX65UNkcCfn2Px/BOceuUFTjzzNEG7xeH6Fh9+/8fcffcyhdY0Fxdxqp1QfCT5mVWr+2iUiBmqpACkJcnygg9+9BY/+Cf/ku27W8ytneWp1z7Hc1/8LE995iXWzp+j3m7h+v5UD0kAOk0JlxbxWi2Dvbp9G6dZxwpCrv9f/5A33r5Ct7Sph3WKQjGKM0Zxxs0Hd1lud6gFNVbmF7Ck6bdnRY7SimYtwLUtOu0AzzPFriUklpS4ElqhQ17A7fVd4nHC2mKHLEnoBB6+41AqsFTJ2ZVFNnsjtrYkO6OErIhY8HxOt1q8u7/FfpLjCZtUZDPO8AbrVKIpflZO8R9/EjBl9vjaq4yTLHSl5CuJ+LcvPsGc7fF/f/gOV/pdHMfmb33ta7y4skhZ5ER5wSDN0cI8+LzIKcqCVrNOnGU0myHSMoR4WZ0SlhREUUaSFRSlMXyI0gTXPnJmV0pxOBrw2vPPc2pxiflmi53uIeMoplGvMy4V9996hyfPnWLp85+bGvFZQYDdaBwhM6cMcDPYcTyP9vISp559itMvPovteXz4/de58aM3aS4v0lyYmw64tOCjwSDEkUSK4JjUn8Ds+vs7e/ze//r32Lu/zktf/WU+9W/8GqcvnaVR97AtYbpFFTbpSNe/esC+jz3pbGmw63Ucz+X9/+Xv8Ye/+21upzA/v4TWmu2DQ7YPuoyyCGlJwiCk3WhMNxENREmMLQXNWkDg23TaodENqv4WVSpqvs1S26U/yOj1x/R6keEWK009cGiGRi5xlOS0Ag+/WeePrt6EskU3jrBJOdtsM8pj3uvtU0qz0MuqAJ5VgtafhBpgciMTgvzkfS7KqW6QVgVn65JfWTvL7969znvjMYUX8Jmzp/irn/4Uo8N9DtOcuCjJlTZ0GkuQ5AW+axGGHsM4o14LpotFVot/0nqLxpmhSaLJ8xxp2dXOBf3xiLWVBZ49c3p6InTqdcZJzE73kEazRT/J8QZ9nnrmAqIWgON+BJb8scl8he93HIeFtZOc/9SLFEXJj/7ff47bbLB4aq0qGvUxHYjjP+8IAzSlxdsW+1vbfP2/+59YvfAEv/Yf/BWWT65i6dIwzbSa1g9TUoqY5ckedaOQAvIMORrx4Bvf5n/8n/9vDqTHiZOnDSnl8JDeaEySxfzqZz7LyuIi97a2qAfBNAUrtWIYRYSuR6tmcv9mw8USCscycOk0yQlcI2PfH+UcHA7Is5Ioy2nWQoTtkJdgAXFWEiU5p1aWee/+PZMGCZfduEfHNkJpbxzukFR8AFGl1tVfjVNpTOlPQgA8nOEWoiTDMLYkAqEyvrS8zDhN+cH+HrXgBMOoz9/80uepFyXr3T6Z0qa408rwfKUkzXPaDQ9pGX0ZpakcDAWOJVmeCxBS4HsOcZIzivIjkrQQWMKiVIphmvDqs8/gWpLmXB0vdFFFSd0P8B2X7nBAL4q4f+8+/u4uJzwPu16D0DegtRk284y61UMoTwMlsKRk9cI5WnNtvv93/yEEPrVOGzfwkLZtfM6EmF37xsBPmJpH2IZn3T3o8o3/4X/nxNnTfOWv/WVsKcxOP3NomM7T8fuYnh/CwD3QGnFwCFevc+e7P+a//wf/jLtpyYmVE/RHI5Ki4PyJU4SuxzPnzrO8NE+r0eDu1paRu3cMfmqcxERxQjMMqAcerabH4nxAM7TxbSgLxSjKyHJFrgRZoVjfOaDTqDEaJ4Re5WlQGqRuXhqCUyMIKKTkrZsbZFIwUiWqSFh2PT4YHjKc2tBO5BPFERXzJwyARzIIm9zKZDAx0W0UCJq6Qa5TWramaXv8YHeTwFnl8HDMC+eWOT83z9b6JpnQqFJRZDlKVgWw1pSVcK4UkjDwjO5lJzT2m8pY8Sy1HUZJTrpUY+dwjNZgWzZ+zWc8zBhGEatLC7RrIUjN4qk5bMdmcdRmZ/MAx7Vp12oM5hc46PX4+lvXuLe1y5/70udYffVlxPknDF5fqeNLbQr0n/EemBS7ec7Zl18gvnOP//G/+m8ITq7w5IvPsnrpAp2Tq3SWFujMtQl8w1VI84LxcMTgsMfe/QfcfucKl3/4Bk+0W/zW3/6bBvV+zPBGTBXuZlOeI0OQ6p6GQ8Td+wxv3OL3v/8Gf//bP6SfKhYXFhmmCWeWllnqzCGFZLHTotWqY7s2UtucXFri3uYmYRhQlorheIwlj0wHG6HDctvMGfYOY9JCk6Q5cZThui5ZllMqxdJCi6JQDKOUeq2GtoTBcJVQajjoDnl67QRzocswdimx2BmVdIOIurTxKtvVbAZSX1Y4hJ80BbIfTf5vlruaZrCGA+Bph5IcrQsaluBqd5e9wsLPBJke8eWLz5MNo8oHzKZQGl2AlsqYSWtDss6KEiQMxwmqUieWUhAlOXe3+tRCj1KZAtpzLZJUGbah65C4JaNuwufOnsWWkqDt4fouQkKjUyNsBiwst9lbP6R2OGCu2SQvTvD21St8+Hf/Eb/9YINnX3sV7+lL6KVFA3X4aFf+Y+RMBForLv7Sp3ny1Bpf/+E7vPv6Zc4vzfPSs8+QSE3QqFFrNVAYV8cyTtBpxg/efIf7BwM8rfiNv/3XCTptMzDjeF90qvHLkaLEtCkXRYjNbbKbd7h6+UP+8N2r/Oj6XQo74KsvP0fNCwhcD8/z8AKPzkKT9kIdx3PIk5L+7pi1pSVura9XJJfMkJBsxxgJAp4rKUvNbi9hEBvF5qzUFGmBVprROMZ1bGo1n1YjoNcbVZRoXTFDjcfyOIo50emwPO+z9yDGlR57KuPasI8QVuUJICpGmH5k+f8jPQEkgrxSf5s0QmORUqDxKiL4RpIgnUV6yZC5hsOF+QUGvd4xbEea5QhL4riVJmZ1VKpSsb7XZ2WxhSUtUyRLydb+iLmW6QQ4rkWt5hGnMbZls7fXY2Vliag0dDzhWHi1AFlhbLTSppW30KLRrtPfH7DzYI94lHDh3Dn2ul1+dGebW5u/wwvPXOCJl5/HvXQBPT+Htu2pUsHHsrgAocBuNHny0jm+8/ZVMsthodnkL3/u81ho0iwmKwqUEHgnzGLsZwlvvXcFz/dZtuDk6ZMmfy/18cGYPrJ9neb4HC38/NZdbn1wk+9/cJ1b3THt1jxn1jSri4ssdeaMzInrMLfYZP5Eh1ozrPBBAr+mKXJFJ2kYS9ZxhO26uJaNZxvxwlKVJHnB+kFMnB0pM0RxRpKklErRG0R4rtFqqgU+SVzMyKgc9cOyooCi5OzyAj9+8CEpBZlM2UpLU/yK4thityuJTf0IQuARBcARN1NXrSlRpUSanJqwkaoAp84wT1FKc25+gaa02EozhG3OkDQr2BuMWV1sTfc0pTR5oYjSjHs7uyzO1U0mqDRuBYy7v3mAU1EkPc+apucWFtvb+zxz6Ty1MMSxBIP9MQd7PTpLDeqt2vRBWI7F3GobL3TZvr2L49jUGjUs6bAfjfnH33uHzo/f4bVPvcCFV17Av3jOOMW77hSZObWWm2gVCRBa4Tgur55Z49Xz59nLExwLXCnxvTpCWmhLTLkDUZby+Yvn+XdXlnn9/fexPef4NIzjwuoToS0xHMP2NvHNu1y/co0/ePsyW6OUldU1Lpw/iS4UrUaDVq2OENBeaLB4okOtFcyYiZgaJo9zVKnxHJe5ZhMtHcoiw3eOuBRKa6K0RDrl9P7KomQwishz40PcHY5YW+qglcJ1LDqtGpaUpEluOvjV7EArSKOEs50OoXCIK7izwiYpI2wpycinG+0EgfyJOQHUVKGRmRs8ytUycg7LnMBy8NMAKQqeWGijMuNOKPXkKB1RoHBta4r/si2DSe/2x2RpRpkXqFJPzdzazZCNnR7D0YB2I2Sh08BzbcZxjmPbiFLx3uUPGUYxLzx5CasURAdjNu5usnp2mVPnVrHso12p1gxpLzYoC0VHSgbDmKDRYn3Qo5AFv/O9N1h88z0+/cJTXPzUiwTnn4DFBVMjVLv/BJgHApKUPEtZWVrg1ReeIRPg2AbVKaSFmoLnDLe13ajzm1/4HAL48bXrxKNopgU7m/tg0J/dLjzYoHf7Pm+/d4W3btwhwUF7IWNy2s0Wrm0jbYFr1/F8l4XVBp2lJpZrHxXSQjLqj9nb6KIzsKRNWG/z2qtf5AdvvU6SJAR+wDiOQFRc32o3L0uFFGYgOY4yHFvQG4xJ04x2PTT/X0oCz3TVhuMEWwganjcdoCVxQtN3EbIk0abpmdg+kTaQmsnitxBklI9k8T+yAOBjcC8T2TqBJtWKMZq4jCpLnZzFWkgWJ9OFHqc5h4MxK/NNbGFeWKHBsSzi2MhwNIKA/ig2I3f3SGbdd1328hFJWtIdJFQcbEoNlrSoeyFvv32ZvfV92o06h4MDWqHP3n6XrY0dXnr1GcJ6gFKaMi8pC4VlWXiWJgxc7u8d8MQzp/nMkxf5l//4m7y7sc3t9W/xnwQBp6VEZzn6iTNVffBQdTAasTcY8b2NLc7t7vLihbPGcMK20bZTgeeqnbxU2JYkadT5vTfe5p2tPb7YH0Kem5/98OR4NIJr19E7B+xdv8UfvPE+B7lDs+3wlU8/R3H5Ctv7+5xfWzO4fMdiaa1Da6Fmdv0KFapKzYM7G+xu9LBwcD2fxcVFdvtj3nj3DcbDPqFnOB1FmaPwENK0ofO8JIpS6qFHFGX0xxGtms+DrX3m200816UsDOBvgpNK84LeOMNfsJEVhyDPCmq2i20LdG46PX2dkQtwtJxBHk9ciUDBT5wGPbITYFbZ3ppqgKqKEikJnQBXNjggQgpFzXLIshxpcA+Mo4zD8Ygzy3MGAlsRvyWC/igxL1BQozeOiZMcX7pTKJ9jSWwpQVikWTl1hZyqWEuJ53mEdshhd8St3Q2+9NKL9IdDfvz2Ve5v7/Crv/xLLCy1SeKMbjdia2+fbr+PLSx66ZhffuULNGybxmKdrQ+6/NbXXuPU5z6DfvZJs5Ata2bli6muYb53yMZhn7XzT/Hd9V1uD4Z89aXnaNdqpo6YEtA1wtbc3dri9954D7w6zz/3Iju7+xAn0DwaxukJPbJeg0+9gtjc4qLWfGkY8Xf+4AcsLreMvPupNd69eg1VrJAXYDk2ve6YIi9YPGn0TrMk5+3XP2Rr/QBp2QyThG6/z+LcElt7O/i2Tc0PKskTM3eVtoXjSmxLMBgkU5/lg8Mx3dGI0HUo8pwnz66itTgmBoyGJMs5HI6ZrwXUPRelDMTCMEI1AQEJCWWhSCsJ/YkErpiuuUdzyUe398+mQ/pYgVxIwHKwLYiJyWRcCWEp0IKiUPSiiP1oSCes40mJLQwnViLoDWKirKAehGgl2OsOGY1S8/+FNBig0sh2aC3Ni46cwPKR0mDSe9GQg1GPzzz9JE+dO8OrLz/Hr37hszjC5Xf+5Xe4df0BaVJyf2sH2ZC8+uWXKAKor3ZYXuigVMkXvvIZXn75Io5jo/O0okI6R8OoSVNYCESWMdzcZpQVPHX+As88+Rw7keb//cFbjARIzzEzAUsiXJsH/QH/6s0rzC2u8fyTT3NybY31rV2Kg+5HQHIgwLIhDBG2RYxmezzi3MU1XvvUi1gCTi4uIKTgyr2b7ESHfHDnBg/urmNV6Uu/O+Kff/07/OCN9ym0Igw9Xrh0gdXlBd784H1qnofvudNaIy9yHMdGCJPOZFnJ/qEhyPd7MXuHPdIkoT+KCH2PwPMe0g01u32a5qRZzjjKjDG31uhSk6U5mcrJyStIPVN0gY2sbJR4ZOnPI06BZmY6M0rzoFFCMixLapbAkpJAucRJTOaFxlZUaw7HEYM8o+6F1BxJXJaklBS5ZjBOSMucC2snWN8rubd1iMTG810cV+J7TgXjLcF2jqmRTPaMhu9zZ2sby5U8eeY0nRNN/HrA/DimUQ+4t7HLj16/zHyzRVymfOnVL9NuNljf2mHhzNpU/qReD/k3f+PXuPqDt/jRN/6IF8IateeeMcXwhJFFRXQ/7LK/vctGt8fJQZ+1+UWevXCRm/fv8N1un69+9lOIJEFYNiOt+aPX32V1+SRLi0uMo5h72zsM9/aJt3dpPHF62l2aRLUoS4r797n9+9/hu2+/R9lp8h9+7TV0Br2tPr5ls7aygtW0+PNf+yLbmzu886MPyAvN3RubvPH2VYqs4EufeZnV1UWEtEiGKZdOn+HK7TvEWYZjB6bNrRVJltKq17AtiefYbO8OSdKcwnPoDxJubGzSjyNOzi+w0m4zdYTS1ZatQJcwSlJ2RwNW6i3yoKwKYkGUZuSlAT5rFCkFNpIcTf6vqf//px4AVqXhMpsUKTQ9nRLkEYH0SPKCnUGf1fmw6h5odkcD4qLAd0N8WxmNuRLSrMSRNkWRM98KKIsWNza26fbHSNticaFGLfAIA49RlBN4RyJYk+JLV04pcRbx7KmzzC20CBpmghw2Q5Y9FyFtaq7H2x9cY2F1jlqtxv7+Afv9AZ86sUKRxFB1pWr1Gq985XNs3rjNd/6ff8rpt95j7TOvUD+9hqyH5sgZjuDeA+7v7qOwuXLzJhs7O/zSc89z/olzXH7/Ohe+8gUuXLqE0vDD3/lXWHHByVOn2Dno8t333gMtiNKS3o3bNE6uIFaXDQMtSUh29lh/+33e+/Gb7KYpFz/1HE+cNTpKqlCkw5RsnHPp1Brvrd9mPB6zurbCB5fv8OZbV8iLnDMry5w9c4LmYgO/5qI17N7rIqRkbWmR3b0DWmEAaKIkASHwHQfHlnQHMYNBjFaK/V7MvZ0dsrzg7PIqJ+bmDVxam1O5rER0qfSFhlHMVr/L03MnyDOF69rYwuJwOCIqMwrrCPJQzOQT8ieUQv+pB8BsO3SiGlfJKCGQHMSjyvS4YL3f4/n2KkhJWSjGSUyWJpRISiXQqjQSSKXAkw6OL1GFsd9M05KNg4OqNS7odALajZDd7jbN0PSzBUbaI88LLNtGaYVlW1xcW8OteYaOWKUtJg1X1HyfF5+8xBu3rvGP/8U32dvZ48z509RsSaLUTB9SY9k2p595kvHJVbZu3+f23/9H+L7PwuoyrU6bhrSxs5wr9x5wOBxzYvUkZVlw88E9nj1/kUU35PXf/RZPnD/L7s4+17/9I15aPUme57x7/RqrCwtsb+9zd7/L1Ssf4KMZui69KGZ7a5t+t0vpOqxcOM2zZ07izTC1pGMRtAKyOKfdapJ8mPE//x//lLOnT3Lv3ibn5lZ45tIF5lfaNJab2FU3SKCptQPyeMSZlRU2tnbMREfBKInp1OpT+HlUlMRJimvb3N7eQSnFc2efIPQ8pDCcAIEgjVOKXFHzXXQJeVrSG48YxmOKQqFzw77Tpeb2wT4pirLSmZIPiQrrP5Zg9AkJAH1cIIMAu9J/oBI3KhgSYSO5ebhPb3FMK2xQFJoMi9L22RmP6fgdVJEjpIWlLCwt6DRa+LZPo9bg4pk1oiRj97AHmE6Ebzv4rkN/PDa9a62xpWSUpagspSxLQt9jcb6D4zlkaUYSp0SjMYeHfXqHY7SCG+sbqHaNp1+4wOmtOdqtBmWaTTvPYlboSmtqrQa1V54njWO6ewfc39xjcP02WVowjDPuHY44s7bC2ollRuOI4XBEmeUszy9y5fodtjd3ufbuZdrSxnU9dvcOGUYxzz31FIPRiKWlOX6wvcsHozGOa9NsN5lfmufSs+dothpY0kJpg9E/8hgQuDUP27XRqeLiiTX6cYwvXeJRgpjX5FnKYDQkVgmu51Jr1AhCH9d3EEKz2OkgpKFn9pMYW1gEjplJZGnBTvcQR0oO8hzXtllstrCFKSp928KzLVSuGA4SPMcCBarUZJniIIpJhGl9S2XjaJs0K7l9uIclnKnO7MOjLjHTYn9UJ8EjDYBJnzavavSYYlq4CIzwaUqOlpq70ZC7vUNeDtqmmFU2pfK5trvH0/Or6GKMdCS2MPjSQHp40sfWNvPNFi9cOMf1e+tsHB7SjyLmGnUWGk3W9/dJMh/PNTpErmPTHUQ82Nni4uk1VF5y+8Y96u2AerNOo92ks9DBdmwuf3ALlwX+xl/9Tfx+jzfv7CD8gjLPedjTS1fSnka6XOH5Hqtn1lg9vUZZlgy7Y9Zv7XD+goUfBEgh+e5b73B6cRkhJbYQtJ2A9/7gh2zdvs2JWoPxOMV2PXzPo8wLvvDiS/zK5z9F+2QTIQxp36gxCLRSKK0rE5DjatJam8GeE7ikWcrCXBvZtzixuMR8q8W3X/8xp86vsLi2SF7k5GnO4X6PNM1xhGko1H2fRhgyGA0pVMlCowUYrM/d3S2KvGC+2WSu0ST0PDOWQWMJqPsulhaMRglxnBHYNXSpyVNFlCkO0hxEgNQCVzi40udWd5PbwwGZMFSqSd9fVq3Po/byo02D5KM9AfT0Zicc4XLKDtMoyilIt6cL3tpfZ5ykSGUw7Xlh8/bmfaLSQmobqWx8yyOrZLlJJbKQODgszc1x8dRJTrQXyNKCu9u79Ecj6r7PQb9HmuWGKG87eK7LOM8oioK9YZf5lTlOnjnB3HybsBbgeR7Ssri7t89Xv/YFgiQirVKnfn80HZIJ8RCfVxzDwU1FpaQl8XwH33NxHAutjNCUUpq5TodMK5CCVljn9//p19m+u47j+BRaU5QlaZrTH45MoDg2vufgeV6122vjwVsV2kLISvZEzBInEULghi4IQRwloBSlNtPgp89f4NbWLkE9oNUyJ8rq2grLqwvEScLe3h6WkLQaTXb6XWpeQJKl7Pf7bB0e0PBDzq2eZKUzT+h601mOROBIi5rvMR6l9PoRKIEtLbK0oMwt9kYJUSJQaiKrb6NLxY+37rJTZOhKRdhQH1W1cVrH/rpHWQPIR50CqZk8zZ758RMGz4Thn0vB+8MDruytI5UgtH0c5bHXHXPj4ADXaUAp8G0foQQHgwFkkEclugBRCuaaTVY7HdY6Syy3FihLw2cti5L9XpeiMOoLzaCGZTvU5mu88MqTrKwsYAl51LWyJPt7h/j1Oqfm50iGI4SAWr3OoDciz/IjvNKs0/wM9Pg4HNmkCaoyjJNSkmYZEqiFNa7cvMW99Q0Cx0UWBU3PRwrB5sEB7964TrPeZJxkSGlRVIEzVYSY6g3p48SCh+mUAmzP1D7D0YgwCPAbLmHT5ezqKoP9ATdu3jV8nIpQEwQ+F546w9LpRXYPDvAcFy0kru0ghMT3fNYWljg5v0jo+RxnL1SyOJZVSShGxEmJJSxsYRFFBbbT5Or+DmMNNhausPEsm61Bj7f2N1BSVmySicSONS2EZdUGLR/p8n/EAfDwcCyf0QuSTAS0jnDch1rx+zs3OUxGLAcho3KIKFy+e/1dCu1S5hrPclkIm9w52GYwiihiRTYuKFOFg83KfIe65xPaHov1DqvtRU4trLDaWcSxzM7RGw958vwaf/HPfYVaLTTevRrKrKR/MOTezQ3+xbd+yNxCBxHFqNIA5QLfp0hKNu/vVKyoj1F4npJRjp8EySiZeoBJKekNh1y/e4edg32WO/N88/XX+eD2LV6++CTLc3NcvXWL77/zNpfOnqdRr7O+vWVaxLmiyMqPLDSz8zP1QX44RZiQBg66PdO9CTykhM5Knc5SgzPLq7z+48vsbhyQRqk5vaoTbO2JVZZOdOj1uqiiwHMc6mFIwzc+zEc7Pggtqjdj7JFmJd1hTJKWqAI8yyFLCqT26acF17Y3yLXCkoq65aJLxR9tXGcjT7GEdSyV1jMQ+xI1Ta0fadfy0RJi+GOhqnqmSzQJCC0ESaEZJWNOhU3ux13GpWB/fEA7bLIatNC6xBYOr2/cQCE5015ClUaqO8+K6RqMk2zKuJJSGk1NIcnynPsH2/zWr36Bk6vLxsmwKLhze4PXX7/Cm29c4fKDdYJWg5efOU/dNs7xSEhGCVmUsb6xTXuuSVgPK9FYZkRuOb77C0MM6e4MKHONsCyktLh57wFz9QZpkrJ7eECrUScpc3a6Xfb7PQpVYCNI84yD7iFZXnDm5ElsIbBciRe6x6JstiNy7P1EdBfB5r1tNje3WVlaAARe4FDv1LB9G1kI3r96g9ffvkx3b8B4EOE6Dn5g8vlWs85gMObanXsstNrIanFOAlCKowCQVbortDCSQyXkucKTNoHjECclreYK37j2Ftf3Dsil4qTn8Pnl81w93OQfb35IgkAJPd0kZ1NpVb1/tCOwn3IA/EldIhuJSzWwEhZbWUxWZixYLr2kJNKCu4N1nlk8RyDM0bc9OOTtrZtcmj+FJ0xqkCY5o1FMnudklcjsdBFUahB7gx5h6PKrn/tUpQaX88abV7h58x6deoNBmfPrf+UvsOg6LDTrOLZVOaII0jgji3IsS3L//ibtdoNaPTyu+SPER1rB0TCltz8y9yAtSg3X7t7lufMXOXPiBJ12i+X5ec6dPsPq4gInFxc5sbjEXLtNq9HgiZUT9McmbakFARpN2PQr0NrHt5+nyhHCFI/3b61z6/o9nn3+PGEtIB4khM2gmn9IbMtCpZr9bpenz50l8F22N3ZRRUmzWSFGwyb31rcYjiOaQW16mlsTll+1+9sThpYyag9JmpOlBW0/pMgVjXCeW/0uX7/6BrlwcKXm5aYx8P5H61fYKXNyUT4Mep3Wjjzy7v+fQgpkovfjVVsmLdFJ/mwJl2tRxK1oSKR75CJnsz/gn1z5DlEpyNOcpzonKLKYr1/7Mf04I0ty8iSnzEqSKEflRkpQKJDavFkIDocDTnbm0GlJmRWs392g3Wzw57/2BeyGwyu//FkuLC9AFCOVMkFUIRRt1wEBp8+d4MKlM7z3xlVuX7uLKgpDX5yw2Ks3o+qm6e8PzFS6MouO44StgwMKVSJti1oYGD+0NMV1HVzPI44THCFpNxoEtQBpWTzY3DRKDHFJlhTHRbdmfu+kSJdCkMUZV9++xvqtdV546SJLJ+ZxfccoNloGY6WVxm/4PHHmBIHr80dvvkuuNS+98gzz8y10aTpJvufy3BMX6I6HlJWanXkzf7fQYGlh3pSsFNtcdvo9QstDF5qa0yLG4Xcu/4C8tHCkS8fWlLrg766/x418QC6KY51Ee2blTGpJ/dNaoz/NE0D/MTvVLIS6oJzqXyZISiSuZaOFxVZ/n3465Fz7BA3b5TCNuJWOGOcZJ4I2ZWEod1oro1ejjyiLstK43+ztcnFpmYWFNlT81jPnTnH1zn22BkO+8urLpPsHpHFGvVlDTnxxq7sd98Y0OnWWTy7S6jS4d3OdjQfbSCHwAx97ok5hDMvo7Q/p7g6NmpyUjEZjxuOY/miI0orVpcUpgabIc1zHRSlFksTUggApJaUqeefDD6h5AfPtzjT3D+oe0hLTvH+640tJluZs3t3i2vs3sSzJMy9fpNmuA4IiV4z7MY1ODddzjqibCoqkZDAas7NzyHA44okza9i20fIv8pJ8XHD17m3qboBr2VNNHqnNm4XE1qZd7dkhb2zcwlOwVp8ndGq49Q5//91v8mF3D9tycayCLI+5kY7olgUuNqVQx5AETM3UwcHC0Ra5UD+VNWr/aaU/4qGe7hG5QRnokwAfC5CMyoxQe2gZ8P31ewyzhH/j1PM81znD9t5NruztM4zHfPXM08Z8SZn2alGY1qVRRoBCleR5gZZQq4dYjk1QC3nvvQ/5w+/9mN/67d9ExCllXuB7xprzKGpN3931HHTlgN6ea/Ppz7/A1sYed2+t88HlW4S1gGYF+y2ykvEgqU4Qpt2b+XabC6dPs769ZfAwSuFaNuMsRyDJkwRbSBzPTE8Pu12U0jx/6UmSKKaXJPT6Fr1+n+ZciCUlRV4gbcFoFNE97BOPYmqBz4WnzzC3aJxelBZTzX/LkjiuPYPMFAR1n5NLS2xt73FqaZV3b13D1jaffuVZ/JqHFJKaF9Dwa+RZju2GFQDR7PoSkFrgSRdhOfzw7lUeHG7ztTMv0vSa5H7A//n273NjdwdL+gbhWSpGaEpN5fp+9JJXMmYVocrcY44iF+VPbV3+qQWAfAjCKmfUb1xsckpyDDza0y5Gac5BScnlvUO2Bt/js/MrrNke749HvLvVJ8ljvrD2FG3XiNpu9w9pBSHNsGY6MKUmzVLmFzt4tofSipu3HnDzgzs8d+4cZxbmSMdjkBLf9yobIkPp0trsrGHdp8wN5U+VRtF57cwqKyeXONzvsbO1x8HeIXGcoZTCEha+6xF4PrWwRhAEWJZDM6yT5QVlWSKlwPVsktRI/Sld0p6r4YcuyShnOBqZAZPr0WyESF9wsHvA1voO9+7kCMuA01zXoVYP6HSaXDh/mlojRFhiyqWYLC1VasJGYBCs6ggpaFmSznyDdr1BkiR8/rmXeP3qZRYbc5w5t4rtWLi2QzusE4/jygALKM3zc4WFa7t005Tv3f6Q3cMNvnb6WU60ltkpUn737e/zYfcQJS1yUWBrm4zCGKdXHcJJTSirxa5msv5Hof78iQmAWQ6Pqri0mqIyzCirP9ZMAHNhXgpPV56xQnOQKl7f7NJ2BFnexZYBVw4HbAxf5/Mnz/L0whqLQYt3tm7w9MoZ5ustBmnE6vwc51ZPUBaK4Sji1vV7nOrME650cLQmyRXCkrizJ8BE7UFBrVUjGsbGmbHi3apSIaVgcXmOpeV5lFKowqRhWmmiYcLh9gCwqhxd47meSUeKgqDmMbfcoFA5aZwS1HyWzy5SZCXZyDjhtMK62YE7Ie3lkMUTLVRRHM0DMGQWy7YQsnJ2Uaoy/ptJOrVhjtVbIRP3vYkkOwjChs/q4gJ31zc5d2KNM0urPNjcphnW6Cy2cKRFK6gTDcbY2mIYj5FasNyYZ5RlvLV+myv7O+hC8NLiEyw0l/jRzm2+s3mTUaqxZEgiIrPghZoqu/HQepBTZRH5kU7QT7VO/dPsAn08g2wiec1U890EjJo01wCBLWyUkOSlR64NAeaMf45RrHi7e4MHo12abojUmht7D6g5Pt14zOm1JV44f4EsyznYOmSu1cBxLFrtOvVaaHZ1xHR4JB5ydLQsy4hrTQw59Mz4S09E3wTSkli2je3a+KFHluQUaYmQpg0axTHbe7ucO3mSWsOnvVynKEriQcLccovGXA0hBOmoYO+gS1EqTiwv44U2bmCbIrZSYrYsUbV5xdSVZToX07M0/er+hMR2rSPnyhmIshQClSv297rU/IBWWKc/HFJ3QzOSKgUHvT4bu7ugNaM4QgiLD/a3+fH9W9w/SBkVCcuOibzv7d7j2uEhUWmhsUlIyURq6i/tkonZff5I32cy4NJTLvlPq+/zMzoBPm75W5XLt3kBTMTLhzyfIpHgaruSXdfkoqQuQrTS7MVdMlESsswH/X2uDl7nnFenzBLuX3uDuSDksy9dQigYd0eUScbKmWV2dvfwbYcyK0AfkayNxo6YTnlEpbRmuxUdUXFsGmxiobpTfQSWEwgsaSPIp52Tw34Px7ZxbYegbsw7/MDD91280J3m6bYradbq7Bzep8xLsnGGnvNnfs+MLIjWD7UYZhxpKuUsURl/TGhUelIDqKPOVRgGtGp1yqIkdAOWWnOoUhMPU2xhU3dDbu1v8v7WHWpuwCDVRLlNXbbwUIzKETuJy17mUhKS6YyECC0gr2ytJQJL2LjYxFOHx+M2W8zYQf1p7P4/0wDgIZBTUT2RnBK3olTmIq2EtkIKUiQWDoKYBFc4RCQoNB4uJ8QJ7ooHXE5H2FrhKI3MJYF0KZOceJjgug62JbGlZXA1hapEpUzebChk+ghvK2cnvppZzSl9TBDueH8+TwuScTqVhiiyktsP1jmzvIJtW3iBgy41jm3hBx62bU1TF9uzmWu1GF+P2dje5ox1gmyc49Wc4xKNPJxJPES9evhDNRNAavYk0Ni2pB6ECGVSqdAz0vFFqtCixMEi1gU384ggt1lkCVtqJDZjhkirwxCFpQWKhIwMhSIjM5vBJJfXJYnIpymPhCnmU3wMnObnPgBm9y7TAbApKUkqaxyrGlNkIiUmQZLR1i1KFCkpDg42DnZ1eqzqZfoMOJR9lC3wHJcyLYiHCVmUUm/XEFrgex4WBoPOxIh9UjgKYYYI0x1eIMTR55NTQRzj/jLtPGk0w8OILCmRwsISFnd2NhnHMWeWT+CFNrYlQRmucq3uVZ+bh+75Dq7tcHp5lTevX2WpM8dwz8Jx66ZFq2fGQprjKFU9Oyg4igA9nRnomfmBkSNBaSwhCT2fLDaCVqIK3KliQ5pRWC5zzgqtvE1AULnZaApCuuKgwu6Y3p5CkVe+0LIaeqbk09b3xFRRz5z0+k9on//cB4Cucn7xUNt00tVPq/6AXb3Ek8GInFommJ+yoNuEePj4jBkyLgr2DnssNzqoXCG1QJeawA8QSHRR+XxpfQRtnvrRiWkxPAGhiepjcwKIGWW2o6lwPE7p749Nfm1J+sMR79z4gBfPX6Lm+wQ1b7rzSiHxawZUNglGx7GwHMm5lTU29/Z489pVPvvM82Yyu1xDWuIju/xEfXq6sKd8hdkA0MeHdnr6wlfqGw5KGhjD9Psq+6ZeNEJrmwU9T07BSAyRFWbfxaVFkxExOTklBalIp40Nu9L/sYSY7v4uVmV7p3/ma+9nWAR/dE5gYVVFkJwu6wkxYoI3MXMDI6xkHoCDo20SkZEJ01Xyhc+yXqRLlwXX43RribIo8HwXz3en0opMxZlmFsUMxlM/vFiOTULFsaISDUmUc7A1IE+NifM4TvjGWz9ibX6JZ06fI6g5NDvh0b+bMcSeLFApTCs2HRcstRd4/YPLaKVpOHXKvMT17Mpm6CidmbY91ezCnaA8q68f+5hjXy/zknE/psj11MuXUqMqiZg3733IxiAmKQRxZVEqps8iI68kC0diTCwMp2ti71qiyMRxUcNHIWfyc3UCHHEJymPm27O2OLLShkyrHdfSJkkaEdMXYywkLRrUqBFon6EYE9Dk2u4mnz5xnrws8AKXerNWKdFVevpSmG7ldBEaZOP0NJjk+2Im938IAV0WimiY0DsYkWcllmWTZhlvXbvKQbfHV5//jBl+ucbRxuz2H6NtrE0EOLaF1prA8VjpLHLzwX1OL6yAgDzJac6FZiosxbQQ1jN9/4dUAY6fALNdyCqAykxRZgoqCAQK4iRFFIpeNOLy1j2yLEAqqFOnpKDLAB8XRcGYlEwYLQdjjjhhdFFl+Pojz/qTcn1iToDZF0dX2qISC6vChFtVo9TBoanr1YutKCipE2JX5IpM5FhI9sQBoagzSiMUKaEwkINOo2lsPmf75MyeAGKaRx/t8OLYKTDppatcMexGHOwMGPViytxwn8tSc9DvoUpNkRdcPHHa/NzSdHosSxzt1MpoiJrdWpMlJf39iDQyhB6ljBrDqYVlw6nISuJxBdKrXDJRx4tbMXFNndn1jz42u7t5bz6PRxmjflLdi0nHtg/2sBH8/q13uLx3iMKjqBzbraryioiISIlEfEyd2sGpdHwUx8/UT95lfxJvSs/ojKqqNsgpsLCISRDCfN3WpgxOqw5RwsAQsUWGhU2qCupike89uIssNb1kyGp7jo7VRlY8VSwBWlYIOqOWNiFYaTmz88sZ1qFk2mvXuSIb56aTMfEtVoql5hwP9vcIfUOHVIUiHiVkSYbn2zi+jes5WLZFkeekSUGeleRJQZFPJNclC/UWH9y7RZZmFUYKlFbERYrnObiuPVNKHhVVkyJZ6+PBobUBDOpKeEyXmniYofOKTawFUTxmu7fPe+Mu761vUBMLlBgTxJjEdOgwKadCEWhvZtClKcgpqzRo4uqiP2E7/yc6AI4mhEd7yMSDGCAlQwN1ahRoMgrTdBMZS3qeiBgPjwyFqx2sss33H9yg43us1Ns8LW1qczWjjamksVuVEqxq0Uzan9J43GpR7apVO1RUrYw8K4iG6VE3qeoK2dKkQHe2N/nME0+ZHVeXFIWmyDVSguvaVW/cmF1rW1OkOXmaVt9jPBE86eBIm9vbm7x49qJpFlQdo8HBGF0o6k3fFMdV3qYfKnyPfTyz+FGaZJwTDzOEklOQ27sPbvKtG2/TyzS5qNMQHgOGxFV3LiGlEMW00C1FMfX0NTgeUW1eYtrM+CQu/k9kCvTH3iiSfCqQB1aV7sQiMSQUoajpAB9v2ncuJwexsIg1DJOIw6TH6XAORwkz5bUsU9ROhlnTbomeFpZi4sA+ybdLRTzOONwZEo+z6QR2kjJZwuLdezcZjYe8eOpCNRxT+L7D3HyDznwd33cqkz+JZVm4jkUYeIQ1H601aZJRFCVaKeI44cr6Lc4srOJaDro0lW+RK5IoM1BpZVrJUs+mP3r63mzhRx/rUpFFBb3DmDItkVriYHH/YJt/dPl7dCMLYbVJREFCjINTtTFLSlES6AAtTENiim6dLvWjKf9sn+5xAPyEiZGoBmSTF9ikRcY50MOdpky6GsKEhNNesysCbFmjG0UcJoes+k1kKVGlwpbSaJR+ZFBkdntR5euqMAuudzCmtz8iS4qjnLv6HgvJvf1tvvX+61xaOslycw7LErRaAZ35Ol4ld2767TAcRAhdjf8V2NIiCDwcyyJNMlSh6DRaxFnKh1v3WGst4lj2EfxBafK0JB5lJOOUPC1QhaoWu1n0YhIMJahMkcUF435CvxtTJGbx29isd3f5B+9/j81hgW93sIRpNOSYnr7ZD0pykROJpJIvPOrKTbSg9FQbSnwiWp1/YvcxDGuaPyPX5AWWVSBMToZJky3AR2iBEiV1HaIAH5+iGsV7ONhaYqmMEy3J1849yxNzy7i+ixeYN9u1sWw5nQorbYRbs7wkSQrSLJ/CnIWciPAarU2lNFe37/GDW1f51Np5nl07h2NbtNsBzU5tBks06SBJPrx+h5XFNp1O64jkWNmxJknB/t6ANMkpS8V3b75HL4n44oXnWWnNH20GDxUAQgjsqptkWcZKViuj0lZkJXmuUIUJQBtJUSo+3L3PP7/2FhujDCUdQOPjk5GTkJKLHE87xCImJjXaQ9MBl5pZ9PITveP/mQ4As+Ct6QssZpzCNWpKsywpcXGxtIWPOwXW+Rh9+jndIdMjpDPi0ysneXn5NIv1Nq7jIuxKrFboqmmiK0sfXWn/V7AHIZDCLK5SK3ZHfd6+f52tYZdfOv00Ty2voTGDrc5cDS9wp/92Ar5L04x3r97iidMrLMy3jzy/qk6T0jAcxhweDE27Uine2bzFzf0NLi6d5NnVszT9WsVPru6R49NeeKjFW+3UQkNW5Gz293l9/Sbv7+wwKDBCxkgy0moKX1QtTVUNv0xxa2uD2kxFMYU2zz6PPytB8GcuACYvtF09jNmg8PGwsRkzpkbN7PwaCmE6FSZABAEeKRmudrF1yYJr8US7xbn5eU605mh4oZECqbT7p8oPFTRC6ZJMFfSTiPX+PjcPNrm6v0EgLH7lwks80VkmcFw8aeM4Lo5jG19jaQZwEx5xmqZ899plnj97geV2h7IopqeAVpq8KCmKwvgWlCWFKknKnGs7D/ju7fdwbJuLi6d4Yn6Z5UbH3HdlKChm4RGVllBZKtIipxePedDb5+r+Bnu9nDR3GQpT2AoEGaa2klpSVJCGcsb+yqmYAQnZ9HnoqtvzSS54f24C4OP6yoZYYWNjHEU8PEOwQRDgVyQbGIuEhg4rCycHhWJRdUgYg0xouJIlv0kzcOkEAaFjsDql1mRlQVxkHMRDduIeu/GI/Swi1opCSAJpU5cWnmVTc13m3ZCloEHLr1F3PALbxXdcXGlTKkVaZLy/eZO1zjKrrQUoFUIKFBAXOUmekZQZ4zyll4w5SMbsp2MGWUpcZMS6RGqBb1mcdNvMh3UWghpNN8BzLFzpVMw0RZSl7MUDBnFGHCsGuaJHQkM0kcIybC1KRsQEGPZWKrJp44GKuFJW091ZxO6ftbTn5yIAPq7LYFf2rC5W1Y82Bh0KhYeDqES5HG1XeBRTSyzoJoXQxKS0dAM0RAwpRE6DkAYBB/SR2nx/POl3CBiIMakwevYTUF+pTVYsK7lAw54y2HdHSDwpybWi1BpfGh9jJSbtXkGhNbFW0z660pBWVBJLGMMRLUwq42sXB4+ObhkneIRx5hRmej5kjK8DUpFSanCEi4NLJjIiIhSKGiEKbT4X+ujvFEklTGVqKBfbOFqS8/Ny/ZkOgI8WyWYQJSuegSl83YkKEa52yUVZwXBLajqsAsZGI8gpqBMyp9sMxIicgoZuEIuEhJSONpamWmhSMuq6Rk/0q1YgZGTY2CTE5FVunJJXO6cxeSiqYJ11OwHwtH3kfVvVHy42Aqhpr0JD2fi4pGQE+FXa59PQdUCTiaL6mxQjIhCCHn0mAOOQgEN6Br4hCsrq1DQSJ1BSUAqT66dkU+UOjcKa0uHFNCgeB8An7kQAG2e6ID0c8oprNHmABqti42qLQphBGcJ8vaHr5OTUqVWEzXJK1atTx8KuToAIR9vUqZFTkIgMB4uElECH5CLDwcHRFgeii4tHQY4AxsTTFMIxXi2kVcEpAB8PgYVdqe0UZNQJKKoAD7VPX4yrE0xX/swmmAWCWERY2mIsYmraJxU5PQZkImdOt4mr/wzIxKagJBdmym5pQSySqTrzhKNh5ioPOwGpn4s1Y/NzdR0fukx615Muka4wRRKJEmJKysvIcasOka528jExPl7VXXLpMaCgrAppjS1sxsRVoOSkmL64LWxCHZCR06KJ1Fa1k4Y0COkzoBAmRfK0S42AXbFPqH1ikeNUO31Bjqc9hgKGJJWvgmIsYjxcYsaYst6ly5hSKApyxkTURYiLw47YnwaJrSW7Yt+4cOIQaJdEZFWdZLaHuIIxT3SZ9XTzsKoCuPwzVeD+wgXABFE6WyTPcownAN2CAh8XjWIoxlhQFc8ZqUhJiKt+vNnxR4wICMwQCKoCuyRmNP19Ad40eLSApq4xYlTl9RaHok9EjKttbG1UEgZiiNaKtm5iY5MzQqNp6jqyCsyIZPoXjIkp0LRpIrHJ0VXfhQoPJSsISFkFvyAXBY52p/qaBmHrVFRF092xMbDzvCKtpBWTa7LYixkFh5+3y+bn9JoMzVSVbsipXLuROJk8bBfXqDlTEIus4iQoLCwySmxsPON1X7X5iorsXVQL38fGZsQIH4+AAA3EpGjBFEZgwGGSROS4VY4tEGQip6nrjEmnUjEJKRkZpSgrvH1eyYT7FMT0GSCROLgMGE4D3K2CWmCRVl4rGTlKaCxtUdMeSijjuyuYytUbcFte7fam8HawKasg0H/GWpu/sDXAn3Q5lc/ghGAzoeU5ONM5Qlkt/EmdYBaBGaJ52qWkMDJ+2kyYTevVYiQimrpBSFD10bPp73FxUVURWVR7sKyA3g5utcALPFwaukZPDCpz8Qy/CjzDexjRoEafYZUkWZQoAnxikioALNIKNVtSEomo6oLpadFdVmmMg22oi9XnD9sO2dgV8kf9XK8Lm1+Qy3QtyunJMHmwpqWXV8M1ezrLLKvujaqwLgizcFNy3OplM6eDw5jIQAaEsW71cIlEhKMdElJq+GQVSNjGJiKpJquSBvVpsGQioy+G2NpUKikpGqYnwI7Yr3QzZSVKa+FXAaCEYlAFgqddEpFWrVkx/VsnXaeyEqXUzKoyyIqxO/t6/fxfvzAnwB+/A9jTPN7siiYNsDAASgtrinicnT5YM9o1RhLWgNyUmOBVjQCwj4ujnWkKoarZhCmEFS3d4EB0CXRAJjJKChq6NoUaxyI1orPaYOqV0FPsjdQWQoClrap2SXEqeYGEDLsq+Cd7+yQQJu+t6nuLabvzF28p/MIHwOwUU87wHGcRjbpKISapywTprir06QSDFGiTFkUiQmNcUEIdooSamrspFJY2AzlVBYFAYGlJItJpeiO0pBRltYOX1azgSFhqcnpN1DM0uupmOdPCVU51l8ypVsx47c7WSL/YG+Av+DW7ACY79yzMQk19Fznaeat5wqRFOAHgxSKu4Bh29XMFYzFGIPAm+CMcUpFRVt0oC4u6rlX9d5sJ7LsQBQkpblVASySlUBU0ocTBqfS7ZIXTqbSUqqmtnJoTiqrYFceC/Rd94T8OgD9xmiCOtVZnuyAPf66maUVZLepyutCc6pSQiOnXJ6JRk9NEAEMxrJYsMyIAcpqLT1qYMUkVXmboZn5vVlkKHe3o+mOdFPXjB/s4BfrXD4aH8+MjBGSVzlS7sEROC8jJv53IvUzqDVV1m6wqUErUTLv2yO9rsstPWqYl5UfSNzGT0z++Hp8Aj/z64wrDSQBMYMLHBHWrNuTk+yYBcVRrmN160uWRMzj6SStWU1Y8W2uay39c+mb9dE1+HgfA4+v/v3aYTY4eLq4/jh87SZceDrKjyWtxLAGTf8Iif7z7Pw6AT2xgPHyS/HGnif4TcvRZeMfj69Ffj8/Px9fjAHh8Pb4eB8Dj6/H1OAAeX4+vxwHw+Hp8PQ6Ax9fj63EAPL4eX48D4PH1+HocAI+vx9fjAHh8Pb4eB8Dj6/H1OAAeX4+vn4/r/wP2Gy/ln6iaZwAAAABJRU5ErkJggg==',
    site: SITE + '/',
    languages: ['en'],
    hosts: ['mangadot.net'],
    browserCheck: true,
    settings: [
      {
        key: 'languages', type: 'text', label: 'Chapter languages', default: '',
        help: 'Language codes, separated by commas: en, es, fr… Empty = every language. Only changes what is fetched: the chapter filter on a series page in Hon hides languages and groups without fetching again',
      },
      {
        key: 'deduplicate', type: 'toggle', label: 'One copy of each chapter', default: false,
        help: 'When several groups upload the same chapter, keep one: from the group with most chapters of the series, then the newest. The chapter filter on a series page in Hon can do this per series, with groups you prefer',
      },
    ],
    // Not documented; the site's own pages back off on 429s. Kept well under what a reader does.
    rateLimits: [
      { host: 'mangadot.net', path: '^/(api|view-all)/', requests: 3, seconds: 1 },
      { host: 'mangadot.net', requests: 8, seconds: 1 },
    ],
    links: [{ match: '^https?://(?:www\\.)?mangadot\\.net/(?:manga|series)/(\\d+)', id: '$1' }],
    sorts: [
      { key: 'latest', label: 'Latest update' },
      { key: 'relevance', label: 'Relevance' },
      { key: 'views', label: 'Most viewed' },
      { key: 'tracked', label: 'Most tracked' },
      { key: 'rating', label: 'Top rated' },
      { key: 'chapters', label: 'Most chapters' },
      { key: 'alphabetical', label: 'Title' },
    ],
    feeds: [
      { key: 'latest', label: 'Latest updates' },
      { key: 'new', label: 'Recently added' },
      { key: 'popular', label: 'Most viewed' },
      { key: 'tracked', label: 'Most tracked' },
      { key: 'top', label: 'Top rated' },
    ],
    filters: [
      {
        key: 'ratings', type: 'multiselect', label: 'Content ratings', default: RATINGS,
        help: 'All of them by default: what to leave out is up to you',
        options: RATINGS.map((r) => ({ value: r, label: r[0].toUpperCase() + r.slice(1) })),
      },
      {
        key: 'status', type: 'select', label: 'Publication status', default: '',
        options: [{ value: '', label: 'Any' }, ...STATUSES.map((s) => ({ value: s, label: s }))],
      },
      {
        key: 'origin', type: 'multiselect', label: 'Type', default: [],
        help: 'None picked = any',
        options: [['JP', 'Manga (Japanese)'], ['KR', 'Manhwa (Korean)'], ['CN', 'Manhua (Chinese)'], ['EN', 'Comics (English)']].map(([value, label]) => ({ value, label })),
      },
      { key: 'longstrip', type: 'toggle', label: 'Only long strips', default: false, help: 'Read by scrolling, as webtoons are' },
      { key: 'minRating', type: 'number', label: 'Lowest score', help: "The site's readers' average, 1 to 10. Empty = any" },
      { key: 'minChapters', type: 'number', label: 'Fewest chapters', help: 'Empty = any' },
      { key: 'yearFrom', type: 'number', label: 'From year', help: 'Of publication. Empty = any' },
      { key: 'yearTo', type: 'number', label: 'To year', help: 'Of publication. Empty = any' },
    ],
    capabilities: ['suggest'],
  },

  /** @param {Hon.Query} q @param {number | null} cursor @returns {Promise<Hon.Page<number>>} */
  async search(q, cursor) {
    const page = cursor || 1;
    if (q.feed === 'new') {
      // Only the site's own page lists by date added. adult=both: it hides nothing (guests' default hides adult titles).
      const r = await host.fetch(SITE + '/view-all/recently-added.data', { query: { adult: 'both', page, _routes: 'pages/ViewAllPage' } });
      if (!r.ok) await checked(r);
      const d = routeData(await r.text())?.['pages/ViewAllPage']?.data?.data;
      if (!d?.manga_list) throw host.error('site', 'MangaDot changed its Recently added page; this extension needs an update.');
      const p = d.pagination || {};
      return { items: d.manga_list.map((/** @type {any} */ m) => toItem(m)), next: page < (p.total_pages || 0) ? page + 1 : null, total: p.total_manga };
    }

    const f = q.filters || {};
    /** @param {ExtensionHost.Json | undefined} v @returns {string[]} */
    const list = (v) => (Array.isArray(v) ? v.map(String) : []);
    /** @type {string[]} */ const genres = [];
    /** @type {string[]} */ const tags = [];
    let ratings = list(f.ratings).length ? list(f.ratings) : RATINGS;
    /** @type {string[]} */ const notRatings = [];
    let status = String(f.status || '');
    let origins = list(f.origin);
    let author = '', artist = '';
    const index = q.include.length || q.exclude.length ? await names() : null;
    for (const [given, on] of /** @type {const} */ ([[q.include, true], [q.exclude, false]])) {
      for (const t of given) {
        const at = t.indexOf(':'), ns = at < 0 ? '' : t.slice(0, at), name = (at < 0 ? t : t.slice(at + 1)).trim().toLowerCase();
        const sign = on ? '' : '-';
        if (ns === 'rating') on ? (ratings = ratings.filter((r) => r === name)) : notRatings.push(name);
        else if (ns === 'status' && on) status = STATUSES.find((s) => s.toLowerCase() === name) || status;
        else if (ns === 'type' && on) origins = Object.keys(CATEGORY).filter((k) => CATEGORY[k].toLowerCase() === name);
        else if (ns === 'author' && on) author = name;
        else if (ns === 'artist' && on) artist = name;
        else if (index && (ns === 'genre' || (!ns && index.genre[name]))) {
          if (index.genre[name]) genres.push(sign + index.genre[name]);
          else if (on) throw host.error('site', 'MangaDot has no genre "' + name + '".');
        } else if (index && (ns === 'tag' || (!ns && index.tag[name]))) {
          if (index.tag[name]) tags.push(sign + index.tag[name]);
          else if (on) throw host.error('site', 'MangaDot has no tag "' + name + '".');
        }
        // Hon applies what the site can't (excluding a status or an author) through the user's own rules.
        else if (on) throw host.error('site', 'MangaDot has no tag "' + t + '".');
      }
    }
    ratings = ratings.filter((r) => !notRatings.includes(r));
    if (!ratings.length) return { items: [], next: null, total: 0 };

    const feedSort = /** @type {Record<string, string>} */ ({ latest: 'latest', popular: 'views', tracked: 'tracked', top: 'rating' })[q.feed];
    const sort = feedSort || q.sort || (q.text.trim() ? 'relevance' : 'latest');
    const j = await get('/api/search', {
      search: q.text.trim() || null,
      genres: genres.length ? genres.join(',') : null,
      tags: tags.length ? tags.join(',') : null,
      // Every rating is the site's default too; only send a narrower choice.
      content_rating: ratings.length < RATINGS.length ? ratings.join(',') : null,
      status: status || null,
      origin: origins.length ? origins.join(',') : null,
      author: author || null,
      artist: artist || null,
      format: f.longstrip ? 'longstrip' : null,
      min_rating: f.minRating ? Number(f.minRating) : null,
      min_chapters: f.minChapters ? Number(f.minChapters) : null,
      year_min: f.yearFrom ? Number(f.yearFrom) : null,
      year_max: f.yearTo ? Number(f.yearTo) : null,
      sortBy: sort,
      sortOrder: sort === 'alphabetical' ? 'asc' : 'desc',
      filters: 'off',
      limit: LIMIT,
      page,
    });
    const p = j.pagination || {};
    return { items: (j.manga_list || []).map((/** @type {any} */ m) => toItem(m)), next: page < (p.total_pages || 0) ? page + 1 : null, total: p.total_results };
  },

  /** @param {string} id @returns {Promise<Hon.Item>} */
  async item(id) {
    const [j, list] = await Promise.all([get('/api/manga/' + id), chapters(id)]);
    const item = toItem(j.manga, true);
    item.chapters = list;
    if (!list.length) {
      const langs = languages();
      const have = (j.manga.chapter_languages || []).filter((/** @type {string} */ l) => !langs.includes(l));
      const where = langs.length ? ' in ' + langs.join(', ') : '';
      item.description = 'No chapters' + where + ' on MangaDot' +
        (langs.length && have.length ? '; there are some in ' + have.join(', ') + " (Chapter languages, on the extension's page)" : '') + '.' +
        (item.description ? '\n\n' + item.description : '');
    }
    return item;
  },

  /** @param {{ id: string, chapter: string | null }} req @returns {Promise<Hon.Image[]>} */
  async pages(req) {
    const m = /^([uc])(\d+)$/.exec(req.chapter || '');
    if (!m) throw host.error('site', 'Pick a chapter of this series.');
    const type = m[1] === 'u' ? 'upload' : 'chapter';
    const path = (type === 'upload' ? '/api/uploads/' : '/api/chapters/') + m[2] + '/images';
    let r = await host.fetch(SITE + path, { headers: { Accept: 'application/json' } });
    if (r.status === 403) r = (await signedGet(path, m[2], type)) || r;
    const j = await checked(r);
    const images = j.images || [];
    if (!images.length) throw host.error('site', 'MangaDot has no pages for this chapter.');
    return images.map((/** @type {any} */ i) => (/^https?:\/\//.test(i.url) ? i.url : SITE + (String(i.url).startsWith('/') ? '' : '/') + i.url));
  },

  /** @param {string} text */
  async suggest(text) {
    const t = text.trim().toLowerCase();
    if (!t) return [];
    const index = await names();
    const extra = [...RATINGS.map((r) => 'rating:' + r), ...STATUSES.map((s) => 'status:' + s.toLowerCase()),
      ...Object.values(CATEGORY).map((c) => 'type:' + c.toLowerCase())];
    return [...Object.keys(index.genre).map((g) => 'genre:' + g), ...Object.keys(index.tag).map((g) => 'tag:' + g), ...extra]
      .filter((k) => k.includes(t))
      .sort((a, b) => Number(!a.split(':')[1].startsWith(t)) - Number(!b.split(':')[1].startsWith(t)) || a.localeCompare(b))
      .slice(0, 20)
      .map((tag) => ({ tag }));
  },

  tests: {
    async 'latest updates list series with covers'() {
      /** @type {Hon.Page} */
      const r = await this.search({ text: '', include: [], exclude: [], sort: '', feed: 'latest', minPages: 0, maxPages: 0, filters: {} }, null);
      if (!r.items.length) throw new Error('nothing listed');
      if (!r.items.some((i) => i.thumb)) throw new Error('no covers');
    },
    async 'a series opens with chapters, and a chapter has pages'() {
      /** @type {Hon.Page} */
      const r = await this.search({ text: '', include: ['genre:action'], exclude: [], sort: 'tracked', feed: '', minPages: 0, maxPages: 0, filters: {} }, null);
      const item = await this.item(r.items[0].id);
      if (!item.chapters?.length) throw new Error('no chapters');
      const pages = await this.pages({ id: item.id, chapter: item.chapters[0].id });
      if (!pages.length || !String(pages[0]).startsWith('https://')) throw new Error('bad pages');
    },
  },
};

// For the offline tests.
var mangadotInternals = { when, upload, smallCover, people, routeData, toChapter, onePerNumber, uuid, toItem, signature };

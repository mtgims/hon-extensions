// @ts-check
// Atsumaru (atsu.moe), through the API and the search index its own pages use. Its pages are
// AVIF pictures only.

const VERSION = '1.0.1';
const SITE = 'https://atsu.moe';
const CDN = 'https://cdn.atsu.moe/static/';
const LIMIT = 40;
// The site spells Manhwa "Manwha" in its data.
const TYPES = ['Manga', 'Manhwa', 'Manhua', 'OEL'];
const STATUSES = ['Ongoing', 'Completed', 'Hiatus', 'Canceled'];

/** @param {ExtensionHost.Response} r */
async function checked(r) {
  if (r.ok) return r.json();
  if (r.status === 404) throw host.error('notFound', 'Not on Atsumaru (removed, or a wrong link).');
  if (r.status === 429) throw host.error('limit', 'Atsumaru asks to slow down. Try again in a minute.');
  throw host.error('site', 'Atsumaru answered ' + r.status + '.');
}

/** @param {string} path @param {ExtensionHost.FetchOptions['query']} [query] */
async function get(path, query) {
  return checked(await host.fetch(SITE + path, { query, headers: { Accept: 'application/json' } }));
}

/** @param {unknown} p */
function image(p) {
  const s = String(p || '');
  if (!s) return undefined;
  if (/^https?:\/\//.test(s)) return s;
  return CDN + s.replace(/^\/+/, '').replace(/^static\//, '');
}

/** @param {unknown} t */
const typeName = (t) => (String(t) === 'Manwha' ? 'Manhwa' : String(t || ''));

/** A list entry (home lists, search documents, related titles). @param {any} m @returns {Hon.Item} */
function toItem(m) {
  /** @type {string[]} */
  const tags = [];
  const type = typeName(m.type);
  if (type) tags.push('type:' + type.toLowerCase());
  if (m.status) tags.push('status:' + String(m.status).toLowerCase());
  if (m.isAdult) tags.push('other:adult');
  if (m.officialTranslation) tags.push('other:official translation');
  for (const a of m.authors || []) if (typeof a === 'string') tags.push('author:' + a.toLowerCase());
  for (const t of m.tags || []) if (typeof t === 'string') tags.push('tag:' + t.toLowerCase());
  const cover = m.largeImage || (m.posterMedium ? String(m.posterMedium).replace('-medium.', '-large.') : m.poster || m.image);
  const year = Number(m.releaseYear || m.year);
  return {
    id: String(m.id),
    title: m.title || '',
    thumb: image(cover),
    url: SITE + '/manga/' + m.id,
    kind: 'series',
    tags: [...new Set(tags)],
    category: type || undefined,
    rating: Number(m.mbRating) > 0 ? Math.round(Number(m.mbRating) * 5) / 10 : undefined,
    posted: year > 1900 ? year + '-01-01' : undefined,
    description: m.synopsis || undefined,
  };
}

/** Genre and tag ids by lowercase name; kept a day. @returns {Promise<{ genre: Record<string, string>, tag: Record<string, string> }>} */
async function names() {
  /** @type {{ genre: Record<string, string>, tag: Record<string, string> } | null} */
  let index = await host.cache.get('names');
  if (!index) {
    const j = await get('/api/explore/availableFilters');
    index = { genre: {}, tag: {} };
    for (const g of j.genres || []) index.genre[String(g.name).toLowerCase()] = String(g.id);
    for (const t of j.tags || []) index.tag[String(t.name).toLowerCase()] = String(t.id);
    await host.cache.set('names', index, 86400);
  }
  return index;
}

/** Backticks quote values in the index's filters. @param {string[]} list */
const quoted = (list) => list.map((v) => '`' + v.replace(/`/g, '') + '`').join(',');

/**
 * One of the site's home lists, merged from its safe and its adult list (it serves no mixed
 * one): each keeps its own place, and a page takes the newest of both.
 * @param {string} path @param {string} adult @param {{ s: number, a: number } | null} at
 */
async function homeList(path, adult, at) {
  const s = at?.s ?? 0, a = at?.a ?? 0;
  /** @param {boolean} grown @param {number} offset */
  const list = async (grown, offset) => (offset < 0 ? [] : (await get('/api/home2/' + path, {
    offset, limit: LIMIT, mediums: 'Comic', types: 'Manga,Manwha,Manhua,OEL', adult: grown ? 1 : null,
  })).items || []);
  const [safe, grown] = await Promise.all([adult === 'only' ? [] : list(false, s), adult === 'none' ? [] : list(true, a)]);
  /** @type {any[]} */
  const merged = [];
  let i = 0, j = 0;
  while (merged.length < LIMIT && (i < safe.length || j < grown.length)) {
    const takeSafe = j >= grown.length || (i < safe.length && Number(safe[i].updatedAt) >= Number(grown[j].updatedAt));
    merged.push(takeSafe ? safe[i++] : grown[j++]);
  }
  const safeLeft = adult !== 'only' && (i < safe.length || safe.length === LIMIT);
  const grownLeft = adult !== 'none' && (j < grown.length || grown.length === LIMIT);
  return {
    items: merged.map(toItem),
    next: safeLeft || grownLeft ? { s: safeLeft ? s + i : -1, a: grownLeft ? a + j : -1 } : null,
  };
}

/** @type {Hon.Extension<any>} */
var extension = {
  manifest: {
    id: 'moe.atsu',
    name: 'Atsumaru',
    version: VERSION,
    support: 'https://github.com/mtgims/hon-extensions',
    api: 1,
    description: 'Search, read and download manga, manhwa and manhua from atsu.moe, chapter by chapter. Its pages are AVIF pictures',
    icon: 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAQAAAAEACAYAAABccqhmAAAYSUlEQVR42u3d+3NU533H8c85Wt3v98tqJYy4yAiBdRcgaaXdPbsL7kzzQ5NOc2n7L7T9qclMkp/bzrTpTNuZ1E3bZDqTtJPESac4rTHaizB3AxYGc7EJCJAQRggQAiHt8/SHtRwbCaPL7nN29XxeM/ziGfM8u+y+dfbo7PcYroZNEkSkJdPuDRCRfRgAIo0xAEQaYwCINMYAEGmMASDSGANApDEGgEhjDACRxhgAIo0xAEQaYwCINMYAEGmMASDSGANApDEGgEhjDACRxhgAIo0xAEQaYwCINMYAEGmMASDSGANApDEGgEhjDACRxhgAIo0xAEQaYwCINMYAEGmMASDSGANApDEGgEhjDACRxhgAIo0xAEQaYwCINMYAEGmMASDSGANApDEGgEhjDACRxhgAIo0xAEQaYwCINMYAEGmMASDSGANApDEGgEhjDACRxhgAIo0xAEQaYwCINMYAEGmMASDSGANApDEGgEhjDACRxhgAIo0xAEQaYwCINMYAEGnMYfcGaP2klJBSKlvPMAwYhmH3w6YEYADSnJQSpSUlyM3LA5D8CAghMTU1hWfPnjECGwADkMZiQqCzox3f+c630djQACGSGwDDAGKxGH755q/wgx/8PZ4+fcoIpDkGII1lZWbiD7/2NXR3dSld95vf+DoOvX0IJ0+dQkZGht1PA60DTwKmKSEEXC4XBgfdytcuKSmB5bdgmnz5pDv+C6YpIQQsnw91dXW2rG/5fKipqVF68pESjwFIQ1JKlJSUYGho0LY9vLL5FezbtxexWMzup4PWgQFIQ0IItLa24rXXdtu2h0yHA8FAAAUFBTwKSGMMQBpyOBwIBPwoKCiwdR9dXZ3YtKmRAUhjDECaEULA6ayD1+OxeysoLy9HMBCwexu0DgxAmhFCwO12w+Wqt3srAADL8qGiooJHAWmKAUgjUkoUFhbC6/GkzK/gtm3bhj29vTwZmKZS41VEKyKEQHNzM7q6Ou3eymeys7NhWT7k5ubyKCANMQBpxDRNBAIWiouL7d7KF+zduwcuVz0DkIYYgDQhhERNTQ38lmX3VpaoqamBZVkMQBpiANKEEDHs3bsHjY2Ndm9lWX7Lh9LSUkYgzTAAaUBKifz8fFg+HzIzM+3ezrJaWlrQ2dkBIYTdW6FVYADSgJQSTU1N6O3ttXsrL5SXlwevx5OygaLlMQBpwu+3UFFRbvc2vtTg4CCczjoeBaQRBiDFSSlRWVmJ/cHUv+LO6azD0OAQzwOkEQYgxcViAt1dXXjllVfs3spLxX9N6UdRUREjkCYYgBQmJZCTE7/QJicnx+7trMhrr+3G7l27+DEgTTAAKUxKgU2bNqGvb5/dW1mxwsJCDA66U+ZSZfpy/FdKYVJKWFZ88k46CQT8qKur5VFAGmAAUpSUEmWlpfD7U+/Kv5dxuVzYt3cfA5AGGIAUJYRAW3s7Xm1utnsrq+ZwOLB/fxCFhZwWlOoYgBTlcDjg83qQl5dn91bWpLOzA9u3bedRQIpjAFKQEAINDQ3weIbs3sqalZaWwuv18MYhKY4BSEFSSni9HjidTru3si6WZaGqqpIfA1IYA5BipJQoLi6Gz+dN+5+eTU2b0d3dzWlBKYwBSDFCCOxsacHuXbvs3sq6ZWdn4/deP4D8/DweBaQoBiDFZGRkwOfzorCw0O6tJERPTw8aGzcxACmKAUghQgjU1dXB5/PZvZWEqaysRMDPaUGpigFIIUIIuAf60djYkPS15ufn8eDBAyWPy+PxoLysjBFIQQxAilgc+e33+5XccvvmzZv4v7ffVvLYdux4FR0dnBaUihiAFCGEwLatW9HR0a5kvVAojF//+r8xMzOT9LVyc3MRCAaQnZ2t5LHRyjEAKcI0TfgDfpSUlCR9rfn5eZx7/32cPXsOY2M3lTy+gf4+OJ1OHgWkGAYgBUgpUV1dDb+l5uTf5OQkjh8/gfv37yMciShZM35y08sApBgGIAXEYvGR35s3b1ay3rFjxzE5OQkhJKLRKB4/fqxk3aHBQRQXF/NkYAphAGwmpURefh4sS83I7/mFBYwcOYInT54gI8PE6PujuHTpspLH2t7RjrbXXuNRQAphAGwmpcSmhkb09vQoWW/89m0cPXoUpmnCMAzcm5rC4cOHlaxdkJ8Py/LB4XAoWY9ejgFIAcFgAJWVlUrWCoXDmJi489nILsMwcOjQO7h3756S9b1eL+rqODo8VTAANpJSoqKiHIGAX8l6s0+e4PDhEObn5z/7b4Zh4ONr13DixEkle3A66zDQ388ApAgGwEaxmEBPdw+2bt2mZL2LFy7i9OnTXxjYaRgGZmZmcHh4WMm39uLfdfBwWlCKYABslJOTDa/Pi5wcNRfIhEIhTE1NLfmasWmaODJyBOPj40r20dXdjR07dvAoIAUwADaJT/1xoV/RyO/79+8jFA4vO2PANE2MT0xgZOSIkr2UFBfD5/NxdHgK4L+ATaSU8Pl8qK2tVbLe6Oh5XL360QuHjMzNzSEcjmBubk7JfoKBAKqrqyEEPwbYiQGwgZQSJSUlSkd+hyMRPHz48IUBMM0MnDx1Crdv31ayH5erHr093RCC04LsxADYQAiBjo4O7GxpUbLe3bt3EX7B4f8i0zRw584dHDr0jpI9ZWVlIRgMIC+P04LsxADYICMjA0ODbmUjv0+dOo0bN8ZeOmNQCIHoyIiyS4N7e3uxdesWBsBGDIBiQgi4XC54vV5l60WjUczMzLw0AKZp4ty5c7h27ZqSvVVUVMDaQNOP0hEDoJiUEkODg6ivVzPye2JiApHoyIrOuBuGgXv3pnD48LCy58PyWygvL+dRgE0YAIWklCgqKkIw6Ff2K7Aj7x7F7du3VzxiXEqJUDh+wlCFLU1N6OS0INswAAoJIbBzZwt2796tZL1nz+YRjUbx9OnTFQfANE1cunQJFy5cULLH3NxcBDktyDYMgEKmacLj8Sgb+X3r1k0cO3Z8VUcbhmFgenoakUhU2fPS19+HTY2NPAqwAQOgiBACtbW1yqb+AEAkEsWdO3dW/XHDMAwceucwpqamlOyztqYGluXjeQAbMACKCCHQ39+HxsZGJes9efIEkWgUCwsLq/5/DcPAjRs3cObMWWXPj8frQWlpCSOgGAOgwOLI7/3BoLJhGL/97XWcOXNmTScbDcPAw4cPEVE0LxBA/HZou3fzY4BiDIACUkps2bJF2chvAAiFQ7h795M132DUNE0Mh0KYmJhQst/8/Hz4/ZaSsWj0OwyAIn7Lh9LSUiVrPZqZQTgcWddPU8MwcPv2OI6fOKHqKcLQ0BBHhyvGACSZlBJVVVWwFJ78u3L5Mj744MK6rjUwDAOzs7OIhNd2HmEtXPX18Ho8DIBCDECSxWIx7NmzB1u2bFG25nAovOzgj9UyTRPvvvuuskEhhmHA4xlCUVERTwYqwgAkkZQS+Xl5CAb9yMrKUrLm/fvTCIXC637zA78bFBKJjijZOwC0t7dhx45XeRSgCAOQRFJKuFwu9HR3K1tz9Pworl69mpAAAPHbiEUiETx9+lTJ/ouKipTdIJUYgKSSUiK4P4iqqipla0bCXz74Y7VM08SpU6eVDQoBAMvnQ21tDY8CFGAAkkRKifLycvgUfe0XiA/+CIUjCXvzA/HP5ZOTk3j77UPKHkdjYwP6+voYAAUYgCQRQqC7uws7dryqbM344I8bCQ3A4mNROSjE4XDA8vlQUMDR4cnGACRJdnYWLMuHnJwcJestvklXMvhjtUzTxPvvj+Kjjz5S8lgAoLu7C02bNzMAScYAJIEQAvXOevT39Slbc2JiApFINClzBgzDwNTUFIaHQ8oeT1lZGYLBgLL1dMUAJIGUEl6fV9nIbwB4d5WDP9bymIZDYTx48EDZY/L7LVRVVfEoIIkYgASTUqK4uBh+y5e0N+Pz5ufnEY2OrGrwx2qZponLly/jgw8+UPKYAGDz5s3o7elRcssyXTEACSaEQGdnh7KpPwBw89YtHDt2LKljxuKDQh4ovSgoOzsblt+H3NxcHgUkCQOQYA6HA56hIWUjvwEgGonizuRk0ucMmqbaW4kDwN49e7CpsZEBSBIGIIGEEHA66+DxDClbc3Hwx+dv+Z0shmFgbGwM7713Rtnjq66uVnoHJd0wAAkkpYTb7YbTqWbkNwBcv34d7723tsEfq2UYBh49eoRwJKL0J3IgEEBZaSmPApKAAUiQ+MjvQgQDAaXXsQ+Hwrh7966yE46maSIcDisbFAIA27dvQ1dXF68MTAIGIEHiI79b0dbWpmzNmQQM/litxUEhx44dV7Zmbm4uvF4PpwUlAQOQIKZpYmhoEEVFakZ+A8CHly5hdHQUQDxAyfjz/GG3YRjx8w4RNecdFrndA2hocPEoIMHUTKjc4BZHfgcUn6y69OElVFSUo6qqMil//9zcM0xOTmJubu4LHzFM08TRo0cxPj6OhoYGJY+1rq4OXo8HH330hpL1dMEAJIAQAvv27VX2Zlj0la/8PizLQrI+/i8sLOCH//wGfvSjf/3CkcDioJBwOIJvfeubSh6rYRjw+y387D//C48ePVJ2zmOjYwDWSUqJgoICHNgfVP4ZNT8/H/n5+Uld40//5I9x8OBbuHXr1hd+07CwsIBodARf/eofKPvCU2trK3bv3oVIJMqBIQnCcwDrJKXE1q1b0dnZafdWksLpdGLf3r1LPnubpolTp09jbOymsr0UFBRgaHBQ2Y1VdcBnMgF8Pi/Kysrs3kZSOBwO9Pf3Lbkc1zAM3L17F4cOqRsUAgCW5ePo8ARiANZBSonKykqlI7/t0Nvbg7q62iW/EYjPIDiCmZkZZXtpaGiA2z3AACQIA7AOsVgMPd3d2Kpw5Lcdampq4Ha7l/0YcP78KK5eVTcoJCMjA/uDAY4OTxAGYI2klMjLy8OB1/dv+HvbG4aB/r6+JSO64oNC7iMUCindT1tbG7Zv28ajgARgANZISomGhgb09vTYvRUlOjra0dDQsOSnrpQSobDaQSHFxcXwWT6eDEwAPoNrJKVEMBBQOvLbThUVFRh0D0A8F4D4oJArGD1/Xul+LMuH6upqfgxYJwZgDaSUKCsrU/q131QwMNCP4uc+e8cHhUxjZOSI0r00bd6MvXt6OS1onRiANVic+tPSssPurSjV2tqKpqalk3pN08Q776gdFJKZmYlgMIj8/HweBawDA7AGWVlZCPj9yM3NtXsrSpWWlsLtdi/7BaEbN27g1OnTSvfT3d2FxmXOS9DKMQCrJIRAfb0T/f39dm/FFoPuAZQ+N5wjPihkBiMjR5S+GSsqKhDcH7T7KUlrDMAqCSHg9XhR56yzeyu22L59O5qbm5e9JiAcjuDOnTtK9+PzelFeXs6jgDViAFZhceS3xzMEXb+LVlRUBLd7YMm38eKDQm7j2PETSvfT3NyMnp5uxGK8JmAtGIBVEEKgvb0NHR3tdm/FVoNuNyqe+6lrGAZmZ2cRjUaxsLCgbC85OdnwWxZycrJ5FLAGDMAqOBwO+LzepH8FN9Vt3vwKWne1Lvsx4N13j2J8XN28QADYt28v6uvrGYA1YABWSAgRn0rj9di9Fdvl5+djYKB/yXfyTdPExPg4oiPqbh4CALW1tbAsHwOwBgzACgkh0N/fp3TkdypzD7hRUVGx5E03Nz+PSCSKubk5pfvx+bwoKSlhBFaJAVgBKSUKCwvhtyxOovlUcXERMjMzl7zhMkwTJ0+exM2b6gaFAMDuXbvQ0dHOLwitEkeCrYAQAi0tLejqUjv1Z25uDtPT0xAihX6qGfE3+XAojOnp6WV/G3D37l0cHg6hqalJ2bby8vLg9XgQDqu9aUm6YwBWwDRNeDxDKC4uVrru/xw8iL/+q79BTIikDf5cGwMPHjzA7OzsssM5Y7EYRkZG8I2v/5HSeyQODQ3B+cMf4saNMX5TcIUYgJcQQqKmphr7gwGl6z579gzDwyH89vr1lPzYYRjGCyfzmqaJs2fP4aOPP0brzp3K9uR01sHtduPHP/6J3U9P2mAmX0IIgZ6ebrhcLqXr3rp1C8ePHUdGRgZM00y5P182ltswDNy7dw/DwyGlz1lGRgYCfj8KCwv5MWCFGIAvIaVEfn4eXj9wAFlZWUrXDoXCSm75nSxSSoTDETx8+FDpuu3tbWht3cmTgSuUnq8uReIjv7egp6db6bpPnjxBdGRE6RV1iWaaJj788ENcuHBR6bpFRUUYGhpK23CqxmfpJSyfD+Xl5UrXvHbtGs6cOZvWL+LFQSGRSET52sFAALW1NTwKWIH0fYUlmZQSFRXl8Nkw8ns4FMYnn3yS9re/MgwDh945rHRQCAC4XPXYs2cPA7ACDMALCCHQ2dGBLQp/lw0Ajx49Qjgc3hAvXsMwcP36dZw5c1bpupmZmdgfDC6ZYkxLMQDLkFIiJycHBw4cUD7158MPL+HChYtpffi/KD4o5BEi0ajyN2J3dxe2bt3KALxE+r/KkkBKicbGRuzbt1f52uFIBPfv30/7w/9Fdg0KKSsrg+Xz2v3wUx4DsAwpJfx+C9XV1UrXnZq6j8OHhzfMmx+IHwXcunULxxUPCgHio8OX+8IS/Q4D8BwpJUpLSzE0NKh87XPnzuHjjz/ecAGYnZ1FRPGgEABoampCV2cnpwV9CQbgOUIItLW9hp0KL2FdFIlG8fDhww0VAODzg0LGla6bk5OD118/gNzcHB4FvAAD8JysrCwEAwHkK/wSCwBMTk4iHA5viJN/zzNNE+Pj44hEosrX3rt3DzZt2sQAvMDGe7WtgxACTqcTbrdb+donTpzE2NjNDffTf9H8/DzCkSiePn2qdN2qqir4/RYD8AIMwOfER3574KxXO/UnFoshEo3i8ePHGzYApmni1KlTGBsbU762Z2hwyb0MKI4B+JSU8tPryAeVj/weH5/AyMiRDXn4v+izQSGHh5Wv3dLSgva2tg1xcVWibdxX3CoJIbCrtdWWkd8jIyMYHx/f0AEA4s9xNDqCx48fK103Ly8PwWBA+Tc608HGfsWtgsPhgN9vobCwUOm6c3NziETVD9G0g2maeH90FFeuXlW+9oB7APVOJ48CnsMAIP6Tqba2Fj6f+i/+jN28iRMnTqbk1J9EMwwDU1NTCIXCyteudzrh9XoZgOcwAPh05HdfH1yueuVrh4ZDmJyc3LAn/54npUQoFMKDBw+Urz046EZRURFPBn6O9gGQUqKgoAA+n1f5T+HZ2VlER0YQi8XsfhqUMU0Tly9fwfnzHyhfu6OjA7uWuaORzrQPgBACzc3b0d3dpXztK1eu4OzZ9B78sVrxQSEPEA6r/xhQWFgAv2XB4eAs3EX6vPJe9ASYJizLQmlpqdJ1pZR4881f4d69KW0O/xeZpoGDB9/CtWvXlK/t83lRW1vLo4BPaR0AKSWqqqoQDPiVrx0KhfGLX76p3ZsfiEf3+o0b+Ld//7HyN6LL5UJf3z4G4FNaByAWi6G3pwcNjY1K1x0fH8c//OM/bYixX+vx85//AgcPvqV0zYyMDPi8Xk4L+pS2AZBSIi8vD/6AH9kKLxCZmJjAd7/3fRw/flyLX/29yOLQ0O9+7/v4zW/+V+naPT3daG7ezgBA8wCUlZWhW+H9/o4ePYY/+/O/wFtv/Ubrn/yLTNPE5OQk/vLb38FPf/ozzMyouUKwtLQU+/bxYwAAZBQXl3zf7k3YRUqJV5ub0dzcnJS//8mTJ5iensa5c+/jjTf+BX/7dz/AxYsbY95fohiGgcePHyMSjWL0/CgW5hdQVFyEhYUF5GRnJyWUExMT+MlP/gPXr1/X/t/CcDVs0vY4aPEo4PUDB1BVXYlEHhGKWAyXLl/BxYsXMTU1henp6ZfeUktnUkoIIZCdnY3y8nKUl5ejo70dFZUVCV0ntrCA6MgRnDlzxu6HnBK0DgAQf+El60KcxRtoftmNNOmLpJSffTZP1iH64v0NiXcHhmEYvDAkhXw+lnyTJh+fYSKNMQBEGmMAiDTGABBpjAEg0hgDQKQxBoBIYwwAkcYYACKNMQBEGmMAiDTGABBpjAEg0hgDQKQxBoBIYwwAkcYYACKNMQBEGmMAiDTGABBpjAEg0hgDQKQxBoBIYwwAkcYYACKNMQBEGmMAiDTGABBpjAEg0hgDQKQxBoBIYwwAkcYYACKNMQBEGmMAiDTGABBpjAEg0hgDQKQxBoBIYwwAkcYYACKNMQBEGmMAiDTGABBpjAEg0hgDQKQxBoBIYwwAkcYYACKNMQBEGmMAiDTGABBpjAEg0hgDQKQxBoBIYwwAkcYYACKNMQBEGmMAiDTGABBpjAEg0hgDQKSx/wdQgHNkB2w3WwAAAABJRU5ErkJggg==',
    site: SITE + '/',
    languages: ['en'],
    hosts: ['atsu.moe'],
    // Its own pages sit behind Cloudflare's check; the API it reads doesn't, so far.
    browserCheck: true,
    // Not documented; Mihon's extension keeps to two requests a second.
    rateLimits: [{ host: 'atsu.moe', path: '^/(api|collections)/', requests: 2, seconds: 1 }],
    links: [{ match: '^https?://(?:www\\.)?atsu\\.moe/(?:manga|read)/([A-Za-z0-9_-]+)', id: '$1' }],
    settings: [
      {
        key: 'deduplicate', type: 'toggle', label: 'One copy of each chapter', default: false,
        help: "When several groups uploaded the same chapter, keep the best-voted group's",
      },
    ],
    sorts: [
      { key: 'views:desc', label: 'Most viewed' },
      { key: 'trending:desc', label: 'Trending' },
      { key: 'dateAdded:desc', label: 'Recently added' },
      { key: 'releaseDate:desc', label: 'Newest release' },
      { key: 'mbRating:desc', label: 'Top rated' },
      { key: 'chapterCount:desc', label: 'Most chapters' },
      { key: 'title:asc', label: 'Title' },
    ],
    feeds: [
      { key: 'latest', label: 'Latest updates' },
      { key: 'trending', label: 'Trending' },
      { key: 'popular', label: 'Most viewed' },
      { key: 'new', label: 'Recently added' },
      { key: 'top', label: 'Top rated' },
      { key: 'hot', label: 'Hot updates' },
      { key: 'gems', label: 'Hidden gems' },
    ],
    filters: [
      {
        key: 'adult', type: 'select', label: 'Adult titles', default: 'all',
        help: 'All of them by default: what to leave out is up to you',
        options: [{ value: 'all', label: 'Included' }, { value: 'only', label: 'Only adult titles' }, { value: 'none', label: 'Left out' }],
      },
      { key: 'types', type: 'multiselect', label: 'Type', default: [], help: 'None picked = any', options: TYPES.map((t) => ({ value: t, label: t })) },
      { key: 'statuses', type: 'multiselect', label: 'Publication status', default: [], help: 'None picked = any', options: STATUSES.map((t) => ({ value: t, label: t })) },
      { key: 'official', type: 'toggle', label: 'Only official translations', default: false },
      { key: 'minChapters', type: 'number', label: 'Fewest chapters', help: 'Empty = any' },
      { key: 'year', type: 'number', label: 'Release year', help: 'Empty = any' },
    ],
    capabilities: ['suggest'],
  },

  /** @param {Hon.Query} q @param {any} cursor @returns {Promise<Hon.Page<any>>} */
  async search(q, cursor) {
    const f = q.filters || {};
    let adult = String(f.adult || 'all');
    /** @param {ExtensionHost.Json | undefined} v @returns {string[]} */
    const list = (v) => (Array.isArray(v) ? v.map(String) : []);
    let types = list(f.types), statuses = list(f.statuses);
    /** @type {string[]} */ const filter = [];
    const index = q.include.length || q.exclude.length ? await names() : { genre: {}, tag: {} };
    /** @type {string[]} */ const outGenres = [];
    /** @type {string[]} */ const outTags = [];
    let author = '';
    for (const [given, on] of /** @type {const} */ ([[q.include, true], [q.exclude, false]])) {
      for (const t of given) {
        const i = t.indexOf(':'), ns = i < 0 ? '' : t.slice(0, i), name = (i < 0 ? t : t.slice(i + 1)).trim().toLowerCase();
        if ((ns === 'genre' || (!ns && index.genre[name])) && index.genre[name]) on ? filter.push('genreIds:=`' + index.genre[name] + '`') : outGenres.push(index.genre[name]);
        else if ((ns === 'tag' || !ns) && index.tag[name]) on ? filter.push('tagIds:=`' + index.tag[name] + '`') : outTags.push(index.tag[name]);
        else if (ns === 'type' && on) types = TYPES.filter((x) => x.toLowerCase() === name);
        else if (ns === 'status' && on) statuses = STATUSES.filter((x) => x.toLowerCase() === name);
        else if (ns === 'other' && name === 'adult') adult = on ? 'only' : 'none';
        else if (ns === 'other' && name === 'official translation' && on) f.official = true;
        else if ((ns === 'author' || ns === 'artist') && on && !author) author = name;
        // Leaving out what the index can't filter on (an author, a status) is up to the user's own rules in Hon.
        else if (on) throw host.error('site', 'Atsumaru has no tag "' + t + '".');
      }
    }

    const home = /** @type {Record<string, string>} */ ({ latest: 'recentlyUpdated', hot: 'hotUpdates', gems: 'hiddenGems' })[q.feed];
    if (home) return homeList(home, adult, cursor);

    const page = Number(cursor) || 1;
    // Authors can't be filtered on, only searched: their names are written either way round.
    const text = author || q.text.trim();
    const feedSort = /** @type {Record<string, string>} */ ({ trending: 'trending:desc', popular: 'views:desc', new: 'dateAdded:desc', top: 'mbRating:desc' })[q.feed];
    const sort = feedSort || q.sort || (text ? '' : 'views:desc');
    if (outGenres.length) filter.push('genreIds:!=[' + quoted(outGenres) + ']');
    if (outTags.length) filter.push('tagIds:!=[' + quoted(outTags) + ']');
    if (types.length) filter.push('type:=[' + quoted(types.flatMap((x) => (x === 'Manhwa' ? [x, 'Manwha'] : [x]))) + ']');
    if (statuses.length) filter.push('status:=[' + quoted(statuses) + ']');
    if (adult === 'only') filter.push('isAdult:=true');
    if (adult === 'none') filter.push('isAdult:=false');
    if (f.official) filter.push('officialTranslation:=true');
    if (f.minChapters) filter.push('chapterCount:>=' + Number(f.minChapters));
    if (f.year) filter.push('releaseYear:=' + Number(f.year));
    if (sort === 'mbRating:desc') filter.push('mbRating:>0');
    filter.push('medium:!=[`Novel`]', 'hidden:!=true');
    const j = await get('/collections/manga/documents/search', {
      q: text || '*',
      query_by: author ? 'authors' : 'title,englishTitle,otherNames,authors,acronyms',
      query_by_weights: author ? null : '4,3,2,2,1',
      num_typos: author ? '1' : '4,3,2,1,0',
      prefix: author ? 'false' : 'true,true,true,true,false',
      infix: text && !author ? 'off,off,fallback,off,off' : null,
      include_fields: 'id,title,posterMedium,poster,type,status,isAdult,officialTranslation,mbRating,releaseYear,authors,tags',
      filter_by: filter.join(' && '),
      sort_by: sort || null,
      page,
      per_page: LIMIT,
    });
    const found = Number(j.found) || 0;
    return { items: (j.hits || []).map((/** @type {any} */ h) => toItem(h.document)), next: page * LIMIT < found ? page + 1 : null, total: found };
  },

  /** @param {string} id @returns {Promise<Hon.Item>} */
  async item(id) {
    const [p, c] = await Promise.all([get('/api/manga/page', { id }), get('/api/manga/allChapters', { mangaId: id })]);
    const m = p.mangaPage;
    if (!m?.id) throw host.error('notFound', 'Not on Atsumaru (removed, or a wrong link).');
    /** @type {string[]} */
    const tags = [];
    for (const g of m.genres || []) tags.push('genre:' + String(g.name).toLowerCase());
    for (const t of m.tags || []) if (!t.isSpoiler) tags.push('tag:' + String(t.name).toLowerCase());
    for (const a of m.authors || []) tags.push((a.type === 'Artist' ? 'artist:' : 'author:') + String(a.name).toLowerCase());
    const type = typeName(m.type);
    if (type) tags.push('type:' + type.toLowerCase());
    if (m.status) tags.push('status:' + String(m.status).toLowerCase());
    if (m.isAdult) tags.push('other:adult');
    /** @type {Map<string, { name: string, score: number }>} */
    const groups = new Map((m.scanlators || []).map((/** @type {any} */ s) => [String(s.id), { name: String(s.name), score: Number(s.score) || 0 }]));
    /** @type {any[]} */
    let rows = c.chapters || [];
    if (host.settings.deduplicate) {
      /** @type {Map<number, any>} */
      const best = new Map();
      for (const r of rows) {
        const had = best.get(r.number);
        const score = (/** @type {any} */ x) => groups.get(String(x.scanlationMangaId))?.score ?? -1e9;
        if (!had || score(r) > score(had) || (score(r) === score(had) && Number(r.createdAt) > Number(had.createdAt))) best.set(r.number, r);
      }
      rows = rows.filter((r) => best.get(r.number) === r);
    }
    rows.sort((x, y) => Number(x.number) - Number(y.number) || Number(x.createdAt) - Number(y.createdAt));
    const alts = (m.otherNames || []).filter((/** @type {string} */ n) => n && n !== m.title);
    const year = m.released > 0 ? new Date(Number(m.released)).getUTCFullYear() : 0;
    return {
      id: String(m.id),
      title: m.title || '',
      altTitle: m.englishTitle && m.englishTitle !== m.title ? m.englishTitle : alts[0],
      thumb: image(m.poster?.largeImage || m.poster?.image),
      url: SITE + '/manga/' + m.id,
      kind: 'series',
      tags: [...new Set(tags)],
      category: type || undefined,
      rating: Number(m.avgRating) > 0 ? Math.round(Number(m.avgRating) * 5) / 10 : undefined,
      posted: year > 1900 ? year + '-01-01' : undefined,
      description: [m.synopsis || '', alts.length ? 'Also known as: ' + alts.join(' · ') : ''].filter(Boolean).join('\n\n') || undefined,
      chapters: rows.map((r) => ({
        id: String(r.id),
        title: String(r.title || 'Chapter ' + r.number),
        number: Number.isFinite(Number(r.number)) ? Number(r.number) : undefined,
        posted: Number(r.createdAt) || undefined,
        language: 'en',
        groups: groups.get(String(r.scanlationMangaId)) ? [/** @type {any} */ (groups.get(String(r.scanlationMangaId))).name] : [],
      })),
    };
  },

  /** @param {{ id: string, chapter: string | null }} req @returns {Promise<Hon.Image[]>} */
  async pages(req) {
    if (!req.chapter) throw host.error('site', 'Pick a chapter of this series.');
    const read = async () => (await get('/api/read/chapter', { mangaId: req.id, chapterId: req.chapter })).readChapter?.pages || [];
    /** @param {any[]} p */
    const promo = (p) => p.length === 1 && String(p[0].image).startsWith('/static/promo/');
    let pages = await read();
    if (promo(pages)) {
      // After a number of chapters the site shows its app's ad instead; it lets you on as its own pages do.
      await host.fetch(SITE + '/api/android/download', { method: 'HEAD' });
      pages = await read();
      if (promo(pages)) throw host.error('limit', 'Atsumaru wants a pause before more chapters. Try again later.');
    }
    if (!pages.length) throw host.error('site', 'Atsumaru has no pages for this chapter.');
    return pages.map((/** @type {any} */ p) => /** @type {string} */ (image(p.image)));
  },

  /** @param {string} text */
  async suggest(text) {
    const t = text.trim().toLowerCase();
    if (!t) return [];
    const index = await names();
    const extra = [...TYPES.map((x) => 'type:' + x.toLowerCase()), ...STATUSES.map((x) => 'status:' + x.toLowerCase()), 'other:adult', 'other:official translation'];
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
      if (r.items.length < 20) throw new Error('only ' + r.items.length + ' listed');
      if (!r.items.every((i) => i.thumb)) throw new Error('no covers');
    },
    async 'a series opens with chapters, and a chapter has pages'() {
      /** @type {Hon.Page} */
      const r = await this.search({ text: '', include: [], exclude: [], sort: '', feed: 'popular', minPages: 0, maxPages: 0, filters: {} }, null);
      const item = await this.item(r.items[0].id);
      if (!item.chapters?.length) throw new Error('no chapters');
      const pages = await this.pages({ id: item.id, chapter: item.chapters[item.chapters.length - 1].id });
      if (!pages.length || !String(pages[0]).startsWith('https://')) throw new Error('bad pages');
    },
  },
};

// For the offline tests.
var atsumaruInternals = { image, toItem, quoted, typeName };

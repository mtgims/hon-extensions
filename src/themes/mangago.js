// @ts-check
// Mangago (mangago.me), from its HTML pages. A chapter's page list is encrypted with a key its reader
// script holds, and some pages are cut into 9 by 9 pieces, shuffled by a key found in their address.

// Raised when this file changes in a way users should get: every site's version is
// 1.<MANGAGO_REVISION>.<its own rev>.
const MANGAGO_REVISION = 0;

const MANGAGO_KEY = { key: 'e11adc3949ba59abbe56e057f20f883e', iv: '1234567890abcdef1234567890abcdef' };
// Where some series have their chapters.
const MANGAGO_ZONE = 'www.mangago.zone';

const MANGAGO_GENRES = [
  'Action', 'Adult', 'Adventure', 'Bara', 'Comedy', 'Doujinshi', 'Drama', 'Ecchi', 'Fantasy', 'Gender Bender', 'Harem', 'Historical', 'Horror', 'Josei',
  'Martial Arts', 'Mature', 'Mecha', 'Mystery', 'One Shot', 'Psychological', 'Romance', 'School Life', 'Sci-fi', 'Seinen', 'Shoujo', 'Shoujo Ai',
  'Shounen', 'Shounen Ai', 'Slice Of Life', 'Smut', 'Sports', 'Supernatural', 'Tragedy', 'Webtoons', 'Yaoi', 'Yuri',
];

/** Of shuffled pages: where each piece goes, two digits each, by a part of the page's address. @type {Record<string, string>} */
const MANGAGO_SHUFFLES = {
  '60a2b0ed56cd458c4633d04b1b76b7e9': '187269641301430300422366261951547834173135155829614873744452602463203207455375556259417668023621103833714067220450806527374770142816065630570511790977463925490812',
  '400df5e8817565e28b2e141c533ed7db': '617410450337722257392556522970606741635527284318050908401748447938473273040613343349024250765436351458076946163021110051537726310119208024626859667512647871156523',
  '84ba0d8098f405b14f4dbbcc04c93bac': '612635165510723702606665334407287062325630405815744700367875110677673923093164591324801438452163195117345046052973085769486849714112521879765442220401035320254327',
  '56665708741979f716e5bd64bf733c33': '230741485727693676624075260251061065432401002071283013387978721449555658257012800366113942171554453474310861467363226419775009593768521832163360672144530535042947',
  'a67e15ed870fe4aab0a502478a5c720f': '081259522413372155564171654340661179674433207202314229345860274828153551768000636953394664507501570962741816731417061961233810033226365404304547702207684977052578',
  'b6a2f75185754b691e4dfe50f84db57c': '476376583704562101486202364434422309607211747020771615356900554624063275684341783171523367258030052840653914296403534959126638277945182208615017511026135719075473',
  'db99689c5a26a09d126c7089aedc0d86': '573146615541260239247504451323511508643772341203794280176249197748687865141029162076383654305340332144223205010770675800717443660663355673092725594752115018286069',
  '37abcb7424ce8df47ccb1d2dd9144b49': '674539723538611151601322312575307443695006261649776859641756180110544462538005234832297924702858710352425509143673340227570021413337760840650720121947047815636646',
  '874b83ba76a7e783d13abc2dabc08d76': '265942430420612812643752027734134674700044297366553869676209630654792133085840477149225057785625171536164832051014802472764503532341601165192751683531017539300718',
  'd320d2647d70c068b89853e1a269c609': '773853401603201863092464506145592737083411557913476812224633016952543123624300023528573651787005327541300480192142714910567417072506147329444839605815666772657626',
  '930b87ad89c2e2501f90d0f0e92a6b97': '092949676240285064774631167314455144077622786837746925654111520018361038121502584808277520048061554213434739356026306366573372247134230370545632790521065953170119',
  'c587e77362502aaedad5b7cddfbe3a0d': '500059706830561049434529232861154071144432341726637675337412112167311980076408035153381806422709522041600122771654477924780246377365363539050425721362555758696648',
  '1269606c6c3d8bb6508426468216d6b1': '491500601426346961243504778070403906681741562846791621013742445878185273320912500813201967364575481065073866030243272931727455235422595711624753300564257671513363',
  '33a3b21bb2d14a09d15f995224ae4284': '305935344208105670644869261806165424737968333202635331141757418076406012432939047758663638521319007528552561711167492345051501505109444765747227073746202262782103',
  '9ae6640761b947e61624671ef841ee78': '622521754261735923196638717006550316433253374128496347170730784620675679651469600852220924020413362700183312440576262940011164483951807268105835775434745731504515',
  'f4ab0903149b5d94baba796a5cf05938': '403755731842155950132263525806804717387174703011101900313621516801031466450279077675086720782569432835600423655434090539275726331224467256444961642953483262411677',
  'f5baf770212313f5e9532ec5e6103b61': '556978753825206006804605481823241767647063572210491908161112617634275473440056031529281304020777743537263058097150014379473214535266725968314245625140393365413621',
  'e2169a4bfd805e9aa21d3112d498d68c': '543468692620660167742239637005377515061462504635444528084025297651771747004202094827136458571830802361366059713207384178124943792431521903537210731133160455652156',
  '1796550d20f64decb317f9b770ba0e78': '375539790253750130320313254945056062717863242733196467570008540941615073076558511514430435776872348022174810704640282074522338764218661159066931561647211244362926',
  'bf53be6753a0037c6d80ca670f5d12d5': '554118190413361256696480303957504826467317524966112561516824700767534308297565423858092800785431220515037977592345404744060201351462637620163221711074603437337227',
  '6c41ff7fbed622aa76e19f3564e5d52a': '400313596834664367142646082433736931025710516277744147356452155306807650287556791745254948657827096312553221583800714430613616232070223704190760110518390154722942',
  '5ce6f0e2e1ca981a5e24996a3b9e46f4': '676324293955326207524204416638501203193143351058145654493025211318227973336901445715641777653648053753027659067508726840478020117178513470614623001674600928274526',
  '522283049908fa5c1e74f903238e13a8': '275942720208637933343029204722614957456219216031326754070053653501803912263736094169037711230576447378064638555216640418505171177058482524747543132810405668661415',
};
const MANGAGO_SHUFFLE = '187269641301430300422366261951547834173135155829614873744452602463203207455375556259417668023621103833714067220450806527374770142816065630570511790977463925490812';

/**
 * @typedef {object} MangagoSite
 * @property {string} file
 * @property {string} id
 * @property {string} name
 * @property {string} site  https://host, no trailing slash
 * @property {string[]} languages
 * @property {number} [rev]
 * @property {string} [icon]  a file in icons/, built in by tool/themes.py
 * @property {string} [about]
 */

/** @param {MangagoSite} c @returns {Hon.Extension<number>} */
function mangago(c) {
  const SITE = c.site.replace(/\/+$/, '');
  const BARE = SITE.replace(/^https?:\/\//, '').replace(/^www\./, '');
  const REF = { Referer: SITE + '/' };
  const gone = () => host.error('notFound', 'Not on ' + c.name + ' (removed, or a wrong link).');

  /** @param {string} path @param {ExtensionHost.FetchOptions['query']} [q] */
  async function get(path, q) {
    const r = await host.fetch(path.startsWith('https://') ? path : SITE + path, { query: q, headers: REF });
    if (r.status === 404) throw gone();
    if (r.status === 429) throw host.error('limit', c.name + ' asks to slow down. Try again in a minute.');
    if (!r.ok) throw host.error('site', c.name + ' answered ' + r.status + '.');
    return r;
  }

  /** @param {string | null | undefined} src */
  const picture = (src) => (src ? { url: resolveUrl(src, SITE + '/'), headers: REF } : undefined);

  /** @param {string} path @param {number} page @param {ExtensionHost.FetchOptions['query']} [q] @returns {Promise<Hon.Page<number>>} */
  async function listed(path, page, q) {
    const r = await get(path, q);
    /** @type {Map<string, Hon.Item>} */
    const items = new Map();
    for (const x of await r.select('.pic_list > li, .pic_list .updatesli', { href: 'a.thm-effect@href', title: 'a.thm-effect@title', src: 'a.thm-effect img@src', data: 'a.thm-effect img@data-src' })) {
      const id = /\/read-manga\/([^/?#]+)/.exec(String(x.href || ''))?.[1];
      if (id && !items.has(id)) items.set(id, { id, title: clean(x.title), url: SITE + '/read-manga/' + id + '/', kind: 'series', thumb: picture(x.data || x.src) });
    }
    const total = Number((await r.select('.pagination', { total: '@total' }))[0]?.total) || 0;
    return { items: [...items.values()], next: items.size && page < total ? page + 1 : null };
  }

  /** @param {string} t */
  function genreOf(t) {
    const at = t.indexOf(':'), ns = at < 0 ? 'genre' : t.slice(0, at), name = slugify(at < 0 ? t : t.slice(at + 1));
    const g = ns === 'genre' || ns === 'tag' ? MANGAGO_GENRES.find((x) => slugify(x) === name) : undefined;
    if (!g) throw host.error('site', c.name + ' has no genre "' + t + '" to search for.');
    return g;
  }

  /** The addresses one reader page gives, by page; the others are empty. @param {string} url */
  async function given(url) {
    const html = await (await get(url)).text();
    const data = /imgsrcs\s*=\s*'([^']+)'/.exec(html)?.[1];
    if (!data) throw host.error('site', c.name + ' has no pages for this chapter.');
    const list = await host.crypto.decrypt({ data: { base64: data }, key: { hex: MANGAGO_KEY.key }, iv: { hex: MANGAGO_KEY.iv }, padding: 'none' });
    return { urls: String(list).replace(/\0+$/, '').split(',').map((u) => (/^https?:/.test(u) ? u : '')), total: Number(/total_pages\s*=\s*(\d+)/.exec(html)?.[1]) || 0 };
  }

  return {
    manifest: {
      id: c.id,
      name: c.name,
      version: '1.' + MANGAGO_REVISION + '.' + (c.rev || 0),
      support: 'https://github.com/mtgims/hon-extensions',
      api: 1,
      description: (c.about || 'Manga, manhwa and manhua, much of it yaoi and shoujo,') + ' from ' + BARE,
      icon: c.icon,
      site: SITE + '/',
      languages: c.languages,
      hosts: [BARE, 'mangago.zone'],
      rateLimits: [{ host: BARE, requests: 3, seconds: 1 }, { host: 'mangago.zone', requests: 3, seconds: 1 }],
      links: [{ match: '^https?://(?:www\\.)?' + BARE.replace(/\./g, '\\.') + '/read-manga/([^/?#]+)', id: '$1' }],
      sorts: [
        { key: 'update_date', label: 'Latest update' },
        { key: 'view', label: 'Most viewed' },
        { key: 'comment_count', label: 'Most commented' },
        { key: 'create_date', label: 'Recently added' },
      ],
      feeds: [
        { key: 'latest', label: 'Latest updates' },
        { key: 'view', label: 'Most viewed' },
        { key: 'new', label: 'Recently added' },
      ],
      filters: [
        {
          key: 'status', type: 'select', label: 'Status', default: '',
          options: [['', 'Any'], ['ongoing', 'Ongoing'], ['completed', 'Completed']].map(([value, label]) => ({ value, label })),
        },
      ],
      capabilities: ['suggest'],
    },

    async search(q, cursor) {
      const page = cursor || 1;
      const text = q.text.trim();
      const status = String(q.filters.status || '');
      const asked = q.include.length || q.exclude.length || status || q.sort;
      if (q.feed === 'latest' || q.feed === 'new' || (!q.feed && !text && !asked)) return listed('/list/' + (q.feed || 'latest') + '/all/' + page + '/', page);
      if (text && !q.feed) {
        if (q.include.length || q.exclude.length || status) throw host.error('site', c.name + ' searches by name alone, or by genre and status without a name.');
        return listed('/r/l_search/', page, { name: text, page });
      }
      const genres = q.feed ? [] : q.include.map(genreOf);
      return listed('/genre/' + (genres.map(encodeURIComponent).join(',') || 'all') + '/' + page + '/', page, {
        f: status === 'ongoing' && !q.feed ? 0 : 1, o: status === 'completed' && !q.feed ? 0 : 1, sortby: q.feed || q.sort || 'view', e: q.feed ? '' : q.exclude.map(genreOf).join(','),
      });
    },

    async item(id) {
      const r = await get('/read-manga/' + encodeURIComponent(id) + '/');
      // A title it doesn't have leads to a search for its name.
      if (!/\/read-manga\//.test(r.url)) throw gone();
      const [d] = await r.select('html', { title: '.w-title h1', cover: '#information .cover img@src', about: '.manga_summary', notice: '.manga_summary font' });
      const title = clean(d?.title);
      if (!title) throw gone();
      const tags = (await r.select('#information a[href*="/genre/"]')).map((g) => 'genre:' + tagName(g.text || ''));
      /** @type {string[]} */
      let names = [];
      for (const x of await r.select('#information td', { label: 'label', first: 'label + span', text: '' })) {
        const label = tagName(x.label || ''), value = clean(x.text).slice(clean(x.label).length).trim();
        if (label === 'status:' && x.first) tags.push('status:' + tagName(x.first));
        if (label === 'alternative:') names = value.split(/\s*;\s*/).filter((n) => n && n !== title);
      }
      for (const a of await r.select('#information a[href*="/l_search/?name="]')) if (clean(a.text)) tags.push('author:' + tagName(a.text || ''));
      /** @type {Hon.Chapter[]} */
      const chapters = [];
      for (const x of await r.select('#chapter_table tr', { href: 'a.chico@href', name: 'a.chico', group: 'td.no a', time: 'td.no:last-child' })) {
        // read-manga/<series>/<path>/pg-1/ here (older ones have no pg-1), or chapter/<series>/<chapter>/ on the other host.
        const m = /\/read-manga\/[^/]+\/(.+?)\/?$/.exec(String(x.href || '')) || /mangago\.zone\/(chapter\/\d+\/\d+)/.exec(String(x.href || ''));
        const name = clean(x.name).replace(/\s+:/g, ':');
        if (m) chapters.push({ id: m[1], title: name, number: chapterNumber(name), posted: parseDate(x.time), language: c.languages[0], groups: clean(x.group) ? [clean(x.group)] : undefined });
      }
      chapters.reverse();
      return {
        id, title, altTitle: names[0], altTitles: names.length ? names : undefined, thumb: picture(d?.cover), url: SITE + '/read-manga/' + id + '/', kind: 'series', tags: [...new Set(tags)],
        description: clean(clean(d?.about).slice(clean(d?.notice).length)) || undefined, chapters,
      };
    },

    async pages(req) {
      if (!req.chapter) throw host.error('site', 'Pick a chapter of this series.');
      const zone = req.chapter.startsWith('chapter/');
      const base = zone ? 'https://' + MANGAGO_ZONE + '/' : SITE + '/read-manga/' + req.id + '/';
      const first = await given(base + req.chapter + '/');
      const urls = first.urls.slice(0, first.total || first.urls.length);
      // The other host gives a few addresses at a time, around the page asked for.
      for (let i = 0; i < urls.length; i++) {
        if (urls[i]) continue;
        const more = (await given(base + req.chapter.replace(/\/pg-\d+$/, '') + (zone ? '/' : '/pg-') + (i + 1) + '/')).urls;
        if (!more[i]) throw host.error('site', c.name + ' gave no address for page ' + (i + 1) + '.');
        more.forEach((u, at) => (urls[at] = urls[at] || u));
      }
      return urls.map((url) => {
        if (!url.includes('cspiclink')) return { url, headers: REF };
        const known = Object.keys(MANGAGO_SHUFFLES).find((k) => url.includes(k));
        return { url, headers: REF, scramble: known || '' };
      });
    },

    unscramble({ scramble, width, height }) {
      const order = MANGAGO_SHUFFLES[String(scramble)] || MANGAGO_SHUFFLE;
      /** @param {number} n @param {number} size */
      const edge = (n, size) => Math.round((n * size) / 9);
      /** @type {Hon.Unscrambled['pieces']} */
      const pieces = [];
      for (let i = 0; i < 81; i++) {
        const to = Number(order.slice(i * 2, i * 2 + 2));
        const [sx, sy, dx, dy] = [i % 9, Math.floor(i / 9), to % 9, Math.floor(to / 9)];
        pieces.push([
          edge(sx, width), edge(sy, height),
          Math.min(edge(sx + 1, width) - edge(sx, width), width - edge(dx, width)), Math.min(edge(sy + 1, height) - edge(sy, height), height - edge(dy, height)),
          edge(dx, width), edge(dy, height),
        ]);
      }
      return { pieces };
    },

    async suggest(text) {
      const t = tagName(text);
      return MANGAGO_GENRES.map(tagName).filter((g) => g.includes(t)).map((g) => ({ tag: 'genre:' + g }));
    },

    tests: {
      async 'the latest list has covers, and a series opens with chapters and pages'() {
        const r = await this.search(query({ feed: 'latest' }), null);
        if (r.items.length < 10) throw new Error('only ' + r.items.length + ' listed');
        await opensOne(this, r.items, 'last');
      },
    },
  };
}

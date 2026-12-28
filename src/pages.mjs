/**
 * Page-level extraction for 1688.com.
 *
 * Design notes:
 *  - Prefers the structured data already embedded in the search page (`window.data.offerV2`).
 *    Falls back to plain DOM anchors when 1688 changes that shape.
 *  - Detail verification reads only rendered text. No XHR replay, no API signing, no cookies
 *    are collected or exported.
 *  - Everything is rate limited on purpose. Being slow is a feature.
 */

const rand = (min, max) => Math.floor(min + Math.random() * (max - min));
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

export const searchUrl = (keyword) =>
  'https://s.1688.com/selloffer/offer_search.htm?keywords=' + encodeURIComponent(keyword);

export const detailUrl = (offerId) => `https://detail.1688.com/offer/${offerId}.html`;

const clean = (s) => String(s || '').replace(/<[^>]+>/g, '').replace(/\s+/g, ' ').trim();

/**
 * Open a keyword search page and return unique candidates: { id, title, shop, url }
 */
export async function collectCandidates(page, keyword, { scrolls = 3 } = {}) {
  await page.goto(searchUrl(keyword), { waitUntil: 'domcontentloaded', timeout: 30000 });
  await sleep(rand(3000, 4800));

  // Give lazy-loaded cards a chance to mount before we read the DOM.
  for (let i = 0; i < scrolls; i++) {
    await page.evaluate(() => window.scrollBy(0, window.innerHeight * 0.9));
    await sleep(rand(700, 1400));
  }
  await page.evaluate(() => window.scrollTo(0, 0));
  await sleep(rand(400, 900));

  const raw = await page.evaluate(() => {
    const strip = (s) => String(s || '').replace(/<[^>]+>/g, '').replace(/\s+/g, ' ').trim();
    const idFrom = (...links) => {
      for (const link of links) {
        const m = String(link).match(/offer\/(\d+)/) || String(link).match(/offerdetail\/(\d+)/);
        if (m) return m[1];
      }
      return '';
    };
    const out = [];

    try {
      const items =
        (window.data &&
          window.data.offerV2 &&
          window.data.offerV2.response &&
          window.data.offerV2.response.data &&
          window.data.offerV2.response.data.OFFER &&
          window.data.offerV2.response.data.OFFER.items) ||
        [];
      for (const it of items) {
        const d = it.data || {};
        const list = d.list || {};
        const shop = list.shop || {};
        const link = d.linkUrl || '';
        const id = list.offerId || (it.jumpArgs && it.jumpArgs.offerId) || idFrom(link);
        if (!id) continue;
        out.push({
          id,
          title: strip(list.title || ''),
          shop: shop.text || d.loginId || '',
        });
      }
    } catch (e) {
      /* structured data changed -> DOM fallback below */
    }

    if (out.length === 0) {
      const anchors = [...document.querySelectorAll('a[href*="detail.1688.com/offer/"]')];
      for (const a of anchors) {
        const id = idFrom(a.href);
        if (id) out.push({ id, title: strip(a.innerText).slice(0, 60), shop: '' });
      }
    }
    return out;
  });

  const seen = new Set();
  const candidates = [];
  for (const c of raw) {
    if (!c.id || seen.has(c.id)) continue;
    seen.add(c.id);
    candidates.push({ ...c, url: detailUrl(c.id) });
  }
  return candidates;
}

/**
 * Open one detail page and read the three signals we care about.
 * Returns { moqLine, moq, onePiece, stockLine, stock, inStock, brandText, brandBlank }
 */
export async function inspectOffer(page, offer) {
  await page.goto(offer.url || detailUrl(offer.id), { waitUntil: 'domcontentloaded', timeout: 30000 });
  await sleep(rand(2100, 3400));

  const verdict = await page.evaluate(() => {
    const body = document.body.innerText || '';
    const lines = body.split(/\n+/).map((s) => s.trim()).filter(Boolean);
    const findLine = (re) => {
      for (const ln of lines) if (re.test(ln)) return ln;
      return '';
    };

    // MOQ, e.g. "1个起批" / "支持一件起批" / "2个起批"
    const moqLine = findLine(/起批|起订/);
    const moqMatch = moqLine.match(/(\d+)\s*(个|件|只|支|套|台|条|张|盒|包|对|双)\s*起/);
    const moq = moqMatch ? parseInt(moqMatch[1], 10) : null;
    const onePiece =
      /一件起批|1\s*(个|件|只|支|套|台|条|张|盒|包|对|双)\s*起批/.test(moqLine) || moq === 1;

    // Stock, e.g. "库存3023个"
    const stockLine = findLine(/库存\s*\d/);
    const stockMatch = stockLine.match(/库存\s*(\d+)\s*(个|件|只|支|套|台|条|张|盒|包|对|双)?/);
    const stock = stockMatch ? parseInt(stockMatch[1], 10) : null;
    const inStock = stock === null ? null : stock > 0;

    // Brand attribute row, e.g. "品牌 某某" / "品牌：某某"
    let brandText = '';
    for (const ln of lines) {
      const bm = ln.match(/^品牌[:：\s]+(.+)$/);
      if (bm) {
        brandText = bm[1].trim();
        break;
      }
    }
    const brandBlank = /^(无|无品牌|未填写|其他|--|-|—|)$/.test(brandText);

    return { moqLine, moq, onePiece, stockLine, stock, inStock, brandText, brandBlank };
  });

  return verdict;
}

export { clean, rand, sleep };
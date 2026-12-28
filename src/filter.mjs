/**
 * The actual product decision: should this supplier be kept?
 *
 * Default policy matches "one-piece dropshipping" sourcing:
 *   - MOQ must be 1 (otherwise you cannot test a single unit)
 *   - must be in stock
 *   - brand attribute must be empty (a branded SKU means IP risk when you relist it)
 *
 * Every rule is overridable because "keep branded items" is legitimate when you are
 * sourcing for a private label supplier rather than relisting.
 */

export const DEFAULT_RULES = {
  requireSinglePieceMoq: true,
  requireInStock: true,
  requireBlankBrand: true,
  minStock: 1,
};

/**
 * @param {object} verdict  output of inspectOffer()
 * @param {object} rules    partial overrides of DEFAULT_RULES
 * @returns {{ keep: boolean, reasons: string[] }}
 */
export function judge(verdict, rules = {}) {
  const r = { ...DEFAULT_RULES, ...rules };
  const reasons = [];

  if (r.requireSinglePieceMoq && !verdict.onePiece) {
    reasons.push(verdict.moq === null ? 'MOQ 未识别' : `起批 ${verdict.moq} 件`);
  }
  if (r.requireInStock) {
    if (verdict.inStock === false) reasons.push('无库存');
    else if (verdict.inStock === null) reasons.push('库存未识别');
    else if (verdict.stock !== null && verdict.stock < r.minStock) reasons.push(`库存 ${verdict.stock} 低于 ${r.minStock}`);
  }
  if (r.requireBlankBrand && !verdict.brandBlank) {
    reasons.push(`有品牌：${verdict.brandText}`);
  }

  return { keep: reasons.length === 0, reasons };
}

/**
 * Build the final row that gets written to disk.
 */
export function toRow(offer, verdict) {
  return {
    offerId: offer.id,
    title: offer.title,
    shop: offer.shop,
    url: offer.url,
    moq: verdict.moq,
    stock: verdict.stock,
    brand: verdict.brandText || '',
    inspectedAt: new Date().toISOString(),
  };
}
/**
 * Smoke test for the decision logic. Runs offline — no browser, no network.
 *   node test/smoke.mjs
 */
import assert from 'node:assert/strict';
import { judge, toRow, DEFAULT_RULES } from '../src/filter.mjs';

const good = { onePiece: true, moq: 1, stock: 3200, inStock: true, brandText: '', brandBlank: true };
const twoPiece = { onePiece: false, moq: 2, stock: 500, inStock: true, brandText: '', brandBlank: true };
const branded = { onePiece: true, moq: 1, stock: 100, inStock: true, brandText: 'Baseus', brandBlank: false };
const outOfStock = { onePiece: true, moq: 1, stock: 0, inStock: false, brandText: '', brandBlank: true };
const unknownStock = { onePiece: true, moq: 1, stock: null, inStock: null, brandText: '', brandBlank: true };

let pass = 0;
const check = (name, fn) => {
  fn();
  pass++;
  console.log(`  ok  ${name}`);
};

check('1 件起批 + 有库存 + 无品牌 → 保留', () => {
  assert.equal(judge(good).keep, true);
  assert.deepEqual(judge(good).reasons, []);
});

check('2 件起批 → 剔除，理由含起批量', () => {
  const r = judge(twoPiece);
  assert.equal(r.keep, false);
  assert.match(r.reasons.join(), /起批 2 件/);
});

check('有品牌 → 剔除，理由带品牌名', () => {
  const r = judge(branded);
  assert.equal(r.keep, false);
  assert.match(r.reasons.join(), /Baseus/);
});

check('无库存 → 剔除', () => {
  assert.equal(judge(outOfStock).keep, false);
});

check('库存识别不到 → 失败关闭（不放行）', () => {
  assert.equal(judge(unknownStock).keep, false);
});

check('--keep-brand 时品牌不参与判定', () => {
  const r = judge(branded, { requireBlankBrand: false });
  assert.equal(r.keep, true);
});

check('minStock 阈值生效', () => {
  const low = { onePiece: true, moq: 1, stock: 5, inStock: true, brandText: '', brandBlank: true };
  assert.equal(judge(low, { minStock: 10 }).keep, false);
  assert.equal(judge(low, { minStock: 1 }).keep, true);
});

check('toRow 输出字段完整', () => {
  const row = toRow({ id: 682341059876, title: 'T', shop: 'S', url: 'U' }, good);
  for (const k of ['offerId', 'title', 'shop', 'url', 'moq', 'stock', 'brand', 'inspectedAt']) {
    assert.ok(k in row, `missing ${k}`);
  }
  assert.equal(row.offerId, 682341059876);
});

check('默认规则是三重校验全开', () => {
  assert.equal(DEFAULT_RULES.requireSinglePieceMoq, true);
  assert.equal(DEFAULT_RULES.requireInStock, true);
  assert.equal(DEFAULT_RULES.requireBlankBrand, true);
});

console.log(`\n${pass} passed`);
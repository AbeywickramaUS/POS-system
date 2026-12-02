const test = require('node:test');
const assert = require('node:assert/strict');
const { returnPrice, returnAllocations } = require('../server/returnMath');

test('a partial return uses the original bill discount and original stock costs', () => {
  const sale = {
    subtotal: 1750, orderDiscount: 70,
    items: [{ quantity: 7, lineTotal: 1750, costAllocations: [
      { batchId: 'old', quantity: 5, unitCost: 180 },
      { batchId: 'new', quantity: 2, unitCost: 200 }
    ] }],
    returns: []
  };
  assert.equal(returnPrice(sale, 0, 2), 480);
  assert.deepEqual(returnAllocations(sale, 0, 2).map(row => [row.batchId, row.quantity, row.unitCost]), [['new', 2, 200]]);
  sale.returns.push({ itemIndex: 0, quantity: 2, refundAmount: 480,
    allocations: [{ batchId: 'new', quantity: 2, unitCost: 200 }] });
  assert.equal(returnPrice(sale, 0, 5), 1200);
  assert.deepEqual(returnAllocations(sale, 0, 5).map(row => [row.batchId, row.quantity, row.unitCost]), [['old', 5, 180]]);
  assert.throws(() => returnPrice(sale, 0, 6), /exceeds/);
});

test('a returned item keeps its original share of an order discount', () => {
  const sale = { subtotal: 1000, orderDiscount: 100,
    items: [{ quantity: 2, lineTotal: 500, costAllocations: [] }, { quantity: 1, lineTotal: 500, costAllocations: [] }],
    returns: [] };
  assert.equal(returnPrice(sale, 0, 1), 225);
  assert.equal(returnPrice(sale, 1, 1), 450);
});

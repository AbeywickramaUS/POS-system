const test = require('node:test');
const assert = require('node:assert/strict');
const Product = require('../server/models/Product');
const { receive, reserve, restore, allocate, availableToSell, roundQty } = require('../server/inventoryBatches');

test('old and new biscuit deliveries keep one product barcode and separate costs', async () => {
  const methods = { findOne: Product.findOne, findById: Product.findById, updateOne: Product.updateOne };
  const state = {
    _id: 'biscuits', barcode: '4790000000000', stock: 5, costPrice: 180,
    batches: [], inventoryVersion: 0, createdAt: new Date('2026-11-01T00:00:00Z'), archivedAt: null
  };
  const read = () => ({ ...state, batches: state.batches.map(batch => ({ ...batch })) });
  Product.findOne = async () => read();
  Product.findById = async () => read();
  Product.updateOne = async (filter, update) => {
    const expected = state.inventoryVersion || null;
    if (filter.inventoryVersion?.$in ? !filter.inventoryVersion.$in.includes(expected) : filter.inventoryVersion !== expected) {
      return { modifiedCount: 0 };
    }
    Object.assign(state, update.$set);
    state.stock = roundQty(state.stock + update.$inc.stock);
    state.inventoryVersion += update.$inc.inventoryVersion;
    return { modifiedCount: 1 };
  };
  try {
    await receive(state._id, 5, 200);
    assert.equal(state.barcode, '4790000000000');
    assert.equal(state.stock, 10);
    assert.deepEqual(state.batches.map(batch => batch.costPrice), [180, 200]);
    const firstSale = await reserve(state._id, 1);
    assert.deepEqual(firstSale.map(row => [row.quantity, row.unitCost]), [[1, 180]]);
    const mixedSale = await reserve(state._id, 6);
    assert.deepEqual(mixedSale.map(row => [row.quantity, row.unitCost]), [[4, 180], [2, 200]]);
    assert.equal(mixedSale.reduce((sum, row) => sum + row.quantity * row.unitCost, 0), 1120);
    assert.equal(state.stock, 3);
    await restore(state._id, mixedSale, 6);
    assert.equal(state.stock, 9);
    assert.deepEqual(state.batches.map(batch => batch.quantity), [4, 5]);
    assert.equal(await reserve(state._id, 10), null);
    assert.equal(state.stock, 9);
    await receive(state._id, 2, 220);
    assert.equal(state.stock, 11);
    assert.equal(firstSale[0].unitCost, 180);
    assert.deepEqual(state.batches.map(batch => batch.costPrice), [180, 200, 220]);
  } finally {
    Object.assign(Product, methods);
  }
});

test('expired packets cannot be sold and earliest expiry is used first', () => {
  const today = '2026-12-02';
  const batches = [
    { _id: 'expired', quantity: 3, costPrice: 100, expiryDate: new Date('2026-12-01'), receivedAt: new Date('2026-11-01') },
    { _id: 'later', quantity: 4, costPrice: 120, expiryDate: new Date('2027-02-01'), receivedAt: new Date('2026-11-02') },
    { _id: 'sooner', quantity: 2, costPrice: 130, expiryDate: new Date('2026-12-10'), receivedAt: new Date('2026-11-03') }
  ];
  assert.equal(availableToSell({ batches, stock: 9 }, today), 6);
  const used = allocate(batches, 3, { today });
  assert.deepEqual(used.map(row => [String(row.batchId), row.quantity]), [['sooner', 2], ['later', 1]]);
  assert.equal(batches[0].quantity, 3);
  assert.throws(() => allocate(batches, 6, { today }), /unexpired stock/);
});

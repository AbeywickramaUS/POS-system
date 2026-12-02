const test = require('node:test');
const assert = require('node:assert/strict');
const Product = require('../server/models/Product');
const { receive, reserve, restore, roundQty } = require('../server/inventoryBatches');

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

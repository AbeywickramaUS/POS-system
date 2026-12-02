const mongoose = require('mongoose');
const Product = require('./models/Product');

const roundQty = value => Math.round(value * 1000) / 1000;
const versionFilter = product => product.inventoryVersion ? product.inventoryVersion : { $in: [null, 0] };

function currentBatches(product) {
  const batches = product.batches.map(batch => ({
    _id: batch._id, quantity: batch.quantity, costPrice: batch.costPrice,
    receivedAt: batch.receivedAt, expiryDate: batch.expiryDate, source: batch.source
  }));
  if (batches.length === 0 && product.stock > 0) {
    batches.push({ _id: new mongoose.Types.ObjectId(), quantity: product.stock,
      costPrice: product.costPrice, receivedAt: product.createdAt || new Date(0), source: 'opening-stock' });
  }
  return batches;
}

function allocate(batches, quantity) {
  let remaining = roundQty(quantity);
  const allocations = [];
  for (const batch of [...batches].sort((a, b) => new Date(a.receivedAt) - new Date(b.receivedAt))) {
    if (remaining <= 0) break;
    const taken = roundQty(Math.min(remaining, batch.quantity));
    if (taken <= 0) continue;
    batch.quantity = roundQty(batch.quantity - taken);
    allocations.push({ batchId: batch._id, quantity: taken, unitCost: batch.costPrice });
    remaining = roundQty(remaining - taken);
  }
  if (remaining > 0) throw new Error('Stock batches do not match the product stock. Review inventory before selling.');
  return allocations;
}

async function reserve(productId, quantity) {
  for (let attempt = 0; attempt < 3; attempt++) {
    const product = await Product.findOne({ _id: productId, archivedAt: null });
    if (!product || product.stock < quantity) return null;
    const batches = currentBatches(product);
    const allocations = allocate(batches, quantity);
    const result = await Product.updateOne(
      { _id: productId, archivedAt: null, inventoryVersion: versionFilter(product), stock: { $gte: quantity } },
      { $set: { batches }, $inc: { stock: -quantity, inventoryVersion: 1 } }
    );
    if (result.modifiedCount === 1) return allocations;
  }
  return null;
}

async function restore(productId, allocations, fallbackQuantity, fallbackCost) {
  for (let attempt = 0; attempt < 3; attempt++) {
    const product = await Product.findById(productId);
    if (!product) throw new Error('Product no longer exists. Cannot restore stock.');
    const batches = currentBatches(product);
    let restoredAllocations = allocations;
    if (allocations?.length) {
      for (const allocation of allocations) {
        const batch = batches.find(row => String(row._id) === String(allocation.batchId));
        if (!batch) throw new Error('Original stock batch is missing. Review inventory before voiding.');
        batch.quantity = roundQty(batch.quantity + allocation.quantity);
      }
    } else {
      const newBatchId = new mongoose.Types.ObjectId();
      batches.push({ _id: newBatchId, quantity: fallbackQuantity,
        costPrice: fallbackCost ?? product.costPrice, receivedAt: new Date(), source: 'legacy-return' });
      restoredAllocations = [{ batchId: newBatchId, quantity: fallbackQuantity, unitCost: fallbackCost ?? product.costPrice }];
    }
    const quantity = allocations?.length ? roundQty(allocations.reduce((sum, row) => sum + row.quantity, 0)) : fallbackQuantity;
    const result = await Product.updateOne(
      { _id: productId, inventoryVersion: versionFilter(product) },
      { $set: { batches }, $inc: { stock: quantity, inventoryVersion: 1 } }
    );
    if (result.modifiedCount === 1) return restoredAllocations;
  }
  throw new Error('Stock changed while restoring a sale. Retry.');
}

async function receive(productId, quantity, costPrice, expiryDate = null, source = 'purchase') {
  for (let attempt = 0; attempt < 3; attempt++) {
    const product = await Product.findOne({ _id: productId, archivedAt: null });
    if (!product) return null;
    const batches = currentBatches(product);
    batches.push({ _id: new mongoose.Types.ObjectId(), quantity, costPrice,
      receivedAt: new Date(), expiryDate, source });
    const result = await Product.updateOne(
      { _id: productId, archivedAt: null, inventoryVersion: versionFilter(product) },
      { $set: { batches, costPrice }, $inc: { stock: quantity, inventoryVersion: 1 } }
    );
    if (result.modifiedCount === 1) return Product.findById(productId);
  }
  throw new Error('Stock changed while receiving goods. Retry.');
}

async function consumeAllocations(productId, allocations) {
  for (let attempt = 0; attempt < 3; attempt++) {
    const product = await Product.findById(productId);
    if (!product) throw new Error('Product no longer exists.');
    const batches = currentBatches(product);
    for (const allocation of allocations) {
      const batch = batches.find(row => String(row._id) === String(allocation.batchId));
      if (!batch || roundQty(batch.quantity) < allocation.quantity) throw new Error('Restored batch was already used. Review inventory.');
      batch.quantity = roundQty(batch.quantity - allocation.quantity);
    }
    const quantity = roundQty(allocations.reduce((sum, row) => sum + row.quantity, 0));
    const result = await Product.updateOne(
      { _id: productId, inventoryVersion: versionFilter(product), stock: { $gte: quantity } },
      { $set: { batches }, $inc: { stock: -quantity, inventoryVersion: 1 } }
    );
    if (result.modifiedCount === 1) return;
  }
  throw new Error('Stock changed while reversing a restore. Retry.');
}

module.exports = { currentBatches, allocate, reserve, restore, receive, consumeAllocations, roundQty, versionFilter };

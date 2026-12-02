const mongoose = require('mongoose');
const Product = require('./models/Product');

const roundQty = value => Math.round(value * 1000) / 1000;
const versionFilter = product => product.inventoryVersion ? product.inventoryVersion : { $in: [null, 0] };
const localDate = (at = new Date()) => new Intl.DateTimeFormat('en-CA', {
  timeZone: 'Asia/Colombo', year: 'numeric', month: '2-digit', day: '2-digit'
}).format(at);
const expiryDay = batch => batch.expiryDate ? new Date(batch.expiryDate).toISOString().slice(0, 10) : null;
const expired = (batch, today = localDate()) => Boolean(expiryDay(batch) && expiryDay(batch) < today);

function availableToSell(product, today = localDate()) {
  return roundQty(currentBatches(product).filter(batch => !expired(batch, today))
    .reduce((sum, batch) => sum + batch.quantity, 0));
}

function sellableStockExpression(today = localDate()) {
  const batches = { $ifNull: ['$batches', []] };
  return { $cond: [
    { $gt: [{ $size: batches }, 0] },
    { $sum: { $map: { input: batches, as: 'batch', in: { $cond: [
      { $or: [
        { $eq: ['$$batch.expiryDate', null] },
        { $gte: ['$$batch.expiryDate', new Date(today + 'T00:00:00.000Z')] }
      ] }, '$$batch.quantity', 0
    ] } } } },
    '$stock'
  ] };
}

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

function allocate(batches, quantity, { includeExpired = false, onlyExpired = false, preferExpired = false, today = localDate() } = {}) {
  let remaining = roundQty(quantity);
  const allocations = [];
  const eligible = batches.filter(batch => onlyExpired ? expired(batch, today) : (includeExpired || !expired(batch, today)));
  const ordered = eligible.sort((a, b) => {
    if (preferExpired && expired(a, today) !== expired(b, today)) return expired(a, today) ? -1 : 1;
    const aExpiry = expiryDay(a) || '9999-12-31';
    const bExpiry = expiryDay(b) || '9999-12-31';
    return aExpiry.localeCompare(bExpiry) || new Date(a.receivedAt) - new Date(b.receivedAt);
  });
  for (const batch of ordered) {
    if (remaining <= 0) break;
    const taken = roundQty(Math.min(remaining, batch.quantity));
    if (taken <= 0) continue;
    batch.quantity = roundQty(batch.quantity - taken);
    allocations.push({ batchId: batch._id, quantity: taken, unitCost: batch.costPrice });
    remaining = roundQty(remaining - taken);
  }
  if (remaining > 0) {
    const error = new Error(includeExpired
      ? 'Stock batches do not match the product stock. Review inventory.'
      : 'Not enough unexpired stock. Remove expired goods in Inventory or reduce the sale quantity.');
    error.status = 409;
    throw error;
  }
  return allocations;
}

async function reserve(productId, quantity, options = {}) {
  for (let attempt = 0; attempt < 3; attempt++) {
    const product = await Product.findOne({ _id: productId, archivedAt: null });
    if (!product || product.stock < quantity) return null;
    if (!options.includeExpired && !options.onlyExpired && availableToSell(product, options.today) < quantity) {
      const error = new Error('Not enough unexpired stock. Remove expired goods in Inventory or reduce the sale quantity.');
      error.status = 409;
      throw error;
    }
    if (options.onlyExpired && roundQty(currentBatches(product).filter(batch => expired(batch, options.today))
      .reduce((sum, batch) => sum + batch.quantity, 0)) < quantity) {
      const error = new Error('The quantity exceeds expired stock for this product.');
      error.status = 409;
      throw error;
    }
    const batches = currentBatches(product);
    const allocations = allocate(batches, quantity, options);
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

async function receive(productId, quantity, costPrice, expiryDate = null, source = 'purchase', batchId = new mongoose.Types.ObjectId()) {
  for (let attempt = 0; attempt < 3; attempt++) {
    const product = await Product.findOne({ _id: productId, archivedAt: null });
    if (!product) return null;
    const batches = currentBatches(product);
    batches.push({ _id: batchId, quantity, costPrice,
      receivedAt: new Date(), expiryDate, source });
    const result = await Product.updateOne(
      { _id: productId, archivedAt: null, inventoryVersion: versionFilter(product) },
      { $set: { batches, costPrice }, $inc: { stock: quantity, inventoryVersion: 1 } }
    );
    if (result.modifiedCount === 1) return Product.findById(productId);
  }
  throw new Error('Stock changed while receiving goods. Retry.');
}

async function removeFromBatch(productId, batchId, quantity) {
  const product = await Product.findById(productId);
  if (!product) throw Object.assign(new Error('Product no longer exists.'), { status: 409 });
  const batches = currentBatches(product);
  const batch = batches.find(row => String(row._id) === String(batchId));
  if (!batch || roundQty(batch.quantity) < quantity) {
    throw Object.assign(new Error('This delivery no longer has enough stock to return. Some units may have been sold or corrected.'), { status: 409 });
  }
  batch.quantity = roundQty(batch.quantity - quantity);
  const result = await Product.updateOne(
    { _id: productId, inventoryVersion: versionFilter(product), stock: { $gte: quantity } },
    { $set: { batches }, $inc: { stock: -quantity, inventoryVersion: 1 } }
  );
  if (result.modifiedCount !== 1) throw Object.assign(new Error('Stock changed. Retry the supplier return.'), { status: 409 });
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

module.exports = { currentBatches, allocate, reserve, restore, receive, consumeAllocations,
  availableToSell, sellableStockExpression, expired, expiryDay, localDate, roundQty, versionFilter, removeFromBatch };

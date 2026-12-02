const express = require('express');
const router = express.Router();
const Product = require('../models/Product');
const StockAdjustment = require('../models/StockAdjustment');
const Supplier = require('../models/Supplier');
const SupplierDelivery = require('../models/SupplierDelivery');
const SupplierLedger = require('../models/SupplierLedger');
const mongoose = require('mongoose');
const { money } = require('../supplierMath');
const runTransaction = require('../transaction');
const { currentBatches, receive, reserve, availableToSell, sellableStockExpression, expiryDay, localDate, roundQty, versionFilter } = require('../inventoryBatches');

const productView = product => ({ ...product.toObject(), sellableStock: availableToSell(product) });

// GET /api/products — list all products (with optional search)
router.get('/', async (req, res) => {
  try {
    const { search, category, lowStock, page = 1, limit = 50 } = req.query;
    const filter = { archivedAt: null };

    if (search) {
      const safeSearch = String(search).slice(0, 100).replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
      filter.$or = [
        { name: { $regex: safeSearch, $options: 'i' } },
        { barcode: { $regex: safeSearch, $options: 'i' } },
        { category: { $regex: safeSearch, $options: 'i' } }
      ];
    }

    if (category && category !== 'all') {
      filter.category = category;
    }

    if (lowStock === 'true') {
      filter.$expr = { $lte: [sellableStockExpression(), '$lowStockThreshold'] };
    }

    const skip = (parseInt(page) - 1) * parseInt(limit);
    const [products, total] = await Promise.all([
      Product.find(filter).sort({ updatedAt: -1 }).skip(skip).limit(parseInt(limit)),
      Product.countDocuments(filter)
    ]);

    res.json({
      products: products.map(productView),
      total,
      page: parseInt(page),
      totalPages: Math.ceil(total / parseInt(limit))
    });
  } catch (error) {
    res.status(500).json({ error: error.message });
  }
});

// GET /api/products/categories — distinct categories
router.get('/categories', async (req, res) => {
  try {
    const categories = await Product.distinct('category', { archivedAt: null });
    res.json(categories.filter(Boolean).sort());
  } catch (error) {
    res.status(500).json({ error: error.message });
  }
});

// GET /api/products/expiring — expired or soon-to-expire physical stock
router.get('/expiring', async (req, res) => {
  try {
    const days = Number(req.query.days ?? 7);
    if (!Number.isInteger(days) || days < 0 || days > 90) return res.status(400).json({ error: 'Choose 0–90 days.' });
    const today = localDate();
    const cutoff = new Date(Date.parse(today + 'T00:00:00Z') + days * 86400000).toISOString().slice(0, 10);
    const products = await Product.find({ archivedAt: null, batches: { $elemMatch: {
      quantity: { $gt: 0 }, expiryDate: { $lte: new Date(cutoff + 'T23:59:59.999Z') }
    } } }).limit(200);
    const alerts = products.map(product => {
      const dated = product.batches.filter(batch => batch.quantity > 0 && expiryDay(batch) && expiryDay(batch) <= cutoff);
      return {
        productId: product._id, name: product.name, barcode: product.barcode || '', unit: product.unit,
        expiredQty: roundQty(dated.filter(batch => expiryDay(batch) < today).reduce((sum, batch) => sum + batch.quantity, 0)),
        expiringQty: roundQty(dated.filter(batch => expiryDay(batch) >= today).reduce((sum, batch) => sum + batch.quantity, 0)),
        earliestExpiry: dated.map(expiryDay).sort()[0]
      };
    });
    res.json(alerts);
  } catch (error) { res.status(500).json({ error: error.message }); }
});

// GET /api/products/barcode/:barcode — lookup by barcode
router.get('/barcode/:barcode', async (req, res) => {
  try {
    const product = await Product.findOne({ barcode: req.params.barcode, archivedAt: null });
    if (!product) {
      return res.status(404).json({ error: 'Product not found' });
    }
    res.json(productView(product));
  } catch (error) {
    res.status(500).json({ error: error.message });
  }
});

// GET /api/products/:id — get single product
router.get('/:id', async (req, res) => {
  try {
    const product = await Product.findOne({ _id: req.params.id, archivedAt: null });
    if (!product) {
      return res.status(404).json({ error: 'Product not found' });
    }
    res.json(productView(product));
  } catch (error) {
    res.status(500).json({ error: error.message });
  }
});

// POST /api/products — create product
router.post('/', async (req, res) => {
  try {
    const product = new Product(req.body);
    const openingStock = Number(product.stock);
    if (!Number.isFinite(openingStock) || openingStock < 0 || roundQty(openingStock) !== openingStock ||
        (!product.allowDecimal && !Number.isInteger(openingStock))) {
      return res.status(400).json({ error: 'Invalid opening stock quantity' });
    }
    product.batches = openingStock > 0 ? [{
      quantity: openingStock, costPrice: product.costPrice, receivedAt: new Date(), source: 'opening-stock'
    }] : [];
    product.inventoryVersion = 0;
    await product.save();
    res.status(201).json(product);
  } catch (error) {
    if (error.code === 11000) {
      return res.status(400).json({ error: 'A product with this barcode already exists' });
    }
    res.status(400).json({ error: error.message });
  }
});

// PUT /api/products/:id — update product
router.put('/:id', async (req, res) => {
  try {
    const existing = await Product.findOne({ _id: req.params.id, archivedAt: null });
    if (!existing) return res.status(404).json({ error: 'Product not found' });
    if (existing.stock > 0 && req.body.unit && req.body.unit !== existing.unit) {
      return res.status(400).json({ error: 'Cannot change the stock unit while inventory remains. Create a separate product if the package size changed.' });
    }
    const allowed = ['name', 'sinhalaName', 'barcode', 'category', 'costPrice', 'sellingPrice', 'lowStockThreshold', 'unit', 'allowDecimal'];
    const updates = Object.fromEntries(allowed.filter(key => Object.hasOwn(req.body, key)).map(key => [key, req.body[key]]));
    const clearBarcode = Object.hasOwn(req.body, 'barcode') && !req.body.barcode;
    if (clearBarcode) delete updates.barcode;
    const batches = currentBatches(existing);
    const result = await Product.updateOne(
      { _id: req.params.id, archivedAt: null, inventoryVersion: versionFilter(existing) },
      { $set: { ...updates, batches }, ...(clearBarcode ? { $unset: { barcode: '' } } : {}), $inc: { inventoryVersion: 1 } },
      { runValidators: true }
    );
    if (result.modifiedCount !== 1) return res.status(409).json({ error: 'Inventory changed. Refresh and retry.' });
    const product = await Product.findById(req.params.id);
    if (!product) {
      return res.status(404).json({ error: 'Product not found' });
    }
    res.json(product);
  } catch (error) {
    if (error.code === 11000) {
      return res.status(400).json({ error: 'A product with this barcode already exists' });
    }
    res.status(400).json({ error: error.message });
  }
});

// New supplier delivery: one barcode identifies the product; quantity and cost identify the batch.
router.post('/:id/receive', async (req, res) => {
  try {
    const product = await Product.findOne({ _id: req.params.id, archivedAt: null });
    if (!product) return res.status(404).json({ error: 'Product not found' });
    const quantity = Number(req.body?.quantity);
    const costPrice = Number(req.body?.costPrice);
    const paid = Number(req.body?.paid ?? 0);
    const supplierId = req.body?.supplierId;
    const paymentMethod = req.body?.paymentMethod || 'cash';
    const invoiceNo = String(req.body?.invoiceNo || '').trim();
    const expiryDate = req.body?.expiryDate ? new Date(req.body.expiryDate) : null;
    if (!Number.isFinite(quantity) || quantity <= 0 || roundQty(quantity) !== quantity ||
        (!product.allowDecimal && !Number.isInteger(quantity)) ||
        !Number.isFinite(costPrice) || costPrice < 0 ||
        !Number.isFinite(paid) || paid < 0 || money(paid) !== paid ||
        paid > money(quantity * costPrice) || !mongoose.isValidObjectId(supplierId) ||
        !['cash', 'bank_transfer', 'card', 'other'].includes(paymentMethod) || invoiceNo.length > 100 ||
        (expiryDate && Number.isNaN(expiryDate.getTime()))) {
      return res.status(400).json({ error: 'Enter a supplier, valid quantity, unit cost, amount paid, and optional expiry date.' });
    }
    const updated = await runTransaction(async () => {
      const supplier = await Supplier.findById(supplierId);
      if (!supplier) throw Object.assign(new Error('Supplier not found.'), { status: 404 });
      const total = money(quantity * costPrice);
      const batchId = new mongoose.Types.ObjectId();
      const received = await receive(product._id, quantity, costPrice, expiryDate, 'purchase', batchId);
      if (!received) throw Object.assign(new Error('Product was archived while receiving stock.'), { status: 409 });
      const payableAfter = money(supplier.payable + total - paid);
      const changed = await Supplier.findOneAndUpdate({ _id: supplier._id, version: supplier.version },
        { $set: { payable: payableAfter }, $inc: { version: 1 } }, { new: true });
      if (!changed) throw Object.assign(new Error('Supplier account changed. Retry.'), { status: 409 });
      const delivery = await SupplierDelivery.create({ supplier: supplier._id, supplierName: supplier.name,
        product: product._id, productName: product.name, batchId, invoiceNo, quantity,
        unitCost: costPrice, total, paidAtReceipt: paid, paymentMethod, expiryDate });
      await SupplierLedger.create({ supplier: supplier._id, delivery: delivery._id, type: 'delivery',
        amount: total, cashAmount: paid, paymentMethod, payableBefore: supplier.payable,
        payableAfter, refundDueBefore: supplier.refundDue, refundDueAfter: supplier.refundDue,
        note: `${quantity} ${product.unit} ${product.name}`, reference: invoiceNo });
      return received;
    });
    res.json(updated);
  } catch (error) { res.status(error.status || 400).json({ error: error.message }); }
});

router.get('/:id/adjustments', async (req, res) => {
  try { res.json(await StockAdjustment.find({ product: req.params.id }).sort({ createdAt: -1 }).limit(20)); }
  catch (error) { res.status(400).json({ error: error.message }); }
});

router.post('/:id/adjustments', async (req, res) => {
  try {
    const quantity = Number(req.body?.quantity);
    const reason = req.body?.reason;
    const note = String(req.body?.note || '').trim();
    if (!Number.isFinite(quantity) || quantity === 0 || roundQty(quantity) !== quantity ||
        !['expired', 'damaged', 'missing', 'stock_count', 'other'].includes(reason) ||
        (quantity > 0 && reason !== 'stock_count') || !note || note.length > 500) {
      return res.status(400).json({ error: 'Enter a valid signed quantity, reason, and note. Positive corrections require Stock count.' });
    }
    const adjustment = await runTransaction(async () => {
      const product = await Product.findOne({ _id: req.params.id, archivedAt: null });
      if (!product) { const error = new Error('Product not found'); error.status = 404; throw error; }
      if (!product.allowDecimal && !Number.isInteger(quantity)) { const error = new Error('This product needs a whole-unit quantity.'); error.status = 400; throw error; }
      let allocations = [];
      let costTotal;
      if (quantity < 0) {
        allocations = await reserve(product._id, -quantity, { includeExpired: true, onlyExpired: reason === 'expired', preferExpired: reason === 'expired' });
        if (!allocations) { const error = new Error('Insufficient stock.'); error.status = 409; throw error; }
        costTotal = Math.round(allocations.reduce((sum, row) => sum + row.quantity * row.unitCost, 0) * 100) / 100;
      } else {
        await receive(product._id, quantity, product.costPrice, null, 'stock-count-correction');
        costTotal = Math.round(quantity * product.costPrice * 100) / 100;
      }
      return StockAdjustment.create({ product: product._id, productName: product.name,
        quantity, reason, note, costTotal, allocations });
    });
    res.status(201).json(adjustment);
  } catch (error) { res.status(error.status || 500).json({ error: error.message }); }
});

router.patch('/:id/stock', (req, res) => res.status(405).json({ error: 'Use a recorded stock correction.' }));

// DELETE /api/products/:id — delete product
router.delete('/:id', async (req, res) => {
  try {
    const product = await Product.findOneAndUpdate(
      { _id: req.params.id, archivedAt: null, stock: { $lte: 0 } },
      { $set: { archivedAt: new Date() }, $unset: { barcode: '' } },
      { new: true }
    );
    if (!product) {
      return res.status(409).json({ error: 'Sell or adjust remaining stock to zero before archiving this product.' });
    }
    res.json({ message: 'Product archived successfully' });
  } catch (error) {
    res.status(500).json({ error: error.message });
  }
});

module.exports = router;

const express = require('express');
const router = express.Router();
const Product = require('../models/Product');
const { currentBatches, receive, reserve, roundQty, versionFilter } = require('../inventoryBatches');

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
      filter.$expr = { $lte: ['$stock', '$lowStockThreshold'] };
    }

    const skip = (parseInt(page) - 1) * parseInt(limit);
    const [products, total] = await Promise.all([
      Product.find(filter).sort({ updatedAt: -1 }).skip(skip).limit(parseInt(limit)),
      Product.countDocuments(filter)
    ]);

    res.json({
      products,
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

// GET /api/products/barcode/:barcode — lookup by barcode
router.get('/barcode/:barcode', async (req, res) => {
  try {
    const product = await Product.findOne({ barcode: req.params.barcode, archivedAt: null });
    if (!product) {
      return res.status(404).json({ error: 'Product not found' });
    }
    res.json(product);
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
    res.json(product);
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
    const expiryDate = req.body?.expiryDate ? new Date(req.body.expiryDate) : null;
    if (!Number.isFinite(quantity) || quantity <= 0 || roundQty(quantity) !== quantity ||
        (!product.allowDecimal && !Number.isInteger(quantity)) ||
        !Number.isFinite(costPrice) || costPrice < 0 ||
        (expiryDate && Number.isNaN(expiryDate.getTime()))) {
      return res.status(400).json({ error: 'Enter a valid quantity, unit cost, and optional expiry date.' });
    }
    const updated = await receive(product._id, quantity, costPrice, expiryDate);
    if (!updated) return res.status(409).json({ error: 'Product was archived while receiving stock.' });
    res.json(updated);
  } catch (error) { res.status(400).json({ error: error.message }); }
});

// PATCH /api/products/:id/stock — adjust stock
router.patch('/:id/stock', async (req, res) => {
  try {
    const adjustment = Number(req.body?.adjustment); // positive = add, negative = deduct
    const product = await Product.findOne({ _id: req.params.id, archivedAt: null });
    if (!product) {
      return res.status(404).json({ error: 'Product not found' });
    }

    if (!Number.isFinite(adjustment) || adjustment === 0 || roundQty(adjustment) !== adjustment ||
        (!product.allowDecimal && !Number.isInteger(adjustment))) {
      return res.status(400).json({ error: 'Invalid stock adjustment' });
    }
    if (adjustment > 0) return res.json(await receive(product._id, adjustment, product.costPrice, null, 'manual-adjustment'));
    const allocations = await reserve(product._id, -adjustment);
    if (!allocations) return res.status(409).json({ error: 'Insufficient stock or inventory changed. Retry.' });
    res.json(await Product.findById(product._id));
  } catch (error) {
    res.status(400).json({ error: error.message });
  }
});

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

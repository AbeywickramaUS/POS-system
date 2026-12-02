const express = require('express');
const router = express.Router();
const Sale = require('../models/Sale');
const Product = require('../models/Product');

// GET /api/reports/daily-summary — today's sales summary
router.get('/daily-summary', async (req, res) => {
  try {
    const { date } = req.query;
    const targetDate = date ? new Date(date) : new Date();
    const startOfDay = new Date(targetDate);
    startOfDay.setHours(0, 0, 0, 0);
    const endOfDay = new Date(targetDate);
    endOfDay.setHours(23, 59, 59, 999);

    const result = await Sale.aggregate([
      { $match: { createdAt: { $gte: startOfDay, $lte: endOfDay }, voidedAt: null, voiding: { $ne: true } } },
      {
        $group: {
          _id: null,
          totalRevenue: { $sum: '$grandTotal' },
          totalTransactions: { $sum: 1 },
          totalDiscount: { $sum: { $add: ['$orderDiscount', { $sum: '$items.discount' }] } },
          avgSaleValue: { $avg: '$grandTotal' },
          totalItemsSold: { $sum: { $sum: '$items.quantity' } }
        }
      }
    ]);

    const summary = result[0] || {
      totalRevenue: 0,
      totalTransactions: 0,
      totalDiscount: 0,
      avgSaleValue: 0,
      totalItemsSold: 0
    };

    // Low stock count
    const lowStockCount = await Product.countDocuments({ archivedAt: null,
      $expr: { $lte: ['$stock', '$lowStockThreshold'] }
    });

    // Total products count
    const totalProducts = await Product.countDocuments({ archivedAt: null });

    res.json({ ...summary, lowStockCount, totalProducts });
  } catch (error) {
    res.status(500).json({ error: error.message });
  }
});

// GET /api/reports/daily-chart — sales totals for last N days
router.get('/daily-chart', async (req, res) => {
  try {
    const days = Number(req.query.days ?? 30);
    if (!Number.isInteger(days) || days < 1 || days > 366) {
      return res.status(400).json({ error: 'Choose between 1 and 366 days.' });
    }
    const dayMs = 86400000;
    const today = new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Colombo' }).format(new Date());
    const end = new Date(Date.parse(today + 'T00:00:00+05:30') + dayMs);
    const start = new Date(end.getTime() - days * dayMs);
    const rows = await Sale.aggregate([
      { $match: { createdAt: { $gte: start, $lt: end }, voidedAt: null, voiding: { $ne: true } } },
      { $lookup: { from: Product.collection.name, localField: 'items.product', foreignField: '_id', as: 'products' } },
      { $project: {
        grandTotal: 1, createdAt: 1,
        costs: { $map: { input: '$items', as: 'item', in: {
          $let: { vars: { product: { $arrayElemAt: [{ $filter: {
            input: '$products', as: 'p', cond: { $eq: ['$$p._id', '$$item.product'] }
          } }, 0] } }, in: { $multiply: ['$$item.quantity', { $ifNull: ['$$product.costPrice', null] }] } }
        } } }
      } },
      { $group: {
        _id: { $dateToString: { format: '%Y-%m-%d', date: '$createdAt', timezone: 'Asia/Colombo' } },
        total: { $sum: '$grandTotal' }, cost: { $sum: { $sum: '$costs' } },
        missingCosts: { $max: { $in: [null, '$costs'] } }, count: { $sum: 1 }
      } }
    ]);
    const byDay = new Map(rows.map(row => [row._id, row]));
    const chartData = Array.from({ length: days }, (_, index) => {
      const date = new Date(Date.parse(today) - (days - 1 - index) * dayMs).toISOString().slice(0, 10);
      const row = byDay.get(date);
      return {
        date, total: row?.total ?? 0, count: row?.count ?? 0,
        estimatedProfit: row?.missingCosts ? null : (row?.total ?? 0) - (row?.cost ?? 0)
      };
    });
    res.json(chartData);
  } catch (error) {
    res.status(500).json({ error: error.message });
  }
});

// GET /api/reports/top-products — top selling products
router.get('/top-products', async (req, res) => {
  try {
    const { days = 30, limit = 10 } = req.query;
    const startDate = new Date();
    startDate.setDate(startDate.getDate() - parseInt(days));
    startDate.setHours(0, 0, 0, 0);

    const result = await Sale.aggregate([
      { $match: { createdAt: { $gte: startDate }, voidedAt: null, voiding: { $ne: true } } },
      { $unwind: '$items' },
      {
        $group: {
          _id: '$items.product',
          name: { $first: '$items.name' },
          totalQty: { $sum: '$items.quantity' },
          totalRevenue: { $sum: '$items.lineTotal' }
        }
      },
      { $sort: { totalQty: -1 } },
      { $limit: parseInt(limit) }
    ]);

    res.json(result);
  } catch (error) {
    res.status(500).json({ error: error.message });
  }
});

// GET /api/reports/low-stock — products below threshold
router.get('/low-stock', async (req, res) => {
  try {
    const products = await Product.find({ archivedAt: null,
      $expr: { $lte: ['$stock', '$lowStockThreshold'] }
    }).sort({ stock: 1 }).limit(50);

    res.json(products);
  } catch (error) {
    res.status(500).json({ error: error.message });
  }
});

module.exports = router;

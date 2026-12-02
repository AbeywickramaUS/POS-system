const express = require('express');
const { printThermalReceipt } = require('./printThermal.cjs');

function localReceiptPrinting() {
  const router = express.Router();
  router.post('/', (req, res, next) => {
    if (!['http://localhost:5173','http://127.0.0.1:5173'].includes(req.headers.origin) ||
        !req.is('application/json')) return res.sendStatus(403);
    next();
  }, express.json({ limit: '128kb' }), async (req, res) => {
    try {
      const api = async route => {
        const r = await fetch('http://127.0.0.1:3001/api/' + route, { headers: { Origin: req.headers.origin, Authorization: req.get('Authorization') || '' } });
        if (!r.ok) throw new Error('Could not load ' + route);
        return r.json();
      };
      const settings = await api('settings');
      if (!settings.printerName) throw new Error('Select and save a Windows printer in Settings.');
      let sale;
      if (req.body?.testSale?.invoiceNo === 'TEST-RECEIPT') {
        sale = req.body.testSale;
      } else {
        if (!/^[a-f0-9]{24}$/i.test(req.body?.saleId || '')) return res.sendStatus(400);
        sale = await api('sales/' + req.body.saleId);
        // Older invoices stored the quantity in the product's base unit.
        await Promise.all(sale.items.map(async item => {
          if (item.unit || !item.product) return;
          try { item.unit = (await api('products/' + item.product)).unit; }
          catch { /* Keep the original quantity when a historical product is unavailable. */ }
        }));
      }
      const { jobId, heightDots } = await printThermalReceipt({ sale, settings });
      res.json({ success: true, jobId, heightDots, message: 'Receipt sent to ' + settings.printerName });
    } catch (error) {
      res.status(503).json({ success: false, error: error.message });
    }
  });
  return { name: 'local-receipt-printing', configureServer(server) {
    server.middlewares.use('/local-receipt', express().use(router));
  } };
}
module.exports = localReceiptPrinting;

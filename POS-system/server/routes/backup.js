const express = require('express');
const { publicStatus, checkConnection } = require('../backup');

const router = express.Router();

router.get('/status', (req, res) => {
  try { res.json(publicStatus()); }
  catch (error) { res.status(500).json({ error: error.message }); }
});

router.post('/check', async (req, res) => {
  try { await checkConnection(); res.json({ connected: true, checkedAt: new Date().toISOString() }); }
  catch (error) { res.status(503).json({ connected: false, error: error.message }); }
});

module.exports = router;

const express = require('express');
const cors = require('cors');
const { randomBytes, timingSafeEqual } = require('node:crypto');
const connectDB = require('./db');
const seedDatabase = require('./seed');

// Route imports
const productsRouter = require('./routes/products');
const salesRouter = require('./routes/sales');
const settingsRouter = require('./routes/settings');
const reportsRouter = require('./routes/reports');
const borrowersRouter = require('./routes/borrowers');
const backupRouter = require('./routes/backup');
const suppliersRouter = require('./routes/suppliers');
const cashRouter = require('./routes/cash');

const app = express();
const PORT = process.env.PORT || 3001;
const apiToken = randomBytes(32).toString('hex');
const allowedBrowserOrigins = new Set(['http://localhost:5173', 'http://127.0.0.1:5173']);

const validToken = (candidate) => {
  if (typeof candidate !== 'string' || candidate.length !== apiToken.length) return false;
  return timingSafeEqual(Buffer.from(candidate), Buffer.from(apiToken));
};

// Middleware
app.use('/api', (req, res, next) => {
  const origin = req.get('Origin');
  if (origin && !allowedBrowserOrigins.has(origin) && origin !== 'null') {
    return res.status(403).json({ error: 'Origin not allowed' });
  }
  if (req.method !== 'OPTIONS' && req.path !== '/health' &&
      !allowedBrowserOrigins.has(origin) && !validToken(req.get('X-POS-API-Token'))) {
    return res.status(403).json({ error: 'Local app access required' });
  }
  next();
});
app.use(cors({ origin: (origin, callback) => callback(null, !origin || allowedBrowserOrigins.has(origin) || origin === 'null') }));
app.use(express.json({ limit: '10mb' }));

const auth = require('./adminAuth');
app.use('/api/auth', auth.router);
app.use('/api', (req, res, next) => req.path === '/health' ? next() : auth.requireAdmin(req, res, next));

// API Routes
app.use('/api/products', productsRouter);
app.use('/api/sales', salesRouter);
app.use('/api/settings', settingsRouter);
app.use('/api/reports', reportsRouter);
app.use('/api/borrowers', borrowersRouter);
app.use('/api/backup', backupRouter);
app.use('/api/suppliers', suppliersRouter);
app.use('/api/cash', cashRouter);

// Health check
app.get('/api/health', (req, res) => {
  res.json({ status: 'ok', timestamp: new Date().toISOString() });
});

// Start server
const startServer = async () => {
  await connectDB();
  await seedDatabase();

  return new Promise((resolve, reject) => {
    const server = app.listen(PORT, '127.0.0.1');
    server.once('error', reject);
    server.once('listening', () => {
      console.log(`🚀 POS API Server running on http://127.0.0.1:${PORT}`);
      resolve(server);
    });
  });
};

// If run directly (not imported by Electron main)
if (require.main === module) {
  startServer().catch((error) => {
    console.error('POS API failed to start:', error);
    process.exit(1);
  });
}

module.exports = { app, startServer, getApiToken: () => apiToken };

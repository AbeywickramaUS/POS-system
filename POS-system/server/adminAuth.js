const express = require('express');
const mongoose = require('mongoose');
const { randomBytes, scrypt, timingSafeEqual } = require('node:crypto');
const derive = require('node:util').promisify(scrypt);
const Admin = mongoose.model('PosAdmin', new mongoose.Schema({
  _id: String, username: String, salt: String, hash: String
}, { timestamps: true }));
const router = express.Router();
const sessions = new Map();
const ttl = 8 * 60 * 60 * 1000;
let attempts = 0;
let resetAt = 0;

function validSession(token) {
  const expires = sessions.get(token);
  if (expires > Date.now()) return true;
  sessions.delete(token);
  return false;
}
function tokenFrom(req) { return req.get('Authorization')?.match(/^Bearer ([a-f0-9]{64})$/)?.[1]; }
function requireAdmin(req, res, next) {
  res.set('Cache-Control', 'no-store');
  if (validSession(tokenFrom(req))) return next();
  res.status(401).json({ error: 'Admin sign-in required.' });
}
router.use((req, res, next) => { res.set('Cache-Control', 'no-store'); next(); });
router.get('/status', async (req, res, next) => {
  try {
    res.json({ setup: !(await Admin.exists({ _id: 'administrator' })), signedIn: validSession(tokenFrom(req)) });
  } catch (error) { next(error); }
});
router.post(['/setup', '/login'], async (req, res, next) => {
  try {
    const username = typeof req.body?.username === 'string' ? req.body.username.trim() : '';
    const password = req.body?.password;
    if (!username || username.length > 80 || typeof password !== 'string' || !password || password.length > 256) {
      return res.status(400).json({ error: 'Enter a valid username and password.' });
    }
    if (Date.now() >= resetAt) { attempts = 0; resetAt = Date.now() + 5 * 60 * 1000; }
    if (attempts >= 10) return res.status(429).json({ error: 'Too many attempts. Try again in five minutes.' });
    const setup = req.path === '/setup';
    const admin = await Admin.findById('administrator').lean();
    if (setup && admin) return res.status(409).json({ error: 'An administrator already exists. Sign in.' });
    if (setup && password.length < 12) return res.status(400).json({ error: 'Choose a password with at least 12 characters.' });
    if (!setup && !admin) return res.status(409).json({ error: 'Create the administrator first.' });
    attempts++;
    const salt = admin?.salt || randomBytes(16).toString('hex');
    const hash = await derive(password, salt, 64, { N: 131072, r: 8, p: 1, maxmem: 192 * 1024 * 1024 });
    if (setup) {
      await Admin.create({ _id: 'administrator', username, salt, hash: hash.toString('hex') });
    } else if (!timingSafeEqual(hash, Buffer.from(admin.hash, 'hex')) || username !== admin.username) {
      return res.status(401).json({ error: 'Incorrect username or password.' });
    }
    attempts = 0;
    for (const token of sessions.keys()) validSession(token);
    const token = randomBytes(32).toString('hex');
    const expires = Date.now() + ttl;
    sessions.set(token, expires);
    res.json({ token, expires });
  } catch (error) {
    if (error.code === 11000) return res.status(409).json({ error: 'Administrator already created. Sign in.' });
    next(error);
  }
});
router.post('/logout', (req, res) => { sessions.delete(tokenFrom(req)); res.sendStatus(204); });
module.exports = { router, requireAdmin, validSession };


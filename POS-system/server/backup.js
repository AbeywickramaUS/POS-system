const fs = require('node:fs');
const path = require('node:path');
const os = require('node:os');
const { spawn } = require('node:child_process');

const home = process.env.APPDATA || path.join(os.homedir(), '.config');
const dataDir = path.join(home, 'POS-system');
const configPath = path.join(dataDir, 'backup.json');
const statusPath = path.join(dataDir, 'backup-status.json');
const defaultUri = 'mongodb://127.0.0.1:27017/pos_system';
const archiveName = 'pos-system.archive.gz';

function readJson(file) {
  try { return JSON.parse(fs.readFileSync(file, 'utf8')); }
  catch (error) { if (error.code === 'ENOENT') return null; throw error; }
}

function config() {
  const saved = readJson(configPath);
  if (!saved) return null;
  const remote = String(saved.remote || '').trim();
  if (!/^[\w.-]+:[\w./-]+$/.test(remote) || remote.includes('..')) {
    throw new Error('Set remote to an rclone crypt remote and backup folder, such as posdrive-crypt:pos-system-backups.');
  }
  const backupDir = path.resolve(saved.localDirectory || path.join(dataDir, 'backups'));
  const retention = Number(saved.retentionDays || 30);
  if (!Number.isInteger(retention) || retention < 2 || retention > 365) throw new Error('retentionDays must be 2–365.');
  return { remote, backupDir, retention, mongodump: saved.mongodump || 'mongodump', rclone: saved.rclone || 'rclone', mongoUri: saved.mongoUri || defaultUri };
}

function run(exe, args, options = {}) {
  return new Promise((resolve, reject) => {
    const child = spawn(exe, args, { windowsHide: true, shell: false, timeout: options.timeout || 0 });
    let stderr = '';
    let stdout = '';
    child.stdout.on('data', chunk => { stdout += chunk; if (stdout.length > 200000) stdout = stdout.slice(-200000); });
    child.stderr.on('data', chunk => { stderr += chunk; if (stderr.length > 200000) stderr = stderr.slice(-200000); });
    child.once('error', reject);
    child.once('close', code => code === 0 ? resolve(stdout) : reject(new Error(`${path.basename(exe)} failed (exit ${code}). ${stderr.slice(-500)}`)));
  });
}

function writeStatus(update) {
  fs.mkdirSync(dataDir, { recursive: true });
  const previous = readJson(statusPath) || {};
  const temporary = `${statusPath}.${process.pid}.tmp`;
  fs.writeFileSync(temporary, JSON.stringify({ ...previous, ...update }, null, 2));
  fs.renameSync(temporary, statusPath);
}

function publicStatus() {
  let configured = false;
  let setupError = null;
  try { configured = Boolean(config()); } catch (error) { setupError = error.message; }
  const saved = readJson(statusPath) || {};
  return {
    configured, setupError,
    running: Boolean(saved.running && saved.lastAttempt && Date.now() - Date.parse(saved.lastAttempt) < 2 * 60 * 60 * 1000),
    lastAttempt: saved.lastAttempt || null,
    lastSuccess: saved.lastSuccess || null,
    lastError: saved.lastError || null
  };
}

async function ensureCrypt(options) {
  const name = options.remote.split(':', 1)[0];
  const definition = await run(options.rclone, ['config', 'show', name], { timeout: 10000 });
  if (!/^type\s*=\s*crypt\s*$/m.test(definition)) throw new Error('Backup remote must be an rclone crypt remote.');
  const baseName = definition.match(/^remote\s*=\s*([\w.-]+):/m)?.[1];
  if (!baseName) throw new Error('Crypt remote has no underlying Google Drive remote.');
  const baseDefinition = await run(options.rclone, ['config', 'show', baseName], { timeout: 10000 });
  if (!/^type\s*=\s*drive\s*$/m.test(baseDefinition)) throw new Error('Crypt remote must point to a Google Drive remote.');
}

async function checkConnection() {
  const options = config();
  if (!options) throw new Error('Backup is not configured on this PC.');
  await ensureCrypt(options);
  // This performs a real remote request only when explicitly requested.
  await run(options.rclone, ['lsf', options.remote, '--max-depth', '1'], { timeout: 30000 });
  return true;
}

async function backup() {
  const options = config();
  if (!options) throw new Error(`Create ${configPath} before running backups.`);
  fs.mkdirSync(options.backupDir, { recursive: true });
  const now = new Date();
  const stamp = now.toISOString().replace(/[:.]/g, '-');
  const localDir = path.join(options.backupDir, stamp);
  const remoteDir = `${options.remote}/${stamp}`;
  fs.mkdirSync(localDir);
  writeStatus({ running: true, lastAttempt: now.toISOString(), lastError: null });
  try {
    await ensureCrypt(options);
    const archive = path.join(localDir, archiveName);
    await run(options.mongodump, [`--uri=${options.mongoUri}`, `--archive=${archive}`, '--gzip'], { timeout: 60 * 60 * 1000 });
    if (fs.statSync(archive).size === 0) throw new Error('MongoDB dump was empty.');
    await run(options.rclone, ['copy', localDir, remoteDir, '--immutable', '--retries', '3'], { timeout: 60 * 60 * 1000 });
    await run(options.rclone, ['check', localDir, remoteDir, '--download', '--one-way'], { timeout: 60 * 60 * 1000 });
    writeStatus({ running: false, lastSuccess: new Date().toISOString(), lastError: null });
    // Retain local failed dumps until a verified cloud copy exists; then prune old ones.
    const cutoff = Date.now() - options.retention * 86400000;
    const dated = /^\d{4}-\d{2}-\d{2}T\d{2}-\d{2}-\d{2}-\d{3}Z$/;
    const remoteNames = (await run(options.rclone, ['lsf', options.remote, '--dirs-only'], { timeout: 30000 })).split(/\r?\n/);
    for (const entry of remoteNames) {
      const name = entry.replace(/\/$/, '');
      if (!dated.test(name) || Date.parse(name.replace(/T(\d{2})-(\d{2})-(\d{2})-(\d{3})Z$/, 'T$1:$2:$3.$4Z')) >= cutoff) continue;
      await run(options.rclone, ['purge', `${options.remote}/${name}`], { timeout: 60000 });
    }
    for (const entry of fs.readdirSync(options.backupDir, { withFileTypes: true })) {
      if (!entry.isDirectory() || !dated.test(entry.name)) continue;
      const old = Date.parse(entry.name.replace(/T(\d{2})-(\d{2})-(\d{2})-(\d{3})Z$/, 'T$1:$2:$3.$4Z'));
      if (old < cutoff) fs.rmSync(path.join(options.backupDir, entry.name), { recursive: true });
    }
    return archive;
  } catch (error) {
    const safeMessage = error.message.replaceAll(options.mongoUri, '[MongoDB URI]');
    writeStatus({ running: false, lastError: { at: new Date().toISOString(), message: safeMessage } });
    throw new Error(safeMessage);
  }
}

if (require.main === module) {
  backup().then(archive => console.log(`Verified Google Drive backup: ${path.basename(path.dirname(archive))}`))
    .catch(error => { console.error(`Backup failed: ${error.message}`); process.exitCode = 1; });
}

module.exports = { backup, checkConnection, publicStatus, configPath, statusPath };

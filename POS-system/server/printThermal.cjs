const path = require('node:path');

const fs = require('node:fs/promises');
const crypto = require('node:crypto');
const { promisify } = require('node:util');
const { execFile, spawn } = require('node:child_process');


let compiled;
async function buildPrinter() {
  const source = path.join(__dirname, 'ThermalReceipt.cs');
  const hash = crypto.createHash('sha256').update(await fs.readFile(source)).digest('hex');
  const dir = path.join(__dirname, '..', 'node_modules', '.cache', 'pos-printer');
  await fs.mkdir(dir, { recursive: true });
  const exe = path.join(dir, 'receipt-' + hash + '.exe');
  try { await fs.access(exe); return exe; } catch (error) { if (error.code !== 'ENOENT') throw error; }
  const staging = path.join(dir, crypto.randomUUID() + '.exe');
  const compiler = path.join(process.env.SystemRoot, 'Microsoft.NET','Framework','v4.0.30319','csc.exe');
  try {
    await promisify(execFile)(compiler, ['/nologo','/target:exe','/r:System.Drawing.dll',
      '/r:System.Web.Extensions.dll','/out:' + staging,source], { windowsHide:true });
    await fs.rename(staging,exe);
  } finally { await fs.rm(staging,{ force:true }); }
  return exe;
}

async function printThermalReceipt(data, { measureOnly = false } = {}) {
  const { receiptLines } = await import('../src/utils/receiptLines.mjs');
  if (!compiled) compiled = buildPrinter().catch(error => { compiled = null; throw error; });
  const exe = await compiled;
  return new Promise((resolve, reject) => {
    const child = spawn(exe, measureOnly ? ['--measure'] : [], { windowsHide: true, stdio: ['pipe','pipe','pipe'] });
    let result = '', diagnostic = '';
    child.stdout.on('data', chunk => { result += chunk; });
    child.stderr.on('data', chunk => { diagnostic += chunk; });
    child.on('error', reject);
    child.stdin.on('error', () => {});
    child.on('close', code => {
      if (code !== 0) return reject(new Error(diagnostic.trim() || 'Windows printing failed'));
      try { resolve(JSON.parse(result)); } catch (error) { reject(error); }
    });
    child.stdin.end(JSON.stringify({
      printerName: data.settings.printerName, paperWidth: Number(data.settings.paperWidth),
      logoPath: path.join(__dirname,'../public/logo.png'), title: 'POS ' + data.sale.invoiceNo, lines: receiptLines(data)
    }));
  });
}
module.exports = { printThermalReceipt };


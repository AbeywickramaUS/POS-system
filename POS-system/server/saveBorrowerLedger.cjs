const fs = require('node:fs/promises');
const { constants } = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { pathToFileURL } = require('node:url');
const run = require('node:util').promisify(require('node:child_process').execFile);
const types = { all: 'All transactions', credit_sale: 'Credit sale', manual_loan: 'Manual loan', payment: 'Repayment', adjustment: 'Adjustment' };
const money = new Intl.NumberFormat('en-GB', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const date = new Intl.DateTimeFormat('en-GB', { timeZone: 'Asia/Colombo', dateStyle: 'medium', timeStyle: 'short' });
const escape = value => String(value ?? '').replace(/[&<>]/g, ch => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;' })[ch]);

function statement(borrower, rows, filter) {
  const body = rows.map(tx => {
    const change = tx.balanceAfter - tx.balanceBefore;
    const cells = [date.format(tx.date || tx.createdAt), types[tx.type], [tx.invoiceNo, tx.notes, tx.reference].filter(Boolean).join(' · '),
      change > 0 ? money.format(change) : '—', change < 0 ? money.format(-change) : '—', money.format(tx.balanceAfter)];
    return '<tr>' + cells.map(cell => '<td>' + escape(cell) + '</td>').join('') + '</tr>';
  }).join('');
  return `<!doctype html><meta charset="utf-8"><title>Borrower statement</title>
    <style>@page{size:A4;margin:15mm}body{font:11pt "Nirmala UI",Arial,sans-serif;color:#172e4b}h1{font-size:18pt}table{border-collapse:collapse;width:100%;font-size:9pt}th,td{text-align:left;vertical-align:top;padding:2mm;border-bottom:1px solid #ccd6df;overflow-wrap:anywhere}td:nth-last-child(-n+3),th:nth-last-child(-n+3){text-align:right;white-space:nowrap}tr{break-inside:avoid}thead{display:table-header-group}</style>
    <h1>Borrower credit statement</h1><h2>${escape(borrower.name)}</h2>
    <p>${types[filter]} · ${rows.length} entries · ${date.format(new Date())}</p>
    <p>Current balance: Rs. ${money.format(borrower.currentBalance)}</p>
    <table><thead><tr><th>Date and time</th><th>Type</th><th>Invoice / description</th><th>Debit (Rs.)</th><th>Credit (Rs.)</th><th>Balance (Rs.)</th></tr></thead><tbody>${body}</tbody></table>
    ${rows.length ? '' : '<p>No transactions for this selection.</p>'}`;
}

async function downloadsFolder() {
  const key = '{374DE290-123F-4565-9164-39C4925E467B}';
  const { stdout } = await run('reg.exe', ['query', 'HKCU\\Software\\Microsoft\\Windows\\CurrentVersion\\Explorer\\User Shell Folders', '/v', key], { windowsHide: true }).catch(() => ({stdout:''}));
  const value = stdout.match(/REG_(?:EXPAND_)?SZ\s+([^\r\n]+)/)?.[1].trim();
  return value ? value.replace(/%([^%]+)%/g, (_, name) => process.env[name] || '%' + name + '%') : path.join(os.homedir(), 'Downloads');
}

async function saveBorrowerLedger(borrower, rows, filter, folder) {
  const dest = folder || await downloadsFolder();
  let name = borrower.name.replace(/[<>:"/\\|?*\x00-\x1f]/g, '_').trim().slice(0, 120).replace(/[. ]+$/, '') || 'Borrower';
  if (/^(con|prn|aux|nul|com[1-9]|lpt[1-9])(?:\.|$)/i.test(name)) name = '_' + name;
  const temp = await fs.mkdtemp(path.join(os.tmpdir(), 'pos-statement-'));
  try {
    const html = path.join(temp, 'ledger.html');
    const pdf = path.join(temp, 'ledger.pdf');
    await fs.writeFile(html, statement(borrower, rows, filter));
    let browser;
    for (const base of [process.env['ProgramFiles(x86)'], process.env.ProgramFiles, process.env.LOCALAPPDATA].filter(Boolean)) {
      for (const exe of ['Microsoft/Edge/Application/msedge.exe','Google/Chrome/Application/chrome.exe']) {
        const candidate = path.join(base, exe);
        if (await fs.access(candidate).then(() => true, () => false)) { browser = candidate; break; }
      }
      if (browser) break;
    }
    if (!browser) throw Error('Microsoft Edge or Google Chrome is required for PDF export.');
    await run(browser, ['--headless', '--disable-gpu', '--no-first-run', '--disable-extensions', '--no-pdf-header-footer',
      '--user-data-dir=' + path.join(temp, 'profile'), '--print-to-pdf=' + pdf, pathToFileURL(html).href], { windowsHide: true, timeout: 60000 });
    if (!(await fs.stat(pdf)).size) throw Error('PDF generation failed.');
    await fs.mkdir(dest, { recursive: true });
    for (let i = 0; ; i++) {
      const filename = name + (i ? ' (' + i + ')' : '') + '.pdf';
      try {
        await fs.copyFile(pdf, path.join(dest, filename), constants.COPYFILE_EXCL);
        return filename;
      } catch (err) { if (err.code !== 'EEXIST') throw err; }
    }
  } finally {
    await fs.rm(temp, { recursive: true, force: true, maxRetries: 3 }).catch(() => {});
  }
}
module.exports = { saveBorrowerLedger, types };

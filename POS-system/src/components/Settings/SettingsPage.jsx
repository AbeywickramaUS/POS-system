import { buildReceiptHtml } from '../../utils/receiptHtml.mjs';
import { printSaleReceipt } from '../../utils/printSaleReceipt';
import React from 'react';
import { FiSun, FiMoon, FiSave, FiPrinter, FiInfo, FiCheckCircle, FiCloud } from 'react-icons/fi';
import { toast } from 'react-toastify';
import { settingsAPI, backupAPI } from '../../utils/api';

const testSale = {
        invoiceNo: 'TEST-RECEIPT',
        items: [
          { name: 'Test Item 1', sinhalaName: 'පරීක්ෂණ භාණ්ඩය 1', unit: 'pcs', quantity: 2, unitPrice: 100.00, discount: 0, lineTotal: 200.00 },
          { name: 'Test Item 2', sinhalaName: 'පරීක්ෂණ භාණ්ඩය 2', unit: 'pcs', quantity: 1, unitPrice: 550.00, discount: 50, lineTotal: 500.00 }
        ],
        subtotal: 700.00,
        orderDiscount: 0,
        grandTotal: 700.00,
        cashReceived: 1000.00,
        changeGiven: 300.00,
        createdAt: new Date().toISOString()
      };

export default function SettingsPage({ theme, onThemeChange, onLogout }) {
  const [form, setForm] = React.useState({
    shopName: '',
    shopNameSinhala: '',
    telephone: '',
    address: '',
    addressSinhala: '',
    receiptFooter: '',
    receiptFooterSinhala: '',
    printerName: '',
    paperWidth: 80
  });
  const [printers, setPrinters] = React.useState([]);
  const [loading, setLoading] = React.useState(true);
  const [saving, setSaving] = React.useState(false);
  const [testPrinting, setTestPrinting] = React.useState(false);
  const [backupStatus, setBackupStatus] = React.useState(null);
  const [backupCheck, setBackupCheck] = React.useState(null);
  const [checkingBackup, setCheckingBackup] = React.useState(false);

  React.useEffect(() => {
    loadSettings();
    loadPrinters();
    loadBackupStatus();
  }, []);

  const loadBackupStatus = async () => {
    try {
      const { data } = await backupAPI.status();
      setBackupStatus(data);
    } catch {
      setBackupStatus({ setupError: 'Could not read backup status.' });
    }
  };

  const loadSettings = async () => {
    try {
      const { data } = await settingsAPI.get();
      setForm({
        shopName: data.shopName || '',
        shopNameSinhala: data.shopNameSinhala || '',
        telephone: data.telephone || '',
        address: data.address || '',
        addressSinhala: data.addressSinhala || '',
        receiptFooter: data.receiptFooter || '',
        receiptFooterSinhala: data.receiptFooterSinhala || '',
        printerName: data.printerName || '',
        paperWidth: data.paperWidth === 58 ? 58 : 80
      });
    } catch (err) {
      toast.error('Failed to load settings');
    } finally {
      setLoading(false);
    }
  };

  const loadPrinters = async () => {
    if (window.electronAPI) {
      try {
        const list = await window.electronAPI.getPrinters(sessionStorage.getItem('pos.admin.token'));
        setPrinters(list);
      } catch (err) {
        // Ignore
      }
    }
  };

  const handleChange = (e) => {
    const { name, value } = e.target;
    setForm(prev => ({ ...prev, [name]: value }));
  };

  const handleSave = async (e) => {
    e.preventDefault();
    setSaving(true);
    try {
      await settingsAPI.update(form);
      toast.success('Settings saved successfully');
    } catch (err) {
      toast.error(err.response?.data?.error || 'Failed to save settings');
    } finally {
      setSaving(false);
    }
  };

  const handleTestPrint = async () => {
    if (!form.printerName) {
      toast.warning('Please select a printer first');
      return;
    }

    setTestPrinting(true);
    try {


      const result = await printSaleReceipt({ sale: testSale, settings: form });
      if (result.success) {
        toast.info(result.message);
      } else {
        toast.error(`Print failed: ${result.error}`);
      }
    } catch (err) {
      toast.error('Print error: ' + err.message);
    } finally {
      setTestPrinting(false);
    }
  };

  const handleBackupCheck = async () => {
    setCheckingBackup(true);
    setBackupCheck(null);
    try {
      const { data } = await backupAPI.check();
      setBackupCheck({ connected: true, checkedAt: data.checkedAt });
    } catch (error) {
      setBackupCheck({ connected: false, error: error.response?.data?.error || 'Connection check failed.' });
    } finally {
      setCheckingBackup(false);
    }
  };

  if (loading) {
    return (
      <div className="page-loading">
        <div className="loading-spinner" style={{ width: 32, height: 32 }}></div>
        <p>Loading settings...</p>
      </div>
    );
  }

  return (
    <div className="animate-fade-in">
      <section className="settings-section appearance-settings" aria-labelledby="appearance-heading">
        <h3 id="appearance-heading">Appearance</h3>
        <div className="theme-options" role="group" aria-label="Color mode">
          {['light', 'dark'].map(mode => (
            <button type="button" key={mode} aria-pressed={theme === mode}
              className={theme === mode ? 'btn btn-primary' : 'btn btn-secondary'}
              onClick={() => onThemeChange(mode)}>
              {mode === 'light' ? <><FiSun /> Light</> : <><FiMoon /> Dark</>}
            </button>
          ))}
        </div>
      </section>
      <form onSubmit={handleSave}>
        <div className="settings-grid">
          {/* Shop Information */}
          <div className="settings-section">
            <h3><FiInfo /> Shop Information</h3>

            <div className="form-group">
              <label className="form-label">Shop Name</label>
              <input
                type="text"
                name="shopName"
                className="form-input"
                value={form.shopName}
                onChange={handleChange}
                placeholder="Your shop name"
              />
            </div>

            <div className="form-group">
              <label className="form-label">Sinhala Shop Name (for receipt)</label>
              <input type="text" lang="si" name="shopNameSinhala" className="form-input"
                value={form.shopNameSinhala} onChange={handleChange} />
            </div>

            <div className="form-group">
              <label className="form-label">Telephone Numbers</label>
              <input
                type="text"
                name="telephone"
                className="form-input"
                value={form.telephone}
                onChange={handleChange}
                placeholder="e.g. 0412286918 / 0714888019"
              />
            </div>

            <div className="form-group">
              <label className="form-label">Address</label>
              <textarea
                name="address"
                className="form-textarea"
                value={form.address}
                onChange={handleChange}
                placeholder="Full shop address"
                rows={3}
              />
            </div>

            <div className="form-group">
              <label className="form-label">Sinhala Address (for receipt)</label>
              <textarea lang="si" name="addressSinhala" className="form-textarea"
                value={form.addressSinhala} onChange={handleChange} rows={3} />
            </div>

            <div className="form-group">
              <label className="form-label">Receipt Footer Message</label>
              <input
                type="text"
                name="receiptFooter"
                className="form-input"
                value={form.receiptFooter}
                onChange={handleChange}
                placeholder="e.g. Thank you for shopping with us!"
              />
            </div>

            <div className="form-group">
              <label className="form-label">Sinhala Receipt Footer</label>
              <input type="text" lang="si" name="receiptFooterSinhala" className="form-input"
                value={form.receiptFooterSinhala} onChange={handleChange} />
            </div>
          </div>

          {/* Printer Settings */}
          <div className="settings-section">
            <h3><FiPrinter /> Printer Settings</h3>

            <div className="form-group">
              <label className="form-label">Receipt Paper Width</label>
              <select name="paperWidth" className="form-select" value={form.paperWidth}
                onChange={(e) => setForm(prev => ({ ...prev, paperWidth: Number(e.target.value) }))}>
                <option value={80}>80 mm (standard shop receipt)</option>
                <option value={58}>58 mm (small receipt printer)</option>
              </select>
            </div>

            <div className="form-group">
              <label className="form-label">Thermal Printer</label>
              {printers.length > 0 ? (
                <select
                  name="printerName"
                  className="form-select"
                  value={form.printerName}
                  onChange={handleChange}
                >
                  <option value="">Select a printer...</option>
                  {printers.map(p => (
                    <option key={p.name} value={p.name}>
                      {p.name} {p.isDefault ? '(Default)' : ''}
                    </option>
                  ))}
                </select>
              ) : (
                <>
                  <input
                    type="text"
                    name="printerName"
                    className="form-input"
                    value={form.printerName}
                    onChange={handleChange}
                    placeholder="Enter printer name manually"
                  />
                  <p className="text-muted" style={{ fontSize: 12, marginTop: 6 }}>
                    Completed sales print automatically to the saved Windows printer.
                    Use the exact Windows queue name.
                  </p>
                </>
              )}
            </div>

            <button
              type="button"
              className="btn btn-secondary"
              onClick={handleTestPrint}
              disabled={testPrinting || !form.printerName}
              style={{ width: '100%', marginTop: 8 }}
            >
              {testPrinting ? (
                <><span className="loading-spinner" style={{ width: 14, height: 14 }}></span> Printing...</>
              ) : (
                <><FiPrinter /> Print Test Receipt</>
              )}
            </button>

            <iframe title="Receipt preview" sandbox="" srcDoc={buildReceiptHtml({sale:testSale,settings:form})} style={{width:"100%",height:440,marginTop:20,border:"1px solid var(--border-color)",background:"white"}} />
          </div>
        </div>

        {/* Save Button */}
        <div style={{
          display: 'flex',
          justifyContent: 'flex-end',
          marginTop: 24,
          paddingTop: 20,
          borderTop: '1px solid var(--border-color)'
        }}>
          <button type="submit" className="btn btn-primary btn-lg" disabled={saving}>
            {saving ? (
              <><span className="loading-spinner" style={{ width: 16, height: 16 }}></span> Saving...</>
            ) : (
              <><FiSave /> Save Settings</>
            )}
          </button>
        </div>
      </form>
      <section className="settings-section backup-settings" aria-labelledby="backup-heading">
        <h3 id="backup-heading"><FiCloud /> Google Drive Backup</h3>
        <p>{backupStatus?.configured ? 'Configured on this PC' : 'Not configured on this PC'}</p>
        {backupStatus?.setupError && <p className="text-danger">{backupStatus.setupError}</p>}
        <p className="text-muted">Last verified upload: {backupStatus?.lastSuccess ? new Date(backupStatus.lastSuccess).toLocaleString() : 'None yet'}</p>
        {backupStatus?.lastError && <p className="text-danger">Last backup error ({new Date(backupStatus.lastError.at).toLocaleString()}): {backupStatus.lastError.message}</p>}
        {backupCheck && <p className={backupCheck.connected ? 'text-success' : 'text-danger'}>
          {backupCheck.connected ? `Connected now (checked ${new Date(backupCheck.checkedAt).toLocaleString()})` : `Connection failed: ${backupCheck.error}`}
        </p>}
        <div className="backup-actions">
          <button type="button" className="btn btn-secondary" onClick={handleBackupCheck} disabled={!backupStatus?.configured || checkingBackup}>
            <FiCheckCircle /> {checkingBackup ? 'Checking...' : 'Check Google Drive connection'}
          </button>
          <button type="button" className="btn btn-secondary" onClick={loadBackupStatus}>Refresh backup status</button>
        </div>
        <p className="text-muted" style={{ marginTop: 12, fontSize: 12 }}>Backups run at 9:00 PM after setup on this computer. The POS database stays local.</p>
        <details className="backup-guide">
          <summary>How to set up backup on this PC</summary>
          <ol>
            <li>Install MongoDB Database Tools (mongodump and mongorestore) and rclone on this computer.</li>
            <li>Open PowerShell in the POS-system project folder. Run <code>rclone config</code>. Create a Google Drive remote, then a crypt remote named <code>posdrive-crypt</code> that points to a folder in that Drive. Sign in to Google when prompted. Save the crypt password, salt, and rclone configuration somewhere safe outside this PC.</li>
            <li>In the same PowerShell window, run:</li>
          </ol>
          <pre>.\scripts\setup-backup.ps1 -Remote 'posdrive-crypt:pos-system-backups'</pre>
          <p>After sales stop for the day, leave local MongoDB running and run <code>node .\server\backup.js</code> once. Refresh this status and confirm a verified upload time appears.</p>
          <p>The scheduled backup needs this Windows user signed in. Keep the PC on at 9 PM, or Windows will run a missed task when available. Avoid sales while a backup is being made.</p>
        </details>
      </section>
      <button type="button" className="btn btn-secondary" style={{ marginTop: 20 }} onClick={onLogout}>Sign out</button>
    </div>
  );
}

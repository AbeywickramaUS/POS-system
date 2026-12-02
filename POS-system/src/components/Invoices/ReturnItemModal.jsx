import React from 'react';
import { FiX } from 'react-icons/fi';

const newId = () => Array.from(crypto.getRandomValues(new Uint8Array(12)), byte => byte.toString(16).padStart(2, '0')).join('');

export default function ReturnItemModal({ invoice, onSave, onClose }) {
  const [returnId] = React.useState(newId);
  const [itemIndex, setItemIndex] = React.useState(0);
  const [quantity, setQuantity] = React.useState('');
  const [restocked, setRestocked] = React.useState(true);
  const [reason, setReason] = React.useState('');
  const [saving, setSaving] = React.useState(false);
  const item = invoice.items[itemIndex];
  const returned = (invoice.returns || []).filter(row => row.itemIndex === itemIndex).reduce((sum, row) => sum + row.quantity, 0);
  const remaining = Math.round((item.quantity - returned) * 1000) / 1000;
  const submit = async event => {
    event.preventDefault();
    const qty = Number(quantity);
    if (!Number.isFinite(qty) || qty <= 0 || qty > remaining || !reason.trim()) return;
    setSaving(true);
    try { await onSave({ returnId, itemIndex, quantity: qty, restocked, reason: reason.trim() }); }
    catch { /* The invoice page displays the server error. */ }
    finally { setSaving(false); }
  };

  return <div className="modal-overlay" onClick={onClose}>
    <div className="modal" style={{ maxWidth: 550 }} onClick={event => event.stopPropagation()}>
      <div className="modal-header"><h2>Return an item — {invoice.invoiceNo}</h2>
        <button className="btn btn-icon btn-ghost" type="button" onClick={onClose}><FiX /></button></div>
      <form onSubmit={submit}>
        <div className="modal-body">
          <div className="form-group"><label className="form-label" htmlFor="return-item">Invoice item</label>
            <select id="return-item" className="form-select" value={itemIndex} onChange={event => { setItemIndex(Number(event.target.value)); setQuantity(''); }}>
              {invoice.items.map((row, index) => {
                const used = (invoice.returns || []).filter(entry => entry.itemIndex === index).reduce((sum, entry) => sum + entry.quantity, 0);
                return <option key={index} value={index} disabled={used >= row.quantity}>{row.name} — {Math.round((row.quantity - used) * 1000) / 1000} left to return</option>;
              })}
            </select></div>
          <div className="form-group"><label className="form-label" htmlFor="return-quantity">Quantity to return (maximum {remaining})</label>
            <input id="return-quantity" className="form-input" type="number" required min="0.001" max={remaining} step="0.001" value={quantity} onChange={event => setQuantity(event.target.value)} /></div>
          <div className="form-group"><label className="form-label" htmlFor="return-stock">Can this item be sold again?</label>
            <select id="return-stock" className="form-select" value={restocked ? 'yes' : 'no'} onChange={event => setRestocked(event.target.value === 'yes')}>
              <option value="yes">Yes — put back into stock</option><option value="no">No — damaged, expired, or discarded</option>
            </select></div>
          <div className="form-group"><label className="form-label" htmlFor="return-reason">Reason</label>
            <input id="return-reason" className="form-input" required maxLength={500} value={reason} onChange={event => setReason(event.target.value)} placeholder="For example: damaged packet" /></div>
          {invoice.paymentType === 'credit' && <p className="text-muted">For a credit bill, the system reduces unpaid debt first. Any remaining refund is cash. If the account has later activity, the return needs manual ledger review.</p>}
        </div>
        <div className="modal-footer"><button type="button" className="btn btn-secondary" onClick={onClose}>Cancel</button>
          <button type="submit" className="btn btn-primary" disabled={saving || remaining <= 0}>{saving ? 'Saving...' : 'Record return'}</button></div>
      </form>
    </div>
  </div>;
}

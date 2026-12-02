import React from 'react';
import { FiX } from 'react-icons/fi';
import { productsAPI } from '../../utils/api';

export default function StockCorrectionModal({ product, onSave, onClose }) {
  const [direction, setDirection] = React.useState('remove');
  const [amount, setAmount] = React.useState('');
  const [reason, setReason] = React.useState('expired');
  const [note, setNote] = React.useState('');
  const [history, setHistory] = React.useState([]);
  const [saving, setSaving] = React.useState(false);

  React.useEffect(() => {
    productsAPI.getAdjustments(product._id).then(({ data }) => setHistory(data)).catch(() => {});
  }, [product._id]);

  const submit = async event => {
    event.preventDefault();
    const quantity = Number(amount) * (direction === 'remove' ? -1 : 1);
    if (!Number.isFinite(quantity) || quantity === 0 || !note.trim()) return;
    setSaving(true);
    try { await onSave({ quantity, reason: direction === 'add' ? 'stock_count' : reason, note: note.trim() }); }
    catch { /* The inventory page displays the server error. */ }
    finally { setSaving(false); }
  };

  return <div className="modal-overlay" onClick={onClose}>
    <div className="modal" style={{ maxWidth: 540 }} onClick={event => event.stopPropagation()}>
      <div className="modal-header"><h2>Correct stock: {product.name}</h2>
        <button type="button" className="btn btn-icon btn-ghost" onClick={onClose}><FiX /></button></div>
      <form onSubmit={submit}>
        <div className="modal-body">
          <p>Current physical stock recorded: {product.stock} {product.unit}.</p>
          <div className="form-group"><label className="form-label" htmlFor="correction-direction">Correction</label>
            <select id="correction-direction" className="form-select" value={direction} onChange={event => { setDirection(event.target.value); setReason('expired'); }}>
              <option value="remove">Remove stock</option><option value="add">Add missing stock from a stock count</option>
            </select></div>
          <div className="form-group"><label className="form-label" htmlFor="correction-quantity">Quantity ({product.unit})</label>
            <input id="correction-quantity" className="form-input" type="number" required min={product.allowDecimal ? '0.001' : '1'} step={product.allowDecimal ? '0.001' : '1'} value={amount} onChange={event => setAmount(event.target.value)} /></div>
          {direction === 'remove' && <div className="form-group"><label className="form-label" htmlFor="correction-reason">Reason</label>
            <select id="correction-reason" className="form-select" value={reason} onChange={event => setReason(event.target.value)}>
              <option value="expired">Expired</option><option value="damaged">Damaged</option>
              <option value="missing">Missing</option><option value="stock_count">Stock count correction</option><option value="other">Other</option>
            </select></div>}
          <div className="form-group"><label className="form-label" htmlFor="correction-note">What happened?</label>
            <input id="correction-note" className="form-input" required maxLength={500} value={note} onChange={event => setNote(event.target.value)} placeholder="For example: 3 packets expired on shelf" /></div>
          {history.length > 0 && <div><strong>Recent corrections</strong><ul>{history.slice(0, 5).map(row =>
            <li key={row._id}>{new Date(row.createdAt).toLocaleString()}: {row.quantity > 0 ? '+' : ''}{row.quantity} {product.unit} — {row.reason.replaceAll('_', ' ')} ({row.note})</li>
          )}</ul></div>}
        </div>
        <div className="modal-footer"><button type="button" className="btn btn-secondary" onClick={onClose}>Cancel</button>
          <button type="submit" className="btn btn-primary" disabled={saving}>{saving ? 'Saving...' : 'Save correction'}</button></div>
      </form>
    </div>
  </div>;
}

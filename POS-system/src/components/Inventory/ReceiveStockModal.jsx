import React from 'react';
import { FiX } from 'react-icons/fi';

export default function ReceiveStockModal({ product, onSave, onClose }) {
  const [quantity, setQuantity] = React.useState('');
  const [costPrice, setCostPrice] = React.useState(String(product.costPrice));
  const [expiryDate, setExpiryDate] = React.useState('');
  const [saving, setSaving] = React.useState(false);
  const receive = async event => {
    event.preventDefault();
    const qty = Number(quantity);
    const cost = Number(costPrice);
    if (!Number.isFinite(qty) || qty <= 0 || (!product.allowDecimal && !Number.isInteger(qty)) ||
        !Number.isFinite(cost) || cost < 0) return;
    setSaving(true);
    try { await onSave({ quantity: qty, costPrice: cost, expiryDate: expiryDate || null }); }
    catch { /* The inventory page displays the server error. */ }
    finally { setSaving(false); }
  };

  return <div className="modal-overlay" onClick={onClose}>
    <div className="modal" style={{ maxWidth: 520 }} onClick={event => event.stopPropagation()}>
      <div className="modal-header">
        <h2>Receive stock: {product.name}</h2>
        <button type="button" className="btn btn-icon btn-ghost" onClick={onClose}><FiX /></button>
      </div>
      <form onSubmit={receive}>
        <div className="modal-body">
          <p className="text-muted">Scan one packet to find this product. Enter the quantity for the entire delivery; each packet uses the same product barcode.</p>
          <div className="form-row">
            <div className="form-group">
              <label className="form-label" htmlFor="received-quantity">Quantity ({product.unit})</label>
              <input id="received-quantity" className="form-input" type="number" required min={product.allowDecimal ? '0.001' : '1'} step={product.allowDecimal ? '0.001' : '1'} autoFocus value={quantity} onChange={event => setQuantity(event.target.value)} />
            </div>
            <div className="form-group">
              <label className="form-label" htmlFor="received-cost">Cost per {product.unit} (Rs.)</label>
              <input id="received-cost" className="form-input" type="number" required min="0" step="0.01" value={costPrice} onChange={event => setCostPrice(event.target.value)} />
            </div>
          </div>
          <div className="form-group">
            <label className="form-label" htmlFor="received-expiry">Expiry date (optional)</label>
            <input id="received-expiry" className="form-input" type="date" value={expiryDate} onChange={event => setExpiryDate(event.target.value)} />
          </div>
          <p className="text-muted">Current stock: {product.stock} {product.unit}. Selling price: Rs. {product.sellingPrice.toFixed(2)}.</p>
          {product.batches?.some(batch => batch.quantity > 0) && <div>
            <strong>Remaining stock by cost</strong>
            <ul>{product.batches.filter(batch => batch.quantity > 0).map(batch =>
              <li key={batch._id}>{batch.quantity} {product.unit} at Rs. {batch.costPrice.toFixed(2)} each</li>
            )}</ul>
          </div>}
        </div>
        <div className="modal-footer">
          <button type="button" className="btn btn-secondary" onClick={onClose}>Cancel</button>
          <button type="submit" className="btn btn-primary" disabled={saving}>{saving ? 'Saving...' : 'Receive stock'}</button>
        </div>
      </form>
    </div>
  </div>;
}

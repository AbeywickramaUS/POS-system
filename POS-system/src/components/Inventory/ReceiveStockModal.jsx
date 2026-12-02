import React from 'react';
import { FiX } from 'react-icons/fi';
import { toast } from 'react-toastify';
import { suppliersAPI } from '../../utils/api';

export default function ReceiveStockModal({ product, onSave, onClose }) {
  const [quantity, setQuantity] = React.useState('');
  const [costPrice, setCostPrice] = React.useState(String(product.costPrice));
  const [expiryDate, setExpiryDate] = React.useState('');
  const [saving, setSaving] = React.useState(false);
  const [suppliers, setSuppliers] = React.useState([]);
  const [supplierId, setSupplierId] = React.useState('');
  const [newSupplier, setNewSupplier] = React.useState('');
  const [invoiceNo, setInvoiceNo] = React.useState('');
  const [paid, setPaid] = React.useState('0');
  const [paymentMethod, setPaymentMethod] = React.useState('cash');
  React.useEffect(() => { suppliersAPI.getAll().then(({ data }) => setSuppliers(data)).catch(() => toast.error('Could not load suppliers')); }, []);
  const receive = async event => {
    event.preventDefault();
    const qty = Number(quantity);
    const cost = Number(costPrice);
    const paidAmount = Number(paid);
    if (!Number.isFinite(qty) || qty <= 0 || (!product.allowDecimal && !Number.isInteger(qty)) ||
        !Number.isFinite(cost) || cost < 0 || !Number.isFinite(paidAmount) || paidAmount < 0 ||
        paidAmount > Math.round(qty * cost * 100) / 100 || (!supplierId && !newSupplier.trim())) return;
    setSaving(true);
    try {
      let selected = supplierId;
      if (newSupplier.trim()) {
        const { data } = await suppliersAPI.create({ name: newSupplier.trim() });
        selected = data._id;
        setSupplierId(selected);
        setSuppliers(previous => [...previous, data].sort((a, b) => a.name.localeCompare(b.name)));
        setNewSupplier('');
      }
      await onSave({ quantity: qty, costPrice: cost, expiryDate: expiryDate || null,
        supplierId: selected, invoiceNo: invoiceNo.trim(), paid: paidAmount, paymentMethod });
    } catch (error) { toast.error(error.response?.data?.error || 'Could not save supplier or delivery'); }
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
          <div className="form-group"><label className="form-label" htmlFor="received-supplier">Supplier for this delivery</label>
            <select id="received-supplier" className="form-select" value={supplierId} onChange={event => setSupplierId(event.target.value)} disabled={Boolean(newSupplier.trim())}>
              <option value="">Select supplier</option>{suppliers.map(row => <option key={row._id} value={row._id}>{row.name}</option>)}
            </select></div>
          <div className="form-group"><label className="form-label" htmlFor="new-supplier">Or add a new supplier</label>
            <input id="new-supplier" className="form-input" maxLength={120} value={newSupplier} onChange={event => setNewSupplier(event.target.value)} placeholder="Supplier name" /></div>
          <div className="form-row"><div className="form-group"><label className="form-label" htmlFor="supplier-invoice">Supplier invoice number (optional)</label>
            <input id="supplier-invoice" className="form-input" maxLength={100} value={invoiceNo} onChange={event => setInvoiceNo(event.target.value)} /></div>
            <div className="form-group"><label className="form-label" htmlFor="supplier-paid">Amount paid now (Rs.)</label>
              <input id="supplier-paid" className="form-input" type="number" min="0" step="0.01" value={paid} onChange={event => setPaid(event.target.value)} /></div></div>
          <div className="form-group"><label className="form-label" htmlFor="supplier-method">Paid by</label>
            <select id="supplier-method" className="form-select" value={paymentMethod} onChange={event => setPaymentMethod(event.target.value)}>
              <option value="cash">Cash</option><option value="bank_transfer">Bank transfer</option><option value="card">Card</option><option value="other">Other</option>
            </select></div>
          <p className="text-muted">Delivery value: Rs. {(Number(quantity || 0) * Number(costPrice || 0)).toFixed(2)}. Unpaid amount is added to this supplier's account. If one supplier invoice covers several products, divide its payment across those product deliveries so it is entered only once overall.</p>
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

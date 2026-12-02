import React from 'react';
import { toast } from 'react-toastify';
import { suppliersAPI } from '../../utils/api';

const rupees = value => `Rs. ${Number(value || 0).toFixed(2)}`;
const dateTime = value => new Date(value).toLocaleString('en-LK', { timeZone: 'Asia/Colombo' });

export default function SuppliersPage() {
  const [suppliers, setSuppliers] = React.useState([]);
  const [selectedId, setSelectedId] = React.useState('');
  const [detail, setDetail] = React.useState(null);
  const [name, setName] = React.useState('');
  const [phone, setPhone] = React.useState('');
  const [action, setAction] = React.useState(null);
  const [amount, setAmount] = React.useState('');
  const [quantity, setQuantity] = React.useState('');
  const [reason, setReason] = React.useState('');
  const [reference, setReference] = React.useState('');
  const [method, setMethod] = React.useState('cash');
  const [saving, setSaving] = React.useState(false);

  const load = async (id = selectedId) => {
    const { data } = await suppliersAPI.getAll();
    setSuppliers(data);
    if (id) {
      const response = await suppliersAPI.getById(id);
      setDetail(response.data);
    }
  };
  React.useEffect(() => { load('').catch(() => toast.error('Could not load suppliers')); }, []);
  const select = async id => {
    setSelectedId(id);
    setAction(null);
    try { const { data } = await suppliersAPI.getById(id); setDetail(data); }
    catch (error) { toast.error(error.response?.data?.error || 'Could not load supplier'); }
  };
  const addSupplier = async event => {
    event.preventDefault();
    if (!name.trim()) return;
    setSaving(true);
    try {
      const { data } = await suppliersAPI.create({ name: name.trim(), phone: phone.trim() });
      setName(''); setPhone(''); await load(''); await select(data._id);
      toast.success('Supplier added');
    } catch (error) { toast.error(error.response?.data?.error || 'Could not add supplier'); }
    finally { setSaving(false); }
  };
  const submitAction = async event => {
    event.preventDefault();
    if (!action) return;
    setSaving(true);
    try {
      if (action.type === 'payment') await suppliersAPI.pay(selectedId, { amount: Number(amount), paymentMethod: method, reference });
      else if (action.type === 'refund') await suppliersAPI.receiveRefund(selectedId, { amount: Number(amount), paymentMethod: method, reference });
      else if (action.type === 'offset') await suppliersAPI.offset(selectedId, { amount: Number(amount) });
      else await suppliersAPI.returnDelivery(selectedId, action.delivery._id, { quantity: Number(quantity), reason: reason.trim() });
      await load(); setAction(null); setAmount(''); setQuantity(''); setReason(''); setReference('');
      toast.success('Supplier account updated');
    } catch (error) { toast.error(error.response?.data?.error || 'Could not save supplier transaction'); }
    finally { setSaving(false); }
  };
  return <div className="animate-fade-in">
    <div className="page-header"><div><h1>Suppliers</h1><p className="text-muted">Each stock delivery belongs to its actual supplier. Track what you owe and refunds owed back to the shop.</p></div></div>
    <div className="card" style={{ padding: 20, marginBottom: 16 }}>
      <h3>Add supplier</h3>
      <form onSubmit={addSupplier} className="form-row">
        <div className="form-group"><label className="form-label" htmlFor="supplier-name">Name</label><input id="supplier-name" className="form-input" required maxLength={120} value={name} onChange={event => setName(event.target.value)} /></div>
        <div className="form-group"><label className="form-label" htmlFor="supplier-phone">Phone (optional)</label><input id="supplier-phone" className="form-input" maxLength={60} value={phone} onChange={event => setPhone(event.target.value)} /></div>
        <button type="submit" className="btn btn-primary" disabled={saving}>Add supplier</button>
      </form>
    </div>
    <div className="card" style={{ padding: 20, marginBottom: 16 }}>
      <h3>Supplier accounts</h3>
      {suppliers.length === 0 ? <p className="text-muted">Add the first supplier, then choose it while receiving stock.</p> :
        <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8, marginTop: 12 }}>{suppliers.map(row =>
          <button key={row._id} type="button" className={`btn ${selectedId === row._id ? 'btn-primary' : 'btn-secondary'}`} onClick={() => select(row._id)}>
            {row.name} · Owe {rupees(row.payable)}{row.refundDue > 0 ? ` · Refund due ${rupees(row.refundDue)}` : ''}
          </button>)}</div>}
    </div>
    {detail && <div className="card" style={{ padding: 20 }}>
      <h2>{detail.supplier.name}</h2>
      <p>Shop owes supplier: <strong>{rupees(detail.supplier.payable)}</strong> · Supplier owes shop: <strong>{rupees(detail.supplier.refundDue)}</strong></p>
      <p className="text-muted">These balances stay separate. Record the payment or refund when money actually changes hands.</p>
      <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', marginBottom: 16 }}>
        {detail.supplier.payable > 0 && <button className="btn btn-secondary" onClick={() => setAction({ type: 'payment' })}>Pay supplier</button>}
        {detail.supplier.refundDue > 0 && <button className="btn btn-secondary" onClick={() => setAction({ type: 'refund' })}>Record refund received</button>}
        {detail.supplier.payable > 0 && detail.supplier.refundDue > 0 && <button className="btn btn-secondary" onClick={() => setAction({ type: 'offset' })}>Apply refund credit to purchases</button>}
      </div>
      {action && <form onSubmit={submitAction} style={{ padding: 16, border: '1px solid var(--border-color)', borderRadius: 8, marginBottom: 20 }}>
        <h3>{action.type === 'payment' ? 'Pay supplier' : action.type === 'refund' ? 'Refund received from supplier' : action.type === 'offset' ? 'Apply refund credit' : `Return ${action.delivery.productName}`}</h3>
        {action.type === 'return' ? <>
          <p>From invoice {action.delivery.invoiceNo || 'not entered'} · Up to {Math.round((action.delivery.quantity - action.delivery.returnedQuantity) * 1000) / 1000} units, if still in stock.</p>
          <div className="form-group"><label className="form-label" htmlFor="supplier-return-qty">Quantity</label><input id="supplier-return-qty" className="form-input" type="number" min="0.001" step="0.001" max={Math.round((action.delivery.quantity - action.delivery.returnedQuantity) * 1000) / 1000} required value={quantity} onChange={event => setQuantity(event.target.value)} /></div>
          <div className="form-group"><label className="form-label" htmlFor="supplier-return-reason">Reason</label><input id="supplier-return-reason" className="form-input" required maxLength={500} value={reason} onChange={event => setReason(event.target.value)} /></div>
          <p className="text-muted">The return reduces what you owe this supplier first. Any extra becomes a refund due from them.</p>
        </> : <>
          <div className="form-group"><label className="form-label" htmlFor="supplier-amount">Amount (Rs.)</label><input id="supplier-amount" className="form-input" type="number" min="0.01" step="0.01" max={action.type === 'payment' ? detail.supplier.payable : action.type === 'offset' ? Math.min(detail.supplier.payable, detail.supplier.refundDue) : detail.supplier.refundDue} required value={amount} onChange={event => setAmount(event.target.value)} /></div>
          {action.type !== 'offset' && <><div className="form-group"><label className="form-label" htmlFor="supplier-method">Method</label><select id="supplier-method" className="form-select" value={method} onChange={event => setMethod(event.target.value)}><option value="cash">Cash</option><option value="bank_transfer">Bank transfer</option><option value="card">Card</option><option value="other">Other</option></select></div>
          <div className="form-group"><label className="form-label" htmlFor="supplier-reference">Reference (optional)</label><input id="supplier-reference" className="form-input" maxLength={100} value={reference} onChange={event => setReference(event.target.value)} /></div></>}
        </>}
        <div style={{ display: 'flex', gap: 8 }}><button className="btn btn-primary" disabled={saving}>Save</button><button type="button" className="btn btn-secondary" onClick={() => setAction(null)}>Cancel</button></div>
      </form>}
      <h3>Deliveries</h3>
      {detail.deliveries.length === 0 ? <p className="text-muted">No stock deliveries recorded yet.</p> : <ul>{detail.deliveries.map(row =>
        <li key={row._id} style={{ marginBottom: 10 }}>{dateTime(row.createdAt)} · {row.productName} · {row.quantity} at {rupees(row.unitCost)} · Invoice {row.invoiceNo || '—'} · Paid {rupees(row.paidAtReceipt)}
          {row.returnedQuantity > 0 && ` · Returned ${row.returnedQuantity}`}
          {row.returnedQuantity < row.quantity && <button type="button" className="btn btn-secondary btn-sm" style={{ marginLeft: 10 }} onClick={() => { setAction({ type: 'return', delivery: row }); setQuantity(''); setReason(''); }}>Return to supplier</button>}
        </li>)}</ul>}
      <h3>Account history</h3>
      {detail.ledger.length === 0 ? <p className="text-muted">No transactions yet.</p> : <ul>{detail.ledger.map(row =>
        <li key={row._id}>{dateTime(row.occurredAt)} · {row.type.replaceAll('_', ' ')} · {rupees(row.amount)} · Owed {rupees(row.payableBefore)} → {rupees(row.payableAfter)} · Refund due {rupees(row.refundDueBefore)} → {rupees(row.refundDueAfter)}{row.reference && ` · ${row.reference}`}{row.note && ` · ${row.note}`}</li>)}</ul>}
    </div>}
  </div>;
}

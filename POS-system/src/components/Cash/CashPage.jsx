import React from 'react';
import { toast } from 'react-toastify';
import { cashAPI } from '../../utils/api';

const today = () => new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Colombo' }).format(new Date());
const rupees = value => `Rs. ${Number(value || 0).toFixed(2)}`;

export default function CashPage() {
  const [date, setDate] = React.useState(today);
  const [data, setData] = React.useState(null);
  const [opening, setOpening] = React.useState('0');
  const [counted, setCounted] = React.useState('');
  const [note, setNote] = React.useState('');
  const [movementAmount, setMovementAmount] = React.useState('');
  const [movementReason, setMovementReason] = React.useState('');
  const [saving, setSaving] = React.useState(false);
  const load = async day => {
    const { data: result } = await cashAPI.getDay(day);
    setData(result);
    setOpening(String(result.closing?.openingCash ?? 0));
    setCounted(result.closing ? String(result.closing.countedCash) : '');
    setNote(result.closing?.note || '');
  };
  React.useEffect(() => { load(date).catch(error => toast.error(error.response?.data?.error || 'Could not load daily cash')); }, [date]);
  const save = async event => {
    event.preventDefault(); setSaving(true);
    try {
      await cashAPI.saveClosing({ date, openingCash: Number(opening), countedCash: Number(counted), note });
      await load(date); toast.success('Cash count saved');
    } catch (error) { toast.error(error.response?.data?.error || 'Could not save cash count'); }
    finally { setSaving(false); }
  };
  const addMovement = async event => {
    event.preventDefault(); setSaving(true);
    try {
      await cashAPI.addMovement({ amount: Number(movementAmount), reason: movementReason.trim() });
      setMovementAmount(''); setMovementReason(''); await load(date); toast.success('Cash movement recorded');
    } catch (error) { toast.error(error.response?.data?.error || 'Could not record cash movement'); }
    finally { setSaving(false); }
  };
  const breakdown = data?.breakdown;
  const expected = Number(opening || 0) + (breakdown?.netMovement || 0);
  return <div className="animate-fade-in">
    <div className="page-header"><div><h1>Daily cash count</h1><p className="text-muted">Count the physical cash in the shop at closing. No cash drawer device is needed.</p></div></div>
    <div className="card" style={{ padding: 20, marginBottom: 16 }}>
      <div className="form-group"><label className="form-label" htmlFor="cash-date">Shop day</label><input id="cash-date" className="form-input" type="date" value={date} onChange={event => setDate(event.target.value)} /></div>
      {breakdown && <div>
        <p>Cash sales and upfront credit payments: <strong>+ {rupees(breakdown.sales)}</strong></p>
        <p>Customer refunds and voids: <strong>− {rupees(breakdown.customerRefunds)}</strong></p>
        <p>Cash borrower repayments: <strong>+ {rupees(breakdown.borrowerRepayments)}</strong></p>
        <p>Cash paid to suppliers: <strong>− {rupees(breakdown.supplierPayments)}</strong></p>
        <p>Cash refunds received from suppliers: <strong>+ {rupees(breakdown.supplierRefunds)}</strong></p>
        <p>Other recorded cash movements: <strong>{rupees(breakdown.otherMovements)}</strong></p>
        <hr /><p>Net cash movement today: <strong>{rupees(breakdown.netMovement)}</strong></p>
      </div>}
      <form onSubmit={save}>
        <div className="form-row">
          <div className="form-group"><label className="form-label" htmlFor="opening-cash">Cash at start of day</label><input id="opening-cash" className="form-input" type="number" min="0" step="0.01" required value={opening} onChange={event => setOpening(event.target.value)} /></div>
          <div className="form-group"><label className="form-label" htmlFor="counted-cash">Cash physically counted</label><input id="counted-cash" className="form-input" type="number" min="0" step="0.01" required value={counted} onChange={event => setCounted(event.target.value)} /></div>
        </div>
        <p>Expected cash: <strong>{rupees(expected)}</strong></p>
        {counted !== '' && <p>Difference: <strong style={{ color: Math.abs(Number(counted) - expected) >= 0.01 ? 'var(--danger)' : 'var(--success)' }}>{rupees(Number(counted) - expected)}</strong></p>}
        <div className="form-group"><label className="form-label" htmlFor="cash-note">Closing note (optional)</label><input id="cash-note" className="form-input" maxLength={500} value={note} onChange={event => setNote(event.target.value)} /></div>
        <button className="btn btn-primary" disabled={saving}>{data?.closing ? 'Update count' : 'Save cash count'}</button>
      </form>
      {data?.closing && <p className="text-muted" style={{ marginTop: 12 }}>Last saved difference: {rupees(data.closing.differenceAtCount)}. Earlier counts are retained when you update this one.</p>}
    </div>
    <div className="card" style={{ padding: 20 }}>
      <h3>Other cash in or out</h3>
      <p className="text-muted">Record money taken from the shop, expenses paid in cash, or cash added to the shop. Use a negative amount for cash out. Movements are recorded on today's date.</p>
      <form onSubmit={addMovement} className="form-row">
        <div className="form-group"><label className="form-label" htmlFor="cash-movement">Signed amount (Rs.)</label><input id="cash-movement" className="form-input" type="number" step="0.01" required value={movementAmount} onChange={event => setMovementAmount(event.target.value)} /></div>
        <div className="form-group"><label className="form-label" htmlFor="cash-reason">Reason</label><input id="cash-reason" className="form-input" required maxLength={500} value={movementReason} onChange={event => setMovementReason(event.target.value)} /></div>
        <button className="btn btn-secondary" disabled={saving || date !== today()}>Record movement</button>
      </form>
      {data?.movements?.length > 0 && <ul>{data.movements.map(row => <li key={row._id}>{new Date(row.occurredAt).toLocaleString('en-LK', { timeZone: 'Asia/Colombo' })} · {rupees(row.amount)} · {row.reason}</li>)}</ul>}
    </div>
  </div>;
}

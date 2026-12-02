import React from 'react';
import { FiEye, FiEyeOff } from 'react-icons/fi';
import api from '../utils/api';

function PasswordField({ label, ...props }) {
  const [visible, setVisible] = React.useState(false);
  const id = React.useId();
  const action = (visible ? 'Hide ' : 'Show ') + (props.autoComplete === 'new-password' && label === 'Confirm password' ? 'confirmation password' : 'password');
  return <div className="form-group">
    <label htmlFor={id}>{label}</label>
    <div style={{ position: 'relative' }}>
      <input {...props} id={id} className="form-input" style={{ paddingRight: 46 }} type={visible ? 'text' : 'password'} />
      <button type="button" className="btn btn-icon btn-ghost" aria-label={action} title={action}
        aria-controls={id} style={{ position: 'absolute', right: 4, top: '50%', transform: 'translateY(-50%)' }}
        onClick={() => setVisible(value => !value)}>
        {visible ? <FiEyeOff /> : <FiEye />}
      </button>
    </div>
  </div>;
}

export default function AdminAccess({ children, onSignIn }) {
  const [view, setView] = React.useState('loading');
  const [username, setUsername] = React.useState('');
  const [password, setPassword] = React.useState('');
  const [confirmation, setConfirmation] = React.useState('');
  const [error, setError] = React.useState('');
  const [busy, setBusy] = React.useState(false);
  const [expires, setExpires] = React.useState(0);

  function lock() {
    sessionStorage.removeItem('pos.admin.token');
    sessionStorage.removeItem('pos.admin.expires');
    setPassword('');
    setConfirmation('');
    setExpires(0);
    setView('login');
  }
  async function refresh() {
    setError('');
    try {
      const { data } = await api.get('/auth/status');
      if (data.signedIn) {
        setExpires(Number(sessionStorage.getItem('pos.admin.expires')));
        setView('open');
      } else {
        lock();
        setView(data.setup ? 'setup' : 'login');
      }
    } catch {
      setView('offline');
      setError('Could not reach the POS server.');
    }
  }
  React.useEffect(() => {
    refresh();
    window.addEventListener('pos-session-ended', lock);
    return () => window.removeEventListener('pos-session-ended', lock);
  }, []);
  React.useEffect(() => {
    if (view !== 'open') return;
    const timer = setTimeout(lock, Math.max(0, expires - Date.now()));
    return () => clearTimeout(timer);
  }, [view, expires]);

  async function submit(event) {
    event.preventDefault();
    if (busy) return;
    setError('');
    if (view === 'setup' && password !== confirmation) {
      setError('The passwords must match.');
      return;
    }
    setBusy(true);
    try {
      const { data } = await api.post('/auth/' + view, { username, password });
      sessionStorage.setItem('pos.admin.token', data.token);
      sessionStorage.setItem('pos.admin.expires', String(data.expires));
      setExpires(data.expires);
      setPassword('');
      setConfirmation('');
      onSignIn();
      setView('open');
    } catch (err) {
      if (err.response?.status === 409) await refresh();
      setError(err.response?.data?.error || 'Could not sign in. Check the POS server.');
    } finally { setBusy(false); }
  }

  async function logout() {
    try { await api.post('/auth/logout'); }
    finally { lock(); }
  }
  if (view === 'open') return children(logout);
  const setup = view === 'setup';
  return <main style={{ height: '100%', overflow: 'auto', display: 'grid', placeItems: 'center', padding: 20 }}>
    <section className="card" style={{ width: 'min(100%, 390px)', padding: 28 }}>
      <h1 style={{ marginBottom: 18 }}>{setup ? 'Create administrator' : 'Admin sign in'}</h1>
      {error && <p role="alert" className="text-danger">{error}</p>}
      {view === 'loading' ? <p>Connecting to POS…</p> : view === 'offline'
        ? <button className="btn btn-secondary" onClick={refresh}>Retry connection</button>
        : <form onSubmit={submit}>
          <label className="form-group">Username
            <input className="form-input" autoComplete="username" autoFocus required maxLength={80} value={username} onChange={e => setUsername(e.target.value)} />
          </label>
          <PasswordField key={view} label={setup ? 'Password (12 or more characters)' : 'Password'}
            autoComplete={setup ? 'new-password' : 'current-password'} required minLength={setup ? 12 : 1}
            maxLength={256} value={password} onChange={e => setPassword(e.target.value)} />
          {setup && <PasswordField label="Confirm password" autoComplete="new-password" required
            maxLength={256} value={confirmation} onChange={e => setConfirmation(e.target.value)} />}
          <button className="btn btn-primary" disabled={busy}>{busy ? 'Please wait…' : setup ? 'Create admin account' : 'Sign in'}</button>
        </form>}
    </section>
  </main>;
}


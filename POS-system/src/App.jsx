import AdminAccess from './components/AdminAccess';
import React from 'react';
import { Routes, Route, Navigate, useLocation, useNavigate } from 'react-router-dom';
import { ToastContainer } from 'react-toastify';
import SpiderButton from './components/originkit/ui/spider-button';
import Sidebar from './components/Layout/Sidebar';
import Topbar from './components/Layout/Topbar';
import ReportsPage from './components/Reports/ReportsPage';
import SalesPage from './components/Sales/SalesPage';
import InventoryPage from './components/Inventory/InventoryPage';
import InvoicesPage from './components/Invoices/InvoicesPage';
import LoansPage from './components/Loans/LoansPage';
import SettingsPage from './components/Settings/SettingsPage';
import SuppliersPage from './components/Suppliers/SuppliersPage';
import CashPage from './components/Cash/CashPage';

const pageTitles = {
  '/dashboard': 'Dashboard',
  '/sales': 'Sales Terminal',
  '/inventory': 'Inventory Management',
  '/invoices': 'Invoices',
  '/loans': 'Borrowers & Credit Management',
  '/settings': 'Settings',
  '/suppliers': 'Suppliers',
  '/cash': 'Daily Cash Count'
};

export default function App() {
  const { pathname } = useLocation();
  const navigate = useNavigate();
  const [theme, setTheme] = React.useState(() => {
    try {
      return localStorage.getItem('pos-theme') === 'dark' ? 'dark' : 'light';
    } catch {
      return 'light';
    }
  });

  React.useLayoutEffect(() => {
    document.documentElement.dataset.theme = theme;
  }, [theme]);

  function changeTheme(value) {
    setTheme(value);
    try {
      localStorage.setItem('pos-theme', value);
    } catch {
      // The selection still applies when device storage is unavailable.
    }
  }

  const title = pageTitles[pathname] || 'Dashboard';

  return (
    <AdminAccess onSignIn={() => navigate('/', { replace: true })}>{logout => pathname === '/' ? (
      <main style={{ height: '100dvh', background: '#000' }}>
        <SpiderButton label="Abeywickrama Super Mart" onClick={() => navigate('/dashboard', { replace: true })} />
      </main>
    ) : <>
      <div className="app-layout">
        <Sidebar />
        <div className="main-content">
          <Topbar title={title} />
          <div className="page-content">
            <Routes>
              <Route path="/dashboard" element={<ReportsPage theme={theme} />} />
              <Route path="/sales" element={<SalesPage />} />
              <Route path="/inventory" element={<InventoryPage />} />
              <Route path="/invoices" element={<InvoicesPage />} />
              <Route path="/loans" element={<LoansPage />} />
              <Route path="/settings" element={<SettingsPage onLogout={logout} theme={theme} onThemeChange={changeTheme} />} />
              <Route path="/suppliers" element={<SuppliersPage />} />
              <Route path="/cash" element={<CashPage />} />
              <Route path="*" element={<Navigate to="/" replace />} />
            </Routes>
          </div>
        </div>
      </div>
      <ToastContainer
        position="top-right"
        autoClose={3000}
        hideProgressBar={false}
        newestOnTop
        closeOnClick
        pauseOnHover
        theme={theme}
      />
    </>}</AdminAccess>
  );
}

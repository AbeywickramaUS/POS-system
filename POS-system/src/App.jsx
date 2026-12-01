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

const pageTitles = {
  '/dashboard': 'Dashboard',
  '/sales': 'Sales Terminal',
  '/inventory': 'Inventory Management',
  '/invoices': 'Invoices',
  '/loans': 'Borrowers & Credit Management',
  '/settings': 'Settings'
};

export default function App() {
  const { pathname } = useLocation();
  const navigate = useNavigate();
  const title = pageTitles[pathname] || 'Dashboard';

  if (pathname === '/') {
    return (
      <main style={{ height: '100dvh', background: '#000' }}>
        <SpiderButton label="Open POS" onClick={() => navigate('/dashboard')} />
      </main>
    );
  }
  return (
    <>
      <div className="app-layout">
        <Sidebar />
        <div className="main-content">
          <Topbar title={title} />
          <div className="page-content">
            <Routes>
              <Route path="/dashboard" element={<ReportsPage />} />
              <Route path="/sales" element={<SalesPage />} />
              <Route path="/inventory" element={<InventoryPage />} />
              <Route path="/invoices" element={<InvoicesPage />} />
              <Route path="/loans" element={<LoansPage />} />
              <Route path="/settings" element={<SettingsPage />} />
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
        theme="light"
      />
    </>
  );
}

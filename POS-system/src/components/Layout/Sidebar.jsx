import React from 'react';
import { NavLink, useNavigate } from 'react-router-dom';
import { FiGrid, FiShoppingCart, FiPackage, FiSettings, FiAlertTriangle, FiFileText, FiUsers, FiTruck, FiDollarSign } from 'react-icons/fi';
import { toast } from 'react-toastify';
import { productsAPI } from '../../utils/api';

export default function Sidebar() {
  const navigate = useNavigate();
  const [lowStockCount, setLowStockCount] = React.useState(0);

  React.useEffect(() => {
    let cancelled = false;
    let timer;
    let previous = new Set();

    async function checkStock() {
      try {
        const ids = new Set();
        const newNames = [];
        let page = 1;
        let pages;
        do {
          const { data } = await productsAPI.getAll({ lowStock: true, page, limit: 100 });
          if (cancelled) return;
          for (const item of data.products) {
            if (!previous.has(item._id) && !ids.has(item._id)) newNames.push(item.name);
            ids.add(item._id);
          }
          pages = data.totalPages;
          page++;
        } while (page <= pages);
        previous = ids;
        setLowStockCount(ids.size);
        if (newNames.length) {
          const message = newNames.slice(0, 3).join(', ') +
            (newNames.length > 3 ? ' and ' + (newNames.length - 3) + ' more' : '');
          toast.error(<div>
            <strong>Low stock</strong>
            <p>{message}</p>
            <button type="button" className="btn btn-secondary btn-sm"
              onClick={() => navigate('/inventory?lowStock=true')}>View low-stock items</button>
          </div>, { autoClose: 8000 });
        }
      } catch {
        // Keep the last successful stock snapshot until the next check.
      } finally {
        if (!cancelled) timer = setTimeout(checkStock, 30000);
      }
    }
    checkStock();
    return () => { cancelled = true; clearTimeout(timer); };
  }, []);

  const navItems = [
    { path: '/dashboard', label: 'Dashboard', icon: <FiGrid /> },
    { path: '/sales', label: 'Sales Terminal', icon: <FiShoppingCart /> },
    { path: '/inventory', label: 'Inventory', icon: <FiPackage />, badge: lowStockCount > 0 ? lowStockCount : null },
    { path: '/invoices', label: 'Invoices', icon: <FiFileText /> },
    { path: '/loans', label: 'Credit / Borrowers', icon: <FiUsers /> },
    { path: '/suppliers', label: 'Suppliers', icon: <FiTruck /> },
    { path: '/cash', label: 'Daily Cash', icon: <FiDollarSign /> },
    { path: '/settings', label: 'Settings', icon: <FiSettings /> }
  ];

  return (
    <aside className="sidebar">
      <div className="sidebar-header">
        <div className="sidebar-logo">
          <img src="/logo.png" alt="Abeywickrama Super Mart" className="sidebar-logo-img" />
          <div className="sidebar-logo-text">
            <h1>Abeywickrama</h1>
            <span>Super Mart POS</span>
          </div>
        </div>
      </div>

      <nav className="sidebar-nav">
        {navItems.map((item) => (
          <NavLink
            key={item.path}
            to={item.path}
            className={({ isActive }) =>
              `sidebar-nav-item ${isActive ? 'active' : ''}`
            }
            end
          >
            <span className="icon">{item.icon}</span>
            {item.label}
            {item.badge && (
              <span className="sidebar-badge">{item.badge}</span>
            )}
          </NavLink>
        ))}
      </nav>

      <div className="sidebar-footer">
        <p>Abeywickrama Super Mart</p>
        <p>POS System v1.0.0</p>
      </div>
    </aside>
  );
}

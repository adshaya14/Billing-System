import React from 'react';
import {
  BarcodeIcon,
  BoxIcon,
  CartIcon,
  ChartIcon,
  ClipboardIcon,
  LayersIcon,
  LogoutIcon,
  ReceiptIcon,
  RotateCcwIcon,
  SettingsIcon,
  ShieldIcon,
  TagIcon,
  UsersIcon,
  WifiOffIcon,
} from './Icons';

export default function Sidebar({
  activePage,
  onNavigate,
  userProfile,
  shopName,
  isOnline,
  lowStockCount,
  onLogout,
}) {
  const isAdmin = userProfile?.role === 'admin';

  // Exact navigation order from spec; Cashier sees only Billing, Returns, Bills
  const navItems = [
    { id: 'billing', label: 'Billing', icon: <CartIcon size={20} />, show: true },
    { id: 'returns', label: 'Returns', icon: <RotateCcwIcon size={20} />, show: true },
    { id: 'products', label: 'Products', icon: <BoxIcon size={20} />, show: isAdmin },
    {
      id: 'stock',
      label: 'Stock In',
      icon: <LayersIcon size={20} />,
      badge: lowStockCount > 0 ? lowStockCount : null,
      show: isAdmin,
    },
    { id: 'labels', label: 'Barcode Labels', icon: <BarcodeIcon size={20} />, show: isAdmin },
    { id: 'bills', label: 'Bills', icon: <ReceiptIcon size={20} />, show: true },
    { id: 'customers', label: 'Customers', icon: <UsersIcon size={20} />, show: isAdmin },
    { id: 'reports', label: 'Reports', icon: <ChartIcon size={20} />, show: isAdmin },
    { id: 'users', label: 'Users', icon: <ShieldIcon size={20} />, show: isAdmin },
    { id: 'audit', label: 'Audit Log', icon: <ClipboardIcon size={20} />, show: isAdmin },
    { id: 'settings', label: 'Settings', icon: <SettingsIcon size={20} />, show: isAdmin },
  ].filter((item) => item.show);

  const initials = (userProfile?.name || 'Staff').slice(0, 1).toUpperCase();

  return (
    <aside className="sidebar no-print">
      <div className="sidebar-brand">
        <div className="sidebar-logo">
          <TagIcon size={22} />
        </div>
        <div>
          <div className="sidebar-shop-name">{shopName || 'StepStyle POS'}</div>
          <div className="sidebar-shop-sub">Footwear & Accessories</div>
        </div>
      </div>

      {!isOnline && (
        <div
          className="badge badge-warning"
          style={{ marginBottom: 12, justifyContent: 'center', padding: '8px 10px' }}
          role="status"
        >
          <WifiOffIcon size={16} />
          <span>Offline — Cart Saved Locally</span>
        </div>
      )}

      <nav className="sidebar-nav" aria-label="Main Navigation">
        {navItems.map((item) => (
          <button
            key={item.id}
            type="button"
            className={`nav-item ${activePage === item.id ? 'active' : ''}`}
            onClick={() => onNavigate(item.id)}
          >
            {item.icon}
            <span style={{ flex: 1 }}>{item.label}</span>
            {item.badge != null && (
              <span
                className="badge badge-warning"
                style={{ fontSize: '0.75rem', padding: '2px 8px' }}
              >
                {item.badge}
              </span>
            )}
          </button>
        ))}
      </nav>

      <div className="sidebar-footer">
        <div className="user-card">
          <div className="user-avatar">{initials}</div>
          <div style={{ minWidth: 0 }}>
            <div className="user-name" style={{ overflow: 'hidden', textOverflow: 'ellipsis' }}>
              {userProfile?.name || (userProfile?.role === 'admin' ? 'Shop Owner' : 'Billing Counter')}
            </div>
            <div className="user-role">
              {userProfile?.role === 'admin' ? 'Owner / Admin' : 'Cashier'}
            </div>
          </div>
        </div>
        <button type="button" className="btn btn-outline" onClick={onLogout}>
          <LogoutIcon size={18} />
          <span>Logout</span>
        </button>
      </div>
    </aside>
  );
}

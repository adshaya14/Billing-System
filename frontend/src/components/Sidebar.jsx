import React, { useState } from 'react';
import {
  BarcodeIcon,
  BoxIcon,
  CartIcon,
  ChartIcon,
  ClipboardIcon,
  CloseIcon,
  LayersIcon,
  LogoutIcon,
  MenuIcon,
  MoreIcon,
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
  const [drawerOpen, setDrawerOpen] = useState(false);
  const isAdmin = userProfile?.role === 'admin';

  // Exact navigation order; Cashier sees only Billing, Returns, Bills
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
  const shortShopName = (shopName || 'StepStyle').split(' ')[0] || 'StepStyle';
  const isMoreActive = isAdmin && !['billing', 'returns', 'bills'].includes(activePage);

  function handleMobileNav(pageId) {
    onNavigate(pageId);
    setDrawerOpen(false);
  }

  return (
    <>
      {/* Desktop Sidebar (unchanged above 768px) */}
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

      {/* Mobile Sticky Top Bar (below 768px) */}
      <header className="mobile-topbar no-print">
        <div className="mobile-topbar-brand">
          <div className="sidebar-logo" style={{ width: 34, height: 34, borderRadius: 8 }}>
            <TagIcon size={18} />
          </div>
          <span className="mobile-topbar-name">{shortShopName}</span>
          {!isOnline && (
            <span className="badge badge-warning" style={{ padding: '2px 8px', fontSize: '0.72rem' }}>
              <WifiOffIcon size={12} /> Offline
            </span>
          )}
        </div>
        <button
          type="button"
          className="mobile-menu-btn"
          aria-label="Open menu"
          aria-expanded={drawerOpen}
          onClick={() => setDrawerOpen(true)}
        >
          <MenuIcon size={22} />
        </button>
      </header>

      {/* Mobile Slide-In Drawer */}
      {drawerOpen && (
        <div
          className="mobile-drawer-backdrop no-print"
          role="presentation"
          onClick={() => setDrawerOpen(false)}
        >
          <nav
            className="mobile-drawer"
            aria-label="Mobile Navigation"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="mobile-drawer-header">
              <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
                <div className="sidebar-logo" style={{ width: 36, height: 36 }}>
                  <TagIcon size={18} />
                </div>
                <div>
                  <div className="sidebar-shop-name" style={{ fontSize: '0.98rem' }}>
                    {shopName || 'StepStyle POS'}
                  </div>
                  <div className="sidebar-shop-sub">Footwear & Accessories</div>
                </div>
              </div>
              <button
                type="button"
                className="mobile-menu-btn"
                aria-label="Close menu"
                onClick={() => setDrawerOpen(false)}
              >
                <CloseIcon size={20} />
              </button>
            </div>

            <div className="mobile-drawer-links">
              {navItems.map((item) => (
                <button
                  key={item.id}
                  type="button"
                  className={`nav-item ${activePage === item.id ? 'active' : ''}`}
                  onClick={() => handleMobileNav(item.id)}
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
            </div>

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
              <button
                type="button"
                className="btn btn-outline"
                onClick={() => {
                  setDrawerOpen(false);
                  onLogout();
                }}
              >
                <LogoutIcon size={18} />
                <span>Logout</span>
              </button>
            </div>
          </nav>
        </div>
      )}

      {/* Mobile Fixed Bottom Navigation Bar */}
      <nav
        className={`mobile-bottom-nav no-print ${isAdmin ? 'cols-4' : 'cols-3'}`}
        aria-label="Quick Navigation"
      >
        <button
          type="button"
          className={`bottom-nav-item ${activePage === 'billing' ? 'active' : ''}`}
          onClick={() => handleMobileNav('billing')}
        >
          <CartIcon size={20} />
          <span>Billing</span>
        </button>
        <button
          type="button"
          className={`bottom-nav-item ${activePage === 'returns' ? 'active' : ''}`}
          onClick={() => handleMobileNav('returns')}
        >
          <RotateCcwIcon size={20} />
          <span>Returns</span>
        </button>
        <button
          type="button"
          className={`bottom-nav-item ${activePage === 'bills' ? 'active' : ''}`}
          onClick={() => handleMobileNav('bills')}
        >
          <ReceiptIcon size={20} />
          <span>Bills</span>
        </button>
        {isAdmin && (
          <button
            type="button"
            className={`bottom-nav-item ${isMoreActive || drawerOpen ? 'active' : ''}`}
            onClick={() => setDrawerOpen(true)}
          >
            <MoreIcon size={20} />
            <span>More</span>
          </button>
        )}
      </nav>
    </>
  );
}

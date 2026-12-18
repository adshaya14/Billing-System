import React, { useEffect, useMemo, useState } from 'react';
import { changeMyPassword } from '../firebase';
import { BRAND } from '../config/brand';
import {
  AlertIcon,
  BarcodeIcon,
  BoxIcon,
  CartIcon,
  ChartIcon,
  CheckCircleIcon,
  ClipboardIcon,
  CloseIcon,
  HomeIcon,
  KeyIcon,
  LayersIcon,
  LogoutIcon,
  MenuIcon,
  MoonIcon,
  MoreIcon,
  PanelLeftCloseIcon,
  PanelLeftOpenIcon,
  ReceiptIcon,
  RotateCcwIcon,
  SettingsIcon,
  ShieldIcon,
  SunIcon,
  TrendingUpIcon,
  UsersIcon,
  WifiOffIcon,
} from './Icons';

const COLLAPSE_STORAGE_KEY = 'kanaku_pos_sidebar_collapsed_v1';

function formatRoleLabel(role) {
  if (role === 'admin') return 'Owner / Admin';
  if (role === 'manager') return 'Manager';
  return 'Cashier';
}

export default function Sidebar({
  activePage,
  onNavigate,
  userProfile,
  shopName,
  isOnline,
  lowStockCount,
  onLogout,
  theme = 'light',
  onToggleTheme,
  pwModalTrigger = 0,
}) {
  const [drawerOpen, setDrawerOpen] = useState(false);
  const [collapsed, setCollapsed] = useState(() => {
    try {
      return localStorage.getItem(COLLAPSE_STORAGE_KEY) === 'true';
    } catch {
      return false;
    }
  });
  const [pwModalOpen, setPwModalOpen] = useState(false);
  const [currentPassword, setCurrentPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [pwSaving, setPwSaving] = useState(false);
  const [pwError, setPwError] = useState('');
  const [pwSuccess, setPwSuccess] = useState('');

  useEffect(() => {
    try {
      localStorage.setItem(COLLAPSE_STORAGE_KEY, String(collapsed));
    } catch {
      // ignore
    }
  }, [collapsed]);

  useEffect(() => {
    if (pwModalTrigger > 0) {
      setCurrentPassword('');
      setNewPassword('');
      setConfirmPassword('');
      setPwError('');
      setPwSuccess('');
      setDrawerOpen(false);
      setPwModalOpen(true);
    }
  }, [pwModalTrigger]);

  const role = userProfile?.role || 'cashier';
  const isAdmin = role === 'admin';
  const canManageInventory = role === 'admin' || role === 'manager';

  const navGroups = useMemo(
    () =>
      [
        {
          group: 'Sales',
          items: [
            { id: 'billing', label: 'Billing', icon: <CartIcon size={20} />, show: true },
            { id: 'returns', label: 'Returns', icon: <RotateCcwIcon size={20} />, show: true },
            { id: 'bills', label: 'Bills', icon: <ReceiptIcon size={20} />, show: true },
          ],
        },
        {
          group: 'Catalog',
          items: [
            { id: 'products', label: 'Products', icon: <BoxIcon size={20} />, show: canManageInventory },
            { id: 'labels', label: 'Barcode Labels', icon: <BarcodeIcon size={20} />, show: canManageInventory },
            {
              id: 'stock',
              label: 'Stock In',
              icon: <LayersIcon size={20} />,
              badge: lowStockCount > 0 ? lowStockCount : null,
              show: canManageInventory,
            },
          ],
        },
        {
          group: 'People',
          items: [
            { id: 'customers', label: 'Customers', icon: <UsersIcon size={20} />, show: canManageInventory },
          ],
        },
        {
          group: 'Insights',
          items: [
            { id: 'dashboard', label: 'Dashboard', icon: <TrendingUpIcon size={20} />, show: canManageInventory },
            { id: 'reports', label: 'Reports', icon: <ChartIcon size={20} />, show: canManageInventory },
          ],
        },
        {
          group: 'Admin',
          items: [
            { id: 'users', label: 'Users', icon: <ShieldIcon size={20} />, show: isAdmin },
            { id: 'audit', label: 'Audit Log', icon: <ClipboardIcon size={20} />, show: isAdmin },
            { id: 'settings', label: 'Settings', icon: <SettingsIcon size={20} />, show: isAdmin },
          ],
        },
      ]
        .map((grp) => ({ ...grp, items: grp.items.filter((i) => i.show) }))
        .filter((grp) => grp.items.length > 0),
    [canManageInventory, isAdmin, lowStockCount]
  );

  const initials = (userProfile?.name || 'Staff').slice(0, 1).toUpperCase();
  const displayShopName = (shopName || '').trim() || BRAND.defaultShopName;
  const isMoreActive = canManageInventory && !['dashboard', 'billing', 'bills'].includes(activePage);
  const roleLabel = formatRoleLabel(role);

  function openChangePassword() {
    setCurrentPassword('');
    setNewPassword('');
    setConfirmPassword('');
    setPwError('');
    setPwSuccess('');
    setDrawerOpen(false);
    setPwModalOpen(true);
  }

  async function handleChangePasswordSubmit(e) {
    e.preventDefault();
    setPwError('');
    setPwSuccess('');
    if (!currentPassword) {
      setPwError('Enter your current password.');
      return;
    }
    if (newPassword.length < 6) {
      setPwError('New password must be at least 6 characters.');
      return;
    }
    if (newPassword !== confirmPassword) {
      setPwError('New password and confirmation do not match.');
      return;
    }
    setPwSaving(true);
    try {
      await changeMyPassword(currentPassword, newPassword);
      setPwSuccess('Password updated successfully.');
      setCurrentPassword('');
      setNewPassword('');
      setConfirmPassword('');
    } catch (err) {
      setPwError(err?.message || 'Could not change password.');
    } finally {
      setPwSaving(false);
    }
  }

  function handleMobileNav(pageId) {
    onNavigate(pageId);
    setDrawerOpen(false);
  }

  return (
    <>
      {/* Desktop Collapsible Grouped Sidebar */}
      <aside className={`sidebar no-print ${collapsed ? 'is-collapsed' : ''}`}>
        <div className="sidebar-brand">
          {!collapsed ? (
            <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
              <div className="sidebar-logo-pill" style={{ flex: 1 }}>
                <img
                  src={BRAND.logos.en}
                  alt={BRAND.name}
                  className="sidebar-logo-img"
                />
              </div>
              <button
                type="button"
                className="sidebar-collapse-btn"
                title="Collapse sidebar"
                aria-label="Collapse sidebar"
                onClick={() => setCollapsed(true)}
              >
                <PanelLeftCloseIcon size={17} />
              </button>
            </div>
          ) : (
            <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 8 }}>
              <div className="sidebar-logo" title={BRAND.name}>
                <img
                  src={BRAND.logos.icon}
                  alt={BRAND.name}
                  style={{ width: 28, height: 28, objectFit: 'contain' }}
                />
              </div>
              <button
                type="button"
                className="sidebar-collapse-btn"
                title="Expand sidebar"
                aria-label="Expand sidebar"
                onClick={() => setCollapsed(false)}
              >
                <PanelLeftOpenIcon size={17} />
              </button>
            </div>
          )}

          {!collapsed && (
            <div style={{ padding: '0 4px' }}>
              <div className="sidebar-shop-name">{displayShopName}</div>
              <div className="sidebar-shop-sub">{BRAND.tagline}</div>
            </div>
          )}
        </div>

        {!isOnline && (
          <div
            className="badge badge-warning"
            style={{ marginBottom: 12, justifyContent: 'center', padding: collapsed ? '6px' : '8px 10px' }}
            role="status"
            title="Offline — Cart Saved Locally"
          >
            <WifiOffIcon size={16} />
            {!collapsed && <span>Offline — Cart Saved</span>}
          </div>
        )}

        <nav className="sidebar-nav" aria-label="Main Navigation">
          {navGroups.map((grp) => (
            <div key={grp.group} className="sidebar-group">
              {!collapsed && <div className="sidebar-group-label">{grp.group}</div>}
              {grp.items.map((item) => (
                <button
                  key={item.id}
                  type="button"
                  title={collapsed ? item.label : undefined}
                  className={`nav-item ${activePage === item.id ? 'active' : ''}`}
                  onClick={() => onNavigate(item.id)}
                >
                  {item.icon}
                  {!collapsed && <span style={{ flex: 1 }}>{item.label}</span>}
                  {!collapsed && item.badge != null && (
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
          ))}
        </nav>

        <div className="sidebar-footer">
          <div className="user-card" title={collapsed ? `${userProfile?.name || 'Staff'} (${roleLabel})` : undefined}>
            <div className="user-avatar">{initials}</div>
            {!collapsed && (
              <div style={{ minWidth: 0 }}>
                <div className="user-name" style={{ overflow: 'hidden', textOverflow: 'ellipsis' }}>
                  {userProfile?.name || (userProfile?.role === 'admin' ? 'Shop Owner' : 'Billing Counter')}
                </div>
                <div className="user-role">{roleLabel}</div>
              </div>
            )}
          </div>
          {!collapsed && (
            <button
              type="button"
              className="btn btn-sm btn-ghost"
              style={{ justifyContent: 'flex-start', minHeight: 36, fontSize: '0.84rem' }}
              onClick={openChangePassword}
            >
              <KeyIcon size={15} />
              <span>Change my password</span>
            </button>
          )}
          <button
            type="button"
            className="btn btn-outline"
            title={collapsed ? 'Logout' : undefined}
            onClick={onLogout}
            style={collapsed ? { padding: 0, justifyContent: 'center' } : undefined}
          >
            <LogoutIcon size={18} />
            {!collapsed && <span>Logout</span>}
          </button>
          {!collapsed && <div className="brand-copyright">{BRAND.copyright}</div>}
        </div>
      </aside>

      {/* Mobile Sticky Top Bar (below 768px) */}
      <header className="mobile-topbar no-print">
        <div className="mobile-topbar-brand">
          <div className="sidebar-logo" style={{ width: 30, height: 30, borderRadius: 7, padding: 3 }}>
            <img
              src={BRAND.logos.icon}
              alt={BRAND.name}
              style={{ width: '100%', height: '100%', objectFit: 'contain' }}
            />
          </div>
          <span className="mobile-topbar-name">{BRAND.name}</span>
          {!isOnline && (
            <span className="badge badge-warning" style={{ padding: '2px 8px', fontSize: '0.72rem' }}>
              <WifiOffIcon size={12} /> Offline
            </span>
          )}
        </div>
        <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
          <button
            type="button"
            className="mobile-menu-btn"
            style={{ width: 36, height: 36 }}
            aria-label={theme === 'dark' ? 'Switch to light theme' : 'Switch to dark theme'}
            onClick={onToggleTheme}
          >
            {theme === 'dark' ? <SunIcon size={18} /> : <MoonIcon size={18} />}
          </button>
          <button
            type="button"
            className="mobile-menu-btn"
            aria-label="Open menu"
            aria-expanded={drawerOpen}
            onClick={() => setDrawerOpen(true)}
          >
            <MenuIcon size={22} />
          </button>
        </div>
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
              <div style={{ display: 'flex', flexDirection: 'column', gap: 6, flex: 1, minWidth: 0 }}>
                <div className="sidebar-logo-pill" style={{ padding: '6px 10px' }}>
                  <img
                    src={BRAND.logos.en}
                    alt={BRAND.name}
                    style={{ width: '100%', maxWidth: 165, height: 'auto', display: 'block' }}
                  />
                </div>
                <div className="sidebar-shop-name" style={{ fontSize: '0.88rem', paddingLeft: 2 }}>
                  {displayShopName}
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
              {navGroups.map((grp) => (
                <div key={grp.group} className="sidebar-group">
                  <div className="sidebar-group-label">{grp.group}</div>
                  {grp.items.map((item) => (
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
              ))}
            </div>

            <div className="sidebar-footer">
              <div className="user-card">
                <div className="user-avatar">{initials}</div>
                <div style={{ minWidth: 0 }}>
                  <div className="user-name" style={{ overflow: 'hidden', textOverflow: 'ellipsis' }}>
                    {userProfile?.name || (userProfile?.role === 'admin' ? 'Shop Owner' : 'Billing Counter')}
                  </div>
                  <div className="user-role">{roleLabel}</div>
                </div>
              </div>
              <button
                type="button"
                className="btn btn-sm btn-ghost"
                style={{ justifyContent: 'flex-start', minHeight: 38, fontSize: '0.86rem' }}
                onClick={openChangePassword}
              >
                <KeyIcon size={16} />
                <span>Change my password</span>
              </button>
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
              <div className="brand-copyright">{BRAND.copyright}</div>
            </div>
          </nav>
        </div>
      )}

      {/* Mobile Fixed Bottom Navigation Bar */}
      <nav
        className={`mobile-bottom-nav no-print ${canManageInventory ? 'cols-4' : 'cols-3'}`}
        aria-label="Quick Navigation"
      >
        {canManageInventory ? (
          <>
            <button
              type="button"
              className={`bottom-nav-item ${activePage === 'dashboard' ? 'active' : ''}`}
              onClick={() => handleMobileNav('dashboard')}
            >
              <HomeIcon size={20} />
              <span>Home</span>
            </button>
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
              className={`bottom-nav-item ${activePage === 'bills' ? 'active' : ''}`}
              onClick={() => handleMobileNav('bills')}
            >
              <ReceiptIcon size={20} />
              <span>Bills</span>
            </button>
            <button
              type="button"
              className={`bottom-nav-item ${isMoreActive || drawerOpen ? 'active' : ''}`}
              onClick={() => setDrawerOpen(true)}
            >
              <MoreIcon size={20} />
              <span>More</span>
            </button>
          </>
        ) : (
          <>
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
          </>
        )}
      </nav>

      {/* Change My Password Modal */}
      {pwModalOpen && (
        <div
          className="modal-backdrop no-print"
          role="dialog"
          aria-modal="true"
          aria-label="Change my password"
          onClick={() => setPwModalOpen(false)}
        >
          <div className="modal-card" style={{ maxWidth: 440 }} onClick={(e) => e.stopPropagation()}>
            <div className="modal-header">
              <h2 className="modal-title">Change My Password</h2>
              <button
                type="button"
                className="btn btn-sm btn-outline"
                onClick={() => setPwModalOpen(false)}
              >
                Close
              </button>
            </div>

            {pwError && (
              <div className="alert-banner alert-error" role="alert">
                <span style={{ display: 'inline-flex', alignItems: 'center', gap: 8 }}>
                  <AlertIcon size={18} />
                  <span>{pwError}</span>
                </span>
              </div>
            )}

            {pwSuccess && (
              <div className="alert-banner alert-success" role="status">
                <span style={{ display: 'inline-flex', alignItems: 'center', gap: 8 }}>
                  <CheckCircleIcon size={18} />
                  <span>{pwSuccess}</span>
                </span>
              </div>
            )}

            <form onSubmit={handleChangePasswordSubmit} style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
              <div className="field">
                <label className="field-label" htmlFor="self-curr-pw">
                  Current Password
                </label>
                <input
                  id="self-curr-pw"
                  type="password"
                  className="input"
                  value={currentPassword}
                  onChange={(e) => setCurrentPassword(e.target.value)}
                  required
                  autoFocus
                />
              </div>
              <div className="field">
                <label className="field-label" htmlFor="self-new-pw">
                  New Password (min 6 characters)
                </label>
                <input
                  id="self-new-pw"
                  type="password"
                  minLength={6}
                  className="input"
                  value={newPassword}
                  onChange={(e) => setNewPassword(e.target.value)}
                  required
                />
              </div>
              <div className="field">
                <label className="field-label" htmlFor="self-conf-pw">
                  Confirm New Password
                </label>
                <input
                  id="self-conf-pw"
                  type="password"
                  minLength={6}
                  className="input"
                  value={confirmPassword}
                  onChange={(e) => setConfirmPassword(e.target.value)}
                  required
                />
              </div>
              <div className="modal-actions">
                <button
                  type="button"
                  className="btn btn-outline"
                  onClick={() => setPwModalOpen(false)}
                >
                  Cancel
                </button>
                <button type="submit" className="btn btn-primary" disabled={pwSaving}>
                  {pwSaving ? 'Updating...' : 'Update Password'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </>
  );
}

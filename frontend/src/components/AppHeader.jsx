import React, { useEffect, useMemo, useRef, useState } from 'react';
import { formatINR } from '../utils/format';
import {
  CalendarIcon,
  ChevronDownIcon,
  KeyIcon,
  LogoutIcon,
  MoonIcon,
  SearchIcon,
  SunIcon,
} from './Icons';

const PAGE_META = {
  dashboard: { group: 'Insights', title: 'Dashboard' },
  billing: { group: 'Sales', title: 'Counter Billing' },
  returns: { group: 'Sales', title: 'Returns & Exchanges' },
  bills: { group: 'Sales', title: 'Past Bills' },
  products: { group: 'Catalog', title: 'Products' },
  labels: { group: 'Catalog', title: 'Barcode Labels' },
  stock: { group: 'Catalog', title: 'Stock In' },
  customers: { group: 'People', title: 'Customers' },
  reports: { group: 'Insights', title: 'Reports & Day Summary' },
  users: { group: 'Admin', title: 'Staff & Users' },
  audit: { group: 'Admin', title: 'Audit Log' },
  settings: { group: 'Admin', title: 'Shop Settings' },
};

function formatRoleLabel(role) {
  if (role === 'admin') return 'Owner / Admin';
  if (role === 'manager') return 'Manager';
  return 'Cashier';
}

export default function AppHeader({
  activePage,
  onNavigate,
  products = [],
  bills = [],
  customers = [],
  userProfile,
  theme = 'light',
  onToggleTheme,
  onOpenChangePassword,
  onLogout,
}) {
  const [query, setQuery] = useState('');
  const [searchFocused, setSearchFocused] = useState(false);
  const [userMenuOpen, setUserMenuOpen] = useState(false);
  const searchWrapRef = useRef(null);
  const userMenuRef = useRef(null);

  const role = userProfile?.role || 'cashier';
  const canManageInventory = role === 'admin' || role === 'manager';
  const meta = PAGE_META[activePage] || { group: 'Kanaku POS', title: 'Workspace' };

  const todayFormatted = useMemo(
    () =>
      new Intl.DateTimeFormat('en-IN', {
        timeZone: 'Asia/Kolkata',
        weekday: 'short',
        day: '2-digit',
        month: 'short',
        year: 'numeric',
      }).format(new Date()),
    []
  );

  useEffect(() => {
    function handleOutside(e) {
      if (searchWrapRef.current && !searchWrapRef.current.contains(e.target)) {
        setSearchFocused(false);
      }
      if (userMenuRef.current && !userMenuRef.current.contains(e.target)) {
        setUserMenuOpen(false);
      }
    }
    document.addEventListener('mousedown', handleOutside);
    return () => document.removeEventListener('mousedown', handleOutside);
  }, []);

  const searchResults = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return { products: [], bills: [], customers: [] };

    const prodMatches = products
      .filter(
        (p) =>
          String(p.name || '').toLowerCase().includes(q) ||
          String(p.brand || '').toLowerCase().includes(q) ||
          String(p.barcode || '').toLowerCase().includes(q)
      )
      .slice(0, 4);

    const billMatches = bills
      .filter(
        (b) =>
          String(b.billNumber || '').toLowerCase().includes(q) ||
          String(b.customerName || '').toLowerCase().includes(q) ||
          String(b.customerMobile || '').toLowerCase().includes(q)
      )
      .slice(0, 4);

    const custMatches = canManageInventory
      ? customers
          .filter(
            (c) =>
              String(c.name || '').toLowerCase().includes(q) ||
              String(c.mobile || '').toLowerCase().includes(q)
          )
          .slice(0, 4)
      : [];

    return {
      products: prodMatches,
      bills: billMatches,
      customers: custMatches,
    };
  }, [bills, canManageInventory, customers, products, query]);

  const totalMatches =
    searchResults.products.length +
    searchResults.bills.length +
    searchResults.customers.length;

  const initials = (userProfile?.name || 'S').slice(0, 1).toUpperCase();

  function selectResultPage(pageId) {
    setQuery('');
    setSearchFocused(false);
    onNavigate(pageId);
  }

  return (
    <header className="app-top-header no-print">
      <div className="app-header-left">
        <span className="app-header-group">{meta.group}</span>
        <span className="app-header-sep" aria-hidden="true">/</span>
        <strong className="app-header-title">{meta.title}</strong>
      </div>

      <div className="app-header-right">
        <div className="global-search-wrap" ref={searchWrapRef}>
          <span className="global-search-icon" aria-hidden="true">
            <SearchIcon size={16} />
          </span>
          <input
            type="search"
            className="global-search-input"
            placeholder={
              canManageInventory
                ? 'Search products, bills, customers...'
                : 'Search products or bills...'
            }
            aria-label="Global search"
            value={query}
            onFocus={() => setSearchFocused(true)}
            onChange={(e) => {
              setQuery(e.target.value);
              setSearchFocused(true);
            }}
            onKeyDown={(e) => {
              if (e.key === 'Escape') {
                setQuery('');
                setSearchFocused(false);
              }
            }}
          />

          {searchFocused && query.trim().length > 0 && (
            <div className="global-search-dropdown" role="listbox" aria-label="Global search results">
              {totalMatches === 0 ? (
                <div className="global-search-empty">No matching items found.</div>
              ) : (
                <>
                  {searchResults.products.length > 0 && (
                    <div className="global-search-sec">
                      <div className="global-search-sec-title">Products</div>
                      {searchResults.products.map((p) => (
                        <button
                          key={`gs-p-${p.id}`}
                          type="button"
                          className="global-search-item"
                          onClick={() =>
                            selectResultPage(canManageInventory ? 'products' : 'billing')
                          }
                        >
                          <span className="global-search-item-main">{p.name}</span>
                          <span className="global-search-item-meta">
                            {formatINR(p.sellingPrice)} • Stock {p.stock}
                          </span>
                        </button>
                      ))}
                    </div>
                  )}

                  {searchResults.bills.length > 0 && (
                    <div className="global-search-sec">
                      <div className="global-search-sec-title">Bills</div>
                      {searchResults.bills.map((b) => (
                        <button
                          key={`gs-b-${b.id}`}
                          type="button"
                          className="global-search-item"
                          onClick={() => selectResultPage('bills')}
                        >
                          <span className="global-search-item-main">
                            {b.billNumber} {b.customerName ? `— ${b.customerName}` : ''}
                          </span>
                          <span className="global-search-item-meta">
                            {formatINR(b.total)} • {b.status || 'Paid'}
                          </span>
                        </button>
                      ))}
                    </div>
                  )}

                  {searchResults.customers.length > 0 && (
                    <div className="global-search-sec">
                      <div className="global-search-sec-title">Customers</div>
                      {searchResults.customers.map((c) => (
                        <button
                          key={`gs-c-${c.id || c.mobile}`}
                          type="button"
                          className="global-search-item"
                          onClick={() => selectResultPage('customers')}
                        >
                          <span className="global-search-item-main">
                            {c.name || 'Customer'} ({c.mobile})
                          </span>
                          <span className="global-search-item-meta">
                            {formatINR(c.totalSpent || 0)}
                          </span>
                        </button>
                      ))}
                    </div>
                  )}
                </>
              )}
            </div>
          )}
        </div>

        <div className="app-header-date" title="Current date">
          <CalendarIcon size={15} />
          <span>{todayFormatted}</span>
        </div>

        <button
          type="button"
          className="header-icon-btn"
          aria-label={theme === 'dark' ? 'Switch to light theme' : 'Switch to dark theme'}
          title={theme === 'dark' ? 'Light theme' : 'Dark theme'}
          onClick={onToggleTheme}
        >
          {theme === 'dark' ? <SunIcon size={18} /> : <MoonIcon size={18} />}
        </button>

        <div className="header-user-wrap" ref={userMenuRef}>
          <button
            type="button"
            className="header-user-btn"
            aria-expanded={userMenuOpen}
            onClick={() => setUserMenuOpen((o) => !o)}
          >
            <span className="user-avatar" style={{ width: 32, height: 32, fontSize: '0.84rem' }}>
              {initials}
            </span>
            <span className="header-user-info">
              <span className="header-user-name">
                {userProfile?.name || (role === 'admin' ? 'Shop Owner' : 'Staff')}
              </span>
              <span className="header-user-role">{formatRoleLabel(role)}</span>
            </span>
            <ChevronDownIcon size={15} />
          </button>

          {userMenuOpen && (
            <div className="header-user-dropdown">
              <div className="header-user-summary">
                <strong>{userProfile?.name || 'Staff Member'}</strong>
                <span>{formatRoleLabel(role)}</span>
              </div>
              <button
                type="button"
                className="header-dropdown-btn"
                onClick={() => {
                  setUserMenuOpen(false);
                  onOpenChangePassword?.();
                }}
              >
                <KeyIcon size={15} />
                <span>Change my password</span>
              </button>
              <button
                type="button"
                className="header-dropdown-btn is-danger"
                onClick={() => {
                  setUserMenuOpen(false);
                  onLogout?.();
                }}
              >
                <LogoutIcon size={15} />
                <span>Logout</span>
              </button>
            </div>
          )}
        </div>
      </div>
    </header>
  );
}

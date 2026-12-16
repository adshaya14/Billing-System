import React, { useEffect, useMemo, useState } from 'react';
import { collection, onSnapshot, orderBy, query } from 'firebase/firestore';
import { db } from '../firebase';
import { formatDateTime, formatINR } from '../utils/format';
import { PrinterIcon, SearchIcon, UsersIcon } from '../components/Icons';

export default function CustomersPage({ bills, onPrintReceipt }) {
  const [customers, setCustomers] = useState([]);
  const [search, setSearch] = useState('');
  const [selectedCustomer, setSelectedCustomer] = useState(null);

  useEffect(() => {
    const unsub = onSnapshot(
      query(collection(db, 'customers'), orderBy('totalSpent', 'desc')),
      (snap) => setCustomers(snap.docs.map((d) => ({ id: d.id, ...d.data() })))
    );
    return unsub;
  }, []);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return customers;
    return customers.filter(
      (c) =>
        String(c.name || '').toLowerCase().includes(q) ||
        String(c.mobile || '').toLowerCase().includes(q)
    );
  }, [customers, search]);

  const customerBills = useMemo(() => {
    if (!selectedCustomer) return [];
    return bills.filter(
      (b) =>
        b.customerId === selectedCustomer.mobile ||
        b.customerMobile === selectedCustomer.mobile
    );
  }, [bills, selectedCustomer]);

  return (
    <div>
      <div className="page-header">
        <div>
          <h1 className="page-title">Customers</h1>
          <p className="page-subtitle">
            View saved customer profiles, mobile numbers, total spent, and past bills
          </p>
        </div>
      </div>

      <div className="card" style={{ marginBottom: 18 }}>
        <input
          type="text"
          className="input"
          placeholder="Search customer by name or mobile number..."
          value={search}
          onChange={(e) => setSearch(e.target.value)}
        />
      </div>

      <div style={{ display: 'grid', gridTemplateColumns: 'minmax(0, 1.1fr) minmax(300px, 1fr)', gap: 20, alignItems: 'start' }}>
        <div className="card" style={{ padding: 0, overflow: 'hidden' }}>
          {filtered.length === 0 ? (
            <div className="empty-state">
              <UsersIcon size={36} />
              <div className="empty-state-title">No customers found</div>
              <p style={{ margin: 0 }}>
                Customer details added optionally during billing appear here automatically.
              </p>
            </div>
          ) : (
            <div className="table-wrap">
              <table className="table">
                <thead>
                  <tr>
                    <th>Customer</th>
                    <th>Mobile</th>
                    <th>Bills</th>
                    <th>Total Spent</th>
                    <th />
                  </tr>
                </thead>
                <tbody>
                  {filtered.map((c) => (
                    <tr
                      key={c.id}
                      style={{
                        background:
                          selectedCustomer?.id === c.id ? 'var(--color-primary-soft)' : undefined,
                      }}
                    >
                      <td style={{ fontWeight: 600 }}>{c.name || 'Walk-in Customer'}</td>
                      <td style={{ fontFamily: 'monospace' }}>{c.mobile}</td>
                      <td>{c.billCount || 0}</td>
                      <td style={{ fontWeight: 700 }}>{formatINR(c.totalSpent)}</td>
                      <td>
                        <button
                          type="button"
                          className="btn btn-sm btn-outline"
                          onClick={() => setSelectedCustomer(c)}
                        >
                          History
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>

        <div className="card">
          <h2 style={{ margin: '0 0 12px', fontSize: '1.1rem', fontWeight: 700 }}>
            Purchase History
          </h2>
          {!selectedCustomer ? (
            <div className="empty-state" style={{ padding: 28 }}>
              <SearchIcon size={32} />
              <div className="empty-state-title">Select a customer</div>
              <p style={{ margin: 0 }}>Click &ldquo;History&rdquo; next to any customer to view their bills.</p>
            </div>
          ) : (
            <div>
              <div style={{ marginBottom: 14, padding: 12, background: 'var(--color-bg)', borderRadius: 8 }}>
                <div style={{ fontWeight: 700, fontSize: '1.05rem' }}>{selectedCustomer.name}</div>
                <div style={{ fontSize: '0.9rem', color: 'var(--color-text-secondary)' }}>
                  Mobile: {selectedCustomer.mobile} • Total Spent: {formatINR(selectedCustomer.totalSpent)}
                </div>
              </div>
              {customerBills.length === 0 ? (
                <div className="empty-state" style={{ padding: 20 }}>
                  No recent bills found for this mobile number.
                </div>
              ) : (
                <div className="table-wrap">
                  <table className="table">
                    <thead>
                      <tr>
                        <th>Bill</th>
                        <th>Date</th>
                        <th>Total</th>
                        <th />
                      </tr>
                    </thead>
                    <tbody>
                      {customerBills.map((b) => (
                        <tr key={b.id}>
                          <td>
                            <div style={{ fontWeight: 700 }}>{b.billNumber}</div>
                            {b.status === 'Cancelled' && (
                              <span className="badge badge-error">Cancelled</span>
                            )}
                          </td>
                          <td>{formatDateTime(b.createdAt || b.createdAtIso)}</td>
                          <td style={{ fontWeight: 700 }}>{formatINR(b.total)}</td>
                          <td>
                            <button
                              type="button"
                              className="btn btn-sm btn-outline"
                              onClick={() => onPrintReceipt?.(b)}
                            >
                              <PrinterIcon size={15} />
                            </button>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}

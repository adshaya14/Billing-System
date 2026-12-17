import React, { useMemo, useState } from 'react';
import { cancelBillInFirestore } from '../services/posService';
import { formatDateTime, formatINR } from '../utils/format';
import Receipt80mm from '../components/Receipt80mm';
import { AlertIcon, PrinterIcon, ReceiptIcon } from '../components/Icons';

function getBillDateStr(bill) {
  const ts = bill.createdAt || bill.createdAtIso;
  if (!ts) return '';
  const d = typeof ts?.toDate === 'function' ? ts.toDate() : new Date(ts);
  if (Number.isNaN(d.getTime())) return '';
  return d.toISOString().slice(0, 10);
}

export default function BillsPage({
  bills,
  settings,
  isAdmin,
  canCancel = false,
  userProfile,
  onPrintReceipt,
}) {
  const allowCancel = canCancel || isAdmin;
  const [search, setSearch] = useState('');
  const [staffFilter, setStaffFilter] = useState('All');
  const [fromDate, setFromDate] = useState('');
  const [toDate, setToDate] = useState('');
  const [selectedBill, setSelectedBill] = useState(null);
  const [cancelTarget, setCancelTarget] = useState(null);
  const [cancelReason, setCancelReason] = useState('');
  const [cancelling, setCancelling] = useState(false);
  const [error, setError] = useState('');

  const staffOptions = useMemo(() => {
    const names = new Set();
    bills.forEach((b) => {
      if (b.cashierName) names.add(String(b.cashierName));
    });
    return ['All', ...Array.from(names).sort((a, b) => a.localeCompare(b))];
  }, [bills]);

  const filteredBills = useMemo(() => {
    const q = search.trim().toLowerCase();
    return bills.filter((b) => {
      if (staffFilter !== 'All' && (b.cashierName || 'Staff') !== staffFilter) {
        return false;
      }
      if (
        q &&
        !String(b.billNumber || '').toLowerCase().includes(q) &&
        !String(b.customerMobile || '').includes(q) &&
        !String(b.customerName || '').toLowerCase().includes(q) &&
        !String(b.cashierName || '').toLowerCase().includes(q)
      ) {
        return false;
      }
      const bDate = getBillDateStr(b);
      if (fromDate && bDate && bDate < fromDate) return false;
      if (toDate && bDate && bDate > toDate) return false;
      return true;
    });
  }, [bills, fromDate, search, staffFilter, toDate]);

  async function handleConfirmCancel(e) {
    e.preventDefault();
    if (!cancelTarget) return;
    if (cancelReason.trim().length < 3) {
      setError('Please enter a reason (at least 3 characters) to cancel the bill.');
      return;
    }
    setCancelling(true);
    setError('');
    try {
      await cancelBillInFirestore({
        billId: cancelTarget.id,
        reason: cancelReason.trim(),
        staff: userProfile,
      });
      setCancelTarget(null);
      setCancelReason('');
    } catch (err) {
      setError(err?.message || 'Could not cancel bill.');
    } finally {
      setCancelling(false);
    }
  }

  return (
    <div>
      <div className="page-header">
        <div>
          <h1 className="page-title">Past Bills</h1>
          <p className="page-subtitle">
            Search bills by bill number, customer, or date and reprint receipts
          </p>
        </div>
      </div>

      {error && !cancelTarget && (
        <div className="alert-banner alert-error" role="alert">
          <span>{error}</span>
        </div>
      )}

      <div className="card" style={{ marginBottom: 18 }}>
        <div style={{ display: 'flex', gap: 12, flexWrap: 'wrap', alignItems: 'end' }}>
          <div className="field" style={{ flex: '1 1 220px' }}>
            <label className="field-label" htmlFor="bill-search">
              Search Bill / Customer
            </label>
            <input
              id="bill-search"
              type="text"
              className="input"
              placeholder="e.g. INV-000001 or mobile number"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
            />
          </div>
          <div className="field">
            <label className="field-label" htmlFor="bill-staff">
              Filter by Staff
            </label>
            <select
              id="bill-staff"
              className="select"
              value={staffFilter}
              onChange={(e) => setStaffFilter(e.target.value)}
            >
              {staffOptions.map((s) => (
                <option key={s} value={s}>
                  {s === 'All' ? 'All Staff' : s}
                </option>
              ))}
            </select>
          </div>
          <div className="field">
            <label className="field-label" htmlFor="bill-from">
              From Date
            </label>
            <input
              id="bill-from"
              type="date"
              className="input"
              value={fromDate}
              onChange={(e) => setFromDate(e.target.value)}
            />
          </div>
          <div className="field">
            <label className="field-label" htmlFor="bill-to">
              To Date
            </label>
            <input
              id="bill-to"
              type="date"
              className="input"
              value={toDate}
              onChange={(e) => setToDate(e.target.value)}
            />
          </div>
          {(search || staffFilter !== 'All' || fromDate || toDate) && (
            <button
              type="button"
              className="btn btn-outline"
              onClick={() => {
                setSearch('');
                setStaffFilter('All');
                setFromDate('');
                setToDate('');
              }}
            >
              Reset
            </button>
          )}
        </div>
      </div>

      <div className="card" style={{ padding: 0, overflow: 'hidden' }}>
        {filteredBills.length === 0 ? (
          <div className="empty-state">
            <ReceiptIcon size={36} />
            <div className="empty-state-title">No bills found</div>
            <p style={{ margin: 0 }}>Completed bills from the counter will appear here.</p>
          </div>
        ) : (
          <>
            <div className="table-wrap desktop-table-only">
              <table className="table">
                <thead>
                  <tr>
                    <th>Bill No.</th>
                    <th>Status</th>
                    <th>Date & Time</th>
                    <th>Customer</th>
                    <th>Payment</th>
                    <th>Grand Total</th>
                    <th>Actions</th>
                  </tr>
                </thead>
                <tbody>
                  {filteredBills.map((b) => {
                    const isCancelled = b.status === 'Cancelled';
                    return (
                      <tr key={b.id}>
                        <td>
                          <div style={{ fontWeight: 700 }}>{b.billNumber}</div>
                          <div style={{ fontSize: '0.78rem', color: 'var(--color-text-secondary)' }}>
                            Cashier: {b.cashierName || 'Staff'}
                          </div>
                        </td>
                        <td>
                          {isCancelled ? (
                            <span className="badge badge-error" title={b.cancelReason || ''}>
                              <AlertIcon size={14} /> Cancelled
                            </span>
                          ) : (
                            <span className="badge badge-success">Paid</span>
                          )}
                        </td>
                        <td>{formatDateTime(b.createdAt || b.createdAtIso)}</td>
                        <td>{b.customerName || b.customerMobile || 'Walk-in'}</td>
                        <td>
                          <span className="badge badge-info">{b.paymentMode}</span>
                        </td>
                        <td style={{ fontWeight: 700 }}>{formatINR(b.total)}</td>
                        <td>
                          <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
                            <button
                              type="button"
                              className="btn btn-sm btn-outline"
                              onClick={() => setSelectedBill(b)}
                            >
                              View
                            </button>
                            <button
                              type="button"
                              className="btn btn-sm btn-primary"
                              onClick={() => onPrintReceipt(b)}
                            >
                              <PrinterIcon size={15} />
                              <span>Reprint</span>
                            </button>
                            {allowCancel && !isCancelled && (
                              <button
                                type="button"
                                className="btn btn-sm btn-outline"
                                style={{ color: 'var(--color-error)', borderColor: 'var(--color-error-border)' }}
                                onClick={() => {
                                  setCancelTarget(b);
                                  setCancelReason('');
                                  setError('');
                                }}
                              >
                                Cancel bill
                              </button>
                            )}
                          </div>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>

            <div className="mobile-cards-list">
              {filteredBills.map((b) => {
                const isCancelled = b.status === 'Cancelled';
                return (
                  <div key={b.id} className="mobile-list-card">
                    <div className="mobile-list-row">
                      <div>
                        <div style={{ fontWeight: 700 }}>{b.billNumber}</div>
                        <div style={{ fontSize: '0.8rem', color: 'var(--color-text-secondary)' }}>
                          {formatDateTime(b.createdAt || b.createdAtIso)}
                        </div>
                      </div>
                      <strong style={{ fontSize: '1.08rem' }}>{formatINR(b.total)}</strong>
                    </div>
                    <div className="mobile-list-row">
                      <div style={{ display: 'flex', gap: 6, alignItems: 'center', flexWrap: 'wrap' }}>
                        {isCancelled ? (
                          <span className="badge badge-error">
                            <AlertIcon size={13} /> Cancelled
                          </span>
                        ) : (
                          <span className="badge badge-success">Paid</span>
                        )}
                        <span className="badge badge-info">{b.paymentMode}</span>
                        <span style={{ fontSize: '0.82rem', color: 'var(--color-text-secondary)' }}>
                          {b.customerName || b.customerMobile || 'Walk-in'} • Cashier: {b.cashierName || 'Staff'}
                        </span>
                      </div>
                      <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
                        <button
                          type="button"
                          className="btn btn-sm btn-outline"
                          onClick={() => setSelectedBill(b)}
                        >
                          View
                        </button>
                        <button
                          type="button"
                          className="btn btn-sm btn-primary"
                          onClick={() => onPrintReceipt(b)}
                        >
                          <PrinterIcon size={15} /> Reprint
                        </button>
                        {allowCancel && !isCancelled && (
                          <button
                            type="button"
                            className="btn btn-sm btn-outline"
                            style={{ color: 'var(--color-error)', borderColor: 'var(--color-error-border)' }}
                            onClick={() => {
                              setCancelTarget(b);
                              setCancelReason('');
                              setError('');
                            }}
                          >
                            Cancel
                          </button>
                        )}
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          </>
        )}
      </div>

      {/* View Bill Modal */}
      {selectedBill && (
        <div className="modal-backdrop" role="dialog" aria-modal="true" aria-label="Bill receipt preview">
          <div className="modal-card" style={{ maxWidth: 460 }}>
            <div className="modal-header">
              <h2 className="modal-title">{selectedBill.billNumber}</h2>
              <button
                type="button"
                className="btn btn-sm btn-outline"
                onClick={() => setSelectedBill(null)}
              >
                Close
              </button>
            </div>
            {selectedBill.status === 'Cancelled' && (
              <div className="alert-banner alert-error">
                <span>
                  Cancelled by {selectedBill.cancelledByName || 'Admin'}: {selectedBill.cancelReason}
                </span>
              </div>
            )}
            <div style={{ maxHeight: 420, overflowY: 'auto', background: 'var(--color-bg)', padding: 10, borderRadius: 8 }}>
              <Receipt80mm bill={selectedBill} settings={settings} />
            </div>
            <div className="modal-actions">
              <button
                type="button"
                className="btn btn-primary"
                onClick={() => onPrintReceipt(selectedBill)}
              >
                <PrinterIcon size={18} />
                <span>Print Receipt</span>
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Cancel Bill Modal (Admin only, mandatory reason) */}
      {cancelTarget && (
        <div className="modal-backdrop" role="dialog" aria-modal="true" aria-label="Cancel bill">
          <div className="modal-card" style={{ maxWidth: 460 }}>
            <div className="modal-header">
              <h2 className="modal-title">Cancel {cancelTarget.billNumber}?</h2>
              <button
                type="button"
                className="btn btn-sm btn-outline"
                onClick={() => setCancelTarget(null)}
              >
                Close
              </button>
            </div>
            <p style={{ marginTop: 0, color: 'var(--color-text-secondary)' }}>
              Cancelling this bill will mark it as <strong>Cancelled</strong>, exclude it from sales
              totals, and restore unreturned item stock automatically.
            </p>
            {error && (
              <div className="alert-banner alert-error" role="alert">
                <span>{error}</span>
              </div>
            )}
            <form onSubmit={handleConfirmCancel}>
              <div className="field">
                <label className="field-label" htmlFor="cancel-reason">
                  Reason for Cancellation *
                </label>
                <input
                  id="cancel-reason"
                  className="input"
                  placeholder="e.g. Wrong item billed / Customer changed payment"
                  value={cancelReason}
                  onChange={(e) => setCancelReason(e.target.value)}
                  required
                  autoFocus
                />
              </div>
              <div className="modal-actions">
                <button
                  type="button"
                  className="btn btn-outline"
                  onClick={() => setCancelTarget(null)}
                >
                  Keep Bill
                </button>
                <button type="submit" className="btn btn-danger" disabled={cancelling}>
                  {cancelling ? 'Cancelling...' : 'Confirm Cancel Bill'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}

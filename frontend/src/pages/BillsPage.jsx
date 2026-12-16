import React, { useMemo, useState } from 'react';
import { formatDateTime, formatINR } from '../utils/format';
import Receipt80mm from '../components/Receipt80mm';
import { PrinterIcon, ReceiptIcon } from '../components/Icons';

function getBillDateStr(bill) {
  const ts = bill.createdAt || bill.createdAtIso;
  if (!ts) return '';
  const d = typeof ts?.toDate === 'function' ? ts.toDate() : new Date(ts);
  if (Number.isNaN(d.getTime())) return '';
  return d.toISOString().slice(0, 10);
}

export default function BillsPage({ bills, settings, onPrintReceipt }) {
  const [search, setSearch] = useState('');
  const [fromDate, setFromDate] = useState('');
  const [toDate, setToDate] = useState('');
  const [selectedBill, setSelectedBill] = useState(null);

  const filteredBills = useMemo(() => {
    const q = search.trim().toLowerCase();
    return bills.filter((b) => {
      if (q && !String(b.billNumber || '').toLowerCase().includes(q)) {
        return false;
      }
      const bDate = getBillDateStr(b);
      if (fromDate && bDate && bDate < fromDate) return false;
      if (toDate && bDate && bDate > toDate) return false;
      return true;
    });
  }, [bills, fromDate, search, toDate]);

  return (
    <div>
      <div className="page-header">
        <div>
          <h1 className="page-title">Past Bills</h1>
          <p className="page-subtitle">
            Search bills by bill number or date and reprint thermal receipts anytime
          </p>
        </div>
      </div>

      <div className="card" style={{ marginBottom: 18 }}>
        <div style={{ display: 'flex', gap: 12, flexWrap: 'wrap', alignItems: 'end' }}>
          <div className="field" style={{ flex: '1 1 220px' }}>
            <label className="field-label" htmlFor="bill-search">
              Search Bill Number
            </label>
            <input
              id="bill-search"
              type="text"
              className="input"
              placeholder="e.g. BILL-1001"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
            />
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
          {(search || fromDate || toDate) && (
            <button
              type="button"
              className="btn btn-outline"
              onClick={() => {
                setSearch('');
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
          <div className="table-wrap">
            <table className="table">
              <thead>
                <tr>
                  <th>Bill No.</th>
                  <th>Date & Time</th>
                  <th>Cashier</th>
                  <th>Items</th>
                  <th>Payment</th>
                  <th>Grand Total</th>
                  <th>Receipt</th>
                </tr>
              </thead>
              <tbody>
                {filteredBills.map((b) => {
                  const itemCount = (b.items || []).reduce((s, it) => s + Number(it.qty || 0), 0);
                  return (
                    <tr key={b.id}>
                      <td style={{ fontWeight: 700 }}>{b.billNumber}</td>
                      <td>{formatDateTime(b.createdAt || b.createdAtIso)}</td>
                      <td>{b.cashierName || 'Staff'}</td>
                      <td>{itemCount}</td>
                      <td>
                        <span className="badge badge-info">{b.paymentMode}</span>
                      </td>
                      <td style={{ fontWeight: 700 }}>{formatINR(b.total)}</td>
                      <td>
                        <div style={{ display: 'flex', gap: 8 }}>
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
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>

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
    </div>
  );
}

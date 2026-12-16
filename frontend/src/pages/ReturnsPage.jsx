import React, { useEffect, useMemo, useState } from 'react';
import { collection, limit, onSnapshot, orderBy, query } from 'firebase/firestore';
import { callBackend, db } from '../firebase';
import { formatDateTime, formatINR } from '../utils/format';
import Receipt80mm from '../components/Receipt80mm';
import {
  AlertIcon,
  BarcodeIcon,
  CheckCircleIcon,
  PrinterIcon,
  RotateCcwIcon,
} from '../components/Icons';

const RETURN_REASONS = ['Size issue', 'Defect', 'Changed mind', 'Other'];
const REFUND_MODES = ['Cash', 'UPI', 'Credit note'];

export default function ReturnsPage({ bills, settings, onPrintReturn }) {
  const [returnsList, setReturnsList] = useState([]);
  const [lookupInput, setLookupInput] = useState('');
  const [selectedBill, setSelectedBill] = useState(null);
  const [returnQtyByPid, setReturnQtyByPid] = useState({});
  const [reason, setReason] = useState('Size issue');
  const [refundMode, setRefundMode] = useState('Cash');
  const [notes, setNotes] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState('');
  const [completedReturn, setCompletedReturn] = useState(null);

  useEffect(() => {
    const unsub = onSnapshot(
      query(collection(db, 'returns'), orderBy('createdAt', 'desc'), limit(150)),
      (snap) => setReturnsList(snap.docs.map((d) => ({ id: d.id, ...d.data() })))
    );
    return unsub;
  }, []);

  // Matching bills by bill number OR scanned item barcode
  const matchingBills = useMemo(() => {
    const q = lookupInput.trim().toLowerCase();
    const activeBills = bills.filter((b) => b.status !== 'Cancelled');
    if (!q) return activeBills.slice(0, 12);
    return activeBills
      .filter((b) => {
        if (String(b.billNumber || '').toLowerCase().includes(q)) return true;
        if (String(b.customerMobile || '').includes(q)) return true;
        return (b.items || []).some(
          (it) =>
            String(it.barcode || '').toLowerCase() === q ||
            String(it.name || '').toLowerCase().includes(q)
        );
      })
      .slice(0, 20);
  }, [bills, lookupInput]);

  // Compute already-returned quantities per product for selectedBill
  const alreadyReturnedMap = useMemo(() => {
    const map = {};
    if (!selectedBill) return map;
    for (const r of returnsList) {
      if (r.billId !== selectedBill.id) continue;
      for (const it of r.items || []) {
        map[it.productId] = (map[it.productId] || 0) + Number(it.qty || 0);
      }
    }
    return map;
  }, [returnsList, selectedBill]);

  const estimatedRefund = useMemo(() => {
    if (!selectedBill) return 0;
    let total = 0;
    for (const it of selectedBill.items || []) {
      const rq = Number(returnQtyByPid[it.productId] || 0);
      if (rq > 0 && Number(it.qty || 0) > 0) {
        const linePaid = Number(
          it.netPaidTotal ?? it.lineTotal ?? it.lineSubtotal ?? 0
        );
        total += (linePaid / Number(it.qty)) * rq;
      }
    }
    return Math.round(total * 100) / 100;
  }, [returnQtyByPid, selectedBill]);

  function selectBillForReturn(bill) {
    setSelectedBill(bill);
    setReturnQtyByPid({});
    setError('');
  }

  async function handleSubmitReturn(e) {
    e.preventDefault();
    if (!selectedBill) return;
    setError('');

    const items = Object.entries(returnQtyByPid)
      .filter(([, qty]) => Number(qty) > 0)
      .map(([productId, qty]) => ({ productId, qty: Number(qty) }));

    if (items.length === 0) {
      setError('Select at least one item quantity to return.');
      return;
    }

    setSubmitting(true);
    try {
      const res = await callBackend('process_return', {
        billId: selectedBill.id,
        items,
        reason,
        refundMode,
        notes,
      });
      const ret = res.data;
      setCompletedReturn(ret);
      setSelectedBill(null);
      setReturnQtyByPid({});
      setNotes('');
      onPrintReturn?.(ret);
    } catch (err) {
      setError(err?.message || 'Could not process return.');
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div>
      <div className="page-header">
        <div>
          <h1 className="page-title">Returns & Exchanges</h1>
          <p className="page-subtitle">
            Find the original bill by bill number or item barcode, restore stock, and print a return receipt
          </p>
        </div>
      </div>

      {error && (
        <div className="alert-banner alert-error" role="alert">
          <span style={{ display: 'inline-flex', alignItems: 'center', gap: 8 }}>
            <AlertIcon size={18} />
            <span>{error}</span>
          </span>
        </div>
      )}

      <div style={{ display: 'grid', gridTemplateColumns: 'minmax(0, 1fr) minmax(0, 1.15fr)', gap: 20, alignItems: 'start', marginBottom: 22 }}>
        {/* Step 1: Lookup Original Bill */}
        <div className="card">
          <h2 style={{ margin: '0 0 12px', fontSize: '1.1rem', fontWeight: 700 }}>
            1. Find Original Bill
          </h2>
          <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: 12 }}>
            <BarcodeIcon size={20} />
            <input
              type="text"
              className="input"
              placeholder="Scan product barcode or type bill number (e.g. INV-000001)..."
              value={lookupInput}
              onChange={(e) => setLookupInput(e.target.value)}
            />
          </div>

          <div style={{ maxHeight: 360, overflowY: 'auto' }}>
            {matchingBills.length === 0 ? (
              <div className="empty-state" style={{ padding: 24 }}>
                No matching paid bills found.
              </div>
            ) : (
              <table className="table">
                <thead>
                  <tr>
                    <th>Bill</th>
                    <th>Customer</th>
                    <th>Total</th>
                    <th />
                  </tr>
                </thead>
                <tbody>
                  {matchingBills.map((b) => (
                    <tr
                      key={b.id}
                      style={{
                        background:
                          selectedBill?.id === b.id ? 'var(--color-primary-soft)' : undefined,
                      }}
                    >
                      <td>
                        <div style={{ fontWeight: 700 }}>{b.billNumber}</div>
                        <div style={{ fontSize: '0.8rem', color: 'var(--color-text-secondary)' }}>
                          {formatDateTime(b.createdAt || b.createdAtIso)}
                        </div>
                      </td>
                      <td>{b.customerName || b.customerMobile || 'Walk-in'}</td>
                      <td style={{ fontWeight: 700 }}>{formatINR(b.total)}</td>
                      <td>
                        <button
                          type="button"
                          className={`btn btn-sm ${
                            selectedBill?.id === b.id ? 'btn-primary' : 'btn-outline'
                          }`}
                          onClick={() => selectBillForReturn(b)}
                        >
                          {selectedBill?.id === b.id ? 'Selected' : 'Select'}
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )}
          </div>
        </div>

        {/* Step 2: Select Returned Items & Refund */}
        <div className="card">
          <h2 style={{ margin: '0 0 12px', fontSize: '1.1rem', fontWeight: 700 }}>
            2. Select Items to Return
          </h2>

          {!selectedBill ? (
            <div className="empty-state" style={{ padding: 36 }}>
              <RotateCcwIcon size={34} />
              <div className="empty-state-title">No bill selected</div>
              <p style={{ margin: 0 }}>
                Select a bill from the left list to choose returned items.
              </p>
            </div>
          ) : (
            <form onSubmit={handleSubmitReturn} style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
              <div style={{ fontSize: '0.92rem', color: 'var(--color-text-secondary)' }}>
                Bill <strong>{selectedBill.billNumber}</strong> •{' '}
                {selectedBill.customerName || 'Walk-in Customer'}
              </div>

              <div className="table-wrap">
                <table className="table">
                  <thead>
                    <tr>
                      <th>Item</th>
                      <th>Sold</th>
                      <th>Remaining</th>
                      <th style={{ width: 110 }}>Return Qty</th>
                    </tr>
                  </thead>
                  <tbody>
                    {(selectedBill.items || []).map((it) => {
                      const prevRet = alreadyReturnedMap[it.productId] || 0;
                      const remaining = Math.max(0, Number(it.qty || 0) - prevRet);
                      return (
                        <tr key={it.productId}>
                          <td>
                            <div style={{ fontWeight: 600 }}>{it.name}</div>
                            <div style={{ fontSize: '0.8rem', color: 'var(--color-text-secondary)' }}>
                              Paid: {formatINR(it.netPaidTotal ?? it.lineTotal ?? it.lineSubtotal)}
                            </div>
                          </td>
                          <td>{it.qty}</td>
                          <td>
                            {remaining === 0 ? (
                              <span className="badge badge-warning">Already returned</span>
                            ) : (
                              remaining
                            )}
                          </td>
                          <td>
                            <input
                              type="number"
                              min="0"
                              max={remaining}
                              disabled={remaining === 0}
                              className="input"
                              style={{ minHeight: 38 }}
                              value={returnQtyByPid[it.productId] ?? 0}
                              onChange={(e) => {
                                const val = Math.max(
                                  0,
                                  Math.min(remaining, parseInt(e.target.value || '0', 10) || 0)
                                );
                                setReturnQtyByPid((prev) => ({
                                  ...prev,
                                  [it.productId]: val,
                                }));
                              }}
                            />
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>

              <div className="form-grid">
                <div className="field">
                  <label className="field-label" htmlFor="ret-reason">
                    Return Reason
                  </label>
                  <select
                    id="ret-reason"
                    className="select"
                    value={reason}
                    onChange={(e) => setReason(e.target.value)}
                  >
                    {RETURN_REASONS.map((r) => (
                      <option key={r} value={r}>
                        {r}
                      </option>
                    ))}
                  </select>
                </div>

                <div className="field">
                  <label className="field-label" htmlFor="ret-mode">
                    Refund Mode
                  </label>
                  <select
                    id="ret-mode"
                    className="select"
                    value={refundMode}
                    onChange={(e) => setRefundMode(e.target.value)}
                  >
                    {REFUND_MODES.map((m) => (
                      <option key={m} value={m}>
                        {m}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              <div className="field">
                <label className="field-label" htmlFor="ret-notes">
                  Notes (optional)
                </label>
                <input
                  id="ret-notes"
                  className="input"
                  placeholder="e.g. Exchanged for Size 10"
                  value={notes}
                  onChange={(e) => setNotes(e.target.value)}
                />
              </div>

              <div className="grand-total-box" style={{ margin: '4px 0' }}>
                <span className="grand-total-label">Refund Amount</span>
                <span className="grand-total-value" style={{ fontSize: '1.75rem' }}>
                  {formatINR(estimatedRefund)}
                </span>
              </div>

              <button
                type="submit"
                className="btn btn-primary btn-lg"
                disabled={submitting || estimatedRefund <= 0}
              >
                <PrinterIcon size={18} />
                <span>{submitting ? 'Processing return...' : 'Process Return & Print Receipt'}</span>
              </button>
            </form>
          )}
        </div>
      </div>

      {/* Past Returns Table */}
      <div className="card" style={{ padding: 0, overflow: 'hidden' }}>
        <div style={{ padding: '16px 18px', borderBottom: '1px solid var(--color-border)' }}>
          <h2 style={{ margin: 0, fontSize: '1.1rem', fontWeight: 700 }}>
            Recent Returns ({returnsList.length})
          </h2>
        </div>
        {returnsList.length === 0 ? (
          <div className="empty-state">No returns processed yet.</div>
        ) : (
          <div className="table-wrap">
            <table className="table">
              <thead>
                <tr>
                  <th>Return No.</th>
                  <th>Bill No.</th>
                  <th>Date</th>
                  <th>Reason</th>
                  <th>Refund Mode</th>
                  <th>Refund Amount</th>
                  <th>Receipt</th>
                </tr>
              </thead>
              <tbody>
                {returnsList.map((r) => (
                  <tr key={r.id}>
                    <td style={{ fontWeight: 700 }}>{r.returnNumber}</td>
                    <td>{r.billNumber}</td>
                    <td>{formatDateTime(r.createdAt || r.createdAtIso)}</td>
                    <td>{r.reason}</td>
                    <td>
                      <span className="badge badge-info">{r.refundMode}</span>
                    </td>
                    <td style={{ fontWeight: 700 }}>{formatINR(r.refundAmount)}</td>
                    <td>
                      <button
                        type="button"
                        className="btn btn-sm btn-outline"
                        onClick={() => onPrintReturn?.(r)}
                      >
                        <PrinterIcon size={15} />
                        <span>Print</span>
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {completedReturn && (
        <div className="modal-backdrop" role="dialog" aria-modal="true" aria-label="Return processed">
          <div className="modal-card" style={{ maxWidth: 460 }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: 12, marginBottom: 14 }}>
              <span className="badge badge-success" style={{ padding: 10 }}>
                <CheckCircleIcon size={22} />
              </span>
              <div>
                <h2 className="modal-title">Return Saved — {completedReturn.returnNumber}</h2>
                <p style={{ margin: '2px 0 0', color: 'var(--color-text-secondary)' }}>
                  Stock restored • Refund {formatINR(completedReturn.refundAmount)} ({completedReturn.refundMode})
                </p>
              </div>
            </div>
            <div style={{ maxHeight: 320, overflowY: 'auto', background: 'var(--color-bg)', padding: 8, borderRadius: 8 }}>
              <Receipt80mm returnRecord={completedReturn} settings={settings} />
            </div>
            <div className="modal-actions" style={{ justifyContent: 'space-between' }}>
              <button
                type="button"
                className="btn btn-outline"
                onClick={() => onPrintReturn?.(completedReturn)}
              >
                <PrinterIcon size={18} />
                <span>Print Return Receipt</span>
              </button>
              <button
                type="button"
                className="btn btn-primary"
                onClick={() => setCompletedReturn(null)}
              >
                Done
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

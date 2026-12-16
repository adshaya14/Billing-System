import React, { useEffect, useMemo, useState } from 'react';
import { collection, limit, onSnapshot, orderBy, query } from 'firebase/firestore';
import { callBackend, db } from '../firebase';
import { formatDateTime, formatINR } from '../utils/format';
import {
  AlertIcon,
  BarcodeIcon,
  CheckCircleIcon,
  PlusIcon,
  PrinterIcon,
} from '../components/Icons';

export default function StockInPage({ products, onPrintReorderList }) {
  const [tab, setTab] = useState('in'); // 'in' | 'adjustment' | 'low-stock'
  const [entries, setEntries] = useState([]);
  const [scanCode, setScanCode] = useState('');
  const [selectedProductId, setSelectedProductId] = useState('');
  const [quantity, setQuantity] = useState('10');
  const [costPrice, setCostPrice] = useState('');
  const [supplier, setSupplier] = useState('');
  const [entryDate, setEntryDate] = useState(() => new Date().toISOString().slice(0, 10));
  const [reason, setReason] = useState('');
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');

  useEffect(() => {
    const unsub = onSnapshot(
      query(collection(db, 'stockEntries'), orderBy('createdAt', 'desc'), limit(150)),
      (snap) => setEntries(snap.docs.map((d) => ({ id: d.id, ...d.data() })))
    );
    return unsub;
  }, []);

  const selectedProduct = useMemo(
    () => products.find((p) => p.id === selectedProductId) || null,
    [products, selectedProductId]
  );

  const lowStockItems = useMemo(
    () =>
      products
        .filter((p) => Number(p.stock || 0) <= Number(p.lowStockLevel || 5))
        .sort((a, b) => Number(a.stock || 0) - Number(b.stock || 0)),
    [products]
  );

  function handleSelectProduct(pid) {
    setSelectedProductId(pid);
    const prod = products.find((p) => p.id === pid);
    if (prod) {
      setCostPrice(String(prod.costPrice ?? ''));
    }
  }

  function handleScanLookup(e) {
    e.preventDefault();
    const q = scanCode.trim().toLowerCase();
    if (!q) return;
    const match = products.find(
      (p) =>
        String(p.barcode || '').toLowerCase() === q ||
        String(p.name || '').toLowerCase().includes(q)
    );
    if (!match) {
      setError(`No product matched "${scanCode.trim()}".`);
      return;
    }
    setError('');
    handleSelectProduct(match.id);
    setScanCode('');
  }

  async function handleSubmit(e) {
    e.preventDefault();
    setError('');
    setNotice('');

    if (!selectedProductId) {
      setError('Please scan or choose a product.');
      return;
    }

    setSaving(true);
    try {
      const res = await callBackend('record_stock_in', {
        productId: selectedProductId,
        type: tab === 'adjustment' ? 'adjustment' : 'in',
        quantity: parseInt(quantity || '0', 10),
        costPrice: costPrice !== '' ? Number(costPrice) : null,
        supplier: supplier.trim(),
        reason: reason.trim(),
        entryDate,
      });
      setNotice(
        `${tab === 'adjustment' ? 'Adjusted' : 'Added'} stock for "${res.data.productName}". New stock: ${res.data.newStock}`
      );
      setQuantity(tab === 'adjustment' ? '-1' : '10');
      setReason('');
    } catch (err) {
      setError(err?.message || 'Could not save stock entry.');
    } finally {
      setSaving(false);
    }
  }

  return (
    <div>
      <div className="page-header">
        <div>
          <h1 className="page-title">Stock In & Inventory</h1>
          <p className="page-subtitle">
            Record new supplier stock deliveries, stock corrections, and print low-stock reorder lists
          </p>
        </div>
        {lowStockItems.length > 0 && (
          <button
            type="button"
            className="btn btn-outline"
            onClick={() => onPrintReorderList?.(lowStockItems)}
          >
            <PrinterIcon size={18} />
            <span>Print Reorder List ({lowStockItems.length})</span>
          </button>
        )}
      </div>

      <div className="tab-bar">
        <button
          type="button"
          className={`tab-btn ${tab === 'in' ? 'active' : ''}`}
          onClick={() => {
            setTab('in');
            setQuantity('10');
            setError('');
          }}
        >
          Stock In (Purchase Entry)
        </button>
        <button
          type="button"
          className={`tab-btn ${tab === 'adjustment' ? 'active' : ''}`}
          onClick={() => {
            setTab('adjustment');
            setQuantity('-1');
            setError('');
          }}
        >
          Stock Adjustment
        </button>
        <button
          type="button"
          className={`tab-btn ${tab === 'low-stock' ? 'active' : ''}`}
          onClick={() => setTab('low-stock')}
        >
          Low-Stock Report ({lowStockItems.length})
        </button>
      </div>

      {notice && (
        <div className="alert-banner alert-success" role="status">
          <span style={{ display: 'inline-flex', alignItems: 'center', gap: 8 }}>
            <CheckCircleIcon size={18} />
            <span>{notice}</span>
          </span>
        </div>
      )}

      {error && (
        <div className="alert-banner alert-error" role="alert">
          <span style={{ display: 'inline-flex', alignItems: 'center', gap: 8 }}>
            <AlertIcon size={18} />
            <span>{error}</span>
          </span>
        </div>
      )}

      {tab === 'low-stock' ? (
        <div className="card" style={{ padding: 0, overflow: 'hidden' }}>
          <div
            style={{
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'space-between',
              padding: '16px 18px',
              borderBottom: '1px solid var(--color-border)',
            }}
          >
            <h2 style={{ margin: 0, fontSize: '1.1rem', fontWeight: 700 }}>
              Low-Stock Items to Reorder ({lowStockItems.length})
            </h2>
            <button
              type="button"
              className="btn btn-primary btn-sm"
              disabled={lowStockItems.length === 0}
              onClick={() => onPrintReorderList?.(lowStockItems)}
            >
              <PrinterIcon size={16} />
              <span>Print Reorder List</span>
            </button>
          </div>
          {lowStockItems.length === 0 ? (
            <div className="empty-state">All items are well stocked.</div>
          ) : (
            <div className="table-wrap">
              <table className="table">
                <thead>
                  <tr>
                    <th>Product</th>
                    <th>Category</th>
                    <th>Current Stock</th>
                    <th>Alert Level</th>
                    <th>Action</th>
                  </tr>
                </thead>
                <tbody>
                  {lowStockItems.map((p) => (
                    <tr key={p.id}>
                      <td>
                        <div style={{ fontWeight: 600 }}>{p.name}</div>
                        <div style={{ fontSize: '0.82rem', color: 'var(--color-text-secondary)' }}>
                          {p.barcode}
                        </div>
                      </td>
                      <td>{p.category}</td>
                      <td>
                        {p.stock <= 0 ? (
                          <span className="badge badge-error">
                            <AlertIcon size={14} /> Out of stock (0)
                          </span>
                        ) : (
                          <span className="badge badge-warning">
                            <AlertIcon size={14} /> {p.stock} left
                          </span>
                        )}
                      </td>
                      <td>{p.lowStockLevel}</td>
                      <td>
                        <button
                          type="button"
                          className="btn btn-sm btn-outline"
                          onClick={() => {
                            handleSelectProduct(p.id);
                            setTab('in');
                            setQuantity('12');
                          }}
                        >
                          <PlusIcon size={15} />
                          <span>Add Stock</span>
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      ) : (
        <div style={{ display: 'grid', gridTemplateColumns: 'minmax(320px, 1fr) minmax(0, 1.3fr)', gap: 20, alignItems: 'start' }}>
          <div className="card">
            <h2 style={{ margin: '0 0 12px', fontSize: '1.1rem', fontWeight: 700 }}>
              {tab === 'adjustment' ? 'Record Stock Adjustment' : 'Record Purchase Stock In'}
            </h2>

            <form onSubmit={handleScanLookup} style={{ display: 'flex', gap: 8, marginBottom: 14 }}>
              <span style={{ display: 'flex', alignItems: 'center', color: 'var(--color-primary)' }}>
                <BarcodeIcon size={20} />
              </span>
              <input
                type="text"
                className="input"
                placeholder="Scan barcode or search product..."
                value={scanCode}
                onChange={(e) => setScanCode(e.target.value)}
              />
              <button type="submit" className="btn btn-outline">
                Find
              </button>
            </form>

            <form onSubmit={handleSubmit} style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
              <div className="field">
                <label className="field-label" htmlFor="stock-prod">
                  Product *
                </label>
                <select
                  id="stock-prod"
                  className="select"
                  value={selectedProductId}
                  onChange={(e) => handleSelectProduct(e.target.value)}
                  required
                >
                  <option value="">-- Choose a product --</option>
                  {products.map((p) => (
                    <option key={p.id} value={p.id}>
                      {p.name} (Stock: {p.stock})
                    </option>
                  ))}
                </select>
              </div>

              {selectedProduct && (
                <div style={{ background: 'var(--color-bg)', padding: 10, borderRadius: 8, fontSize: '0.9rem' }}>
                  Current Stock: <strong>{selectedProduct.stock}</strong> • Barcode:{' '}
                  <code>{selectedProduct.barcode}</code>
                </div>
              )}

              <div className="form-grid">
                <div className="field">
                  <label className="field-label" htmlFor="stock-qty">
                    {tab === 'adjustment' ? 'Qty Change (+ or -)' : 'Quantity Received *'}
                  </label>
                  <input
                    id="stock-qty"
                    type="number"
                    className="input"
                    value={quantity}
                    onChange={(e) => setQuantity(e.target.value)}
                    required
                  />
                  {tab === 'adjustment' && (
                    <span className="field-helper">Use negative (e.g. -2) for damaged/lost items.</span>
                  )}
                </div>

                <div className="field">
                  <label className="field-label" htmlFor="stock-date">
                    Date
                  </label>
                  <input
                    id="stock-date"
                    type="date"
                    className="input"
                    value={entryDate}
                    onChange={(e) => setEntryDate(e.target.value)}
                  />
                </div>
              </div>

              {tab === 'in' ? (
                <div className="form-grid">
                  <div className="field">
                    <label className="field-label" htmlFor="stock-cost">
                      Cost Price per Unit (₹)
                    </label>
                    <input
                      id="stock-cost"
                      type="number"
                      min="0"
                      step="any"
                      className="input"
                      value={costPrice}
                      onChange={(e) => setCostPrice(e.target.value)}
                    />
                  </div>
                  <div className="field">
                    <label className="field-label" htmlFor="stock-supplier">
                      Supplier Name
                    </label>
                    <input
                      id="stock-supplier"
                      className="input"
                      placeholder="e.g. Metro Footwear Distributors"
                      value={supplier}
                      onChange={(e) => setSupplier(e.target.value)}
                    />
                  </div>
                </div>
              ) : (
                <div className="field">
                  <label className="field-label" htmlFor="stock-reason">
                    Reason for Adjustment *
                  </label>
                  <input
                    id="stock-reason"
                    className="input"
                    placeholder="e.g. Damaged box, Lost in display, Stock count correction"
                    value={reason}
                    onChange={(e) => setReason(e.target.value)}
                    required
                  />
                </div>
              )}

              <button type="submit" className="btn btn-primary btn-lg" disabled={saving}>
                <PlusIcon size={18} />
                <span>
                  {saving
                    ? 'Saving...'
                    : tab === 'adjustment'
                    ? 'Save Stock Adjustment'
                    : 'Add Stock Entry'}
                </span>
              </button>
            </form>
          </div>

          <div className="card" style={{ padding: 0, overflow: 'hidden' }}>
            <div style={{ padding: '16px 18px', borderBottom: '1px solid var(--color-border)' }}>
              <h2 style={{ margin: 0, fontSize: '1.1rem', fontWeight: 700 }}>
                Stock History ({entries.length})
              </h2>
            </div>
            {entries.length === 0 ? (
              <div className="empty-state">No stock-in or adjustment entries yet.</div>
            ) : (
              <div className="table-wrap">
                <table className="table">
                  <thead>
                    <tr>
                      <th>Date</th>
                      <th>Product</th>
                      <th>Type</th>
                      <th>Qty</th>
                      <th>Supplier / Reason</th>
                    </tr>
                  </thead>
                  <tbody>
                    {entries.map((entry) => (
                      <tr key={entry.id}>
                        <td>
                          <div>{entry.entryDate || formatDateTime(entry.createdAt)}</div>
                          <div style={{ fontSize: '0.78rem', color: 'var(--color-text-secondary)' }}>
                            {entry.createdByName}
                          </div>
                        </td>
                        <td>
                          <div style={{ fontWeight: 600 }}>{entry.productName}</div>
                          <div style={{ fontSize: '0.78rem', color: 'var(--color-text-secondary)' }}>
                            {entry.previousStock} → {entry.newStock}
                          </div>
                        </td>
                        <td>
                          {entry.type === 'adjustment' ? (
                            <span className="badge badge-warning">Adjustment</span>
                          ) : (
                            <span className="badge badge-success">Stock In</span>
                          )}
                        </td>
                        <td style={{ fontWeight: 700 }}>
                          {entry.quantity > 0 ? `+${entry.quantity}` : entry.quantity}
                        </td>
                        <td>
                          <div>{entry.supplier || entry.reason || '—'}</div>
                          {entry.costPrice > 0 && entry.type === 'in' && (
                            <div style={{ fontSize: '0.78rem', color: 'var(--color-text-secondary)' }}>
                              Cost: {formatINR(entry.costPrice)}
                            </div>
                          )}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
}

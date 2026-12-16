import React, { useMemo, useState } from 'react';
import { doc, serverTimestamp, updateDoc } from 'firebase/firestore';
import { db } from '../firebase';
import { AlertIcon, CheckCircleIcon, PlusIcon } from '../components/Icons';

export default function StockPage({ products }) {
  const [filter, setFilter] = useState('all'); // 'all' | 'low' | 'out'
  const [search, setSearch] = useState('');
  const [adjustProduct, setAdjustProduct] = useState(null);
  const [addQty, setAddQty] = useState('');
  const [saving, setSaving] = useState(false);
  const [notice, setNotice] = useState('');

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return products
      .filter((p) => {
        const stock = Number(p.stock || 0);
        const low = Number(p.lowStockLevel || 5);
        if (filter === 'low' && stock > low) return false;
        if (filter === 'out' && stock > 0) return false;
        if (!q) return true;
        return (
          String(p.name || '').toLowerCase().includes(q) ||
          String(p.barcode || '').toLowerCase().includes(q) ||
          String(p.category || '').toLowerCase().includes(q)
        );
      })
      .sort((a, b) => Number(a.stock || 0) - Number(b.stock || 0));
  }, [filter, products, search]);

  async function handleSaveAdjustment(e) {
    e.preventDefault();
    if (!adjustProduct) return;
    const delta = parseInt(addQty, 10);
    if (Number.isNaN(delta)) return;

    const nextStock = Math.max(0, Number(adjustProduct.stock || 0) + delta);
    setSaving(true);
    try {
      await updateDoc(doc(db, 'products', adjustProduct.id), {
        stock: nextStock,
        updatedAt: serverTimestamp(),
      });
      setNotice(`Updated stock for "${adjustProduct.name}" to ${nextStock}.`);
      setAdjustProduct(null);
      setAddQty('');
    } finally {
      setSaving(false);
    }
  }

  return (
    <div>
      <div className="page-header">
        <div>
          <h1 className="page-title">Stock Management</h1>
          <p className="page-subtitle">
            Monitor low-stock items and add new stock when deliveries arrive
          </p>
        </div>
      </div>

      {notice && (
        <div className="alert-banner alert-success" role="status">
          <span style={{ display: 'inline-flex', alignItems: 'center', gap: 8 }}>
            <CheckCircleIcon size={18} />
            <span>{notice}</span>
          </span>
          <button type="button" className="btn btn-sm btn-outline" onClick={() => setNotice('')}>
            Dismiss
          </button>
        </div>
      )}

      <div className="card" style={{ marginBottom: 18 }}>
        <div style={{ display: 'flex', gap: 12, flexWrap: 'wrap', alignItems: 'center' }}>
          <input
            type="text"
            className="input"
            style={{ flex: '1 1 240px' }}
            placeholder="Search by product name or barcode..."
            value={search}
            onChange={(e) => setSearch(e.target.value)}
          />
          <div style={{ display: 'flex', gap: 8 }}>
            <button
              type="button"
              className={`btn ${filter === 'all' ? 'btn-primary' : 'btn-outline'}`}
              onClick={() => setFilter('all')}
            >
              All ({products.length})
            </button>
            <button
              type="button"
              className={`btn ${filter === 'low' ? 'btn-primary' : 'btn-outline'}`}
              onClick={() => setFilter('low')}
            >
              Low Stock
            </button>
            <button
              type="button"
              className={`btn ${filter === 'out' ? 'btn-primary' : 'btn-outline'}`}
              onClick={() => setFilter('out')}
            >
              Out of Stock
            </button>
          </div>
        </div>
      </div>

      <div className="card" style={{ padding: 0, overflow: 'hidden' }}>
        <div className="table-wrap">
          <table className="table">
            <thead>
              <tr>
                <th>Product</th>
                <th>Category</th>
                <th>Current Stock</th>
                <th>Alert Level</th>
                <th>Status</th>
                <th>Adjust</th>
              </tr>
            </thead>
            <tbody>
              {filtered.map((p) => {
                const stock = Number(p.stock || 0);
                const low = Number(p.lowStockLevel || 5);
                return (
                  <tr key={p.id}>
                    <td>
                      <div style={{ fontWeight: 600 }}>{p.name}</div>
                      <div style={{ fontSize: '0.82rem', color: 'var(--color-text-secondary)' }}>
                        {p.barcode}
                      </div>
                    </td>
                    <td>{p.category}</td>
                    <td style={{ fontWeight: 700, fontSize: '1.05rem' }}>{stock}</td>
                    <td>{low}</td>
                    <td>
                      {stock <= 0 ? (
                        <span className="badge badge-error">
                          <AlertIcon size={14} /> Out of stock
                        </span>
                      ) : stock <= low ? (
                        <span className="badge badge-warning">
                          <AlertIcon size={14} /> Low stock
                        </span>
                      ) : (
                        <span className="badge badge-success">
                          <CheckCircleIcon size={14} /> Healthy
                        </span>
                      )}
                    </td>
                    <td>
                      <button
                        type="button"
                        className="btn btn-sm btn-outline"
                        onClick={() => {
                          setAdjustProduct(p);
                          setAddQty('10');
                        }}
                      >
                        <PlusIcon size={15} />
                        <span>Adjust Stock</span>
                      </button>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </div>

      {adjustProduct && (
        <div className="modal-backdrop" role="dialog" aria-modal="true" aria-label="Adjust stock">
          <div className="modal-card" style={{ maxWidth: 440 }}>
            <div className="modal-header">
              <h2 className="modal-title">Adjust Stock</h2>
              <button
                type="button"
                className="btn btn-sm btn-outline"
                onClick={() => setAdjustProduct(null)}
              >
                Close
              </button>
            </div>
            <p style={{ marginTop: 0 }}>
              <strong>{adjustProduct.name}</strong>
              <br />
              Current stock: <strong>{adjustProduct.stock}</strong>
            </p>
            <form onSubmit={handleSaveAdjustment}>
              <div className="field">
                <label className="field-label" htmlFor="stock-delta">
                  Quantity to Add (or negative to subtract)
                </label>
                <input
                  id="stock-delta"
                  type="number"
                  className="input"
                  value={addQty}
                  onChange={(e) => setAddQty(e.target.value)}
                  autoFocus
                  required
                />
                <span className="field-helper">
                  New stock will be:{' '}
                  <strong>
                    {Math.max(0, Number(adjustProduct.stock || 0) + (parseInt(addQty || '0', 10) || 0))}
                  </strong>
                </span>
              </div>
              <div className="modal-actions">
                <button
                  type="button"
                  className="btn btn-outline"
                  onClick={() => setAdjustProduct(null)}
                >
                  Cancel
                </button>
                <button type="submit" className="btn btn-primary" disabled={saving}>
                  {saving ? 'Updating...' : 'Update Stock'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}

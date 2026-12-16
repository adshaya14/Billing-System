import React, { useEffect, useMemo, useState } from 'react';
import BarcodeSvg from '../components/BarcodeSvg';
import { BarcodeIcon, PrinterIcon } from '../components/Icons';

export function StickerCard({ product, shopName }) {
  return (
    <div className="sticker-card">
      <div className="sticker-top">
        <span style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap', maxWidth: '34mm' }}>
          {shopName || 'StepStyle'}
        </span>
        {product.size ? <span>Sz: {product.size}</span> : null}
      </div>
      <div className="sticker-name">{product.name}</div>
      <div className="sticker-barcode-wrap">
        <BarcodeSvg value={product.barcode} height={28} width={1.3} displayValue={false} />
      </div>
      <div className="sticker-bottom">
        <span style={{ fontFamily: 'monospace', fontSize: '6.8pt' }}>{product.barcode}</span>
        <span>MRP ₹{Number(product.sellingPrice || 0).toFixed(0)}</span>
      </div>
    </div>
  );
}

export default function BarcodeLabelsPage({
  products,
  settings,
  preselectedProductId,
  onClearPreselect,
  onPrintLabels,
}) {
  const [search, setSearch] = useState('');
  const [counts, setCounts] = useState({});
  const [printMode, setPrintMode] = useState('a4-sheet'); // 'a4-sheet' | 'thermal-label'

  useEffect(() => {
    if (preselectedProductId) {
      setCounts((prev) => ({
        ...prev,
        [preselectedProductId]: Math.max(1, prev[preselectedProductId] || 4),
      }));
      onClearPreselect?.();
    }
  }, [onClearPreselect, preselectedProductId]);

  const shopName = settings?.shopName || 'StepStyle';

  const filteredProducts = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return products;
    return products.filter(
      (p) =>
        String(p.name || '').toLowerCase().includes(q) ||
        String(p.barcode || '').toLowerCase().includes(q) ||
        String(p.category || '').toLowerCase().includes(q)
    );
  }, [products, search]);

  const stickerQueue = useMemo(() => {
    const list = [];
    for (const p of products) {
      const qty = Math.max(0, Math.min(200, Number(counts[p.id] || 0)));
      for (let i = 0; i < qty; i += 1) {
        list.push({ product: p, key: `${p.id}-${i}` });
      }
    }
    return list;
  }, [counts, products]);

  function setProductCount(id, val) {
    const num = Math.max(0, Math.min(200, parseInt(val || '0', 10) || 0));
    setCounts((prev) => ({ ...prev, [id]: num }));
  }

  function fillLowStock() {
    const next = {};
    for (const p of products) {
      if (Number(p.stock || 0) <= Number(p.lowStockLevel || 5)) {
        next[p.id] = 5;
      }
    }
    setCounts(next);
  }

  function fillMatchStock() {
    const next = {};
    for (const p of products) {
      if (Number(p.stock || 0) > 0) {
        next[p.id] = Math.min(50, Number(p.stock || 0));
      }
    }
    setCounts(next);
  }

  return (
    <div>
      <div className="page-header">
        <div>
          <h1 className="page-title">Barcode Labels (50mm × 25mm)</h1>
          <p className="page-subtitle">
            Choose how many stickers you need for each item and print on a label printer or A4 sheet
          </p>
        </div>
        <div className="header-actions">
          <button type="button" className="btn btn-outline" onClick={fillLowStock}>
            Select Low Stock (5 each)
          </button>
          <button type="button" className="btn btn-outline" onClick={fillMatchStock}>
            1 per Stock Unit
          </button>
          <button type="button" className="btn btn-outline" onClick={() => setCounts({})}>
            Clear
          </button>
          <button
            type="button"
            className="btn btn-primary"
            disabled={stickerQueue.length === 0}
            onClick={() => onPrintLabels(stickerQueue, printMode, shopName)}
          >
            <PrinterIcon size={18} />
            <span>Print {stickerQueue.length} Sticker{stickerQueue.length === 1 ? '' : 's'}</span>
          </button>
        </div>
      </div>

      <div className="card" style={{ marginBottom: 18 }}>
        <div style={{ display: 'flex', gap: 12, flexWrap: 'wrap', alignItems: 'center' }}>
          <input
            type="text"
            className="input"
            style={{ flex: '1 1 260px' }}
            placeholder="Search products to print stickers..."
            value={search}
            onChange={(e) => setSearch(e.target.value)}
          />
          <div style={{ display: 'flex', gap: 8, alignItems: 'center' }}>
            <span className="field-label">Paper Format:</span>
            <button
              type="button"
              className={`btn btn-sm ${printMode === 'a4-sheet' ? 'btn-primary' : 'btn-outline'}`}
              onClick={() => setPrintMode('a4-sheet')}
            >
              A4 Sticker Sheet
            </button>
            <button
              type="button"
              className={`btn btn-sm ${printMode === 'thermal-label' ? 'btn-primary' : 'btn-outline'}`}
              onClick={() => setPrintMode('thermal-label')}
            >
              Thermal Label (50×25mm)
            </button>
          </div>
        </div>
      </div>

      <div style={{ display: 'grid', gridTemplateColumns: 'minmax(0, 1.2fr) minmax(300px, 1fr)', gap: 20, alignItems: 'start' }}>
        <div className="card" style={{ padding: 0, overflow: 'hidden' }}>
          <div className="table-wrap">
            <table className="table">
              <thead>
                <tr>
                  <th>Product</th>
                  <th>MRP</th>
                  <th>Barcode</th>
                  <th style={{ width: 140 }}>Stickers Needed</th>
                </tr>
              </thead>
              <tbody>
                {filteredProducts.map((p) => (
                  <tr key={p.id}>
                    <td>
                      <div style={{ fontWeight: 600 }}>{p.name}</div>
                      <div style={{ fontSize: '0.82rem', color: 'var(--color-text-secondary)' }}>
                        Size: {p.size || '—'} • Stock: {p.stock}
                      </div>
                    </td>
                    <td>₹{Number(p.sellingPrice || 0).toFixed(0)}</td>
                    <td style={{ fontFamily: 'monospace' }}>{p.barcode}</td>
                    <td>
                      <input
                        type="number"
                        min="0"
                        max="200"
                        className="input"
                        style={{ width: 96, minHeight: 38 }}
                        aria-label={`Stickers for ${p.name}`}
                        value={counts[p.id] ?? 0}
                        onChange={(e) => setProductCount(p.id, e.target.value)}
                      />
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>

        <div className="card">
          <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: 12 }}>
            <BarcodeIcon size={20} />
            <h2 style={{ margin: 0, fontSize: '1.1rem', fontWeight: 700 }}>
              Sticker Preview ({stickerQueue.length})
            </h2>
          </div>

          {stickerQueue.length === 0 ? (
            <div className="empty-state" style={{ padding: 28 }}>
              Enter a quantity next to any product on the left to preview its 50mm × 25mm barcode sticker.
            </div>
          ) : (
            <div className="sticker-grid-preview" style={{ maxHeight: 480, overflowY: 'auto' }}>
              {stickerQueue.slice(0, 24).map((entry) => (
                <StickerCard key={entry.key} product={entry.product} shopName={shopName} />
              ))}
              {stickerQueue.length > 24 && (
                <p style={{ fontSize: '0.88rem', color: 'var(--color-text-secondary)', width: '100%' }}>
                  Showing first 24 stickers in preview — all {stickerQueue.length} stickers will print.
                </p>
              )}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}

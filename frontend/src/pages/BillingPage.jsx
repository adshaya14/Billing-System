import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { callBackend } from '../firebase';
import { playErrorBeep, playSuccessBeep } from '../utils/audio';
import { computeCartTotals, formatINR } from '../utils/format';
import ConfirmModal from '../components/ConfirmModal';
import Receipt80mm from '../components/Receipt80mm';
import {
  AlertIcon,
  BarcodeIcon,
  CartIcon,
  CheckCircleIcon,
  PrinterIcon,
  RupeeIcon,
  SearchIcon,
  TrashIcon,
  VolumeIcon,
} from '../components/Icons';

const CART_STORAGE_KEY = 'stepstyle_pos_cart_v1';
const BEEP_STORAGE_KEY = 'stepstyle_pos_beep_v1';

export default function BillingPage({ products, settings, isOnline, onPrintReceipt }) {
  const [cart, setCart] = useState(() => {
    try {
      const saved = localStorage.getItem(CART_STORAGE_KEY);
      return saved ? JSON.parse(saved) : [];
    } catch {
      return [];
    }
  });
  const [scanInput, setScanInput] = useState('');
  const [scanState, setScanState] = useState('idle'); // 'idle' | 'success' | 'error'
  const [scanMessage, setScanMessage] = useState('');
  const [highlightedId, setHighlightedId] = useState(null);

  const [beepEnabled, setBeepEnabled] = useState(() => {
    try {
      const val = localStorage.getItem(BEEP_STORAGE_KEY);
      return val === null ? true : val === 'true';
    } catch {
      return true;
    }
  });

  const [discountType, setDiscountType] = useState('amount');
  const [discountValue, setDiscountValue] = useState('');
  const [paymentMode, setPaymentMode] = useState('Cash');
  const [amountReceived, setAmountReceived] = useState('');

  const [searchModalOpen, setSearchModalOpen] = useState(false);
  const [searchTerm, setSearchTerm] = useState('');
  const [cancelConfirmOpen, setCancelConfirmOpen] = useState(false);
  const [saving, setSaving] = useState(false);
  const [saveError, setSaveError] = useState('');
  const [savedBill, setSavedBill] = useState(null);

  const scanRef = useRef(null);
  const feedbackTimerRef = useRef(null);
  const highlightTimerRef = useRef(null);

  const focusScanBox = useCallback(() => {
    if (searchModalOpen || cancelConfirmOpen || savedBill) return;
    requestAnimationFrame(() => {
      scanRef.current?.focus();
    });
  }, [searchModalOpen, cancelConfirmOpen, savedBill]);

  useEffect(() => {
    try {
      localStorage.setItem(CART_STORAGE_KEY, JSON.stringify(cart));
    } catch {
      // Ignore storage quota issues
    }
  }, [cart]);

  useEffect(() => {
    try {
      localStorage.setItem(BEEP_STORAGE_KEY, String(beepEnabled));
    } catch {
      // Ignore storage issues
    }
  }, [beepEnabled]);

  useEffect(() => {
    focusScanBox();
  }, [focusScanBox]);

  const showScanFeedback = useCallback((state, message) => {
    if (feedbackTimerRef.current) clearTimeout(feedbackTimerRef.current);
    setScanState(state);
    setScanMessage(message);
    feedbackTimerRef.current = setTimeout(() => {
      setScanState('idle');
      setScanMessage('');
    }, 3500);
  }, []);

  const flashRow = useCallback((productId) => {
    if (highlightTimerRef.current) clearTimeout(highlightTimerRef.current);
    setHighlightedId(productId);
    highlightTimerRef.current = setTimeout(() => {
      setHighlightedId(null);
    }, 1050);
  }, []);

  const addProductToCart = useCallback(
    (product) => {
      if (!product) return;
      const available = Number(product.stock || 0);
      if (available <= 0) {
        playErrorBeep(beepEnabled);
        showScanFeedback('error', `${product.name} is out of stock.`);
        focusScanBox();
        return;
      }

      setCart((prev) => {
        const existing = prev.find((item) => item.id === product.id);
        if (existing) {
          if (existing.qty + 1 > available) {
            playErrorBeep(beepEnabled);
            showScanFeedback(
              'error',
              `Only ${available} in stock for ${product.name}.`
            );
            return prev;
          }
          playSuccessBeep(beepEnabled);
          showScanFeedback('success', `${product.name} — Qty updated (${existing.qty + 1})`);
          flashRow(product.id);
          return prev.map((item) =>
            item.id === product.id
              ? { ...item, qty: item.qty + 1, stock: available, sellingPrice: Number(product.sellingPrice) }
              : item
          );
        }

        playSuccessBeep(beepEnabled);
        showScanFeedback('success', `${product.name} added`);
        flashRow(product.id);
        return [
          ...prev,
          {
            id: product.id,
            name: product.name,
            size: product.size || '',
            color: product.color || '',
            barcode: product.barcode,
            sellingPrice: Number(product.sellingPrice || 0),
            gstPercent: Number(product.gstPercent || 0),
            stock: available,
            qty: 1,
          },
        ];
      });
      focusScanBox();
    },
    [beepEnabled, flashRow, focusScanBox, showScanFeedback]
  );

  function handleScanSubmit(e) {
    e.preventDefault();
    const code = scanInput.trim();
    if (!code) {
      focusScanBox();
      return;
    }
    setScanInput('');

    const matched = products.find(
      (p) => String(p.barcode || '').trim().toLowerCase() === code.toLowerCase()
    );
    if (!matched) {
      playErrorBeep(beepEnabled);
      showScanFeedback('error', 'Barcode not found. Search by name instead.');
      focusScanBox();
      return;
    }
    addProductToCart(matched);
  }

  function updateItemQty(productId, nextQtyRaw) {
    const prod = products.find((p) => p.id === productId);
    const maxStock = prod ? Number(prod.stock || 0) : 9999;
    const nextQty = Math.max(1, Math.min(Number(nextQtyRaw || 1), maxStock));
    setCart((prev) =>
      prev.map((item) => (item.id === productId ? { ...item, qty: nextQty } : item))
    );
    focusScanBox();
  }

  function removeItem(productId) {
    setCart((prev) => prev.filter((item) => item.id !== productId));
    focusScanBox();
  }

  const totals = useMemo(
    () => computeCartTotals(cart, discountType, discountValue),
    [cart, discountType, discountValue]
  );

  const cashReceivedNum = Number(amountReceived || 0);
  const changeToReturn =
    paymentMode === 'Cash' && amountReceived !== ''
      ? Math.max(0, cashReceivedNum - totals.total)
      : 0;

  const handleSaveAndPrint = useCallback(async () => {
    setSaveError('');
    if (cart.length === 0) {
      setSaveError('Cart is empty. Scan an item first.');
      focusScanBox();
      return;
    }
    if (!isOnline) {
      setSaveError(
        'You are offline. Your cart is safely saved — please wait for internet to save the bill.'
      );
      return;
    }
    if (paymentMode === 'Cash' && amountReceived !== '' && cashReceivedNum + 0.01 < totals.total) {
      setSaveError('Cash received is less than the Grand Total.');
      return;
    }

    setSaving(true);
    try {
      const payload = {
        items: cart.map((item) => ({ productId: item.id, qty: item.qty })),
        discountType,
        discountValue: Number(discountValue || 0),
        paymentMode,
        amountReceived:
          paymentMode === 'Cash' && amountReceived !== '' ? cashReceivedNum : null,
      };
      const response = await callBackend('create_bill', payload);
      const created = response.data;
      setSavedBill(created);
      setCart([]);
      setDiscountValue('');
      setAmountReceived('');
      onPrintReceipt?.(created);
    } catch (err) {
      const msg =
        err?.message || 'Could not save the bill. Please check stock and try again.';
      setSaveError(msg);
    } finally {
      setSaving(false);
    }
  }, [
    amountReceived,
    cart,
    cashReceivedNum,
    discountType,
    discountValue,
    focusScanBox,
    isOnline,
    onPrintReceipt,
    paymentMode,
    totals.total,
  ]);

  // Keyboard shortcuts: F2 focuses scan box, F9 saves and prints bill
  useEffect(() => {
    function onKeyDown(e) {
      if (e.key === 'F2') {
        e.preventDefault();
        setSearchModalOpen(false);
        scanRef.current?.focus();
      } else if (e.key === 'F9') {
        e.preventDefault();
        if (!saving && !savedBill && cart.length > 0) {
          handleSaveAndPrint();
        }
      }
    }
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [cart.length, handleSaveAndPrint, savedBill, saving]);

  const filteredSearchProducts = useMemo(() => {
    const q = searchTerm.trim().toLowerCase();
    if (!q) return products.slice(0, 25);
    return products
      .filter(
        (p) =>
          String(p.name || '').toLowerCase().includes(q) ||
          String(p.brand || '').toLowerCase().includes(q) ||
          String(p.category || '').toLowerCase().includes(q) ||
          String(p.barcode || '').toLowerCase().includes(q)
      )
      .slice(0, 30);
  }, [products, searchTerm]);

  function startNewBill() {
    setSavedBill(null);
    setSaveError('');
    setScanState('idle');
    setScanMessage('');
    requestAnimationFrame(() => scanRef.current?.focus());
  }

  return (
    <div>
      <div className="page-header">
        <div>
          <h1 className="page-title">Counter Billing</h1>
          <p className="page-subtitle">
            Scan item barcodes to add to bill • Press <strong>F2</strong> to scan,{' '}
            <strong>F9</strong> to save & print
          </p>
        </div>
        <div className="header-actions">
          <button
            type="button"
            className="btn btn-outline"
            onClick={() => {
              setBeepEnabled((b) => !b);
              focusScanBox();
            }}
            aria-pressed={beepEnabled}
          >
            <VolumeIcon muted={!beepEnabled} size={18} />
            <span>Beep: {beepEnabled ? 'On' : 'Off'}</span>
          </button>
          <button
            type="button"
            className="btn btn-outline"
            onClick={() => {
              setSearchTerm('');
              setSearchModalOpen(true);
            }}
          >
            <SearchIcon size={18} />
            <span>Search by name</span>
          </button>
        </div>
      </div>

      {saveError && (
        <div className="alert-banner alert-error" role="alert">
          <span style={{ display: 'inline-flex', alignItems: 'center', gap: 8 }}>
            <AlertIcon size={18} />
            <span>{saveError}</span>
          </span>
          <button type="button" className="btn btn-sm btn-outline" onClick={() => setSaveError('')}>
            Dismiss
          </button>
        </div>
      )}

      <div className="billing-layout">
        {/* Left side: Scan box + Cart Table */}
        <div>
          <form
            onSubmit={handleScanSubmit}
            className={`scan-box ${
              scanState === 'success'
                ? 'scan-success'
                : scanState === 'error'
                ? 'scan-error'
                : ''
            }`}
          >
            {scanState === 'idle' && <div className="scan-laser" aria-hidden="true" />}
            <div className="scan-row">
              <span style={{ color: 'var(--color-primary)', display: 'flex' }}>
                <BarcodeIcon size={28} />
              </span>
              <input
                ref={scanRef}
                type="text"
                className="scan-input"
                placeholder="Scan item barcode"
                aria-label="Scan item barcode"
                value={scanInput}
                onChange={(e) => setScanInput(e.target.value)}
                autoFocus
              />
              <button type="submit" className="btn btn-primary btn-lg">
                Add
              </button>
            </div>

            {scanState !== 'idle' && scanMessage && (
              <div className="scan-feedback">
                <span
                  className="scan-feedback-msg"
                  style={{
                    color:
                      scanState === 'success' ? 'var(--color-success)' : 'var(--color-error)',
                  }}
                >
                  {scanState === 'success' ? (
                    <CheckCircleIcon size={20} />
                  ) : (
                    <AlertIcon size={20} />
                  )}
                  <span>{scanMessage}</span>
                </span>
                {scanState === 'error' && (
                  <button
                    type="button"
                    className="btn btn-sm btn-outline"
                    onClick={() => {
                      setSearchTerm('');
                      setSearchModalOpen(true);
                    }}
                  >
                    <SearchIcon size={16} />
                    <span>Search by name</span>
                  </button>
                )}
              </div>
            )}
          </form>

          <div className="card" style={{ padding: 0, overflow: 'hidden' }}>
            <div
              style={{
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'space-between',
                padding: '14px 18px',
                borderBottom: '1px solid var(--color-border)',
              }}
            >
              <span style={{ display: 'inline-flex', alignItems: 'center', gap: 8, fontWeight: 700 }}>
                <CartIcon size={20} />
                <span>
                  Current Bill Items ({cart.reduce((s, i) => s + i.qty, 0)})
                </span>
              </span>
              {cart.length > 0 && (
                <button
                  type="button"
                  className="btn btn-sm btn-ghost"
                  style={{ color: 'var(--color-error)' }}
                  onClick={() => setCancelConfirmOpen(true)}
                >
                  <TrashIcon size={16} />
                  <span>Cancel bill</span>
                </button>
              )}
            </div>

            {cart.length === 0 ? (
              <div className="empty-state">
                <div style={{ color: 'var(--color-primary)' }}>
                  <BarcodeIcon size={40} />
                </div>
                <div className="empty-state-title">Cart is empty. Scan an item to begin.</div>
                <p style={{ margin: 0, fontSize: '0.92rem' }}>
                  Point the barcode scanner at a product sticker or click &ldquo;Search by name&rdquo;.
                </p>
              </div>
            ) : (
              <div className="table-wrap">
                <table className="table">
                  <thead>
                    <tr>
                      <th>Item</th>
                      <th>Qty</th>
                      <th>Price</th>
                      <th>Line Total</th>
                      <th aria-label="Remove" />
                    </tr>
                  </thead>
                  <tbody>
                    {cart.map((item) => (
                      <tr
                        key={item.id}
                        className={highlightedId === item.id ? 'row-highlight' : ''}
                      >
                        <td>
                          <div style={{ fontWeight: 600 }}>{item.name}</div>
                          <div style={{ fontSize: '0.82rem', color: 'var(--color-text-secondary)' }}>
                            {item.size ? `Size: ${item.size} • ` : ''}
                            GST {item.gstPercent}% • Stock: {item.stock}
                          </div>
                        </td>
                        <td>
                          <div className="qty-control">
                            <button
                              type="button"
                              className="qty-btn"
                              aria-label={`Decrease quantity of ${item.name}`}
                              onClick={() =>
                                item.qty > 1
                                  ? updateItemQty(item.id, item.qty - 1)
                                  : removeItem(item.id)
                              }
                            >
                              -
                            </button>
                            <input
                              type="number"
                              min={1}
                              max={item.stock}
                              className="qty-input"
                              aria-label={`Quantity for ${item.name}`}
                              value={item.qty}
                              onChange={(e) => updateItemQty(item.id, e.target.value)}
                            />
                            <button
                              type="button"
                              className="qty-btn"
                              aria-label={`Increase quantity of ${item.name}`}
                              onClick={() => updateItemQty(item.id, item.qty + 1)}
                              disabled={item.qty >= item.stock}
                            >
                              +
                            </button>
                          </div>
                        </td>
                        <td>{formatINR(item.sellingPrice)}</td>
                        <td style={{ fontWeight: 700 }}>
                          {formatINR(item.sellingPrice * item.qty)}
                        </td>
                        <td>
                          <button
                            type="button"
                            className="btn btn-sm btn-ghost"
                            style={{ color: 'var(--color-error)' }}
                            aria-label={`Remove ${item.name}`}
                            onClick={() => removeItem(item.id)}
                          >
                            <TrashIcon size={18} />
                          </button>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        </div>

        {/* Right side: Totals, Discount, Payment Mode, Save & Print */}
        <div className="card" style={{ position: 'sticky', top: 20 }}>
          <h2 style={{ margin: '0 0 14px', fontSize: '1.15rem', fontWeight: 700 }}>
            Bill Summary
          </h2>

          <div className="summary-row">
            <span style={{ color: 'var(--color-text-secondary)' }}>Subtotal</span>
            <strong>{formatINR(totals.subtotal)}</strong>
          </div>

          <div style={{ margin: '10px 0' }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 6 }}>
              <label className="field-label" htmlFor="discount-input">
                Discount
              </label>
              <div style={{ display: 'flex', gap: 6 }}>
                <button
                  type="button"
                  className={`btn btn-sm ${discountType === 'amount' ? 'btn-primary' : 'btn-outline'}`}
                  onClick={() => setDiscountType('amount')}
                >
                  ₹ Off
                </button>
                <button
                  type="button"
                  className={`btn btn-sm ${discountType === 'percent' ? 'btn-primary' : 'btn-outline'}`}
                  onClick={() => setDiscountType('percent')}
                >
                  % Off
                </button>
              </div>
            </div>
            <input
              id="discount-input"
              type="number"
              min="0"
              step="any"
              className="input"
              placeholder={discountType === 'percent' ? 'e.g. 10 (%)' : 'e.g. 100 (₹)'}
              value={discountValue}
              onChange={(e) => setDiscountValue(e.target.value)}
            />
          </div>

          {totals.discount > 0 && (
            <div className="summary-row" style={{ color: 'var(--color-success)' }}>
              <span>Discount Applied</span>
              <strong>-{formatINR(totals.discount)}</strong>
            </div>
          )}

          <div className="summary-row">
            <span style={{ color: 'var(--color-text-secondary)' }}>GST</span>
            <strong>{formatINR(totals.gst)}</strong>
          </div>

          <div className="grand-total-box">
            <span className="grand-total-label">Grand Total</span>
            <span className="grand-total-value">{formatINR(totals.total)}</span>
          </div>

          <div>
            <div className="field-label">Payment Mode</div>
            <div className="payment-pills">
              {['Cash', 'UPI', 'Card'].map((mode) => (
                <button
                  key={mode}
                  type="button"
                  className={`payment-pill ${paymentMode === mode ? 'selected' : ''}`}
                  onClick={() => setPaymentMode(mode)}
                >
                  <RupeeIcon size={16} />
                  <span>{mode}</span>
                </button>
              ))}
            </div>
          </div>

          {paymentMode === 'Cash' && (
            <div
              style={{
                background: 'var(--color-bg)',
                padding: 12,
                borderRadius: 'var(--radius-sm)',
                marginBottom: 14,
              }}
            >
              <div className="field">
                <label className="field-label" htmlFor="cash-received">
                  Cash Received (₹)
                </label>
                <input
                  id="cash-received"
                  type="number"
                  min="0"
                  step="any"
                  className="input"
                  placeholder="Enter cash given by customer"
                  value={amountReceived}
                  onChange={(e) => setAmountReceived(e.target.value)}
                />
                <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap', marginTop: 4 }}>
                  {[Math.ceil(totals.total), 500, 1000, 2000]
                    .filter((v, idx, arr) => v > 0 && arr.indexOf(v) === idx)
                    .map((quickAmt) => (
                      <button
                        key={quickAmt}
                        type="button"
                        className="btn btn-sm btn-outline"
                        onClick={() => setAmountReceived(String(quickAmt))}
                      >
                        ₹{quickAmt}
                      </button>
                    ))}
                </div>
              </div>
              {amountReceived !== '' && (
                <div
                  style={{
                    display: 'flex',
                    justifyContent: 'space-between',
                    marginTop: 10,
                    fontSize: '1.05rem',
                    fontWeight: 700,
                    color:
                      cashReceivedNum + 0.01 < totals.total
                        ? 'var(--color-error)'
                        : 'var(--color-success)',
                  }}
                >
                  <span>
                    {cashReceivedNum + 0.01 < totals.total
                      ? 'Short Amount'
                      : 'Change to Return'}
                  </span>
                  <span>
                    {cashReceivedNum + 0.01 < totals.total
                      ? formatINR(totals.total - cashReceivedNum)
                      : formatINR(changeToReturn)}
                  </span>
                </div>
              )}
            </div>
          )}

          <button
            type="button"
            className="btn btn-primary btn-lg"
            style={{ width: '100%' }}
            disabled={saving || cart.length === 0}
            onClick={handleSaveAndPrint}
          >
            <PrinterIcon size={20} />
            <span>{saving ? 'Saving bill...' : 'Save and print bill (F9)'}</span>
          </button>
        </div>
      </div>

      {/* Backup Search by Name Modal */}
      {searchModalOpen && (
        <div className="modal-backdrop" role="dialog" aria-modal="true" aria-label="Search product by name">
          <div className="modal-card" style={{ maxWidth: 660 }}>
            <div className="modal-header">
              <h2 className="modal-title">Search Product by Name</h2>
              <button
                type="button"
                className="btn btn-sm btn-outline"
                onClick={() => {
                  setSearchModalOpen(false);
                  requestAnimationFrame(() => scanRef.current?.focus());
                }}
              >
                Close
              </button>
            </div>
            <input
              type="text"
              className="input"
              placeholder="Type shoe name, brand, category, or barcode..."
              value={searchTerm}
              onChange={(e) => setSearchTerm(e.target.value)}
              autoFocus
            />
            <div style={{ marginTop: 14, maxHeight: 360, overflowY: 'auto' }}>
              {filteredSearchProducts.length === 0 ? (
                <div className="empty-state" style={{ padding: 24 }}>
                  No matching products found.
                </div>
              ) : (
                <table className="table">
                  <thead>
                    <tr>
                      <th>Product</th>
                      <th>Price</th>
                      <th>Stock</th>
                      <th />
                    </tr>
                  </thead>
                  <tbody>
                    {filteredSearchProducts.map((p) => (
                      <tr key={p.id}>
                        <td>
                          <div style={{ fontWeight: 600 }}>{p.name}</div>
                          <div style={{ fontSize: '0.82rem', color: 'var(--color-text-secondary)' }}>
                            {p.category} • {p.barcode}
                          </div>
                        </td>
                        <td style={{ fontWeight: 700 }}>{formatINR(p.sellingPrice)}</td>
                        <td>
                          {p.stock <= 0 ? (
                            <span className="badge badge-error">Out of stock</span>
                          ) : p.stock <= p.lowStockLevel ? (
                            <span className="badge badge-warning">{p.stock} left</span>
                          ) : (
                            <span>{p.stock}</span>
                          )}
                        </td>
                        <td>
                          <button
                            type="button"
                            className="btn btn-sm btn-primary"
                            disabled={p.stock <= 0}
                            onClick={() => {
                              addProductToCart(p);
                              setSearchModalOpen(false);
                            }}
                          >
                            Add
                          </button>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              )}
            </div>
          </div>
        </div>
      )}

      {/* Confirm Cancel Bill */}
      <ConfirmModal
        open={cancelConfirmOpen}
        title="Cancel current bill?"
        message="This will remove all items from the current cart. No bill will be saved and stock will not change."
        confirmLabel="Yes, clear cart"
        cancelLabel="Keep billing"
        onConfirm={() => {
          setCart([]);
          setDiscountValue('');
          setAmountReceived('');
          setCancelConfirmOpen(false);
          requestAnimationFrame(() => scanRef.current?.focus());
        }}
        onCancel={() => {
          setCancelConfirmOpen(false);
          requestAnimationFrame(() => scanRef.current?.focus());
        }}
      />

      {/* Saved Bill Confirmation + Print Option */}
      {savedBill && (
        <div className="modal-backdrop" role="dialog" aria-modal="true" aria-label="Bill saved">
          <div className="modal-card" style={{ maxWidth: 480 }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: 12, marginBottom: 14 }}>
              <span className="badge badge-success" style={{ padding: '10px' }}>
                <CheckCircleIcon size={24} />
              </span>
              <div>
                <h2 className="modal-title">Bill saved — {savedBill.billNumber}</h2>
                <p style={{ margin: '2px 0 0', color: 'var(--color-text-secondary)' }}>
                  Total: <strong>{formatINR(savedBill.total)}</strong> • Paid via{' '}
                  {savedBill.paymentMode}
                </p>
              </div>
            </div>

            <div style={{ maxHeight: 340, overflowY: 'auto', padding: 8, background: 'var(--color-bg)', borderRadius: 8 }}>
              <Receipt80mm bill={savedBill} settings={settings} />
            </div>

            <div className="modal-actions" style={{ justifyContent: 'space-between' }}>
              <button
                type="button"
                className="btn btn-outline"
                onClick={() => onPrintReceipt?.(savedBill)}
              >
                <PrinterIcon size={18} />
                <span>Print receipt</span>
              </button>
              <button type="button" className="btn btn-primary btn-lg" onClick={startNewBill}>
                Start new bill
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  addDoc,
  collection,
  deleteDoc,
  doc,
  onSnapshot,
  orderBy,
  query,
  serverTimestamp,
  where,
} from 'firebase/firestore';
import { db, verifyAdminCredentials } from '../firebase';
import { createBillInFirestore, hashPinSha256 } from '../services/posService';
import { playErrorBeep, playSuccessBeep } from '../utils/audio';
import { computeCartTotals, formatDateTime, formatINR, round2 } from '../utils/format';
import ConfirmModal from '../components/ConfirmModal';
import Receipt80mm from '../components/Receipt80mm';
import CameraScannerModal from '../components/CameraScannerModal';
import {
  AlertIcon,
  BarcodeIcon,
  CameraIcon,
  CartIcon,
  CheckCircleIcon,
  PauseIcon,
  PlusIcon,
  PrinterIcon,
  RupeeIcon,
  SearchIcon,
  ShieldIcon,
  TrashIcon,
  UndoIcon,
  VolumeIcon,
} from '../components/Icons';

const CART_STORAGE_KEY = 'stepstyle_pos_cart_v1';
const BEEP_STORAGE_KEY = 'stepstyle_pos_beep_v1';
const AUTO_PRINT_STORAGE_KEY = 'stepstyle_pos_auto_print_v1';
const INPUT_MODE_STORAGE_KEY = 'kanaku_pos_billing_input_mode_v1';
const CASH_NOTE_VALUES = [10, 20, 50, 100, 200, 500, 2000];
const MAX_SEARCH_RESULTS = 10;
const MAX_RECENT_SESSION_ITEMS = 8;

function escapeRegExp(str) {
  return String(str).replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

function normalizeQuery(str) {
  return String(str || '').trim().toLowerCase().replace(/\s+/g, ' ');
}

function buildProductSearchIndex(products) {
  return (products || []).map((p) => {
    const barcodeNorm = String(p.barcode || '').trim().toLowerCase();
    return {
      product: p,
      nameNorm: String(p.name || '').toLowerCase(),
      brandNorm: String(p.brand || '').toLowerCase(),
      categoryNorm: String(p.category || '').toLowerCase(),
      sizeNorm: String(p.size || '').toLowerCase(),
      colorNorm: String(p.color || '').toLowerCase(),
      barcodeNorm,
      barcodeTail6: barcodeNorm.slice(-6),
    };
  });
}

function rankAndFilterProducts(indexEntries, rawQuery, limit = MAX_SEARCH_RESULTS) {
  const normalized = normalizeQuery(rawQuery);
  if (!normalized) return [];
  const tokens = normalized.split(' ').filter(Boolean);
  if (tokens.length === 0) return [];

  const matches = [];
  for (let i = 0; i < indexEntries.length; i += 1) {
    const e = indexEntries[i];
    let allMatched = true;
    let allInName = true;

    for (let t = 0; t < tokens.length; t += 1) {
      const tok = tokens[t];
      const inName = e.nameNorm.includes(tok);
      if (!inName) allInName = false;
      const inBarcodeTail = tok.length >= 4 && e.barcodeTail6.includes(tok);
      const exactBarcode = tok.length >= 4 && e.barcodeNorm === tok;
      const matched =
        inName ||
        e.brandNorm.includes(tok) ||
        e.categoryNorm.includes(tok) ||
        e.sizeNorm.includes(tok) ||
        e.colorNorm.includes(tok) ||
        inBarcodeTail ||
        exactBarcode;
      if (!matched) {
        allMatched = false;
        break;
      }
    }
    if (!allMatched) continue;

    let rank = 2;
    if (e.nameNorm.startsWith(normalized)) {
      rank = 0;
    } else if (e.nameNorm.includes(normalized) || allInName) {
      rank = 1;
    }

    matches.push({ entry: e, rank });
  }

  matches.sort((a, b) => {
    if (a.rank !== b.rank) return a.rank - b.rank;
    const cmpName = a.entry.nameNorm.localeCompare(b.entry.nameNorm);
    if (cmpName !== 0) return cmpName;
    return a.entry.sizeNorm.localeCompare(b.entry.sizeNorm);
  });

  return matches.slice(0, limit).map((m) => m.entry.product);
}

function HighlightMatch({ text, queryText }) {
  const source = String(text || '');
  const tokens = normalizeQuery(queryText)
    .split(' ')
    .filter(Boolean)
    .sort((a, b) => b.length - a.length);
  if (!source || tokens.length === 0) return source;
  const pattern = new RegExp(`(${tokens.map(escapeRegExp).join('|')})`, 'gi');
  const parts = source.split(pattern);
  const tokenSet = new Set(tokens);
  return parts.map((part, idx) =>
    tokenSet.has(part.toLowerCase()) ? (
      <mark key={`${idx}-${part}`} className="bs-highlight">
        {part}
      </mark>
    ) : (
      <React.Fragment key={`${idx}-${part}`}>{part}</React.Fragment>
    )
  );
}

function ProductSearchResultsList({
  listboxId,
  listRef,
  headerLabel = '',
  results,
  queryText,
  activeIdx,
  setActiveIdx,
  cartQtyMap,
  onSelect,
  onQuickAdd,
  showEmptyHint = false,
}) {
  return (
    <div
      id={listboxId}
      ref={listRef}
      role="listbox"
      aria-label="Matching products"
      className="bs-results-panel"
    >
      {headerLabel && results.length > 0 && (
        <div className="bs-results-header">{headerLabel}</div>
      )}

      {showEmptyHint ? (
        <div className="bs-empty-box">
          <span>
            Type a product name, brand, size, color, or the last 4–6 digits of its barcode.
          </span>
        </div>
      ) : results.length === 0 ? (
        <div className="bs-empty-box">
          <span>No product found</span>
          <button
            type="button"
            className="btn btn-sm btn-primary"
            onClick={onQuickAdd}
          >
            <PlusIcon size={16} />
            <span>Quick add as manual item</span>
          </button>
        </div>
      ) : (
        results.map((p, idx) => {
          const stockNum = Number(p.stock || 0);
          const lowNum = Number(p.lowStockLevel ?? 5);
          const isOutOfStock = stockNum <= 0;
          const isLowStock = stockNum > 0 && stockNum <= lowNum;
          const inCartQty = cartQtyMap.get(p.id) || 0;
          const isHighlighted = idx === activeIdx;
          const variantMeta = [p.size ? `Size ${p.size}` : '', p.color, p.brand]
            .filter(Boolean)
            .join(' • ');

          return (
            <div
              key={p.id}
              id={`${listboxId}-opt-${p.id}`}
              data-result-idx={idx}
              role="option"
              aria-selected={isHighlighted}
              aria-disabled={isOutOfStock}
              className={`bs-result-row ${isHighlighted ? 'is-active' : ''} ${
                isOutOfStock ? 'is-disabled' : ''
              }`}
              onMouseEnter={() => setActiveIdx(idx)}
              onClick={() => {
                if (!isOutOfStock) {
                  onSelect(p);
                }
              }}
            >
              <div className="bs-result-main">
                <div className="bs-result-title">
                  <span>
                    <HighlightMatch text={p.name} queryText={queryText} />
                  </span>
                  {inCartQty > 0 && (
                    <span className="bs-in-cart-pill">×{inCartQty}</span>
                  )}
                </div>
                <div className="bs-result-meta">
                  {variantMeta && (
                    <span>
                      <HighlightMatch text={variantMeta} queryText={queryText} />
                    </span>
                  )}
                  {p.category && (
                    <span className="bs-cat-chip">
                      <HighlightMatch text={p.category} queryText={queryText} />
                    </span>
                  )}
                </div>
              </div>

              <div className="bs-result-right">
                <div className="bs-result-price-col">
                  <strong style={{ fontSize: '0.94rem' }}>
                    {formatINR(p.sellingPrice)}
                  </strong>
                  {isOutOfStock ? (
                    <span className="badge badge-error" style={{ fontSize: '0.7rem', padding: '1px 6px' }}>
                      Out of stock
                    </span>
                  ) : isLowStock ? (
                    <span className="badge badge-warning" style={{ fontSize: '0.7rem', padding: '1px 6px' }}>
                      {stockNum} left
                    </span>
                  ) : (
                    <span className="badge badge-success" style={{ fontSize: '0.7rem', padding: '1px 6px' }}>
                      {stockNum} in stock
                    </span>
                  )}
                </div>
                <button
                  type="button"
                  className="btn btn-primary bs-add-plus-btn"
                  disabled={isOutOfStock}
                  aria-label={`Add ${p.name} to bill`}
                  onClick={(e) => {
                    e.stopPropagation();
                    if (!isOutOfStock) {
                      onSelect(p);
                    }
                  }}
                >
                  +
                </button>
              </div>
            </div>
          );
        })
      )}
    </div>
  );
}

const BILLING_SEARCH_STYLES = `
.bs-mode-row {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 10px;
  margin-top: -6px;
  margin-bottom: 12px;
}
.bs-segmented {
  display: inline-grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  padding: 3px;
  background: var(--color-surface);
  border: 1px solid var(--color-border-strong);
  border-radius: 10px;
  gap: 3px;
}
.bs-seg-btn {
  min-height: 36px;
  padding: 0 14px;
  border: none;
  border-radius: 7px;
  background: transparent;
  color: var(--color-text-secondary);
  font-weight: 600;
  font-size: 0.9rem;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  gap: 6px;
  cursor: pointer;
  transition: background-color 150ms ease, color 150ms ease;
}
.bs-seg-btn:focus-visible {
  outline: 2px solid var(--color-primary);
  outline-offset: 1px;
}
.bs-seg-btn.is-active {
  background: var(--color-primary);
  color: #ffffff;
}
.bs-search-box {
  position: relative;
  overflow: visible;
  z-index: 20;
}
.bs-search-input-wrap {
  position: relative;
  flex: 1;
  min-width: 0;
  display: flex;
  align-items: center;
}
.bs-search-input {
  padding-right: 40px;
}
.bs-search-clear {
  position: absolute;
  right: 6px;
  width: 34px;
  height: 34px;
  border-radius: 8px;
  border: none;
  background: transparent;
  color: var(--color-text-secondary);
  font-size: 1.2rem;
  line-height: 1;
  cursor: pointer;
  display: inline-flex;
  align-items: center;
  justify-content: center;
}
.bs-search-clear:hover {
  background: var(--color-bg);
  color: var(--color-text);
}
.bs-results-panel {
  margin-top: 10px;
  border: 1px solid var(--color-border-strong);
  border-radius: var(--radius-sm);
  background: var(--color-surface);
  max-height: 340px;
  overflow-y: auto;
  box-shadow: var(--shadow-sm);
}
.bs-results-header {
  padding: 6px 12px;
  font-size: 0.78rem;
  font-weight: 700;
  text-transform: uppercase;
  letter-spacing: 0.04em;
  color: var(--color-text-secondary);
  background: var(--color-bg);
  border-bottom: 1px solid var(--color-border);
}
.bs-result-row {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 10px;
  padding: 8px 12px;
  min-height: 54px;
  border-bottom: 1px solid var(--color-border);
  cursor: pointer;
  transition: background-color 120ms ease;
}
.bs-result-row:last-child {
  border-bottom: none;
}
.bs-result-row:hover:not(.is-disabled),
.bs-result-row.is-active:not(.is-disabled) {
  background: var(--color-primary-soft);
}
.bs-result-row.is-active {
  box-shadow: inset 3px 0 0 var(--color-primary);
}
.bs-result-row.is-disabled {
  opacity: 0.56;
  cursor: not-allowed;
  background: var(--color-bg);
}
.bs-result-main {
  flex: 1;
  min-width: 0;
}
.bs-result-title {
  font-weight: 600;
  font-size: 0.95rem;
  color: var(--color-text);
  display: flex;
  align-items: center;
  gap: 6px;
  flex-wrap: wrap;
}
.bs-result-meta {
  display: flex;
  align-items: center;
  gap: 6px;
  flex-wrap: wrap;
  margin-top: 2px;
  font-size: 0.8rem;
  color: var(--color-text-secondary);
}
.bs-cat-chip {
  display: inline-block;
  padding: 1px 7px;
  border-radius: 999px;
  background: var(--color-bg);
  border: 1px solid var(--color-border);
  font-size: 0.74rem;
  font-weight: 600;
  color: var(--color-text-secondary);
}
.bs-in-cart-pill {
  display: inline-block;
  padding: 1px 7px;
  border-radius: 999px;
  background: var(--color-primary);
  color: #ffffff;
  font-size: 0.72rem;
  font-weight: 700;
}
.bs-result-right {
  display: flex;
  align-items: center;
  gap: 8px;
  flex-shrink: 0;
}
.bs-result-price-col {
  text-align: right;
  display: flex;
  flex-direction: column;
  align-items: flex-end;
  gap: 2px;
}
.bs-add-plus-btn {
  min-width: 44px;
  min-height: 44px;
  width: 44px;
  height: 44px;
  padding: 0;
  border-radius: 10px;
  font-size: 1.2rem;
  font-weight: 700;
  flex-shrink: 0;
}
.bs-highlight {
  background: #fef08a;
  color: inherit;
  padding: 0 2px;
  border-radius: 3px;
}
.bs-empty-box {
  padding: 14px 12px;
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 10px;
  flex-wrap: wrap;
  font-size: 0.9rem;
  color: var(--color-text-secondary);
}
.sr-only-live {
  position: absolute;
  width: 1px;
  height: 1px;
  overflow: hidden;
  clip: rect(0, 0, 0, 0);
  white-space: nowrap;
}
@media (max-width: 767.98px) {
  .bs-mode-row {
    margin-top: 0;
    margin-bottom: 0;
    gap: 8px;
    flex-shrink: 0;
  }
  .bs-segmented {
    width: 100%;
  }
  .bs-seg-btn {
    min-height: 36px;
    font-size: 0.86rem;
    padding: 0 8px;
  }
  .bs-results-panel {
    margin-top: 6px;
    max-height: min(40dvh, 270px);
    -webkit-overflow-scrolling: touch;
  }
  .bs-result-row {
    min-height: 56px;
    padding: 8px 10px;
    gap: 8px;
  }
  .bs-result-title {
    font-size: 0.9rem;
  }
}
`;

function getSmartCashSuggestions(total) {
  const t = round2(Number(total || 0));
  if (t <= 0) return [];
  const nextAbove = (step) => {
    const cand = Math.ceil((t + 0.01) / step) * step;
    return cand > t ? cand : cand + step;
  };
  const candidates = [];
  if (t < 100) {
    candidates.push(nextAbove(10), nextAbove(50), 100, 500);
  } else if (t < 500) {
    candidates.push(nextAbove(50), nextAbove(100), nextAbove(200), 500, 1000);
  } else if (t < 2000) {
    candidates.push(nextAbove(100), nextAbove(500), nextAbove(1000), 2000);
  } else {
    const n500 = nextAbove(500);
    candidates.push(n500, n500 + 500, nextAbove(1000), nextAbove(1000) + 1000, 5000);
  }
  const unique = [];
  const seen = new Set([Math.round(t)]);
  for (const val of candidates) {
    const rounded = Math.round(val);
    if (rounded > t && !seen.has(rounded)) {
      seen.add(rounded);
      unique.push(rounded);
    }
  }
  return unique.sort((a, b) => a - b).slice(0, 3);
}

const PaymentPanel = React.memo(function PaymentPanel({
  inputIdSuffix,
  total,
  splitMode,
  onToggleSplitMode,
  paymentMode,
  onSelectPaymentMode,
  amountReceived,
  onChangeAmountReceived,
  onAddCashNote,
  onBackspaceCash,
  onClearCash,
  cashReceivedNum,
  changeToReturn,
  isCashShort,
  paymentReference,
  onChangePaymentReference,
  paymentParts,
  onUpdateSplitPart,
  onAddSplitPart,
  onRemoveSplitPart,
  splitPaymentsSum,
  onEnterSave,
  fourModeRow = false,
}) {
  const suggestions = useMemo(() => getSmartCashSuggestions(total), [total]);
  const exactVal = round2(total);
  const shortAmount = round2(Math.max(0, total - cashReceivedNum));

  return (
    <div>
      {!fourModeRow && (
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 8 }}>
          <span className="field-label">Payment Mode</span>
          <button
            type="button"
            className="btn btn-sm btn-outline"
            onClick={onToggleSplitMode}
          >
            {splitMode ? 'Single Payment' : 'Split Payment (Cash + UPI)'}
          </button>
        </div>
      )}

      {fourModeRow ? (
        <div className="payment-pills cols-4">
          {['Cash', 'UPI', 'Card'].map((mode) => (
            <button
              key={mode}
              type="button"
              className={`payment-pill ${!splitMode && paymentMode === mode ? 'selected' : ''}`}
              onClick={() => {
                if (splitMode) onToggleSplitMode();
                onSelectPaymentMode(mode);
              }}
            >
              <span>{mode}</span>
            </button>
          ))}
          <button
            type="button"
            className={`payment-pill ${splitMode ? 'selected' : ''}`}
            onClick={() => {
              if (!splitMode) onToggleSplitMode();
            }}
          >
            <span>Split</span>
          </button>
        </div>
      ) : null}

      {!splitMode ? (
        <>
          {!fourModeRow && (
            <div className="payment-pills">
              {['Cash', 'UPI', 'Card'].map((mode) => (
                <button
                  key={mode}
                  type="button"
                  className={`payment-pill ${paymentMode === mode ? 'selected' : ''}`}
                  onClick={() => onSelectPaymentMode(mode)}
                >
                  <RupeeIcon size={16} />
                  <span>{mode}</span>
                </button>
              ))}
            </div>
          )}

          {paymentMode === 'Cash' ? (
            <div className="cash-panel-box">
              <div className="field">
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                  <label className="field-label" htmlFor={`cash-received-${inputIdSuffix}`}>
                    Amount received (₹)
                  </label>
                  <button
                    type="button"
                    className="btn btn-sm btn-ghost"
                    style={{ minHeight: 28, padding: '0 8px' }}
                    disabled={amountReceived === ''}
                    onClick={onClearCash}
                  >
                    Clear
                  </button>
                </div>

                <input
                  id={`cash-received-${inputIdSuffix}`}
                  type="text"
                  inputMode="numeric"
                  className="input"
                  placeholder="Leave empty for exact payment"
                  value={amountReceived}
                  onChange={(e) => {
                    const cleaned = e.target.value.replace(/[^0-9.]/g, '');
                    const parts = cleaned.split('.');
                    const normalized =
                      parts.length > 2 ? `${parts[0]}.${parts.slice(1).join('')}` : cleaned;
                    onChangeAmountReceived(normalized);
                  }}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter') {
                      e.preventDefault();
                      onEnterSave();
                    }
                  }}
                />

                {exactVal > 0 && (
                  <div className="cash-suggestions-row" aria-label="Cash amount suggestions">
                    <button
                      type="button"
                      className={`cash-suggestion-btn ${
                        amountReceived !== '' && Math.abs(cashReceivedNum - exactVal) < 0.01
                          ? 'active'
                          : ''
                      }`}
                      onClick={() => onChangeAmountReceived(String(exactVal))}
                    >
                      Exact ({formatINR(exactVal)})
                    </button>
                    {suggestions.map((amt) => (
                      <button
                        key={amt}
                        type="button"
                        className={`cash-suggestion-btn ${
                          amountReceived !== '' && Math.abs(cashReceivedNum - amt) < 0.01
                            ? 'active'
                            : ''
                        }`}
                        onClick={() => onChangeAmountReceived(String(amt))}
                      >
                        {formatINR(amt).replace(/\.00$/, '')}
                      </button>
                    ))}
                  </div>
                )}

                <div className="cash-notes-row" aria-label="Add cash notes">
                  {CASH_NOTE_VALUES.map((note) => (
                    <button
                      key={note}
                      type="button"
                      className="cash-note-btn"
                      onClick={() => onAddCashNote(note)}
                    >
                      +{note}
                    </button>
                  ))}
                  <button
                    type="button"
                    className="cash-note-btn"
                    aria-label="Backspace cash amount"
                    disabled={amountReceived === ''}
                    onClick={onBackspaceCash}
                  >
                    ⌫
                  </button>
                </div>
              </div>

              <div
                className={`cash-change-highlight ${
                  amountReceived === ''
                    ? ''
                    : isCashShort
                    ? 'is-short'
                    : 'is-ok'
                }`}
              >
                {amountReceived === '' ? (
                  <>
                    <span style={{ color: 'var(--color-text-secondary)', fontWeight: 600, fontSize: '0.9rem' }}>
                      Exact payment (empty)
                    </span>
                    <span style={{ color: 'var(--color-text-secondary)', fontWeight: 700 }}>
                      Change: ₹0.00
                    </span>
                  </>
                ) : isCashShort ? (
                  <>
                    <span style={{ fontWeight: 700, color: 'var(--color-error)' }}>
                      Short by
                    </span>
                    <span className="cash-change-amount" style={{ color: 'var(--color-error)' }}>
                      {formatINR(shortAmount)}
                    </span>
                  </>
                ) : (
                  <>
                    <span style={{ fontWeight: 700, color: 'var(--color-success)' }}>
                      Change to return
                    </span>
                    <span className="cash-change-amount" style={{ color: 'var(--color-success)' }}>
                      {formatINR(changeToReturn)}
                    </span>
                  </>
                )}
              </div>
            </div>
          ) : (
            <div className="digital-collect-box">
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 8 }}>
                <span style={{ fontWeight: 700, color: 'var(--color-primary)', fontSize: '1.02rem' }}>
                  Collect {formatINR(total)} by {paymentMode}
                </span>
              </div>
              <div className="field">
                <label
                  className="field-label"
                  htmlFor={`pay-ref-${inputIdSuffix}`}
                  style={{ fontSize: '0.82rem' }}
                >
                  Reference / last 4 digits (optional)
                </label>
                <input
                  id={`pay-ref-${inputIdSuffix}`}
                  type="text"
                  className="input"
                  style={{ minHeight: 38 }}
                  placeholder={paymentMode === 'UPI' ? 'e.g. UPI ref (optional)' : 'e.g. last 4 digits (optional)'}
                  value={paymentReference}
                  onChange={(e) => onChangePaymentReference(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter') {
                      e.preventDefault();
                      onEnterSave();
                    }
                  }}
                />
              </div>
            </div>
          )}
        </>
      ) : (
        <div
          style={{
            background: 'var(--color-bg)',
            padding: 12,
            borderRadius: 'var(--radius-sm)',
            margin: '10px 0 14px',
            display: 'flex',
            flexDirection: 'column',
            gap: 8,
          }}
        >
          {paymentParts.map((part, idx) => (
            <div key={idx} style={{ display: 'flex', gap: 8, alignItems: 'center' }}>
              <select
                className="select"
                style={{ width: 110, minHeight: 40 }}
                value={part.mode}
                onChange={(e) => onUpdateSplitPart(idx, { mode: e.target.value })}
              >
                <option value="Cash">Cash</option>
                <option value="UPI">UPI</option>
                <option value="Card">Card</option>
              </select>
              <input
                type="text"
                inputMode="numeric"
                className="input"
                style={{ minHeight: 40 }}
                placeholder="Amount (₹)"
                value={part.amount}
                onChange={(e) => {
                  const cleaned = e.target.value.replace(/[^0-9.]/g, '');
                  const pieces = cleaned.split('.');
                  const val = pieces.length > 2 ? `${pieces[0]}.${pieces.slice(1).join('')}` : cleaned;
                  onUpdateSplitPart(idx, { amount: val });
                }}
              />
              {paymentParts.length > 2 && (
                <button
                  type="button"
                  className="btn btn-sm btn-ghost"
                  onClick={() => onRemoveSplitPart(idx)}
                >
                  <TrashIcon size={16} />
                </button>
              )}
            </div>
          ))}
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginTop: 4 }}>
            <button
              type="button"
              className="btn btn-sm btn-outline"
              onClick={onAddSplitPart}
            >
              <PlusIcon size={14} /> Add mode
            </button>
            <span
              style={{
                fontWeight: 700,
                fontSize: '0.9rem',
                color:
                  Math.abs(splitPaymentsSum - total) <= 0.05
                    ? 'var(--color-success)'
                    : 'var(--color-error)',
              }}
            >
              Paid: {formatINR(splitPaymentsSum)} / {formatINR(total)}
            </span>
          </div>
        </div>
      )}
    </div>
  );
});

const FALLBACK_CATEGORIES = [
  'Shoes',
  'Sandals and Slippers',
  'Belts',
  'Caps',
  'Socks',
  'Shoe Care',
  'Perfumes and Deodorants',
  'Wallets and Bags',
  'Other Accessories',
];

export default function BillingPage({
  products,
  categories,
  customers,
  settings,
  userProfile,
  isOnline,
  onPrintReceipt,
}) {
  const [cart, setCart] = useState(() => {
    try {
      const saved = localStorage.getItem(CART_STORAGE_KEY);
      return saved ? JSON.parse(saved) : [];
    } catch {
      return [];
    }
  });
  const [undoStack, setUndoStack] = useState([]);
  const [pendingQty, setPendingQty] = useState(1);

  const [scanInput, setScanInput] = useState('');
  const [scanState, setScanState] = useState('idle');
  const [scanMessage, setScanMessage] = useState('');
  const [highlightedId, setHighlightedId] = useState(null);

  const [beepEnabled, setBeepEnabled] = useState(() => {
    try {
      const val = localStorage.getItem(BEEP_STORAGE_KEY);
      if (val !== null) return val === 'true';
    } catch {
      // ignore
    }
    return settings?.defaultBeepEnabled !== false;
  });

  const [discountType, setDiscountType] = useState('amount');
  const [discountValue, setDiscountValue] = useState('');

  // Optional customer info (collapsed by default)
  const [showCustomerFields, setShowCustomerFields] = useState(false);
  const [customerMobile, setCustomerMobile] = useState('');
  const [customerName, setCustomerName] = useState('');

  // Split payments state (default Cash)
  const [splitMode, setSplitMode] = useState(false);
  const [paymentMode, setPaymentMode] = useState('Cash');
  const [amountReceived, setAmountReceived] = useState('');
  const [paymentReference, setPaymentReference] = useState('');
  const [mobilePaySheetOpen, setMobilePaySheetOpen] = useState(false);
  const [expandedCartItemId, setExpandedCartItemId] = useState(null);
  const sheetTouchStartYRef = useRef(null);
  const [paymentParts, setPaymentParts] = useState([
    { mode: 'Cash', amount: '' },
    { mode: 'UPI', amount: '' },
  ]);

  // Held bills
  const [heldBills, setHeldBills] = useState([]);
  const [heldModalOpen, setHeldModalOpen] = useState(false);

  // Entry mode: Scan (default) vs Type-ahead Search
  const [inputMode, setInputMode] = useState(() => {
    try {
      const saved = localStorage.getItem(INPUT_MODE_STORAGE_KEY);
      return saved === 'search' ? 'search' : 'scan';
    } catch {
      return 'scan';
    }
  });
  const [searchQuery, setSearchQuery] = useState('');
  const [debouncedQuery, setDebouncedQuery] = useState('');
  const [debouncedScanQuery, setDebouncedScanQuery] = useState('');
  const [activeResultIdx, setActiveResultIdx] = useState(0);
  const [scanActiveIdx, setScanActiveIdx] = useState(0);
  const [recentProductIds, setRecentProductIds] = useState([]);

  // Modals: Quick Add, Camera Scanner, Clear Cart, Admin Approval, View Saved Bill
  const [quickAddOpen, setQuickAddOpen] = useState(false);
  const [quickCategory, setQuickCategory] = useState('Shoes');
  const [quickName, setQuickName] = useState('');
  const [quickPrice, setQuickPrice] = useState('');
  const [quickQty, setQuickQty] = useState('1');
  const [cameraOpen, setCameraOpen] = useState(false);

  const [cancelConfirmOpen, setCancelConfirmOpen] = useState(false);
  const [approvalModalOpen, setApprovalModalOpen] = useState(false);
  const [approvalMethod, setApprovalMethod] = useState('pin');
  const [approvalPin, setApprovalPin] = useState('');
  const [approvalEmail, setApprovalEmail] = useState('');
  const [approvalPassword, setApprovalPassword] = useState('');
  const [approvalError, setApprovalError] = useState('');

  const [saving, setSaving] = useState(false);
  const [saveError, setSaveError] = useState('');
  const [savedToastBill, setSavedToastBill] = useState(null);
  const [viewBillModal, setViewBillModal] = useState(null);

  const scanRef = useRef(null);
  const searchInputRef = useRef(null);
  const resultsListRef = useRef(null);
  const scanResultsListRef = useRef(null);
  const feedbackTimerRef = useRef(null);
  const highlightTimerRef = useRef(null);
  const toastTimerRef = useRef(null);
  const keyTimesRef = useRef([]);
  const pastedRef = useRef(false);
  const searchKeyTimesRef = useRef([]);
  const searchPastedRef = useRef(false);
  const lastScanRef = useRef({ code: '', time: 0 });

  const pricesIncludeGst = settings?.pricesIncludeGst !== false;
  const maxCashierDiscount = Number(settings?.maxCashierDiscountPercent ?? 10);
  const defaultGstPercent = Number(settings?.defaultGstPercent ?? 12);
  const isAdmin = userProfile?.role === 'admin';

  const categoryOptions = useMemo(() => {
    const names = (categories || []).map((c) => c.name).filter(Boolean);
    return names.length > 0 ? names : FALLBACK_CATEGORIES;
  }, [categories]);

  useEffect(() => {
    if (!userProfile?.uid) return undefined;
    const q = isAdmin
      ? query(collection(db, 'heldBills'), orderBy('createdAt', 'desc'))
      : query(
          collection(db, 'heldBills'),
          where('cashierId', '==', userProfile.uid),
          orderBy('createdAt', 'desc')
        );
    return onSnapshot(q, (snap) => {
      setHeldBills(snap.docs.map((d) => ({ id: d.id, ...d.data() })));
    });
  }, [isAdmin, userProfile?.uid]);

  const anyModalOpen =
    quickAddOpen ||
    cameraOpen ||
    cancelConfirmOpen ||
    heldModalOpen ||
    approvalModalOpen ||
    mobilePaySheetOpen ||
    Boolean(viewBillModal);

  const focusScanBox = useCallback(() => {
    if (anyModalOpen) return;
    requestAnimationFrame(() => {
      if (inputMode === 'search') {
        searchInputRef.current?.focus({ preventScroll: true });
      } else {
        scanRef.current?.focus({ preventScroll: true });
      }
    });
  }, [anyModalOpen, inputMode]);

  useEffect(() => {
    try {
      localStorage.setItem(INPUT_MODE_STORAGE_KEY, inputMode);
    } catch {
      // ignore
    }
  }, [inputMode]);

  useEffect(() => {
    if (!searchQuery) {
      setDebouncedQuery('');
      return undefined;
    }
    const timer = setTimeout(() => {
      setDebouncedQuery(searchQuery);
    }, 150);
    return () => clearTimeout(timer);
  }, [searchQuery]);

  useEffect(() => {
    const trimmed = scanInput.trim();
    if (!trimmed || /^\d+\*$/.test(trimmed)) {
      setDebouncedScanQuery('');
      return undefined;
    }
    const timer = setTimeout(() => {
      setDebouncedScanQuery(scanInput);
    }, 150);
    return () => clearTimeout(timer);
  }, [scanInput]);

  useEffect(() => {
    try {
      localStorage.setItem(CART_STORAGE_KEY, JSON.stringify(cart));
    } catch {
      // ignore
    }
  }, [cart]);

  useEffect(() => {
    try {
      localStorage.setItem(BEEP_STORAGE_KEY, String(beepEnabled));
    } catch {
      // ignore
    }
  }, [beepEnabled]);

  useEffect(() => {
    focusScanBox();
  }, [focusScanBox]);

  useEffect(() => {
    const clean = customerMobile.replace(/\D+/g, '');
    if (clean.length >= 10 && Array.isArray(customers)) {
      const matched = customers.find((c) => c.mobile === clean || c.id === clean);
      if (matched?.name && !customerName) {
        setCustomerName(matched.name);
      }
    }
  }, [customerMobile, customerName, customers]);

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
    (product, qtyToAdd = 1, keepFocus = true) => {
      if (!product) return;
      const available = Number(product.stock || 0);
      if (available <= 0) {
        playErrorBeep(beepEnabled);
        showScanFeedback('error', `${product.name} is out of stock.`);
        if (keepFocus) focusScanBox();
        return;
      }

      const existingInCart = cart.find((item) => item.id === product.id);
      const currentQty = existingInCart ? existingInCart.qty : 0;
      if (currentQty + qtyToAdd > available) {
        playErrorBeep(beepEnabled);
        showScanFeedback('error', `Only ${available} in stock for ${product.name}.`);
        if (keepFocus) focusScanBox();
        return;
      }

      setCart((prev) => {
        const existing = prev.find((item) => item.id === product.id);
        if (existing) {
          const updatedItem = {
            ...existing,
            qty: existing.qty + qtyToAdd,
            stock: available,
            sellingPrice: Number(product.sellingPrice),
          };
          const others = prev.filter((item) => item.id !== product.id);
          return [updatedItem, ...others];
        }
        const newItem = {
          id: product.id,
          name: product.name,
          category: product.category || '',
          size: product.size || '',
          color: product.color || '',
          barcode: product.barcode,
          sellingPrice: Number(product.sellingPrice || 0),
          gstPercent: Number(product.gstPercent || 0),
          stock: available,
          qty: qtyToAdd,
          discountType: 'amount',
          discountValue: 0,
          noBarcode: false,
        };
        return [newItem, ...prev];
      });

      setUndoStack((prev) => [...prev.slice(-29), { id: product.id, qtyAdded: qtyToAdd }]);
      setRecentProductIds((prev) => [product.id, ...prev.filter((id) => id !== product.id)].slice(0, MAX_RECENT_SESSION_ITEMS));
      playSuccessBeep(beepEnabled);
      showScanFeedback(
        'success',
        existingInCart
          ? `${product.name} — Qty updated (${currentQty + qtyToAdd})`
          : qtyToAdd > 1
          ? `${product.name} ×${qtyToAdd} added`
          : `${product.name} added`
      );
      flashRow(product.id);
      if (keepFocus) focusScanBox();
    },
    [beepEnabled, cart, flashRow, focusScanBox, showScanFeedback]
  );

  const handleUndoLastScan = useCallback(() => {
    if (undoStack.length === 0) return;
    const lastAction = undoStack[undoStack.length - 1];
    setUndoStack((prev) => prev.slice(0, -1));
    setCart((prev) => {
      const target = prev.find((it) => it.id === lastAction.id);
      if (!target) return prev;
      if (target.qty <= lastAction.qtyAdded) {
        return prev.filter((it) => it.id !== lastAction.id);
      }
      return prev.map((it) =>
        it.id === lastAction.id ? { ...it, qty: it.qty - lastAction.qtyAdded } : it
      );
    });
    showScanFeedback('success', 'Undid last scan.');
    focusScanBox();
  }, [focusScanBox, showScanFeedback, undoStack]);

  const searchIndex = useMemo(() => buildProductSearchIndex(products), [products]);

  const processScanCode = useCallback(
    (rawCode, fromButtonClick = false, keepFocus = true) => {
      let cleanCode = String(rawCode || '').trim();
      if (!cleanCode) {
        if (keepFocus) focusScanBox();
        return;
      }

      // Check multiplier format: "3*" alone sets pendingQty; "3*BARCODE_OR_NAME" applies immediately
      const multOnlyMatch = cleanCode.match(/^(\d+)\*$/);
      if (multOnlyMatch) {
        const mult = Math.max(1, Math.min(999, parseInt(multOnlyMatch[1], 10)));
        setPendingQty(mult);
        setScanInput('');
        setDebouncedScanQuery('');
        keyTimesRef.current = [];
        pastedRef.current = false;
        showScanFeedback('success', `Next scan will add ×${mult}`);
        if (keepFocus) focusScanBox();
        return;
      }

      let qtyToAdd = pendingQty;
      const inlineMultMatch = cleanCode.match(/^(\d+)\*(.+)$/);
      if (inlineMultMatch) {
        qtyToAdd = Math.max(1, Math.min(999, parseInt(inlineMultMatch[1], 10)));
        cleanCode = inlineMultMatch[2].trim();
      }

      // Duplicate scan debounce (300ms)
      const now = Date.now();
      if (
        lastScanRef.current.code === cleanCode &&
        now - lastScanRef.current.time < 300
      ) {
        setScanInput('');
        setDebouncedScanQuery('');
        return;
      }

      // Detect whether entry looks like a fast USB scanner burst
      const times = keyTimesRef.current;
      const wasPasted = pastedRef.current;
      keyTimesRef.current = [];
      pastedRef.current = false;

      let avgGap = 0;
      if (times.length >= 2) {
        let totalGap = 0;
        for (let i = 1; i < times.length; i += 1) {
          totalGap += times[i] - times[i - 1];
        }
        avgGap = totalGap / (times.length - 1);
      }
      const isScannerBurst = !fromButtonClick && !wasPasted && times.length >= 4 && avgGap <= 120;

      // Exact barcode match always wins immediately
      const exactMatched = products.find(
        (p) => String(p.barcode || '').trim().toLowerCase() === cleanCode.toLowerCase()
      );
      if (exactMatched) {
        lastScanRef.current = { code: cleanCode, time: now };
        setScanInput('');
        setDebouncedScanQuery('');
        setPendingQty(1);
        addProductToCart(exactMatched, qtyToAdd, keepFocus);
        return;
      }

      // If not a fast barcode scanner burst, allow selecting highlighted typed search match
      if (!isScannerBurst) {
        const typedMatches = rankAndFilterProducts(searchIndex, cleanCode, MAX_SEARCH_RESULTS);
        const chosen = typedMatches[scanActiveIdx] || typedMatches[0];
        if (chosen) {
          if (Number(chosen.stock || 0) <= 0) {
            playErrorBeep(beepEnabled);
            showScanFeedback('error', `${chosen.name} is out of stock.`);
            if (keepFocus) focusScanBox();
            return;
          }
          setScanInput('');
          setDebouncedScanQuery('');
          setScanActiveIdx(0);
          setPendingQty(1);
          addProductToCart(chosen, qtyToAdd, keepFocus);
          return;
        }
      }

      lastScanRef.current = { code: cleanCode, time: now };
      setScanInput('');
      setDebouncedScanQuery('');
      setPendingQty(1);
      playErrorBeep(beepEnabled);
      showScanFeedback(
        'error',
        isScannerBurst
          ? 'Barcode not found. Search by name instead.'
          : `No product found matching "${cleanCode}".`
      );
      if (keepFocus) focusScanBox();
    },
    [
      addProductToCart,
      beepEnabled,
      focusScanBox,
      pendingQty,
      products,
      scanActiveIdx,
      searchIndex,
      showScanFeedback,
    ]
  );

  const parsedScanSearch = useMemo(() => {
    const trimmed = debouncedScanQuery.trim();
    if (!trimmed) return { mult: 1, text: '' };
    const inlineMultMatch = trimmed.match(/^(\d+)\*(.+)$/);
    if (inlineMultMatch) {
      return {
        mult: Math.max(1, Math.min(999, parseInt(inlineMultMatch[1], 10))),
        text: inlineMultMatch[2].trim(),
      };
    }
    return { mult: 1, text: trimmed };
  }, [debouncedScanQuery]);

  const scanTypeAheadResults = useMemo(() => {
    if (!parsedScanSearch.text) return [];
    return rankAndFilterProducts(searchIndex, parsedScanSearch.text, MAX_SEARCH_RESULTS);
  }, [parsedScanSearch.text, searchIndex]);

  useEffect(() => {
    setScanActiveIdx(0);
  }, [scanTypeAheadResults]);

  useEffect(() => {
    if (inputMode !== 'scan' || !scanResultsListRef.current) return;
    const activeEl = scanResultsListRef.current.querySelector(`[data-result-idx="${scanActiveIdx}"]`);
    activeEl?.scrollIntoView({ block: 'nearest' });
  }, [inputMode, scanActiveIdx]);

  const handleSelectScanSuggestion = useCallback(
    (product) => {
      if (!product) return;
      if (Number(product.stock || 0) <= 0) {
        playErrorBeep(beepEnabled);
        showScanFeedback('error', `${product.name} is out of stock.`);
        focusScanBox();
        return;
      }
      const qtyToAdd = parsedScanSearch.mult > 1 ? parsedScanSearch.mult : pendingQty;
      addProductToCart(product, qtyToAdd, true);
      setPendingQty(1);
      setScanInput('');
      setDebouncedScanQuery('');
      setScanActiveIdx(0);
      keyTimesRef.current = [];
      pastedRef.current = false;
    },
    [addProductToCart, beepEnabled, focusScanBox, parsedScanSearch.mult, pendingQty, showScanFeedback]
  );

  function handleScanKeyDown(e) {
    if (e.key === 'ArrowDown' && scanTypeAheadResults.length > 0) {
      e.preventDefault();
      setScanActiveIdx((prev) => (prev + 1) % scanTypeAheadResults.length);
      return;
    }
    if (e.key === 'ArrowUp' && scanTypeAheadResults.length > 0) {
      e.preventDefault();
      setScanActiveIdx(
        (prev) => (prev - 1 + scanTypeAheadResults.length) % scanTypeAheadResults.length
      );
      return;
    }
    if (e.key === 'Escape' && scanInput.length > 0) {
      e.preventDefault();
      e.stopPropagation();
      setScanInput('');
      setDebouncedScanQuery('');
      setScanActiveIdx(0);
      keyTimesRef.current = [];
      return;
    }
    if (e.key === 'Enter') return;
    if (e.key.length === 1) {
      keyTimesRef.current.push(Date.now());
      if (keyTimesRef.current.length > 40) {
        keyTimesRef.current.shift();
      }
    }
  }

  function handleScanSubmit(e) {
    e.preventDefault();
    processScanCode(scanInput, false, true);
  }

  function updateItemQty(productId, nextQtyRaw) {
    const itemInCart = cart.find((c) => c.id === productId);
    const maxStock = itemInCart?.noBarcode
      ? 9999
      : products.find((p) => p.id === productId)?.stock ?? 9999;
    const nextQty = Math.max(1, Math.min(Number(nextQtyRaw || 1), Number(maxStock)));
    setCart((prev) =>
      prev.map((item) => (item.id === productId ? { ...item, qty: nextQty } : item))
    );
    focusScanBox();
  }

  function updateItemDiscount(productId, field, value) {
    setCart((prev) =>
      prev.map((item) => (item.id === productId ? { ...item, [field]: value } : item))
    );
  }

  function removeItem(productId) {
    setCart((prev) => prev.filter((item) => item.id !== productId));
    focusScanBox();
  }

  function handleQuickAddSubmit(e) {
    e.preventDefault();
    const priceNum = round2(Number(quickPrice || 0));
    const qtyNum = Math.max(1, Math.floor(Number(quickQty || 1)));
    if (priceNum <= 0) return;

    const itemId = `manual-${Date.now()}`;
    const displayName = quickName.trim() || `${quickCategory} (No barcode)`;
    const newItem = {
      id: itemId,
      name: displayName,
      category: quickCategory,
      size: '',
      color: '',
      barcode: '',
      sellingPrice: priceNum,
      gstPercent: defaultGstPercent,
      stock: 9999,
      qty: qtyNum,
      discountType: 'amount',
      discountValue: 0,
      noBarcode: true,
    };

    setCart((prev) => [newItem, ...prev]);
    setUndoStack((prev) => [...prev.slice(-29), { id: itemId, qtyAdded: qtyNum }]);
    playSuccessBeep(beepEnabled);
    showScanFeedback('success', `${displayName} added`);
    flashRow(itemId);
    setQuickName('');
    setQuickPrice('');
    setQuickQty('1');
    setSearchQuery('');
    setDebouncedQuery('');
    setQuickAddOpen(false);
  }

  const totals = useMemo(
    () => computeCartTotals(cart, discountType, discountValue, pricesIncludeGst),
    [cart, discountType, discountValue, pricesIncludeGst]
  );

  // Keep 2-part split payment second part synced to (Total - First part) if total changes
  useEffect(() => {
    if (!splitMode) return;
    setPaymentParts((prev) => {
      if (prev.length !== 2 || prev[0].amount === '') return prev;
      const firstNum = Number(prev[0].amount || 0);
      const nextSecond = String(Math.max(0, round2(totals.total - firstNum)));
      if (prev[1].amount === nextSecond) return prev;
      return [prev[0], { ...prev[1], amount: nextSecond }];
    });
  }, [splitMode, totals.total]);

  const splitPaymentsSum = useMemo(
    () =>
      round2(
        paymentParts.reduce((s, p) => s + Math.max(0, Number(p.amount || 0)), 0)
      ),
    [paymentParts]
  );

  const cashReceivedNum = Number(amountReceived || 0);
  const isCashShort =
    !splitMode &&
    paymentMode === 'Cash' &&
    amountReceived !== '' &&
    cashReceivedNum + 0.01 < totals.total;
  const isSplitInvalid =
    splitMode && Math.abs(splitPaymentsSum - totals.total) > 0.05;
  const isSaveDisabled = saving || cart.length === 0 || isCashShort || isSplitInvalid;

  const changeToReturn =
    !splitMode && paymentMode === 'Cash' && amountReceived !== ''
      ? Math.max(0, round2(cashReceivedNum - totals.total))
      : 0;

  function showSavedToast(bill) {
    if (toastTimerRef.current) clearTimeout(toastTimerRef.current);
    setSavedToastBill(bill);
    toastTimerRef.current = setTimeout(() => {
      setSavedToastBill(null);
    }, 3000);
  }

  const submitBillToServer = useCallback(
    async (adminApproval = null) => {
      setSaving(true);
      setSaveError('');
      try {
        const cleanMobile = customerMobile.replace(/\D+/g, '');
        const payments = splitMode
          ? paymentParts
              .filter((p) => Number(p.amount || 0) > 0)
              .map((p) => ({ mode: p.mode, amount: round2(Number(p.amount)) }))
          : [
              {
                mode: paymentMode,
                amount: totals.total,
                ...(paymentMode === 'Cash' && amountReceived !== ''
                  ? { receivedAmount: cashReceivedNum }
                  : {}),
              },
            ];

        const payload = {
          items: cart.map((item) => ({
            productId: item.id,
            qty: item.qty,
            discountType: item.discountType || 'amount',
            discountValue: Number(item.discountValue || 0),
            ...(item.noBarcode
              ? {
                  noBarcode: true,
                  name: item.name,
                  category: item.category || 'Other Accessories',
                  price: Number(item.sellingPrice || 0),
                  gstPercent: Number(item.gstPercent || 0),
                }
              : {}),
          })),
          discountType,
          discountValue: Number(discountValue || 0),
          payments,
          amountReceived: paymentMode === 'Cash' && amountReceived !== '' ? cashReceivedNum : null,
          customer:
            cleanMobile || customerName.trim()
              ? { mobile: cleanMobile, name: customerName.trim() }
              : null,
        };

        const created = await createBillInFirestore({
          payload,
          staff: {
            uid: userProfile?.uid,
            name: userProfile?.name || userProfile?.email || 'Cashier',
            email: userProfile?.email || '',
            role: userProfile?.role || 'cashier',
          },
          approvalInfo: adminApproval,
        });

        // 1. Show "Bill #... saved" toast for 3 seconds with Reprint & View bill
        showSavedToast(created);

        // 2. Open 80mm receipt print preview (no page reload)
        let shouldAutoPrint = true;
        try {
          const ap = localStorage.getItem(AUTO_PRINT_STORAGE_KEY);
          if (ap !== null) shouldAutoPrint = ap === 'true';
        } catch {
          // ignore
        }
        if (shouldAutoPrint) {
          onPrintReceipt?.(created);
        }

        // 3. Clear cart, reset discount/amountReceived/customer fields, payment = Cash, focus scan box without scroll
        setCart([]);
        setUndoStack([]);
        setPendingQty(1);
        setDiscountValue('');
        setAmountReceived('');
        setPaymentReference('');
        setPaymentMode('Cash');
        setCustomerMobile('');
        setCustomerName('');
        setShowCustomerFields(false);
        setSplitMode(false);
        setMobilePaySheetOpen(false);
        setApprovalModalOpen(false);
        setApprovalPin('');
        setApprovalPassword('');

        requestAnimationFrame(() => scanRef.current?.focus({ preventScroll: true }));
      } catch (err) {
        // Keep the cart intact and show the exact reason it failed
        const msg = err?.message || 'Could not save the bill. Please check stock and try again.';
        setSaveError(msg);
      } finally {
        setSaving(false);
      }
    },
    [
      amountReceived,
      cart,
      cashReceivedNum,
      customerMobile,
      customerName,
      discountType,
      discountValue,
      onPrintReceipt,
      paymentMode,
      paymentParts,
      splitMode,
      totals.total,
      userProfile?.email,
      userProfile?.name,
      userProfile?.role,
      userProfile?.uid,
    ]
  );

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

    const cleanMobile = customerMobile.replace(/\D+/g, '');
    if (cleanMobile && (cleanMobile.length < 10 || cleanMobile.length > 15)) {
      setSaveError('Customer mobile number must be 10–15 digits (or leave it blank).');
      return;
    }

    if (splitMode) {
      if (Math.abs(splitPaymentsSum - totals.total) > 0.05) {
        setSaveError(
          `Split payments (${formatINR(splitPaymentsSum)}) must equal Grand Total (${formatINR(totals.total)}).`
        );
        return;
      }
    } else if (
      paymentMode === 'Cash' &&
      amountReceived !== '' &&
      cashReceivedNum + 0.01 < totals.total
    ) {
      setSaveError('Cash received is less than the Grand Total.');
      return;
    }

    if (!isAdmin && totals.effectiveDiscountPercent > maxCashierDiscount + 0.01) {
      setApprovalError('');
      setApprovalModalOpen(true);
      return;
    }

    await submitBillToServer(null);
  }, [
    amountReceived,
    cart.length,
    cashReceivedNum,
    customerMobile,
    focusScanBox,
    isAdmin,
    isOnline,
    maxCashierDiscount,
    paymentMode,
    splitMode,
    splitPaymentsSum,
    submitBillToServer,
    totals.effectiveDiscountPercent,
    totals.total,
  ]);

  async function handleAdminApprovalSubmit(e) {
    e.preventDefault();
    setApprovalError('');
    if (approvalMethod === 'pin') {
      const enteredPin = approvalPin.trim();
      if (!enteredPin) {
        setApprovalError('Enter Owner approval PIN.');
        return;
      }
      const savedHash = settings?.adminApprovalPinHash || '';
      if (!savedHash) {
        setApprovalError(
          'Owner approval PIN has not been saved yet. Use the Admin Password tab or have Owner save Settings once.'
        );
        return;
      }
      const enteredHash = await hashPinSha256(enteredPin);
      if (enteredHash !== savedHash) {
        setApprovalError('Incorrect Owner approval PIN.');
        return;
      }
      await submitBillToServer({ method: 'pin', approverName: 'Owner PIN' });
    } else {
      const emailToCheck = approvalEmail.trim() || 'owner@stepstyle.local';
      if (!approvalPassword) {
        setApprovalError('Enter Admin password.');
        return;
      }
      try {
        const approvalInfo = await verifyAdminCredentials(emailToCheck, approvalPassword);
        await submitBillToServer(approvalInfo);
      } catch (err) {
        setApprovalError(err?.message || 'Incorrect Admin email or password.');
      }
    }
  }

  async function handleHoldBill() {
    if (cart.length === 0) return;
    if (!isOnline) {
      setSaveError('Connect to internet to park a held bill in Firestore.');
      return;
    }
    try {
      await addDoc(collection(db, 'heldBills'), {
        cashierId: userProfile.uid,
        cashierName: userProfile.name || userProfile.email,
        items: cart.map((it) => ({
          id: it.id,
          name: it.name,
          category: it.category || '',
          size: it.size || '',
          color: it.color || '',
          barcode: it.barcode || '',
          sellingPrice: Number(it.sellingPrice || 0),
          gstPercent: Number(it.gstPercent || 0),
          qty: Number(it.qty || 1),
          discountType: it.discountType || 'amount',
          discountValue: Number(it.discountValue || 0),
          noBarcode: Boolean(it.noBarcode),
        })),
        customerName: customerName.trim(),
        customerMobile: customerMobile.replace(/\D+/g, ''),
        discountType,
        discountValue: Number(discountValue || 0),
        note: `Held at ${new Date().toLocaleTimeString('en-IN')}`,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
      setCart([]);
      setUndoStack([]);
      setDiscountValue('');
      setCustomerMobile('');
      setCustomerName('');
      setShowCustomerFields(false);
      showScanFeedback('success', 'Bill put on hold. You can resume it anytime.');
      focusScanBox();
    } catch (err) {
      setSaveError(err?.message || 'Could not hold bill.');
    }
  }

  async function handleResumeHeldBill(held) {
    const refreshedItems = (held.items || []).map((item) => {
      if (item.noBarcode) {
        return { ...item, stock: 9999 };
      }
      const live = products.find((p) => p.id === item.id);
      return {
        ...item,
        stock: live ? Number(live.stock || 0) : 99,
        sellingPrice: live ? Number(live.sellingPrice || 0) : Number(item.sellingPrice || 0),
      };
    });
    setCart(refreshedItems);
    setUndoStack([]);
    setCustomerName(held.customerName || '');
    setCustomerMobile(held.customerMobile || '');
    setShowCustomerFields(Boolean(held.customerName || held.customerMobile));
    setDiscountType(held.discountType || 'amount');
    setDiscountValue(held.discountValue ? String(held.discountValue) : '');
    await deleteDoc(doc(db, 'heldBills', held.id));
    setHeldModalOpen(false);
    showScanFeedback('success', 'Held bill resumed.');
    requestAnimationFrame(() => scanRef.current?.focus({ preventScroll: true }));
  }

  const handleToggleSplitMode = useCallback(() => {
    setSplitMode((s) => {
      const next = !s;
      if (next) {
        const half = Math.floor(totals.total / 2);
        setPaymentParts([
          { mode: 'Cash', amount: half > 0 ? String(half) : '' },
          { mode: 'UPI', amount: half > 0 ? String(round2(totals.total - half)) : String(round2(totals.total)) },
        ]);
      } else {
        setPaymentMode('Cash');
        setAmountReceived('');
      }
      return next;
    });
  }, [totals.total]);

  const handleSelectPaymentMode = useCallback((mode) => {
    setPaymentMode(mode);
    setSaveError('');
    if (mode === 'Cash') {
      setAmountReceived('');
    }
  }, []);

  const handleAddCashNote = useCallback((note) => {
    setSaveError('');
    setAmountReceived((prev) => {
      const nextVal = round2(Number(prev || 0) + note);
      return String(nextVal);
    });
  }, []);

  const handleBackspaceCash = useCallback(() => {
    setSaveError('');
    setAmountReceived((prev) => String(prev || '').slice(0, -1));
  }, []);

  const handleClearCash = useCallback(() => {
    setSaveError('');
    setAmountReceived('');
  }, []);

  const handleUpdateSplitPart = useCallback(
    (idx, patch) => {
      setPaymentParts((prev) => {
        const next = prev.map((p, i) => (i === idx ? { ...p, ...patch } : p));
        if (next.length === 2 && idx === 0 && Object.prototype.hasOwnProperty.call(patch, 'amount')) {
          const raw = patch.amount;
          if (raw === '') {
            next[1] = { ...next[1], amount: '' };
          } else {
            const firstNum = Number(raw || 0);
            next[1] = { ...next[1], amount: String(Math.max(0, round2(totals.total - firstNum))) };
          }
        }
        return next;
      });
    },
    [totals.total]
  );

  const handleAddSplitPart = useCallback(() => {
    setPaymentParts((prev) => [...prev, { mode: 'Card', amount: '' }]);
  }, []);

  const handleRemoveSplitPart = useCallback((idx) => {
    setPaymentParts((prev) => prev.filter((_, i) => i !== idx));
  }, []);

  const cartQtyMap = useMemo(() => {
    const map = new Map();
    for (const item of cart) {
      map.set(item.id, (map.get(item.id) || 0) + Number(item.qty || 0));
    }
    return map;
  }, [cart]);

  const recentSessionProducts = useMemo(() => {
    if (recentProductIds.length === 0) return [];
    const byId = new Map(products.map((p) => [p.id, p]));
    return recentProductIds
      .map((id) => byId.get(id))
      .filter(Boolean)
      .slice(0, MAX_RECENT_SESSION_ITEMS);
  }, [products, recentProductIds]);

  const filteredSearchProducts = useMemo(() => {
    const trimmed = debouncedQuery.trim();
    if (!trimmed) return recentSessionProducts;
    return rankAndFilterProducts(searchIndex, trimmed, MAX_SEARCH_RESULTS);
  }, [debouncedQuery, recentSessionProducts, searchIndex]);

  useEffect(() => {
    setActiveResultIdx(0);
  }, [filteredSearchProducts, searchQuery, inputMode]);

  useEffect(() => {
    if (inputMode !== 'search' || !resultsListRef.current) return;
    const activeEl = resultsListRef.current.querySelector(`[data-result-idx="${activeResultIdx}"]`);
    activeEl?.scrollIntoView({ block: 'nearest' });
  }, [activeResultIdx, inputMode]);

  const switchInputMode = useCallback((nextMode, prefillText = '') => {
    setInputMode(nextMode);
    if (nextMode === 'search') {
      if (typeof prefillText === 'string' && prefillText) {
        setSearchQuery(prefillText);
        setDebouncedQuery(prefillText);
      }
      searchKeyTimesRef.current = [];
      searchPastedRef.current = false;
      requestAnimationFrame(() => {
        searchInputRef.current?.focus({ preventScroll: true });
      });
    } else {
      setSearchQuery('');
      setDebouncedQuery('');
      requestAnimationFrame(() => {
        scanRef.current?.focus({ preventScroll: true });
      });
    }
  }, []);

  const handleSelectSearchProduct = useCallback(
    (product) => {
      if (!product) return;
      if (Number(product.stock || 0) <= 0) {
        playErrorBeep(beepEnabled);
        showScanFeedback('error', `${product.name} is out of stock.`);
        requestAnimationFrame(() => {
          searchInputRef.current?.focus({ preventScroll: true });
        });
        return;
      }
      addProductToCart(product, pendingQty, true);
      setPendingQty(1);
      setSearchQuery('');
      setDebouncedQuery('');
      setActiveResultIdx(0);
      searchKeyTimesRef.current = [];
      searchPastedRef.current = false;
      requestAnimationFrame(() => {
        searchInputRef.current?.focus({ preventScroll: true });
      });
    },
    [addProductToCart, beepEnabled, pendingQty, showScanFeedback]
  );

  function handleSearchKeyDown(e) {
    if (e.key === 'ArrowDown') {
      e.preventDefault();
      if (filteredSearchProducts.length > 0) {
        setActiveResultIdx((prev) => (prev + 1) % filteredSearchProducts.length);
      }
      return;
    }
    if (e.key === 'ArrowUp') {
      e.preventDefault();
      if (filteredSearchProducts.length > 0) {
        setActiveResultIdx(
          (prev) => (prev - 1 + filteredSearchProducts.length) % filteredSearchProducts.length
        );
      }
      return;
    }
    if (e.key === 'Escape') {
      e.preventDefault();
      e.stopPropagation();
      searchKeyTimesRef.current = [];
      if (searchQuery.length > 0) {
        setSearchQuery('');
        setDebouncedQuery('');
        setActiveResultIdx(0);
      } else {
        switchInputMode('scan');
      }
      return;
    }
    if (e.key === 'Enter') {
      e.preventDefault();
      const times = searchKeyTimesRef.current;
      const wasPasted = searchPastedRef.current;
      const rawVal = searchQuery.trim();
      searchKeyTimesRef.current = [];
      searchPastedRef.current = false;

      // USB barcode scanner burst detection while in Search mode
      if (!wasPasted && times.length >= 6 && rawVal && !rawVal.includes(' ')) {
        let totalGap = 0;
        for (let i = 1; i < times.length; i += 1) {
          totalGap += times[i] - times[i - 1];
        }
        const avgGap = totalGap / (times.length - 1);
        if (avgGap <= 55) {
          setSearchQuery('');
          setDebouncedQuery('');
          processScanCode(rawVal, true, true);
          return;
        }
      }

      const liveMatches = rawVal
        ? rankAndFilterProducts(searchIndex, rawVal, MAX_SEARCH_RESULTS)
        : recentSessionProducts;
      const chosen = liveMatches[activeResultIdx] || liveMatches[0];
      if (chosen) {
        handleSelectSearchProduct(chosen);
      }
      return;
    }
    if (e.key.length === 1) {
      searchKeyTimesRef.current.push(Date.now());
      if (searchKeyTimesRef.current.length > 40) {
        searchKeyTimesRef.current.shift();
      }
    }
  }

  // Keyboard shortcuts: F2 scan mode, F3 search mode, Esc back to scan, F9 save & print, Ctrl+Z undo
  useEffect(() => {
    function onKeyDown(e) {
      if (e.key === 'F2') {
        e.preventDefault();
        switchInputMode('scan');
      } else if (e.key === 'F3') {
        e.preventDefault();
        switchInputMode('search');
      } else if (e.key === 'Escape' && inputMode === 'search' && !anyModalOpen) {
        e.preventDefault();
        if (searchQuery.length > 0 && document.activeElement === searchInputRef.current) {
          setSearchQuery('');
          setDebouncedQuery('');
          setActiveResultIdx(0);
        } else {
          switchInputMode('scan');
        }
      } else if (e.key === 'F9') {
        e.preventDefault();
        if (!saving && cart.length > 0) {
          handleSaveAndPrint();
        }
      } else if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'z') {
        const activeTag = document.activeElement?.tagName?.toLowerCase();
        const isScanOrSearch =
          document.activeElement === scanRef.current ||
          (document.activeElement === searchInputRef.current && !searchQuery);
        if (isScanOrSearch || (activeTag !== 'input' && activeTag !== 'textarea')) {
          if (undoStack.length > 0) {
            e.preventDefault();
            handleUndoLastScan();
          }
        }
      }
    }
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [
    anyModalOpen,
    cart.length,
    handleSaveAndPrint,
    handleUndoLastScan,
    inputMode,
    saving,
    searchQuery,
    switchInputMode,
    undoStack.length,
  ]);

  return (
    <div className="billing-page-wrap">
      <style>{BILLING_SEARCH_STYLES}</style>
      <div className="page-header billing-page-header">
        <div>
          <h1 className="page-title">Counter Billing</h1>
          <p className="page-subtitle">
            Scan item barcodes
            <span className="hide-on-mobile">
              {' '}
              • <strong>F2</strong> scan, <strong>F3</strong> search, <strong>F9</strong> save & print,{' '}
              <strong>Ctrl+Z</strong> undo
            </span>{' '}
            • {pricesIncludeGst ? 'MRP incl. GST' : 'Excl. GST'}
          </p>
        </div>
        <div className="header-actions billing-actions-row">
          <button
            type="button"
            className="btn btn-outline"
            onClick={() => setCameraOpen(true)}
          >
            <CameraIcon size={18} />
            <span className="hide-on-mobile">Scan with camera</span>
            <span className="mobile-only-inline">Camera</span>
          </button>
          <button
            type="button"
            className="btn btn-outline"
            onClick={() => {
              setQuickCategory(categoryOptions[0] || 'Shoes');
              setQuickName('');
              setQuickPrice('');
              setQuickQty('1');
              setQuickAddOpen(true);
            }}
          >
            <PlusIcon size={18} />
            <span>Quick add</span>
          </button>
          <button
            type="button"
            className="btn btn-outline"
            onClick={() => setHeldModalOpen(true)}
          >
            <PauseIcon size={18} />
            <span className="hide-on-mobile">Held Bills ({heldBills.length})</span>
            <span className="mobile-only-inline">Held ({heldBills.length})</span>
          </button>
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
        </div>
      </div>

      {/* 3-second "Bill saved" toast with Reprint + View bill */}
      {savedToastBill && (
        <div className="saved-bill-toast" role="status">
          <span style={{ display: 'inline-flex', alignItems: 'center', gap: 8 }}>
            <CheckCircleIcon size={20} />
            <span>
              Bill #{savedToastBill.billNumber} saved ({formatINR(savedToastBill.total)})
            </span>
          </span>
          <div style={{ display: 'flex', gap: 8 }}>
            <button
              type="button"
              className="btn btn-sm btn-outline"
              onClick={() => onPrintReceipt?.(savedToastBill)}
            >
              <PrinterIcon size={15} />
              <span>Reprint</span>
            </button>
            <button
              type="button"
              className="btn btn-sm btn-primary"
              onClick={() => {
                if (toastTimerRef.current) clearTimeout(toastTimerRef.current);
                setViewBillModal(savedToastBill);
                setSavedToastBill(null);
              }}
            >
              View bill
            </button>
          </div>
        </div>
      )}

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
        {/* Left side: Scan / Type-ahead Search box + Mode switch + Mobile chips + Cart */}
        <div className="billing-cart-col">
          {inputMode === 'scan' ? (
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
                <span className="scan-icon-wrap" style={{ color: 'var(--color-primary)', display: 'flex' }}>
                  <BarcodeIcon size={28} />
                </span>
                <input
                  ref={scanRef}
                  type="text"
                  role="combobox"
                  aria-autocomplete="list"
                  aria-controls="scan-typeahead-listbox"
                  aria-expanded={parsedScanSearch.text.length > 0}
                  aria-activedescendant={
                    scanTypeAheadResults[scanActiveIdx]
                      ? `scan-typeahead-listbox-opt-${scanTypeAheadResults[scanActiveIdx].id}`
                      : undefined
                  }
                  className="scan-input"
                  placeholder={
                    pendingQty > 1
                      ? `Scan barcode or type name to add ×${pendingQty}`
                      : 'Scan barcode or type product name...'
                  }
                  aria-label="Scan barcode or type product name"
                  value={scanInput}
                  onChange={(e) => setScanInput(e.target.value)}
                  onKeyDown={handleScanKeyDown}
                  onPaste={() => {
                    pastedRef.current = true;
                  }}
                  autoFocus
                />
                {scanInput && (
                  <button
                    type="button"
                    className="bs-search-clear"
                    style={{ position: 'static', marginRight: 2 }}
                    aria-label="Clear input"
                    onClick={() => {
                      setScanInput('');
                      setDebouncedScanQuery('');
                      setScanActiveIdx(0);
                      focusScanBox();
                    }}
                  >
                    ×
                  </button>
                )}
                <button
                  type="button"
                  className="btn btn-outline mobile-scan-cam-btn"
                  aria-label="Scan barcode with camera"
                  onClick={() => setCameraOpen(true)}
                >
                  <CameraIcon size={20} />
                </button>
                <button
                  type="button"
                  className="btn btn-primary btn-lg scan-add-btn"
                  onClick={() => processScanCode(scanInput, true, true)}
                >
                  Add
                </button>
              </div>

              {parsedScanSearch.text.length > 0 && (
                <ProductSearchResultsList
                  listboxId="scan-typeahead-listbox"
                  listRef={scanResultsListRef}
                  headerLabel={`Matching products (${scanTypeAheadResults.length})`}
                  results={scanTypeAheadResults}
                  queryText={parsedScanSearch.text}
                  activeIdx={scanActiveIdx}
                  setActiveIdx={setScanActiveIdx}
                  cartQtyMap={cartQtyMap}
                  onSelect={handleSelectScanSuggestion}
                  onQuickAdd={() => {
                    setQuickCategory(categoryOptions[0] || 'Shoes');
                    setQuickName(parsedScanSearch.text);
                    setQuickPrice('');
                    setQuickQty('1');
                    setQuickAddOpen(true);
                  }}
                />
              )}

              {pendingQty > 1 && (
                <div className="scan-feedback">
                  <span className="badge badge-info">
                    Next scan multiplier: ×{pendingQty}
                  </span>
                  <button
                    type="button"
                    className="btn btn-sm btn-outline"
                    onClick={() => {
                      setPendingQty(1);
                      focusScanBox();
                    }}
                  >
                    Reset ×1
                  </button>
                </div>
              )}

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
                      onClick={() => switchInputMode('search')}
                    >
                      <SearchIcon size={16} />
                      <span>Search by name</span>
                    </button>
                  )}
                </div>
              )}
            </form>
          ) : (
            <div
              className={`scan-box bs-search-box ${
                scanState === 'success'
                  ? 'scan-success'
                  : scanState === 'error'
                  ? 'scan-error'
                  : ''
              }`}
            >
              <div className="scan-row">
                <span className="scan-icon-wrap" style={{ color: 'var(--color-primary)', display: 'flex' }}>
                  <SearchIcon size={24} />
                </span>
                <div className="bs-search-input-wrap">
                  <input
                    ref={searchInputRef}
                    type="text"
                    role="combobox"
                    aria-label="Search product by name, brand, size, color, or barcode"
                    aria-autocomplete="list"
                    aria-controls="billing-search-listbox"
                    aria-expanded={filteredSearchProducts.length > 0 || debouncedQuery.trim().length > 0}
                    aria-activedescendant={
                      filteredSearchProducts[activeResultIdx]
                        ? `billing-search-listbox-opt-${filteredSearchProducts[activeResultIdx].id}`
                        : undefined
                    }
                    inputMode="search"
                    enterKeyHint="done"
                    autoComplete="off"
                    className="scan-input bs-search-input"
                    placeholder="Type name, brand, size, color or last 4 digits..."
                    value={searchQuery}
                    onChange={(e) => {
                      setSearchQuery(e.target.value);
                    }}
                    onKeyDown={handleSearchKeyDown}
                    onPaste={() => {
                      searchPastedRef.current = true;
                    }}
                  />
                  {searchQuery && (
                    <button
                      type="button"
                      className="bs-search-clear"
                      aria-label="Clear search"
                      onClick={() => {
                        setSearchQuery('');
                        setDebouncedQuery('');
                        setActiveResultIdx(0);
                        searchInputRef.current?.focus({ preventScroll: true });
                      }}
                    >
                      ×
                    </button>
                  )}
                </div>
              </div>

              <div className="sr-only-live" aria-live="polite">
                {debouncedQuery.trim()
                  ? `${filteredSearchProducts.length} ${
                      filteredSearchProducts.length === 1 ? 'result' : 'results'
                    }`
                  : recentSessionProducts.length > 0
                  ? `${recentSessionProducts.length} recent items`
                  : ''}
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
                </div>
              )}

              <ProductSearchResultsList
                listboxId="billing-search-listbox"
                listRef={resultsListRef}
                headerLabel={
                  debouncedQuery.trim() === '' && recentSessionProducts.length > 0
                    ? 'Recent items this session'
                    : ''
                }
                results={filteredSearchProducts}
                queryText={debouncedQuery}
                activeIdx={activeResultIdx}
                setActiveIdx={setActiveResultIdx}
                cartQtyMap={cartQtyMap}
                onSelect={handleSelectSearchProduct}
                showEmptyHint={debouncedQuery.trim() === '' && recentSessionProducts.length === 0}
                onQuickAdd={() => {
                  setQuickCategory(categoryOptions[0] || 'Shoes');
                  setQuickName(searchQuery.trim());
                  setQuickPrice('');
                  setQuickQty('1');
                  setQuickAddOpen(true);
                }}
              />
            </div>
          )}

          {/* Segmented Mode Switch under Scan / Search Box */}
          <div className="bs-mode-row">
            <div className="bs-segmented" role="tablist" aria-label="Billing entry mode">
              <button
                type="button"
                role="tab"
                aria-selected={inputMode === 'scan'}
                className={`bs-seg-btn ${inputMode === 'scan' ? 'is-active' : ''}`}
                onClick={() => switchInputMode('scan')}
              >
                <BarcodeIcon size={16} />
                <span>
                  Scan <span className="hide-on-mobile">(F2)</span>
                </span>
              </button>
              <button
                type="button"
                role="tab"
                aria-selected={inputMode === 'search'}
                className={`bs-seg-btn ${inputMode === 'search' ? 'is-active' : ''}`}
                onClick={() => switchInputMode('search')}
              >
                <SearchIcon size={16} />
                <span>
                  Search <span className="hide-on-mobile">(F3)</span>
                </span>
              </button>
            </div>
            <span className="hide-on-mobile" style={{ fontSize: '0.82rem', color: 'var(--color-text-secondary)' }}>
              {inputMode === 'search'
                ? '↑↓ select • Enter add • Esc back to scan (USB scanner still works)'
                : 'Ready for barcode scanner or switch to Search by name'}
            </span>
          </div>

          {/* Mobile Single-Row Scrollable Action Chips */}
          <div className="mobile-chips-row" aria-label="Quick billing actions">
            <button
              type="button"
              className="mobile-chip-btn"
              onClick={() => {
                setQuickCategory(categoryOptions[0] || 'Shoes');
                setQuickName('');
                setQuickPrice('');
                setQuickQty('1');
                setQuickAddOpen(true);
              }}
            >
              <PlusIcon size={15} />
              <span>Quick add</span>
            </button>
            <button
              type="button"
              className="mobile-chip-btn"
              onClick={() => setHeldModalOpen(true)}
            >
              <PauseIcon size={15} />
              <span>Held ({heldBills.length})</span>
            </button>
            <button
              type="button"
              className={`mobile-chip-btn ${beepEnabled ? 'is-active' : ''}`}
              aria-pressed={beepEnabled}
              onClick={() => {
                setBeepEnabled((b) => !b);
                focusScanBox();
              }}
            >
              <VolumeIcon muted={!beepEnabled} size={15} />
              <span>Beep {beepEnabled ? 'On' : 'Off'}</span>
            </button>
          </div>

          <div className="card billing-cart-card" style={{ padding: 0, overflow: 'hidden' }}>
            <div
              className="billing-cart-header"
              style={{
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'space-between',
                padding: '14px 18px',
                borderBottom: '1px solid var(--color-border)',
                gap: 8,
                flexWrap: 'wrap',
              }}
            >
              <span style={{ display: 'inline-flex', alignItems: 'center', gap: 8, fontWeight: 700 }}>
                <CartIcon size={20} />
                <span>Current Bill Items ({cart.reduce((s, i) => s + i.qty, 0)})</span>
              </span>
              <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
                {undoStack.length > 0 && (
                  <button
                    type="button"
                    className="btn btn-sm btn-outline"
                    onClick={handleUndoLastScan}
                  >
                    <UndoIcon size={15} />
                    <span>Undo last scan</span>
                  </button>
                )}
                {cart.length > 0 && (
                  <>
                    <button type="button" className="btn btn-sm btn-outline" onClick={handleHoldBill}>
                      <PauseIcon size={15} />
                      <span>Hold bill</span>
                    </button>
                    <button
                      type="button"
                      className="btn btn-sm btn-ghost"
                      style={{ color: 'var(--color-error)' }}
                      onClick={() => setCancelConfirmOpen(true)}
                    >
                      <TrashIcon size={16} />
                      <span>Clear</span>
                    </button>
                  </>
                )}
              </div>
            </div>

            {cart.length === 0 ? (
              <div className="empty-state">
                <div style={{ color: 'var(--color-primary)' }}>
                  <BarcodeIcon size={40} />
                </div>
                <div className="empty-state-title">Cart is empty. Scan an item to begin.</div>
                <p style={{ margin: 0, fontSize: '0.92rem' }}>
                  Scan a barcode, use &ldquo;Scan with camera&rdquo;, or tap &ldquo;Quick add&rdquo; for items without a barcode.
                </p>
              </div>
            ) : (
              <>
                <div className="table-wrap cart-table-desktop">
                  <table className="table">
                    <thead>
                      <tr>
                        <th>Item</th>
                        <th>Qty</th>
                        <th>Line Disc</th>
                        <th>Price</th>
                        <th>Line Total</th>
                        <th aria-label="Remove" />
                      </tr>
                    </thead>
                    <tbody>
                      {cart.map((item) => {
                        const lineGross = item.sellingPrice * item.qty;
                        const ldv = Math.max(0, Number(item.discountValue || 0));
                        const lineDisc =
                          item.discountType === 'percent'
                            ? round2((lineGross * Math.min(ldv, 100)) / 100)
                            : round2(Math.min(ldv, lineGross));
                        const lineNet = round2(lineGross - lineDisc);
                        return (
                          <tr
                            key={item.id}
                            className={highlightedId === item.id ? 'row-highlight' : ''}
                          >
                            <td>
                              <div style={{ fontWeight: 600 }}>
                                {item.name}{' '}
                                {item.noBarcode && (
                                  <span className="badge badge-info" style={{ fontSize: '0.72rem' }}>
                                    No barcode
                                  </span>
                                )}
                              </div>
                              <div style={{ fontSize: '0.82rem', color: 'var(--color-text-secondary)' }}>
                                {item.size ? `Size: ${item.size} • ` : ''}
                                GST {item.gstPercent}%
                                {!item.noBarcode ? ` • Stock: ${item.stock}` : ` • ${item.category}`}
                              </div>
                            </td>
                            <td>
                              <div className="qty-control">
                                <button
                                  type="button"
                                  className="qty-btn"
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
                                  max={item.noBarcode ? 9999 : item.stock}
                                  className="qty-input"
                                  value={item.qty}
                                  onChange={(e) => updateItemQty(item.id, e.target.value)}
                                />
                                <button
                                  type="button"
                                  className="qty-btn"
                                  onClick={() => updateItemQty(item.id, item.qty + 1)}
                                  disabled={!item.noBarcode && item.qty >= item.stock}
                                >
                                  +
                                </button>
                              </div>
                            </td>
                            <td>
                              <div style={{ display: 'flex', gap: 4, alignItems: 'center' }}>
                                <input
                                  type="number"
                                  min="0"
                                  step="any"
                                  className="qty-input"
                                  style={{ width: 64 }}
                                  placeholder="0"
                                  aria-label={`Line discount for ${item.name}`}
                                  value={item.discountValue || ''}
                                  onChange={(e) =>
                                    updateItemDiscount(item.id, 'discountValue', e.target.value)
                                  }
                                />
                                <select
                                  className="select"
                                  style={{ width: 56, minHeight: 36, padding: '4px 6px' }}
                                  value={item.discountType || 'amount'}
                                  onChange={(e) =>
                                    updateItemDiscount(item.id, 'discountType', e.target.value)
                                  }
                                  aria-label={`Discount unit for ${item.name}`}
                                >
                                  <option value="amount">₹</option>
                                  <option value="percent">%</option>
                                </select>
                              </div>
                            </td>
                            <td>{formatINR(item.sellingPrice)}</td>
                            <td style={{ fontWeight: 700 }}>{formatINR(lineNet)}</td>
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
                        );
                      })}
                    </tbody>
                  </table>
                </div>

                {/* Mobile Compact Cart Cards (below 768px) */}
                <div className="cart-cards-mobile">
                  {cart.map((item) => {
                    const lineGross = item.sellingPrice * item.qty;
                    const ldv = Math.max(0, Number(item.discountValue || 0));
                    const lineDisc =
                      item.discountType === 'percent'
                        ? round2((lineGross * Math.min(ldv, 100)) / 100)
                        : round2(Math.min(ldv, lineGross));
                    const lineNet = round2(lineGross - lineDisc);
                    const isExpanded = expandedCartItemId === item.id;
                    return (
                      <div
                        key={item.id}
                        className={`mobile-cart-card ${highlightedId === item.id ? 'row-highlight' : ''}`}
                      >
                        <div
                          className="mobile-cart-top"
                          role="button"
                          tabIndex={0}
                          onClick={() =>
                            setExpandedCartItemId((prev) => (prev === item.id ? null : item.id))
                          }
                          onKeyDown={(e) => {
                            if (e.key === 'Enter' || e.key === ' ') {
                              e.preventDefault();
                              setExpandedCartItemId((prev) => (prev === item.id ? null : item.id));
                            }
                          }}
                        >
                          <div className="mobile-cart-name">{item.name}</div>
                          {item.size && (
                            <span className="mobile-cart-size">Sz {item.size}</span>
                          )}
                          {lineDisc > 0 && (
                            <span className="badge badge-success" style={{ fontSize: '0.68rem', padding: '1px 6px' }}>
                              -{formatINR(lineDisc)}
                            </span>
                          )}
                        </div>

                        <div className="mobile-cart-row">
                          <div className="qty-control">
                            <button
                              type="button"
                              className="qty-btn"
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
                              max={item.noBarcode ? 9999 : item.stock}
                              className="qty-input"
                              value={item.qty}
                              onChange={(e) => updateItemQty(item.id, e.target.value)}
                            />
                            <button
                              type="button"
                              className="qty-btn"
                              onClick={() => updateItemQty(item.id, item.qty + 1)}
                              disabled={!item.noBarcode && item.qty >= item.stock}
                            >
                              +
                            </button>
                          </div>
                          <div style={{ fontWeight: 800, fontSize: '0.98rem', marginLeft: 'auto' }}>
                            {formatINR(lineNet)}
                          </div>
                          <button
                            type="button"
                            className="btn btn-sm btn-ghost"
                            style={{ color: 'var(--color-error)', minHeight: 30, padding: '0 4px' }}
                            aria-label={`Remove ${item.name}`}
                            onClick={() => removeItem(item.id)}
                          >
                            <TrashIcon size={17} />
                          </button>
                        </div>

                        {isExpanded && (
                          <div className="mobile-inline-discount">
                            <span style={{ fontSize: '0.78rem', color: 'var(--color-text-secondary)', fontWeight: 600 }}>
                              Line disc:
                            </span>
                            <input
                              type="number"
                              min="0"
                              step="any"
                              className="qty-input"
                              style={{ width: 72, minHeight: 32, height: 32 }}
                              placeholder="0"
                              value={item.discountValue || ''}
                              onChange={(e) =>
                                updateItemDiscount(item.id, 'discountValue', e.target.value)
                              }
                            />
                            <select
                              className="select"
                              style={{ width: 58, minHeight: 32, height: 32, padding: '2px 6px' }}
                              value={item.discountType || 'amount'}
                              onChange={(e) =>
                                updateItemDiscount(item.id, 'discountType', e.target.value)
                              }
                            >
                              <option value="amount">₹</option>
                              <option value="percent">%</option>
                            </select>
                            <button
                              type="button"
                              className="btn btn-sm btn-outline"
                              style={{ minHeight: 32, padding: '0 10px', marginLeft: 'auto' }}
                              onClick={() => setExpandedCartItemId(null)}
                            >
                              Done
                            </button>
                          </div>
                        )}
                      </div>
                    );
                  })}
                </div>
              </>
            )}
          </div>
        </div>

        {/* Right side: Collapsed Optional Customer, Totals, Cash Quick Buttons, Save & Print */}
        <div className="card billing-summary-card">
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 12 }}>
            <h2 style={{ margin: 0, fontSize: '1.15rem', fontWeight: 700 }}>
              Bill Summary
            </h2>
            <button
              type="button"
              className="btn btn-sm btn-outline"
              onClick={() => setShowCustomerFields((v) => !v)}
            >
              {showCustomerFields ? 'Hide customer' : '+ Add customer'}
            </button>
          </div>

          {showCustomerFields && (
            <div className="form-grid" style={{ gap: 10, marginBottom: 12 }}>
              <div className="field">
                <label className="field-label" htmlFor="cust-mobile" style={{ fontSize: '0.84rem' }}>
                  Customer Mobile
                </label>
                <input
                  id="cust-mobile"
                  type="tel"
                  className="input"
                  style={{ minHeight: 40 }}
                  placeholder="10-digit mobile"
                  value={customerMobile}
                  onChange={(e) => setCustomerMobile(e.target.value)}
                />
              </div>
              <div className="field">
                <label className="field-label" htmlFor="cust-name" style={{ fontSize: '0.84rem' }}>
                  Customer Name
                </label>
                <input
                  id="cust-name"
                  type="text"
                  className="input"
                  style={{ minHeight: 40 }}
                  placeholder="Walk-in"
                  value={customerName}
                  onChange={(e) => setCustomerName(e.target.value)}
                />
              </div>
            </div>
          )}

          <div className="summary-row">
            <span style={{ color: 'var(--color-text-secondary)' }}>Taxable Subtotal</span>
            <strong>{formatINR(totals.subtotal)}</strong>
          </div>

          <div style={{ margin: '8px 0' }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 6 }}>
              <label className="field-label" htmlFor="discount-input">
                Whole-Bill Discount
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
              style={{ minHeight: 40 }}
              placeholder={discountType === 'percent' ? 'e.g. 10 (%)' : 'e.g. 100 (₹)'}
              value={discountValue}
              onChange={(e) => setDiscountValue(e.target.value)}
            />
            {!isAdmin && totals.effectiveDiscountPercent > maxCashierDiscount + 0.01 && (
              <div className="badge badge-warning" style={{ marginTop: 6 }}>
                <ShieldIcon size={14} />
                <span>
                  {totals.effectiveDiscountPercent}% discount exceeds {maxCashierDiscount}% limit — Admin PIN/password needed on save
                </span>
              </div>
            )}
          </div>

          {totals.discount > 0 && (
            <div className="summary-row" style={{ color: 'var(--color-success)' }}>
              <span>Total Discount ({totals.effectiveDiscountPercent}%)</span>
              <strong>-{formatINR(totals.discount)}</strong>
            </div>
          )}

          <div className="summary-row">
            <span style={{ color: 'var(--color-text-secondary)' }}>CGST + SGST</span>
            <strong>
              {formatINR(totals.cgst)} + {formatINR(totals.sgst)}
            </strong>
          </div>

          <div className="grand-total-box">
            <span className="grand-total-label">Grand Total</span>
            <span className="grand-total-value">{formatINR(totals.total)}</span>
          </div>

          <PaymentPanel
            inputIdSuffix="card"
            total={totals.total}
            splitMode={splitMode}
            onToggleSplitMode={handleToggleSplitMode}
            paymentMode={paymentMode}
            onSelectPaymentMode={handleSelectPaymentMode}
            amountReceived={amountReceived}
            onChangeAmountReceived={setAmountReceived}
            onAddCashNote={handleAddCashNote}
            onBackspaceCash={handleBackspaceCash}
            onClearCash={handleClearCash}
            cashReceivedNum={cashReceivedNum}
            changeToReturn={changeToReturn}
            isCashShort={isCashShort}
            paymentReference={paymentReference}
            onChangePaymentReference={setPaymentReference}
            paymentParts={paymentParts}
            onUpdateSplitPart={handleUpdateSplitPart}
            onAddSplitPart={handleAddSplitPart}
            onRemoveSplitPart={handleRemoveSplitPart}
            splitPaymentsSum={splitPaymentsSum}
            onEnterSave={handleSaveAndPrint}
          />

          <button
            type="button"
            className="btn btn-primary btn-lg"
            style={{ width: '100%' }}
            disabled={isSaveDisabled}
            onClick={handleSaveAndPrint}
          >
            <PrinterIcon size={20} />
            <span>{saving ? 'Saving bill...' : 'Save and print bill (F9)'}</span>
          </button>
        </div>
      </div>

      {/* Quick Add (Manual item without barcode) */}
      {quickAddOpen && (
        <div className="modal-backdrop" role="dialog" aria-modal="true" aria-label="Quick add item">
          <div className="modal-card" style={{ maxWidth: 520 }}>
            <div className="modal-header">
              <h2 className="modal-title">Quick Add Item (No Barcode)</h2>
              <button
                type="button"
                className="btn btn-sm btn-outline"
                onClick={() => {
                  setQuickAddOpen(false);
                }}
              >
                Close
              </button>
            </div>
            <form onSubmit={handleQuickAddSubmit} style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
              <div className="field">
                <span className="field-label">Category</span>
                <div className="chip-group">
                  {categoryOptions.map((cat) => (
                    <button
                      key={cat}
                      type="button"
                      className={`chip ${quickCategory === cat ? 'selected' : ''}`}
                      onClick={() => setQuickCategory(cat)}
                    >
                      {cat}
                    </button>
                  ))}
                </div>
              </div>

              <div className="field">
                <label className="field-label" htmlFor="qa-name">
                  Item Name (optional)
                </label>
                <input
                  id="qa-name"
                  className="input"
                  placeholder={`${quickCategory} (No barcode)`}
                  value={quickName}
                  onChange={(e) => setQuickName(e.target.value)}
                />
              </div>

              <div className="form-grid">
                <div className="field">
                  <label className="field-label" htmlFor="qa-price">
                    Price (₹) *
                  </label>
                  <input
                    id="qa-price"
                    type="number"
                    min="1"
                    step="any"
                    className="input"
                    placeholder="e.g. 250"
                    value={quickPrice}
                    onChange={(e) => setQuickPrice(e.target.value)}
                    autoFocus
                    required
                  />
                </div>
                <div className="field">
                  <label className="field-label" htmlFor="qa-qty">
                    Qty
                  </label>
                  <input
                    id="qa-qty"
                    type="number"
                    min="1"
                    className="input"
                    value={quickQty}
                    onChange={(e) => setQuickQty(e.target.value)}
                    required
                  />
                </div>
              </div>

              <div className="modal-actions">
                <button
                  type="button"
                  className="btn btn-outline"
                  onClick={() => {
                    setQuickAddOpen(false);
                  }}
                >
                  Cancel
                </button>
                <button type="submit" className="btn btn-primary btn-lg">
                  <PlusIcon size={18} />
                  <span>Add to Bill</span>
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Phone Camera Barcode Scanner */}
      <CameraScannerModal
        open={cameraOpen}
        onScan={(code) => processScanCode(code, true, false)}
        onClose={() => {
          setCameraOpen(false);
          requestAnimationFrame(() => scanRef.current?.focus({ preventScroll: true }));
        }}
      />

      {/* Held Bills Modal */}
      {heldModalOpen && (
        <div className="modal-backdrop" role="dialog" aria-modal="true" aria-label="Held bills">
          <div className="modal-card" style={{ maxWidth: 620 }}>
            <div className="modal-header">
              <h2 className="modal-title">Held Bills ({heldBills.length})</h2>
              <button
                type="button"
                className="btn btn-sm btn-outline"
                onClick={() => {
                  setHeldModalOpen(false);
                  requestAnimationFrame(() => scanRef.current?.focus({ preventScroll: true }));
                }}
              >
                Close
              </button>
            </div>
            {heldBills.length === 0 ? (
              <div className="empty-state" style={{ padding: 24 }}>
                No held bills right now. Use &ldquo;Hold bill&rdquo; when a customer steps away.
              </div>
            ) : (
              <div className="table-wrap">
                <table className="table">
                  <thead>
                    <tr>
                      <th>Time</th>
                      <th>Customer</th>
                      <th>Items</th>
                      <th>Action</th>
                    </tr>
                  </thead>
                  <tbody>
                    {heldBills.map((h) => (
                      <tr key={h.id}>
                        <td>{formatDateTime(h.createdAt)}</td>
                        <td>{h.customerName || h.customerMobile || 'Walk-in'}</td>
                        <td>{(h.items || []).reduce((s, it) => s + Number(it.qty || 0), 0)}</td>
                        <td>
                          <div style={{ display: 'flex', gap: 6 }}>
                            <button
                              type="button"
                              className="btn btn-sm btn-primary"
                              onClick={() => handleResumeHeldBill(h)}
                            >
                              Resume
                            </button>
                            <button
                              type="button"
                              className="btn btn-sm btn-ghost"
                              style={{ color: 'var(--color-error)' }}
                              onClick={() => deleteDoc(doc(db, 'heldBills', h.id))}
                            >
                              <TrashIcon size={16} />
                            </button>
                          </div>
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

      {/* Admin Discount Approval Modal */}
      {approvalModalOpen && (
        <div className="modal-backdrop" role="dialog" aria-modal="true" aria-label="Admin discount approval">
          <div className="modal-card" style={{ maxWidth: 460 }}>
            <div className="modal-header">
              <h2 className="modal-title">Admin Approval Required</h2>
              <button
                type="button"
                className="btn btn-sm btn-outline"
                onClick={() => setApprovalModalOpen(false)}
              >
                Cancel
              </button>
            </div>
            <p style={{ marginTop: 0, color: 'var(--color-text-secondary)' }}>
              Total discount is <strong>{totals.effectiveDiscountPercent}%</strong>, which exceeds the
              cashier limit of <strong>{maxCashierDiscount}%</strong>.
            </p>
            {approvalError && (
              <div className="alert-banner alert-error" role="alert">
                <span>{approvalError}</span>
              </div>
            )}
            <div className="tab-bar" style={{ marginBottom: 12 }}>
              <button
                type="button"
                className={`tab-btn ${approvalMethod === 'pin' ? 'active' : ''}`}
                onClick={() => setApprovalMethod('pin')}
              >
                Owner PIN
              </button>
              <button
                type="button"
                className={`tab-btn ${approvalMethod === 'password' ? 'active' : ''}`}
                onClick={() => setApprovalMethod('password')}
              >
                Admin Password
              </button>
            </div>
            <form onSubmit={handleAdminApprovalSubmit} style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
              {approvalMethod === 'pin' ? (
                <div className="field">
                  <label className="field-label" htmlFor="appr-pin">
                    Owner Approval PIN
                  </label>
                  <input
                    id="appr-pin"
                    type="password"
                    className="input"
                    value={approvalPin}
                    onChange={(e) => setApprovalPin(e.target.value)}
                    autoFocus
                  />
                </div>
              ) : (
                <>
                  <div className="field">
                    <label className="field-label" htmlFor="appr-email">
                      Admin Email
                    </label>
                    <input
                      id="appr-email"
                      type="email"
                      className="input"
                      value={approvalEmail}
                      onChange={(e) => setApprovalEmail(e.target.value)}
                      autoFocus
                    />
                  </div>
                  <div className="field">
                    <label className="field-label" htmlFor="appr-pass">
                      Admin Password
                    </label>
                    <input
                      id="appr-pass"
                      type="password"
                      className="input"
                      value={approvalPassword}
                      onChange={(e) => setApprovalPassword(e.target.value)}
                    />
                  </div>
                </>
              )}
              <button type="submit" className="btn btn-primary btn-lg" disabled={saving}>
                {saving ? 'Verifying & Saving...' : 'Approve & Save Bill'}
              </button>
            </form>
          </div>
        </div>
      )}

      {/* Confirm Clear Cart */}
      <ConfirmModal
        open={cancelConfirmOpen}
        title="Clear current cart?"
        message="This will remove all items from the current cart. No bill will be saved and stock will not change."
        confirmLabel="Yes, clear cart"
        cancelLabel="Keep billing"
        onConfirm={() => {
          setCart([]);
          setUndoStack([]);
          setPendingQty(1);
          setDiscountValue('');
          setAmountReceived('');
          setCancelConfirmOpen(false);
          requestAnimationFrame(() => scanRef.current?.focus({ preventScroll: true }));
        }}
        onCancel={() => {
          setCancelConfirmOpen(false);
          requestAnimationFrame(() => scanRef.current?.focus({ preventScroll: true }));
        }}
      />

      {/* View Bill Modal (from 3-sec saved toast) */}
      {viewBillModal && (
        <div className="modal-backdrop" role="dialog" aria-modal="true" aria-label="View saved bill">
          <div className="modal-card" style={{ maxWidth: 480 }}>
            <div className="modal-header">
              <h2 className="modal-title">Bill #{viewBillModal.billNumber}</h2>
              <button
                type="button"
                className="btn btn-sm btn-outline"
                onClick={() => {
                  setViewBillModal(null);
                  requestAnimationFrame(() => scanRef.current?.focus({ preventScroll: true }));
                }}
              >
                Close
              </button>
            </div>

            <div style={{ maxHeight: 380, overflowY: 'auto', padding: 8, background: 'var(--color-bg)', borderRadius: 8 }}>
              <Receipt80mm bill={viewBillModal} settings={settings} />
            </div>

            <div className="modal-actions" style={{ justifyContent: 'space-between' }}>
              <button
                type="button"
                className="btn btn-outline"
                onClick={() => onPrintReceipt?.(viewBillModal)}
              >
                <PrinterIcon size={18} />
                <span>Reprint</span>
              </button>
              <button
                type="button"
                className="btn btn-primary"
                onClick={() => {
                  setViewBillModal(null);
                  requestAnimationFrame(() => scanRef.current?.focus({ preventScroll: true }));
                }}
              >
                Back to Billing
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Mobile Details & Payment Bottom Sheet */}
      {mobilePaySheetOpen && (
        <div
          className="mobile-sheet-backdrop"
          role="dialog"
          aria-modal="true"
          aria-label="Bill details and payment"
          onClick={() => setMobilePaySheetOpen(false)}
        >
          <div
            className="mobile-sheet-card"
            onClick={(e) => e.stopPropagation()}
            onTouchStart={(e) => {
              sheetTouchStartYRef.current = e.touches?.[0]?.clientY ?? null;
            }}
            onTouchEnd={(e) => {
              const startY = sheetTouchStartYRef.current;
              const endY = e.changedTouches?.[0]?.clientY ?? null;
              sheetTouchStartYRef.current = null;
              if (startY !== null && endY !== null && endY - startY > 60) {
                setMobilePaySheetOpen(false);
              }
            }}
          >
            <div className="mobile-sheet-drag-handle" aria-hidden="true" />
            <div className="modal-header" style={{ marginBottom: 10 }}>
              <div>
                <h2 className="modal-title" style={{ margin: 0 }}>Bill Details & Payment</h2>
                <div style={{ fontSize: '0.86rem', color: 'var(--color-text-secondary)' }}>
                  Total: <strong>{formatINR(totals.total)}</strong>
                </div>
              </div>
              <button
                type="button"
                className="btn btn-sm btn-outline"
                onClick={() => setMobilePaySheetOpen(false)}
              >
                Close
              </button>
            </div>

            <div className="summary-row" style={{ fontSize: '0.92rem' }}>
              <span style={{ color: 'var(--color-text-secondary)' }}>Subtotal</span>
              <strong>{formatINR(totals.subtotal)}</strong>
            </div>
            <div className="summary-row" style={{ fontSize: '0.92rem' }}>
              <span style={{ color: 'var(--color-text-secondary)' }}>GST (CGST + SGST)</span>
              <strong>{formatINR(totals.cgst)} + {formatINR(totals.sgst)}</strong>
            </div>
            {totals.discount > 0 && (
              <div className="summary-row" style={{ color: 'var(--color-success)', fontSize: '0.92rem' }}>
                <span>Discount ({totals.effectiveDiscountPercent}%)</span>
                <strong>-{formatINR(totals.discount)}</strong>
              </div>
            )}

            <div style={{ margin: '8px 0 10px' }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 6 }}>
                <label className="field-label" htmlFor="sheet-discount-input">
                  Discount
                </label>
                <div style={{ display: 'flex', gap: 6 }}>
                  <button
                    type="button"
                    className={`btn btn-sm ${discountType === 'amount' ? 'btn-primary' : 'btn-outline'}`}
                    style={{ minHeight: 32 }}
                    onClick={() => setDiscountType('amount')}
                  >
                    ₹ Off
                  </button>
                  <button
                    type="button"
                    className={`btn btn-sm ${discountType === 'percent' ? 'btn-primary' : 'btn-outline'}`}
                    style={{ minHeight: 32 }}
                    onClick={() => setDiscountType('percent')}
                  >
                    % Off
                  </button>
                </div>
              </div>
              <input
                id="sheet-discount-input"
                type="number"
                min="0"
                step="any"
                className="input"
                style={{ minHeight: 40 }}
                placeholder={discountType === 'percent' ? 'e.g. 10 (%)' : 'e.g. 100 (₹)'}
                value={discountValue}
                onChange={(e) => setDiscountValue(e.target.value)}
              />
            </div>

            <div style={{ marginBottom: 10 }}>
              <button
                type="button"
                className="btn btn-sm btn-outline"
                style={{ width: '100%', minHeight: 36, marginBottom: showCustomerFields ? 8 : 0 }}
                onClick={() => setShowCustomerFields((v) => !v)}
              >
                {showCustomerFields ? 'Hide customer' : '+ Add customer'}
              </button>
              {showCustomerFields && (
                <div className="form-grid" style={{ gap: 8 }}>
                  <input
                    type="tel"
                    className="input"
                    style={{ minHeight: 40 }}
                    placeholder="Customer mobile (10 digits)"
                    value={customerMobile}
                    onChange={(e) => setCustomerMobile(e.target.value)}
                  />
                  <input
                    type="text"
                    className="input"
                    style={{ minHeight: 40 }}
                    placeholder="Customer name (optional)"
                    value={customerName}
                    onChange={(e) => setCustomerName(e.target.value)}
                  />
                </div>
              )}
            </div>

            <PaymentPanel
              inputIdSuffix="sheet"
              fourModeRow
              total={totals.total}
              splitMode={splitMode}
              onToggleSplitMode={handleToggleSplitMode}
              paymentMode={paymentMode}
              onSelectPaymentMode={handleSelectPaymentMode}
              amountReceived={amountReceived}
              onChangeAmountReceived={setAmountReceived}
              onAddCashNote={handleAddCashNote}
              onBackspaceCash={handleBackspaceCash}
              onClearCash={handleClearCash}
              cashReceivedNum={cashReceivedNum}
              changeToReturn={changeToReturn}
              isCashShort={isCashShort}
              paymentReference={paymentReference}
              onChangePaymentReference={setPaymentReference}
              paymentParts={paymentParts}
              onUpdateSplitPart={handleUpdateSplitPart}
              onAddSplitPart={handleAddSplitPart}
              onRemoveSplitPart={handleRemoveSplitPart}
              splitPaymentsSum={splitPaymentsSum}
              onEnterSave={handleSaveAndPrint}
            />

            <button
              type="button"
              className="btn btn-primary btn-lg"
              style={{ width: '100%' }}
              disabled={isSaveDisabled}
              onClick={handleSaveAndPrint}
            >
              <PrinterIcon size={18} />
              <span>{saving ? 'Saving...' : 'Save and print bill'}</span>
            </button>
          </div>
        </div>
      )}

      {/* Mobile Sticky Bottom Summary Bar (~72px, above 56px Bottom Nav) */}
      <div className="mobile-billing-bar">
        <button
          type="button"
          className="mobile-billing-total-trigger"
          aria-label="Open bill details and payment options"
          onClick={() => setMobilePaySheetOpen(true)}
        >
          <span className="mobile-billing-total-val">
            Total {formatINR(totals.total)}
          </span>
          <span className="mobile-billing-total-label">
            {cart.reduce((s, i) => s + i.qty, 0)} {cart.reduce((s, i) => s + i.qty, 0) === 1 ? 'item' : 'items'} •{' '}
            {splitMode ? 'Split' : paymentMode}
            {isCashShort
              ? ` • Short ${formatINR(round2(totals.total - cashReceivedNum))}`
              : changeToReturn > 0
              ? ` • Chg ${formatINR(changeToReturn)}`
              : ''}{' '}
            ▲
          </span>
        </button>
        <button
          type="button"
          className="btn btn-primary mobile-billing-save-btn"
          disabled={isSaveDisabled}
          onClick={handleSaveAndPrint}
        >
          <PrinterIcon size={18} />
          <span>{saving ? 'Saving...' : 'Save bill'}</span>
        </button>
      </div>
    </div>
  );
}

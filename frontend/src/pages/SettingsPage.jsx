import React, { useEffect, useMemo, useRef, useState } from 'react';
import { doc, onSnapshot, serverTimestamp, setDoc } from 'firebase/firestore';
import { db } from '../firebase';
import { BRAND } from '../config/brand';
import { hashPinSha256 } from '../services/posService';
import { exportBillsToCsv, exportJsonBackup, exportRowsToCsv } from '../utils/format';
import Receipt80mm from '../components/Receipt80mm';
import {
  AlertIcon,
  CheckCircleIcon,
  DownloadIcon,
  PrinterIcon,
  ReceiptIcon,
  ShieldIcon,
} from '../components/Icons';

const AUTO_PRINT_KEY = 'stepstyle_pos_auto_print_v1';

const round2 = (n) => Math.round((Number(n) + Number.EPSILON) * 100) / 100;

function formFromSettings(settings) {
  return {
    shopName: settings?.shopName || BRAND.defaultShopName,
    address: settings?.address || '',
    phone: settings?.phone || '',
    gstNumber: settings?.gstNumber || '',
    footerMessage:
      settings?.footerMessage !== undefined
        ? settings.footerMessage
        : 'Thank you, visit again',
    returnPolicy: settings?.returnPolicy || '',
    pricesIncludeGst: settings?.pricesIncludeGst !== false,
    maxCashierDiscountPercent: String(settings?.maxCashierDiscountPercent ?? 10),
    billPrefix: settings?.billPrefix || 'INV-',
    logoUrl: settings?.logoUrl || '',
    paperWidth: settings?.paperWidth === '58mm' ? '58mm' : '80mm',
    receiptFontSize: ['small', 'normal', 'large'].includes(settings?.receiptFontSize)
      ? settings.receiptFontSize
      : 'normal',
    showLogo: settings?.showLogo !== false,
    showGstin: settings?.showGstin !== false,
    showGstSummary: settings?.showGstSummary !== false,
    showCustomerDetails: settings?.showCustomerDetails !== false,
    showCashierName: settings?.showCashierName !== false,
    showBillBarcode: settings?.showBillBarcode !== false,
    defaultGstPercent: String(settings?.defaultGstPercent ?? 12),
    defaultBeepEnabled: settings?.defaultBeepEnabled !== false,
  };
}

function buildSnapshot(form, adminPin, autoPrintAfterSave) {
  return JSON.stringify({
    ...form,
    adminPin,
    autoPrintAfterSave: Boolean(autoPrintAfterSave),
  });
}

function buildSampleReceiptBill(form, userProfile, createdAtIso) {
  const prefix = (form.billPrefix || 'INV-').trim() || 'INV-';
  const pricesIncludeGst = Boolean(form.pricesIncludeGst);
  const rawItems = [
    { productId: 'sample-1', name: 'Sports Shoes', size: '9', qty: 1, price: 1499, gstPercent: 12 },
    { productId: 'sample-2', name: 'Leather Belt', size: '34', qty: 1, price: 399, gstPercent: 12 },
    { productId: 'sample-3', name: 'Socks', size: 'Free', qty: 2, price: 99, gstPercent: 5 },
  ];
  const grossTotal = rawItems.reduce((s, it) => s + it.price * it.qty, 0); // 2096
  const sampleDiscount = 96;
  const ratio = (grossTotal - sampleDiscount) / grossTotal;

  let subtotal = 0;
  let totalGst = 0;
  let grandTotal = 0;
  const slabMap = new Map();

  const items = rawItems.map((it) => {
    const grossLine = round2(it.price * it.qty);
    const netLineBase = round2(grossLine * ratio);
    const rate = it.gstPercent;
    let taxable = 0;
    let gstAmt = 0;
    let finalLineTotal = 0;

    if (pricesIncludeGst) {
      finalLineTotal = netLineBase;
      taxable = round2(finalLineTotal / (1 + rate / 100));
      gstAmt = round2(finalLineTotal - taxable);
    } else {
      taxable = netLineBase;
      gstAmt = round2((taxable * rate) / 100);
      finalLineTotal = round2(taxable + gstAmt);
    }

    subtotal = round2(subtotal + taxable);
    totalGst = round2(totalGst + gstAmt);
    grandTotal = round2(grandTotal + finalLineTotal);

    const existingSlab = slabMap.get(rate) || { rate, taxableAmount: 0, gstAmount: 0 };
    existingSlab.taxableAmount = round2(existingSlab.taxableAmount + taxable);
    existingSlab.gstAmount = round2(existingSlab.gstAmount + gstAmt);
    slabMap.set(rate, existingSlab);

    return {
      productId: it.productId,
      name: it.name,
      size: it.size,
      qty: it.qty,
      price: it.price,
      gstPercent: rate,
      lineSubtotal: grossLine,
      lineTotal: finalLineTotal,
    };
  });

  const cgst = round2(totalGst / 2);
  const sgst = round2(totalGst - cgst);
  const taxSlabs = Array.from(slabMap.values())
    .sort((a, b) => a.rate - b.rate)
    .map((slab) => {
      const half = round2(slab.gstAmount / 2);
      return {
        rate: slab.rate,
        taxableAmount: slab.taxableAmount,
        cgst: half,
        sgst: round2(slab.gstAmount - half),
      };
    });

  const cashTendered = Math.ceil(grandTotal / 500) * 500 + (grandTotal % 500 === 0 ? 500 : 0);
  const changeAmount = round2(cashTendered - grandTotal);

  return {
    billNumber: `${prefix}000001`,
    status: 'Paid',
    createdAtIso,
    cashierName: userProfile?.name || 'Rahul Sharma',
    customerName: 'Ananya Verma',
    customerMobile: '9876543210',
    items,
    subtotal,
    discount: sampleDiscount,
    discountDetails: { effectiveDiscountPercent: 4.58 },
    cgst,
    sgst,
    gst: totalGst,
    total: grandTotal,
    taxSlabs,
    paymentMode: 'Cash',
    payments: [{ mode: 'Cash', amount: grandTotal }],
    amountReceived: cashTendered,
    changeAmount,
  };
}

export default function SettingsPage({
  settings,
  products,
  bills,
  customers,
  userProfile,
  onPrintSampleReceipt,
}) {
  const [form, setForm] = useState(() => formFromSettings(settings));
  const [adminPin, setAdminPin] = useState('');
  const [autoPrintAfterSave, setAutoPrintAfterSave] = useState(() => {
    try {
      const val = localStorage.getItem(AUTO_PRINT_KEY);
      return val === null ? true : val === 'true';
    } catch {
      return true;
    }
  });
  const [savedSnapshot, setSavedSnapshot] = useState(() =>
    buildSnapshot(formFromSettings(settings), '', autoPrintAfterSave)
  );
  const [mobilePreviewOpen, setMobilePreviewOpen] = useState(false);
  const [savingShop, setSavingShop] = useState(false);
  const [notice, setNotice] = useState('');
  const [error, setError] = useState('');
  const sampleTimestampRef = useRef(new Date().toISOString());
  const latestPinRef = useRef('');
  const autoPrintRef = useRef(autoPrintAfterSave);
  autoPrintRef.current = autoPrintAfterSave;

  useEffect(() => {
    const nextForm = formFromSettings(settings);
    setForm(nextForm);
    setSavedSnapshot(buildSnapshot(nextForm, latestPinRef.current, autoPrintRef.current));
  }, [settings]);

  useEffect(() => {
    const unsub = onSnapshot(doc(db, 'settings', 'security'), (snap) => {
      if (snap.exists()) {
        const loadedPin = snap.data()?.adminApprovalPin || '';
        latestPinRef.current = loadedPin;
        setAdminPin(loadedPin);
        setSavedSnapshot((prev) => {
          try {
            const parsed = JSON.parse(prev);
            return buildSnapshot(formFromSettings(parsed), loadedPin, autoPrintRef.current);
          } catch {
            return prev;
          }
        });
      }
    });
    return unsub;
  }, []);

  const currentSnapshot = useMemo(
    () => buildSnapshot(form, adminPin, autoPrintAfterSave),
    [form, adminPin, autoPrintAfterSave]
  );
  const hasUnsavedChanges = currentSnapshot !== savedSnapshot;

  const previewSettings = useMemo(
    () => ({
      ...form,
      paperWidth: form.paperWidth === '58mm' ? '58mm' : '80mm',
    }),
    [form]
  );

  const sampleBill = useMemo(
    () => buildSampleReceiptBill(form, userProfile, sampleTimestampRef.current),
    [form, userProfile]
  );

  async function handleSaveShop(e) {
    e.preventDefault();
    setSavingShop(true);
    setError('');
    setNotice('');
    try {
      const pinHash = await hashPinSha256(adminPin.trim());
      const normalizedPaperWidth = form.paperWidth === '58mm' ? '58mm' : '80mm';
      const normalizedFontSize = ['small', 'normal', 'large'].includes(form.receiptFontSize)
        ? form.receiptFontSize
        : 'normal';

      await setDoc(
        doc(db, 'settings', 'shop'),
        {
          shopName: form.shopName.trim(),
          address: form.address.trim(),
          phone: form.phone.trim(),
          gstNumber: form.gstNumber.trim(),
          footerMessage: form.footerMessage.trim(),
          returnPolicy: form.returnPolicy.trim(),
          pricesIncludeGst: Boolean(form.pricesIncludeGst),
          maxCashierDiscountPercent: Math.min(100, Math.max(0, Number(form.maxCashierDiscountPercent || 0))),
          billPrefix: (form.billPrefix.trim() || 'INV-').slice(0, 15),
          logoUrl: form.logoUrl.trim(),
          paperWidth: normalizedPaperWidth,
          receiptFontSize: normalizedFontSize,
          showLogo: Boolean(form.showLogo),
          showGstin: Boolean(form.showGstin),
          showGstSummary: Boolean(form.showGstSummary),
          showCustomerDetails: Boolean(form.showCustomerDetails),
          showCashierName: Boolean(form.showCashierName),
          showBillBarcode: Boolean(form.showBillBarcode),
          defaultGstPercent: Math.min(100, Math.max(0, Number(form.defaultGstPercent || 0))),
          defaultBeepEnabled: Boolean(form.defaultBeepEnabled),
          adminApprovalPinHash: pinHash,
          updatedAt: serverTimestamp(),
        },
        { merge: true }
      );

      await setDoc(
        doc(db, 'settings', 'security'),
        {
          adminApprovalPin: adminPin.trim(),
          updatedBy: userProfile?.uid || '',
          updatedAt: serverTimestamp(),
        },
        { merge: true }
      );

      try {
        localStorage.setItem(AUTO_PRINT_KEY, String(autoPrintAfterSave));
      } catch {
        // ignore
      }

      latestPinRef.current = adminPin;
      setSavedSnapshot(buildSnapshot(form, adminPin, autoPrintAfterSave));
      setNotice('Shop settings, receipt layout, GST rules, and approval PIN saved.');
    } catch (err) {
      setError(err?.message || 'Could not save shop settings.');
    } finally {
      setSavingShop(false);
    }
  }

  return (
    <div className="settings-page-wrap">
      <div className="page-header">
        <div>
          <h1 className="page-title">Shop Settings</h1>
          <p className="page-subtitle">
            Configure shop info, receipt design, GST rules, printer width, and data backups
          </p>
        </div>
        {hasUnsavedChanges && (
          <span className="badge badge-warning" role="status">
            Unsaved changes
          </span>
        )}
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

      <div className="settings-layout">
        {/* LEFT COLUMN: Settings Form Sections + Passwords + Backups */}
        <div className="settings-left-col">
          <form onSubmit={handleSaveShop} style={{ display: 'flex', flexDirection: 'column', gap: 18 }}>
            <div className="card" style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 8 }}>
                <h2 style={{ margin: 0, fontSize: '1.12rem', fontWeight: 700 }}>
                  Shop & Tax Details
                </h2>
                {hasUnsavedChanges && (
                  <span className="badge badge-warning">Unsaved changes</span>
                )}
              </div>

              <div className="field">
                <label className="field-label" htmlFor="shop-name">
                  Shop Name
                </label>
                <input
                  id="shop-name"
                  className="input"
                  value={form.shopName}
                  onChange={(e) => setForm({ ...form, shopName: e.target.value })}
                />
              </div>

              <div className="field">
                <label className="field-label" htmlFor="shop-address">
                  Shop Address
                </label>
                <textarea
                  id="shop-address"
                  className="textarea"
                  value={form.address}
                  onChange={(e) => setForm({ ...form, address: e.target.value })}
                />
              </div>

              <div className="form-grid">
                <div className="field">
                  <label className="field-label" htmlFor="shop-phone">
                    Phone Number
                  </label>
                  <input
                    id="shop-phone"
                    className="input"
                    value={form.phone}
                    onChange={(e) => setForm({ ...form, phone: e.target.value })}
                  />
                </div>
                <div className="field">
                  <label className="field-label" htmlFor="shop-gst">
                    GST Number (GSTIN)
                  </label>
                  <input
                    id="shop-gst"
                    className="input"
                    value={form.gstNumber}
                    onChange={(e) => setForm({ ...form, gstNumber: e.target.value })}
                  />
                  <span className="field-helper">Prints &ldquo;TAX INVOICE&rdquo; heading when set.</span>
                </div>
              </div>

              <div className="form-grid">
                <div className="field">
                  <label className="field-label" htmlFor="bill-prefix">
                    Bill Number Prefix
                  </label>
                  <input
                    id="bill-prefix"
                    className="input"
                    value={form.billPrefix}
                    onChange={(e) => setForm({ ...form, billPrefix: e.target.value })}
                    placeholder="INV-"
                  />
                </div>
                <div className="field">
                  <label className="field-label" htmlFor="logo-url">
                    Shop Logo URL (optional)
                  </label>
                  <input
                    id="logo-url"
                    className="input"
                    placeholder="https://..."
                    value={form.logoUrl}
                    onChange={(e) => setForm({ ...form, logoUrl: e.target.value })}
                  />
                </div>
              </div>
            </div>

            <div className="card" style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
              <h2 style={{ margin: 0, fontSize: '1.12rem', fontWeight: 700 }}>
                Receipt Layout & Printing
              </h2>

              <div className="form-grid">
                <div className="field">
                  <label className="field-label" htmlFor="paper-width">
                    Thermal Paper Width
                  </label>
                  <select
                    id="paper-width"
                    className="select"
                    value={form.paperWidth}
                    onChange={(e) => setForm({ ...form, paperWidth: e.target.value })}
                  >
                    <option value="80mm">80mm (Standard)</option>
                    <option value="58mm">58mm (Compact)</option>
                  </select>
                </div>

                <div className="field">
                  <label className="field-label" htmlFor="receipt-font-size">
                    Receipt Font Size
                  </label>
                  <select
                    id="receipt-font-size"
                    className="select"
                    value={form.receiptFontSize}
                    onChange={(e) => setForm({ ...form, receiptFontSize: e.target.value })}
                  >
                    <option value="small">Small</option>
                    <option value="normal">Normal</option>
                    <option value="large">Large</option>
                  </select>
                </div>
              </div>

              <div className="form-grid" style={{ gap: 10 }}>
                <label style={{ display: 'flex', alignItems: 'center', gap: 10, fontWeight: 600, cursor: 'pointer' }}>
                  <input
                    id="toggle-show-logo"
                    type="checkbox"
                    checked={form.showLogo}
                    onChange={(e) => setForm({ ...form, showLogo: e.target.checked })}
                    style={{ width: 18, height: 18 }}
                  />
                  <span>Show logo</span>
                </label>

                <label style={{ display: 'flex', alignItems: 'center', gap: 10, fontWeight: 600, cursor: 'pointer' }}>
                  <input
                    id="toggle-show-gstin"
                    type="checkbox"
                    checked={form.showGstin}
                    onChange={(e) => setForm({ ...form, showGstin: e.target.checked })}
                    style={{ width: 18, height: 18 }}
                  />
                  <span>Show GSTIN</span>
                </label>

                <label style={{ display: 'flex', alignItems: 'center', gap: 10, fontWeight: 600, cursor: 'pointer' }}>
                  <input
                    id="toggle-show-gst-summary"
                    type="checkbox"
                    checked={form.showGstSummary}
                    onChange={(e) => setForm({ ...form, showGstSummary: e.target.checked })}
                    style={{ width: 18, height: 18 }}
                  />
                  <span>Show GST summary table</span>
                </label>

                <label style={{ display: 'flex', alignItems: 'center', gap: 10, fontWeight: 600, cursor: 'pointer' }}>
                  <input
                    id="toggle-show-customer"
                    type="checkbox"
                    checked={form.showCustomerDetails}
                    onChange={(e) => setForm({ ...form, showCustomerDetails: e.target.checked })}
                    style={{ width: 18, height: 18 }}
                  />
                  <span>Show customer name and mobile</span>
                </label>

                <label style={{ display: 'flex', alignItems: 'center', gap: 10, fontWeight: 600, cursor: 'pointer' }}>
                  <input
                    id="toggle-show-cashier"
                    type="checkbox"
                    checked={form.showCashierName}
                    onChange={(e) => setForm({ ...form, showCashierName: e.target.checked })}
                    style={{ width: 18, height: 18 }}
                  />
                  <span>Show cashier name</span>
                </label>

                <label style={{ display: 'flex', alignItems: 'center', gap: 10, fontWeight: 600, cursor: 'pointer' }}>
                  <input
                    id="toggle-show-barcode"
                    type="checkbox"
                    checked={form.showBillBarcode}
                    onChange={(e) => setForm({ ...form, showBillBarcode: e.target.checked })}
                    style={{ width: 18, height: 18 }}
                  />
                  <span>Show bill barcode</span>
                </label>

                <label style={{ display: 'flex', alignItems: 'center', gap: 10, fontWeight: 600, cursor: 'pointer' }}>
                  <input
                    id="toggle-auto-print"
                    type="checkbox"
                    checked={autoPrintAfterSave}
                    onChange={(e) => setAutoPrintAfterSave(e.target.checked)}
                    style={{ width: 18, height: 18 }}
                  />
                  <span>Auto print after save</span>
                </label>
              </div>

              <div className="field">
                <label className="field-label" htmlFor="shop-footer">
                  Receipt Footer Message
                </label>
                <input
                  id="shop-footer"
                  className="input"
                  value={form.footerMessage}
                  onChange={(e) => setForm({ ...form, footerMessage: e.target.value })}
                />
              </div>

              <div className="field">
                <label className="field-label" htmlFor="return-policy">
                  Return / Exchange Policy Line
                </label>
                <input
                  id="return-policy"
                  className="input"
                  placeholder="e.g. Exchange within 7 days with bill & box"
                  value={form.returnPolicy}
                  onChange={(e) => setForm({ ...form, returnPolicy: e.target.value })}
                />
              </div>
            </div>

            <div className="card" style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
              <h2 style={{ margin: 0, fontSize: '1.12rem', fontWeight: 700 }}>
                Billing, GST & Security Rules
              </h2>

              <div className="form-grid">
                <div className="field">
                  <label className="field-label" htmlFor="def-gst">
                    Default Product GST %
                  </label>
                  <select
                    id="def-gst"
                    className="select"
                    value={form.defaultGstPercent}
                    onChange={(e) => setForm({ ...form, defaultGstPercent: e.target.value })}
                  >
                    <option value="0">0%</option>
                    <option value="5">5%</option>
                    <option value="12">12%</option>
                    <option value="18">18%</option>
                    <option value="28">28%</option>
                  </select>
                </div>

                <div className="field">
                  <label className="field-label" htmlFor="max-disc">
                    Max Cashier Discount %
                  </label>
                  <input
                    id="max-disc"
                    type="number"
                    min="0"
                    max="100"
                    className="input"
                    value={form.maxCashierDiscountPercent}
                    onChange={(e) =>
                      setForm({ ...form, maxCashierDiscountPercent: e.target.value })
                    }
                  />
                </div>
              </div>

              <div className="field">
                <label className="field-label" htmlFor="admin-pin">
                  Admin Approval PIN
                </label>
                <input
                  id="admin-pin"
                  type="password"
                  className="input"
                  placeholder="e.g. 1234"
                  value={adminPin}
                  onChange={(e) => setAdminPin(e.target.value)}
                />
                <span className="field-helper">Used to approve discounts above cashier limit.</span>
              </div>

              <label style={{ display: 'flex', alignItems: 'center', gap: 10, fontWeight: 600, cursor: 'pointer' }}>
                <input
                  type="checkbox"
                  checked={form.pricesIncludeGst}
                  onChange={(e) => setForm({ ...form, pricesIncludeGst: e.target.checked })}
                  style={{ width: 18, height: 18 }}
                />
                <span>Prices include GST (MRP is GST-inclusive)</span>
              </label>

              <label style={{ display: 'flex', alignItems: 'center', gap: 10, fontWeight: 600, cursor: 'pointer' }}>
                <input
                  type="checkbox"
                  checked={form.defaultBeepEnabled}
                  onChange={(e) => setForm({ ...form, defaultBeepEnabled: e.target.checked })}
                  style={{ width: 18, height: 18 }}
                />
                <span>Enable scanner beep sound by default</span>
              </label>

              <button type="submit" className="btn btn-primary btn-lg" disabled={savingShop}>
                {savingShop ? 'Saving...' : 'Save Settings'}
              </button>
            </div>
          </form>

          {/* Change Passwords (Owner only) */}
          <div className="card">
            <div style={{ display: 'flex', alignItems: 'center', gap: 10, marginBottom: 8 }}>
              <ShieldIcon size={20} />
              <h2 style={{ margin: 0, fontSize: '1.12rem', fontWeight: 700 }}>
                Change Passwords
              </h2>
            </div>
            <div className="alert-banner alert-warning" style={{ marginBottom: 14 }}>
              <span>
                Change the default passwords before using the system in your shop.
              </span>
            </div>
            <p style={{ marginTop: 0, color: 'var(--color-text-secondary)', lineHeight: 1.5 }}>
              Because this shop runs on the free Firebase Spark plan (no Cloud Functions), login passwords are changed using the local Python Admin SDK script:
            </p>
            <pre
              style={{
                margin: 0,
                padding: 12,
                borderRadius: 10,
                background: 'var(--color-surface-subtle)',
                border: '1px solid var(--color-border)',
                fontSize: '0.84rem',
                overflowX: 'auto',
              }}
            >
              .\functions\venv\Scripts\python.exe functions\set_passwords.py
            </pre>
            <p className="field-helper" style={{ marginTop: 10, marginBottom: 0 }}>
              Edit the desired passwords in <code>functions/set_passwords.py</code> and run the command above on your Windows PC.
            </p>
          </div>

          {/* Data Backup */}
          <div className="card">
            <h2 style={{ margin: '0 0 10px', fontSize: '1.12rem', fontWeight: 700 }}>
              Data Backup & Export
            </h2>
            <p style={{ marginTop: 0, color: 'var(--color-text-secondary)' }}>
              Download a safe copy of your products, bills, and customer list anytime.
            </p>
            <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
              <button
                type="button"
                className="btn btn-outline"
                onClick={() =>
                  exportRowsToCsv(
                    ['Name', 'Category', 'Brand', 'Size', 'Color', 'Barcode', 'Cost', 'MRP', 'GST %', 'Stock'],
                    products.map((p) => [
                      p.name,
                      p.category,
                      p.brand,
                      p.size,
                      p.color,
                      p.barcode,
                      p.costPrice,
                      p.sellingPrice,
                      p.gstPercent,
                      p.stock,
                    ]),
                    'products-backup.csv'
                  )
                }
              >
                <DownloadIcon size={18} />
                <span>Export Products CSV ({products.length})</span>
              </button>
              <button
                type="button"
                className="btn btn-outline"
                onClick={() => exportBillsToCsv(bills, 'bills-backup.csv')}
              >
                <DownloadIcon size={18} />
                <span>Export Bills CSV ({bills.length})</span>
              </button>
              <button
                type="button"
                className="btn btn-outline"
                onClick={() =>
                  exportRowsToCsv(
                    ['Name', 'Mobile', 'Bills', 'Total Spent'],
                    customers.map((c) => [c.name, c.mobile, c.billCount || 0, c.totalSpent || 0]),
                    'customers-backup.csv'
                  )
                }
              >
                <DownloadIcon size={18} />
                <span>Export Customers CSV ({customers.length})</span>
              </button>
              <button
                type="button"
                className="btn btn-primary"
                onClick={() =>
                  exportJsonBackup(
                    { exportedAt: new Date().toISOString(), products, bills, customers },
                    `kanaku-pos-backup-${new Date().toISOString().slice(0, 10)}.json`
                  )
                }
              >
                <DownloadIcon size={18} />
                <span>Download Full JSON Backup</span>
              </button>
            </div>
          </div>
        </div>

        {/* RIGHT COLUMN: Sticky Live Receipt Preview (768px and above) */}
        <aside className="settings-preview-col" aria-label="Live receipt preview">
          <div className="card settings-preview-card">
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', gap: 10 }}>
              <div>
                <h2 style={{ margin: 0, fontSize: '1.12rem', fontWeight: 700 }}>
                  Live Receipt Preview
                </h2>
                <div style={{ fontSize: '0.84rem', color: 'var(--color-text-secondary)', marginTop: 2 }}>
                  Updates as you type
                </div>
              </div>
              <span className="badge badge-info">{previewSettings.paperWidth}</span>
            </div>

            <div className="receipt-preview-stage">
              <div
                className={`receipt-preview-paper ${
                  previewSettings.paperWidth === '58mm' ? 'is-58mm' : 'is-80mm'
                }`}
              >
                <Receipt80mm bill={sampleBill} settings={previewSettings} />
              </div>
            </div>

            <button
              type="button"
              className="btn btn-outline"
              style={{ width: '100%' }}
              onClick={() => onPrintSampleReceipt?.(sampleBill, previewSettings)}
            >
              <PrinterIcon size={18} />
              <span>Print sample receipt</span>
            </button>
          </div>
        </aside>
      </div>

      {/* MOBILE Sticky Bottom "Preview receipt" Bar (below 768px) */}
      <div className="mobile-settings-preview-bar">
        <div style={{ minWidth: 0 }}>
          <div style={{ fontWeight: 700, fontSize: '0.88rem' }}>
            Receipt ({previewSettings.paperWidth})
          </div>
          <div style={{ fontSize: '0.76rem', color: 'var(--color-text-secondary)' }}>
            {hasUnsavedChanges ? 'Unsaved edits synced' : 'Matches saved layout'}
          </div>
        </div>
        <button
          type="button"
          className="btn btn-primary"
          style={{ flexShrink: 0 }}
          onClick={() => setMobilePreviewOpen(true)}
        >
          <ReceiptIcon size={18} />
          <span>Preview receipt</span>
        </button>
      </div>

      {/* MOBILE Full-Screen Receipt Preview Sheet */}
      {mobilePreviewOpen && (
        <div
          className="mobile-receipt-sheet-backdrop"
          role="dialog"
          aria-modal="true"
          aria-label="Live Receipt Preview"
        >
          <div className="mobile-receipt-sheet">
            <div className="mobile-receipt-sheet-header">
              <div>
                <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                  <strong style={{ fontSize: '1.05rem' }}>Live Receipt Preview</strong>
                  <span className="badge badge-info">{previewSettings.paperWidth}</span>
                </div>
                <div style={{ fontSize: '0.78rem', color: 'var(--color-text-secondary)' }}>
                  Updates as you type
                </div>
              </div>
              <button
                type="button"
                className="btn btn-sm btn-outline"
                onClick={() => setMobilePreviewOpen(false)}
              >
                Close
              </button>
            </div>

            <div className="mobile-receipt-sheet-body">
              <div
                className={`receipt-preview-paper ${
                  previewSettings.paperWidth === '58mm' ? 'is-58mm' : 'is-80mm'
                }`}
              >
                <Receipt80mm bill={sampleBill} settings={previewSettings} />
              </div>
            </div>

            <div className="mobile-receipt-sheet-footer">
              <button
                type="button"
                className="btn btn-primary btn-lg"
                style={{ width: '100%' }}
                onClick={() => onPrintSampleReceipt?.(sampleBill, previewSettings)}
              >
                <PrinterIcon size={18} />
                <span>Print sample receipt</span>
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

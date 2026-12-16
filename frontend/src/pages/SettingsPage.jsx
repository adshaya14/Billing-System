import React, { useEffect, useState } from 'react';
import { doc, onSnapshot, serverTimestamp, setDoc } from 'firebase/firestore';
import { callBackend, db } from '../firebase';
import { exportBillsToCsv, exportJsonBackup, exportRowsToCsv } from '../utils/format';
import { AlertIcon, CheckCircleIcon, DownloadIcon, ShieldIcon } from '../components/Icons';

export default function SettingsPage({ settings, products, bills, customers, userProfile }) {
  const [form, setForm] = useState({
    shopName: '',
    address: '',
    phone: '',
    gstNumber: '',
    footerMessage: '',
    pricesIncludeGst: true,
    maxCashierDiscountPercent: '10',
    billPrefix: 'INV-',
    logoUrl: '',
    paperWidth: '80mm',
    defaultGstPercent: '12',
    defaultBeepEnabled: true,
  });
  const [adminPin, setAdminPin] = useState('');
  const [autoPrintAfterSave, setAutoPrintAfterSave] = useState(() => {
    try {
      const val = localStorage.getItem('stepstyle_pos_auto_print_v1');
      return val === null ? true : val === 'true';
    } catch {
      return true;
    }
  });
  const [ownerPassword, setOwnerPassword] = useState('');
  const [cashierPassword, setCashierPassword] = useState('');
  const [savingPasswords, setSavingPasswords] = useState(false);
  const [savingShop, setSavingShop] = useState(false);
  const [notice, setNotice] = useState('');
  const [error, setError] = useState('');

  useEffect(() => {
    setForm({
      shopName: settings?.shopName || '',
      address: settings?.address || '',
      phone: settings?.phone || '',
      gstNumber: settings?.gstNumber || '',
      footerMessage: settings?.footerMessage || 'Thank you, visit again',
      pricesIncludeGst: settings?.pricesIncludeGst !== false,
      maxCashierDiscountPercent: String(settings?.maxCashierDiscountPercent ?? 10),
      billPrefix: settings?.billPrefix || 'INV-',
      logoUrl: settings?.logoUrl || '',
      paperWidth: settings?.paperWidth || '80mm',
      defaultGstPercent: String(settings?.defaultGstPercent ?? 12),
      defaultBeepEnabled: settings?.defaultBeepEnabled !== false,
    });
  }, [settings]);

  useEffect(() => {
    const unsub = onSnapshot(doc(db, 'settings', 'security'), (snap) => {
      if (snap.exists()) {
        setAdminPin(snap.data()?.adminApprovalPin || '');
      }
    });
    return unsub;
  }, []);

  async function handleSaveShop(e) {
    e.preventDefault();
    setSavingShop(true);
    setError('');
    setNotice('');
    try {
      await setDoc(
        doc(db, 'settings', 'shop'),
        {
          shopName: form.shopName.trim(),
          address: form.address.trim(),
          phone: form.phone.trim(),
          gstNumber: form.gstNumber.trim(),
          footerMessage: form.footerMessage.trim(),
          pricesIncludeGst: Boolean(form.pricesIncludeGst),
          maxCashierDiscountPercent: Math.min(100, Math.max(0, Number(form.maxCashierDiscountPercent || 0))),
          billPrefix: (form.billPrefix.trim() || 'INV-').slice(0, 15),
          logoUrl: form.logoUrl.trim(),
          paperWidth: form.paperWidth === '58mm' ? '58mm' : '80mm',
          defaultGstPercent: Math.min(100, Math.max(0, Number(form.defaultGstPercent || 0))),
          defaultBeepEnabled: Boolean(form.defaultBeepEnabled),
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
        localStorage.setItem('stepstyle_pos_auto_print_v1', String(autoPrintAfterSave));
      } catch {
        // ignore
      }

      setNotice('Shop settings, GST rules, and approval PIN saved.');
    } catch (err) {
      setError(err?.message || 'Could not save shop settings.');
    } finally {
      setSavingShop(false);
    }
  }

  async function handleChangePasswords(e) {
    e.preventDefault();
    setError('');
    setNotice('');

    if (!ownerPassword && !cashierPassword) {
      setError('Enter a new Owner password, a new Billing password, or both.');
      return;
    }
    if (ownerPassword && ownerPassword.length < 6) {
      setError('Owner password must be at least 6 characters.');
      return;
    }
    if (cashierPassword && cashierPassword.length < 6) {
      setError('Billing password must be at least 6 characters.');
      return;
    }

    setSavingPasswords(true);
    try {
      const res = await callBackend('change_pos_passwords', {
        ownerPassword,
        cashierPassword,
      });
      const updated = (res.data?.updated || []).join(' & ');
      setNotice(`Updated password for: ${updated}.`);
      setOwnerPassword('');
      setCashierPassword('');
    } catch (err) {
      setError(err?.message || 'Could not update passwords.');
    } finally {
      setSavingPasswords(false);
    }
  }

  return (
    <div>
      <div className="page-header">
        <div>
          <h1 className="page-title">Shop Settings</h1>
          <p className="page-subtitle">
            Configure GST rules, invoice prefix, discount limits, printer width, and data backups
          </p>
        </div>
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

      <div className="auto-cards-grid">
        <div className="card">
          <h2 style={{ margin: '0 0 14px', fontSize: '1.15rem', fontWeight: 700 }}>
            Invoice & Billing Rules
          </h2>
          <form onSubmit={handleSaveShop} style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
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
            </div>

            <div className="form-grid">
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
            </div>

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

            <label style={{ display: 'flex', alignItems: 'center', gap: 10, fontWeight: 600, cursor: 'pointer' }}>
              <input
                type="checkbox"
                checked={form.pricesIncludeGst}
                onChange={(e) => setForm({ ...form, pricesIncludeGst: e.target.checked })}
                style={{ width: 20, height: 20 }}
              />
              <span>Prices include GST (MRP is GST-inclusive)</span>
            </label>

            <label style={{ display: 'flex', alignItems: 'center', gap: 10, fontWeight: 600, cursor: 'pointer' }}>
              <input
                type="checkbox"
                checked={form.defaultBeepEnabled}
                onChange={(e) => setForm({ ...form, defaultBeepEnabled: e.target.checked })}
                style={{ width: 20, height: 20 }}
              />
              <span>Enable scanner beep sound by default</span>
            </label>

            <label style={{ display: 'flex', alignItems: 'center', gap: 10, fontWeight: 600, cursor: 'pointer' }}>
              <input
                type="checkbox"
                checked={autoPrintAfterSave}
                onChange={(e) => setAutoPrintAfterSave(e.target.checked)}
                style={{ width: 20, height: 20 }}
              />
              <span>Auto print after save</span>
            </label>

            <div className="field">
              <label className="field-label" htmlFor="shop-footer">
                Bill Footer Message
              </label>
              <input
                id="shop-footer"
                className="input"
                value={form.footerMessage}
                onChange={(e) => setForm({ ...form, footerMessage: e.target.value })}
              />
            </div>

            <button type="submit" className="btn btn-primary btn-lg" disabled={savingShop}>
              {savingShop ? 'Saving...' : 'Save Settings'}
            </button>
          </form>
        </div>

        {/* Change Passwords (Owner only) */}
        <div style={{ display: 'flex', flexDirection: 'column', gap: 20 }}>
          <div className="card">
            <div style={{ display: 'flex', alignItems: 'center', gap: 10, marginBottom: 8 }}>
              <ShieldIcon size={20} />
              <h2 style={{ margin: 0, fontSize: '1.15rem', fontWeight: 700 }}>
                Change Passwords
              </h2>
            </div>
            <div className="alert-banner alert-warning" style={{ marginBottom: 14 }}>
              <span>
                Change the default passwords before using the system in your shop.
              </span>
            </div>
            <form onSubmit={handleChangePasswords} style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
              <div className="field">
                <label className="field-label" htmlFor="new-owner-pass">
                  New Owner Password
                </label>
                <input
                  id="new-owner-pass"
                  type="password"
                  minLength={6}
                  className="input"
                  placeholder="Leave blank to keep current"
                  value={ownerPassword}
                  onChange={(e) => setOwnerPassword(e.target.value)}
                />
              </div>
              <div className="field">
                <label className="field-label" htmlFor="new-cashier-pass">
                  New Billing Password
                </label>
                <input
                  id="new-cashier-pass"
                  type="password"
                  minLength={6}
                  className="input"
                  placeholder="Leave blank to keep current"
                  value={cashierPassword}
                  onChange={(e) => setCashierPassword(e.target.value)}
                />
              </div>
              <button type="submit" className="btn btn-primary" disabled={savingPasswords}>
                {savingPasswords ? 'Updating...' : 'Update Passwords'}
              </button>
            </form>
          </div>

          {/* Phase 2: Data Backup */}
          <div className="card">
            <h2 style={{ margin: '0 0 10px', fontSize: '1.15rem', fontWeight: 700 }}>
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
                  `stepstyle-backup-${new Date().toISOString().slice(0, 10)}.json`
                )
              }
            >
              <DownloadIcon size={18} />
              <span>Download Full JSON Backup</span>
            </button>
          </div>
        </div>
        </div>
      </div>
    </div>
  );
}

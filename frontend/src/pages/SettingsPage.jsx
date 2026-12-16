import React, { useEffect, useState } from 'react';
import {
  collection,
  doc,
  onSnapshot,
  serverTimestamp,
  setDoc,
  updateDoc,
} from 'firebase/firestore';
import { callBackend, db } from '../firebase';
import { AlertIcon, CheckCircleIcon, PlusIcon } from '../components/Icons';

export default function SettingsPage({ settings }) {
  const [form, setForm] = useState({
    shopName: '',
    address: '',
    phone: '',
    gstNumber: '',
    footerMessage: '',
  });
  const [savingShop, setSavingShop] = useState(false);
  const [notice, setNotice] = useState('');
  const [error, setError] = useState('');

  const [staffList, setStaffList] = useState([]);
  const [staffForm, setStaffForm] = useState({
    name: '',
    email: '',
    password: '',
    role: 'cashier',
  });
  const [creatingUser, setCreatingUser] = useState(false);

  useEffect(() => {
    setForm({
      shopName: settings?.shopName || '',
      address: settings?.address || '',
      phone: settings?.phone || '',
      gstNumber: settings?.gstNumber || '',
      footerMessage: settings?.footerMessage || 'Thank you, visit again',
    });
  }, [settings]);

  useEffect(() => {
    const unsub = onSnapshot(collection(db, 'users'), (snap) => {
      setStaffList(snap.docs.map((d) => ({ id: d.id, ...d.data() })));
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
          updatedAt: serverTimestamp(),
        },
        { merge: true }
      );
      setNotice('Shop details saved. They will appear on all printed bills and stickers.');
    } catch (err) {
      setError(err?.message || 'Could not save shop settings.');
    } finally {
      setSavingShop(false);
    }
  }

  async function handleCreateStaff(e) {
    e.preventDefault();
    setCreatingUser(true);
    setError('');
    setNotice('');
    try {
      const res = await callBackend('create_staff_user', staffForm);
      setNotice(`Staff account created for ${res.data.name} (${res.data.role}).`);
      setStaffForm({ name: '', email: '', password: '', role: 'cashier' });
    } catch (err) {
      setError(err?.message || 'Could not create staff account.');
    } finally {
      setCreatingUser(false);
    }
  }

  async function toggleUserActive(user) {
    await updateDoc(doc(db, 'users', user.id), {
      active: user.active === false,
      updatedAt: serverTimestamp(),
    });
  }

  return (
    <div>
      <div className="page-header">
        <div>
          <h1 className="page-title">Shop Settings & Staff</h1>
          <p className="page-subtitle">
            Configure receipt header/footer details and manage cashier accounts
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

      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(360px, 1fr))', gap: 20 }}>
        {/* Shop Details */}
        <div className="card">
          <h2 style={{ margin: '0 0 14px', fontSize: '1.15rem', fontWeight: 700 }}>
            Shop Details (Printed on Every Bill)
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
                placeholder="e.g. StepStyle Footwear & Accessories"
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
                placeholder="Street, Area, City, PIN"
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
                  placeholder="+91 98765 43210"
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
                  placeholder="29ABCDE1234F1Z5"
                />
              </div>
            </div>

            <div className="field">
              <label className="field-label" htmlFor="shop-footer">
                Bill Footer Message
              </label>
              <input
                id="shop-footer"
                className="input"
                value={form.footerMessage}
                onChange={(e) => setForm({ ...form, footerMessage: e.target.value })}
                placeholder="Thank you, visit again!"
              />
            </div>

            <button type="submit" className="btn btn-primary" disabled={savingShop}>
              {savingShop ? 'Saving...' : 'Save Shop Details'}
            </button>
          </form>
        </div>

        {/* Staff Users */}
        <div className="card">
          <h2 style={{ margin: '0 0 14px', fontSize: '1.15rem', fontWeight: 700 }}>
            Staff Accounts
          </h2>

          <form
            onSubmit={handleCreateStaff}
            style={{
              background: 'var(--color-bg)',
              padding: 14,
              borderRadius: 'var(--radius-sm)',
              marginBottom: 18,
              display: 'flex',
              flexDirection: 'column',
              gap: 12,
            }}
          >
            <div style={{ fontWeight: 700 }}>Add New Cashier or Owner</div>
            <div className="form-grid">
              <div className="field">
                <label className="field-label" htmlFor="staff-name">
                  Full Name
                </label>
                <input
                  id="staff-name"
                  className="input"
                  value={staffForm.name}
                  onChange={(e) => setStaffForm({ ...staffForm, name: e.target.value })}
                  required
                />
              </div>
              <div className="field">
                <label className="field-label" htmlFor="staff-role">
                  Role
                </label>
                <select
                  id="staff-role"
                  className="select"
                  value={staffForm.role}
                  onChange={(e) => setStaffForm({ ...staffForm, role: e.target.value })}
                >
                  <option value="cashier">Cashier (Billing & Bills only)</option>
                  <option value="admin">Owner / Admin (Full access)</option>
                </select>
              </div>
              <div className="field">
                <label className="field-label" htmlFor="staff-email">
                  Email
                </label>
                <input
                  id="staff-email"
                  type="email"
                  className="input"
                  value={staffForm.email}
                  onChange={(e) => setStaffForm({ ...staffForm, email: e.target.value })}
                  required
                />
              </div>
              <div className="field">
                <label className="field-label" htmlFor="staff-pass">
                  Password
                </label>
                <input
                  id="staff-pass"
                  type="password"
                  minLength={6}
                  className="input"
                  placeholder="Min 6 characters"
                  value={staffForm.password}
                  onChange={(e) => setStaffForm({ ...staffForm, password: e.target.value })}
                  required
                />
              </div>
            </div>
            <button type="submit" className="btn btn-primary" disabled={creatingUser}>
              <PlusIcon size={18} />
              <span>{creatingUser ? 'Creating account...' : 'Create Staff Account'}</span>
            </button>
          </form>

          <div className="table-wrap">
            <table className="table">
              <thead>
                <tr>
                  <th>Name</th>
                  <th>Role</th>
                  <th>Status</th>
                  <th />
                </tr>
              </thead>
              <tbody>
                {staffList.map((u) => (
                  <tr key={u.id}>
                    <td>
                      <div style={{ fontWeight: 600 }}>{u.name}</div>
                      <div style={{ fontSize: '0.82rem', color: 'var(--color-text-secondary)' }}>
                        {u.email}
                      </div>
                    </td>
                    <td style={{ textTransform: 'capitalize', fontWeight: 600 }}>{u.role}</td>
                    <td>
                      {u.active === false ? (
                        <span className="badge badge-error">Disabled</span>
                      ) : (
                        <span className="badge badge-success">Active</span>
                      )}
                    </td>
                    <td>
                      <button
                        type="button"
                        className="btn btn-sm btn-outline"
                        onClick={() => toggleUserActive(u)}
                      >
                        {u.active === false ? 'Enable' : 'Disable'}
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      </div>
    </div>
  );
}

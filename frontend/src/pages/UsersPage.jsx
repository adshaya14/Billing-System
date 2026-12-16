import React, { useEffect, useState } from 'react';
import { collection, onSnapshot } from 'firebase/firestore';
import { callBackend, db } from '../firebase';
import { AlertIcon, CheckCircleIcon, PlusIcon } from '../components/Icons';

export default function UsersPage({ currentUid }) {
  const [staffList, setStaffList] = useState([]);
  const [form, setForm] = useState({
    name: '',
    email: '',
    password: '',
    role: 'cashier',
  });
  const [creating, setCreating] = useState(false);
  const [updatingUid, setUpdatingUid] = useState('');
  const [notice, setNotice] = useState('');
  const [error, setError] = useState('');

  useEffect(() => {
    const unsub = onSnapshot(collection(db, 'users'), (snap) => {
      const list = snap.docs.map((d) => ({ id: d.id, ...d.data() }));
      list.sort((a, b) => String(a.name || '').localeCompare(String(b.name || '')));
      setStaffList(list);
    });
    return unsub;
  }, []);

  async function handleCreateUser(e) {
    e.preventDefault();
    setCreating(true);
    setError('');
    setNotice('');
    try {
      const res = await callBackend('create_user', form);
      setNotice(`Created ${res.data.role} account for ${res.data.name} (${res.data.email}).`);
      setForm({ name: '', email: '', password: '', role: 'cashier' });
    } catch (err) {
      setError(err?.message || 'Could not create user.');
    } finally {
      setCreating(false);
    }
  }

  async function handleToggleActive(user) {
    setUpdatingUid(user.id);
    setError('');
    setNotice('');
    const nextActive = user.active === false;
    try {
      await callBackend('deactivate_user', {
        uid: user.id,
        active: nextActive,
      });
      setNotice(
        `${user.name} has been ${nextActive ? 'reactivated' : 'deactivated (login blocked)'}.`
      );
    } catch (err) {
      setError(err?.message || 'Could not update user status.');
    } finally {
      setUpdatingUid('');
    }
  }

  async function handleRoleChange(user, role) {
    setUpdatingUid(user.id);
    setError('');
    try {
      await callBackend('deactivate_user', {
        uid: user.id,
        active: user.active !== false,
        role,
      });
      setNotice(`Updated ${user.name}'s role to ${role}.`);
    } catch (err) {
      setError(err?.message || 'Could not update role.');
    } finally {
      setUpdatingUid('');
    }
  }

  return (
    <div>
      <div className="page-header">
        <div>
          <h1 className="page-title">Staff & Users</h1>
          <p className="page-subtitle">
            Create cashier and owner accounts, change roles, or deactivate access immediately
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

      <div style={{ display: 'grid', gridTemplateColumns: 'minmax(300px, 1fr) minmax(0, 1.4fr)', gap: 20, alignItems: 'start' }}>
        <div className="card">
          <h2 style={{ margin: '0 0 14px', fontSize: '1.15rem', fontWeight: 700 }}>
            Add Staff Account
          </h2>
          <form onSubmit={handleCreateUser} style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
            <div className="field">
              <label className="field-label" htmlFor="u-name">
                Full Name *
              </label>
              <input
                id="u-name"
                className="input"
                placeholder="e.g. Kiran Kumar"
                value={form.name}
                onChange={(e) => setForm({ ...form, name: e.target.value })}
                required
              />
            </div>

            <div className="field">
              <label className="field-label" htmlFor="u-email">
                Email Address *
              </label>
              <input
                id="u-email"
                type="email"
                className="input"
                placeholder="kiran@stepstyle.in"
                value={form.email}
                onChange={(e) => setForm({ ...form, email: e.target.value })}
                required
              />
            </div>

            <div className="field">
              <label className="field-label" htmlFor="u-pass">
                Password *
              </label>
              <input
                id="u-pass"
                type="password"
                minLength={6}
                className="input"
                placeholder="Minimum 6 characters"
                value={form.password}
                onChange={(e) => setForm({ ...form, password: e.target.value })}
                required
              />
            </div>

            <div className="field">
              <label className="field-label" htmlFor="u-role">
                Role
              </label>
              <select
                id="u-role"
                className="select"
                value={form.role}
                onChange={(e) => setForm({ ...form, role: e.target.value })}
              >
                <option value="cashier">Cashier (Billing, Returns & Bills)</option>
                <option value="admin">Owner / Admin (Full access)</option>
              </select>
            </div>

            <button type="submit" className="btn btn-primary btn-lg" disabled={creating}>
              <PlusIcon size={18} />
              <span>{creating ? 'Creating...' : 'Create Account'}</span>
            </button>
          </form>
        </div>

        <div className="card" style={{ padding: 0, overflow: 'hidden' }}>
          <div style={{ padding: '16px 18px', borderBottom: '1px solid var(--color-border)' }}>
            <h2 style={{ margin: 0, fontSize: '1.1rem', fontWeight: 700 }}>
              All Staff ({staffList.length})
            </h2>
          </div>
          <div className="table-wrap">
            <table className="table">
              <thead>
                <tr>
                  <th>Name</th>
                  <th>Role</th>
                  <th>Status</th>
                  <th>Action</th>
                </tr>
              </thead>
              <tbody>
                {staffList.map((u) => {
                  const isSelf = u.id === currentUid;
                  return (
                    <tr key={u.id}>
                      <td>
                        <div style={{ fontWeight: 600 }}>
                          {u.name} {isSelf ? '(You)' : ''}
                        </div>
                        <div style={{ fontSize: '0.82rem', color: 'var(--color-text-secondary)' }}>
                          {String(u.email || '').endsWith('@stepstyle.local')
                            ? 'Built-in POS account'
                            : u.email}
                        </div>
                      </td>
                      <td>
                        <select
                          className="select"
                          style={{ minHeight: 38, width: 'auto' }}
                          disabled={isSelf || updatingUid === u.id}
                          value={u.role || 'cashier'}
                          onChange={(e) => handleRoleChange(u, e.target.value)}
                          aria-label={`Role for ${u.name}`}
                        >
                          <option value="cashier">Cashier</option>
                          <option value="admin">Admin</option>
                        </select>
                      </td>
                      <td>
                        {u.active === false ? (
                          <span className="badge badge-error">Deactivated</span>
                        ) : (
                          <span className="badge badge-success">Active</span>
                        )}
                      </td>
                      <td>
                        <button
                          type="button"
                          className={`btn btn-sm ${
                            u.active === false ? 'btn-primary' : 'btn-outline'
                          }`}
                          disabled={isSelf || updatingUid === u.id}
                          onClick={() => handleToggleActive(u)}
                        >
                          {u.active === false ? 'Activate' : 'Deactivate'}
                        </button>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>
      </div>
    </div>
  );
}

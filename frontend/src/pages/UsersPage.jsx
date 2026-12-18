import React, { useEffect, useMemo, useState } from 'react';
import {
  addDoc,
  collection,
  doc,
  onSnapshot,
  serverTimestamp,
  setDoc,
  updateDoc,
} from 'firebase/firestore';
import { createStaffAccountClientSide, db } from '../firebase';
import { formatDateTime } from '../utils/format';
import ConfirmModal from '../components/ConfirmModal';
import {
  AlertIcon,
  CheckCircleIcon,
  EditIcon,
  EyeIcon,
  EyeOffIcon,
  PlusIcon,
  ShieldIcon,
} from '../components/Icons';

function getUsernameFromUser(u) {
  if (u.username) return String(u.username).toLowerCase();
  const email = String(u.email || '');
  if (email.includes('@')) return email.split('@')[0].toLowerCase();
  return '';
}

function isBuiltInAccount(u) {
  const uname = getUsernameFromUser(u);
  const email = String(u.email || '').toLowerCase();
  return (
    email === 'owner@stepstyle.local' ||
    email === 'cashier@stepstyle.local' ||
    uname === 'owner' ||
    uname === 'cashier'
  );
}

function generateRandomPassword() {
  const chars = 'abcdefghjkmnpqrstuvwxyzABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  let out = 'Step';
  for (let i = 0; i < 6; i += 1) {
    out += chars[Math.floor(Math.random() * chars.length)];
  }
  return out;
}

function formatRoleText(role) {
  if (role === 'admin') return 'Admin (Owner)';
  if (role === 'manager') return 'Manager';
  return 'Cashier';
}

export default function UsersPage({ currentUid, userProfile }) {
  const [staffList, setStaffList] = useState([]);
  const [updatingUid, setUpdatingUid] = useState('');
  const [notice, setNotice] = useState('');
  const [error, setError] = useState('');

  // Add staff modal state
  const [addOpen, setAddOpen] = useState(false);
  const [addForm, setAddForm] = useState({
    name: '',
    username: '',
    role: 'cashier',
    password: '',
    phone: '',
  });
  const [showAddPw, setShowAddPw] = useState(false);
  const [adding, setAdding] = useState(false);
  const [addError, setAddError] = useState('');

  // Edit staff modal state
  const [editTarget, setEditTarget] = useState(null);
  const [editForm, setEditForm] = useState({ name: '', phone: '', role: 'cashier' });
  const [savingEdit, setSavingEdit] = useState(false);
  const [editError, setEditError] = useState('');

  // Role change confirmation popup
  const [pendingRoleChange, setPendingRoleChange] = useState(null); // { user, nextRole }

  useEffect(() => {
    const unsub = onSnapshot(collection(db, 'users'), (snap) => {
      const list = snap.docs.map((d) => ({ id: d.id, ...d.data() }));
      list.sort((a, b) => {
        const builtA = isBuiltInAccount(a) ? 0 : 1;
        const builtB = isBuiltInAccount(b) ? 0 : 1;
        if (builtA !== builtB) return builtA - builtB;
        return String(a.name || '').localeCompare(String(b.name || ''));
      });
      setStaffList(list);
    });
    return unsub;
  }, []);

  const activeAdminCount = useMemo(
    () => staffList.filter((u) => u.role === 'admin' && u.active !== false).length,
    [staffList]
  );

  function isLastActiveAdmin(user) {
    return user.role === 'admin' && user.active !== false && activeAdminCount <= 1;
  }

  async function writeAudit(action, details) {
    try {
      await addDoc(collection(db, 'auditLogs'), {
        action,
        userId: currentUid,
        userName: userProfile?.name || userProfile?.email || 'Owner',
        userRole: userProfile?.role || 'admin',
        details,
        createdAt: serverTimestamp(),
      });
    } catch {
      // ignore non-fatal audit write failure
    }
  }

  function openAddModal() {
    setAddForm({
      name: '',
      username: '',
      role: 'cashier',
      password: '',
      phone: '',
    });
    setShowAddPw(false);
    setAddError('');
    setAddOpen(true);
  }

  async function handleAddStaffSubmit(e) {
    e.preventDefault();
    setAddError('');
    const cleanName = addForm.name.trim();
    const cleanUsername = addForm.username.trim().toLowerCase();
    const cleanPhone = addForm.phone.trim();

    if (!cleanName) {
      setAddError('Full name is required.');
      return;
    }
    if (!/^[a-z0-9]{2,30}$/.test(cleanUsername)) {
      setAddError('Username must be 2–30 letters or numbers only (no spaces or symbols).');
      return;
    }
    const dup = staffList.find((u) => getUsernameFromUser(u) === cleanUsername);
    if (dup) {
      setAddError(`Username "${cleanUsername}" is already taken. Choose a different username.`);
      return;
    }
    if (!addForm.password || addForm.password.length < 6) {
      setAddError('Password must be at least 6 characters.');
      return;
    }

    setAdding(true);
    try {
      const created = await createStaffAccountClientSide(cleanUsername, addForm.password);
      await setDoc(doc(db, 'users', created.uid), {
        uid: created.uid,
        name: cleanName.slice(0, 100),
        username: cleanUsername,
        email: created.email,
        role: addForm.role,
        active: true,
        phone: cleanPhone.slice(0, 30),
        createdBy: currentUid,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });

      await writeAudit('STAFF_ADDED', {
        targetUid: created.uid,
        name: cleanName,
        username: cleanUsername,
        role: addForm.role,
      });

      setNotice(`Added ${formatRoleText(addForm.role)} "${cleanName}" (username: ${cleanUsername}).`);
      setAddOpen(false);
    } catch (err) {
      setAddError(err?.message || 'Could not create staff account.');
    } finally {
      setAdding(false);
    }
  }

  async function handleToggleActive(user) {
    setError('');
    setNotice('');
    if (user.id === currentUid) {
      setError('You cannot deactivate your own active account.');
      return;
    }
    const nextActive = user.active === false;
    if (!nextActive && isLastActiveAdmin(user)) {
      setError('Cannot deactivate the last active admin.');
      return;
    }

    setUpdatingUid(user.id);
    try {
      await updateDoc(doc(db, 'users', user.id), {
        active: nextActive,
        updatedAt: serverTimestamp(),
      });
      await writeAudit(nextActive ? 'STAFF_ACTIVATED' : 'STAFF_DEACTIVATED', {
        targetUid: user.id,
        name: user.name || '',
        username: getUsernameFromUser(user),
        active: nextActive,
      });
      setNotice(
        `${user.name} has been ${nextActive ? 'activated' : 'deactivated (login blocked)'}.`
      );
    } catch (err) {
      setError(err?.message || 'Could not update staff status.');
    } finally {
      setUpdatingUid('');
    }
  }

  function requestRoleChange(user, nextRole) {
    setError('');
    setNotice('');
    if (nextRole === user.role) return;
    if (user.id === currentUid) {
      setError('You cannot change your own role.');
      return;
    }
    if (isLastActiveAdmin(user) && nextRole !== 'admin') {
      setError('Cannot demote the last active admin.');
      return;
    }
    setPendingRoleChange({ user, nextRole });
  }

  async function confirmRoleChange() {
    if (!pendingRoleChange) return;
    const { user, nextRole } = pendingRoleChange;
    setPendingRoleChange(null);

    if (user.id === currentUid) {
      setError('You cannot change your own role.');
      return;
    }
    if (isLastActiveAdmin(user) && nextRole !== 'admin') {
      setError('Cannot demote the last active admin.');
      return;
    }

    setUpdatingUid(user.id);
    try {
      await updateDoc(doc(db, 'users', user.id), {
        role: nextRole,
        updatedAt: serverTimestamp(),
      });
      await writeAudit('ROLE_CHANGED', {
        targetUid: user.id,
        name: user.name || '',
        username: getUsernameFromUser(user),
        fromRole: user.role,
        toRole: nextRole,
      });
      setNotice(`Changed ${user.name}'s role from ${user.role} to ${nextRole}.`);
    } catch (err) {
      setError(err?.message || 'Could not change staff role.');
    } finally {
      setUpdatingUid('');
    }
  }

  function openEditModal(user) {
    setEditTarget(user);
    setEditForm({
      name: user.name || '',
      phone: user.phone || '',
      role: user.role || 'cashier',
    });
    setEditError('');
  }

  async function handleSaveEdit(e) {
    e.preventDefault();
    if (!editTarget) return;
    setEditError('');
    const cleanName = editForm.name.trim();
    const cleanPhone = editForm.phone.trim();
    const nextRole = editForm.role;

    if (!cleanName) {
      setEditError('Name is required.');
      return;
    }
    if (nextRole !== editTarget.role) {
      if (editTarget.id === currentUid) {
        setEditError('You cannot change your own role.');
        return;
      }
      if (isLastActiveAdmin(editTarget) && nextRole !== 'admin') {
        setEditError('Cannot demote the last active admin.');
        return;
      }
    }

    setSavingEdit(true);
    try {
      await updateDoc(doc(db, 'users', editTarget.id), {
        name: cleanName.slice(0, 100),
        phone: cleanPhone.slice(0, 30),
        role: nextRole,
        updatedAt: serverTimestamp(),
      });
      await writeAudit('STAFF_EDITED', {
        targetUid: editTarget.id,
        name: cleanName,
        username: getUsernameFromUser(editTarget),
        phone: cleanPhone,
        fromRole: editTarget.role,
        toRole: nextRole,
      });
      setNotice(`Updated details for ${cleanName}.`);
      setEditTarget(null);
    } catch (err) {
      setEditError(err?.message || 'Could not update staff details.');
    } finally {
      setSavingEdit(false);
    }
  }

  return (
    <div>
      <div className="page-header">
        <div>
          <h1 className="page-title">Staff & Users</h1>
          <p className="page-subtitle">
            Manage cashiers, managers, and owners without needing Cloud Functions
          </p>
        </div>
        <div className="header-actions">
          <button type="button" className="btn btn-primary btn-lg" onClick={openAddModal}>
            <PlusIcon size={18} />
            <span>+ Add staff</span>
          </button>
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

      {/* Staff Table */}
      <div className="card" style={{ padding: 0, overflow: 'hidden', marginBottom: 18 }}>
        <div style={{ padding: '16px 18px', borderBottom: '1px solid var(--color-border)' }}>
          <h2 style={{ margin: 0, fontSize: '1.1rem', fontWeight: 700 }}>
            All Staff ({staffList.length})
          </h2>
        </div>

        <div className="table-wrap desktop-table-only">
          <table className="table">
            <thead>
              <tr>
                <th>Name</th>
                <th>Username</th>
                <th>Role</th>
                <th>Status</th>
                <th>Last Login</th>
                <th>Actions</th>
              </tr>
            </thead>
            <tbody>
              {staffList.map((u) => {
                const isSelf = u.id === currentUid;
                const builtIn = isBuiltInAccount(u);
                const lastAdmin = isLastActiveAdmin(u);
                const username = getUsernameFromUser(u);
                const isActive = u.active !== false;

                return (
                  <tr key={u.id}>
                    <td>
                      <div style={{ fontWeight: 600, display: 'flex', alignItems: 'center', gap: 6, flexWrap: 'wrap' }}>
                        <span>{u.name}</span>
                        {isSelf && <span className="badge badge-info">You</span>}
                        {builtIn && <span className="badge badge-warning">Built-in</span>}
                      </div>
                      {u.phone && (
                        <div style={{ fontSize: '0.82rem', color: 'var(--color-text-secondary)' }}>
                          {u.phone}
                        </div>
                      )}
                    </td>
                    <td style={{ fontFamily: 'monospace', fontWeight: 600 }}>
                      {username || '—'}
                    </td>
                    <td>
                      <select
                        className="select"
                        style={{ minHeight: 38, width: 'auto' }}
                        disabled={isSelf || lastAdmin || updatingUid === u.id}
                        value={u.role || 'cashier'}
                        onChange={(e) => requestRoleChange(u, e.target.value)}
                        aria-label={`Role for ${u.name}`}
                      >
                        <option value="cashier">Cashier</option>
                        <option value="manager">Manager</option>
                        <option value="admin">Admin</option>
                      </select>
                    </td>
                    <td>
                      {isActive ? (
                        <span className="badge badge-success">Active</span>
                      ) : (
                        <span className="badge badge-error">Inactive</span>
                      )}
                    </td>
                    <td style={{ fontSize: '0.86rem', color: 'var(--color-text-secondary)' }}>
                      {u.lastLoginAt ? formatDateTime(u.lastLoginAt) : '—'}
                    </td>
                    <td>
                      <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
                        <button
                          type="button"
                          className="btn btn-sm btn-outline"
                          onClick={() => openEditModal(u)}
                        >
                          <EditIcon size={15} />
                          <span>Edit</span>
                        </button>
                        <button
                          type="button"
                          className={`btn btn-sm ${isActive ? 'btn-outline' : 'btn-primary'}`}
                          disabled={isSelf || (isActive && lastAdmin) || updatingUid === u.id}
                          onClick={() => handleToggleActive(u)}
                        >
                          {isActive ? 'Deactivate' : 'Activate'}
                        </button>
                      </div>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>

        {/* Mobile Cards (below 768px) */}
        <div className="mobile-cards-list">
          {staffList.map((u) => {
            const isSelf = u.id === currentUid;
            const builtIn = isBuiltInAccount(u);
            const lastAdmin = isLastActiveAdmin(u);
            const username = getUsernameFromUser(u);
            const isActive = u.active !== false;

            return (
              <div key={u.id} className="mobile-list-card">
                <div className="mobile-list-row">
                  <div style={{ minWidth: 0 }}>
                    <div style={{ fontWeight: 700, display: 'flex', gap: 6, flexWrap: 'wrap', alignItems: 'center' }}>
                      <span>{u.name}</span>
                      {isSelf && <span className="badge badge-info">You</span>}
                      {builtIn && <span className="badge badge-warning">Built-in</span>}
                    </div>
                    <div style={{ fontSize: '0.82rem', color: 'var(--color-text-secondary)' }}>
                      @{username || 'staff'}{u.phone ? ` • ${u.phone}` : ''}
                    </div>
                  </div>
                  {isActive ? (
                    <span className="badge badge-success">Active</span>
                  ) : (
                    <span className="badge badge-error">Inactive</span>
                  )}
                </div>
                <div className="mobile-list-row" style={{ gap: 8 }}>
                  <select
                    className="select"
                    style={{ minHeight: 40, flex: '1 1 120px' }}
                    disabled={isSelf || lastAdmin || updatingUid === u.id}
                    value={u.role || 'cashier'}
                    onChange={(e) => requestRoleChange(u, e.target.value)}
                    aria-label={`Mobile role for ${u.name}`}
                  >
                    <option value="cashier">Cashier</option>
                    <option value="manager">Manager</option>
                    <option value="admin">Admin</option>
                  </select>
                  <button
                    type="button"
                    className="btn btn-sm btn-outline"
                    onClick={() => openEditModal(u)}
                  >
                    <EditIcon size={15} />
                    <span>Edit</span>
                  </button>
                  <button
                    type="button"
                    className={`btn btn-sm ${isActive ? 'btn-outline' : 'btn-primary'}`}
                    disabled={isSelf || (isActive && lastAdmin) || updatingUid === u.id}
                    onClick={() => handleToggleActive(u)}
                  >
                    {isActive ? 'Deactivate' : 'Activate'}
                  </button>
                </div>
                {u.lastLoginAt && (
                  <div style={{ fontSize: '0.78rem', color: 'var(--color-text-secondary)' }}>
                    Last login: {formatDateTime(u.lastLoginAt)}
                  </div>
                )}
              </div>
            );
          })}
        </div>
      </div>

      {/* Password Reset Note */}
      <div className="card">
        <div style={{ display: 'flex', alignItems: 'center', gap: 10, marginBottom: 8 }}>
          <ShieldIcon size={20} />
          <h2 style={{ margin: 0, fontSize: '1.08rem', fontWeight: 700 }}>
            Password Reset Note
          </h2>
        </div>
        <p style={{ marginTop: 0, color: 'var(--color-text-secondary)', lineHeight: 1.5 }}>
          To reset a staff password: Deactivate the account and create a new one, or run{' '}
          <code>functions/set_passwords.py</code> locally:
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
          python functions/set_passwords.py --user rahul --password NewPass123
        </pre>
      </div>

      {/* Add Staff Modal */}
      {addOpen && (
        <div
          className="modal-backdrop"
          role="dialog"
          aria-modal="true"
          aria-label="Add staff"
          onClick={() => !adding && setAddOpen(false)}
        >
          <div className="modal-card" style={{ maxWidth: 480 }} onClick={(e) => e.stopPropagation()}>
            <div className="modal-header">
              <h2 className="modal-title">Add Staff Member</h2>
              <button
                type="button"
                className="btn btn-sm btn-outline"
                disabled={adding}
                onClick={() => setAddOpen(false)}
              >
                Close
              </button>
            </div>

            {addError && (
              <div className="alert-banner alert-error" role="alert">
                <span>{addError}</span>
              </div>
            )}

            <form onSubmit={handleAddStaffSubmit} style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
              <div className="field">
                <label className="field-label" htmlFor="add-staff-name">
                  Full Name *
                </label>
                <input
                  id="add-staff-name"
                  className="input"
                  placeholder="e.g. Rahul Verma"
                  value={addForm.name}
                  onChange={(e) => setAddForm({ ...addForm, name: e.target.value })}
                  required
                  autoFocus
                />
              </div>

              <div className="field">
                <label className="field-label" htmlFor="add-staff-username">
                  Username *
                </label>
                <input
                  id="add-staff-username"
                  className="input"
                  placeholder="e.g. rahul (letters & numbers only)"
                  value={addForm.username}
                  onChange={(e) =>
                    setAddForm({
                      ...addForm,
                      username: e.target.value.toLowerCase().replace(/[^a-z0-9]/g, ''),
                    })
                  }
                  required
                />
                <span className="field-helper">
                  Unique lowercase letters/numbers only. Staff uses this to sign in.
                </span>
              </div>

              <div className="field">
                <label className="field-label" htmlFor="add-staff-role">
                  Role *
                </label>
                <select
                  id="add-staff-role"
                  className="select"
                  value={addForm.role}
                  onChange={(e) => setAddForm({ ...addForm, role: e.target.value })}
                >
                  <option value="cashier">Cashier (Billing, Returns, Bills)</option>
                  <option value="manager">Manager (Inventory, Reports, Cancel Bills)</option>
                  <option value="admin">Admin / Owner (Full Access)</option>
                </select>
              </div>

              <div className="field">
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                  <label className="field-label" htmlFor="add-staff-password">
                    Password * (min 6 characters)
                  </label>
                  <button
                    type="button"
                    className="btn btn-sm btn-outline"
                    style={{ minHeight: 30, padding: '0 10px' }}
                    onClick={() => {
                      setAddForm({ ...addForm, password: generateRandomPassword() });
                      setShowAddPw(true);
                    }}
                  >
                    Generate
                  </button>
                </div>
                <div style={{ display: 'flex', gap: 8 }}>
                  <input
                    id="add-staff-password"
                    type={showAddPw ? 'text' : 'password'}
                    minLength={6}
                    className="input"
                    placeholder="At least 6 characters"
                    value={addForm.password}
                    onChange={(e) => setAddForm({ ...addForm, password: e.target.value })}
                    required
                  />
                  <button
                    type="button"
                    className="btn btn-outline"
                    aria-label={showAddPw ? 'Hide password' : 'Show password'}
                    onClick={() => setShowAddPw((s) => !s)}
                  >
                    {showAddPw ? <EyeOffIcon size={18} /> : <EyeIcon size={18} />}
                  </button>
                </div>
              </div>

              <div className="field">
                <label className="field-label" htmlFor="add-staff-phone">
                  Phone Number (optional)
                </label>
                <input
                  id="add-staff-phone"
                  type="tel"
                  className="input"
                  placeholder="e.g. 9876543210"
                  value={addForm.phone}
                  onChange={(e) => setAddForm({ ...addForm, phone: e.target.value })}
                />
              </div>

              <div className="modal-actions">
                <button
                  type="button"
                  className="btn btn-outline"
                  disabled={adding}
                  onClick={() => setAddOpen(false)}
                >
                  Cancel
                </button>
                <button type="submit" className="btn btn-primary btn-lg" disabled={adding}>
                  <PlusIcon size={18} />
                  <span>{adding ? 'Creating...' : 'Create Staff Account'}</span>
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Edit Staff Modal */}
      {editTarget && (
        <div
          className="modal-backdrop"
          role="dialog"
          aria-modal="true"
          aria-label="Edit staff"
          onClick={() => !savingEdit && setEditTarget(null)}
        >
          <div className="modal-card" style={{ maxWidth: 460 }} onClick={(e) => e.stopPropagation()}>
            <div className="modal-header">
              <h2 className="modal-title">Edit Staff</h2>
              <button
                type="button"
                className="btn btn-sm btn-outline"
                disabled={savingEdit}
                onClick={() => setEditTarget(null)}
              >
                Close
              </button>
            </div>

            {editError && (
              <div className="alert-banner alert-error" role="alert">
                <span>{editError}</span>
              </div>
            )}

            <form onSubmit={handleSaveEdit} style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
              <div className="field">
                <label className="field-label" htmlFor="edit-staff-username">
                  Username (cannot be changed)
                </label>
                <input
                  id="edit-staff-username"
                  className="input"
                  value={getUsernameFromUser(editTarget)}
                  disabled
                />
              </div>

              <div className="field">
                <label className="field-label" htmlFor="edit-staff-name">
                  Full Name *
                </label>
                <input
                  id="edit-staff-name"
                  className="input"
                  value={editForm.name}
                  onChange={(e) => setEditForm({ ...editForm, name: e.target.value })}
                  required
                />
              </div>

              <div className="field">
                <label className="field-label" htmlFor="edit-staff-phone">
                  Phone Number
                </label>
                <input
                  id="edit-staff-phone"
                  type="tel"
                  className="input"
                  value={editForm.phone}
                  onChange={(e) => setEditForm({ ...editForm, phone: e.target.value })}
                />
              </div>

              <div className="field">
                <label className="field-label" htmlFor="edit-staff-role">
                  Role
                </label>
                <select
                  id="edit-staff-role"
                  className="select"
                  disabled={editTarget.id === currentUid || isLastActiveAdmin(editTarget)}
                  value={editForm.role}
                  onChange={(e) => setEditForm({ ...editForm, role: e.target.value })}
                >
                  <option value="cashier">Cashier</option>
                  <option value="manager">Manager</option>
                  <option value="admin">Admin</option>
                </select>
              </div>

              <div className="modal-actions">
                <button
                  type="button"
                  className="btn btn-outline"
                  disabled={savingEdit}
                  onClick={() => setEditTarget(null)}
                >
                  Cancel
                </button>
                <button type="submit" className="btn btn-primary" disabled={savingEdit}>
                  {savingEdit ? 'Saving...' : 'Save Changes'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Role Change Confirmation Modal */}
      <ConfirmModal
        open={Boolean(pendingRoleChange)}
        title="Confirm Role Change"
        message={
          pendingRoleChange
            ? `Change ${pendingRoleChange.user.name}'s role from ${formatRoleText(
                pendingRoleChange.user.role
              )} to ${formatRoleText(pendingRoleChange.nextRole)}?`
            : ''
        }
        confirmLabel="Change Role"
        cancelLabel="Cancel"
        onConfirm={confirmRoleChange}
        onCancel={() => setPendingRoleChange(null)}
      />
    </div>
  );
}

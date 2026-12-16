import React, { useEffect, useMemo, useState } from 'react';
import { collection, limit, onSnapshot, orderBy, query } from 'firebase/firestore';
import { db } from '../firebase';
import { formatDateTime } from '../utils/format';
import { ClipboardIcon } from '../components/Icons';

function getDateStr(entry) {
  const ts = entry.createdAt || entry.createdAtIso;
  if (!ts) return '';
  const d = typeof ts?.toDate === 'function' ? ts.toDate() : new Date(ts);
  if (Number.isNaN(d.getTime())) return '';
  return d.toISOString().slice(0, 10);
}

export default function AuditLogPage() {
  const [logs, setLogs] = useState([]);
  const [fromDate, setFromDate] = useState('');
  const [toDate, setToDate] = useState('');
  const [actionFilter, setActionFilter] = useState('All');

  useEffect(() => {
    const unsub = onSnapshot(
      query(collection(db, 'auditLogs'), orderBy('createdAt', 'desc'), limit(300)),
      (snap) => setLogs(snap.docs.map((d) => ({ id: d.id, ...d.data() })))
    );
    return unsub;
  }, []);

  const actions = useMemo(() => {
    const set = new Set(logs.map((l) => l.action).filter(Boolean));
    return ['All', ...Array.from(set).sort()];
  }, [logs]);

  const filtered = useMemo(() => {
    return logs.filter((l) => {
      if (actionFilter !== 'All' && l.action !== actionFilter) return false;
      const dStr = getDateStr(l);
      if (fromDate && dStr && dStr < fromDate) return false;
      if (toDate && dStr && dStr > toDate) return false;
      return true;
    });
  }, [actionFilter, fromDate, logs, toDate]);

  return (
    <div>
      <div className="page-header">
        <div>
          <h1 className="page-title">Audit Log</h1>
          <p className="page-subtitle">
            Read-only record of bill cancellations, returns, discount approvals, price changes, stock adjustments, and user edits
          </p>
        </div>
      </div>

      <div className="card" style={{ marginBottom: 18 }}>
        <div style={{ display: 'flex', gap: 12, flexWrap: 'wrap', alignItems: 'end' }}>
          <div className="field">
            <label className="field-label" htmlFor="audit-action">
              Action Type
            </label>
            <select
              id="audit-action"
              className="select"
              value={actionFilter}
              onChange={(e) => setActionFilter(e.target.value)}
            >
              {actions.map((a) => (
                <option key={a} value={a}>
                  {a}
                </option>
              ))}
            </select>
          </div>
          <div className="field">
            <label className="field-label" htmlFor="audit-from">
              From Date
            </label>
            <input
              id="audit-from"
              type="date"
              className="input"
              value={fromDate}
              onChange={(e) => setFromDate(e.target.value)}
            />
          </div>
          <div className="field">
            <label className="field-label" htmlFor="audit-to">
              To Date
            </label>
            <input
              id="audit-to"
              type="date"
              className="input"
              value={toDate}
              onChange={(e) => setToDate(e.target.value)}
            />
          </div>
          {(actionFilter !== 'All' || fromDate || toDate) && (
            <button
              type="button"
              className="btn btn-outline"
              onClick={() => {
                setActionFilter('All');
                setFromDate('');
                setToDate('');
              }}
            >
              Reset
            </button>
          )}
        </div>
      </div>

      <div className="card" style={{ padding: 0, overflow: 'hidden' }}>
        {filtered.length === 0 ? (
          <div className="empty-state">
            <ClipboardIcon size={36} />
            <div className="empty-state-title">No audit records yet</div>
            <p style={{ margin: 0 }}>Sensitive shop actions are logged here automatically.</p>
          </div>
        ) : (
          <div className="table-wrap">
            <table className="table">
              <thead>
                <tr>
                  <th>When</th>
                  <th>Who</th>
                  <th>Action</th>
                  <th>Details</th>
                </tr>
              </thead>
              <tbody>
                {filtered.map((log) => (
                  <tr key={log.id}>
                    <td style={{ whiteSpace: 'nowrap' }}>
                      {formatDateTime(log.createdAt || log.createdAtIso)}
                    </td>
                    <td>
                      <div style={{ fontWeight: 600 }}>{log.userName || log.userId}</div>
                      <div style={{ fontSize: '0.78rem', color: 'var(--color-text-secondary)', textTransform: 'capitalize' }}>
                        {log.userRole || ''}
                      </div>
                    </td>
                    <td>
                      <span className="badge badge-info">{log.action}</span>
                    </td>
                    <td style={{ fontSize: '0.88rem', color: 'var(--color-text-secondary)' }}>
                      {typeof log.details === 'string'
                        ? log.details
                        : Object.entries(log.details || {})
                            .filter(([, v]) => v !== null && v !== undefined && v !== '')
                            .map(([k, v]) => `${k}: ${typeof v === 'object' ? JSON.stringify(v) : v}`)
                            .join(' • ')}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
}

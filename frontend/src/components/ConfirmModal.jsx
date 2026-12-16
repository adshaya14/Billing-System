import React from 'react';
import { AlertIcon } from './Icons';

export default function ConfirmModal({
  open,
  title,
  message,
  confirmLabel = 'Confirm',
  cancelLabel = 'Keep it',
  danger = true,
  loading = false,
  onConfirm,
  onCancel,
}) {
  if (!open) return null;

  return (
    <div className="modal-backdrop" role="dialog" aria-modal="true" aria-labelledby="confirm-title">
      <div className="modal-card" style={{ maxWidth: 460 }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: 12, marginBottom: 12 }}>
          <span
            className={danger ? 'badge badge-error' : 'badge badge-warning'}
            style={{ padding: '8px 10px' }}
          >
            <AlertIcon size={20} />
          </span>
          <h2 id="confirm-title" className="modal-title">
            {title}
          </h2>
        </div>
        <p style={{ margin: 0, color: 'var(--color-text-secondary)', lineHeight: 1.55 }}>
          {message}
        </p>
        <div className="modal-actions">
          <button type="button" className="btn btn-outline" onClick={onCancel} disabled={loading}>
            {cancelLabel}
          </button>
          <button
            type="button"
            className={danger ? 'btn btn-danger' : 'btn btn-primary'}
            onClick={onConfirm}
            disabled={loading}
          >
            {loading ? 'Please wait...' : confirmLabel}
          </button>
        </div>
      </div>
    </div>
  );
}

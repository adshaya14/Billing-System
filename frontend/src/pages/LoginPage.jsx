import React, { useState } from 'react';
import { signInWithEmailAndPassword } from 'firebase/auth';
import { auth } from '../firebase';
import { AlertIcon, BarcodeIcon } from '../components/Icons';

const OWNER_ACCOUNT = 'owner@stepstyle.local';
const CASHIER_ACCOUNT = 'cashier@stepstyle.local';

export default function LoginPage({ authError }) {
  const [password, setPassword] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');

  async function handleSubmit(e) {
    e.preventDefault();
    setError('');
    if (!password) {
      setError('Please enter your password.');
      return;
    }

    setLoading(true);
    try {
      try {
        await signInWithEmailAndPassword(auth, OWNER_ACCOUNT, password);
        return;
      } catch (ownerErr) {
        if (ownerErr?.code === 'auth/network-request-failed') {
          throw ownerErr;
        }
      }

      await signInWithEmailAndPassword(auth, CASHIER_ACCOUNT, password);
    } catch (err) {
      if (err?.code === 'auth/network-request-failed') {
        setError('Could not sign in. Please check your internet connection and try again.');
      } else {
        setError('Wrong password. Please try again.');
      }
    } finally {
      setLoading(false);
    }
  }

  return (
    <div
      style={{
        minHeight: '100vh',
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
        padding: 20,
        background: 'var(--color-bg)',
      }}
    >
      <div className="card" style={{ width: '100%', maxWidth: 440, padding: 32 }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: 14, marginBottom: 22 }}>
          <div className="sidebar-logo" style={{ width: 48, height: 48 }}>
            <BarcodeIcon size={26} />
          </div>
          <div>
            <h1 style={{ margin: 0, fontSize: '1.45rem', fontWeight: 800 }}>StepStyle POS</h1>
            <p style={{ margin: '2px 0 0', color: 'var(--color-text-secondary)', fontSize: '0.92rem' }}>
              Footwear & Accessories Billing System
            </p>
          </div>
        </div>

        {(error || authError) && (
          <div className="alert-banner alert-error" role="alert">
            <span style={{ display: 'inline-flex', alignItems: 'center', gap: 8 }}>
              <AlertIcon size={18} />
              <span>{error || authError}</span>
            </span>
          </div>
        )}

        <form onSubmit={handleSubmit} style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
          <div className="field">
            <label className="field-label" htmlFor="login-password">
              Password
            </label>
            <input
              id="login-password"
              type="password"
              className="input"
              placeholder="Enter password"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              autoComplete="current-password"
              autoFocus
            />
          </div>

          <button type="submit" className="btn btn-primary btn-lg" disabled={loading}>
            {loading ? 'Signing in...' : 'Sign In to Billing'}
          </button>
        </form>

        {import.meta.env.DEV && (
          <div
            style={{
              marginTop: 18,
              padding: '14px 16px',
              borderRadius: 'var(--radius-sm)',
              background: 'var(--color-warning-soft)',
              border: '1px solid #F7D47A',
              color: 'var(--color-warning-text)',
              fontSize: '0.88rem',
            }}
          >
            <div style={{ fontWeight: 700, marginBottom: 10 }}>
              Default passwords (testing only)
            </div>
            <div
              style={{
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'space-between',
                gap: 8,
                marginBottom: 8,
              }}
            >
              <span>
                Owner password: <code>StepOwner@123</code>
              </span>
              <button
                type="button"
                className="btn btn-sm btn-outline"
                onClick={() => setPassword('StepOwner@123')}
              >
                Click to fill
              </button>
            </div>
            <div
              style={{
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'space-between',
                gap: 8,
              }}
            >
              <span>
                Billing password: <code>StepBill@123</code>
              </span>
              <button
                type="button"
                className="btn btn-sm btn-outline"
                onClick={() => setPassword('StepBill@123')}
              >
                Click to fill
              </button>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}

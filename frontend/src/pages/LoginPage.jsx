import React, { useRef, useState } from 'react';
import { signInWithEmailAndPassword } from 'firebase/auth';
import { auth } from '../firebase';
import { AlertIcon, BarcodeIcon, CartIcon, ShieldIcon } from '../components/Icons';

const OWNER_ACCOUNT = 'owner@stepstyle.local';
const CASHIER_ACCOUNT = 'cashier@stepstyle.local';
const SHOW_DEMO_LOGINS = import.meta.env.VITE_SHOW_PASSWORD_HINT === 'true';

const DEMO_LOGINS = [
  {
    id: 'owner',
    title: 'Demo Owner',
    subtitle: 'Full access',
    password: '111111',
  },
  {
    id: 'cashier',
    title: 'Demo Cashier',
    subtitle: 'Billing only',
    password: '222222',
  },
];

export default function LoginPage({ authError }) {
  const [password, setPassword] = useState('');
  const [selectedDemo, setSelectedDemo] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const signInBtnRef = useRef(null);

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

  function handleSelectDemo(demo) {
    setPassword(demo.password);
    setSelectedDemo(demo.id);
    setError('');
    requestAnimationFrame(() => {
      signInBtnRef.current?.focus();
    });
  }

  return (
    <div
      style={{
        minHeight: '100vh',
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
        padding: 16,
        background: 'var(--color-bg)',
      }}
    >
      <div className="card login-card">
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
              onChange={(e) => {
                setPassword(e.target.value);
                setSelectedDemo('');
              }}
              autoComplete="current-password"
              autoFocus
            />
          </div>

          <button
            ref={signInBtnRef}
            type="submit"
            className="btn btn-primary btn-lg"
            disabled={loading}
          >
            {loading ? 'Signing in...' : 'Sign In to Billing'}
          </button>
        </form>

        {SHOW_DEMO_LOGINS && (
          <div>
            <div className="demo-login-divider" />
            <div className="demo-login-heading">
              QUICK TEST DEMO LOGINS (AUTO-FILLS PASSWORD)
            </div>
            <div className="demo-login-grid">
              {DEMO_LOGINS.map((demo) => {
                const isSelected = selectedDemo === demo.id;
                return (
                  <button
                    key={demo.id}
                    type="button"
                    className={`demo-login-card ${isSelected ? 'selected' : ''}`}
                    aria-pressed={isSelected}
                    onClick={() => handleSelectDemo(demo)}
                  >
                    <span className="demo-login-icon">
                      {demo.id === 'owner' ? (
                        <ShieldIcon size={18} />
                      ) : (
                        <CartIcon size={18} />
                      )}
                    </span>
                    <span style={{ minWidth: 0 }}>
                      <div className="demo-login-title">{demo.title}</div>
                      <div className="demo-login-sub">{demo.subtitle}</div>
                    </span>
                  </button>
                );
              })}
            </div>
          </div>
        )}
      </div>
    </div>
  );
}

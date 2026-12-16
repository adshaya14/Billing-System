import React, { useState } from 'react';
import { signInWithEmailAndPassword } from 'firebase/auth';
import { auth } from '../firebase';
import { AlertIcon, BarcodeIcon } from '../components/Icons';

export default function LoginPage({ authError }) {
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');

  async function handleSubmit(e) {
    e.preventDefault();
    setError('');
    if (!email.trim() || !password) {
      setError('Please enter your email and password.');
      return;
    }
    setLoading(true);
    try {
      await signInWithEmailAndPassword(auth, email.trim(), password);
    } catch (err) {
      const code = err?.code || '';
      if (code === 'auth/invalid-credential' || code === 'auth/wrong-password' || code === 'auth/user-not-found') {
        setError('Incorrect email or password. Please check and try again.');
      } else if (code === 'auth/too-many-requests') {
        setError('Too many failed attempts. Please wait a minute and try again.');
      } else {
        setError('Could not sign in. Please check your internet connection and try again.');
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
            <label className="field-label" htmlFor="login-email">
              Staff Email
            </label>
            <input
              id="login-email"
              type="email"
              className="input"
              placeholder="cashier@stepstyle.in"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              autoComplete="email"
              autoFocus
            />
          </div>

          <div className="field">
            <label className="field-label" htmlFor="login-password">
              Password
            </label>
            <input
              id="login-password"
              type="password"
              className="input"
              placeholder="Enter your password"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              autoComplete="current-password"
            />
          </div>

          <button type="submit" className="btn btn-primary btn-lg" disabled={loading}>
            {loading ? 'Signing in...' : 'Sign In to Billing'}
          </button>
        </form>

        <p
          style={{
            marginTop: 18,
            marginBottom: 0,
            fontSize: '0.84rem',
            color: 'var(--color-text-secondary)',
            textAlign: 'center',
          }}
        >
          Ask your shop owner if you need a cashier login or password reset.
        </p>
      </div>
    </div>
  );
}

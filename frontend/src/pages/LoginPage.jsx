import React, { useRef, useState } from 'react';
import { signInWithEmailAndPassword, signOut } from 'firebase/auth';
import { doc, getDocFromServer, serverTimestamp, updateDoc } from 'firebase/firestore';
import { auth, db } from '../firebase';
import { BRAND } from '../config/brand';
import { AlertIcon, CartIcon, ShieldIcon } from '../components/Icons';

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
  const [loginMode, setLoginMode] = useState('quick'); // 'quick' | 'staff'
  const [password, setPassword] = useState('');
  const [selectedDemo, setSelectedDemo] = useState('');

  const [staffUsername, setStaffUsername] = useState('');
  const [staffPassword, setStaffPassword] = useState('');

  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const signInBtnRef = useRef(null);

  async function handleQuickSubmit(e) {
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

  async function handleStaffSubmit(e) {
    e.preventDefault();
    setError('');
    const cleanUser = staffUsername.trim().toLowerCase();
    if (!/^[a-z0-9]{2,30}$/.test(cleanUser) || !staffPassword) {
      setError('Wrong username or password.');
      return;
    }

    setLoading(true);
    try {
      const cred = await signInWithEmailAndPassword(
        auth,
        `${cleanUser}@stepstyle.local`,
        staffPassword
      );
      const userSnap = await getDocFromServer(doc(db, 'users', cred.user.uid));
      if (!userSnap.exists()) {
        await signOut(auth);
        setError('Wrong username or password.');
        return;
      }
      const udata = userSnap.data() || {};
      if (udata.active === false) {
        await signOut(auth);
        setError('This account is deactivated. Please contact the owner.');
        return;
      }
      await updateDoc(doc(db, 'users', cred.user.uid), {
        lastLoginAt: serverTimestamp(),
      }).catch(() => {});
    } catch (err) {
      if (err?.code === 'auth/network-request-failed') {
        setError('Could not sign in. Please check your internet connection and try again.');
      } else if (err?.code === 'auth/too-many-requests') {
        setError('Too many failed attempts. Please wait a moment and try again.');
      } else {
        setError('Wrong username or password.');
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

  function switchMode(nextMode) {
    setLoginMode(nextMode);
    setError('');
    setSelectedDemo('');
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
        <div style={{ marginBottom: 22, textAlign: 'center' }}>
          <img
            src={BRAND.logos.en}
            alt={`${BRAND.name} — ${BRAND.tagline}`}
            style={{ width: '100%', maxWidth: 270, height: 'auto', margin: '0 auto', display: 'block' }}
          />
        </div>

        {(error || authError) && (
          <div className="alert-banner alert-error" role="alert">
            <span style={{ display: 'inline-flex', alignItems: 'center', gap: 8 }}>
              <AlertIcon size={18} />
              <span>{error || authError}</span>
            </span>
          </div>
        )}

        {loginMode === 'quick' ? (
          <>
            <form onSubmit={handleQuickSubmit} style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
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

            <div style={{ marginTop: 16, textAlign: 'center' }}>
              <button
                type="button"
                className="btn btn-sm btn-ghost"
                style={{ color: 'var(--color-primary)', fontWeight: 600 }}
                onClick={() => switchMode('staff')}
              >
                Staff login (username)
              </button>
            </div>
          </>
        ) : (
          <>
            <form onSubmit={handleStaffSubmit} style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
              <div className="field">
                <label className="field-label" htmlFor="staff-username">
                  Username
                </label>
                <input
                  id="staff-username"
                  type="text"
                  className="input"
                  placeholder="e.g. rahul"
                  value={staffUsername}
                  onChange={(e) => setStaffUsername(e.target.value.toLowerCase().replace(/[^a-z0-9]/g, ''))}
                  autoComplete="username"
                  autoFocus
                  required
                />
              </div>

              <div className="field">
                <label className="field-label" htmlFor="staff-password">
                  Password
                </label>
                <input
                  id="staff-password"
                  type="password"
                  className="input"
                  placeholder="Enter your password"
                  value={staffPassword}
                  onChange={(e) => setStaffPassword(e.target.value)}
                  autoComplete="current-password"
                  required
                />
              </div>

              <button
                type="submit"
                className="btn btn-primary btn-lg"
                disabled={loading}
              >
                {loading ? 'Signing in...' : 'Sign In as Staff'}
              </button>
            </form>

            <div style={{ marginTop: 14, textAlign: 'center' }}>
              <button
                type="button"
                className="btn btn-sm btn-ghost"
                style={{ color: 'var(--color-primary)', fontWeight: 600 }}
                onClick={() => switchMode('quick')}
              >
                Back to quick login
              </button>
            </div>
          </>
        )}

        <div
          style={{
            marginTop: 18,
            paddingTop: 12,
            borderTop: '1px solid var(--color-border)',
            textAlign: 'center',
            fontSize: '0.76rem',
            color: 'var(--color-text-secondary)',
          }}
        >
          {BRAND.copyright}
        </div>
      </div>
    </div>
  );
}

import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { onAuthStateChanged, signOut } from 'firebase/auth';
import {
  collection,
  doc,
  limit,
  onSnapshot,
  orderBy,
  query,
} from 'firebase/firestore';
import { auth, db } from './firebase';
import Sidebar from './components/Sidebar';
import Receipt80mm from './components/Receipt80mm';
import LoginPage from './pages/LoginPage';
import BillingPage from './pages/BillingPage';
import ProductsPage from './pages/ProductsPage';
import StockPage from './pages/StockPage';
import BarcodeLabelsPage, { StickerCard } from './pages/BarcodeLabelsPage';
import BillsPage from './pages/BillsPage';
import DashboardPage from './pages/DashboardPage';
import SettingsPage from './pages/SettingsPage';

export default function App() {
  const [authReady, setAuthReady] = useState(false);
  const [firebaseUser, setFirebaseUser] = useState(null);
  const [userProfile, setUserProfile] = useState(null);
  const [authError, setAuthError] = useState('');

  const [activePage, setActivePage] = useState('billing');
  const [isOnline, setIsOnline] = useState(() =>
    typeof navigator !== 'undefined' ? navigator.onLine : true
  );

  const [products, setProducts] = useState([]);
  const [categories, setCategories] = useState([]);
  const [settings, setSettings] = useState(null);
  const [bills, setBills] = useState([]);

  // Global print job state: { type: 'receipt', bill } | { type: 'labels', stickers, mode, shopName }
  const [printJob, setPrintJob] = useState(null);

  useEffect(() => {
    const goOnline = () => setIsOnline(true);
    const goOffline = () => setIsOnline(false);
    window.addEventListener('online', goOnline);
    window.addEventListener('offline', goOffline);
    return () => {
      window.removeEventListener('online', goOnline);
      window.removeEventListener('offline', goOffline);
    };
  }, []);

  // Auth + User Profile listener
  useEffect(() => {
    let unsubProfile = null;
    const unsubAuth = onAuthStateChanged(auth, (user) => {
      if (unsubProfile) {
        unsubProfile();
        unsubProfile = null;
      }
      setFirebaseUser(user);
      setAuthError('');

      if (!user) {
        setUserProfile(null);
        setAuthReady(true);
        return;
      }

      unsubProfile = onSnapshot(
        doc(db, 'users', user.uid),
        (snap) => {
          if (!snap.exists()) {
            setAuthError('Your account is not registered as shop staff. Contact the shop owner.');
            setUserProfile(null);
            signOut(auth);
          } else {
            const data = snap.data();
            if (data.active === false) {
              setAuthError('Your staff account is disabled. Contact the shop owner.');
              setUserProfile(null);
              signOut(auth);
            } else {
              setUserProfile({ id: snap.id, ...data });
            }
          }
          setAuthReady(true);
        },
        () => {
          setAuthError('Unable to verify staff permissions. Please check your connection.');
          setAuthReady(true);
        }
      );
    });

    return () => {
      unsubAuth();
      if (unsubProfile) unsubProfile();
    };
  }, []);

  // Live Firestore collections once authenticated staff profile is ready
  useEffect(() => {
    if (!userProfile) {
      setProducts([]);
      setCategories([]);
      setBills([]);
      return undefined;
    }

    const unsubProducts = onSnapshot(
      query(collection(db, 'products'), orderBy('name')),
      (snap) => setProducts(snap.docs.map((d) => ({ id: d.id, ...d.data() })))
    );

    const unsubCategories = onSnapshot(
      query(collection(db, 'categories'), orderBy('name')),
      (snap) => setCategories(snap.docs.map((d) => ({ id: d.id, ...d.data() })))
    );

    const unsubSettings = onSnapshot(doc(db, 'settings', 'shop'), (snap) => {
      setSettings(snap.exists() ? snap.data() : null);
    });

    const unsubBills = onSnapshot(
      query(collection(db, 'bills'), orderBy('createdAt', 'desc'), limit(250)),
      (snap) => setBills(snap.docs.map((d) => ({ id: d.id, ...d.data() })))
    );

    return () => {
      unsubProducts();
      unsubCategories();
      unsubSettings();
      unsubBills();
    };
  }, [userProfile]);

  // Restrict Cashier strictly to Billing and Bills
  const isAdmin = userProfile?.role === 'admin';
  useEffect(() => {
    if (userProfile && !isAdmin && !['billing', 'bills'].includes(activePage)) {
      setActivePage('billing');
    }
  }, [activePage, isAdmin, userProfile]);

  const lowStockCount = useMemo(
    () => products.filter((p) => Number(p.stock || 0) <= Number(p.lowStockLevel || 5)).length,
    [products]
  );

  const triggerPrint = useCallback((job) => {
    setPrintJob(job);
    document.body.classList.remove('print-mode-thermal-label', 'print-mode-a4-sheet');
    if (job.type === 'labels') {
      document.body.classList.add(
        job.mode === 'thermal-label'
          ? 'print-mode-thermal-label'
          : 'print-mode-a4-sheet'
      );
    }
    setTimeout(() => {
      window.print();
    }, 160);
  }, []);

  const handlePrintReceipt = useCallback(
    (bill) => {
      triggerPrint({ type: 'receipt', bill });
    },
    [triggerPrint]
  );

  const handlePrintLabels = useCallback(
    (stickers, mode, shopName) => {
      triggerPrint({ type: 'labels', stickers, mode, shopName });
    },
    [triggerPrint]
  );

  if (!authReady) {
    return (
      <div
        style={{
          minHeight: '100vh',
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'center',
          flexDirection: 'column',
          gap: 12,
        }}
      >
        <div className="spinner" />
        <span style={{ color: 'var(--color-text-secondary)' }}>Loading StepStyle POS...</span>
      </div>
    );
  }

  if (!firebaseUser || !userProfile) {
    return <LoginPage authError={authError} />;
  }

  return (
    <>
      <div className="app-shell no-print">
        <Sidebar
          activePage={activePage}
          onNavigate={setActivePage}
          userProfile={userProfile}
          shopName={settings?.shopName}
          isOnline={isOnline}
          lowStockCount={lowStockCount}
          onLogout={() => signOut(auth)}
        />

        <main className="main-area">
          {activePage === 'billing' && (
            <BillingPage
              products={products}
              settings={settings}
              isOnline={isOnline}
              onPrintReceipt={handlePrintReceipt}
            />
          )}
          {activePage === 'products' && isAdmin && (
            <ProductsPage products={products} categories={categories} />
          )}
          {activePage === 'stock' && isAdmin && <StockPage products={products} />}
          {activePage === 'labels' && isAdmin && (
            <BarcodeLabelsPage
              products={products}
              settings={settings}
              onPrintLabels={handlePrintLabels}
            />
          )}
          {activePage === 'bills' && (
            <BillsPage
              bills={bills}
              settings={settings}
              onPrintReceipt={handlePrintReceipt}
            />
          )}
          {activePage === 'reports' && isAdmin && <DashboardPage bills={bills} />}
          {activePage === 'settings' && isAdmin && <SettingsPage settings={settings} />}
        </main>
      </div>

      {/* Print-only root for 80mm thermal receipts and 50x25mm barcode stickers */}
      <div className="print-only-root">
        {printJob?.type === 'receipt' && (
          <Receipt80mm bill={printJob.bill} settings={settings} />
        )}
        {printJob?.type === 'labels' && (
          <div className="sticker-grid-preview">
            {printJob.stickers.map((entry) => (
              <StickerCard
                key={entry.key}
                product={entry.product}
                shopName={printJob.shopName}
              />
            ))}
          </div>
        )}
      </div>
    </>
  );
}

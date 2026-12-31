import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { onAuthStateChanged, signOut } from 'firebase/auth';
import {
  collection,
  doc,
  limit,
  onSnapshot,
  orderBy,
  query,
  serverTimestamp,
  updateDoc,
} from 'firebase/firestore';
import { auth, db, firebaseInitError, missingEnvKeys } from './firebase';
import { BRAND } from './config/brand';
import { formatINR } from './utils/format';
import Sidebar from './components/Sidebar';
import AppHeader from './components/AppHeader';
import Receipt80mm from './components/Receipt80mm';
import LoginPage from './pages/LoginPage';
import DashboardHomePage from './pages/DashboardHomePage';
import BillingPage from './pages/BillingPage';
import ReturnsPage from './pages/ReturnsPage';
import ProductsPage from './pages/ProductsPage';
import StockInPage from './pages/StockInPage';
import BarcodeLabelsPage, { StickerCard } from './pages/BarcodeLabelsPage';
import BillsPage from './pages/BillsPage';
import CustomersPage from './pages/CustomersPage';
import DashboardPage from './pages/DashboardPage';
import UsersPage from './pages/UsersPage';
import AuditLogPage from './pages/AuditLogPage';
import SettingsPage from './pages/SettingsPage';

export default function App() {
  const [authReady, setAuthReady] = useState(false);
  const [firebaseUser, setFirebaseUser] = useState(null);
  const [userProfile, setUserProfile] = useState(null);
  const [authError, setAuthError] = useState('');

  const [activePage, setActivePage] = useState('billing');
  const [preselectedStickerId, setPreselectedStickerId] = useState(null);
  const [pwModalTrigger, setPwModalTrigger] = useState(0);
  const [theme, setTheme] = useState(() => {
    try {
      return localStorage.getItem('kanaku_pos_theme_v1') === 'dark' ? 'dark' : 'light';
    } catch {
      return 'light';
    }
  });
  const [isOnline, setIsOnline] = useState(() =>
    typeof navigator !== 'undefined' ? navigator.onLine : true
  );

  const [products, setProducts] = useState([]);
  const [categories, setCategories] = useState([]);
  const [settings, setSettings] = useState(null);
  const [bills, setBills] = useState([]);
  const [customers, setCustomers] = useState([]);

  // Global print job: receipt | return | labels | day-summary | reorder
  const [printJob, setPrintJob] = useState(null);
  const lastLoginUidRef = useRef('');
  const landingUidRef = useRef('');

  useEffect(() => {
    document.documentElement.setAttribute('data-theme', theme);
    try {
      localStorage.setItem('kanaku_pos_theme_v1', theme);
    } catch {
      // ignore
    }
  }, [theme]);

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

  useEffect(() => {
    if (firebaseInitError || !auth || !db) {
      setAuthReady(true);
      return undefined;
    }
    let unsubProfile = null;
    const unsubAuth = onAuthStateChanged(auth, (user) => {
      if (unsubProfile) {
        unsubProfile();
        unsubProfile = null;
      }
      setFirebaseUser(user);

      if (!user) {
        lastLoginUidRef.current = '';
        setUserProfile(null);
        setAuthReady(true);
        return;
      }

      setAuthError('');

      unsubProfile = onSnapshot(
        doc(db, 'users', user.uid),
        { includeMetadataChanges: true },
        (snap) => {
          // On initial login while online, wait for server-confirmed status so cached active:true cannot bypass deactivation
          if (snap.metadata.fromCache && navigator.onLine && lastLoginUidRef.current !== user.uid) {
            return;
          }
          if (!snap.exists()) {
            setAuthError('Your account is not registered as shop staff. Contact the shop owner.');
            setUserProfile(null);
            signOut(auth);
          } else {
            const data = snap.data();
            if (data.active === false) {
              setAuthError('This account is deactivated. Please contact the owner.');
              setUserProfile(null);
              signOut(auth);
            } else {
              setUserProfile({ id: snap.id, uid: user.uid, ...data });
              if (lastLoginUidRef.current !== user.uid) {
                lastLoginUidRef.current = user.uid;
                updateDoc(doc(db, 'users', user.uid), {
                  lastLoginAt: serverTimestamp(),
                }).catch(() => {});
              }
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

  useEffect(() => {
    if (!userProfile || !db) {
      setProducts([]);
      setCategories([]);
      setBills([]);
      setCustomers([]);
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

    const unsubCustomers = onSnapshot(
      query(collection(db, 'customers'), orderBy('totalSpent', 'desc')),
      (snap) => setCustomers(snap.docs.map((d) => ({ id: d.id, ...d.data() })))
    );

    return () => {
      unsubProducts();
      unsubCategories();
      unsubSettings();
      unsubBills();
      unsubCustomers();
    };
  }, [userProfile]);

  // Role capabilities:
  // admin: all pages (lands on Dashboard)
  // manager: dashboard, billing, returns, bills, products, stock, labels, customers, reports
  // cashier: billing, returns, bills (lands on Billing)
  const role = userProfile?.role || 'cashier';
  const isAdmin = role === 'admin';
  const canManageInventory = role === 'admin' || role === 'manager';

  useEffect(() => {
    if (!userProfile) {
      landingUidRef.current = '';
      return;
    }
    if (landingUidRef.current !== userProfile.uid) {
      landingUidRef.current = userProfile.uid;
      setActivePage(canManageInventory ? 'dashboard' : 'billing');
      return;
    }
    if (isAdmin) return;
    const allowed = canManageInventory
      ? ['dashboard', 'billing', 'returns', 'bills', 'products', 'stock', 'labels', 'customers', 'reports']
      : ['billing', 'returns', 'bills'];
    if (!allowed.includes(activePage)) {
      setActivePage(canManageInventory ? 'dashboard' : 'billing');
    }
  }, [activePage, canManageInventory, isAdmin, userProfile]);

  const lowStockCount = useMemo(
    () => products.filter((p) => Number(p.stock || 0) <= Number(p.lowStockLevel || 5)).length,
    [products]
  );

  const triggerPrint = useCallback((job) => {
    setPrintJob(job);
    document.body.classList.remove(
      'print-mode-thermal-label',
      'print-mode-a4-sheet',
      'print-mode-receipt'
    );
    if (job.type === 'labels') {
      document.body.classList.add(
        job.mode === 'thermal-label'
          ? 'print-mode-thermal-label'
          : 'print-mode-a4-sheet'
      );
    } else if (
      job.type === 'receipt' ||
      job.type === 'return' ||
      job.type === 'sample-receipt'
    ) {
      document.body.classList.add('print-mode-receipt');
    }
    setTimeout(() => {
      window.print();
    }, 160);
  }, []);

  const handlePrintReceipt = useCallback(
    (bill) => triggerPrint({ type: 'receipt', bill }),
    [triggerPrint]
  );

  const handlePrintSampleReceipt = useCallback(
    (bill, draftSettings) =>
      triggerPrint({ type: 'sample-receipt', bill, settings: draftSettings }),
    [triggerPrint]
  );

  const handlePrintReturn = useCallback(
    (returnRecord) => triggerPrint({ type: 'return', returnRecord }),
    [triggerPrint]
  );

  const handlePrintLabels = useCallback(
    (stickers, mode, shopName) => triggerPrint({ type: 'labels', stickers, mode, shopName }),
    [triggerPrint]
  );

  const handlePrintDaySummary = useCallback(
    (summary) => triggerPrint({ type: 'day-summary', summary }),
    [triggerPrint]
  );

  const handlePrintReorderList = useCallback(
    (items) => triggerPrint({ type: 'reorder', items }),
    [triggerPrint]
  );

  const handleReprintSticker = useCallback((product) => {
    setPreselectedStickerId(product.id);
    setActivePage('labels');
  }, []);

  if (firebaseInitError || !auth || !db) {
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
        <div className="card" style={{ maxWidth: 540, width: '100%' }}>
          <img
            src={BRAND.logos.en}
            alt={BRAND.name}
            style={{ width: '100%', maxWidth: 220, height: 'auto', marginBottom: 16 }}
          />
          <h1 style={{ margin: '0 0 8px', fontSize: '1.25rem', color: 'var(--color-error)' }}>
            Configuration Required
          </h1>
          <p style={{ margin: '0 0 12px', color: 'var(--color-text-secondary)', lineHeight: 1.55 }}>
            {firebaseInitError || 'Firebase environment variables are not configured for this build.'}
          </p>
          {missingEnvKeys.length > 0 && (
            <div
              style={{
                background: 'var(--color-surface-subtle)',
                border: '1px solid var(--color-border)',
                borderRadius: 10,
                padding: 12,
                fontSize: '0.86rem',
                marginBottom: 12,
              }}
            >
              <strong>Add these in Cloudflare Pages → Settings → Environment variables, then redeploy:</strong>
              <ul style={{ margin: '8px 0 0', paddingLeft: 18 }}>
                {missingEnvKeys.map((k) => (
                  <li key={k}>
                    <code>{k}</code>
                  </li>
                ))}
              </ul>
            </div>
          )}
        </div>
      </div>
    );
  }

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
        <img
          src={BRAND.logos.icon}
          alt={BRAND.name}
          style={{ width: 48, height: 48, objectFit: 'contain' }}
        />
        <div className="spinner" />
        <span style={{ color: 'var(--color-text-secondary)', fontWeight: 600 }}>
          Loading {BRAND.name}...
        </span>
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
          theme={theme}
          onToggleTheme={() => setTheme((t) => (t === 'dark' ? 'light' : 'dark'))}
          pwModalTrigger={pwModalTrigger}
          onLogout={() => {
            landingUidRef.current = '';
            setActivePage('billing');
            signOut(auth);
          }}
        />

        <div className="app-content-col">
          <AppHeader
            activePage={activePage}
            onNavigate={setActivePage}
            products={products}
            bills={bills}
            customers={customers}
            userProfile={userProfile}
            theme={theme}
            onToggleTheme={() => setTheme((t) => (t === 'dark' ? 'light' : 'dark'))}
            onOpenChangePassword={() => setPwModalTrigger((c) => c + 1)}
            onLogout={() => {
              landingUidRef.current = '';
              setActivePage('billing');
              signOut(auth);
            }}
          />

          <main className="main-area">
            {activePage === 'dashboard' && canManageInventory && (
              <DashboardHomePage
                products={products}
                bills={bills}
                userProfile={userProfile}
                onNavigate={setActivePage}
              />
            )}
            {activePage === 'billing' && (
            <BillingPage
              products={products}
              categories={categories}
              customers={customers}
              settings={settings}
              userProfile={userProfile}
              isOnline={isOnline}
              onPrintReceipt={handlePrintReceipt}
            />
          )}
          {activePage === 'returns' && (
            <ReturnsPage
              bills={bills}
              settings={settings}
              userProfile={userProfile}
              onPrintReturn={handlePrintReturn}
            />
          )}
          {activePage === 'products' && canManageInventory && (
            <ProductsPage
              products={products}
              categories={categories}
              settings={settings}
              userProfile={userProfile}
              onReprintSticker={handleReprintSticker}
            />
          )}
          {activePage === 'stock' && canManageInventory && (
            <StockInPage
              products={products}
              userProfile={userProfile}
              onPrintReorderList={handlePrintReorderList}
            />
          )}
          {activePage === 'labels' && canManageInventory && (
            <BarcodeLabelsPage
              products={products}
              settings={settings}
              preselectedProductId={preselectedStickerId}
              onClearPreselect={() => setPreselectedStickerId(null)}
              onPrintLabels={handlePrintLabels}
            />
          )}
          {activePage === 'bills' && (
            <BillsPage
              bills={bills}
              settings={settings}
              isAdmin={isAdmin}
              canCancel={canManageInventory}
              userProfile={userProfile}
              onPrintReceipt={handlePrintReceipt}
            />
          )}
          {activePage === 'customers' && canManageInventory && (
            <CustomersPage bills={bills} onPrintReceipt={handlePrintReceipt} />
          )}
          {activePage === 'reports' && canManageInventory && (
            <DashboardPage
              bills={bills}
              products={products}
              customers={customers}
              onPrintDaySummary={handlePrintDaySummary}
              onPrintReorderList={handlePrintReorderList}
            />
          )}
          {activePage === 'users' && isAdmin && (
            <UsersPage currentUid={userProfile.uid} userProfile={userProfile} />
          )}
          {activePage === 'audit' && isAdmin && <AuditLogPage />}
          {activePage === 'settings' && isAdmin && (
            <SettingsPage
              settings={settings}
              products={products}
              bills={bills}
              customers={customers}
              userProfile={userProfile}
              onPrintSampleReceipt={handlePrintSampleReceipt}
            />
          )}
        </main>
        </div>
      </div>

      {/* Print-only root */}
      <div className="print-only-root">
        {printJob?.type === 'receipt' && (
          <Receipt80mm bill={printJob.bill} settings={settings} />
        )}
        {printJob?.type === 'sample-receipt' && (
          <Receipt80mm bill={printJob.bill} settings={printJob.settings} />
        )}
        {printJob?.type === 'return' && (
          <Receipt80mm returnRecord={printJob.returnRecord} settings={settings} />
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
        {printJob?.type === 'day-summary' && printJob.summary && (
          <div className="print-report-sheet">
            <h1 style={{ margin: 0 }}>{settings?.shopName || BRAND.defaultShopName} — Day Summary</h1>
            <p style={{ margin: '4px 0 14px' }}>Closing Date: {printJob.summary.date}</p>
            <table>
              <tbody>
                <tr>
                  <th>Paid Bills</th>
                  <td>{printJob.summary.paidBills}</td>
                </tr>
                <tr>
                  <th>Gross Sales</th>
                  <td>{formatINR(printJob.summary.totalSales)}</td>
                </tr>
                <tr>
                  <th>Discounts Given</th>
                  <td>{formatINR(printJob.summary.discountsGiven)}</td>
                </tr>
                <tr>
                  <th>CGST / SGST</th>
                  <td>
                    {formatINR(printJob.summary.cgst)} + {formatINR(printJob.summary.sgst)}
                  </td>
                </tr>
                <tr>
                  <th>Cash / UPI / Card</th>
                  <td>
                    Cash: {formatINR(printJob.summary.paymentBreakdown?.Cash || 0)} | UPI:{' '}
                    {formatINR(printJob.summary.paymentBreakdown?.UPI || 0)} | Card:{' '}
                    {formatINR(printJob.summary.paymentBreakdown?.Card || 0)}
                  </td>
                </tr>
                <tr>
                  <th>Returns ({printJob.summary.returnsCount})</th>
                  <td>-{formatINR(printJob.summary.returnsTotal)}</td>
                </tr>
                <tr>
                  <th>Cancelled Bills ({printJob.summary.cancelledBills})</th>
                  <td>{formatINR(printJob.summary.cancelledTotal)}</td>
                </tr>
                <tr>
                  <th>Net Sales</th>
                  <td><strong>{formatINR(printJob.summary.netSales)}</strong></td>
                </tr>
              </tbody>
            </table>
            {Array.isArray(printJob.summary.salesByStaff) && printJob.summary.salesByStaff.length > 0 && (
              <table style={{ marginTop: 14 }}>
                <thead>
                  <tr>
                    <th>Cashier / Staff</th>
                    <th>Bills</th>
                    <th>Sales</th>
                  </tr>
                </thead>
                <tbody>
                  {printJob.summary.salesByStaff.map((s) => (
                    <tr key={s.cashierId}>
                      <td>{s.name}</td>
                      <td>{s.bills}</td>
                      <td>{formatINR(s.sales)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )}
          </div>
        )}
        {printJob?.type === 'reorder' && (
          <div className="print-report-sheet">
            <h1 style={{ margin: 0 }}>{settings?.shopName || BRAND.defaultShopName} — Low-Stock Reorder List</h1>
            <p style={{ margin: '4px 0 14px' }}>
              Printed on {new Date().toLocaleDateString('en-IN')}
            </p>
            <table>
              <thead>
                <tr>
                  <th>Product</th>
                  <th>Category</th>
                  <th>Barcode</th>
                  <th>Current Stock</th>
                  <th>Alert Level</th>
                </tr>
              </thead>
              <tbody>
                {printJob.items.map((item) => (
                  <tr key={item.id}>
                    <td>{item.name}</td>
                    <td>{item.category}</td>
                    <td>{item.barcode}</td>
                    <td>{item.stock}</td>
                    <td>{item.lowStockLevel}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </>
  );
}

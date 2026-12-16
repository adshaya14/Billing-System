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
import { formatINR } from './utils/format';
import Sidebar from './components/Sidebar';
import Receipt80mm from './components/Receipt80mm';
import LoginPage from './pages/LoginPage';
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
              setAuthError('Your staff account is deactivated. Contact the shop owner.');
              setUserProfile(null);
              signOut(auth);
            } else {
              setUserProfile({ id: snap.id, uid: user.uid, ...data });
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
    if (!userProfile) {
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

  // Cashier sees only: Billing, Returns, Bills
  const isAdmin = userProfile?.role === 'admin';
  useEffect(() => {
    if (userProfile && !isAdmin && !['billing', 'returns', 'bills'].includes(activePage)) {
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
    (bill) => triggerPrint({ type: 'receipt', bill }),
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
              onPrintReturn={handlePrintReturn}
            />
          )}
          {activePage === 'products' && isAdmin && (
            <ProductsPage
              products={products}
              categories={categories}
              settings={settings}
              userProfile={userProfile}
              onReprintSticker={handleReprintSticker}
            />
          )}
          {activePage === 'stock' && isAdmin && (
            <StockInPage
              products={products}
              onPrintReorderList={handlePrintReorderList}
            />
          )}
          {activePage === 'labels' && isAdmin && (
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
              onPrintReceipt={handlePrintReceipt}
            />
          )}
          {activePage === 'customers' && isAdmin && (
            <CustomersPage bills={bills} onPrintReceipt={handlePrintReceipt} />
          )}
          {activePage === 'reports' && isAdmin && (
            <DashboardPage
              bills={bills}
              products={products}
              customers={customers}
              onPrintDaySummary={handlePrintDaySummary}
              onPrintReorderList={handlePrintReorderList}
            />
          )}
          {activePage === 'users' && isAdmin && (
            <UsersPage currentUid={userProfile.uid} />
          )}
          {activePage === 'audit' && isAdmin && <AuditLogPage />}
          {activePage === 'settings' && isAdmin && (
            <SettingsPage
              settings={settings}
              products={products}
              bills={bills}
              customers={customers}
              userProfile={userProfile}
            />
          )}
        </main>
      </div>

      {/* Print-only root */}
      <div className="print-only-root">
        {printJob?.type === 'receipt' && (
          <Receipt80mm bill={printJob.bill} settings={settings} />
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
            <h1 style={{ margin: 0 }}>{settings?.shopName || 'StepStyle POS'} — Day Summary</h1>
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
          </div>
        )}
        {printJob?.type === 'reorder' && (
          <div className="print-report-sheet">
            <h1 style={{ margin: 0 }}>{settings?.shopName || 'StepStyle POS'} — Low-Stock Reorder List</h1>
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

import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  addDoc,
  collection,
  deleteDoc,
  doc,
  onSnapshot,
  orderBy,
  query,
  serverTimestamp,
  where,
} from 'firebase/firestore';
import { callBackend, db, getAdminOverrideToken } from '../firebase';
import { playErrorBeep, playSuccessBeep } from '../utils/audio';
import { computeCartTotals, formatDateTime, formatINR, round2 } from '../utils/format';
import ConfirmModal from '../components/ConfirmModal';
import Receipt80mm from '../components/Receipt80mm';
import CameraScannerModal from '../components/CameraScannerModal';
import {
  AlertIcon,
  BarcodeIcon,
  CameraIcon,
  CartIcon,
  CheckCircleIcon,
  PauseIcon,
  PlusIcon,
  PrinterIcon,
  RupeeIcon,
  SearchIcon,
  ShieldIcon,
  TrashIcon,
  UndoIcon,
  VolumeIcon,
} from '../components/Icons';

const CART_STORAGE_KEY = 'stepstyle_pos_cart_v1';
const BEEP_STORAGE_KEY = 'stepstyle_pos_beep_v1';
const AUTO_PRINT_STORAGE_KEY = 'stepstyle_pos_auto_print_v1';

const FALLBACK_CATEGORIES = [
  'Shoes',
  'Sandals and Slippers',
  'Belts',
  'Caps',
  'Socks',
  'Shoe Care',
  'Perfumes and Deodorants',
  'Wallets and Bags',
  'Other Accessories',
];

export default function BillingPage({
  products,
  categories,
  customers,
  settings,
  userProfile,
  isOnline,
  onPrintReceipt,
}) {
  const [cart, setCart] = useState(() => {
    try {
      const saved = localStorage.getItem(CART_STORAGE_KEY);
      return saved ? JSON.parse(saved) : [];
    } catch {
      return [];
    }
  });
  const [undoStack, setUndoStack] = useState([]);
  const [pendingQty, setPendingQty] = useState(1);

  const [scanInput, setScanInput] = useState('');
  const [scanState, setScanState] = useState('idle');
  const [scanMessage, setScanMessage] = useState('');
  const [highlightedId, setHighlightedId] = useState(null);

  const [beepEnabled, setBeepEnabled] = useState(() => {
    try {
      const val = localStorage.getItem(BEEP_STORAGE_KEY);
      if (val !== null) return val === 'true';
    } catch {
      // ignore
    }
    return settings?.defaultBeepEnabled !== false;
  });

  const [discountType, setDiscountType] = useState('amount');
  const [discountValue, setDiscountValue] = useState('');

  // Optional customer info (collapsed by default)
  const [showCustomerFields, setShowCustomerFields] = useState(false);
  const [customerMobile, setCustomerMobile] = useState('');
  const [customerName, setCustomerName] = useState('');

  // Split payments state (default Cash)
  const [splitMode, setSplitMode] = useState(false);
  const [paymentMode, setPaymentMode] = useState('Cash');
  const [amountReceived, setAmountReceived] = useState('');
  const [paymentParts, setPaymentParts] = useState([
    { mode: 'Cash', amount: '' },
    { mode: 'UPI', amount: '' },
  ]);

  // Held bills
  const [heldBills, setHeldBills] = useState([]);
  const [heldModalOpen, setHeldModalOpen] = useState(false);

  // Modals: Search, Quick Add, Camera Scanner, Clear Cart, Admin Approval, View Saved Bill
  const [searchModalOpen, setSearchModalOpen] = useState(false);
  const [searchTerm, setSearchTerm] = useState('');
  const [quickAddOpen, setQuickAddOpen] = useState(false);
  const [quickCategory, setQuickCategory] = useState('Shoes');
  const [quickName, setQuickName] = useState('');
  const [quickPrice, setQuickPrice] = useState('');
  const [quickQty, setQuickQty] = useState('1');
  const [cameraOpen, setCameraOpen] = useState(false);

  const [cancelConfirmOpen, setCancelConfirmOpen] = useState(false);
  const [approvalModalOpen, setApprovalModalOpen] = useState(false);
  const [approvalMethod, setApprovalMethod] = useState('pin');
  const [approvalPin, setApprovalPin] = useState('');
  const [approvalEmail, setApprovalEmail] = useState('');
  const [approvalPassword, setApprovalPassword] = useState('');
  const [approvalError, setApprovalError] = useState('');

  const [saving, setSaving] = useState(false);
  const [saveError, setSaveError] = useState('');
  const [savedToastBill, setSavedToastBill] = useState(null);
  const [viewBillModal, setViewBillModal] = useState(null);

  const scanRef = useRef(null);
  const feedbackTimerRef = useRef(null);
  const highlightTimerRef = useRef(null);
  const toastTimerRef = useRef(null);
  const keyTimesRef = useRef([]);
  const pastedRef = useRef(false);
  const lastScanRef = useRef({ code: '', time: 0 });

  const pricesIncludeGst = settings?.pricesIncludeGst !== false;
  const maxCashierDiscount = Number(settings?.maxCashierDiscountPercent ?? 10);
  const defaultGstPercent = Number(settings?.defaultGstPercent ?? 12);
  const isAdmin = userProfile?.role === 'admin';

  const categoryOptions = useMemo(() => {
    const names = (categories || []).map((c) => c.name).filter(Boolean);
    return names.length > 0 ? names : FALLBACK_CATEGORIES;
  }, [categories]);

  useEffect(() => {
    if (!userProfile?.uid) return undefined;
    const q = isAdmin
      ? query(collection(db, 'heldBills'), orderBy('createdAt', 'desc'))
      : query(
          collection(db, 'heldBills'),
          where('cashierId', '==', userProfile.uid),
          orderBy('createdAt', 'desc')
        );
    return onSnapshot(q, (snap) => {
      setHeldBills(snap.docs.map((d) => ({ id: d.id, ...d.data() })));
    });
  }, [isAdmin, userProfile?.uid]);

  const anyModalOpen =
    searchModalOpen ||
    quickAddOpen ||
    cameraOpen ||
    cancelConfirmOpen ||
    heldModalOpen ||
    approvalModalOpen ||
    Boolean(viewBillModal);

  const focusScanBox = useCallback(() => {
    if (anyModalOpen) return;
    requestAnimationFrame(() => {
      scanRef.current?.focus();
    });
  }, [anyModalOpen]);

  useEffect(() => {
    try {
      localStorage.setItem(CART_STORAGE_KEY, JSON.stringify(cart));
    } catch {
      // ignore
    }
  }, [cart]);

  useEffect(() => {
    try {
      localStorage.setItem(BEEP_STORAGE_KEY, String(beepEnabled));
    } catch {
      // ignore
    }
  }, [beepEnabled]);

  useEffect(() => {
    focusScanBox();
  }, [focusScanBox]);

  useEffect(() => {
    const clean = customerMobile.replace(/\D+/g, '');
    if (clean.length >= 10 && Array.isArray(customers)) {
      const matched = customers.find((c) => c.mobile === clean || c.id === clean);
      if (matched?.name && !customerName) {
        setCustomerName(matched.name);
      }
    }
  }, [customerMobile, customerName, customers]);

  const showScanFeedback = useCallback((state, message) => {
    if (feedbackTimerRef.current) clearTimeout(feedbackTimerRef.current);
    setScanState(state);
    setScanMessage(message);
    feedbackTimerRef.current = setTimeout(() => {
      setScanState('idle');
      setScanMessage('');
    }, 3500);
  }, []);

  const flashRow = useCallback((productId) => {
    if (highlightTimerRef.current) clearTimeout(highlightTimerRef.current);
    setHighlightedId(productId);
    highlightTimerRef.current = setTimeout(() => {
      setHighlightedId(null);
    }, 1050);
  }, []);

  const addProductToCart = useCallback(
    (product, qtyToAdd = 1, keepFocus = true) => {
      if (!product) return;
      const available = Number(product.stock || 0);
      if (available <= 0) {
        playErrorBeep(beepEnabled);
        showScanFeedback('error', `${product.name} is out of stock.`);
        if (keepFocus) focusScanBox();
        return;
      }

      const existingInCart = cart.find((item) => item.id === product.id);
      const currentQty = existingInCart ? existingInCart.qty : 0;
      if (currentQty + qtyToAdd > available) {
        playErrorBeep(beepEnabled);
        showScanFeedback('error', `Only ${available} in stock for ${product.name}.`);
        if (keepFocus) focusScanBox();
        return;
      }

      setCart((prev) => {
        const existing = prev.find((item) => item.id === product.id);
        if (existing) {
          const updatedItem = {
            ...existing,
            qty: existing.qty + qtyToAdd,
            stock: available,
            sellingPrice: Number(product.sellingPrice),
          };
          const others = prev.filter((item) => item.id !== product.id);
          return [updatedItem, ...others];
        }
        const newItem = {
          id: product.id,
          name: product.name,
          category: product.category || '',
          size: product.size || '',
          color: product.color || '',
          barcode: product.barcode,
          sellingPrice: Number(product.sellingPrice || 0),
          gstPercent: Number(product.gstPercent || 0),
          stock: available,
          qty: qtyToAdd,
          discountType: 'amount',
          discountValue: 0,
          noBarcode: false,
        };
        return [newItem, ...prev];
      });

      setUndoStack((prev) => [...prev.slice(-29), { id: product.id, qtyAdded: qtyToAdd }]);
      playSuccessBeep(beepEnabled);
      showScanFeedback(
        'success',
        existingInCart
          ? `${product.name} — Qty updated (${currentQty + qtyToAdd})`
          : qtyToAdd > 1
          ? `${product.name} ×${qtyToAdd} added`
          : `${product.name} added`
      );
      flashRow(product.id);
      if (keepFocus) focusScanBox();
    },
    [beepEnabled, cart, flashRow, focusScanBox, showScanFeedback]
  );

  const handleUndoLastScan = useCallback(() => {
    if (undoStack.length === 0) return;
    const lastAction = undoStack[undoStack.length - 1];
    setUndoStack((prev) => prev.slice(0, -1));
    setCart((prev) => {
      const target = prev.find((it) => it.id === lastAction.id);
      if (!target) return prev;
      if (target.qty <= lastAction.qtyAdded) {
        return prev.filter((it) => it.id !== lastAction.id);
      }
      return prev.map((it) =>
        it.id === lastAction.id ? { ...it, qty: it.qty - lastAction.qtyAdded } : it
      );
    });
    showScanFeedback('success', 'Undid last scan.');
    focusScanBox();
  }, [focusScanBox, showScanFeedback, undoStack]);

  const processScanCode = useCallback(
    (rawCode, fromButtonClick = false, keepFocus = true) => {
      let cleanCode = String(rawCode || '').trim();
      if (!cleanCode) {
        if (keepFocus) focusScanBox();
        return;
      }

      // Check multiplier format: "3*" alone sets pendingQty; "3*BARCODE" applies immediately
      const multOnlyMatch = cleanCode.match(/^(\d+)\*$/);
      if (multOnlyMatch) {
        const mult = Math.max(1, Math.min(999, parseInt(multOnlyMatch[1], 10)));
        setPendingQty(mult);
        setScanInput('');
        keyTimesRef.current = [];
        pastedRef.current = false;
        showScanFeedback('success', `Next scan will add ×${mult}`);
        if (keepFocus) focusScanBox();
        return;
      }

      let qtyToAdd = pendingQty;
      const inlineMultMatch = cleanCode.match(/^(\d+)\*(.+)$/);
      if (inlineMultMatch) {
        qtyToAdd = Math.max(1, Math.min(999, parseInt(inlineMultMatch[1], 10)));
        cleanCode = inlineMultMatch[2].trim();
      }

      // Duplicate scan debounce (300ms)
      const now = Date.now();
      if (
        lastScanRef.current.code === cleanCode &&
        now - lastScanRef.current.time < 300
      ) {
        setScanInput('');
        return;
      }

      // Scanner velocity check when submitted via Enter (not button click / paste / camera)
      const times = keyTimesRef.current;
      const wasPasted = pastedRef.current;
      keyTimesRef.current = [];
      pastedRef.current = false;

      if (!fromButtonClick && !wasPasted && times.length >= 4) {
        let totalGap = 0;
        for (let i = 1; i < times.length; i += 1) {
          totalGap += times[i] - times[i - 1];
        }
        const avgGap = totalGap / (times.length - 1);
        if (avgGap > 120) {
          setScanInput('');
          showScanFeedback(
            'error',
            'Slow manual typing ignored. Use barcode scanner or click Add / Search by name.'
          );
          if (keepFocus) focusScanBox();
          return;
        }
      }

      lastScanRef.current = { code: cleanCode, time: now };
      setScanInput('');
      setPendingQty(1);

      const matched = products.find(
        (p) => String(p.barcode || '').trim().toLowerCase() === cleanCode.toLowerCase()
      );
      if (!matched) {
        playErrorBeep(beepEnabled);
        showScanFeedback('error', 'Barcode not found. Search by name instead.');
        if (keepFocus) focusScanBox();
        return;
      }
      addProductToCart(matched, qtyToAdd, keepFocus);
    },
    [addProductToCart, beepEnabled, focusScanBox, pendingQty, products, showScanFeedback]
  );

  function handleScanKeyDown(e) {
    if (e.key === 'Enter') return;
    if (e.key.length === 1) {
      keyTimesRef.current.push(Date.now());
      if (keyTimesRef.current.length > 40) {
        keyTimesRef.current.shift();
      }
    }
  }

  function handleScanSubmit(e) {
    e.preventDefault();
    processScanCode(scanInput, false, true);
  }

  function updateItemQty(productId, nextQtyRaw) {
    const itemInCart = cart.find((c) => c.id === productId);
    const maxStock = itemInCart?.noBarcode
      ? 9999
      : products.find((p) => p.id === productId)?.stock ?? 9999;
    const nextQty = Math.max(1, Math.min(Number(nextQtyRaw || 1), Number(maxStock)));
    setCart((prev) =>
      prev.map((item) => (item.id === productId ? { ...item, qty: nextQty } : item))
    );
    focusScanBox();
  }

  function updateItemDiscount(productId, field, value) {
    setCart((prev) =>
      prev.map((item) => (item.id === productId ? { ...item, [field]: value } : item))
    );
  }

  function removeItem(productId) {
    setCart((prev) => prev.filter((item) => item.id !== productId));
    focusScanBox();
  }

  function handleQuickAddSubmit(e) {
    e.preventDefault();
    const priceNum = round2(Number(quickPrice || 0));
    const qtyNum = Math.max(1, Math.floor(Number(quickQty || 1)));
    if (priceNum <= 0) return;

    const itemId = `manual-${Date.now()}`;
    const displayName = quickName.trim() || `${quickCategory} (No barcode)`;
    const newItem = {
      id: itemId,
      name: displayName,
      category: quickCategory,
      size: '',
      color: '',
      barcode: '',
      sellingPrice: priceNum,
      gstPercent: defaultGstPercent,
      stock: 9999,
      qty: qtyNum,
      discountType: 'amount',
      discountValue: 0,
      noBarcode: true,
    };

    setCart((prev) => [newItem, ...prev]);
    setUndoStack((prev) => [...prev.slice(-29), { id: itemId, qtyAdded: qtyNum }]);
    playSuccessBeep(beepEnabled);
    showScanFeedback('success', `${displayName} added`);
    flashRow(itemId);
    setQuickName('');
    setQuickPrice('');
    setQuickQty('1');
    setQuickAddOpen(false);
    requestAnimationFrame(() => scanRef.current?.focus());
  }

  const totals = useMemo(
    () => computeCartTotals(cart, discountType, discountValue, pricesIncludeGst),
    [cart, discountType, discountValue, pricesIncludeGst]
  );

  const splitPaymentsSum = useMemo(
    () =>
      round2(
        paymentParts.reduce((s, p) => s + Math.max(0, Number(p.amount || 0)), 0)
      ),
    [paymentParts]
  );

  const cashReceivedNum = Number(amountReceived || 0);
  const changeToReturn =
    !splitMode && paymentMode === 'Cash' && amountReceived !== ''
      ? Math.max(0, cashReceivedNum - totals.total)
      : 0;

  function showSavedToast(bill) {
    if (toastTimerRef.current) clearTimeout(toastTimerRef.current);
    setSavedToastBill(bill);
    toastTimerRef.current = setTimeout(() => {
      setSavedToastBill(null);
    }, 3000);
  }

  const submitBillToServer = useCallback(
    async (adminApproval = null) => {
      setSaving(true);
      setSaveError('');
      try {
        const cleanMobile = customerMobile.replace(/\D+/g, '');
        const payments = splitMode
          ? paymentParts
              .filter((p) => Number(p.amount || 0) > 0)
              .map((p) => ({ mode: p.mode, amount: round2(Number(p.amount)) }))
          : [
              {
                mode: paymentMode,
                amount: totals.total,
                ...(paymentMode === 'Cash' && amountReceived !== ''
                  ? { receivedAmount: cashReceivedNum }
                  : {}),
              },
            ];

        const payload = {
          items: cart.map((item) => ({
            productId: item.id,
            qty: item.qty,
            discountType: item.discountType || 'amount',
            discountValue: Number(item.discountValue || 0),
            ...(item.noBarcode
              ? {
                  noBarcode: true,
                  name: item.name,
                  category: item.category || 'Other Accessories',
                  price: Number(item.sellingPrice || 0),
                  gstPercent: Number(item.gstPercent || 0),
                }
              : {}),
          })),
          discountType,
          discountValue: Number(discountValue || 0),
          payments,
          customer:
            cleanMobile || customerName.trim()
              ? { mobile: cleanMobile, name: customerName.trim() }
              : null,
          adminApproval,
        };

        const response = await callBackend('create_bill', payload);
        const created = response.data;

        let shouldAutoPrint = true;
        try {
          const ap = localStorage.getItem(AUTO_PRINT_STORAGE_KEY);
          if (ap !== null) shouldAutoPrint = ap === 'true';
        } catch {
          // ignore
        }
        if (shouldAutoPrint) {
          onPrintReceipt?.(created);
        }

        // Automatically start a fresh empty bill and focus scan box
        setCart([]);
        setUndoStack([]);
        setPendingQty(1);
        setDiscountValue('');
        setAmountReceived('');
        setPaymentMode('Cash');
        setCustomerMobile('');
        setCustomerName('');
        setShowCustomerFields(false);
        setSplitMode(false);
        setApprovalModalOpen(false);
        setApprovalPin('');
        setApprovalPassword('');

        showSavedToast(created);
        requestAnimationFrame(() => scanRef.current?.focus());
      } catch (err) {
        const msg = err?.message || 'Could not save the bill. Please check stock and try again.';
        setSaveError(msg);
      } finally {
        setSaving(false);
      }
    },
    [
      amountReceived,
      cart,
      cashReceivedNum,
      customerMobile,
      customerName,
      discountType,
      discountValue,
      onPrintReceipt,
      paymentMode,
      paymentParts,
      splitMode,
      totals.total,
    ]
  );

  const handleSaveAndPrint = useCallback(async () => {
    setSaveError('');
    if (cart.length === 0) {
      setSaveError('Cart is empty. Scan an item first.');
      focusScanBox();
      return;
    }
    if (!isOnline) {
      setSaveError(
        'You are offline. Your cart is safely saved — please wait for internet to save the bill.'
      );
      return;
    }

    const cleanMobile = customerMobile.replace(/\D+/g, '');
    if (cleanMobile && (cleanMobile.length < 10 || cleanMobile.length > 15)) {
      setSaveError('Customer mobile number must be 10–15 digits (or leave it blank).');
      return;
    }

    if (splitMode) {
      if (Math.abs(splitPaymentsSum - totals.total) > 0.05) {
        setSaveError(
          `Split payments (${formatINR(splitPaymentsSum)}) must equal Grand Total (${formatINR(totals.total)}).`
        );
        return;
      }
    } else if (
      paymentMode === 'Cash' &&
      amountReceived !== '' &&
      cashReceivedNum + 0.01 < totals.total
    ) {
      setSaveError('Cash received is less than the Grand Total.');
      return;
    }

    if (!isAdmin && totals.effectiveDiscountPercent > maxCashierDiscount + 0.01) {
      setApprovalError('');
      setApprovalModalOpen(true);
      return;
    }

    await submitBillToServer(null);
  }, [
    amountReceived,
    cart.length,
    cashReceivedNum,
    customerMobile,
    focusScanBox,
    isAdmin,
    isOnline,
    maxCashierDiscount,
    paymentMode,
    splitMode,
    splitPaymentsSum,
    submitBillToServer,
    totals.effectiveDiscountPercent,
    totals.total,
  ]);

  async function handleAdminApprovalSubmit(e) {
    e.preventDefault();
    setApprovalError('');
    if (approvalMethod === 'pin') {
      if (!approvalPin.trim()) {
        setApprovalError('Enter Owner approval PIN.');
        return;
      }
      await submitBillToServer({ pin: approvalPin.trim() });
    } else {
      if (!approvalEmail.trim() || !approvalPassword) {
        setApprovalError('Enter Admin email and password.');
        return;
      }
      try {
        const token = await getAdminOverrideToken(approvalEmail, approvalPassword);
        await submitBillToServer({ idToken: token });
      } catch {
        setApprovalError('Incorrect Admin email or password.');
      }
    }
  }

  async function handleHoldBill() {
    if (cart.length === 0) return;
    if (!isOnline) {
      setSaveError('Connect to internet to park a held bill in Firestore.');
      return;
    }
    try {
      await addDoc(collection(db, 'heldBills'), {
        cashierId: userProfile.uid,
        cashierName: userProfile.name || userProfile.email,
        items: cart.map((it) => ({
          id: it.id,
          name: it.name,
          category: it.category || '',
          size: it.size || '',
          color: it.color || '',
          barcode: it.barcode || '',
          sellingPrice: Number(it.sellingPrice || 0),
          gstPercent: Number(it.gstPercent || 0),
          qty: Number(it.qty || 1),
          discountType: it.discountType || 'amount',
          discountValue: Number(it.discountValue || 0),
          noBarcode: Boolean(it.noBarcode),
        })),
        customerName: customerName.trim(),
        customerMobile: customerMobile.replace(/\D+/g, ''),
        discountType,
        discountValue: Number(discountValue || 0),
        note: `Held at ${new Date().toLocaleTimeString('en-IN')}`,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
      setCart([]);
      setUndoStack([]);
      setDiscountValue('');
      setCustomerMobile('');
      setCustomerName('');
      setShowCustomerFields(false);
      showScanFeedback('success', 'Bill put on hold. You can resume it anytime.');
      focusScanBox();
    } catch (err) {
      setSaveError(err?.message || 'Could not hold bill.');
    }
  }

  async function handleResumeHeldBill(held) {
    const refreshedItems = (held.items || []).map((item) => {
      if (item.noBarcode) {
        return { ...item, stock: 9999 };
      }
      const live = products.find((p) => p.id === item.id);
      return {
        ...item,
        stock: live ? Number(live.stock || 0) : 99,
        sellingPrice: live ? Number(live.sellingPrice || 0) : Number(item.sellingPrice || 0),
      };
    });
    setCart(refreshedItems);
    setUndoStack([]);
    setCustomerName(held.customerName || '');
    setCustomerMobile(held.customerMobile || '');
    setShowCustomerFields(Boolean(held.customerName || held.customerMobile));
    setDiscountType(held.discountType || 'amount');
    setDiscountValue(held.discountValue ? String(held.discountValue) : '');
    await deleteDoc(doc(db, 'heldBills', held.id));
    setHeldModalOpen(false);
    showScanFeedback('success', 'Held bill resumed.');
    requestAnimationFrame(() => scanRef.current?.focus());
  }

  // Keyboard shortcuts: F2 focus scan, F9 save & print, Ctrl+Z undo last scan
  useEffect(() => {
    function onKeyDown(e) {
      if (e.key === 'F2') {
        e.preventDefault();
        setSearchModalOpen(false);
        scanRef.current?.focus();
      } else if (e.key === 'F9') {
        e.preventDefault();
        if (!saving && cart.length > 0) {
          handleSaveAndPrint();
        }
      } else if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'z') {
        const activeTag = document.activeElement?.tagName?.toLowerCase();
        const isScanInput = document.activeElement === scanRef.current;
        if (isScanInput || (activeTag !== 'input' && activeTag !== 'textarea')) {
          if (undoStack.length > 0) {
            e.preventDefault();
            handleUndoLastScan();
          }
        }
      }
    }
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [cart.length, handleSaveAndPrint, handleUndoLastScan, saving, undoStack.length]);

  const filteredSearchProducts = useMemo(() => {
    const q = searchTerm.trim().toLowerCase();
    if (!q) return products.slice(0, 25);
    return products
      .filter(
        (p) =>
          String(p.name || '').toLowerCase().includes(q) ||
          String(p.brand || '').toLowerCase().includes(q) ||
          String(p.category || '').toLowerCase().includes(q) ||
          String(p.barcode || '').toLowerCase().includes(q)
      )
      .slice(0, 30);
  }, [products, searchTerm]);

  return (
    <div className="billing-page-wrap">
      <div className="page-header">
        <div>
          <h1 className="page-title">Counter Billing</h1>
          <p className="page-subtitle">
            Scan item barcodes
            <span className="hide-on-mobile">
              {' '}
              • <strong>F2</strong> scan, <strong>F9</strong> save & print, <strong>Ctrl+Z</strong> undo
            </span>{' '}
            • {pricesIncludeGst ? 'MRP incl. GST' : 'Excl. GST'}
          </p>
        </div>
        <div className="header-actions billing-actions-row cols-5">
          <button
            type="button"
            className="btn btn-outline"
            onClick={() => setCameraOpen(true)}
          >
            <CameraIcon size={18} />
            <span className="hide-on-mobile">Scan with camera</span>
            <span className="mobile-only-inline">Camera</span>
          </button>
          <button
            type="button"
            className="btn btn-outline"
            onClick={() => {
              setQuickCategory(categoryOptions[0] || 'Shoes');
              setQuickName('');
              setQuickPrice('');
              setQuickQty('1');
              setQuickAddOpen(true);
            }}
          >
            <PlusIcon size={18} />
            <span>Quick add</span>
          </button>
          <button
            type="button"
            className="btn btn-outline"
            onClick={() => setHeldModalOpen(true)}
          >
            <PauseIcon size={18} />
            <span className="hide-on-mobile">Held Bills ({heldBills.length})</span>
            <span className="mobile-only-inline">Held ({heldBills.length})</span>
          </button>
          <button
            type="button"
            className="btn btn-outline"
            onClick={() => {
              setBeepEnabled((b) => !b);
              focusScanBox();
            }}
            aria-pressed={beepEnabled}
          >
            <VolumeIcon muted={!beepEnabled} size={18} />
            <span>Beep: {beepEnabled ? 'On' : 'Off'}</span>
          </button>
          <button
            type="button"
            className="btn btn-outline"
            onClick={() => {
              setSearchTerm('');
              setSearchModalOpen(true);
            }}
          >
            <SearchIcon size={18} />
            <span className="hide-on-mobile">Search by name</span>
            <span className="mobile-only-inline">Search</span>
          </button>
        </div>
      </div>

      {/* 3-second "Bill saved" toast with Reprint + View bill */}
      {savedToastBill && (
        <div className="saved-bill-toast" role="status">
          <span style={{ display: 'inline-flex', alignItems: 'center', gap: 8 }}>
            <CheckCircleIcon size={20} />
            <span>
              Bill #{savedToastBill.billNumber} saved ({formatINR(savedToastBill.total)})
            </span>
          </span>
          <div style={{ display: 'flex', gap: 8 }}>
            <button
              type="button"
              className="btn btn-sm btn-outline"
              onClick={() => onPrintReceipt?.(savedToastBill)}
            >
              <PrinterIcon size={15} />
              <span>Reprint</span>
            </button>
            <button
              type="button"
              className="btn btn-sm btn-primary"
              onClick={() => {
                if (toastTimerRef.current) clearTimeout(toastTimerRef.current);
                setViewBillModal(savedToastBill);
                setSavedToastBill(null);
              }}
            >
              View bill
            </button>
          </div>
        </div>
      )}

      {saveError && (
        <div className="alert-banner alert-error" role="alert">
          <span style={{ display: 'inline-flex', alignItems: 'center', gap: 8 }}>
            <AlertIcon size={18} />
            <span>{saveError}</span>
          </span>
          <button type="button" className="btn btn-sm btn-outline" onClick={() => setSaveError('')}>
            Dismiss
          </button>
        </div>
      )}

      <div className="billing-layout">
        {/* Left side: Scan box + Cart */}
        <div>
          <form
            onSubmit={handleScanSubmit}
            className={`scan-box ${
              scanState === 'success'
                ? 'scan-success'
                : scanState === 'error'
                ? 'scan-error'
                : ''
            }`}
          >
            {scanState === 'idle' && <div className="scan-laser" aria-hidden="true" />}
            <div className="scan-row">
              <span className="scan-icon-wrap" style={{ color: 'var(--color-primary)', display: 'flex' }}>
                <BarcodeIcon size={28} />
              </span>
              <input
                ref={scanRef}
                type="text"
                className="scan-input"
                placeholder={
                  pendingQty > 1
                    ? `Scan barcode to add ×${pendingQty}`
                    : 'Scan item barcode (or type 3* then scan)'
                }
                aria-label="Scan item barcode"
                value={scanInput}
                onChange={(e) => setScanInput(e.target.value)}
                onKeyDown={handleScanKeyDown}
                onPaste={() => {
                  pastedRef.current = true;
                }}
                autoFocus
              />
              <button
                type="button"
                className="btn btn-primary btn-lg scan-add-btn"
                onClick={() => processScanCode(scanInput, true, true)}
              >
                Add
              </button>
            </div>

            {pendingQty > 1 && (
              <div className="scan-feedback">
                <span className="badge badge-info">
                  Next scan multiplier: ×{pendingQty}
                </span>
                <button
                  type="button"
                  className="btn btn-sm btn-outline"
                  onClick={() => {
                    setPendingQty(1);
                    focusScanBox();
                  }}
                >
                  Reset ×1
                </button>
              </div>
            )}

            {scanState !== 'idle' && scanMessage && (
              <div className="scan-feedback">
                <span
                  className="scan-feedback-msg"
                  style={{
                    color:
                      scanState === 'success' ? 'var(--color-success)' : 'var(--color-error)',
                  }}
                >
                  {scanState === 'success' ? (
                    <CheckCircleIcon size={20} />
                  ) : (
                    <AlertIcon size={20} />
                  )}
                  <span>{scanMessage}</span>
                </span>
                {scanState === 'error' && (
                  <button
                    type="button"
                    className="btn btn-sm btn-outline"
                    onClick={() => {
                      setSearchTerm('');
                      setSearchModalOpen(true);
                    }}
                  >
                    <SearchIcon size={16} />
                    <span>Search by name</span>
                  </button>
                )}
              </div>
            )}
          </form>

          <div className="card" style={{ padding: 0, overflow: 'hidden' }}>
            <div
              style={{
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'space-between',
                padding: '14px 18px',
                borderBottom: '1px solid var(--color-border)',
                gap: 8,
                flexWrap: 'wrap',
              }}
            >
              <span style={{ display: 'inline-flex', alignItems: 'center', gap: 8, fontWeight: 700 }}>
                <CartIcon size={20} />
                <span>Current Bill Items ({cart.reduce((s, i) => s + i.qty, 0)})</span>
              </span>
              <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
                {undoStack.length > 0 && (
                  <button
                    type="button"
                    className="btn btn-sm btn-outline"
                    onClick={handleUndoLastScan}
                  >
                    <UndoIcon size={15} />
                    <span>Undo last scan</span>
                  </button>
                )}
                {cart.length > 0 && (
                  <>
                    <button type="button" className="btn btn-sm btn-outline" onClick={handleHoldBill}>
                      <PauseIcon size={15} />
                      <span>Hold bill</span>
                    </button>
                    <button
                      type="button"
                      className="btn btn-sm btn-ghost"
                      style={{ color: 'var(--color-error)' }}
                      onClick={() => setCancelConfirmOpen(true)}
                    >
                      <TrashIcon size={16} />
                      <span>Clear</span>
                    </button>
                  </>
                )}
              </div>
            </div>

            {cart.length === 0 ? (
              <div className="empty-state">
                <div style={{ color: 'var(--color-primary)' }}>
                  <BarcodeIcon size={40} />
                </div>
                <div className="empty-state-title">Cart is empty. Scan an item to begin.</div>
                <p style={{ margin: 0, fontSize: '0.92rem' }}>
                  Scan a barcode, use &ldquo;Scan with camera&rdquo;, or tap &ldquo;Quick add&rdquo; for items without a barcode.
                </p>
              </div>
            ) : (
              <>
                <div className="table-wrap cart-table-desktop">
                  <table className="table">
                    <thead>
                      <tr>
                        <th>Item</th>
                        <th>Qty</th>
                        <th>Line Disc</th>
                        <th>Price</th>
                        <th>Line Total</th>
                        <th aria-label="Remove" />
                      </tr>
                    </thead>
                    <tbody>
                      {cart.map((item) => {
                        const lineGross = item.sellingPrice * item.qty;
                        const ldv = Math.max(0, Number(item.discountValue || 0));
                        const lineDisc =
                          item.discountType === 'percent'
                            ? round2((lineGross * Math.min(ldv, 100)) / 100)
                            : round2(Math.min(ldv, lineGross));
                        const lineNet = round2(lineGross - lineDisc);
                        return (
                          <tr
                            key={item.id}
                            className={highlightedId === item.id ? 'row-highlight' : ''}
                          >
                            <td>
                              <div style={{ fontWeight: 600 }}>
                                {item.name}{' '}
                                {item.noBarcode && (
                                  <span className="badge badge-info" style={{ fontSize: '0.72rem' }}>
                                    No barcode
                                  </span>
                                )}
                              </div>
                              <div style={{ fontSize: '0.82rem', color: 'var(--color-text-secondary)' }}>
                                {item.size ? `Size: ${item.size} • ` : ''}
                                GST {item.gstPercent}%
                                {!item.noBarcode ? ` • Stock: ${item.stock}` : ` • ${item.category}`}
                              </div>
                            </td>
                            <td>
                              <div className="qty-control">
                                <button
                                  type="button"
                                  className="qty-btn"
                                  onClick={() =>
                                    item.qty > 1
                                      ? updateItemQty(item.id, item.qty - 1)
                                      : removeItem(item.id)
                                  }
                                >
                                  -
                                </button>
                                <input
                                  type="number"
                                  min={1}
                                  max={item.noBarcode ? 9999 : item.stock}
                                  className="qty-input"
                                  value={item.qty}
                                  onChange={(e) => updateItemQty(item.id, e.target.value)}
                                />
                                <button
                                  type="button"
                                  className="qty-btn"
                                  onClick={() => updateItemQty(item.id, item.qty + 1)}
                                  disabled={!item.noBarcode && item.qty >= item.stock}
                                >
                                  +
                                </button>
                              </div>
                            </td>
                            <td>
                              <div style={{ display: 'flex', gap: 4, alignItems: 'center' }}>
                                <input
                                  type="number"
                                  min="0"
                                  step="any"
                                  className="qty-input"
                                  style={{ width: 64 }}
                                  placeholder="0"
                                  aria-label={`Line discount for ${item.name}`}
                                  value={item.discountValue || ''}
                                  onChange={(e) =>
                                    updateItemDiscount(item.id, 'discountValue', e.target.value)
                                  }
                                />
                                <select
                                  className="select"
                                  style={{ width: 56, minHeight: 36, padding: '4px 6px' }}
                                  value={item.discountType || 'amount'}
                                  onChange={(e) =>
                                    updateItemDiscount(item.id, 'discountType', e.target.value)
                                  }
                                  aria-label={`Discount unit for ${item.name}`}
                                >
                                  <option value="amount">₹</option>
                                  <option value="percent">%</option>
                                </select>
                              </div>
                            </td>
                            <td>{formatINR(item.sellingPrice)}</td>
                            <td style={{ fontWeight: 700 }}>{formatINR(lineNet)}</td>
                            <td>
                              <button
                                type="button"
                                className="btn btn-sm btn-ghost"
                                style={{ color: 'var(--color-error)' }}
                                aria-label={`Remove ${item.name}`}
                                onClick={() => removeItem(item.id)}
                              >
                                <TrashIcon size={18} />
                              </button>
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>

                {/* Mobile Cart Cards (below 768px) */}
                <div className="cart-cards-mobile">
                  {cart.map((item) => {
                    const lineGross = item.sellingPrice * item.qty;
                    const ldv = Math.max(0, Number(item.discountValue || 0));
                    const lineDisc =
                      item.discountType === 'percent'
                        ? round2((lineGross * Math.min(ldv, 100)) / 100)
                        : round2(Math.min(ldv, lineGross));
                    const lineNet = round2(lineGross - lineDisc);
                    return (
                      <div
                        key={item.id}
                        className={`mobile-cart-card ${highlightedId === item.id ? 'row-highlight' : ''}`}
                      >
                        <div className="mobile-cart-top">
                          <div style={{ minWidth: 0 }}>
                            <div style={{ fontWeight: 600, fontSize: '0.96rem' }}>
                              {item.name}{' '}
                              {item.noBarcode && (
                                <span className="badge badge-info" style={{ fontSize: '0.7rem' }}>
                                  No barcode
                                </span>
                              )}
                            </div>
                            <div style={{ fontSize: '0.8rem', color: 'var(--color-text-secondary)' }}>
                              {item.size ? `Size: ${item.size} • ` : ''}
                              GST {item.gstPercent}%
                              {!item.noBarcode ? ` • Stock: ${item.stock}` : ''}
                            </div>
                          </div>
                          <button
                            type="button"
                            className="btn btn-sm btn-ghost"
                            style={{ color: 'var(--color-error)', minHeight: 36, padding: '0 6px' }}
                            aria-label={`Remove ${item.name}`}
                            onClick={() => removeItem(item.id)}
                          >
                            <TrashIcon size={18} />
                          </button>
                        </div>

                        <div className="mobile-cart-row">
                          <div className="qty-control">
                            <button
                              type="button"
                              className="qty-btn"
                              onClick={() =>
                                item.qty > 1
                                  ? updateItemQty(item.id, item.qty - 1)
                                  : removeItem(item.id)
                              }
                            >
                              -
                            </button>
                            <input
                              type="number"
                              min={1}
                              max={item.noBarcode ? 9999 : item.stock}
                              className="qty-input"
                              value={item.qty}
                              onChange={(e) => updateItemQty(item.id, e.target.value)}
                            />
                            <button
                              type="button"
                              className="qty-btn"
                              onClick={() => updateItemQty(item.id, item.qty + 1)}
                              disabled={!item.noBarcode && item.qty >= item.stock}
                            >
                              +
                            </button>
                          </div>
                          <div style={{ fontSize: '0.86rem', color: 'var(--color-text-secondary)' }}>
                            {formatINR(item.sellingPrice)} each
                          </div>
                          <div style={{ fontWeight: 800, fontSize: '1.02rem' }}>
                            {formatINR(lineNet)}
                          </div>
                        </div>
                      </div>
                    );
                  })}
                </div>
              </>
            )}
          </div>
        </div>

        {/* Right side: Collapsed Optional Customer, Totals, Cash Quick Buttons, Save & Print */}
        <div className="card billing-summary-card">
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 12 }}>
            <h2 style={{ margin: 0, fontSize: '1.15rem', fontWeight: 700 }}>
              Bill Summary
            </h2>
            <button
              type="button"
              className="btn btn-sm btn-outline"
              onClick={() => setShowCustomerFields((v) => !v)}
            >
              {showCustomerFields ? 'Hide customer' : '+ Add customer'}
            </button>
          </div>

          {showCustomerFields && (
            <div className="form-grid" style={{ gap: 10, marginBottom: 12 }}>
              <div className="field">
                <label className="field-label" htmlFor="cust-mobile" style={{ fontSize: '0.84rem' }}>
                  Customer Mobile
                </label>
                <input
                  id="cust-mobile"
                  type="tel"
                  className="input"
                  style={{ minHeight: 40 }}
                  placeholder="10-digit mobile"
                  value={customerMobile}
                  onChange={(e) => setCustomerMobile(e.target.value)}
                />
              </div>
              <div className="field">
                <label className="field-label" htmlFor="cust-name" style={{ fontSize: '0.84rem' }}>
                  Customer Name
                </label>
                <input
                  id="cust-name"
                  type="text"
                  className="input"
                  style={{ minHeight: 40 }}
                  placeholder="Walk-in"
                  value={customerName}
                  onChange={(e) => setCustomerName(e.target.value)}
                />
              </div>
            </div>
          )}

          <div className="summary-row">
            <span style={{ color: 'var(--color-text-secondary)' }}>Taxable Subtotal</span>
            <strong>{formatINR(totals.subtotal)}</strong>
          </div>

          <div style={{ margin: '8px 0' }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 6 }}>
              <label className="field-label" htmlFor="discount-input">
                Whole-Bill Discount
              </label>
              <div style={{ display: 'flex', gap: 6 }}>
                <button
                  type="button"
                  className={`btn btn-sm ${discountType === 'amount' ? 'btn-primary' : 'btn-outline'}`}
                  onClick={() => setDiscountType('amount')}
                >
                  ₹ Off
                </button>
                <button
                  type="button"
                  className={`btn btn-sm ${discountType === 'percent' ? 'btn-primary' : 'btn-outline'}`}
                  onClick={() => setDiscountType('percent')}
                >
                  % Off
                </button>
              </div>
            </div>
            <input
              id="discount-input"
              type="number"
              min="0"
              step="any"
              className="input"
              style={{ minHeight: 40 }}
              placeholder={discountType === 'percent' ? 'e.g. 10 (%)' : 'e.g. 100 (₹)'}
              value={discountValue}
              onChange={(e) => setDiscountValue(e.target.value)}
            />
            {!isAdmin && totals.effectiveDiscountPercent > maxCashierDiscount + 0.01 && (
              <div className="badge badge-warning" style={{ marginTop: 6 }}>
                <ShieldIcon size={14} />
                <span>
                  {totals.effectiveDiscountPercent}% discount exceeds {maxCashierDiscount}% limit — Admin PIN/password needed on save
                </span>
              </div>
            )}
          </div>

          {totals.discount > 0 && (
            <div className="summary-row" style={{ color: 'var(--color-success)' }}>
              <span>Total Discount ({totals.effectiveDiscountPercent}%)</span>
              <strong>-{formatINR(totals.discount)}</strong>
            </div>
          )}

          <div className="summary-row">
            <span style={{ color: 'var(--color-text-secondary)' }}>CGST + SGST</span>
            <strong>
              {formatINR(totals.cgst)} + {formatINR(totals.sgst)}
            </strong>
          </div>

          <div className="grand-total-box">
            <span className="grand-total-label">Grand Total</span>
            <span className="grand-total-value">{formatINR(totals.total)}</span>
          </div>

          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
            <span className="field-label">Payment Mode</span>
            <button
              type="button"
              className="btn btn-sm btn-outline"
              onClick={() => {
                setSplitMode((s) => {
                  const next = !s;
                  if (next) {
                    setPaymentParts([
                      { mode: 'Cash', amount: String(Math.floor(totals.total / 2)) },
                      { mode: 'UPI', amount: String(round2(totals.total - Math.floor(totals.total / 2))) },
                    ]);
                  }
                  return next;
                });
              }}
            >
              {splitMode ? 'Single Payment' : 'Split Payment (Cash + UPI)'}
            </button>
          </div>

          {!splitMode ? (
            <>
              <div className="payment-pills">
                {['Cash', 'UPI', 'Card'].map((mode) => (
                  <button
                    key={mode}
                    type="button"
                    className={`payment-pill ${paymentMode === mode ? 'selected' : ''}`}
                    onClick={() => {
                      setPaymentMode(mode);
                      focusScanBox();
                    }}
                  >
                    <RupeeIcon size={16} />
                    <span>{mode}</span>
                  </button>
                ))}
              </div>

              {paymentMode === 'Cash' && (
                <div
                  style={{
                    background: 'var(--color-bg)',
                    padding: 12,
                    borderRadius: 'var(--radius-sm)',
                    marginBottom: 14,
                  }}
                >
                  <div className="field">
                    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                      <label className="field-label" htmlFor="cash-received">
                        Amount received (₹)
                      </label>
                      {amountReceived !== '' && (
                        <button
                          type="button"
                          className="btn btn-sm btn-ghost"
                          style={{ minHeight: 28, padding: '0 8px' }}
                          onClick={() => {
                            setAmountReceived('');
                            focusScanBox();
                          }}
                        >
                          Clear
                        </button>
                      )}
                    </div>
                    <input
                      id="cash-received"
                      type="number"
                      min="0"
                      step="any"
                      className="input"
                      placeholder="Enter cash given by customer"
                      value={amountReceived}
                      onChange={(e) => setAmountReceived(e.target.value)}
                    />
                    <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap', marginTop: 4 }}>
                      <button
                        type="button"
                        className="btn btn-sm btn-outline"
                        onClick={() => {
                          setAmountReceived(String(round2(totals.total)));
                          focusScanBox();
                        }}
                      >
                        Exact
                      </button>
                      {[100, 200, 500, 2000].map((note) => (
                        <button
                          key={note}
                          type="button"
                          className="btn btn-sm btn-outline"
                          onClick={() => {
                            const nextVal = round2(Number(amountReceived || 0) + note);
                            setAmountReceived(String(nextVal));
                            focusScanBox();
                          }}
                        >
                          +₹{note}
                        </button>
                      ))}
                    </div>
                  </div>
                  {amountReceived !== '' && (
                    <div className="cash-change-highlight">
                      <span
                        style={{
                          fontWeight: 700,
                          color:
                            cashReceivedNum + 0.01 < totals.total
                              ? 'var(--color-error)'
                              : 'var(--color-success)',
                        }}
                      >
                        {cashReceivedNum + 0.01 < totals.total
                          ? 'Short Amount'
                          : 'Change to return'}
                      </span>
                      <span
                        className="cash-change-amount"
                        style={{
                          color:
                            cashReceivedNum + 0.01 < totals.total
                              ? 'var(--color-error)'
                              : 'var(--color-success)',
                        }}
                      >
                        {cashReceivedNum + 0.01 < totals.total
                          ? formatINR(totals.total - cashReceivedNum)
                          : formatINR(changeToReturn)}
                      </span>
                    </div>
                  )}
                </div>
              )}
            </>
          ) : (
            <div
              style={{
                background: 'var(--color-bg)',
                padding: 12,
                borderRadius: 'var(--radius-sm)',
                margin: '10px 0 14px',
                display: 'flex',
                flexDirection: 'column',
                gap: 8,
              }}
            >
              {paymentParts.map((part, idx) => (
                <div key={idx} style={{ display: 'flex', gap: 8, alignItems: 'center' }}>
                  <select
                    className="select"
                    style={{ width: 110, minHeight: 40 }}
                    value={part.mode}
                    onChange={(e) =>
                      setPaymentParts((prev) =>
                        prev.map((p, i) => (i === idx ? { ...p, mode: e.target.value } : p))
                      )
                    }
                  >
                    <option value="Cash">Cash</option>
                    <option value="UPI">UPI</option>
                    <option value="Card">Card</option>
                  </select>
                  <input
                    type="number"
                    min="0"
                    step="any"
                    className="input"
                    style={{ minHeight: 40 }}
                    placeholder="Amount (₹)"
                    value={part.amount}
                    onChange={(e) =>
                      setPaymentParts((prev) =>
                        prev.map((p, i) => (i === idx ? { ...p, amount: e.target.value } : p))
                      )
                    }
                  />
                  {paymentParts.length > 2 && (
                    <button
                      type="button"
                      className="btn btn-sm btn-ghost"
                      onClick={() =>
                        setPaymentParts((prev) => prev.filter((_, i) => i !== idx))
                      }
                    >
                      <TrashIcon size={16} />
                    </button>
                  )}
                </div>
              ))}
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginTop: 4 }}>
                <button
                  type="button"
                  className="btn btn-sm btn-outline"
                  onClick={() =>
                    setPaymentParts((prev) => [...prev, { mode: 'Card', amount: '' }])
                  }
                >
                  <PlusIcon size={14} /> Add mode
                </button>
                <span
                  style={{
                    fontWeight: 700,
                    fontSize: '0.9rem',
                    color:
                      Math.abs(splitPaymentsSum - totals.total) <= 0.05
                        ? 'var(--color-success)'
                        : 'var(--color-error)',
                  }}
                >
                  Paid: {formatINR(splitPaymentsSum)} / {formatINR(totals.total)}
                </span>
              </div>
            </div>
          )}

          <button
            type="button"
            className="btn btn-primary btn-lg"
            style={{ width: '100%' }}
            disabled={saving || cart.length === 0}
            onClick={handleSaveAndPrint}
          >
            <PrinterIcon size={20} />
            <span>{saving ? 'Saving bill...' : 'Save and print bill (F9)'}</span>
          </button>
        </div>
      </div>

      {/* Quick Add (Manual item without barcode) */}
      {quickAddOpen && (
        <div className="modal-backdrop" role="dialog" aria-modal="true" aria-label="Quick add item">
          <div className="modal-card" style={{ maxWidth: 520 }}>
            <div className="modal-header">
              <h2 className="modal-title">Quick Add Item (No Barcode)</h2>
              <button
                type="button"
                className="btn btn-sm btn-outline"
                onClick={() => {
                  setQuickAddOpen(false);
                  requestAnimationFrame(() => scanRef.current?.focus());
                }}
              >
                Close
              </button>
            </div>
            <form onSubmit={handleQuickAddSubmit} style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
              <div className="field">
                <span className="field-label">Category</span>
                <div className="chip-group">
                  {categoryOptions.map((cat) => (
                    <button
                      key={cat}
                      type="button"
                      className={`chip ${quickCategory === cat ? 'selected' : ''}`}
                      onClick={() => setQuickCategory(cat)}
                    >
                      {cat}
                    </button>
                  ))}
                </div>
              </div>

              <div className="field">
                <label className="field-label" htmlFor="qa-name">
                  Item Name (optional)
                </label>
                <input
                  id="qa-name"
                  className="input"
                  placeholder={`${quickCategory} (No barcode)`}
                  value={quickName}
                  onChange={(e) => setQuickName(e.target.value)}
                />
              </div>

              <div className="form-grid">
                <div className="field">
                  <label className="field-label" htmlFor="qa-price">
                    Price (₹) *
                  </label>
                  <input
                    id="qa-price"
                    type="number"
                    min="1"
                    step="any"
                    className="input"
                    placeholder="e.g. 250"
                    value={quickPrice}
                    onChange={(e) => setQuickPrice(e.target.value)}
                    autoFocus
                    required
                  />
                </div>
                <div className="field">
                  <label className="field-label" htmlFor="qa-qty">
                    Qty
                  </label>
                  <input
                    id="qa-qty"
                    type="number"
                    min="1"
                    className="input"
                    value={quickQty}
                    onChange={(e) => setQuickQty(e.target.value)}
                    required
                  />
                </div>
              </div>

              <div className="modal-actions">
                <button
                  type="button"
                  className="btn btn-outline"
                  onClick={() => {
                    setQuickAddOpen(false);
                    requestAnimationFrame(() => scanRef.current?.focus());
                  }}
                >
                  Cancel
                </button>
                <button type="submit" className="btn btn-primary btn-lg">
                  <PlusIcon size={18} />
                  <span>Add to Bill</span>
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Phone Camera Barcode Scanner */}
      <CameraScannerModal
        open={cameraOpen}
        onScan={(code) => processScanCode(code, true, false)}
        onClose={() => {
          setCameraOpen(false);
          requestAnimationFrame(() => scanRef.current?.focus());
        }}
      />

      {/* Search by Name Modal */}
      {searchModalOpen && (
        <div className="modal-backdrop" role="dialog" aria-modal="true" aria-label="Search product by name">
          <div className="modal-card" style={{ maxWidth: 660 }}>
            <div className="modal-header">
              <h2 className="modal-title">Search Product by Name</h2>
              <button
                type="button"
                className="btn btn-sm btn-outline"
                onClick={() => {
                  setSearchModalOpen(false);
                  requestAnimationFrame(() => scanRef.current?.focus());
                }}
              >
                Close
              </button>
            </div>
            <input
              type="text"
              className="input"
              placeholder="Type shoe name, brand, category, or barcode..."
              value={searchTerm}
              onChange={(e) => setSearchTerm(e.target.value)}
              autoFocus
            />
            <div style={{ marginTop: 14, maxHeight: 360, overflowY: 'auto' }}>
              {filteredSearchProducts.length === 0 ? (
                <div className="empty-state" style={{ padding: 24 }}>
                  No matching products found.
                </div>
              ) : (
                <table className="table">
                  <thead>
                    <tr>
                      <th>Product</th>
                      <th>Price</th>
                      <th>Stock</th>
                      <th />
                    </tr>
                  </thead>
                  <tbody>
                    {filteredSearchProducts.map((p) => (
                      <tr key={p.id}>
                        <td>
                          <div style={{ fontWeight: 600 }}>{p.name}</div>
                          <div style={{ fontSize: '0.82rem', color: 'var(--color-text-secondary)' }}>
                            {p.category} • {p.barcode}
                          </div>
                        </td>
                        <td style={{ fontWeight: 700 }}>{formatINR(p.sellingPrice)}</td>
                        <td>
                          {p.stock <= 0 ? (
                            <span className="badge badge-error">Out of stock</span>
                          ) : p.stock <= p.lowStockLevel ? (
                            <span className="badge badge-warning">{p.stock} left</span>
                          ) : (
                            <span>{p.stock}</span>
                          )}
                        </td>
                        <td>
                          <button
                            type="button"
                            className="btn btn-sm btn-primary"
                            disabled={p.stock <= 0}
                            onClick={() => {
                              addProductToCart(p, pendingQty, true);
                              setPendingQty(1);
                              setSearchModalOpen(false);
                            }}
                          >
                            Add
                          </button>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              )}
            </div>
          </div>
        </div>
      )}

      {/* Held Bills Modal */}
      {heldModalOpen && (
        <div className="modal-backdrop" role="dialog" aria-modal="true" aria-label="Held bills">
          <div className="modal-card" style={{ maxWidth: 620 }}>
            <div className="modal-header">
              <h2 className="modal-title">Held Bills ({heldBills.length})</h2>
              <button
                type="button"
                className="btn btn-sm btn-outline"
                onClick={() => {
                  setHeldModalOpen(false);
                  requestAnimationFrame(() => scanRef.current?.focus());
                }}
              >
                Close
              </button>
            </div>
            {heldBills.length === 0 ? (
              <div className="empty-state" style={{ padding: 24 }}>
                No held bills right now. Use &ldquo;Hold bill&rdquo; when a customer steps away.
              </div>
            ) : (
              <div className="table-wrap">
                <table className="table">
                  <thead>
                    <tr>
                      <th>Time</th>
                      <th>Customer</th>
                      <th>Items</th>
                      <th>Action</th>
                    </tr>
                  </thead>
                  <tbody>
                    {heldBills.map((h) => (
                      <tr key={h.id}>
                        <td>{formatDateTime(h.createdAt)}</td>
                        <td>{h.customerName || h.customerMobile || 'Walk-in'}</td>
                        <td>{(h.items || []).reduce((s, it) => s + Number(it.qty || 0), 0)}</td>
                        <td>
                          <div style={{ display: 'flex', gap: 6 }}>
                            <button
                              type="button"
                              className="btn btn-sm btn-primary"
                              onClick={() => handleResumeHeldBill(h)}
                            >
                              Resume
                            </button>
                            <button
                              type="button"
                              className="btn btn-sm btn-ghost"
                              style={{ color: 'var(--color-error)' }}
                              onClick={() => deleteDoc(doc(db, 'heldBills', h.id))}
                            >
                              <TrashIcon size={16} />
                            </button>
                          </div>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        </div>
      )}

      {/* Admin Discount Approval Modal */}
      {approvalModalOpen && (
        <div className="modal-backdrop" role="dialog" aria-modal="true" aria-label="Admin discount approval">
          <div className="modal-card" style={{ maxWidth: 460 }}>
            <div className="modal-header">
              <h2 className="modal-title">Admin Approval Required</h2>
              <button
                type="button"
                className="btn btn-sm btn-outline"
                onClick={() => setApprovalModalOpen(false)}
              >
                Cancel
              </button>
            </div>
            <p style={{ marginTop: 0, color: 'var(--color-text-secondary)' }}>
              Total discount is <strong>{totals.effectiveDiscountPercent}%</strong>, which exceeds the
              cashier limit of <strong>{maxCashierDiscount}%</strong>.
            </p>
            {approvalError && (
              <div className="alert-banner alert-error" role="alert">
                <span>{approvalError}</span>
              </div>
            )}
            <div className="tab-bar" style={{ marginBottom: 12 }}>
              <button
                type="button"
                className={`tab-btn ${approvalMethod === 'pin' ? 'active' : ''}`}
                onClick={() => setApprovalMethod('pin')}
              >
                Owner PIN
              </button>
              <button
                type="button"
                className={`tab-btn ${approvalMethod === 'password' ? 'active' : ''}`}
                onClick={() => setApprovalMethod('password')}
              >
                Admin Password
              </button>
            </div>
            <form onSubmit={handleAdminApprovalSubmit} style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
              {approvalMethod === 'pin' ? (
                <div className="field">
                  <label className="field-label" htmlFor="appr-pin">
                    Owner Approval PIN
                  </label>
                  <input
                    id="appr-pin"
                    type="password"
                    className="input"
                    value={approvalPin}
                    onChange={(e) => setApprovalPin(e.target.value)}
                    autoFocus
                  />
                </div>
              ) : (
                <>
                  <div className="field">
                    <label className="field-label" htmlFor="appr-email">
                      Admin Email
                    </label>
                    <input
                      id="appr-email"
                      type="email"
                      className="input"
                      value={approvalEmail}
                      onChange={(e) => setApprovalEmail(e.target.value)}
                      autoFocus
                    />
                  </div>
                  <div className="field">
                    <label className="field-label" htmlFor="appr-pass">
                      Admin Password
                    </label>
                    <input
                      id="appr-pass"
                      type="password"
                      className="input"
                      value={approvalPassword}
                      onChange={(e) => setApprovalPassword(e.target.value)}
                    />
                  </div>
                </>
              )}
              <button type="submit" className="btn btn-primary btn-lg" disabled={saving}>
                {saving ? 'Verifying & Saving...' : 'Approve & Save Bill'}
              </button>
            </form>
          </div>
        </div>
      )}

      {/* Confirm Clear Cart */}
      <ConfirmModal
        open={cancelConfirmOpen}
        title="Clear current cart?"
        message="This will remove all items from the current cart. No bill will be saved and stock will not change."
        confirmLabel="Yes, clear cart"
        cancelLabel="Keep billing"
        onConfirm={() => {
          setCart([]);
          setUndoStack([]);
          setPendingQty(1);
          setDiscountValue('');
          setAmountReceived('');
          setCancelConfirmOpen(false);
          requestAnimationFrame(() => scanRef.current?.focus());
        }}
        onCancel={() => {
          setCancelConfirmOpen(false);
          requestAnimationFrame(() => scanRef.current?.focus());
        }}
      />

      {/* View Bill Modal (from 3-sec saved toast) */}
      {viewBillModal && (
        <div className="modal-backdrop" role="dialog" aria-modal="true" aria-label="View saved bill">
          <div className="modal-card" style={{ maxWidth: 480 }}>
            <div className="modal-header">
              <h2 className="modal-title">Bill #{viewBillModal.billNumber}</h2>
              <button
                type="button"
                className="btn btn-sm btn-outline"
                onClick={() => {
                  setViewBillModal(null);
                  requestAnimationFrame(() => scanRef.current?.focus());
                }}
              >
                Close
              </button>
            </div>

            <div style={{ maxHeight: 380, overflowY: 'auto', padding: 8, background: 'var(--color-bg)', borderRadius: 8 }}>
              <Receipt80mm bill={viewBillModal} settings={settings} />
            </div>

            <div className="modal-actions" style={{ justifyContent: 'space-between' }}>
              <button
                type="button"
                className="btn btn-outline"
                onClick={() => onPrintReceipt?.(viewBillModal)}
              >
                <PrinterIcon size={18} />
                <span>Reprint</span>
              </button>
              <button
                type="button"
                className="btn btn-primary"
                onClick={() => {
                  setViewBillModal(null);
                  requestAnimationFrame(() => scanRef.current?.focus());
                }}
              >
                Back to Billing
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Mobile Sticky Bottom Summary Bar (below 768px) */}
      <div className="mobile-billing-bar">
        <div className="mobile-billing-total">
          <span className="mobile-billing-total-label">Total</span>
          <span className="mobile-billing-total-val">{formatINR(totals.total)}</span>
        </div>
        <button
          type="button"
          className="btn btn-primary"
          disabled={saving || cart.length === 0}
          onClick={handleSaveAndPrint}
        >
          <PrinterIcon size={18} />
          <span>{saving ? 'Saving...' : 'Save and print bill'}</span>
        </button>
      </div>
    </div>
  );
}

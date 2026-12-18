import {
  addDoc,
  collection,
  doc,
  getDocs,
  limit,
  orderBy,
  query,
  runTransaction,
  serverTimestamp,
  setDoc,
  Timestamp,
  where,
  writeBatch,
} from 'firebase/firestore';
import { db } from '../firebase';
import { computeCartTotals, round2 } from '../utils/format';

const ALLOWED_PAYMENT_MODES = { cash: 'Cash', upi: 'UPI', card: 'Card' };
const ALLOWED_REFUND_MODES = { cash: 'Cash', upi: 'UPI', 'credit note': 'Credit note' };
const ALLOWED_RETURN_REASONS = ['Size issue', 'Defect', 'Changed mind', 'Other'];

const DEFAULT_CATEGORIES = [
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

const DEMO_PRODUCTS = [
  {
    name: 'StridePro Air Runner (Size 9, Navy)',
    category: 'Shoes',
    brand: 'StridePro',
    size: '9',
    color: 'Navy Blue',
    barcode: '8904100100011',
    costPrice: 1450,
    sellingPrice: 2499,
    gstPercent: 12,
    stock: 18,
    lowStockLevel: 5,
  },
  {
    name: 'Oxford Classic Formal Derby (Size 8, Black)',
    category: 'Shoes',
    brand: 'RegalWalk',
    size: '8',
    color: 'Black',
    barcode: '8904100100028',
    costPrice: 1800,
    sellingPrice: 2999,
    gstPercent: 12,
    stock: 12,
    lowStockLevel: 4,
  },
  {
    name: 'JuniorStar School Velcro Shoe (Size 4, Black)',
    category: 'Shoes',
    brand: 'JuniorStar',
    size: '4',
    color: 'Black',
    barcode: '8904100100035',
    costPrice: 480,
    sellingPrice: 899,
    gstPercent: 5,
    stock: 25,
    lowStockLevel: 6,
  },
  {
    name: 'AeroFlex Casual Sneaker (Size 10, White)',
    category: 'Shoes',
    brand: 'AeroFlex',
    size: '10',
    color: 'White',
    barcode: '8904100100042',
    costPrice: 1150,
    sellingPrice: 1999,
    gstPercent: 12,
    stock: 3,
    lowStockLevel: 5,
  },
  {
    name: 'BreezeWalk Comfort Leather Sandal (Size 8, Tan)',
    category: 'Sandals and Slippers',
    brand: 'BreezeWalk',
    size: '8',
    color: 'Tan',
    barcode: '8904100100059',
    costPrice: 620,
    sellingPrice: 1199,
    gstPercent: 12,
    stock: 15,
    lowStockLevel: 5,
  },
  {
    name: 'CloudStep Ortho Flip-Flop Slipper (Size 9, Grey)',
    category: 'Sandals and Slippers',
    brand: 'CloudStep',
    size: '9',
    color: 'Slate Grey',
    barcode: '8904100100066',
    costPrice: 240,
    sellingPrice: 499,
    gstPercent: 5,
    stock: 30,
    lowStockLevel: 8,
  },
  {
    name: 'HideCraft Reversible Formal Belt (36, Black/Brown)',
    category: 'Belts',
    brand: 'HideCraft',
    size: '36',
    color: 'Black/Brown',
    barcode: '8904100100073',
    costPrice: 390,
    sellingPrice: 799,
    gstPercent: 18,
    stock: 20,
    lowStockLevel: 5,
  },
  {
    name: 'UrbanPeak Cotton Baseball Cap (Free Size, Charcoal)',
    category: 'Caps',
    brand: 'UrbanPeak',
    size: 'Free',
    color: 'Charcoal',
    barcode: '8904100100080',
    costPrice: 180,
    sellingPrice: 399,
    gstPercent: 12,
    stock: 22,
    lowStockLevel: 6,
  },
  {
    name: 'StrideDry Ankle Sports Socks Pack of 3 (Free, White)',
    category: 'Socks',
    brand: 'StridePro',
    size: 'Free',
    color: 'White',
    barcode: '8904100100097',
    costPrice: 120,
    sellingPrice: 299,
    gstPercent: 5,
    stock: 40,
    lowStockLevel: 10,
  },
  {
    name: 'ShineMaster Wax Shoe Polish & Brush Kit (Black)',
    category: 'Shoe Care',
    brand: 'ShineMaster',
    size: '75g',
    color: 'Black',
    barcode: '8904100100103',
    costPrice: 95,
    sellingPrice: 199,
    gstPercent: 18,
    stock: 4,
    lowStockLevel: 6,
  },
  {
    name: 'FreshStep Memory Foam Comfort Insoles (Size 8-10)',
    category: 'Shoe Care',
    brand: 'FreshStep',
    size: '8-10',
    color: 'Blue',
    barcode: '8904100100110',
    costPrice: 150,
    sellingPrice: 349,
    gstPercent: 12,
    stock: 16,
    lowStockLevel: 5,
  },
  {
    name: 'NoirPulse Eau De Parfum 100ml',
    category: 'Perfumes and Deodorants',
    brand: 'NoirPulse',
    size: '100ml',
    color: 'Amber',
    barcode: '8904100100127',
    costPrice: 450,
    sellingPrice: 899,
    gstPercent: 18,
    stock: 14,
    lowStockLevel: 4,
  },
  {
    name: 'FreshMist Active Body Deodorant Spray 150ml',
    category: 'Perfumes and Deodorants',
    brand: 'FreshMist',
    size: '150ml',
    color: 'Blue',
    barcode: '8904100100134',
    costPrice: 130,
    sellingPrice: 275,
    gstPercent: 18,
    stock: 28,
    lowStockLevel: 8,
  },
  {
    name: 'HideCraft Bi-Fold Leather Wallet (Brown)',
    category: 'Wallets and Bags',
    brand: 'HideCraft',
    size: 'Standard',
    color: 'Brown',
    barcode: '8904100100141',
    costPrice: 420,
    sellingPrice: 899,
    gstPercent: 18,
    stock: 15,
    lowStockLevel: 4,
  },
  {
    name: 'SunShield Polarized Aviator Sunglasses (Gunmetal)',
    category: 'Other Accessories',
    brand: 'SunShield',
    size: 'Standard',
    color: 'Gunmetal',
    barcode: '8904100100158',
    costPrice: 320,
    sellingPrice: 699,
    gstPercent: 18,
    stock: 11,
    lowStockLevel: 4,
  },
];

const DEMO_CUSTOMERS = [
  { name: 'Rahul Sharma', mobile: '9876543210', totalSpent: 2499, billCount: 1 },
  { name: 'Priya Nair', mobile: '9845012345', totalSpent: 1998, billCount: 1 },
  { name: 'Karthik Reddy', mobile: '9900112233', totalSpent: 3298, billCount: 2 },
  { name: 'Ananya Verma', mobile: '9740055667', totalSpent: 899, billCount: 1 },
];

export async function hashPinSha256(pin) {
  const clean = String(pin || '').trim();
  if (!clean) return '';
  if (typeof window !== 'undefined' && window.crypto?.subtle) {
    const encoded = new TextEncoder().encode(clean);
    const digest = await window.crypto.subtle.digest('SHA-256', encoded);
    return Array.from(new Uint8Array(digest))
      .map((b) => b.toString(16).padStart(2, '0'))
      .join('');
  }
  return clean;
}

function toIstDateKey(ts) {
  if (!ts) return '';
  const date = typeof ts?.toDate === 'function' ? ts.toDate() : new Date(ts);
  if (Number.isNaN(date.getTime())) return '';
  return new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Asia/Kolkata',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).format(date);
}

function nowIstIso() {
  const now = new Date();
  const istMs = now.getTime() + 5.5 * 60 * 60 * 1000;
  return new Date(istMs).toISOString().replace('Z', '+05:30');
}

function buildAuditDoc(action, staff, details) {
  return {
    action,
    userId: staff.uid,
    userName: staff.name || staff.email || 'Staff',
    userRole: staff.role || 'cashier',
    details,
    createdAt: serverTimestamp(),
    createdAtIso: nowIstIso(),
  };
}

function normalizeFirebaseError(err, fallbackMsg) {
  const code = err?.code || '';
  if (code === 'permission-denied') {
    return new Error(
      'Permission denied by security rules. Make sure your staff account is active and authorized for this action.'
    );
  }
  if (code === 'unavailable' || code === 'deadline-exceeded') {
    return new Error(
      'Could not reach database (internet or connection issue). Please check Wi-Fi and try again.'
    );
  }
  if (code === 'aborted') {
    return new Error('Another bill updated stock at the same moment. Please click Save again.');
  }
  return err instanceof Error ? err : new Error(fallbackMsg || 'Operation failed.');
}

/**
 * Compute per-line GST/discount shares matching backend `_compute_bill_totals`.
 */
function enrichBillItemsWithTotals(resolvedItems, discountType, discountValue, pricesIncludeGst) {
  const totals = computeCartTotals(resolvedItems, discountType, discountValue, pricesIncludeGst);

  const afterLineDiscounts = round2(
    resolvedItems.reduce((s, it) => s + Number(it.lineAfterLineDiscount || 0), 0)
  );
  const billRatio =
    afterLineDiscounts > 0 ? (afterLineDiscounts - totals.billDiscount) / afterLineDiscounts : 1;

  let runningSubtotal = 0;
  let runningGst = 0;
  let runningTotal = 0;
  const slabsMap = new Map();

  const itemsWithTotals = resolvedItems.map((it) => {
    const lineNet = round2(Number(it.lineAfterLineDiscount || 0) * billRatio);
    const rate = Number(it.gstPercent || 0);
    let taxable = lineNet;
    let lineGst = 0;
    let lineFinal = lineNet;

    if (pricesIncludeGst) {
      taxable = rate > 0 ? round2(lineNet / (1 + rate / 100)) : lineNet;
      lineGst = round2(lineNet - taxable);
      lineFinal = lineNet;
    } else {
      taxable = lineNet;
      lineGst = round2((taxable * rate) / 100);
      lineFinal = round2(taxable + lineGst);
    }

    runningSubtotal = round2(runningSubtotal + taxable);
    runningGst = round2(runningGst + lineGst);
    runningTotal = round2(runningTotal + lineFinal);

    const prev = slabsMap.get(rate) || { rate, taxableAmount: 0, totalTax: 0 };
    prev.taxableAmount = round2(prev.taxableAmount + taxable);
    prev.totalTax = round2(prev.totalTax + lineGst);
    slabsMap.set(rate, prev);

    return {
      ...it,
      netPaidTotal: lineFinal,
      taxableAmount: taxable,
      gstAmount: lineGst,
      lineTotal: lineFinal,
    };
  });

  const taxSlabs = Array.from(slabsMap.values())
    .sort((a, b) => a.rate - b.rate)
    .map((s) => {
      const slabCgst = round2(s.totalTax / 2);
      return { ...s, cgst: slabCgst, sgst: round2(s.totalTax - slabCgst) };
    });

  const cgst = round2(runningGst / 2);
  const sgst = round2(runningGst - cgst);

  return {
    itemsWithTotals,
    totals: {
      ...totals,
      subtotal: runningSubtotal,
      gst: runningGst,
      cgst,
      sgst,
      total: runningTotal,
      taxSlabs,
    },
  };
}

/**
 * Spark-plan atomic bill creation using Firestore runTransaction.
 * Validates stock, decrements stock, increments billNumber counter, updates optional customer,
 * and writes bill + optional discount override audit log in one atomic commit.
 */
export async function createBillInFirestore({ payload, staff, approvalInfo = null }) {
  if (!staff?.uid) {
    throw new Error('Please sign in to save bills.');
  }

  const rawItems = Array.isArray(payload?.items) ? payload.items : [];
  if (rawItems.length === 0) {
    throw new Error('Cart is empty. Scan at least one item.');
  }

  const catalogRequests = new Map();
  const manualItems = [];

  for (const item of rawItems) {
    const qty = parseInt(item?.qty || 0, 10);
    if (!Number.isFinite(qty) || qty <= 0 || qty > 500) {
      throw new Error('Quantity must be between 1 and 500.');
    }
    const dType = item?.discountType === 'percent' ? 'percent' : 'amount';
    const dVal = Math.max(0, Number(item?.discountValue || 0));

    if (item?.noBarcode) {
      const mName = String(item?.name || 'Accessory Item').trim().slice(0, 120) || 'Accessory Item';
      const mPrice = round2(Number(item?.price ?? item?.sellingPrice ?? -1));
      if (!Number.isFinite(mPrice) || mPrice < 0) {
        throw new Error(`Invalid price for manual item "${mName}".`);
      }
      const mGst = round2(Math.min(100, Math.max(0, Number(item?.gstPercent ?? 0))));
      manualItems.push({
        productId: String(item?.productId || `manual-${Date.now()}`).slice(0, 80),
        name: mName,
        category: String(item?.category || 'Other Accessories').slice(0, 100),
        price: mPrice,
        sellingPrice: mPrice,
        gstPercent: mGst,
        qty,
        discountType: dType,
        discountValue: dVal,
      });
      continue;
    }

    const pid = String(item?.productId || '').trim();
    if (!pid) {
      throw new Error('Invalid product in cart. Please remove and scan again.');
    }
    if (catalogRequests.has(pid)) {
      catalogRequests.get(pid).qty += qty;
    } else {
      catalogRequests.set(pid, { productId: pid, qty, discountType: dType, discountValue: dVal });
    }
  }

  const discountType = payload?.discountType === 'percent' ? 'percent' : 'amount';
  const discountValue = Math.max(0, Number(payload?.discountValue || 0));

  const rawPayments = Array.isArray(payload?.payments) ? payload.payments : [];
  const normalizedPayments = [];
  for (const part of rawPayments) {
    const modeKey = String(part?.mode || '').trim().toLowerCase();
    const mode = ALLOWED_PAYMENT_MODES[modeKey];
    if (!mode) {
      throw new Error('Payment mode must be Cash, UPI, or Card.');
    }
    const pAmt = part?.amount !== undefined && part?.amount !== null && part?.amount !== ''
      ? round2(Number(part.amount))
      : null;
    if (pAmt !== null && pAmt <= 0) continue;
    const entry = { mode, amount: pAmt };
    if (part?.receivedAmount !== undefined && part?.receivedAmount !== null && part?.receivedAmount !== '') {
      entry.receivedAmount = round2(Number(part.receivedAmount));
    }
    normalizedPayments.push(entry);
  }
  if (normalizedPayments.length === 0) {
    throw new Error('Choose at least one payment mode with a positive amount.');
  }

  const cleanMobile = String(payload?.customer?.mobile || '').replace(/\D+/g, '');
  const custName = String(payload?.customer?.name || '').trim().slice(0, 120);
  if (cleanMobile && (cleanMobile.length < 10 || cleanMobile.length > 15)) {
    throw new Error('Customer mobile number must be 10–15 digits (or leave it blank).');
  }

  try {
    return await runTransaction(db, async (tx) => {
      const shopRef = doc(db, 'settings', 'shop');
      const counterRef = doc(db, 'counters', 'billNumber');
      const customerRef = cleanMobile ? doc(db, 'customers', cleanMobile) : null;
      const productIds = Array.from(catalogRequests.keys());
      const productRefs = productIds.map((pid) => doc(db, 'products', pid));

      // ALL reads first inside Firestore Web SDK transaction
      const [shopSnap, counterSnap, customerSnap, ...productSnaps] = await Promise.all([
        tx.get(shopRef),
        tx.get(counterRef),
        customerRef ? tx.get(customerRef) : Promise.resolve(null),
        ...productRefs.map((ref) => tx.get(ref)),
      ]);

      const sdata = shopSnap.exists() ? shopSnap.data() : {};
      const pricesIncludeGst = sdata.pricesIncludeGst !== false;
      const maxCashierDiscountPercent = Number(sdata.maxCashierDiscountPercent ?? 10) || 0;
      const billPrefix = String(sdata.billPrefix || 'INV-').slice(0, 15);

      const resolvedBeforeTotals = [];
      const stockUpdates = [];

      productIds.forEach((pid, idx) => {
        const psnap = productSnaps[idx];
        const reqItem = catalogRequests.get(pid);
        if (!psnap.exists()) {
          throw new Error('One of the scanned products no longer exists. Refresh products and try again.');
        }
        const pdata = psnap.data() || {};
        const name = String(pdata.name || 'Product');
        const currentStock = parseInt(pdata.stock ?? 0, 10);
        if (currentStock < reqItem.qty) {
          throw new Error(`Not enough stock for "${name}". Only ${currentStock} left.`);
        }

        const sellingPrice = round2(Number(pdata.sellingPrice || 0));
        const gstPercent = round2(Number(pdata.gstPercent || 0));
        const lineGross = round2(sellingPrice * reqItem.qty);
        const lineDisc =
          reqItem.discountType === 'percent'
            ? round2((lineGross * Math.min(reqItem.discountValue, 100)) / 100)
            : round2(Math.min(reqItem.discountValue, lineGross));
        const lineAfterDisc = round2(lineGross - lineDisc);

        resolvedBeforeTotals.push({
          productId: pid,
          name,
          barcode: String(pdata.barcode || ''),
          size: String(pdata.size || ''),
          color: String(pdata.color || ''),
          category: String(pdata.category || ''),
          qty: reqItem.qty,
          price: sellingPrice,
          sellingPrice,
          gstPercent,
          lineGross,
          lineSubtotal: lineGross,
          lineDiscountType: reqItem.discountType,
          lineDiscountValue: round2(reqItem.discountValue),
          lineDiscount: lineDisc,
          lineAfterLineDiscount: lineAfterDisc,
          noBarcode: false,
        });
        stockUpdates.push({ ref: productRefs[idx], newStock: currentStock - reqItem.qty });
      });

      for (const mitem of manualItems) {
        const mGross = round2(mitem.price * mitem.qty);
        const mDisc =
          mitem.discountType === 'percent'
            ? round2((mGross * Math.min(mitem.discountValue, 100)) / 100)
            : round2(Math.min(mitem.discountValue, mGross));
        const mAfter = round2(mGross - mDisc);
        resolvedBeforeTotals.push({
          productId: mitem.productId,
          name: mitem.name,
          barcode: '',
          size: '',
          color: '',
          category: mitem.category,
          qty: mitem.qty,
          price: mitem.price,
          sellingPrice: mitem.price,
          gstPercent: mitem.gstPercent,
          lineGross: mGross,
          lineSubtotal: mGross,
          lineDiscountType: mitem.discountType,
          lineDiscountValue: round2(mitem.discountValue),
          lineDiscount: mDisc,
          lineAfterLineDiscount: mAfter,
          noBarcode: true,
        });
      }

      const { itemsWithTotals, totals } = enrichBillItemsWithTotals(
        resolvedBeforeTotals,
        discountType,
        discountValue,
        pricesIncludeGst
      );

      if (
        staff.role !== 'admin' &&
        totals.effectiveDiscountPercent > maxCashierDiscountPercent + 0.01 &&
        !approvalInfo
      ) {
        throw new Error(
          `Discount (${totals.effectiveDiscountPercent.toFixed(1)}%) exceeds cashier limit (${maxCashierDiscountPercent}%). Owner PIN or password required.`
        );
      }

      if (normalizedPayments.length === 1 && normalizedPayments[0].amount === null) {
        normalizedPayments[0].amount = totals.total;
      }
      const cleanPayments = normalizedPayments.map((p) => ({
        ...p,
        amount: round2(p.amount ?? 0),
      }));
      const paymentsSum = round2(cleanPayments.reduce((s, p) => s + p.amount, 0));
      if (Math.abs(paymentsSum - totals.total) > 0.05) {
        throw new Error(
          `Payment parts (₹${paymentsSum.toFixed(2)}) must equal Grand Total (₹${totals.total.toFixed(2)}).`
        );
      }

      const cashParts = cleanPayments.filter((p) => p.mode === 'Cash');
      let paidCashReceived = null;
      let changeAmount = 0;
      if (cashParts.length > 0) {
        const cashPartTotal = round2(cashParts.reduce((s, p) => s + p.amount, 0));
        let recVal = cashParts[0].receivedAmount ?? null;
        if (
          recVal === null &&
          payload?.amountReceived !== undefined &&
          payload?.amountReceived !== null &&
          payload?.amountReceived !== ''
        ) {
          recVal = round2(Number(payload.amountReceived));
        }
        if (recVal !== null) {
          if (recVal + 0.01 < cashPartTotal) {
            throw new Error(
              `Cash received (₹${recVal.toFixed(2)}) is less than cash payment amount (₹${cashPartTotal.toFixed(2)}).`
            );
          }
          paidCashReceived = recVal;
          changeAmount = round2(Math.max(recVal - cashPartTotal, 0));
        }
      }

      const lastSeq = counterSnap.exists() ? parseInt(counterSnap.data()?.current || 0, 10) : 0;
      const nextSeq = lastSeq + 1;
      const billNumber = `${billPrefix}${String(nextSeq).padStart(6, '0')}`;

      // Strip helper `sellingPrice` key from stored bill item if redundant, keeping exact schema
      const storedItems = itemsWithTotals.map(({ sellingPrice: _sp, ...rest }) => rest);

      for (const upd of stockUpdates) {
        tx.update(upd.ref, {
          stock: upd.newStock,
          updatedAt: serverTimestamp(),
        });
      }

      tx.set(
        counterRef,
        {
          current: nextSeq,
          updatedAt: serverTimestamp(),
        },
        { merge: true }
      );

      let finalCustName = custName;
      if (customerRef) {
        const existingCust = customerSnap?.exists() ? customerSnap.data() : {};
        if (!finalCustName) {
          finalCustName = String(existingCust.name || 'Walk-in Customer');
        }
        const prevSpent = Number(existingCust.totalSpent || 0);
        const prevCount = parseInt(existingCust.billCount || 0, 10);
        const custPayload = {
          mobile: cleanMobile,
          name: finalCustName,
          totalSpent: round2(prevSpent + totals.total),
          billCount: prevCount + 1,
          lastVisitAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        };
        if (!customerSnap?.exists()) {
          custPayload.createdAt = serverTimestamp();
        }
        tx.set(customerRef, custPayload, { merge: true });
      }

      const createdAtIso = nowIstIso();
      const billRef = doc(collection(db, 'bills'));
      const billPayload = {
        billNumber,
        billSeq: nextSeq,
        status: 'Paid',
        items: storedItems,
        grossAmount: totals.grossAmount,
        subtotal: totals.subtotal,
        gst: totals.gst,
        cgst: totals.cgst,
        sgst: totals.sgst,
        taxSlabs: totals.taxSlabs,
        pricesIncludeGst,
        discount: totals.discount,
        discountType,
        discountValue: round2(discountValue),
        discountDetails: {
          billDiscountType: discountType,
          billDiscountValue: round2(discountValue),
          billDiscountAmount: totals.billDiscount,
          lineDiscountAmount: totals.lineDiscountTotal,
          totalDiscount: totals.discount,
          effectiveDiscountPercent: totals.effectiveDiscountPercent,
          approvedBy: approvalInfo?.approverName || null,
        },
        total: totals.total,
        payments: cleanPayments,
        paymentMode: cleanPayments.map((p) => p.mode).join(' + '),
        amountReceived: paidCashReceived !== null ? paidCashReceived : totals.total,
        changeAmount,
        customerId: cleanMobile || null,
        customerName: finalCustName || '',
        customerMobile: cleanMobile || '',
        cashierId: staff.uid,
        cashierName: staff.name || staff.email || 'Staff',
        createdAt: serverTimestamp(),
        createdAtIso,
      };
      tx.set(billRef, billPayload);

      if (approvalInfo) {
        const auditRef = doc(collection(db, 'auditLogs'));
        tx.set(
          auditRef,
          buildAuditDoc('DISCOUNT_OVERRIDE', staff, {
            billId: billRef.id,
            billNumber,
            effectiveDiscountPercent: totals.effectiveDiscountPercent,
            discountAmount: totals.discount,
            approvedBy: approvalInfo.approverName || 'Owner',
          })
        );
      }

      return {
        id: billRef.id,
        ...billPayload,
        createdAt: createdAtIso,
      };
    });
  } catch (err) {
    throw normalizeFirebaseError(err, 'Could not save the bill.');
  }
}

/**
 * Admin or Manager: cancel a saved bill in an atomic transaction, restore unreturned stock, and log audit.
 */
export async function cancelBillInFirestore({ billId, reason, staff }) {
  if (!['admin', 'manager'].includes(staff?.role)) {
    throw new Error('Only Owners or Managers can cancel bills.');
  }
  const cleanId = String(billId || '').trim();
  const cleanReason = String(reason || '').trim();
  if (!cleanId) throw new Error('billId is required.');
  if (cleanReason.length < 3) {
    throw new Error('Please enter a reason (at least 3 characters) to cancel this bill.');
  }

  try {
    const returnsSnap = await getDocs(
      query(collection(db, 'returns'), where('billId', '==', cleanId))
    );
    const returnedByPid = {};
    returnsSnap.forEach((docSnap) => {
      const rdata = docSnap.data() || {};
      for (const ritem of rdata.items || []) {
        const pid = String(ritem.productId || '');
        if (pid) {
          returnedByPid[pid] = (returnedByPid[pid] || 0) + parseInt(ritem.qty || 0, 10);
        }
      }
    });

    return await runTransaction(db, async (tx) => {
      const billRef = doc(db, 'bills', cleanId);
      const billSnap = await tx.get(billRef);
      if (!billSnap.exists()) {
        throw new Error('Bill not found.');
      }
      const bdata = billSnap.data() || {};
      if (bdata.status === 'Cancelled') {
        throw new Error('This bill is already cancelled.');
      }

      const items = Array.isArray(bdata.items) ? bdata.items : [];
      const catalogPids = Array.from(
        new Set(
          items
            .filter((it) => it?.productId && !it?.noBarcode && !String(it.productId).startsWith('manual-'))
            .map((it) => String(it.productId))
        )
      );
      const productRefs = catalogPids.map((pid) => doc(db, 'products', pid));
      const custRef = bdata.customerId ? doc(db, 'customers', String(bdata.customerId)) : null;

      const [custSnap, ...productSnaps] = await Promise.all([
        custRef ? tx.get(custRef) : Promise.resolve(null),
        ...productRefs.map((ref) => tx.get(ref)),
      ]);

      const snapMap = new Map();
      catalogPids.forEach((pid, idx) => snapMap.set(pid, { ref: productRefs[idx], snap: productSnaps[idx] }));

      for (const it of items) {
        const pid = String(it?.productId || '');
        const entry = snapMap.get(pid);
        if (!entry || !entry.snap.exists()) continue;
        const origQty = parseInt(it.qty || 0, 10);
        const alreadyRet = returnedByPid[pid] || 0;
        const restoreQty = Math.max(0, origQty - alreadyRet);
        if (restoreQty > 0) {
          const currStock = parseInt(entry.snap.data()?.stock || 0, 10);
          tx.update(entry.ref, {
            stock: currStock + restoreQty,
            updatedAt: serverTimestamp(),
          });
        }
      }

      if (custRef && custSnap?.exists()) {
        const prevSpent = Number(custSnap.data()?.totalSpent || 0);
        const nextSpent = Math.max(0, round2(prevSpent - Number(bdata.total || 0)));
        tx.update(custRef, {
          totalSpent: nextSpent,
          updatedAt: serverTimestamp(),
        });
      }

      const cancelledAtIso = nowIstIso();
      tx.update(billRef, {
        status: 'Cancelled',
        cancelledBy: staff.uid,
        cancelledByName: staff.name || staff.email || 'Owner',
        cancelReason: cleanReason,
        cancelledAt: serverTimestamp(),
        cancelledAtIso,
        updatedAt: serverTimestamp(),
      });

      const auditRef = doc(collection(db, 'auditLogs'));
      tx.set(
        auditRef,
        buildAuditDoc('BILL_CANCEL', staff, {
          billId: cleanId,
          billNumber: bdata.billNumber || '',
          reason: cleanReason,
          total: Number(bdata.total || 0),
        })
      );

      return { id: cleanId, billNumber: bdata.billNumber || '', status: 'Cancelled' };
    });
  } catch (err) {
    throw normalizeFirebaseError(err, 'Could not cancel bill.');
  }
}

/**
 * Staff (Admin & Cashier): process an item return atomically, prevent over-return,
 * restore stock on catalog products, increment returnNumber, and log audit.
 */
export async function processReturnInFirestore({ billId, items, reason, refundMode, notes = '', staff }) {
  if (!staff?.uid) throw new Error('Please sign in to process returns.');
  const cleanBillId = String(billId || '').trim();
  const cleanReason = String(reason || '').trim();
  const modeKey = String(refundMode || 'Cash').trim().toLowerCase();
  const normalizedRefundMode = ALLOWED_REFUND_MODES[modeKey];
  const cleanNotes = String(notes || '').trim().slice(0, 500);

  if (!cleanBillId) throw new Error('Please select a bill first.');
  if (!Array.isArray(items) || items.length === 0) {
    throw new Error('Select at least one item to return.');
  }
  if (!ALLOWED_RETURN_REASONS.includes(cleanReason)) {
    throw new Error('Select a valid return reason.');
  }
  if (!normalizedRefundMode) {
    throw new Error('Refund mode must be Cash, UPI, or Credit note.');
  }

  const reqQtyByPid = new Map();
  for (const entry of items) {
    const pid = String(entry?.productId || '').trim();
    const qty = parseInt(entry?.qty || 0, 10);
    if (pid && qty > 0) {
      reqQtyByPid.set(pid, (reqQtyByPid.get(pid) || 0) + qty);
    }
  }
  if (reqQtyByPid.size === 0) {
    throw new Error('Return quantity must be at least 1.');
  }

  try {
    const existingReturnsSnap = await getDocs(
      query(collection(db, 'returns'), where('billId', '==', cleanBillId))
    );
    const alreadyReturned = new Map();
    existingReturnsSnap.forEach((docSnap) => {
      const rdata = docSnap.data() || {};
      for (const rit of rdata.items || []) {
        const rpid = String(rit.productId || '');
        if (rpid) {
          alreadyReturned.set(rpid, (alreadyReturned.get(rpid) || 0) + parseInt(rit.qty || 0, 10));
        }
      }
    });

    return await runTransaction(db, async (tx) => {
      const billRef = doc(db, 'bills', cleanBillId);
      const counterRef = doc(db, 'counters', 'returnNumber');
      const pidList = Array.from(reqQtyByPid.keys());
      const productRefs = pidList.map((pid) => doc(db, 'products', pid));

      const [billSnap, counterSnap, ...productSnaps] = await Promise.all([
        tx.get(billRef),
        tx.get(counterRef),
        ...productRefs.map((ref) => tx.get(ref)),
      ]);

      if (!billSnap.exists()) {
        throw new Error('Original bill not found.');
      }
      const bdata = billSnap.data() || {};
      if (bdata.status === 'Cancelled') {
        throw new Error('Cannot process a return for a cancelled bill.');
      }

      const billItemsMap = new Map(
        (bdata.items || []).map((it) => [String(it.productId || ''), it])
      );
      const returnedItems = [];
      let refundAmount = 0;

      const stockRestores = [];

      pidList.forEach((pid, idx) => {
        const reqQty = reqQtyByPid.get(pid);
        const origItem = billItemsMap.get(pid);
        if (!origItem) {
          throw new Error('Selected item was not part of this bill.');
        }
        const soldQty = parseInt(origItem.qty || 0, 10);
        const prevRet = alreadyReturned.get(pid) || 0;
        const remaining = soldQty - prevRet;
        if (remaining <= 0) {
          throw new Error(`${origItem.name} has already been fully returned.`);
        }
        if (reqQty > remaining) {
          throw new Error(
            `Cannot return ${reqQty} of ${origItem.name} (only ${remaining} remaining).`
          );
        }

        const paidTotalForLine = Number(
          origItem.netPaidTotal ?? origItem.lineTotal ?? origItem.lineSubtotal ?? 0
        );
        const unitRefund = soldQty > 0 ? round2(paidTotalForLine / soldQty) : 0;
        const lineRefund = round2(unitRefund * reqQty);
        refundAmount = round2(refundAmount + lineRefund);

        returnedItems.push({
          productId: pid,
          name: String(origItem.name || 'Product'),
          barcode: String(origItem.barcode || ''),
          size: String(origItem.size || ''),
          qty: reqQty,
          unitPrice: unitRefund,
          refundLineTotal: lineRefund,
        });

        const psnap = productSnaps[idx];
        if (!origItem.noBarcode && psnap.exists()) {
          const currStock = parseInt(psnap.data()?.stock || 0, 10);
          stockRestores.push({ ref: productRefs[idx], newStock: currStock + reqQty });
        }
      });

      for (const st of stockRestores) {
        tx.update(st.ref, {
          stock: st.newStock,
          updatedAt: serverTimestamp(),
        });
      }

      const lastSeq = counterSnap.exists() ? parseInt(counterSnap.data()?.current || 0, 10) : 0;
      const nextSeq = lastSeq + 1;
      const returnNumber = `RET-${String(nextSeq).padStart(6, '0')}`;

      tx.set(
        counterRef,
        {
          current: nextSeq,
          updatedAt: serverTimestamp(),
        },
        { merge: true }
      );

      const createdAtIso = nowIstIso();
      const returnRef = doc(collection(db, 'returns'));
      const retPayload = {
        returnNumber,
        billId: cleanBillId,
        billNumber: bdata.billNumber || '',
        items: returnedItems,
        reason: cleanReason,
        notes: cleanNotes,
        refundMode: normalizedRefundMode,
        refundAmount,
        customerId: bdata.customerId || null,
        customerName: bdata.customerName || '',
        customerMobile: bdata.customerMobile || '',
        createdBy: staff.uid,
        createdByName: staff.name || staff.email || 'Staff',
        createdAt: serverTimestamp(),
        createdAtIso,
      };
      tx.set(returnRef, retPayload);

      const auditRef = doc(collection(db, 'auditLogs'));
      tx.set(
        auditRef,
        buildAuditDoc('RETURN_PROCESSED', staff, {
          returnId: returnRef.id,
          returnNumber,
          billId: cleanBillId,
          billNumber: bdata.billNumber || '',
          reason: cleanReason,
          refundMode: normalizedRefundMode,
          refundAmount,
        })
      );

      return {
        id: returnRef.id,
        ...retPayload,
        createdAt: createdAtIso,
      };
    });
  } catch (err) {
    throw normalizeFirebaseError(err, 'Could not process return.');
  }
}

/**
 * Admin-only: record Stock In (purchase entry) or Stock Adjustment atomically with audit trail.
 */
export async function recordStockInFirestore({
  productId,
  type = 'in',
  quantity,
  costPrice = null,
  supplier = '',
  reason = '',
  entryDate = '',
  staff,
}) {
  if (!['admin', 'manager'].includes(staff?.role)) {
    throw new Error('Only Owners or Managers can modify inventory stock.');
  }
  const pid = String(productId || '').trim();
  const entryType = String(type || 'in').trim().toLowerCase();
  const qty = parseInt(quantity ?? 0, 10);
  const cleanSupplier = String(supplier || '').trim().slice(0, 150);
  const cleanReason = String(reason || '').trim().slice(0, 300);
  const cleanDate = String(entryDate || '').trim() || toIstDateKey(new Date());

  if (!pid) throw new Error('Select a product first.');
  if (entryType !== 'in' && entryType !== 'adjustment') {
    throw new Error("Entry type must be 'in' or 'adjustment'.");
  }
  if (!Number.isFinite(qty)) throw new Error('Quantity must be a whole number.');
  if (entryType === 'in' && qty <= 0) {
    throw new Error('Stock-in quantity must be positive.');
  }
  if (entryType === 'adjustment') {
    if (qty === 0) throw new Error('Adjustment quantity cannot be zero.');
    if (!cleanReason) {
      throw new Error('Please enter a reason for the stock adjustment (e.g., Damaged, Lost, Count fix).');
    }
  }

  const parsedCost =
    costPrice !== null && costPrice !== undefined && costPrice !== ''
      ? round2(Math.max(0, Number(costPrice)))
      : null;

  try {
    return await runTransaction(db, async (tx) => {
      const prodRef = doc(db, 'products', pid);
      const psnap = await tx.get(prodRef);
      if (!psnap.exists()) throw new Error('Product not found.');

      const pdata = psnap.data() || {};
      const prevStock = parseInt(pdata.stock || 0, 10);
      const newStock = prevStock + qty;
      if (newStock < 0) {
        throw new Error(`Stock cannot go below zero (current stock is ${prevStock}).`);
      }

      const prodUpdate = {
        stock: newStock,
        updatedAt: serverTimestamp(),
      };
      if (entryType === 'in' && parsedCost !== null && parsedCost > 0) {
        prodUpdate.costPrice = parsedCost;
      }
      tx.update(prodRef, prodUpdate);

      const createdAtIso = nowIstIso();
      const entryRef = doc(collection(db, 'stockEntries'));
      const entryPayload = {
        productId: pid,
        productName: String(pdata.name || ''),
        barcode: String(pdata.barcode || ''),
        quantity: qty,
        previousStock: prevStock,
        newStock,
        costPrice: parsedCost !== null ? parsedCost : Number(pdata.costPrice || 0),
        supplier: cleanSupplier,
        type: entryType,
        reason: cleanReason || (entryType === 'in' ? 'Purchase stock in' : ''),
        entryDate: cleanDate,
        createdBy: staff.uid,
        createdByName: staff.name || staff.email || 'Owner',
        createdAt: serverTimestamp(),
        createdAtIso,
      };
      tx.set(entryRef, entryPayload);

      const auditRef = doc(collection(db, 'auditLogs'));
      tx.set(
        auditRef,
        buildAuditDoc(entryType === 'in' ? 'STOCK_IN' : 'STOCK_ADJUSTMENT', staff, {
          productId: pid,
          productName: String(pdata.name || ''),
          quantity: qty,
          previousStock: prevStock,
          newStock,
          supplier: cleanSupplier,
          reason: cleanReason,
        })
      );

      return {
        id: entryRef.id,
        ...entryPayload,
        createdAt: createdAtIso,
      };
    });
  } catch (err) {
    throw normalizeFirebaseError(err, 'Could not save stock entry.');
  }
}

/**
 * Generate a unique Code128 numeric barcode checked against Firestore products.
 */
export async function generateUniqueBarcodeInFirestore() {
  for (let attempt = 0; attempt < 15; attempt += 1) {
    let digits = '';
    for (let i = 0; i < 10; i += 1) {
      digits += String(Math.floor(Math.random() * 10));
    }
    const candidate = `890${digits}`;
    const snap = await getDocs(
      query(collection(db, 'products'), where('barcode', '==', candidate), limit(1))
    );
    if (snap.empty) {
      return candidate;
    }
  }
  return `890${String(Date.now()).slice(-10)}`;
}

/**
 * Compute daily closing summary (IST YYYY-MM-DD) directly from Firestore collections.
 */
export async function computeDaySummaryFromFirestore(dateStr) {
  const targetDate = String(dateStr || '').trim() || toIstDateKey(new Date());

  const [billsSnap, returnsSnap] = await Promise.all([
    getDocs(query(collection(db, 'bills'), orderBy('createdAt', 'desc'), limit(2000))),
    getDocs(query(collection(db, 'returns'), orderBy('createdAt', 'desc'), limit(1000))),
  ]);

  let paidBills = 0;
  let cancelledBills = 0;
  let cancelledTotal = 0;
  let totalSales = 0;
  let discountsGiven = 0;
  let cgstTotal = 0;
  let sgstTotal = 0;
  const paymentBreakdown = { Cash: 0, UPI: 0, Card: 0 };
  const staffMap = new Map();

  billsSnap.forEach((docSnap) => {
    const b = docSnap.data() || {};
    const dKey = toIstDateKey(b.createdAt || b.createdAtIso);
    if (dKey !== targetDate) return;

    const total = Number(b.total || 0);
    if (b.status === 'Cancelled') {
      cancelledBills += 1;
      cancelledTotal = round2(cancelledTotal + total);
      return;
    }

    paidBills += 1;
    totalSales = round2(totalSales + total);
    discountsGiven = round2(discountsGiven + Number(b.discount || 0));
    const gstVal = Number(b.gst || 0);
    const cgstVal = Number(b.cgst ?? round2(gstVal / 2));
    const sgstVal = Number(b.sgst ?? round2(gstVal - cgstVal));
    cgstTotal = round2(cgstTotal + cgstVal);
    sgstTotal = round2(sgstTotal + sgstVal);

    const cid = String(b.cashierId || b.cashierName || 'unknown');
    const cname = String(b.cashierName || 'Staff');
    const sEntry = staffMap.get(cid) || { cashierId: cid, name: cname, bills: 0, sales: 0 };
    sEntry.bills += 1;
    sEntry.sales = round2(sEntry.sales + total);
    staffMap.set(cid, sEntry);

    if (Array.isArray(b.payments) && b.payments.length > 0) {
      for (const p of b.payments) {
        const m = String(p.mode || 'Cash');
        if (m in paymentBreakdown) {
          paymentBreakdown[m] = round2(paymentBreakdown[m] + Number(p.amount || 0));
        }
      }
    } else {
      const m = String(b.paymentMode || 'Cash');
      if (m in paymentBreakdown) {
        paymentBreakdown[m] = round2(paymentBreakdown[m] + total);
      }
    }
  });

  let returnsCount = 0;
  let returnsTotal = 0;
  const refundBreakdown = { Cash: 0, UPI: 0, 'Credit note': 0 };

  returnsSnap.forEach((docSnap) => {
    const r = docSnap.data() || {};
    const dKey = toIstDateKey(r.createdAt || r.createdAtIso);
    if (dKey !== targetDate) return;

    const amt = Number(r.refundAmount || 0);
    returnsCount += 1;
    returnsTotal = round2(returnsTotal + amt);
    const rmode = String(r.refundMode || 'Cash');
    if (rmode in refundBreakdown) {
      refundBreakdown[rmode] = round2(refundBreakdown[rmode] + amt);
    }
  });

  return {
    date: targetDate,
    paidBills,
    cancelledBills,
    cancelledTotal,
    totalSales,
    discountsGiven,
    cgst: cgstTotal,
    sgst: sgstTotal,
    paymentBreakdown,
    salesByStaff: Array.from(staffMap.values()).sort((a, b) => b.sales - a.sales),
    returnsCount,
    returnsTotal,
    refundBreakdown,
    netSales: round2(totalSales - returnsTotal),
  };
}

/**
 * Compute full dashboard sales report directly from Firestore queries.
 */
export async function computeSalesReportFromFirestore({ startDate = '', endDate = '', productsHint = null } = {}) {
  const todayKey = toIstDateKey(new Date());
  const monthPrefix = todayKey.slice(0, 7); // YYYY-MM

  const dailyTotals = {};
  const todayBase = new Date(`${todayKey}T00:00:00+05:30`);
  for (let offset = 13; offset >= 0; offset -= 1) {
    const dt = new Date(todayBase.getTime() - offset * 86400000);
    const k = toIstDateKey(dt);
    dailyTotals[k] = 0;
  }

  const [billsSnap, returnsSnap, productsSnap] = await Promise.all([
    getDocs(query(collection(db, 'bills'), orderBy('createdAt', 'desc'), limit(2000))),
    getDocs(query(collection(db, 'returns'), orderBy('createdAt', 'desc'), limit(1000))),
    productsHint ? Promise.resolve(null) : getDocs(collection(db, 'products')),
  ]);

  let todaySales = 0;
  let todayBills = 0;
  let monthSales = 0;
  let monthBills = 0;
  let filteredSales = 0;
  let filteredBills = 0;
  let cancelledInRange = 0;

  const paymentBreakdown = { Cash: 0, UPI: 0, Card: 0 };
  const productStats = new Map();
  const categoryStats = new Map();
  const cashierStats = new Map();

  billsSnap.forEach((docSnap) => {
    const bill = docSnap.data() || {};
    const dKey = toIstDateKey(bill.createdAt || bill.createdAtIso);
    const total = Number(bill.total || 0);
    const isCancelled = bill.status === 'Cancelled';

    let inRange = true;
    if (dKey) {
      if (startDate && dKey < startDate) inRange = false;
      if (endDate && dKey > endDate) inRange = false;
    } else if (startDate || endDate) {
      inRange = false;
    }

    if (isCancelled) {
      if (inRange) cancelledInRange += 1;
      return;
    }

    if (dKey) {
      if (dKey === todayKey) {
        todaySales = round2(todaySales + total);
        todayBills += 1;
      }
      if (dKey.startsWith(monthPrefix)) {
        monthSales = round2(monthSales + total);
        monthBills += 1;
      }
      if (dKey in dailyTotals) {
        dailyTotals[dKey] = round2(dailyTotals[dKey] + total);
      }
    }

    if (inRange) {
      filteredSales = round2(filteredSales + total);
      filteredBills += 1;

      if (Array.isArray(bill.payments) && bill.payments.length > 0) {
        for (const p of bill.payments) {
          const pm = String(p.mode || 'Cash');
          if (pm in paymentBreakdown) {
            paymentBreakdown[pm] = round2(paymentBreakdown[pm] + Number(p.amount || 0));
          }
        }
      } else {
        const mode = String(bill.paymentMode || 'Cash');
        if (mode in paymentBreakdown) {
          paymentBreakdown[mode] = round2(paymentBreakdown[mode] + total);
        }
      }

      const cid = String(bill.cashierId || 'unknown');
      const cname = String(bill.cashierName || 'Staff');
      const cEntry = cashierStats.get(cid) || { cashierId: cid, name: cname, bills: 0, sales: 0 };
      cEntry.bills += 1;
      cEntry.sales = round2(cEntry.sales + total);
      cashierStats.set(cid, cEntry);

      for (const item of bill.items || []) {
        const pid = String(item.productId || item.name || 'unknown');
        const qty = parseInt(item.qty || 0, 10);
        const cat = String(item.category || 'Other');
        const lineRev = Number(item.netPaidTotal ?? item.lineTotal ?? item.lineSubtotal ?? 0);

        const pEntry = productStats.get(pid) || {
          productId: pid,
          name: String(item.name || 'Product'),
          category: cat,
          qtySold: 0,
          revenue: 0,
        };
        pEntry.qtySold += qty;
        pEntry.revenue = round2(pEntry.revenue + lineRev);
        productStats.set(pid, pEntry);

        const catEntry = categoryStats.get(cat) || { category: cat, qtySold: 0, revenue: 0 };
        catEntry.qtySold += qty;
        catEntry.revenue = round2(catEntry.revenue + lineRev);
        categoryStats.set(cat, catEntry);
      }
    }
  });

  let returnsTotal = 0;
  returnsSnap.forEach((docSnap) => {
    const r = docSnap.data() || {};
    const dKey = toIstDateKey(r.createdAt || r.createdAtIso);
    let inRange = true;
    if (dKey) {
      if (startDate && dKey < startDate) inRange = false;
      if (endDate && dKey > endDate) inRange = false;
    } else if (startDate || endDate) {
      inRange = false;
    }
    if (inRange) {
      returnsTotal = round2(returnsTotal + Number(r.refundAmount || 0));
    }
  });

  const productList = productsHint
    ? productsHint
    : productsSnap.docs.map((d) => ({ id: d.id, ...d.data() }));

  const lowStockItems = [];
  const allProductsSales = [];
  let totalProducts = 0;
  let totalStockUnits = 0;

  for (const pdata of productList) {
    totalProducts += 1;
    const stock = parseInt(pdata.stock || 0, 10);
    const lowLevel = parseInt(pdata.lowStockLevel || 5, 10);
    totalStockUnits += stock;
    const soldInfo = productStats.get(pdata.id) || {};
    allProductsSales.push({
      productId: pdata.id,
      name: String(pdata.name || ''),
      category: String(pdata.category || ''),
      stock,
      qtySold: parseInt(soldInfo.qtySold || 0, 10),
      revenue: Number(soldInfo.revenue || 0),
    });
    if (stock <= lowLevel) {
      lowStockItems.push({
        id: pdata.id,
        name: String(pdata.name || ''),
        category: String(pdata.category || ''),
        size: String(pdata.size || ''),
        barcode: String(pdata.barcode || ''),
        stock,
        lowStockLevel: lowLevel,
      });
    }
  }

  lowStockItems.sort((a, b) => a.stock - b.stock);

  const topProducts = Array.from(productStats.values())
    .sort((a, b) => b.qtySold - a.qtySold || b.revenue - a.revenue)
    .slice(0, 10);

  const slowestProducts = allProductsSales
    .sort((a, b) => a.qtySold - b.qtySold || a.revenue - b.revenue)
    .slice(0, 10);

  const salesByCategory = Array.from(categoryStats.values()).sort((a, b) => b.revenue - a.revenue);
  const salesByCashier = Array.from(cashierStats.values()).sort((a, b) => b.sales - a.sales);
  const dailySeries = Object.entries(dailyTotals).map(([date, sales]) => ({
    date,
    label: date.slice(5),
    sales: round2(sales),
  }));

  return {
    todaySales,
    todayBills,
    monthSales,
    monthBills,
    filteredSales,
    filteredBills,
    returnsTotal,
    netFilteredSales: round2(filteredSales - returnsTotal),
    cancelledBills: cancelledInRange,
    paymentBreakdown,
    topProducts,
    slowestProducts,
    salesByCategory,
    salesByCashier,
    lowStockItems,
    totalProducts,
    totalStockUnits,
    dailySeries,
  };
}

/**
 * Admin-only: bulk import CSV products into Firestore with unique barcodes.
 */
export async function bulkImportProductsInFirestore({ rows, staff }) {
  if (!['admin', 'manager'].includes(staff?.role)) {
    throw new Error('Only Owners or Managers can import products.');
  }
  if (!Array.isArray(rows) || rows.length === 0) {
    throw new Error('No valid product rows provided.');
  }

  const existingSnap = await getDocs(collection(db, 'products'));
  const existingBarcodes = new Set(
    existingSnap.docs.map((d) => String(d.data()?.barcode || ''))
  );

  const batch = writeBatch(db);
  let importedCount = 0;

  for (const r of rows.slice(0, 300)) {
    const name = String(r?.name || '').trim();
    if (!name) continue;
    let barcode = String(r?.barcode || '').trim();
    while (!barcode || existingBarcodes.has(barcode)) {
      let digits = '';
      for (let i = 0; i < 10; i += 1) {
        digits += String(Math.floor(Math.random() * 10));
      }
      barcode = `890${digits}`;
    }
    existingBarcodes.add(barcode);

    const newRef = doc(collection(db, 'products'));
    batch.set(newRef, {
      name: name.slice(0, 200),
      category: String(r.category || 'Shoes').trim().slice(0, 100) || 'Shoes',
      brand: String(r.brand || '').trim().slice(0, 100),
      size: String(r.size || '').trim().slice(0, 50),
      color: String(r.color || '').trim().slice(0, 50),
      barcode,
      costPrice: round2(Math.max(0, Number(r.costPrice || 0))),
      sellingPrice: round2(Math.max(0, Number(r.sellingPrice || 0))),
      gstPercent: round2(Math.min(100, Math.max(0, Number(r.gstPercent ?? 12)))),
      stock: Math.max(0, Math.floor(Number(r.stock || 0))),
      lowStockLevel: Math.max(0, Math.floor(Number(r.lowStockLevel ?? 5))),
      active: true,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    importedCount += 1;
  }

  const auditRef = doc(collection(db, 'auditLogs'));
  batch.set(auditRef, buildAuditDoc('PRODUCTS_CSV_IMPORT', staff, { importedCount }));
  await batch.commit();

  return { importedCount };
}

/**
 * Admin-only: seed demo categories, 15 products, 4 customers directly in Firestore.
 */
export async function seedDemoDataInFirestore({ staff }) {
  if (!['admin', 'manager'].includes(staff?.role)) {
    throw new Error('Only Owners or Managers can seed demo data.');
  }

  const [catSnap, prodSnap, custSnap] = await Promise.all([
    getDocs(collection(db, 'categories')),
    getDocs(collection(db, 'products')),
    getDocs(collection(db, 'customers')),
  ]);

  const existingCats = new Set(
    catSnap.docs.map((d) => String(d.data()?.name || '').trim().toLowerCase())
  );
  for (const catName of DEFAULT_CATEGORIES) {
    if (!existingCats.has(catName.toLowerCase())) {
      await addDoc(collection(db, 'categories'), {
        name: catName,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    }
  }

  const existingBarcodes = new Set(
    prodSnap.docs.map((d) => String(d.data()?.barcode || ''))
  );
  let productsAdded = 0;
  for (const prod of DEMO_PRODUCTS) {
    if (!existingBarcodes.has(prod.barcode)) {
      await addDoc(collection(db, 'products'), {
        ...prod,
        active: true,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
      productsAdded += 1;
    }
  }

  const existingCustIds = new Set(custSnap.docs.map((d) => d.id));
  let customersAdded = 0;
  for (const cust of DEMO_CUSTOMERS) {
    if (!existingCustIds.has(cust.mobile)) {
      await setDoc(doc(db, 'customers', cust.mobile), {
        ...cust,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
      customersAdded += 1;
    }
  }

  return { productsAdded, customersAdded, returnsAdded: 0 };
}

// =========================================================================
// Dashboard Analytics (Date-Range Queries + Session In-Memory Cache)
// =========================================================================

let _dashSessionCache = null;

export function invalidateDashboardCache() {
  _dashSessionCache = null;
}

function shiftIstDateKey(dateKey, deltaDays) {
  const base = new Date(`${dateKey}T12:00:00+05:30`);
  base.setTime(base.getTime() + deltaDays * 86400000);
  return toIstDateKey(base);
}

function toIstHour(ts) {
  if (!ts) return 12;
  const date = typeof ts?.toDate === 'function' ? ts.toDate() : new Date(ts);
  if (Number.isNaN(date.getTime())) return 12;
  const hStr = new Intl.DateTimeFormat('en-GB', {
    timeZone: 'Asia/Kolkata',
    hour: '2-digit',
    hour12: false,
  }).format(date);
  return Math.max(0, Math.min(23, parseInt(hStr, 10) || 0));
}

function toIstWeekday(dateKey) {
  const dt = new Date(`${dateKey}T12:00:00+05:30`);
  return new Intl.DateTimeFormat('en-IN', {
    timeZone: 'Asia/Kolkata',
    weekday: 'long',
  }).format(dt);
}

function calcTrendPct(current, previous) {
  const cur = Number(current || 0);
  const prev = Number(previous || 0);
  if (prev <= 0) return cur > 0 ? 100 : 0;
  return Math.round(((cur - prev) / prev) * 100);
}

export async function fetchDashboardAnalytics({
  rangeKey = '7d',
  customStart = '',
  customEnd = '',
  productsHint = null,
  forceRefresh = false,
} = {}) {
  const todayKey = toIstDateKey(new Date());
  let curStart = todayKey;
  let curEnd = todayKey;

  if (rangeKey === 'today') {
    curStart = todayKey;
    curEnd = todayKey;
  } else if (rangeKey === '7d') {
    curStart = shiftIstDateKey(todayKey, -6);
    curEnd = todayKey;
  } else if (rangeKey === '30d') {
    curStart = shiftIstDateKey(todayKey, -29);
    curEnd = todayKey;
  } else if (rangeKey === 'custom') {
    curStart = customStart || todayKey;
    curEnd = customEnd || curStart;
    if (curStart > curEnd) {
      const tmp = curStart;
      curStart = curEnd;
      curEnd = tmp;
    }
  }

  const startMs = new Date(`${curStart}T00:00:00+05:30`).getTime();
  const endMs = new Date(`${curEnd}T00:00:00+05:30`).getTime();
  const spanDays = Math.max(1, Math.round((endMs - startMs) / 86400000) + 1);
  const prevEnd = shiftIstDateKey(curStart, -1);
  const prevStart = shiftIstDateKey(prevEnd, -(spanDays - 1));

  // Query only needed window (covering previous period + 30d Smart Insights)
  const insightsStart = shiftIstDateKey(todayKey, -29);
  const earliestKey = [prevStart, insightsStart].sort()[0];

  const nowMs = Date.now();
  const canReuseCache =
    !forceRefresh &&
    _dashSessionCache &&
    nowMs - _dashSessionCache.fetchedAt < 60000 &&
    _dashSessionCache.startKey <= earliestKey;

  let billsList;
  let productList;

  if (canReuseCache) {
    billsList = _dashSessionCache.bills;
    productList = productsHint || _dashSessionCache.products;
  } else {
    const earliestTs = Timestamp.fromDate(new Date(`${earliestKey}T00:00:00+05:30`));
    const [billsSnap, productsSnap] = await Promise.all([
      getDocs(
        query(
          collection(db, 'bills'),
          where('createdAt', '>=', earliestTs),
          orderBy('createdAt', 'desc'),
          limit(2500)
        )
      ),
      productsHint ? Promise.resolve(null) : getDocs(collection(db, 'products')),
    ]);

    billsList = billsSnap.docs.map((d) => ({ id: d.id, ...d.data() }));
    productList = productsHint || productsSnap.docs.map((d) => ({ id: d.id, ...d.data() }));
    _dashSessionCache = {
      fetchedAt: nowMs,
      startKey: earliestKey,
      bills: billsList,
      products: productList,
    };
  }

  const productCostMap = new Map();
  for (const p of productList) {
    productCostMap.set(p.id, Number(p.costPrice || 0));
  }

  const isHourly = curStart === curEnd;
  const chartMap = new Map();
  if (isHourly) {
    for (let h = 8; h <= 22; h += 1) {
      const label = `${String(h).padStart(2, '0')}:00`;
      chartMap.set(h, { key: label, label, sales: 0, bills: 0 });
    }
  } else {
    for (let i = 0; i < spanDays && i <= 90; i += 1) {
      const dk = shiftIstDateKey(curStart, i);
      const label = dk.slice(5);
      chartMap.set(dk, { key: dk, label, sales: 0, bills: 0 });
    }
  }

  let totalSales = 0;
  let billsCount = 0;
  let cancelledCount = 0;
  let estimatedProfit = 0;
  let costedRevenue = 0;
  const customersSet = new Set();

  let prevTotalSales = 0;
  let prevBillsCount = 0;
  let prevEstimatedProfit = 0;
  const prevCustomersSet = new Set();

  const paymentBreakdown = { Cash: 0, UPI: 0, Card: 0, Split: 0 };
  const categoryMap = new Map();
  const productPerfMap = new Map();
  const recentInvoices = [];

  const last7Start = shiftIstDateKey(todayKey, -6);
  const prior7Start = shiftIstDateKey(todayKey, -13);
  const prior7End = shiftIstDateKey(todayKey, -7);
  const prod30Sold = new Map();
  const daySales14 = new Map();
  const catLast7 = new Map();
  const catPrior7 = new Map();

  for (const bill of billsList) {
    const dKey = toIstDateKey(bill.createdAt || bill.createdAtIso);
    if (!dKey) continue;
    const total = Number(bill.total || 0);
    const isCancelled = bill.status === 'Cancelled';
    const inCurrent = dKey >= curStart && dKey <= curEnd;
    const inPrev = dKey >= prevStart && dKey <= prevEnd;

    if (inCurrent && recentInvoices.length < 8) {
      recentInvoices.push(bill);
    }

    if (isCancelled) {
      if (inCurrent) cancelledCount += 1;
      continue;
    }

    if (dKey >= insightsStart && dKey <= todayKey) {
      if (dKey >= prior7Start) {
        const ds = daySales14.get(dKey) || { date: dKey, sales: 0, bills: 0 };
        ds.sales = round2(ds.sales + total);
        ds.bills += 1;
        daySales14.set(dKey, ds);
      }
      for (const item of bill.items || []) {
        const pid = String(item.productId || '');
        const qty = Number(item.qty || 0);
        const rev = Number(item.netPaidTotal ?? item.lineTotal ?? item.lineSubtotal ?? 0);
        const cat = String(item.category || 'Other');
        if (pid) {
          prod30Sold.set(pid, (prod30Sold.get(pid) || 0) + qty);
        }
        if (dKey >= last7Start) {
          catLast7.set(cat, round2((catLast7.get(cat) || 0) + rev));
        } else if (dKey >= prior7Start && dKey <= prior7End) {
          catPrior7.set(cat, round2((catPrior7.get(cat) || 0) + rev));
        }
      }
    }

    const custKey = String(bill.customerMobile || bill.customerId || `walkin-${bill.id}`);

    let billProfit = 0;
    let billCostedRev = 0;
    for (const item of bill.items || []) {
      const qty = Number(item.qty || 0);
      const rev = Number(item.netPaidTotal ?? item.lineTotal ?? item.lineSubtotal ?? 0);
      const cost = Number(productCostMap.get(item.productId) || item.costPrice || 0);
      if (cost > 0 && qty > 0) {
        billProfit = round2(billProfit + (rev - cost * qty));
        billCostedRev = round2(billCostedRev + rev);
      }
    }

    if (inCurrent) {
      totalSales = round2(totalSales + total);
      billsCount += 1;
      estimatedProfit = round2(estimatedProfit + billProfit);
      costedRevenue = round2(costedRevenue + billCostedRev);
      customersSet.add(custKey);

      if (isHourly) {
        const h = toIstHour(bill.createdAt || bill.createdAtIso);
        const bucket = chartMap.get(h) || { key: `${h}:00`, label: `${String(h).padStart(2, '0')}:00`, sales: 0, bills: 0 };
        bucket.sales = round2(bucket.sales + total);
        bucket.bills += 1;
        chartMap.set(h, bucket);
      } else if (chartMap.has(dKey)) {
        const bucket = chartMap.get(dKey);
        bucket.sales = round2(bucket.sales + total);
        bucket.bills += 1;
      }

      if (Array.isArray(bill.payments) && bill.payments.length > 1) {
        paymentBreakdown.Split = round2(paymentBreakdown.Split + total);
      } else if (Array.isArray(bill.payments) && bill.payments.length === 1) {
        const mode = String(bill.payments[0].mode || 'Cash');
        if (mode in paymentBreakdown) {
          paymentBreakdown[mode] = round2(paymentBreakdown[mode] + total);
        }
      } else {
        const mode = String(bill.paymentMode || 'Cash');
        if (mode.toLowerCase().includes('split')) {
          paymentBreakdown.Split = round2(paymentBreakdown.Split + total);
        } else if (mode in paymentBreakdown) {
          paymentBreakdown[mode] = round2(paymentBreakdown[mode] + total);
        } else {
          paymentBreakdown.Cash = round2(paymentBreakdown.Cash + total);
        }
      }

      for (const item of bill.items || []) {
        const pid = String(item.productId || item.name || 'item');
        const qty = Number(item.qty || 0);
        const rev = Number(item.netPaidTotal ?? item.lineTotal ?? item.lineSubtotal ?? 0);
        const cat = String(item.category || 'Other');

        const pEntry = productPerfMap.get(pid) || {
          productId: pid,
          name: String(item.name || 'Product'),
          category: cat,
          qtySold: 0,
          revenue: 0,
        };
        pEntry.qtySold += qty;
        pEntry.revenue = round2(pEntry.revenue + rev);
        productPerfMap.set(pid, pEntry);

        const cEntry = categoryMap.get(cat) || { category: cat, qtySold: 0, revenue: 0 };
        cEntry.qtySold += qty;
        cEntry.revenue = round2(cEntry.revenue + rev);
        categoryMap.set(cat, cEntry);
      }
    } else if (inPrev) {
      prevTotalSales = round2(prevTotalSales + total);
      prevBillsCount += 1;
      prevEstimatedProfit = round2(prevEstimatedProfit + billProfit);
      prevCustomersSet.add(custKey);
    }
  }

  const allPerf = Array.from(productPerfMap.values());
  const topProductsByRevenue = [...allPerf]
    .sort((a, b) => b.revenue - a.revenue || b.qtySold - a.qtySold)
    .slice(0, 5);
  const topProductsByQty = [...allPerf]
    .sort((a, b) => b.qtySold - a.qtySold || b.revenue - a.revenue)
    .slice(0, 5);

  const categoryBreakdown = Array.from(categoryMap.values())
    .sort((a, b) => b.revenue - a.revenue)
    .slice(0, 6);

  const lowStockItems = productList
    .filter((p) => Number(p.stock || 0) <= Number(p.lowStockLevel ?? 5))
    .map((p) => ({
      id: p.id,
      name: String(p.name || ''),
      category: String(p.category || ''),
      size: String(p.size || ''),
      stock: Number(p.stock || 0),
      lowStockLevel: Number(p.lowStockLevel ?? 5),
    }))
    .sort((a, b) => a.stock - b.stock);

  const smartInsights = [];
  if (lowStockItems.length > 0) {
    const withVelocity = lowStockItems
      .map((it) => ({ ...it, sold30: prod30Sold.get(it.id) || 0 }))
      .sort((a, b) => b.sold30 - a.sold30 || a.stock - b.stock);
    const focus = withVelocity[0];
    if (focus.sold30 > 0) {
      const perDay = Math.max(0.1, round2(focus.sold30 / 30));
      smartInsights.push({
        type: 'warning',
        text: `${focus.name}: only ${focus.stock} left, sells about ${perDay.toFixed(1)} per day`,
        actionPage: 'stock',
        actionLabel: 'Stock In',
      });
    } else {
      smartInsights.push({
        type: 'warning',
        text: `${lowStockItems.length} product${lowStockItems.length === 1 ? ' is' : 's are'} at or below alert stock (${focus.name}: ${focus.stock} left)`,
        actionPage: 'stock',
        actionLabel: 'Stock In',
      });
    }
  }

  const bestDay = Array.from(daySales14.values()).sort((a, b) => b.sales - a.sales)[0];
  if (bestDay && bestDay.sales > 0) {
    smartInsights.push({
      type: 'success',
      text: `Best day recently: ${toIstWeekday(bestDay.date)} (${bestDay.bills} bills)`,
      metaAmount: bestDay.sales,
      actionPage: 'bills',
      actionLabel: 'View Bills',
    });
  }

  let topMomentum = null;
  for (const [cat, curAmt] of catLast7.entries()) {
    const prevAmt = catPrior7.get(cat) || 0;
    if (prevAmt > 0 && curAmt > 0) {
      const pct = Math.round(((curAmt - prevAmt) / prevAmt) * 100);
      if (!topMomentum || Math.abs(pct) > Math.abs(topMomentum.pct)) {
        topMomentum = { cat, pct };
      }
    }
  }
  if (topMomentum && topMomentum.pct !== 0) {
    const dir = topMomentum.pct > 0 ? `up ${topMomentum.pct}%` : `down ${Math.abs(topMomentum.pct)}%`;
    smartInsights.push({
      type: topMomentum.pct > 0 ? 'success' : 'info',
      text: `${topMomentum.cat} sales are ${dir} vs previous week`,
      actionPage: 'reports',
      actionLabel: 'Reports',
    });
  } else if (categoryBreakdown[0]) {
    smartInsights.push({
      type: 'info',
      text: `Top category in this period: ${categoryBreakdown[0].category} (${categoryBreakdown[0].qtySold} units sold)`,
      actionPage: 'reports',
      actionLabel: 'Reports',
    });
  }

  const slowCount = productList.filter(
    (p) => Number(p.stock || 0) > 0 && (prod30Sold.get(p.id) || 0) === 0
  ).length;
  if (slowCount > 0) {
    smartInsights.push({
      type: 'info',
      text: `${slowCount} in-stock product${slowCount === 1 ? ' has' : 's have'} not sold in 30 days`,
      actionPage: 'products',
      actionLabel: 'Products',
    });
  }

  if (billsCount > 0 && smartInsights.length < 4) {
    const avgBill = round2(totalSales / billsCount);
    smartInsights.push({
      type: 'info',
      text: `Average bill value is ₹${avgBill.toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })} across ${billsCount} paid bills`,
      actionPage: 'billing',
      actionLabel: 'New Bill',
    });
  }

  const salesSeries = Array.from(chartMap.entries())
    .sort((a, b) => (a[0] < b[0] ? -1 : a[0] > b[0] ? 1 : 0))
    .map(([, val]) => val);

  const todaySalesSummary = Array.from(daySales14.values()).find((d) => d.date === todayKey) || {
    date: todayKey,
    sales: 0,
    bills: 0,
  };

  return {
    rangeKey,
    curStart,
    curEnd,
    isHourly,
    kpis: {
      totalSales,
      prevTotalSales,
      salesTrendPct: calcTrendPct(totalSales, prevTotalSales),
      billsCount,
      prevBillsCount,
      billsTrendPct: calcTrendPct(billsCount, prevBillsCount),
      cancelledCount,
      customersCount: customersSet.size,
      prevCustomersCount: prevCustomersSet.size,
      customersTrendPct: calcTrendPct(customersSet.size, prevCustomersSet.size),
      estimatedProfit,
      prevEstimatedProfit,
      profitTrendPct: calcTrendPct(estimatedProfit, prevEstimatedProfit),
      profitCoveragePct: totalSales > 0 ? Math.min(100, Math.round((costedRevenue / totalSales) * 100)) : 0,
    },
    salesSeries,
    topProductsByRevenue,
    topProductsByQty,
    paymentBreakdown,
    categoryBreakdown,
    recentInvoices,
    lowStockItems,
    smartInsights: smartInsights.slice(0, 5),
    todaySummary: todaySalesSummary,
    last7Sparkline: Array.from({ length: 7 }, (_, idx) => {
      const dk = shiftIstDateKey(todayKey, idx - 6);
      return daySales14.get(dk)?.sales || 0;
    }),
  };
}

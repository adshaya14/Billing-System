export function formatINR(amount) {
  const num = Number(amount || 0);
  return new Intl.NumberFormat('en-IN', {
    style: 'currency',
    currency: 'INR',
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  }).format(num);
}

export function formatDateTime(ts) {
  if (!ts) return '—';
  const date = typeof ts?.toDate === 'function' ? ts.toDate() : new Date(ts);
  if (Number.isNaN(date.getTime())) return '—';
  return new Intl.DateTimeFormat('en-IN', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
    hour12: true,
  }).format(date);
}

export function round2(val) {
  return Math.round((Number(val) + Number.EPSILON) * 100) / 100;
}

/**
 * Exact client-side mirror of Python `_compute_bill_totals`:
 * supports line discounts, whole-bill discount, GST-inclusive vs GST-exclusive prices,
 * and CGST/SGST slab summaries.
 */
export function computeCartTotals(
  cartItems,
  discountType = 'amount',
  discountValue = 0,
  pricesIncludeGst = true
) {
  const enriched = cartItems.map((item) => {
    const qty = Number(item.qty || 0);
    const price = round2(Number(item.sellingPrice || 0));
    const lineGross = round2(price * qty);
    const ldt = item.discountType === 'percent' ? 'percent' : 'amount';
    const ldv = Math.max(0, Number(item.discountValue || 0));
    const lineDiscount =
      ldt === 'percent'
        ? round2((lineGross * Math.min(ldv, 100)) / 100)
        : round2(Math.min(ldv, lineGross));
    const lineAfterLineDiscount = round2(lineGross - lineDiscount);
    return {
      ...item,
      lineGross,
      lineDiscount,
      lineAfterLineDiscount,
    };
  });

  const grossAmount = round2(enriched.reduce((s, it) => s + it.lineGross, 0));
  const afterLineDiscounts = round2(
    enriched.reduce((s, it) => s + it.lineAfterLineDiscount, 0)
  );
  const lineDiscountTotal = round2(enriched.reduce((s, it) => s + it.lineDiscount, 0));

  const rawBillDisc = Math.max(0, Number(discountValue || 0));
  const billDiscount =
    discountType === 'percent'
      ? round2((afterLineDiscounts * Math.min(rawBillDisc, 100)) / 100)
      : round2(Math.min(rawBillDisc, afterLineDiscounts));

  const billRatio =
    afterLineDiscounts > 0 ? (afterLineDiscounts - billDiscount) / afterLineDiscounts : 1;

  const slabsMap = new Map();
  let subtotal = 0;
  let gst = 0;
  let total = 0;

  for (const it of enriched) {
    const lineNet = round2(it.lineAfterLineDiscount * billRatio);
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

    subtotal = round2(subtotal + taxable);
    gst = round2(gst + lineGst);
    total = round2(total + lineFinal);

    const prev = slabsMap.get(rate) || { rate, taxableAmount: 0, totalTax: 0 };
    prev.taxableAmount = round2(prev.taxableAmount + taxable);
    prev.totalTax = round2(prev.totalTax + lineGst);
    slabsMap.set(rate, prev);
  }

  const taxSlabs = Array.from(slabsMap.values())
    .sort((a, b) => a.rate - b.rate)
    .map((s) => {
      const cgst = round2(s.totalTax / 2);
      return { ...s, cgst, sgst: round2(s.totalTax - cgst) };
    });

  const cgst = round2(gst / 2);
  const sgst = round2(gst - cgst);
  const discount = round2(lineDiscountTotal + billDiscount);
  const effectiveDiscountPercent =
    grossAmount > 0 ? round2((discount / grossAmount) * 100) : 0;

  return {
    grossAmount,
    subtotal,
    gst,
    cgst,
    sgst,
    discount,
    lineDiscountTotal,
    billDiscount,
    effectiveDiscountPercent,
    total,
    taxSlabs,
  };
}

function downloadBlob(content, filename, mimeType) {
  const blob = new Blob([content], { type: mimeType });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = filename;
  link.click();
  URL.revokeObjectURL(url);
}

export function exportRowsToCsv(headers, rows, filename) {
  const escape = (val) => {
    const str = String(val ?? '');
    if (str.includes(',') || str.includes('"') || str.includes('\n')) {
      return `"${str.replace(/"/g, '""')}"`;
    }
    return str;
  };
  const csv = [
    headers.map(escape).join(','),
    ...rows.map((r) => r.map(escape).join(',')),
  ].join('\n');
  downloadBlob(csv, filename, 'text/csv;charset=utf-8;');
}

export function exportBillsToCsv(bills, filename = 'sales-report.csv') {
  const headers = [
    'Bill Number',
    'Status',
    'Date & Time',
    'Cashier',
    'Customer',
    'Mobile',
    'Items Count',
    'Payment Mode',
    'Taxable Subtotal (INR)',
    'Discount (INR)',
    'CGST (INR)',
    'SGST (INR)',
    'Grand Total (INR)',
  ];
  const rows = bills.map((b) => [
    b.billNumber,
    b.status || 'Paid',
    formatDateTime(b.createdAt || b.createdAtIso),
    b.cashierName || b.cashierId || '',
    b.customerName || '',
    b.customerMobile || '',
    (b.items || []).reduce((acc, it) => acc + Number(it.qty || 0), 0),
    b.paymentMode || '',
    Number(b.subtotal || 0).toFixed(2),
    Number(b.discount || 0).toFixed(2),
    Number(b.cgst ?? (b.gst || 0) / 2).toFixed(2),
    Number(b.sgst ?? (b.gst || 0) / 2).toFixed(2),
    Number(b.total || 0).toFixed(2),
  ]);
  exportRowsToCsv(headers, rows, filename);
}

export function exportJsonBackup(dataObj, filename = 'pos-backup.json') {
  downloadBlob(JSON.stringify(dataObj, null, 2), filename, 'application/json');
}

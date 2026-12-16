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
  let date;
  if (typeof ts?.toDate === 'function') {
    date = ts.toDate();
  } else {
    date = new Date(ts);
  }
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

export function computeCartTotals(cartItems, discountType = 'amount', discountValue = 0) {
  const subtotal = round2(
    cartItems.reduce((sum, item) => sum + round2(item.sellingPrice * item.qty), 0)
  );
  const rawDisc = Math.max(Number(discountValue || 0), 0);
  const discount =
    discountType === 'percent'
      ? round2(subtotal * Math.min(rawDisc, 100) / 100)
      : round2(Math.min(rawDisc, subtotal));

  const discountRatio = subtotal > 0 ? (subtotal - discount) / subtotal : 1;
  const gst = round2(
    cartItems.reduce((sum, item) => {
      const lineSub = round2(item.sellingPrice * item.qty);
      const taxable = lineSub * discountRatio;
      return sum + round2(taxable * (Number(item.gstPercent || 0) / 100));
    }, 0)
  );

  const total = round2(subtotal - discount + gst);
  return { subtotal, discount, gst, total };
}

export function exportBillsToCsv(bills, filename = 'sales-report.csv') {
  const headers = [
    'Bill Number',
    'Date & Time',
    'Cashier',
    'Items Count',
    'Payment Mode',
    'Subtotal (INR)',
    'Discount (INR)',
    'GST (INR)',
    'Grand Total (INR)',
  ];
  const escape = (val) => {
    const str = String(val ?? '');
    if (str.includes(',') || str.includes('"') || str.includes('\n')) {
      return `"${str.replace(/"/g, '""')}"`;
    }
    return str;
  };
  const rows = bills.map((b) => [
    b.billNumber,
    formatDateTime(b.createdAt || b.createdAtIso),
    b.cashierName || b.cashierId || '',
    (b.items || []).reduce((acc, it) => acc + Number(it.qty || 0), 0),
    b.paymentMode || '',
    Number(b.subtotal || 0).toFixed(2),
    Number(b.discount || 0).toFixed(2),
    Number(b.gst || 0).toFixed(2),
    Number(b.total || 0).toFixed(2),
  ]);
  const csv = [headers.map(escape).join(','), ...rows.map((r) => r.map(escape).join(','))].join('\n');
  const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = filename;
  link.click();
  URL.revokeObjectURL(url);
}

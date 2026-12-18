import React from 'react';
import { BRAND } from '../config/brand';
import BarcodeSvg from './BarcodeSvg';
import { formatDateTime, formatINR } from '../utils/format';

export default function Receipt80mm({ bill, returnRecord, settings }) {
  const shopName = settings?.shopName || BRAND.defaultShopName;
  const address = settings?.address || '';
  const phone = settings?.phone || '';
  const gstNumber = (settings?.gstNumber || '').trim();
  const footerMessage =
    settings?.footerMessage !== undefined
      ? settings.footerMessage
      : 'Thank you, visit again!';
  const returnPolicy = (settings?.returnPolicy || '').trim();
  const logoUrl = (settings?.logoUrl || '').trim();

  const is58mm = settings?.paperWidth === '58mm';
  const showLogo = settings?.showLogo !== false;
  const showGstin = settings?.showGstin !== false;
  const showGstSummary = settings?.showGstSummary !== false;
  const showCustomerDetails = settings?.showCustomerDetails !== false;
  const showCashierName = settings?.showCashierName !== false;
  const showBillBarcode = settings?.showBillBarcode !== false;
  const fontSize = ['small', 'normal', 'large'].includes(settings?.receiptFontSize)
    ? settings.receiptFontSize
    : 'normal';

  const paperClass = [
    'receipt-80mm',
    is58mm ? 'receipt-58mm' : '',
    `receipt-font-${fontSize}`,
  ]
    .filter(Boolean)
    .join(' ');

  if (returnRecord) {
    return (
      <div className={paperClass}>
        <div className="receipt-center">
          {showLogo && (
            <>
              <img src={BRAND.logos.enBw} alt={BRAND.name} className="receipt-brand-logo" />
              {logoUrl && (
                <img
                  src={logoUrl}
                  alt={shopName}
                  style={{ maxWidth: '36mm', maxHeight: '14mm', objectFit: 'contain', marginBottom: 4 }}
                />
              )}
            </>
          )}
          <div className="receipt-shop-title">{shopName}</div>
          {address && <div className="receipt-meta-line" style={{ marginTop: 2 }}>{address}</div>}
          {phone && <div className="receipt-meta-line">Ph: {phone}</div>}
          {showGstin && gstNumber && (
            <div className="receipt-meta-line" style={{ fontWeight: 700 }}>
              GSTIN: {gstNumber}
            </div>
          )}
          <div className="receipt-doc-heading" style={{ marginTop: 4 }}>
            RETURN / CREDIT RECEIPT
          </div>
        </div>

        <div className="receipt-divider" />

        <div className="receipt-kv receipt-meta-line">
          <span><strong>Return:</strong> {returnRecord.returnNumber}</span>
          <span>{formatDateTime(returnRecord.createdAt || returnRecord.createdAtIso)}</span>
        </div>
        <div className="receipt-meta-line">Against Bill: {returnRecord.billNumber}</div>
        {showCustomerDetails && returnRecord.customerName && (
          <div className="receipt-meta-line">
            Customer: {returnRecord.customerName}{' '}
            {returnRecord.customerMobile ? `(${returnRecord.customerMobile})` : ''}
          </div>
        )}

        <div className="receipt-divider" />

        <table className="receipt-table">
          <thead>
            <tr style={{ borderBottom: '1px solid #333' }}>
              <th style={{ textAlign: 'left' }}>Returned Item</th>
              <th className="receipt-right">Qty</th>
              <th className="receipt-right">Refund</th>
            </tr>
          </thead>
          <tbody>
            {(returnRecord.items || []).map((item, idx) => (
              <tr key={`${item.productId || idx}-${idx}`}>
                <td>
                  {item.name}
                  {item.size ? ` (${item.size})` : ''}
                </td>
                <td className="receipt-right">{item.qty}</td>
                <td className="receipt-right">{Number(item.refundLineTotal || 0).toFixed(2)}</td>
              </tr>
            ))}
          </tbody>
        </table>

        <div className="receipt-divider" />

        <div className="receipt-grand-row">
          <span>TOTAL REFUND</span>
          <span>{formatINR(returnRecord.refundAmount)}</span>
        </div>
        <div className="receipt-kv receipt-meta-line" style={{ marginTop: 3 }}>
          <span>Refund Mode</span>
          <strong>{returnRecord.refundMode}</strong>
        </div>
        <div className="receipt-meta-line" style={{ marginTop: 2 }}>Reason: {returnRecord.reason}</div>

        <div className="receipt-divider" />
        <div className="receipt-center receipt-meta-line">
          <strong>Thank you, visit again</strong>
          {returnPolicy && <div style={{ marginTop: 2 }}>{returnPolicy}</div>}
        </div>
        {showBillBarcode && returnRecord.returnNumber && (
          <div className="receipt-barcode-wrap">
            <BarcodeSvg
              value={returnRecord.returnNumber}
              height={is58mm ? 26 : 32}
              width={is58mm ? 1.1 : 1.3}
              displayValue
              fontSize={9}
            />
          </div>
        )}
      </div>
    );
  }

  if (!bill) return null;

  const cgst = bill.cgst != null ? Number(bill.cgst) : Number(bill.gst || 0) / 2;
  const sgst = bill.sgst != null ? Number(bill.sgst) : Number(bill.gst || 0) - cgst;
  const payments = Array.isArray(bill.payments) && bill.payments.length > 0
    ? bill.payments
    : [{ mode: bill.paymentMode || 'Cash', amount: bill.total }];

  return (
    <div className={paperClass}>
      <div className="receipt-center">
        {showLogo && (
          <>
            <img src={BRAND.logos.enBw} alt={BRAND.name} className="receipt-brand-logo" />
            {logoUrl && (
              <img
                src={logoUrl}
                alt={shopName}
                style={{ maxWidth: '36mm', maxHeight: '14mm', objectFit: 'contain', marginBottom: 4 }}
              />
            )}
          </>
        )}
        {gstNumber && (
          <div className="receipt-doc-heading" style={{ marginBottom: 2 }}>
            TAX INVOICE
          </div>
        )}
        <div className="receipt-shop-title">{shopName}</div>
        {address && <div className="receipt-meta-line" style={{ marginTop: 2 }}>{address}</div>}
        {phone && <div className="receipt-meta-line">Ph: {phone}</div>}
        {showGstin && gstNumber && (
          <div className="receipt-meta-line" style={{ fontWeight: 700 }}>
            GSTIN: {gstNumber}
          </div>
        )}
        {bill.status === 'Cancelled' && (
          <div style={{ fontWeight: 700, border: '1px solid #000', padding: '2px 6px', marginTop: 4 }}>
            *** CANCELLED ***
          </div>
        )}
      </div>

      <div className="receipt-divider" />

      <div className="receipt-kv receipt-meta-line">
        <span>
          <strong>Bill:</strong> {bill.billNumber}
        </span>
        <span>{formatDateTime(bill.createdAt || bill.createdAtIso)}</span>
      </div>
      {showCashierName && bill.cashierName && (
        <div className="receipt-meta-line" style={{ marginTop: 2 }}>
          Cashier: {bill.cashierName}
        </div>
      )}
      {showCustomerDetails && (bill.customerName || bill.customerMobile) && (
        <div className="receipt-meta-line" style={{ marginTop: 2 }}>
          Customer: {bill.customerName || 'Walk-in'}{' '}
          {bill.customerMobile ? `(${bill.customerMobile})` : ''}
        </div>
      )}

      <div className="receipt-divider" />

      <table className="receipt-table">
        <thead>
          <tr style={{ borderBottom: '1px solid #333' }}>
            <th style={{ textAlign: 'left' }}>Item</th>
            <th className="receipt-right">Qty</th>
            <th className="receipt-right">Rate</th>
            <th className="receipt-right">Amt</th>
          </tr>
        </thead>
        <tbody>
          {(bill.items || []).map((item, idx) => (
            <tr key={`${item.productId || idx}-${idx}`}>
              <td style={{ paddingRight: 4 }}>
                {item.name}
                {item.size ? ` (${item.size})` : ''}
                {Number(item.lineDiscount || 0) > 0 && (
                  <div className="receipt-sub-line">
                    Disc: -{Number(item.lineDiscount).toFixed(2)}
                  </div>
                )}
              </td>
              <td className="receipt-right">{item.qty}</td>
              <td className="receipt-right">{Number(item.price || 0).toFixed(0)}</td>
              <td className="receipt-right">
                {Number(item.lineTotal || item.lineSubtotal || 0).toFixed(2)}
              </td>
            </tr>
          ))}
        </tbody>
      </table>

      <div className="receipt-divider" />

      <div className="receipt-kv">
        <span>Taxable Subtotal</span>
        <span>{formatINR(bill.subtotal)}</span>
      </div>
      {Number(bill.discount || 0) > 0 && (
        <div className="receipt-kv">
          <span>
            Discount
            {bill.discountDetails?.effectiveDiscountPercent
              ? ` (${bill.discountDetails.effectiveDiscountPercent}%)`
              : ''}
          </span>
          <span>-{formatINR(bill.discount)}</span>
        </div>
      )}
      <div className="receipt-kv">
        <span>CGST</span>
        <span>{formatINR(cgst)}</span>
      </div>
      <div className="receipt-kv">
        <span>SGST</span>
        <span>{formatINR(sgst)}</span>
      </div>
      <div className="receipt-grand-row">
        <span>GRAND TOTAL</span>
        <span>{formatINR(bill.total)}</span>
      </div>

      {showGstSummary && Array.isArray(bill.taxSlabs) && bill.taxSlabs.length > 0 && (
        <>
          <div className="receipt-divider" />
          <div className="receipt-sub-line" style={{ fontWeight: 700, marginBottom: 2 }}>
            GST Summary
          </div>
          <table className="receipt-table receipt-table-sub">
            <thead>
              <tr>
                <th style={{ textAlign: 'left' }}>Rate</th>
                <th className="receipt-right">Taxable</th>
                <th className="receipt-right">CGST</th>
                <th className="receipt-right">SGST</th>
              </tr>
            </thead>
            <tbody>
              {bill.taxSlabs.map((slab) => (
                <tr key={slab.rate}>
                  <td>{slab.rate}%</td>
                  <td className="receipt-right">{Number(slab.taxableAmount).toFixed(2)}</td>
                  <td className="receipt-right">{Number(slab.cgst).toFixed(2)}</td>
                  <td className="receipt-right">{Number(slab.sgst).toFixed(2)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </>
      )}

      <div className="receipt-divider" />

      <div className="receipt-meta-line">
        <strong>Payments:</strong>
        {payments.map((p, i) => (
          <div key={`${p.mode}-${i}`} className="receipt-kv">
            <span>{p.mode}</span>
            <span>{formatINR(p.amount)}</span>
          </div>
        ))}
      </div>
      {Number(bill.changeAmount || 0) > 0 && (
        <>
          <div className="receipt-kv receipt-meta-line" style={{ marginTop: 2 }}>
            <span>Cash Received</span>
            <span>{formatINR(bill.amountReceived)}</span>
          </div>
          <div className="receipt-kv receipt-meta-line">
            <span>Change Returned</span>
            <span>{formatINR(bill.changeAmount)}</span>
          </div>
        </>
      )}

      <div className="receipt-divider" />

      <div className="receipt-center receipt-meta-line" style={{ marginTop: 4 }}>
        <div style={{ fontWeight: 700 }}>Thank you, visit again</div>
        {footerMessage && footerMessage.toLowerCase() !== 'thank you, visit again' && (
          <div style={{ marginTop: 2 }}>{footerMessage}</div>
        )}
        {returnPolicy && <div style={{ marginTop: 3 }}>{returnPolicy}</div>}
      </div>

      {showBillBarcode && bill.billNumber && (
        <div className="receipt-barcode-wrap">
          <BarcodeSvg
            value={bill.billNumber}
            height={is58mm ? 26 : 32}
            width={is58mm ? 1.1 : 1.3}
            displayValue
            fontSize={9}
          />
        </div>
      )}
    </div>
  );
}

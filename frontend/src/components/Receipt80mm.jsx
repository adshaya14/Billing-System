import React from 'react';
import { BRAND } from '../config/brand';
import { formatDateTime, formatINR } from '../utils/format';

export default function Receipt80mm({ bill, returnRecord, settings }) {
  const shopName = settings?.shopName || BRAND.defaultShopName;
  const address = settings?.address || '';
  const phone = settings?.phone || '';
  const gstNumber = (settings?.gstNumber || '').trim();
  const footerMessage = settings?.footerMessage || 'Thank you, visit again!';
  const logoUrl = (settings?.logoUrl || '').trim();
  const paperClass = settings?.paperWidth === '58mm' ? 'receipt-80mm receipt-58mm' : 'receipt-80mm';

  if (returnRecord) {
    return (
      <div className={paperClass}>
        <div className="receipt-center">
          <img src={BRAND.logos.enBw} alt={BRAND.name} className="receipt-brand-logo" />
          {logoUrl && (
            <img
              src={logoUrl}
              alt={shopName}
              style={{ maxWidth: '36mm', maxHeight: '14mm', objectFit: 'contain', marginBottom: 4 }}
            />
          )}
          <div style={{ fontSize: '14px', fontWeight: 700 }}>{shopName}</div>
          {address && <div style={{ fontSize: '11px', marginTop: 2 }}>{address}</div>}
          {phone && <div style={{ fontSize: '11px' }}>Ph: {phone}</div>}
          {gstNumber && <div style={{ fontSize: '11px', fontWeight: 700 }}>GSTIN: {gstNumber}</div>}
          <div style={{ fontSize: '12px', fontWeight: 700, marginTop: 4 }}>RETURN / CREDIT RECEIPT</div>
        </div>

        <div className="receipt-divider" />

        <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: '11px' }}>
          <span><strong>Return:</strong> {returnRecord.returnNumber}</span>
          <span>{formatDateTime(returnRecord.createdAt || returnRecord.createdAtIso)}</span>
        </div>
        <div style={{ fontSize: '11px' }}>Against Bill: {returnRecord.billNumber}</div>
        {returnRecord.customerName && (
          <div style={{ fontSize: '11px' }}>
            Customer: {returnRecord.customerName} {returnRecord.customerMobile ? `(${returnRecord.customerMobile})` : ''}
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

        <div style={{ display: 'flex', justifyContent: 'space-between', fontWeight: 700, fontSize: '13px' }}>
          <span>TOTAL REFUND</span>
          <span>{formatINR(returnRecord.refundAmount)}</span>
        </div>
        <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: '11px', marginTop: 3 }}>
          <span>Refund Mode</span>
          <strong>{returnRecord.refundMode}</strong>
        </div>
        <div style={{ fontSize: '11px', marginTop: 2 }}>Reason: {returnRecord.reason}</div>

        <div className="receipt-divider" />
        <div className="receipt-center" style={{ fontSize: '11px' }}>
          <strong>Thank you, visit again</strong>
        </div>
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
        <img src={BRAND.logos.enBw} alt={BRAND.name} className="receipt-brand-logo" />
        {logoUrl && (
          <img
            src={logoUrl}
            alt={shopName}
            style={{ maxWidth: '36mm', maxHeight: '14mm', objectFit: 'contain', marginBottom: 4 }}
          />
        )}
        {gstNumber && (
          <div style={{ fontSize: '12px', fontWeight: 700, letterSpacing: '0.06em', marginBottom: 2 }}>
            TAX INVOICE
          </div>
        )}
        <div style={{ fontSize: '15px', fontWeight: 700 }}>{shopName}</div>
        {address && <div style={{ fontSize: '11px', marginTop: 2 }}>{address}</div>}
        {phone && <div style={{ fontSize: '11px' }}>Ph: {phone}</div>}
        {gstNumber && <div style={{ fontSize: '11px', fontWeight: 700 }}>GSTIN: {gstNumber}</div>}
        {bill.status === 'Cancelled' && (
          <div style={{ fontWeight: 700, border: '1px solid #000', padding: '2px 6px', marginTop: 4 }}>
            *** CANCELLED ***
          </div>
        )}
      </div>

      <div className="receipt-divider" />

      <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: '11px' }}>
        <span>
          <strong>Bill:</strong> {bill.billNumber}
        </span>
        <span>{formatDateTime(bill.createdAt || bill.createdAtIso)}</span>
      </div>
      {bill.cashierName && (
        <div style={{ fontSize: '11px', marginTop: 2 }}>Cashier: {bill.cashierName}</div>
      )}
      {(bill.customerName || bill.customerMobile) && (
        <div style={{ fontSize: '11px', marginTop: 2 }}>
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
                  <div style={{ fontSize: '10px' }}>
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

      <div style={{ display: 'flex', justifyContent: 'space-between' }}>
        <span>Taxable Subtotal</span>
        <span>{formatINR(bill.subtotal)}</span>
      </div>
      {Number(bill.discount || 0) > 0 && (
        <div style={{ display: 'flex', justifyContent: 'space-between' }}>
          <span>
            Discount
            {bill.discountDetails?.effectiveDiscountPercent
              ? ` (${bill.discountDetails.effectiveDiscountPercent}%)`
              : ''}
          </span>
          <span>-{formatINR(bill.discount)}</span>
        </div>
      )}
      <div style={{ display: 'flex', justifyContent: 'space-between' }}>
        <span>CGST</span>
        <span>{formatINR(cgst)}</span>
      </div>
      <div style={{ display: 'flex', justifyContent: 'space-between' }}>
        <span>SGST</span>
        <span>{formatINR(sgst)}</span>
      </div>
      <div
        style={{
          display: 'flex',
          justifyContent: 'space-between',
          fontSize: '14px',
          fontWeight: 700,
          marginTop: 4,
          paddingTop: 4,
          borderTop: '1px solid #333',
        }}
      >
        <span>GRAND TOTAL</span>
        <span>{formatINR(bill.total)}</span>
      </div>

      {Array.isArray(bill.taxSlabs) && bill.taxSlabs.length > 0 && (
        <>
          <div className="receipt-divider" />
          <div style={{ fontSize: '10px', fontWeight: 700, marginBottom: 2 }}>GST Summary</div>
          <table className="receipt-table" style={{ fontSize: '10px' }}>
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

      <div style={{ fontSize: '11px' }}>
        <strong>Payments:</strong>
        {payments.map((p, i) => (
          <div key={`${p.mode}-${i}`} style={{ display: 'flex', justifyContent: 'space-between' }}>
            <span>{p.mode}</span>
            <span>{formatINR(p.amount)}</span>
          </div>
        ))}
      </div>
      {Number(bill.changeAmount || 0) > 0 && (
        <>
          <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: '11px', marginTop: 2 }}>
            <span>Cash Received</span>
            <span>{formatINR(bill.amountReceived)}</span>
          </div>
          <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: '11px' }}>
            <span>Change Returned</span>
            <span>{formatINR(bill.changeAmount)}</span>
          </div>
        </>
      )}

      <div className="receipt-divider" />

      <div className="receipt-center" style={{ fontSize: '11px', marginTop: 4 }}>
        <div style={{ fontWeight: 700 }}>Thank you, visit again</div>
        {footerMessage && footerMessage.toLowerCase() !== 'thank you, visit again' && (
          <div style={{ marginTop: 2 }}>{footerMessage}</div>
        )}
      </div>
    </div>
  );
}

import React from 'react';
import { formatDateTime, formatINR } from '../utils/format';

export default function Receipt80mm({ bill, settings }) {
  if (!bill) return null;

  const shopName = settings?.shopName || 'StepStyle Footwear & Accessories';
  const address = settings?.address || '';
  const phone = settings?.phone || '';
  const gstNumber = settings?.gstNumber || '';
  const footerMessage = settings?.footerMessage || 'Thank you, visit again!';

  return (
    <div className="receipt-80mm">
      <div className="receipt-center">
        <div style={{ fontSize: '15px', fontWeight: 700 }}>{shopName}</div>
        {address && <div style={{ fontSize: '11px', marginTop: 2 }}>{address}</div>}
        {phone && <div style={{ fontSize: '11px' }}>Ph: {phone}</div>}
        {gstNumber && <div style={{ fontSize: '11px', fontWeight: 700 }}>GSTIN: {gstNumber}</div>}
      </div>

      <div className="receipt-divider" />

      <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: '11.5px' }}>
        <span>
          <strong>Bill:</strong> {bill.billNumber}
        </span>
        <span>{formatDateTime(bill.createdAt || bill.createdAtIso)}</span>
      </div>
      {bill.cashierName && (
        <div style={{ fontSize: '11px', marginTop: 2 }}>Cashier: {bill.cashierName}</div>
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
        <span>Subtotal</span>
        <span>{formatINR(bill.subtotal)}</span>
      </div>
      {Number(bill.discount || 0) > 0 && (
        <div style={{ display: 'flex', justifyContent: 'space-between' }}>
          <span>Discount</span>
          <span>-{formatINR(bill.discount)}</span>
        </div>
      )}
      <div style={{ display: 'flex', justifyContent: 'space-between' }}>
        <span>GST</span>
        <span>{formatINR(bill.gst)}</span>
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

      <div className="receipt-divider" />

      <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: '11.5px' }}>
        <span>Payment Mode</span>
        <strong>{bill.paymentMode}</strong>
      </div>
      {bill.paymentMode === 'Cash' && bill.amountReceived != null && (
        <>
          <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: '11.5px' }}>
            <span>Cash Received</span>
            <span>{formatINR(bill.amountReceived)}</span>
          </div>
          <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: '11.5px' }}>
            <span>Change Returned</span>
            <span>{formatINR(bill.changeAmount || 0)}</span>
          </div>
        </>
      )}

      <div className="receipt-divider" />

      <div className="receipt-center" style={{ fontSize: '11.5px', marginTop: 4 }}>
        <div style={{ fontWeight: 700 }}>Thank you, visit again</div>
        {footerMessage && footerMessage.toLowerCase() !== 'thank you, visit again' && (
          <div style={{ marginTop: 2 }}>{footerMessage}</div>
        )}
      </div>
    </div>
  );
}

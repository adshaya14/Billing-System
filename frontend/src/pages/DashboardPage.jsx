import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { callBackend } from '../firebase';
import { exportBillsToCsv, formatINR } from '../utils/format';
import { AlertIcon, DownloadIcon } from '../components/Icons';

export default function DashboardPage({ bills }) {
  const [startDate, setStartDate] = useState('');
  const [endDate, setEndDate] = useState('');
  const [report, setReport] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  const loadReport = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const res = await callBackend('sales_report', { startDate, endDate });
      setReport(res.data);
    } catch (err) {
      setError(err?.message || 'Could not load sales report from server.');
    } finally {
      setLoading(false);
    }
  }, [endDate, startDate]);

  useEffect(() => {
    loadReport();
  }, [loadReport]);

  const maxDailySale = useMemo(() => {
    const series = report?.dailySeries || [];
    return Math.max(1, ...series.map((d) => Number(d.sales || 0)));
  }, [report]);

  function handleExportCsv() {
    const filtered = bills.filter((b) => {
      const ts = b.createdAt || b.createdAtIso;
      if (!ts) return true;
      const d = (typeof ts?.toDate === 'function' ? ts.toDate() : new Date(ts))
        .toISOString()
        .slice(0, 10);
      if (startDate && d < startDate) return false;
      if (endDate && d > endDate) return false;
      return true;
    });
    exportBillsToCsv(filtered, `sales-report-${startDate || 'all'}-to-${endDate || 'today'}.csv`);
  }

  return (
    <div>
      <div className="page-header">
        <div>
          <h1 className="page-title">Sales Reports & Dashboard</h1>
          <p className="page-subtitle">
            Track today&apos;s revenue, monthly totals, top-selling footwear, and low-stock alerts
          </p>
        </div>
        <div className="header-actions">
          <button type="button" className="btn btn-primary" onClick={handleExportCsv}>
            <DownloadIcon size={18} />
            <span>Export Sales CSV</span>
          </button>
        </div>
      </div>

      <div className="card" style={{ marginBottom: 18 }}>
        <div style={{ display: 'flex', gap: 12, flexWrap: 'wrap', alignItems: 'end' }}>
          <div className="field">
            <label className="field-label" htmlFor="rep-from">
              From Date
            </label>
            <input
              id="rep-from"
              type="date"
              className="input"
              value={startDate}
              onChange={(e) => setStartDate(e.target.value)}
            />
          </div>
          <div className="field">
            <label className="field-label" htmlFor="rep-to">
              To Date
            </label>
            <input
              id="rep-to"
              type="date"
              className="input"
              value={endDate}
              onChange={(e) => setEndDate(e.target.value)}
            />
          </div>
          {(startDate || endDate) && (
            <button
              type="button"
              className="btn btn-outline"
              onClick={() => {
                setStartDate('');
                setEndDate('');
              }}
            >
              Show All Time
            </button>
          )}
        </div>
      </div>

      {error && (
        <div className="alert-banner alert-error" role="alert">
          <span style={{ display: 'inline-flex', alignItems: 'center', gap: 8 }}>
            <AlertIcon size={18} />
            <span>{error}</span>
          </span>
          <button type="button" className="btn btn-sm btn-outline" onClick={loadReport}>
            Retry
          </button>
        </div>
      )}

      {loading ? (
        <div className="card" style={{ textAlign: 'center', padding: 48 }}>
          <div className="spinner" />
          <p style={{ marginTop: 12, color: 'var(--color-text-secondary)' }}>
            Calculating sales report...
          </p>
        </div>
      ) : report ? (
        <>
          <div className="kpi-grid">
            <div className="kpi-card">
              <div className="kpi-label">Today&apos;s Sales</div>
              <div className="kpi-value" style={{ color: 'var(--color-primary)' }}>
                {formatINR(report.todaySales)}
              </div>
              <div className="field-helper">{report.todayBills} bills today</div>
            </div>
            <div className="kpi-card">
              <div className="kpi-label">This Month&apos;s Sales</div>
              <div className="kpi-value">{formatINR(report.monthSales)}</div>
              <div className="field-helper">{report.monthBills} bills this month</div>
            </div>
            <div className="kpi-card">
              <div className="kpi-label">
                {startDate || endDate ? 'Selected Period Bills' : 'Total Bills'}
              </div>
              <div className="kpi-value">{report.filteredBills}</div>
              <div className="field-helper">Sales: {formatINR(report.filteredSales)}</div>
            </div>
            <div className="kpi-card">
              <div className="kpi-label">Low-Stock Alerts</div>
              <div
                className="kpi-value"
                style={{
                  color:
                    report.lowStockItems.length > 0
                      ? 'var(--color-warning-text)'
                      : 'var(--color-success)',
                }}
              >
                {report.lowStockItems.length}
              </div>
              <div className="field-helper">Out of {report.totalProducts} products</div>
            </div>
          </div>

          <div
            style={{
              display: 'grid',
              gridTemplateColumns: 'minmax(0, 1.4fr) minmax(260px, 1fr)',
              gap: 20,
              marginBottom: 20,
            }}
          >
            {/* 14-Day Sales Chart */}
            <div className="card">
              <h2 style={{ margin: '0 0 16px', fontSize: '1.1rem', fontWeight: 700 }}>
                Last 14 Days Sales
              </h2>
              <div
                style={{
                  display: 'flex',
                  alignItems: 'flex-end',
                  gap: 8,
                  height: 180,
                  paddingTop: 12,
                }}
              >
                {(report.dailySeries || []).map((d) => {
                  const pct = Math.max(4, Math.round((Number(d.sales || 0) / maxDailySale) * 100));
                  return (
                    <div
                      key={d.date}
                      style={{
                        flex: 1,
                        display: 'flex',
                        flexDirection: 'column',
                        alignItems: 'center',
                        height: '100%',
                        justifyContent: 'flex-end',
                      }}
                      title={`${d.date}: ${formatINR(d.sales)}`}
                    >
                      <div
                        style={{
                          width: '100%',
                          maxWidth: 28,
                          height: `${d.sales > 0 ? pct : 3}%`,
                          background: d.sales > 0 ? 'var(--color-primary)' : 'var(--color-border)',
                          borderRadius: '6px 6px 0 0',
                        }}
                      />
                      <span
                        style={{
                          fontSize: '0.7rem',
                          color: 'var(--color-text-secondary)',
                          marginTop: 6,
                        }}
                      >
                        {d.label}
                      </span>
                    </div>
                  );
                })}
              </div>
            </div>

            {/* Payment Breakdown */}
            <div className="card">
              <h2 style={{ margin: '0 0 16px', fontSize: '1.1rem', fontWeight: 700 }}>
                Payment Mode Split
              </h2>
              {['Cash', 'UPI', 'Card'].map((mode) => (
                <div
                  key={mode}
                  style={{
                    display: 'flex',
                    justifyContent: 'space-between',
                    padding: '12px 0',
                    borderBottom: '1px solid var(--color-border)',
                  }}
                >
                  <span style={{ fontWeight: 600 }}>{mode}</span>
                  <strong>{formatINR(report.paymentBreakdown?.[mode] || 0)}</strong>
                </div>
              ))}
            </div>
          </div>

          <div
            style={{
              display: 'grid',
              gridTemplateColumns: 'repeat(auto-fit, minmax(340px, 1fr))',
              gap: 20,
            }}
          >
            {/* Top-Selling Products */}
            <div className="card" style={{ padding: 0, overflow: 'hidden' }}>
              <div style={{ padding: '16px 18px', borderBottom: '1px solid var(--color-border)' }}>
                <h2 style={{ margin: 0, fontSize: '1.1rem', fontWeight: 700 }}>
                  Top-Selling Products
                </h2>
              </div>
              {report.topProducts.length === 0 ? (
                <div className="empty-state">No sales recorded in this period yet.</div>
              ) : (
                <div className="table-wrap">
                  <table className="table">
                    <thead>
                      <tr>
                        <th>Product</th>
                        <th>Qty Sold</th>
                        <th>Revenue</th>
                      </tr>
                    </thead>
                    <tbody>
                      {report.topProducts.map((tp) => (
                        <tr key={tp.productId}>
                          <td>
                            <div style={{ fontWeight: 600 }}>{tp.name}</div>
                            <div style={{ fontSize: '0.82rem', color: 'var(--color-text-secondary)' }}>
                              {tp.category}
                            </div>
                          </td>
                          <td style={{ fontWeight: 700 }}>{tp.qtySold}</td>
                          <td style={{ fontWeight: 700 }}>{formatINR(tp.revenue)}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </div>

            {/* Low-Stock Items */}
            <div className="card" style={{ padding: 0, overflow: 'hidden' }}>
              <div style={{ padding: '16px 18px', borderBottom: '1px solid var(--color-border)' }}>
                <h2 style={{ margin: 0, fontSize: '1.1rem', fontWeight: 700 }}>
                  Low-Stock Items
                </h2>
              </div>
              {report.lowStockItems.length === 0 ? (
                <div className="empty-state">All items have healthy stock levels.</div>
              ) : (
                <div className="table-wrap">
                  <table className="table">
                    <thead>
                      <tr>
                        <th>Product</th>
                        <th>Stock</th>
                        <th>Status</th>
                      </tr>
                    </thead>
                    <tbody>
                      {report.lowStockItems.map((item) => (
                        <tr key={item.id}>
                          <td>
                            <div style={{ fontWeight: 600 }}>{item.name}</div>
                            <div style={{ fontSize: '0.82rem', color: 'var(--color-text-secondary)' }}>
                              {item.category}
                            </div>
                          </td>
                          <td style={{ fontWeight: 700 }}>{item.stock}</td>
                          <td>
                            {item.stock <= 0 ? (
                              <span className="badge badge-error">
                                <AlertIcon size={14} /> Out of stock
                              </span>
                            ) : (
                              <span className="badge badge-warning">
                                <AlertIcon size={14} /> Low (alert ≤ {item.lowStockLevel})
                              </span>
                            )}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </div>
          </div>
        </>
      ) : null}
    </div>
  );
}

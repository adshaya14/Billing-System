import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  computeDaySummaryFromFirestore,
  computeSalesReportFromFirestore,
} from '../services/posService';
import {
  exportBillsToCsv,
  exportJsonBackup,
  exportRowsToCsv,
  formatINR,
} from '../utils/format';
import { AlertIcon, DownloadIcon, PrinterIcon } from '../components/Icons';

export default function DashboardPage({
  bills,
  products,
  customers,
  onPrintDaySummary,
  onPrintReorderList,
}) {
  const [tab, setTab] = useState('overview'); // 'overview' | 'day-summary'
  const [startDate, setStartDate] = useState('');
  const [endDate, setEndDate] = useState('');
  const [report, setReport] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  const [summaryDate, setSummaryDate] = useState(() => new Date().toISOString().slice(0, 10));
  const [daySummary, setDaySummary] = useState(null);
  const [loadingDay, setLoadingDay] = useState(false);

  const loadReport = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const data = await computeSalesReportFromFirestore({
        startDate,
        endDate,
        productsHint: products,
      });
      setReport(data);
    } catch (err) {
      setError(err?.message || 'Could not calculate sales report.');
    } finally {
      setLoading(false);
    }
  }, [endDate, products, startDate]);

  const loadDaySummary = useCallback(async () => {
    setLoadingDay(true);
    setError('');
    try {
      const data = await computeDaySummaryFromFirestore(summaryDate);
      setDaySummary(data);
    } catch (err) {
      setError(err?.message || 'Could not load day summary.');
    } finally {
      setLoadingDay(false);
    }
  }, [summaryDate]);

  useEffect(() => {
    if (tab === 'overview') loadReport();
  }, [loadReport, tab]);

  useEffect(() => {
    if (tab === 'day-summary') loadDaySummary();
  }, [loadDaySummary, tab]);

  const maxDailySale = useMemo(() => {
    const series = report?.dailySeries || [];
    return Math.max(1, ...series.map((d) => Number(d.sales || 0)));
  }, [report]);

  function handleExportBillsCsv() {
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

  function handleExportProductsCsv() {
    exportRowsToCsv(
      ['Name', 'Category', 'Brand', 'Size', 'Color', 'Barcode', 'Cost Price', 'Selling Price', 'GST %', 'Stock', 'Low Stock Level'],
      products.map((p) => [
        p.name,
        p.category,
        p.brand,
        p.size,
        p.color,
        p.barcode,
        p.costPrice,
        p.sellingPrice,
        p.gstPercent,
        p.stock,
        p.lowStockLevel,
      ]),
      'products-backup.csv'
    );
  }

  function handleExportCustomersCsv() {
    exportRowsToCsv(
      ['Name', 'Mobile', 'Bills Count', 'Total Spent (INR)'],
      customers.map((c) => [c.name, c.mobile, c.billCount || 0, Number(c.totalSpent || 0).toFixed(2)]),
      'customers-backup.csv'
    );
  }

  function handleFullJsonBackup() {
    exportJsonBackup(
      {
        exportedAt: new Date().toISOString(),
        productsCount: products.length,
        billsCount: bills.length,
        customersCount: customers.length,
        products,
        bills,
        customers,
      },
      `kanaku-pos-backup-${new Date().toISOString().slice(0, 10)}.json`
    );
  }

  return (
    <div>
      <div className="page-header">
        <div>
          <h1 className="page-title">Reports & Day Summary</h1>
          <p className="page-subtitle">
            Sales analytics, daily closing register, category & cashier breakdown, and backups
          </p>
        </div>
        <div className="header-actions">
          <button type="button" className="btn btn-outline" onClick={handleExportProductsCsv}>
            <DownloadIcon size={16} />
            <span>Products CSV</span>
          </button>
          <button type="button" className="btn btn-outline" onClick={handleExportCustomersCsv}>
            <DownloadIcon size={16} />
            <span>Customers CSV</span>
          </button>
          <button type="button" className="btn btn-outline" onClick={handleFullJsonBackup}>
            <DownloadIcon size={16} />
            <span>JSON Backup</span>
          </button>
          <button type="button" className="btn btn-primary" onClick={handleExportBillsCsv}>
            <DownloadIcon size={16} />
            <span>Sales CSV</span>
          </button>
        </div>
      </div>

      <div className="tab-bar">
        <button
          type="button"
          className={`tab-btn ${tab === 'overview' ? 'active' : ''}`}
          onClick={() => setTab('overview')}
        >
          Sales Overview
        </button>
        <button
          type="button"
          className={`tab-btn ${tab === 'day-summary' ? 'active' : ''}`}
          onClick={() => setTab('day-summary')}
        >
          Day Summary (Closing Report)
        </button>
      </div>

      {error && (
        <div className="alert-banner alert-error" role="alert">
          <span style={{ display: 'inline-flex', alignItems: 'center', gap: 8 }}>
            <AlertIcon size={18} />
            <span>{error}</span>
          </span>
          <button
            type="button"
            className="btn btn-sm btn-outline"
            onClick={tab === 'overview' ? loadReport : loadDaySummary}
          >
            Retry
          </button>
        </div>
      )}

      {tab === 'day-summary' ? (
        <div>
          <div className="card" style={{ marginBottom: 18 }}>
            <div style={{ display: 'flex', gap: 12, flexWrap: 'wrap', alignItems: 'end', justifyContent: 'space-between' }}>
              <div className="field">
                <label className="field-label" htmlFor="day-summary-date">
                  Select Date
                </label>
                <input
                  id="day-summary-date"
                  type="date"
                  className="input"
                  value={summaryDate}
                  onChange={(e) => setSummaryDate(e.target.value)}
                />
              </div>
              <button
                type="button"
                className="btn btn-primary"
                disabled={!daySummary}
                onClick={() => onPrintDaySummary?.(daySummary)}
              >
                <PrinterIcon size={18} />
                <span>Print Day Summary</span>
              </button>
            </div>
          </div>

          {loadingDay ? (
            <div className="card" style={{ textAlign: 'center', padding: 48 }}>
              <div className="spinner" />
            </div>
          ) : daySummary ? (
            <>
              <div className="kpi-grid">
                <div className="kpi-card">
                  <div className="kpi-label">Gross Sales ({daySummary.paidBills} bills)</div>
                  <div className="kpi-value" style={{ color: 'var(--color-primary)' }}>
                    {formatINR(daySummary.totalSales)}
                  </div>
                  <div className="field-helper">
                    Discounts: {formatINR(daySummary.discountsGiven)}
                  </div>
                </div>
                <div className="kpi-card">
                  <div className="kpi-label">Returns ({daySummary.returnsCount})</div>
                  <div className="kpi-value" style={{ color: 'var(--color-warning-text)' }}>
                    -{formatINR(daySummary.returnsTotal)}
                  </div>
                  <div className="field-helper">
                    Cancelled bills: {daySummary.cancelledBills} ({formatINR(daySummary.cancelledTotal)})
                  </div>
                </div>
                <div className="kpi-card">
                  <div className="kpi-label">Net Sales</div>
                  <div className="kpi-value" style={{ color: 'var(--color-success)' }}>
                    {formatINR(daySummary.netSales)}
                  </div>
                  <div className="field-helper">
                    CGST {formatINR(daySummary.cgst)} + SGST {formatINR(daySummary.sgst)}
                  </div>
                </div>
                <div className="kpi-card">
                  <div className="kpi-label">Cash / UPI / Card</div>
                  <div style={{ marginTop: 8, fontSize: '0.94rem', display: 'flex', flexDirection: 'column', gap: 4 }}>
                    <div style={{ display: 'flex', justifyContent: 'space-between' }}>
                      <span>Cash</span>
                      <strong>{formatINR(daySummary.paymentBreakdown?.Cash || 0)}</strong>
                    </div>
                    <div style={{ display: 'flex', justifyContent: 'space-between' }}>
                      <span>UPI</span>
                      <strong>{formatINR(daySummary.paymentBreakdown?.UPI || 0)}</strong>
                    </div>
                    <div style={{ display: 'flex', justifyContent: 'space-between' }}>
                      <span>Card</span>
                      <strong>{formatINR(daySummary.paymentBreakdown?.Card || 0)}</strong>
                    </div>
                  </div>
                </div>
              </div>

              <div className="card" style={{ padding: 0, overflow: 'hidden', marginTop: 18 }}>
                <div style={{ padding: '16px 18px', borderBottom: '1px solid var(--color-border)' }}>
                  <h2 style={{ margin: 0, fontSize: '1.1rem', fontWeight: 700 }}>
                    Cashier / Staff Summary ({daySummary.date})
                  </h2>
                </div>
                {(daySummary.salesByStaff || []).length === 0 ? (
                  <div className="empty-state">No paid bills recorded on this date.</div>
                ) : (
                  <div className="table-wrap">
                    <table className="table">
                      <thead>
                        <tr>
                          <th>Cashier / Staff</th>
                          <th>Bills</th>
                          <th>Total Sales</th>
                        </tr>
                      </thead>
                      <tbody>
                        {daySummary.salesByStaff.map((s) => (
                          <tr key={s.cashierId}>
                            <td style={{ fontWeight: 600 }}>{s.name}</td>
                            <td>{s.bills}</td>
                            <td style={{ fontWeight: 700 }}>{formatINR(s.sales)}</td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )}
              </div>
            </>
          ) : null}
        </div>
      ) : (
        <>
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
                  <div className="field-helper">{report.todayBills} paid bills today</div>
                </div>
                <div className="kpi-card">
                  <div className="kpi-label">This Month&apos;s Sales</div>
                  <div className="kpi-value">{formatINR(report.monthSales)}</div>
                  <div className="field-helper">{report.monthBills} paid bills this month</div>
                </div>
                <div className="kpi-card">
                  <div className="kpi-label">
                    {startDate || endDate ? 'Net Selected Sales' : 'Net Total Sales'}
                  </div>
                  <div className="kpi-value">{formatINR(report.netFilteredSales ?? report.filteredSales)}</div>
                  <div className="field-helper">
                    {report.filteredBills} bills • Returns: {formatINR(report.returnsTotal || 0)}
                  </div>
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
                  <div className="field-helper">
                    Cancelled bills: {report.cancelledBills || 0}
                  </div>
                </div>
              </div>

              <div className="dashboard-chart-grid">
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

              {/* Phase 2: Category & Cashier Reports */}
              <div className="dashboard-tables-grid">
                <div className="card" style={{ padding: 0, overflow: 'hidden' }}>
                  <div style={{ padding: '16px 18px', borderBottom: '1px solid var(--color-border)' }}>
                    <h2 style={{ margin: 0, fontSize: '1.1rem', fontWeight: 700 }}>
                      Sales by Category
                    </h2>
                  </div>
                  {(report.salesByCategory || []).length === 0 ? (
                    <div className="empty-state">No category sales yet.</div>
                  ) : (
                    <div className="table-wrap">
                      <table className="table">
                        <thead>
                          <tr>
                            <th>Category</th>
                            <th>Qty</th>
                            <th>Revenue</th>
                          </tr>
                        </thead>
                        <tbody>
                          {report.salesByCategory.map((c) => (
                            <tr key={c.category}>
                              <td style={{ fontWeight: 600 }}>{c.category}</td>
                              <td>{c.qtySold}</td>
                              <td style={{ fontWeight: 700 }}>{formatINR(c.revenue)}</td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  )}
                </div>

                <div className="card" style={{ padding: 0, overflow: 'hidden' }}>
                  <div style={{ padding: '16px 18px', borderBottom: '1px solid var(--color-border)' }}>
                    <h2 style={{ margin: 0, fontSize: '1.1rem', fontWeight: 700 }}>
                      Sales by Staff
                    </h2>
                  </div>
                  {(report.salesByCashier || []).length === 0 ? (
                    <div className="empty-state">No cashier sales yet.</div>
                  ) : (
                    <div className="table-wrap">
                      <table className="table">
                        <thead>
                          <tr>
                            <th>Staff Member</th>
                            <th>Bills</th>
                            <th>Sales</th>
                          </tr>
                        </thead>
                        <tbody>
                          {report.salesByCashier.map((cs) => (
                            <tr key={cs.cashierId}>
                              <td style={{ fontWeight: 600 }}>{cs.name}</td>
                              <td>{cs.bills}</td>
                              <td style={{ fontWeight: 700 }}>{formatINR(cs.sales)}</td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  )}
                </div>
              </div>

              <div className="dashboard-tables-grid" style={{ marginBottom: 0 }}>
                <div className="card" style={{ padding: 0, overflow: 'hidden' }}>
                  <div style={{ padding: '16px 18px', borderBottom: '1px solid var(--color-border)' }}>
                    <h2 style={{ margin: 0, fontSize: '1.1rem', fontWeight: 700 }}>
                      Best-Selling Products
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

                <div className="card" style={{ padding: 0, overflow: 'hidden' }}>
                  <div style={{ padding: '16px 18px', borderBottom: '1px solid var(--color-border)' }}>
                    <h2 style={{ margin: 0, fontSize: '1.1rem', fontWeight: 700 }}>
                      Slowest-Selling Products
                    </h2>
                  </div>
                  {(report.slowestProducts || []).length === 0 ? (
                    <div className="empty-state">No products found.</div>
                  ) : (
                    <div className="table-wrap">
                      <table className="table">
                        <thead>
                          <tr>
                            <th>Product</th>
                            <th>Qty Sold</th>
                            <th>In Stock</th>
                          </tr>
                        </thead>
                        <tbody>
                          {report.slowestProducts.map((sp) => (
                            <tr key={sp.productId}>
                              <td>
                                <div style={{ fontWeight: 600 }}>{sp.name}</div>
                                <div style={{ fontSize: '0.82rem', color: 'var(--color-text-secondary)' }}>
                                  {sp.category}
                                </div>
                              </td>
                              <td>{sp.qtySold}</td>
                              <td>{sp.stock}</td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  )}
                </div>

                <div className="card" style={{ padding: 0, overflow: 'hidden' }}>
                  <div
                    style={{
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'space-between',
                      padding: '16px 18px',
                      borderBottom: '1px solid var(--color-border)',
                    }}
                  >
                    <h2 style={{ margin: 0, fontSize: '1.1rem', fontWeight: 700 }}>
                      Low-Stock Reorder List
                    </h2>
                    {report.lowStockItems.length > 0 && (
                      <button
                        type="button"
                        className="btn btn-sm btn-outline"
                        onClick={() => onPrintReorderList?.(report.lowStockItems)}
                      >
                        <PrinterIcon size={15} />
                        <span>Print</span>
                      </button>
                    )}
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
                                    <AlertIcon size={14} /> Low (≤ {item.lowStockLevel})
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
        </>
      )}
    </div>
  );
}

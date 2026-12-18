import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  fetchDashboardAnalytics,
  invalidateDashboardCache,
} from '../services/posService';
import { formatDateTime, formatINR } from '../utils/format';
import {
  AlertIcon,
  BarcodeIcon,
  BoxIcon,
  CartIcon,
  ChartIcon,
  LayersIcon,
  ReceiptIcon,
  RefreshIcon,
  RotateCcwIcon,
  SparklesIcon,
  TrendingUpIcon,
  UsersIcon,
} from '../components/Icons';

const RANGE_OPTIONS = [
  { key: 'today', label: 'Today' },
  { key: '7d', label: '7 days' },
  { key: '30d', label: '30 days' },
  { key: 'custom', label: 'Custom' },
];

const DONUT_COLORS = {
  Cash: '#0D7060',
  UPI: '#1AD3A4',
  Card: '#2563EB',
  Split: '#D97706',
};

function TrendBadge({ pct }) {
  const val = Number(pct || 0);
  const positive = val >= 0;
  return (
    <span className={`dash-trend-pill ${positive ? 'is-up' : 'is-down'}`}>
      {positive ? '▲' : '▼'} {Math.abs(val)}%
    </span>
  );
}

function SalesAreaChart({ series, isHourly }) {
  const [hoverIdx, setHoverIdx] = useState(null);
  const data = Array.isArray(series) ? series : [];

  const { points, areaPath, linePath, maxVal, stepX } = useMemo(() => {
    const w = 640;
    const h = 190;
    const padX = 24;
    const padTop = 18;
    const padBottom = 28;
    const plotW = w - padX * 2;
    const plotH = h - padTop - padBottom;
    const maxV = Math.max(100, ...data.map((d) => Number(d.sales || 0)));
    const count = Math.max(1, data.length);
    const dx = count > 1 ? plotW / (count - 1) : 0;

    const pts = data.map((d, i) => {
      const x = count === 1 ? padX + plotW / 2 : padX + i * dx;
      const y = padTop + plotH - (Number(d.sales || 0) / maxV) * plotH;
      return { ...d, x, y };
    });

    const line = pts
      .map((p, i) => `${i === 0 ? 'M' : 'L'} ${p.x.toFixed(1)} ${p.y.toFixed(1)}`)
      .join(' ');
    const area =
      pts.length > 0
        ? `${line} L ${pts[pts.length - 1].x.toFixed(1)} ${(padTop + plotH).toFixed(1)} L ${pts[0].x.toFixed(1)} ${(padTop + plotH).toFixed(1)} Z`
        : '';

    return { points: pts, areaPath: area, linePath: line, maxVal: maxV, stepX: dx };
  }, [data]);

  const activePoint = hoverIdx !== null ? points[hoverIdx] : null;
  const labelStride = points.length > 16 ? Math.ceil(points.length / 7) : points.length > 9 ? 2 : 1;

  if (data.length === 0) {
    return <div className="empty-state">No sales recorded for this range yet.</div>;
  }

  return (
    <div className="dash-chart-wrap">
      <div className="dash-chart-tooltip-bar">
        {activePoint ? (
          <span>
            <strong>{activePoint.label}</strong>: {formatINR(activePoint.sales)} ({activePoint.bills}{' '}
            {activePoint.bills === 1 ? 'bill' : 'bills'})
          </span>
        ) : (
          <span style={{ color: 'var(--color-text-secondary)' }}>
            {isHourly ? 'Hourly sales trend (8 AM – 10 PM)' : 'Daily sales trend'} • Peak{' '}
            {formatINR(maxVal)}
          </span>
        )}
      </div>

      <svg
        viewBox="0 0 640 190"
        className="dash-area-svg"
        role="img"
        aria-label="Sales overview chart"
        onMouseLeave={() => setHoverIdx(null)}
      >
        <defs>
          <linearGradient id="kanakuSalesGrad" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor="#0D7060" stopOpacity="0.28" />
            <stop offset="100%" stopColor="#1AD3A4" stopOpacity="0.02" />
          </linearGradient>
        </defs>

        {[0.25, 0.5, 0.75, 1].map((ratio) => {
          const y = 18 + (190 - 18 - 28) * (1 - ratio);
          return (
            <line
              key={ratio}
              x1="24"
              y1={y}
              x2="616"
              y2={y}
              stroke="var(--color-border)"
              strokeDasharray="4 4"
              strokeWidth="1"
            />
          );
        })}

        {areaPath && <path d={areaPath} fill="url(#kanakuSalesGrad)" />}
        {linePath && (
          <path
            d={linePath}
            fill="none"
            stroke="var(--color-primary)"
            strokeWidth="2.5"
            strokeLinecap="round"
            strokeLinejoin="round"
          />
        )}

        {points.map((pt, idx) => {
          const isHovered = hoverIdx === idx;
          const showLabel = idx === 0 || idx === points.length - 1 || idx % labelStride === 0;
          return (
            <g key={pt.key}>
              {showLabel && (
                <text
                  x={pt.x}
                  y={180}
                  textAnchor="middle"
                  fontSize="10.5"
                  fill="var(--color-text-secondary)"
                >
                  {pt.label}
                </text>
              )}
              <circle
                cx={pt.x}
                cy={pt.y}
                r={isHovered ? 5.5 : 3.2}
                fill={isHovered ? 'var(--color-accent)' : 'var(--color-primary)'}
                stroke="var(--color-surface)"
                strokeWidth="1.5"
              />
              <rect
                x={Math.max(12, pt.x - Math.max(14, stepX / 2))}
                y={10}
                width={Math.max(28, stepX || 32)}
                height={155}
                fill="transparent"
                style={{ cursor: 'pointer' }}
                onMouseEnter={() => setHoverIdx(idx)}
                onClick={() => setHoverIdx(idx)}
              />
            </g>
          );
        })}
      </svg>
    </div>
  );
}

function PaymentDonutChart({ breakdown }) {
  const entries = useMemo(() => {
    const items = ['Cash', 'UPI', 'Card', 'Split'].map((mode) => ({
      mode,
      amount: Number(breakdown?.[mode] || 0),
      color: DONUT_COLORS[mode],
    }));
    const total = items.reduce((s, x) => s + x.amount, 0);
    return { items, total };
  }, [breakdown]);

  const radius = 54;
  const circumference = 2 * Math.PI * radius;
  let accumulated = 0;

  return (
    <div className="dash-donut-layout">
      <div className="dash-donut-svg-wrap">
        <svg viewBox="0 0 140 140" className="dash-donut-svg" role="img" aria-label="Payment methods chart">
          <circle
            cx="70"
            cy="70"
            r={radius}
            fill="none"
            stroke="var(--color-border)"
            strokeWidth="18"
          />
          {entries.total > 0 &&
            entries.items.map((item) => {
              if (item.amount <= 0) return null;
              const frac = item.amount / entries.total;
              const dash = frac * circumference;
              const gap = circumference - dash;
              const offset = -accumulated * circumference;
              accumulated += frac;
              return (
                <circle
                  key={item.mode}
                  cx="70"
                  cy="70"
                  r={radius}
                  fill="none"
                  stroke={item.color}
                  strokeWidth="18"
                  strokeDasharray={`${dash.toFixed(2)} ${gap.toFixed(2)}`}
                  strokeDashoffset={offset.toFixed(2)}
                  transform="rotate(-90 70 70)"
                />
              );
            })}
        </svg>
        <div className="dash-donut-center">
          <span className="dash-donut-center-label">Total</span>
          <strong className="dash-donut-center-val">{formatINR(entries.total)}</strong>
        </div>
      </div>

      <div className="dash-donut-legend">
        {entries.items.map((item) => {
          const pct = entries.total > 0 ? Math.round((item.amount / entries.total) * 100) : 0;
          return (
            <div key={item.mode} className="dash-donut-legend-row">
              <span className="dash-legend-left">
                <span className="dash-dot" style={{ background: item.color }} />
                <span>{item.mode}</span>
              </span>
              <span className="dash-legend-right">
                <strong>{formatINR(item.amount)}</strong>
                <span className="dash-legend-pct">{pct}%</span>
              </span>
            </div>
          );
        })}
      </div>
    </div>
  );
}

function MiniSparkline({ values = [] }) {
  const max = Math.max(1, ...values.map((v) => Number(v || 0)));
  const w = 110;
  const h = 34;
  const pts = values
    .map((v, i) => {
      const x = values.length > 1 ? (i / (values.length - 1)) * w : w / 2;
      const y = h - 4 - ((Number(v || 0) / max) * (h - 8));
      return `${x.toFixed(1)},${y.toFixed(1)}`;
    })
    .join(' ');

  return (
    <svg width={w} height={h} viewBox={`0 0 ${w} ${h}`} aria-hidden="true">
      <polyline
        fill="none"
        stroke="var(--color-accent)"
        strokeWidth="2.4"
        strokeLinecap="round"
        strokeLinejoin="round"
        points={pts}
      />
    </svg>
  );
}

export default function DashboardHomePage({
  products = [],
  bills = [],
  userProfile,
  onNavigate,
}) {
  const role = userProfile?.role || 'cashier';
  const canView = role === 'admin' || role === 'manager';

  const [rangeKey, setRangeKey] = useState('7d');
  const [customStart, setCustomStart] = useState(() => new Date().toISOString().slice(0, 10));
  const [customEnd, setCustomEnd] = useState(() => new Date().toISOString().slice(0, 10));
  const [topMode, setTopMode] = useState('revenue'); // 'revenue' | 'qty'
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  // Invalidate cache if live bills count changes during active session
  const billSignal = `${bills.length}-${bills.filter((b) => b.status === 'Cancelled').length}`;

  const loadAnalytics = useCallback(
    async (forceRefresh = false) => {
      if (!canView) return;
      if (!data) setLoading(true);
      setError('');
      try {
        const res = await fetchDashboardAnalytics({
          rangeKey,
          customStart,
          customEnd,
          productsHint: products,
          forceRefresh,
        });
        setData(res);
      } catch (err) {
        setError(err?.message || 'Could not load dashboard metrics.');
      } finally {
        setLoading(false);
      }
    },
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [canView, rangeKey, customStart, customEnd, products]
  );

  useEffect(() => {
    loadAnalytics(false);
  }, [loadAnalytics]);

  useEffect(() => {
    if (!billSignal) return;
    invalidateDashboardCache();
    loadAnalytics(false);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [billSignal]);

  if (!canView) {
    return null;
  }

  const topList =
    topMode === 'qty'
      ? data?.topProductsByQty || []
      : data?.topProductsByRevenue || [];
  const maxTopVal = Math.max(
    1,
    ...topList.map((p) => (topMode === 'qty' ? Number(p.qtySold || 0) : Number(p.revenue || 0)))
  );
  const maxCatRev = Math.max(
    1,
    ...(data?.categoryBreakdown || []).map((c) => Number(c.revenue || 0))
  );

  return (
    <div className="dash-page">
      {/* MOBILE HOME HERO (phones below 768px) */}
      <section className="mobile-home-hero" aria-label="Mobile shop summary">
        <div className="mobile-today-card">
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 10 }}>
            <div>
              <div className="mobile-today-eyebrow">Today&apos;s Summary</div>
              <div className="mobile-today-val">
                {data ? formatINR(data.todaySummary?.sales || 0) : '—'}
              </div>
              <div className="mobile-today-sub">
                {data ? `${data.todaySummary?.bills || 0} paid bills today` : 'Loading...'}
              </div>
            </div>
            <MiniSparkline values={data?.last7Sparkline || [0, 0, 0, 0, 0, 0, 0]} />
          </div>
        </div>

        <div className="mobile-quick-grid">
          <button
            type="button"
            className="mobile-quick-tile is-primary"
            onClick={() => onNavigate('billing')}
          >
            <CartIcon size={22} />
            <span>Scan and Bill</span>
          </button>
          <button
            type="button"
            className="mobile-quick-tile"
            onClick={() => onNavigate('products')}
          >
            <BoxIcon size={22} />
            <span>Products</span>
          </button>
          <button
            type="button"
            className="mobile-quick-tile"
            onClick={() => onNavigate('customers')}
          >
            <UsersIcon size={22} />
            <span>Customers</span>
          </button>
          <button
            type="button"
            className="mobile-quick-tile"
            onClick={() => onNavigate('reports')}
          >
            <ChartIcon size={22} />
            <span>Reports</span>
          </button>
          <button
            type="button"
            className="mobile-quick-tile"
            onClick={() => onNavigate('returns')}
          >
            <RotateCcwIcon size={22} />
            <span>Returns</span>
          </button>
          <button
            type="button"
            className="mobile-quick-tile"
            onClick={() => onNavigate('labels')}
          >
            <BarcodeIcon size={22} />
            <span>Barcodes</span>
          </button>
        </div>

        {data && data.lowStockItems.length > 0 && (
          <div className="mobile-low-stock-strip" role="status">
            <div style={{ display: 'flex', alignItems: 'center', gap: 8, minWidth: 0 }}>
              <AlertIcon size={18} />
              <span style={{ fontWeight: 600, fontSize: '0.86rem', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                {data.lowStockItems.length} low stock • {data.lowStockItems[0].name} ({data.lowStockItems[0].stock} left)
              </span>
            </div>
            <button
              type="button"
              className="btn btn-sm btn-primary"
              style={{ flexShrink: 0, minHeight: 34 }}
              onClick={() => onNavigate('stock')}
            >
              Stock In
            </button>
          </div>
        )}
      </section>

      {/* DESKTOP & GENERAL HEADER + DATE CHIPS */}
      <div className="page-header" style={{ marginBottom: 16 }}>
        <div>
          <h1 className="page-title">Shop Dashboard</h1>
          <p className="page-subtitle">
            Live store performance, sales trends, stock alerts, and rule-based insights
          </p>
        </div>

        <div className="dash-controls">
          <div className="dash-range-chips" role="group" aria-label="Date range">
            {RANGE_OPTIONS.map((opt) => (
              <button
                key={opt.key}
                type="button"
                className={`chip ${rangeKey === opt.key ? 'selected' : ''}`}
                style={{ minHeight: 38, padding: '6px 14px', fontSize: '0.88rem' }}
                onClick={() => setRangeKey(opt.key)}
              >
                {opt.label}
              </button>
            ))}
          </div>

          <button
            type="button"
            className="btn btn-sm btn-outline"
            onClick={() => loadAnalytics(true)}
            title="Refresh metrics"
          >
            <RefreshIcon size={15} />
            <span>Refresh</span>
          </button>
        </div>
      </div>

      {rangeKey === 'custom' && (
        <div className="card" style={{ marginBottom: 16, padding: 14 }}>
          <div style={{ display: 'flex', gap: 12, flexWrap: 'wrap', alignItems: 'end' }}>
            <div className="field">
              <label className="field-label" htmlFor="dash-from">
                From Date
              </label>
              <input
                id="dash-from"
                type="date"
                className="input"
                value={customStart}
                onChange={(e) => setCustomStart(e.target.value)}
              />
            </div>
            <div className="field">
              <label className="field-label" htmlFor="dash-to">
                To Date
              </label>
              <input
                id="dash-to"
                type="date"
                className="input"
                value={customEnd}
                onChange={(e) => setCustomEnd(e.target.value)}
              />
            </div>
          </div>
        </div>
      )}

      {error && (
        <div className="alert-banner alert-error" role="alert">
          <span style={{ display: 'inline-flex', alignItems: 'center', gap: 8 }}>
            <AlertIcon size={18} />
            <span>{error}</span>
          </span>
          <button type="button" className="btn btn-sm btn-outline" onClick={() => loadAnalytics(true)}>
            Retry
          </button>
        </div>
      )}

      {loading && !data ? (
        <div aria-busy="true" aria-label="Loading dashboard">
          <div className="kpi-grid">
            {[1, 2, 3, 4].map((n) => (
              <div key={n} className="kpi-card">
                <div className="skeleton skeleton-text" style={{ width: '50%' }} />
                <div className="skeleton skeleton-title" style={{ marginTop: 12 }} />
                <div className="skeleton skeleton-text" style={{ width: '70%', marginTop: 10 }} />
              </div>
            ))}
          </div>
          <div className="dashboard-chart-grid">
            <div className="card">
              <div className="skeleton skeleton-block" style={{ height: 210 }} />
            </div>
            <div className="card">
              <div className="skeleton skeleton-block" style={{ height: 210 }} />
            </div>
          </div>
        </div>
      ) : data ? (
        <>
          {/* 4 STAT CARDS */}
          <div className="kpi-grid">
            <div className="kpi-card">
              <div className="dash-kpi-top">
                <span className="kpi-label">Total Sales</span>
                <TrendBadge pct={data.kpis.salesTrendPct} />
              </div>
              <div className="kpi-value" style={{ color: 'var(--color-primary)' }}>
                {formatINR(data.kpis.totalSales)}
              </div>
              <div className="field-helper">
                Prev period: {formatINR(data.kpis.prevTotalSales)}
              </div>
            </div>

            <div className="kpi-card">
              <div className="dash-kpi-top">
                <span className="kpi-label">Bills</span>
                <TrendBadge pct={data.kpis.billsTrendPct} />
              </div>
              <div className="kpi-value">{data.kpis.billsCount}</div>
              <div className="field-helper">
                Prev: {data.kpis.prevBillsCount} • Cancelled: {data.kpis.cancelledCount}
              </div>
            </div>

            <div className="kpi-card">
              <div className="dash-kpi-top">
                <span className="kpi-label">Customers</span>
                <TrendBadge pct={data.kpis.customersTrendPct} />
              </div>
              <div className="kpi-value">{data.kpis.customersCount}</div>
              <div className="field-helper">
                Prev period: {data.kpis.prevCustomersCount} served
              </div>
            </div>

            <div className="kpi-card">
              <div className="dash-kpi-top">
                <span className="kpi-label">Estimated Profit</span>
                <TrendBadge pct={data.kpis.profitTrendPct} />
              </div>
              <div className="kpi-value" style={{ color: 'var(--color-success)' }}>
                {formatINR(data.kpis.estimatedProfit)}
              </div>
              <div className="field-helper">
                {data.kpis.profitCoveragePct > 0
                  ? `${data.kpis.profitCoveragePct}% of sales with cost price`
                  : 'Add cost prices to products for profit'}
              </div>
            </div>
          </div>

          {/* SALES OVERVIEW + PAYMENT DONUT */}
          <div className="dashboard-chart-grid">
            <div className="card">
              <div className="dash-card-head">
                <div>
                  <h2 className="dash-card-title">Sales Overview</h2>
                  <span className="field-helper">
                    {data.curStart === data.curEnd
                      ? `Today (${data.curStart})`
                      : `${data.curStart} to ${data.curEnd}`}
                  </span>
                </div>
                <TrendingUpIcon size={20} />
              </div>
              <SalesAreaChart series={data.salesSeries} isHourly={data.isHourly} />
            </div>

            <div className="card">
              <div className="dash-card-head">
                <div>
                  <h2 className="dash-card-title">Payment Methods</h2>
                  <span className="field-helper">Cash, UPI, Card & Split</span>
                </div>
              </div>
              <PaymentDonutChart breakdown={data.paymentBreakdown} />
            </div>
          </div>

          {/* TOP PRODUCTS + CATEGORY SALES + SMART INSIGHTS */}
          <div className="dash-3col-grid">
            <div className="card">
              <div className="dash-card-head">
                <h2 className="dash-card-title">Top Products</h2>
                <div className="dash-mini-toggle" role="group" aria-label="Sort top products">
                  <button
                    type="button"
                    className={topMode === 'revenue' ? 'is-active' : ''}
                    onClick={() => setTopMode('revenue')}
                  >
                    Revenue
                  </button>
                  <button
                    type="button"
                    className={topMode === 'qty' ? 'is-active' : ''}
                    onClick={() => setTopMode('qty')}
                  >
                    Qty
                  </button>
                </div>
              </div>

              {topList.length === 0 ? (
                <div className="empty-state" style={{ padding: 24 }}>
                  No product sales in this period yet.
                </div>
              ) : (
                <div className="dash-bar-list">
                  {topList.map((p) => {
                    const val = topMode === 'qty' ? Number(p.qtySold || 0) : Number(p.revenue || 0);
                    const pct = Math.max(6, Math.round((val / maxTopVal) * 100));
                    return (
                      <div key={p.productId} className="dash-bar-item">
                        <div className="dash-bar-meta">
                          <span className="dash-bar-name">{p.name}</span>
                          <strong className="dash-bar-num">
                            {topMode === 'qty' ? `${p.qtySold} sold` : formatINR(p.revenue)}
                          </strong>
                        </div>
                        <div className="dash-bar-track">
                          <div className="dash-bar-fill" style={{ width: `${pct}%` }} />
                        </div>
                        <div className="dash-bar-sub">
                          {p.category} • {topMode === 'qty' ? formatINR(p.revenue) : `${p.qtySold} sold`}
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>

            <div className="card">
              <div className="dash-card-head">
                <h2 className="dash-card-title">Sales by Category</h2>
                <span className="field-helper">Revenue share</span>
              </div>
              {(data.categoryBreakdown || []).length === 0 ? (
                <div className="empty-state" style={{ padding: 24 }}>
                  No category sales recorded yet.
                </div>
              ) : (
                <div className="dash-bar-list">
                  {data.categoryBreakdown.map((c) => {
                    const pct = Math.max(6, Math.round((Number(c.revenue || 0) / maxCatRev) * 100));
                    return (
                      <div key={c.category} className="dash-bar-item">
                        <div className="dash-bar-meta">
                          <span className="dash-bar-name">{c.category}</span>
                          <strong className="dash-bar-num">{formatINR(c.revenue)}</strong>
                        </div>
                        <div className="dash-bar-track">
                          <div className="dash-bar-fill is-accent" style={{ width: `${pct}%` }} />
                        </div>
                        <div className="dash-bar-sub">{c.qtySold} units sold</div>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>

            <div className="card dash-insights-card">
              <div className="dash-card-head">
                <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                  <span style={{ color: 'var(--color-primary)', display: 'inline-flex' }}>
                    <SparklesIcon size={18} />
                  </span>
                  <h2 className="dash-card-title">Smart Insights</h2>
                </div>
                <span className="badge badge-info">Auto rules</span>
              </div>

              {data.smartInsights.length === 0 ? (
                <div className="empty-state" style={{ padding: 24 }}>
                  Create a few bills to unlock shop insights.
                </div>
              ) : (
                <div className="dash-insights-list">
                  {data.smartInsights.map((ins, i) => (
                    <div key={`${i}-${ins.text.slice(0, 12)}`} className={`dash-insight-row is-${ins.type}`}>
                      <div className="dash-insight-text">
                        {ins.text}
                        {ins.metaAmount ? ` — ${formatINR(ins.metaAmount)}` : ''}
                      </div>
                      {ins.actionPage && (
                        <button
                          type="button"
                          className="btn btn-sm btn-outline"
                          style={{ minHeight: 30, fontSize: '0.78rem', flexShrink: 0 }}
                          onClick={() => onNavigate(ins.actionPage)}
                        >
                          {ins.actionLabel}
                        </button>
                      )}
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>

          {/* RECENT INVOICES + LOW STOCK PANEL */}
          <div className="dashboard-chart-grid" style={{ marginBottom: 0 }}>
            <div className="card" style={{ padding: 0, overflow: 'hidden' }}>
              <div className="dash-card-head" style={{ padding: '16px 18px', borderBottom: '1px solid var(--color-border)', marginBottom: 0 }}>
                <h2 className="dash-card-title">Recent Invoices</h2>
                <button
                  type="button"
                  className="btn btn-sm btn-outline"
                  onClick={() => onNavigate('bills')}
                >
                  <span>View all</span>
                </button>
              </div>

              {data.recentInvoices.length === 0 ? (
                <div className="empty-state" style={{ padding: 28 }}>
                  No invoices in this date range yet.
                </div>
              ) : (
                <>
                  <div className="table-wrap desktop-table-only">
                    <table className="table">
                      <thead>
                        <tr>
                          <th>Bill No</th>
                          <th>Customer</th>
                          <th>Payment</th>
                          <th>Amount</th>
                          <th>Status</th>
                        </tr>
                      </thead>
                      <tbody>
                        {data.recentInvoices.map((b) => (
                          <tr key={b.id}>
                            <td style={{ fontWeight: 700 }}>{b.billNumber}</td>
                            <td>
                              <div>{b.customerName || 'Walk-in'}</div>
                              <div style={{ fontSize: '0.78rem', color: 'var(--color-text-secondary)' }}>
                                {formatDateTime(b.createdAt || b.createdAtIso)}
                              </div>
                            </td>
                            <td>{b.paymentMode || 'Cash'}</td>
                            <td style={{ fontWeight: 700 }}>{formatINR(b.total)}</td>
                            <td>
                              <span
                                className={`badge ${
                                  b.status === 'Cancelled' ? 'badge-error' : 'badge-success'
                                }`}
                              >
                                {b.status || 'Paid'}
                              </span>
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>

                  <div className="mobile-cards-list">
                    {data.recentInvoices.slice(0, 5).map((b) => (
                      <div key={b.id} className="mobile-list-card">
                        <div className="mobile-list-row">
                          <strong>{b.billNumber}</strong>
                          <strong>{formatINR(b.total)}</strong>
                        </div>
                        <div className="mobile-list-row">
                          <span style={{ fontSize: '0.84rem', color: 'var(--color-text-secondary)' }}>
                            {b.customerName || 'Walk-in'} • {b.paymentMode || 'Cash'}
                          </span>
                          <span
                            className={`badge ${
                              b.status === 'Cancelled' ? 'badge-error' : 'badge-success'
                            }`}
                          >
                            {b.status || 'Paid'}
                          </span>
                        </div>
                      </div>
                    ))}
                  </div>
                </>
              )}
            </div>

            <div className="card" style={{ padding: 0, overflow: 'hidden' }}>
              <div className="dash-card-head" style={{ padding: '16px 18px', borderBottom: '1px solid var(--color-border)', marginBottom: 0 }}>
                <div>
                  <h2 className="dash-card-title">Low Stock Alert</h2>
                  <span className="field-helper">
                    {data.lowStockItems.length} item{data.lowStockItems.length === 1 ? '' : 's'} to reorder
                  </span>
                </div>
                <button
                  type="button"
                  className="btn btn-sm btn-primary"
                  onClick={() => onNavigate('stock')}
                >
                  <LayersIcon size={15} />
                  <span>Stock In</span>
                </button>
              </div>

              {data.lowStockItems.length === 0 ? (
                <div className="empty-state" style={{ padding: 28 }}>
                  All products have healthy stock levels.
                </div>
              ) : (
                <div style={{ maxHeight: 340, overflowY: 'auto' }}>
                  {data.lowStockItems.slice(0, 12).map((item) => (
                    <div key={item.id} className="dash-low-stock-row">
                      <div style={{ minWidth: 0 }}>
                        <div style={{ fontWeight: 600, fontSize: '0.9rem', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                          {item.name}
                        </div>
                        <div style={{ fontSize: '0.78rem', color: 'var(--color-text-secondary)' }}>
                          {item.category}{item.size ? ` • Size ${item.size}` : ''}
                        </div>
                      </div>
                      <span
                        className={`badge ${item.stock <= 0 ? 'badge-error' : 'badge-warning'}`}
                        style={{ flexShrink: 0 }}
                      >
                        {item.stock <= 0 ? 'Out of stock' : `${item.stock} left`}
                      </span>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>
        </>
      ) : null}
    </div>
  );
}

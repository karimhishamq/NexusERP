import React, { useEffect, useState } from 'react';
import { dataService } from '../services/dataService';

// v1.0001354: Finance Dashboard. One pie slice per order (the server sorts them, first match wins:
// fully paid -> overdue -> partially paid -> not due). Clicking a slice opens Finance > Orders filtered to its orders.
export type FinanceSliceKey = 'fully_paid' | 'overdue' | 'partially_paid' | 'not_due';
export interface FinanceDashboardFilter { slice: FinanceSliceKey; label: string; orderIds: string[] }

const SLICES: { key: FinanceSliceKey; label: string; color: string; hint: string }[] = [
  { key: 'fully_paid', label: 'Fully paid', color: '#16a34a', hint: 'order value' },
  { key: 'overdue', label: 'Overdue', color: '#dc2626', hint: 'still owed' },
  { key: 'partially_paid', label: 'Partially paid', color: '#d97706', hint: 'still owed' },
  { key: 'not_due', label: 'Not due', color: '#2563eb', hint: 'still owed' },
];

const fmt = (n: number) => n.toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 });

const arcPath = (cx: number, cy: number, r: number, start: number, end: number) => {
  const p = (a: number) => [cx + r * Math.sin(a), cy - r * Math.cos(a)];
  const [x1, y1] = p(start); const [x2, y2] = p(end);
  return `M ${cx} ${cy} L ${x1} ${y1} A ${r} ${r} 0 ${end - start > Math.PI ? 1 : 0} 1 ${x2} ${y2} Z`;
};

interface Props { refreshKey?: number; onSliceClick: (f: FinanceDashboardFilter) => void }

const FinanceDashboard: React.FC<Props> = ({ refreshKey, onSliceClick }) => {
  const [data, setData] = useState<Awaited<ReturnType<typeof dataService.getFinanceDashboard>> | null>(null);
  const [error, setError] = useState('');
  const [hover, setHover] = useState<FinanceSliceKey | null>(null);

  useEffect(() => {
    let alive = true;
    setError('');
    dataService.getFinanceDashboard().then(d => { if (alive) setData(d); }).catch(e => { if (alive) setError(e.message || String(e)); });
    return () => { alive = false; };
  }, [refreshKey]);

  if (error) return <div className="p-8 text-rose-600 font-bold" data-testid="finance-dashboard-error">{error}</div>;
  if (!data) return <div className="p-8 text-slate-400">Loading…</div>;

  const total = SLICES.reduce((s, x) => s + data.slices[x.key].amount, 0);
  const open = (key: FinanceSliceKey, label: string) => onSliceClick({ slice: key, label, orderIds: data.slices[key].orderIds });

  let angle = 0;
  const arcs = SLICES.filter(x => data.slices[x.key].amount > 0).map(x => {
    const share = data.slices[x.key].amount / total;
    const start = angle; angle += share * 2 * Math.PI;
    return { ...x, start, end: angle, share };
  });

  return (
    <div className="p-4 md:p-8 max-w-[1200px] mx-auto" data-testid="finance-dashboard">
      <h1 className="text-2xl font-black text-slate-800 uppercase tracking-tight mb-1">Finance Dashboard</h1>
      <p className="text-xs text-slate-500 mb-6">Customer orders by payment state, in {data.currency} (incl. VAT, minus 1% WHT where it applies). Fully paid shows the order value; the other slices show the amount still owed. Click a slice to open those orders in Finance Operations.</p>
      <div className="bg-white rounded-2xl border border-slate-200 p-6 flex flex-col md:flex-row items-center gap-10">
        <svg viewBox="0 0 220 220" className="w-72 h-72 shrink-0" role="img" aria-label="Orders by payment state">
          {total <= 0 && <circle cx="110" cy="110" r="100" fill="#e2e8f0" />}
          {arcs.length === 1 && <circle cx="110" cy="110" r={hover === arcs[0].key ? 106 : 100} fill={arcs[0].color} className="cursor-pointer" onMouseEnter={() => setHover(arcs[0].key)} onMouseLeave={() => setHover(null)} onClick={() => open(arcs[0].key, arcs[0].label)}><title>{arcs[0].label}: 100%</title></circle>}
          {arcs.length > 1 && arcs.map(a => (
            <path key={a.key} d={arcPath(110, 110, hover === a.key ? 106 : 100, a.start, a.end)} fill={a.color} stroke="#fff" strokeWidth="2"
              className="cursor-pointer transition-all" onMouseEnter={() => setHover(a.key)} onMouseLeave={() => setHover(null)} onClick={() => open(a.key, a.label)}
              data-testid={`finance-slice-${a.key}`}>
              <title>{`${a.label}: ${(a.share * 100).toFixed(1)}%`}</title>
            </path>
          ))}
        </svg>
        <div className="flex-1 w-full space-y-2">
          {SLICES.map(x => {
            const s = data.slices[x.key];
            return (
              <button key={x.key} type="button" onClick={() => open(x.key, x.label)} disabled={s.count === 0}
                onMouseEnter={() => setHover(x.key)} onMouseLeave={() => setHover(null)}
                className={`w-full flex items-center gap-3 p-3 rounded-xl border text-left transition-colors ${hover === x.key ? 'border-slate-400 bg-slate-50' : 'border-slate-100'} disabled:opacity-50 disabled:cursor-default`}
                data-testid={`finance-legend-${x.key}`}>
                <span className="w-4 h-4 rounded" style={{ background: x.color }} />
                <span className="flex-1">
                  <span className="block text-sm font-black text-slate-800">{x.label}</span>
                  <span className="block text-[11px] text-slate-500">{s.count} order{s.count === 1 ? '' : 's'} · {x.hint}</span>
                </span>
                <span className="text-right">
                  <span className="block text-sm font-black text-slate-800">{fmt(s.amount)} {data.currency}</span>
                  <span className="block text-[11px] text-slate-500">{total > 0 ? ((s.amount / total) * 100).toFixed(1) : '0.0'}%</span>
                </span>
              </button>
            );
          })}
        </div>
      </div>
    </div>
  );
};

export default FinanceDashboard;

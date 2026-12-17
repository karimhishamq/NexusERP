import React, { useEffect, useState } from 'react';
import { dataService } from '../services/dataService';
import { useLanguage, LanguageProvider } from '../contexts/LanguageContext';
import { LanguageToggle } from './LanguageToggle';

// v1.0001354: Finance Dashboard. One pie slice per order (the server sorts them, first match wins:
// fully paid -> overdue -> partially paid -> not due). Clicking a slice opens Finance > Orders filtered to its orders.
// v1.0001355: English / Arabic (locales/translations.ts financeDashboard), own language switch like the other modules.
export type FinanceSliceKey = 'fully_paid' | 'overdue' | 'partially_paid' | 'not_due';
export interface FinanceDashboardFilter { slice: FinanceSliceKey; label: string; orderIds: string[] }

const SLICES: { key: FinanceSliceKey; color: string; hint: 'hintValue' | 'hintOwed' }[] = [
  { key: 'fully_paid', color: '#16a34a', hint: 'hintValue' },
  { key: 'overdue', color: '#dc2626', hint: 'hintOwed' },
  { key: 'partially_paid', color: '#d97706', hint: 'hintOwed' },
  { key: 'not_due', color: '#2563eb', hint: 'hintOwed' },
];

const arcPath = (cx: number, cy: number, r: number, start: number, end: number) => {
  const p = (a: number) => [cx + r * Math.sin(a), cy - r * Math.cos(a)];
  const [x1, y1] = p(start); const [x2, y2] = p(end);
  return `M ${cx} ${cy} L ${x1} ${y1} A ${r} ${r} 0 ${end - start > Math.PI ? 1 : 0} 1 ${x2} ${y2} Z`;
};

interface Props { refreshKey?: number; onSliceClick: (f: FinanceDashboardFilter) => void }

const FinanceDashboardInner: React.FC<Props> = ({ refreshKey, onSliceClick }) => {
  const { t, language } = useLanguage();
  const isAr = language === 'ar';
  const [data, setData] = useState<Awaited<ReturnType<typeof dataService.getFinanceDashboard>> | null>(null);
  const [error, setError] = useState<{ en: string; ar?: string } | null>(null);
  const [hover, setHover] = useState<FinanceSliceKey | null>(null);

  useEffect(() => {
    let alive = true;
    setError(null);
    dataService.getFinanceDashboard().then(d => { if (alive) setData(d); }).catch((e: any) => { if (alive) setError({ en: e.message || String(e), ar: e.errorAr }); });
    return () => { alive = false; };
  }, [refreshKey]);

  const fmt = (n: number) => n.toLocaleString(isAr ? 'ar-EG' : undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  const pct = (n: number) => n.toLocaleString(isAr ? 'ar-EG' : undefined, { minimumFractionDigits: 1, maximumFractionDigits: 1 }) + '%';
  const label = (k: FinanceSliceKey) => t(`financeDashboard.slices.${k}`);
  const currency = data ? (isAr && data.currency === 'L.E.' ? 'ج.م' : data.currency) : '';

  const header = (
    <div className="flex items-center gap-4 mb-1">
      <LanguageToggle />
      <h1 className="text-2xl font-black text-slate-800 uppercase tracking-tight">{t('financeDashboard.title')}</h1>
    </div>
  );

  if (error) return <div className="p-4 md:p-8 max-w-[1200px] mx-auto" dir={isAr ? 'rtl' : 'ltr'}>{header}<div className="mt-6 text-rose-600 font-bold" data-testid="finance-dashboard-error">{isAr && error.ar ? error.ar : error.en}</div></div>;
  if (!data) return <div className="p-4 md:p-8 max-w-[1200px] mx-auto" dir={isAr ? 'rtl' : 'ltr'}>{header}<div className="mt-6 text-slate-400">{t('financeDashboard.loading')}</div></div>;

  const total = SLICES.reduce((s, x) => s + data.slices[x.key].amount, 0);
  const open = (key: FinanceSliceKey) => onSliceClick({ slice: key, label: label(key), orderIds: data.slices[key].orderIds });

  let angle = 0;
  const arcs = SLICES.filter(x => data.slices[x.key].amount > 0).map(x => {
    const share = data.slices[x.key].amount / total;
    const start = angle; angle += share * 2 * Math.PI;
    return { ...x, start, end: angle, share };
  });

  return (
    <div className="p-4 md:p-8 max-w-[1200px] mx-auto" data-testid="finance-dashboard" dir={isAr ? 'rtl' : 'ltr'}>
      {header}
      <p className="text-xs text-slate-500 mb-6">{t('financeDashboard.intro', { currency })}</p>
      <div className="bg-white rounded-2xl border border-slate-200 p-6 flex flex-col md:flex-row items-center gap-10">
        <svg viewBox="0 0 220 220" className="w-72 h-72 shrink-0" role="img" aria-label={t('financeDashboard.chartLabel')}>
          {total <= 0 && <circle cx="110" cy="110" r="100" fill="#e2e8f0" />}
          {arcs.length === 1 && <circle cx="110" cy="110" r={hover === arcs[0].key ? 106 : 100} fill={arcs[0].color} className="cursor-pointer" onMouseEnter={() => setHover(arcs[0].key)} onMouseLeave={() => setHover(null)} onClick={() => open(arcs[0].key)}><title>{`${label(arcs[0].key)}: ${pct(100)}`}</title></circle>}
          {arcs.length > 1 && arcs.map(a => (
            <path key={a.key} d={arcPath(110, 110, hover === a.key ? 106 : 100, a.start, a.end)} fill={a.color} stroke="#fff" strokeWidth="2"
              className="cursor-pointer transition-all" onMouseEnter={() => setHover(a.key)} onMouseLeave={() => setHover(null)} onClick={() => open(a.key)}
              data-testid={`finance-slice-${a.key}`}>
              <title>{`${label(a.key)}: ${pct(a.share * 100)}`}</title>
            </path>
          ))}
        </svg>
        <div className="flex-1 w-full space-y-2">
          {SLICES.map(x => {
            const s = data.slices[x.key];
            return (
              <button key={x.key} type="button" onClick={() => open(x.key)} disabled={s.count === 0}
                onMouseEnter={() => setHover(x.key)} onMouseLeave={() => setHover(null)}
                className={`w-full flex items-center gap-3 p-3 rounded-xl border text-start transition-colors ${hover === x.key ? 'border-slate-400 bg-slate-50' : 'border-slate-100'} disabled:opacity-50 disabled:cursor-default`}
                data-testid={`finance-legend-${x.key}`}>
                <span className="w-4 h-4 rounded shrink-0" style={{ background: x.color }} />
                <span className="flex-1">
                  <span className="block text-sm font-black text-slate-800">{label(x.key)}</span>
                  <span className="block text-[11px] text-slate-500">{t(s.count === 1 ? 'financeDashboard.orderOne' : 'financeDashboard.orderMany', { count: s.count.toLocaleString(isAr ? 'ar-EG' : undefined) })} · {t(`financeDashboard.${x.hint}`)}</span>
                </span>
                <span className="text-end">
                  <span className="block text-sm font-black text-slate-800" dir="ltr">{fmt(s.amount)} {currency}</span>
                  <span className="block text-[11px] text-slate-500">{pct(total > 0 ? (s.amount / total) * 100 : 0)}</span>
                </span>
              </button>
            );
          })}
        </div>
      </div>
    </div>
  );
};

const FinanceDashboard: React.FC<Props> = (props) => (
  <LanguageProvider pageId="financeDashboard">
    <FinanceDashboardInner {...props} />
  </LanguageProvider>
);

export default FinanceDashboard;

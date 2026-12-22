import React, { useEffect, useState } from 'react';
import { dataService } from '../services/dataService';
import { useLanguage, LanguageProvider } from '../contexts/LanguageContext';
import { LanguageToggle } from './LanguageToggle';
import { buildSupplierPoRows, supplierPieSlices, SupplierSliceKey, SUPPLIER_PAYMENT_DAYS } from './supplierPoRows';

// v1.0001354: Finance Dashboard. One pie slice per order (the server sorts them, first match wins:
// fully paid -> overdue -> partially paid -> not due). Clicking a slice opens Finance > Orders filtered to its orders.
// v1.0001355: English / Arabic (locales/translations.ts financeDashboard), own language switch like the other modules.
// v1.0001356: second pie, supplier POs by payment state (paid -> overdue -> not due, components/supplierPoRows.ts), built from the very
// rows of Finance > Supplier Reporting > Supplier PO Orders; clicking a slice opens that list filtered to its POs. The orders pie is unchanged.
export type FinanceSliceKey = 'fully_paid' | 'overdue' | 'partially_paid' | 'not_due';
export interface FinanceDashboardFilter { slice: string; label: string; orderIds: string[]; poIds?: string[] }

const SLICES: { key: FinanceSliceKey; color: string; hint: 'hintValue' | 'hintOwed' }[] = [
  { key: 'fully_paid', color: '#16a34a', hint: 'hintValue' },
  { key: 'overdue', color: '#dc2626', hint: 'hintOwed' },
  { key: 'partially_paid', color: '#d97706', hint: 'hintOwed' },
  { key: 'not_due', color: '#2563eb', hint: 'hintOwed' },
];
const SUPPLIER_SLICES: { key: SupplierSliceKey; color: string; hint: 'hintPoValue' | 'hintOwed' }[] = [
  { key: 'paid', color: '#16a34a', hint: 'hintPoValue' },
  { key: 'overdue', color: '#dc2626', hint: 'hintOwed' },
  { key: 'not_due', color: '#2563eb', hint: 'hintOwed' },
];

const arcPath = (cx: number, cy: number, r: number, start: number, end: number) => {
  const p = (a: number) => [cx + r * Math.sin(a), cy - r * Math.cos(a)];
  const [x1, y1] = p(start); const [x2, y2] = p(end);
  return `M ${cx} ${cy} L ${x1} ${y1} A ${r} ${r} 0 ${end - start > Math.PI ? 1 : 0} 1 ${x2} ${y2} Z`;
};

interface PieSlice { key: string; color: string; label: string; hint: string; count: number; amount: number }
interface PieCardProps {
  slices: PieSlice[]; chartLabel: string; currency: string; isAr: boolean;
  countText: (n: number) => string; onOpen: (key: string) => void;
  sliceTestId: (k: string) => string; legendTestId: (k: string) => string;
}

// the pie + legend of v1.0001354, unchanged, now shared by both pies
const PieCard: React.FC<PieCardProps> = ({ slices, chartLabel, currency, isAr, countText, onOpen, sliceTestId, legendTestId }) => {
  const [hover, setHover] = useState<string | null>(null);
  const fmt = (n: number) => n.toLocaleString(isAr ? 'ar-EG' : undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  const pct = (n: number) => n.toLocaleString(isAr ? 'ar-EG' : undefined, { minimumFractionDigits: 1, maximumFractionDigits: 1 }) + '%';
  const total = slices.reduce((s, x) => s + x.amount, 0);
  let angle = 0;
  const arcs = slices.filter(x => x.amount > 0).map(x => {
    const share = x.amount / total;
    const start = angle; angle += share * 2 * Math.PI;
    return { ...x, start, end: angle, share };
  });
  return (
    <div className="bg-white rounded-2xl border border-slate-200 p-6 flex flex-col md:flex-row items-center gap-10">
      <svg viewBox="0 0 220 220" className="w-72 h-72 shrink-0" role="img" aria-label={chartLabel}>
        {total <= 0 && <circle cx="110" cy="110" r="100" fill="#e2e8f0" />}
        {arcs.length === 1 && <circle cx="110" cy="110" r={hover === arcs[0].key ? 106 : 100} fill={arcs[0].color} className="cursor-pointer" onMouseEnter={() => setHover(arcs[0].key)} onMouseLeave={() => setHover(null)} onClick={() => onOpen(arcs[0].key)} data-testid={sliceTestId(arcs[0].key)}><title>{`${arcs[0].label}: ${pct(100)}`}</title></circle>}
        {arcs.length > 1 && arcs.map(a => (
          <path key={a.key} d={arcPath(110, 110, hover === a.key ? 106 : 100, a.start, a.end)} fill={a.color} stroke="#fff" strokeWidth="2"
            className="cursor-pointer transition-all" onMouseEnter={() => setHover(a.key)} onMouseLeave={() => setHover(null)} onClick={() => onOpen(a.key)}
            data-testid={sliceTestId(a.key)}>
            <title>{`${a.label}: ${pct(a.share * 100)}`}</title>
          </path>
        ))}
      </svg>
      <div className="flex-1 w-full space-y-2">
        {slices.map(x => (
          <button key={x.key} type="button" onClick={() => onOpen(x.key)} disabled={x.count === 0}
            onMouseEnter={() => setHover(x.key)} onMouseLeave={() => setHover(null)}
            className={`w-full flex items-center gap-3 p-3 rounded-xl border text-start transition-colors ${hover === x.key ? 'border-slate-400 bg-slate-50' : 'border-slate-100'} disabled:opacity-50 disabled:cursor-default`}
            data-testid={legendTestId(x.key)}>
            <span className="w-4 h-4 rounded shrink-0" style={{ background: x.color }} />
            <span className="flex-1">
              <span className="block text-sm font-black text-slate-800">{x.label}</span>
              <span className="block text-[11px] text-slate-500">{countText(x.count)} · {x.hint}</span>
            </span>
            <span className="text-end">
              <span className="block text-sm font-black text-slate-800" dir="ltr">{fmt(x.amount)} {currency}</span>
              <span className="block text-[11px] text-slate-500">{pct(total > 0 ? (x.amount / total) * 100 : 0)}</span>
            </span>
          </button>
        ))}
      </div>
    </div>
  );
};

interface Props { refreshKey?: number; onSliceClick: (f: FinanceDashboardFilter) => void }
type SupplierData = ReturnType<typeof supplierPieSlices>;

const FinanceDashboardInner: React.FC<Props> = ({ refreshKey, onSliceClick }) => {
  const { t, language } = useLanguage();
  const isAr = language === 'ar';
  const [data, setData] = useState<Awaited<ReturnType<typeof dataService.getFinanceDashboard>> | null>(null);
  const [error, setError] = useState<{ en: string; ar?: string } | null>(null);
  const [supplierData, setSupplierData] = useState<SupplierData | null>(null);
  const [supplierError, setSupplierError] = useState<string | null>(null);

  useEffect(() => {
    let alive = true;
    setError(null);
    dataService.getFinanceDashboard().then(d => { if (alive) setData(d); }).catch((e: any) => { if (alive) setError({ en: e.message || String(e), ar: e.errorAr }); });
    // v1.0001356: the supplier pie reads the same data as Finance > Supplier Reporting
    setSupplierError(null);
    Promise.all([dataService.getOrders(), dataService.getSuppliers(), dataService.getSupplierPayments()])
      .then(([o, s, sp]) => { if (alive) setSupplierData(supplierPieSlices(buildSupplierPoRows(o as any[], s as any[], sp as any[]), Date.now())); })
      .catch((e: any) => { if (alive) setSupplierError(e.message || String(e)); });
    return () => { alive = false; };
  }, [refreshKey]);

  const label = (k: FinanceSliceKey) => t(`financeDashboard.slices.${k}`);
  const supplierLabel = (k: SupplierSliceKey) => t(`financeDashboard.supplierSlices.${k}`);
  const currency = data ? (isAr && data.currency === 'L.E.' ? 'ج.م' : data.currency) : (isAr ? 'ج.م' : 'L.E.');
  const num = (n: number) => n.toLocaleString(isAr ? 'ar-EG' : undefined);

  const header = (
    <div className="flex items-center gap-4 mb-1">
      <LanguageToggle />
      <h1 className="text-2xl font-black text-slate-800 uppercase tracking-tight">{t('financeDashboard.title')}</h1>
    </div>
  );
  const sectionTitle = (text: string) => <h2 className="text-sm font-black text-slate-700 uppercase tracking-wide mt-8 mb-1">{text}</h2>;

  let ordersSection: React.ReactNode;
  if (error) ordersSection = <div className="mt-6 text-rose-600 font-bold" data-testid="finance-dashboard-error">{isAr && error.ar ? error.ar : error.en}</div>;
  else if (!data) ordersSection = <div className="mt-6 text-slate-400">{t('financeDashboard.loading')}</div>;
  else ordersSection = (
    <>
      <p className="text-xs text-slate-500 mb-6">{t('financeDashboard.intro', { currency })}</p>
      <PieCard
        slices={SLICES.map(x => ({ key: x.key, color: x.color, label: label(x.key), hint: t(`financeDashboard.${x.hint}`), count: data.slices[x.key].count, amount: data.slices[x.key].amount }))}
        chartLabel={t('financeDashboard.chartLabel')} currency={currency} isAr={isAr}
        countText={n => t(n === 1 ? 'financeDashboard.orderOne' : 'financeDashboard.orderMany', { count: num(n) })}
        onOpen={k => onSliceClick({ slice: k, label: label(k as FinanceSliceKey), orderIds: data.slices[k as FinanceSliceKey].orderIds })}
        sliceTestId={k => `finance-slice-${k}`} legendTestId={k => `finance-legend-${k}`} />
    </>
  );

  let suppliersSection: React.ReactNode;
  if (supplierError) suppliersSection = <div className="mt-2 text-rose-600 font-bold" data-testid="finance-dashboard-supplier-error">{supplierError}</div>;
  else if (!supplierData) suppliersSection = <div className="mt-2 text-slate-400">{t('financeDashboard.loading')}</div>;
  else suppliersSection = (
    <>
      <p className="text-xs text-slate-500 mb-6">{t('financeDashboard.supplierIntro', { days: num(SUPPLIER_PAYMENT_DAYS) })}</p>
      <PieCard
        slices={SUPPLIER_SLICES.map(x => ({ key: x.key, color: x.color, label: supplierLabel(x.key), hint: t(`financeDashboard.${x.hint}`), count: supplierData[x.key].count, amount: supplierData[x.key].amount }))}
        chartLabel={t('financeDashboard.supplierChartLabel')} currency={currency} isAr={isAr}
        countText={n => t(n === 1 ? 'financeDashboard.poOne' : 'financeDashboard.poMany', { count: num(n) })}
        onOpen={k => onSliceClick({ slice: k, label: supplierLabel(k as SupplierSliceKey), orderIds: [], poIds: supplierData[k as SupplierSliceKey].poIds })}
        sliceTestId={k => `finance-supplier-slice-${k}`} legendTestId={k => `finance-supplier-legend-${k}`} />
    </>
  );

  return (
    <div className="p-4 md:p-8 max-w-[1200px] mx-auto" data-testid="finance-dashboard" dir={isAr ? 'rtl' : 'ltr'}>
      {header}
      {sectionTitle(t('financeDashboard.ordersTitle'))}
      {ordersSection}
      <div data-testid="finance-dashboard-suppliers">
        {sectionTitle(t('financeDashboard.suppliersTitle'))}
        {suppliersSection}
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

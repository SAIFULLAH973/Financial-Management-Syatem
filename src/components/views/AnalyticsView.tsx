import React, { useMemo, useState } from 'react';
import {
  TrendingUp,
  TrendingDown,
  CircleDollarSign,
  Percent,
  Award,
} from 'lucide-react';
import {
  CashSaleRecord,
  CurrencyCode,
  DateFilterPreset,
  ExpenseRecord,
  VendorRecord,
  WorkspaceSettings,
} from '../../types/finance';
import {
  formatMoney,
  formatMonthLabel,
  formatRawMoney,
  getDateRangeForPreset,
  getMonthKey,
  getTodayISO,
  isDateInRange,
  normalizeExchangeRate,
} from '../../utils/formatters';
import {
  CategoryBarChart,
  ExpenseDonutChart,
  MiniSparkline,
  MultiLineComparisonChart,
} from '../Charts';

interface AnalyticsViewProps {
  workspace: WorkspaceSettings;
  sales: CashSaleRecord[];
  expenses: ExpenseRecord[];
  vendors: VendorRecord[];
}

const DONUT_COLORS = ['#14B8A6', '#0F172A', '#DC2626', '#F59E0B', '#3B82F6', '#64748B'];

export const AnalyticsView: React.FC<AnalyticsViewProps> = ({
  workspace,
  sales,
  expenses,
  vendors,
}) => {
  const currency: CurrencyCode = workspace.currency || 'Rs';
  const exchangeRate = normalizeExchangeRate(workspace.exchangeRate);
  const [preset, setPreset] = useState<DateFilterPreset>('year');
  const [customStart, setCustomStart] = useState(() => {
    const d = new Date();
    d.setDate(1);
    return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-01`;
  });
  const [customEnd, setCustomEnd] = useState(getTodayISO());

  const range = useMemo(
    () => getDateRangeForPreset(preset, customStart, customEnd),
    [preset, customStart, customEnd]
  );

  const filteredSales = useMemo(
    () => sales.filter((s) => isDateInRange(s.saleDate, range.start, range.end)),
    [sales, range]
  );
  const filteredExpenses = useMemo(
    () => expenses.filter((e) => isDateInRange(e.date, range.start, range.end)),
    [expenses, range]
  );
  const filteredVendorPaid = useMemo(
    () =>
      vendors
        .filter((v) => isDateInRange(v.dueDate, range.start, range.end))
        .reduce((s, v) => s + v.paidAmount, 0),
    [vendors, range]
  );

  const totalIncome = filteredSales.reduce((s, r) => s + r.totalAmount, 0);
  const totalExpense =
    filteredExpenses
      .filter((e) => e.status !== 'Unpaid')
      .reduce((s, e) => s + e.amount + (e.fineAmount || 0), 0) + filteredVendorPaid;
  const netProfit = totalIncome - totalExpense;
  const profitMarginPct = totalIncome > 0 ? (netProfit / totalIncome) * 100 : 0;

  const monthlySeries = useMemo(() => {
    const map = new Map<string, { income: number; expense: number }>();
    filteredSales.forEach((s) => {
      const k = getMonthKey(s.saleDate);
      const cur = map.get(k) ?? { income: 0, expense: 0 };
      cur.income += s.totalAmount;
      map.set(k, cur);
    });
    filteredExpenses
      .filter((e) => e.status !== 'Unpaid')
      .forEach((e) => {
        const k = getMonthKey(e.date);
        const cur = map.get(k) ?? { income: 0, expense: 0 };
        cur.expense += e.amount + (e.fineAmount || 0);
        map.set(k, cur);
      });
    return Array.from(map.entries())
      .sort((a, b) => a[0].localeCompare(b[0]))
      .map(([k, v]) => ({
        label: formatMonthLabel(k),
        income: v.income,
        expense: v.expense,
        profit: v.income - v.expense,
      }));
  }, [filteredSales, filteredExpenses]);

  const expenseBreakdown = useMemo(() => {
    const map = new Map<string, number>();
    filteredExpenses
      .filter((e) => e.status !== 'Unpaid')
      .forEach((e) => {
        map.set(e.category, (map.get(e.category) ?? 0) + e.amount + (e.fineAmount || 0));
      });
    return Array.from(map.entries())
      .sort((a, b) => b[1] - a[1])
      .map(([label, value], i) => ({
        label,
        value,
        color: DONUT_COLORS[i % DONUT_COLORS.length],
      }));
  }, [filteredExpenses]);

  const incomeSources = useMemo(() => {
    const methods: { label: string; key: 'Cash' | 'JazzCash' | 'EasyPaisa' | 'Bank Transfer'; color: string }[] = [
      { label: 'Cash', key: 'Cash', color: '#0D9488' },
      { label: 'JazzCash', key: 'JazzCash', color: '#14B8A6' },
      { label: 'EasyPaisa', key: 'EasyPaisa', color: '#16A34A' },
      { label: 'Bank', key: 'Bank Transfer', color: '#0F172A' },
    ];
    return methods.map((m) => ({
      label: m.label,
      value: filteredSales
        .filter((s) => s.paymentMethod === m.key)
        .reduce((a, b) => a + b.totalAmount, 0),
      color: m.color,
    }));
  }, [filteredSales]);

  const productProfits = useMemo(() => {
    const map = new Map<string, { qty: number; revenue: number; profit: number }>();
    filteredSales.forEach((s) => {
      const cur = map.get(s.productName) ?? { qty: 0, revenue: 0, profit: 0 };
      cur.qty += s.quantity;
      cur.revenue += s.totalAmount;
      cur.profit += s.profit;
      map.set(s.productName, cur);
    });
    return Array.from(map.entries())
      .map(([name, val]) => ({ name, ...val }))
      .sort((a, b) => b.profit - a.profit);
  }, [filteredSales]);

  const maxProductProfit = Math.max(1, ...productProfits.map((p) => p.profit));

  return (
    <div className="space-y-5">
      {/* Top Pill Date Filter Bar */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <p className="text-[13.5px] text-[#64748B]">
          Deep-dive profit trends, channel income sources, and top-performing products.
        </p>

        <div className="flex flex-wrap items-center gap-2.5 w-full lg:w-auto">
          <div className="inline-flex flex-wrap gap-0.5 rounded-2xl sm:rounded-full border border-slate-200 bg-white p-1 shadow-xs max-w-full">
            {(
              [
                { id: 'today', label: 'Today' },
                { id: 'week', label: 'This Week' },
                { id: 'month', label: 'This Month' },
                { id: 'year', label: 'This Year' },
                { id: 'custom', label: 'Custom Date' },
              ] as const
            ).map((btn) => (
              <button
                key={btn.id}
                type="button"
                onClick={() => setPreset(btn.id)}
                className={`px-2.5 sm:px-3.5 py-1.5 text-[11.5px] sm:text-[12px] font-semibold rounded-xl sm:rounded-full transition-all whitespace-nowrap cursor-pointer ${
                  preset === btn.id
                    ? 'bg-gradient-to-r from-[#0F766E] to-[#14B8A6] text-white shadow-sm'
                    : 'text-[#64748B] hover:text-[#0F172A]'
                }`}
              >
                {btn.label}
              </button>
            ))}
          </div>

          {preset === 'custom' && (
            <div className="flex flex-wrap items-center gap-2 rounded-xl border border-slate-200 bg-white px-3 py-1.5 text-[12px] max-w-full">
              <input
                type="date"
                value={customStart}
                onChange={(e) => setCustomStart(e.target.value)}
                className="text-[#0F172A] focus:outline-none min-w-0"
              />
              <span className="text-[#94A3B8]">to</span>
              <input
                type="date"
                value={customEnd}
                onChange={(e) => setCustomEnd(e.target.value)}
                className="text-[#0F172A] focus:outline-none min-w-0"
              />
            </div>
          )}
        </div>
      </div>

      {/* 4 Top Cards (Net Profit Highlighted Gradient) */}
      <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4">
        <div className="bk-card p-4 sm:p-5 min-w-0 overflow-hidden">
          <div className="flex items-center gap-3 min-w-0">
            <span className="w-9 h-9 sm:w-10 sm:h-10 rounded-full bg-teal-50 text-[#0F766E] flex items-center justify-center shrink-0">
              <CircleDollarSign className="w-5 h-5" />
            </span>
            <span className="text-[13px] font-medium text-[#64748B] truncate">Total Income</span>
          </div>
          <div className="mt-3.5 font-display text-[20px] sm:text-[22px] font-bold text-[#0F172A] tabular-nums leading-tight break-words">
            {formatMoney(totalIncome, currency, exchangeRate)}
          </div>
          <div className="mt-2 flex flex-wrap items-center justify-between gap-2 min-w-0">
            <span className="inline-flex items-center gap-1 rounded-full bg-emerald-50 px-2 py-0.5 text-[11px] font-semibold text-[#16A34A] whitespace-nowrap">
              <TrendingUp className="w-3 h-3 shrink-0" /> {filteredSales.length} sales
            </span>
            <MiniSparkline values={monthlySeries.map((d) => d.income)} color="#14B8A6" height={22} />
          </div>
        </div>

        <div className="bk-card p-4 sm:p-5 min-w-0 overflow-hidden">
          <div className="flex items-center gap-3 min-w-0">
            <span className="w-9 h-9 sm:w-10 sm:h-10 rounded-full bg-red-50 text-[#DC2626] flex items-center justify-center shrink-0">
              <TrendingDown className="w-5 h-5" />
            </span>
            <span className="text-[13px] font-medium text-[#64748B] truncate">Total Expense</span>
          </div>
          <div className="mt-3.5 font-display text-[20px] sm:text-[22px] font-bold text-[#DC2626] tabular-nums leading-tight break-words">
            {formatMoney(totalExpense, currency, exchangeRate)}
          </div>
          <div className="mt-2 flex flex-wrap items-center justify-between gap-2 min-w-0">
            <span className="text-[11.5px] text-[#64748B] truncate">Bills, fines & vendor paid</span>
            <MiniSparkline values={monthlySeries.map((d) => d.expense)} color="#DC2626" height={22} />
          </div>
        </div>

        <div className="bk-card-hero p-4 sm:p-5 text-white relative min-w-0 overflow-hidden">
          <div className="pointer-events-none absolute -right-8 -top-8 w-28 h-28 rounded-full bg-white/10" />
          <div className="relative flex items-center gap-3 min-w-0">
            <span className="w-9 h-9 sm:w-10 sm:h-10 rounded-full bg-white/20 text-white flex items-center justify-center shrink-0">
              <TrendingUp className="w-5 h-5" />
            </span>
            <span className="text-[13px] font-semibold text-white/90 truncate">Net Profit</span>
          </div>
          <div className="relative mt-3.5 font-display text-[20px] sm:text-[23px] font-extrabold text-white tabular-nums leading-tight break-words">
            {formatMoney(netProfit, currency, exchangeRate)}
          </div>
          <div className="relative mt-2 flex flex-wrap items-center justify-between gap-2 min-w-0">
            <span className="inline-flex items-center rounded-full bg-white/20 px-2.5 py-0.5 text-[11px] font-semibold text-white whitespace-nowrap">
              Income − Expense
            </span>
            <MiniSparkline values={monthlySeries.map((d) => d.profit)} color="#FFFFFF" height={22} />
          </div>
        </div>

        <div className="bk-card p-4 sm:p-5 min-w-0 overflow-hidden">
          <div className="flex items-center gap-3 min-w-0">
            <span className="w-9 h-9 sm:w-10 sm:h-10 rounded-full bg-amber-50 text-[#D97706] flex items-center justify-center shrink-0">
              <Percent className="w-5 h-5" />
            </span>
            <span className="text-[13px] font-medium text-[#64748B] truncate">Profit Margin %</span>
          </div>
          <div className="mt-3.5 font-display text-[20px] sm:text-[22px] font-bold text-[#0F172A] tabular-nums leading-tight break-words">
            {profitMarginPct.toFixed(1)}%
          </div>
          <div className="mt-2">
            <span className="inline-flex items-center rounded-full bg-amber-50 px-2.5 py-0.5 text-[11px] font-semibold text-[#B45309] max-w-full truncate">
              {formatRawMoney(Math.round(profitMarginPct), currency)} profit per {formatRawMoney(100, currency)}
            </span>
          </div>
        </div>
      </div>

      {/* 3-Line Income vs Expense vs Profit + Profit Trend */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
        <section className="lg:col-span-7 bk-card p-4 sm:p-6 min-w-0 overflow-hidden">
          <div className="flex flex-wrap items-center justify-between gap-2 mb-4">
            <div>
              <h3 className="font-display text-[16px] font-bold text-[#0F172A]">
                Income vs Expense vs Profit
              </h3>
              <p className="text-[12px] text-[#64748B] mt-0.5">Monthly smooth comparison</p>
            </div>
            <div className="flex items-center gap-3.5 text-[12px] font-medium text-[#475569]">
              <span className="inline-flex items-center gap-1.5">
                <span className="w-2.5 h-2.5 rounded-full bg-[#14B8A6]" /> Income
              </span>
              <span className="inline-flex items-center gap-1.5">
                <span className="w-2.5 h-2.5 rounded-full bg-[#DC2626]" /> Expense
              </span>
              <span className="inline-flex items-center gap-1.5">
                <span className="w-2.5 h-2.5 rounded-full bg-[#F59E0B]" /> Profit
              </span>
            </div>
          </div>
          <MultiLineComparisonChart
            data={monthlySeries}
            currency={currency}
            exchangeRate={exchangeRate}
            showIncome
            showExpense
            showProfit
            profitColor="#F59E0B"
            height={255}
          />
        </section>

        <section className="lg:col-span-5 bk-card p-4 sm:p-6 min-w-0 overflow-hidden">
          <div className="mb-4">
            <h3 className="font-display text-[16px] font-bold text-[#0F172A]">
              Profit Trend
            </h3>
            <p className="text-[12px] text-[#64748B] mt-0.5">Month-by-month profit growth</p>
          </div>
          <MultiLineComparisonChart
            data={monthlySeries}
            currency={currency}
            exchangeRate={exchangeRate}
            showIncome={false}
            showExpense={false}
            showProfit
            profitColor="#16A34A"
            height={255}
          />
        </section>
      </div>

      {/* Expense Donut + Income Source Bar */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
        <section className="lg:col-span-6 bk-card p-4 sm:p-6 min-w-0 overflow-hidden">
          <div className="mb-4">
            <h3 className="font-display text-[16px] font-bold text-[#0F172A]">
              Expense Breakdown
            </h3>
            <p className="text-[12px] text-[#64748B] mt-0.5">Distribution by category</p>
          </div>
          <ExpenseDonutChart items={expenseBreakdown} currency={currency} exchangeRate={exchangeRate} centerLabel="Total Spend" />
        </section>

        <section className="lg:col-span-6 bk-card p-4 sm:p-6 min-w-0 overflow-hidden">
          <div className="mb-4">
            <h3 className="font-display text-[16px] font-bold text-[#0F172A]">
              Income Source
            </h3>
            <p className="text-[12px] text-[#64748B] mt-0.5">Cash, JazzCash, EasyPaisa & Bank</p>
          </div>
          <CategoryBarChart items={incomeSources} currency={currency} exchangeRate={exchangeRate} height={240} showChannelIcons />
        </section>
      </div>

      {/* Product-Wise Profit Ranking with Horizontal Profit Bars */}
      <section className="bk-card p-4 sm:p-6 min-w-0 overflow-hidden">
        <div className="flex items-center gap-3 mb-4">
          <span className="w-9 h-9 rounded-xl bg-amber-50 text-[#D97706] flex items-center justify-center shrink-0">
            <Award className="w-5 h-5" />
          </span>
          <div>
            <h3 className="font-display text-[16px] font-bold text-[#0F172A]">
              Product-Wise Profit Ranking
            </h3>
            <p className="text-[12px] text-[#64748B]">Top profitable products in selected period</p>
          </div>
        </div>

        <div className="overflow-x-auto -mx-4 px-4 sm:mx-0 sm:px-0">
          <table className="w-full min-w-[560px] text-left border-collapse text-[13px]">
            <thead>
              <tr className="border-b border-slate-100 text-[11px] font-semibold uppercase tracking-wider text-[#64748B]">
                <th className="py-2.5 pr-3">Rank & Product</th>
                <th className="py-2.5 px-3 text-right">Units Sold</th>
                <th className="py-2.5 px-3 text-right">Revenue</th>
                <th className="py-2.5 px-3 w-48">Profit Share</th>
                <th className="py-2.5 px-3 text-right">Total Profit</th>
                <th className="py-2.5 pl-3 text-right">Margin %</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {productProfits.map((row, idx) => {
                const margin = row.revenue > 0 ? (row.profit / row.revenue) * 100 : 0;
                const barW = Math.max(4, Math.round((Math.max(0, row.profit) / maxProductProfit) * 100));
                return (
                  <tr key={row.name} className="hover:bg-slate-50/70 transition-colors">
                    <td className="py-3.5 pr-3">
                      <div className="flex items-center gap-3">
                        <span
                          className={`w-7 h-7 rounded-lg flex items-center justify-center text-[12px] font-bold shrink-0 ${
                            idx === 0
                              ? 'bg-amber-100 text-[#B45309]'
                              : 'bg-slate-100 text-[#64748B]'
                          }`}
                        >
                          {idx + 1}
                        </span>
                        <span className="font-semibold text-[#0F172A]">{row.name}</span>
                      </div>
                    </td>
                    <td className="py-3.5 px-3 text-right text-[#475569] tabular-nums">{row.qty}</td>
                    <td className="py-3.5 px-3 text-right text-[#0F172A] font-medium tabular-nums">
                      {formatMoney(row.revenue, currency, exchangeRate)}
                    </td>
                    <td className="py-3.5 px-3">
                      <div className="h-2 w-full rounded-full bg-slate-100 overflow-hidden">
                        <div
                          className="h-full rounded-full bg-gradient-to-r from-[#0F766E] to-[#14B8A6]"
                          style={{ width: `${barW}%` }}
                        />
                      </div>
                    </td>
                    <td className="py-3.5 px-3 text-right font-bold text-[#16A34A] tabular-nums">
                      {formatMoney(row.profit, currency, exchangeRate)}
                    </td>
                    <td className="py-3.5 pl-3 text-right">
                      <span className="rounded-full bg-teal-50 px-2.5 py-0.5 text-[11.5px] font-semibold text-[#0F766E] tabular-nums">
                        {margin.toFixed(1)}%
                      </span>
                    </td>
                  </tr>
                );
              })}
              {productProfits.length === 0 && (
                <tr>
                  <td colSpan={6} className="py-10 text-center text-[#94A3B8]">
                    No product sales recorded in the selected date range.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </section>
    </div>
  );
};

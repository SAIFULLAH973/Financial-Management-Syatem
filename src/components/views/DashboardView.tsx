import React, { useMemo } from 'react';
import {
  Wallet,
  Building2,
  TrendingUp,
  TrendingDown,
  AlertTriangle,
  Plus,
  Database,
  ArrowRight,
  ShoppingBag,
  CircleDollarSign,
  Landmark,
  BarChart3,
  Smartphone,
} from 'lucide-react';
import {
  CashSaleRecord,
  CurrencyCode,
  ExpenseRecord,
  NavModuleId,
  ProductRecord,
  VendorRecord,
  WorkspaceSettings,
} from '../../types/finance';
import {
  formatDisplayDate,
  formatExchangeRateLabel,
  formatMoney,
  getMonthKey,
  formatMonthLabel,
  normalizeExchangeRate,
} from '../../utils/formatters';
import {
  MultiLineComparisonChart,
  CategoryBarChart,
  ExpenseDonutChart,
  MiniSparkline,
} from '../Charts';
import { StatusLabel } from '../StatusText';

interface DashboardViewProps {
  workspace: WorkspaceSettings;
  products: ProductRecord[];
  sales: CashSaleRecord[];
  expenses: ExpenseRecord[];
  vendors: VendorRecord[];
  onNavigate: (mod: NavModuleId) => void;
  onQuickNewSale: () => void;
  onLoadSampleData: () => void;
  loadingSample: boolean;
}

const EXPENSE_DONUT_COLORS = ['#14B8A6', '#0F172A', '#DC2626', '#F59E0B', '#3B82F6', '#64748B'];

export const DashboardView: React.FC<DashboardViewProps> = ({
  workspace,
  products,
  sales,
  expenses,
  vendors,
  onNavigate,
  onQuickNewSale,
  onLoadSampleData,
  loadingSample,
}) => {
  const currency: CurrencyCode = workspace.currency || 'Rs';
  const exchangeRate = normalizeExchangeRate(workspace.exchangeRate);

  const metrics = useMemo(() => {
    const openCash = workspace.openingCash ?? 0;
    const openBank = workspace.openingBank ?? 0;
    const openWallets = workspace.openingWallets ?? 0;

    const cashSales = sales.filter((s) => s.paymentMethod === 'Cash').reduce((a, b) => a + b.totalAmount, 0);
    const bankSales = sales.filter((s) => s.paymentMethod === 'Bank Transfer').reduce((a, b) => a + b.totalAmount, 0);
    const walletSales = sales
      .filter((s) => s.paymentMethod === 'JazzCash' || s.paymentMethod === 'EasyPaisa')
      .reduce((a, b) => a + b.totalAmount, 0);

    const paidExpenses = expenses.filter((e) => e.status !== 'Unpaid');
    const cashExp = paidExpenses
      .filter((e) => e.paymentMethod === 'Cash')
      .reduce((a, b) => a + b.amount + (b.fineAmount || 0), 0);
    const bankExp = paidExpenses
      .filter((e) => e.paymentMethod === 'Bank Transfer' || !e.paymentMethod)
      .reduce((a, b) => a + b.amount + (b.fineAmount || 0), 0);
    const walletExp = paidExpenses
      .filter((e) => e.paymentMethod === 'JazzCash' || e.paymentMethod === 'EasyPaisa')
      .reduce((a, b) => a + b.amount + (b.fineAmount || 0), 0);

    const totalIncome = sales.reduce((a, b) => a + b.totalAmount, 0);
    const totalExpense = paidExpenses.reduce((a, b) => a + b.amount + (b.fineAmount || 0), 0);
    const totalVendorPaid = vendors.reduce((a, b) => a + b.paidAmount, 0);
    const netProfit = totalIncome - totalExpense - totalVendorPaid;

    const cashInHand = openCash + cashSales - cashExp;
    const bankBalance = openBank + bankSales - bankExp - totalVendorPaid;
    const digitalWallets = openWallets + walletSales - walletExp;

    return {
      totalCashFlow: totalIncome,
      cashInHand,
      bankBalance,
      digitalWallets,
      bankAndWallets: bankBalance + digitalWallets,
      totalExpense: totalExpense + totalVendorPaid,
      netProfit,
    };
  }, [workspace, sales, expenses, vendors]);

  const monthlyData = useMemo(() => {
    const map = new Map<string, { income: number; expense: number }>();
    sales.forEach((s) => {
      const k = getMonthKey(s.saleDate);
      const cur = map.get(k) ?? { income: 0, expense: 0 };
      cur.income += s.totalAmount;
      map.set(k, cur);
    });
    expenses
      .filter((e) => e.status !== 'Unpaid')
      .forEach((e) => {
        const k = getMonthKey(e.date);
        const cur = map.get(k) ?? { income: 0, expense: 0 };
        cur.expense += e.amount + (e.fineAmount || 0);
        map.set(k, cur);
      });
    const sorted = Array.from(map.entries()).sort((a, b) => a[0].localeCompare(b[0]));
    return sorted.map(([key, val]) => ({
      label: formatMonthLabel(key),
      income: val.income,
      expense: val.expense,
      profit: val.income - val.expense,
    }));
  }, [sales, expenses]);

  const expenseBreakdown = useMemo(() => {
    const totals = new Map<string, number>();
    expenses.forEach((e) => {
      totals.set(e.category, (totals.get(e.category) ?? 0) + e.amount + (e.fineAmount || 0));
    });
    return Array.from(totals.entries())
      .sort((a, b) => b[1] - a[1])
      .slice(0, 6)
      .map(([label, value], i) => ({
        label,
        value,
        color: EXPENSE_DONUT_COLORS[i % EXPENSE_DONUT_COLORS.length],
      }));
  }, [expenses]);

  const incomeSources = useMemo(() => {
    const channels: { label: string; key: CashSaleRecord['paymentMethod']; color: string }[] = [
      { label: 'Cash', key: 'Cash', color: '#0D9488' },
      { label: 'JazzCash', key: 'JazzCash', color: '#14B8A6' },
      { label: 'EasyPaisa', key: 'EasyPaisa', color: '#16A34A' },
      { label: 'Bank', key: 'Bank Transfer', color: '#0F172A' },
    ];
    return channels.map((ch) => ({
      label: ch.label,
      value: sales.filter((s) => s.paymentMethod === ch.key).reduce((a, b) => a + b.totalAmount, 0),
      color: ch.color,
    }));
  }, [sales]);

  const recentTransactions = useMemo(() => {
    const items: {
      id: string;
      type: string;
      category: string;
      title: string;
      amount: number;
      date: string;
      status: string;
      isIncome: boolean;
      channel: string;
    }[] = [];

    sales.forEach((s) => {
      items.push({
        id: `s-${s.id}`,
        type: 'Cash Sale',
        category: 'Sales',
        title: `${s.productName} (×${s.quantity})`,
        amount: s.totalAmount,
        date: s.saleDate,
        status: 'Paid',
        isIncome: true,
        channel: s.paymentMethod,
      });
    });

    expenses.forEach((e) => {
      items.push({
        id: `e-${e.id}`,
        type: e.category,
        category: e.category,
        title: e.title,
        amount: e.amount + (e.fineAmount || 0),
        date: e.date,
        status: e.status === 'Unpaid' ? 'Pending' : e.status,
        isIncome: false,
        channel: e.paymentMethod || 'Bill',
      });
    });

    return items.sort((a, b) => b.date.localeCompare(a.date)).slice(0, 6);
  }, [sales, expenses]);

  const lowStockItems = useMemo(
    () => products.filter((p) => p.stock <= p.reorderThreshold),
    [products]
  );

  const incomeSpark = useMemo(() => monthlyData.map((d) => d.income), [monthlyData]);
  const profitSpark = useMemo(() => monthlyData.map((d) => d.profit), [monthlyData]);

  const totalFlowRef = Math.max(1, metrics.totalCashFlow + metrics.totalExpense);
  const incomePct = Math.round((metrics.totalCashFlow / totalFlowRef) * 100);
  const bankSharePct =
    metrics.bankAndWallets > 0
      ? Math.min(100, Math.max(8, Math.round((Math.max(0, metrics.bankBalance) / metrics.bankAndWallets) * 100)))
      : 50;

  const isEmpty = products.length === 0 && sales.length === 0 && expenses.length === 0;

  return (
    <div className="space-y-5">
      {/* Subtle Top Action Strip */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <p className="text-[13.5px] text-[#64748B]">
            Welcome back — here is your live financial snapshot for <span className="font-semibold text-[#0F172A]">{workspace.businessName}</span>.
          </p>
          {currency === 'USD' && (
            <p className="mt-1 inline-flex items-center gap-1.5 rounded-full bg-teal-50 border border-teal-200/80 px-2.5 py-0.5 text-[11px] font-semibold text-[#0F766E] tabular-nums">
              <span>{formatExchangeRateLabel(exchangeRate)}</span>
            </p>
          )}
        </div>
        <div className="flex items-center gap-2.5">
          {isEmpty && (
            <button
              type="button"
              disabled={loadingSample}
              onClick={onLoadSampleData}
              className="inline-flex items-center gap-1.5 rounded-xl border border-teal-200 bg-teal-50 px-3.5 py-2 text-[12.5px] font-semibold text-[#0F766E] hover:bg-teal-100 transition-colors cursor-pointer disabled:opacity-60"
            >
              <Database className="w-4 h-4" />
              <span>{loadingSample ? 'Loading...' : 'Load Sample Data'}</span>
            </button>
          )}
          <button
            type="button"
            onClick={onQuickNewSale}
            className="bk-btn-primary inline-flex items-center gap-1.5 px-4 py-2 text-[13px] font-semibold cursor-pointer whitespace-nowrap"
          >
            <Plus className="w-4 h-4" />
            <span>Enter New Sale</span>
          </button>
        </div>
      </div>

      {/* Top 5 Executive KPI Cards (Net Profit Highlighted Gradient) */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 2xl:grid-cols-5 gap-4">
        {/* Total Cash Flow */}
        <div className="bk-card p-4 sm:p-5 flex flex-col justify-between min-w-0 overflow-hidden">
          <div className="flex items-center gap-3 min-w-0">
            <span className="w-9 h-9 sm:w-10 sm:h-10 rounded-full bg-teal-50 text-[#0F766E] flex items-center justify-center shrink-0">
              <CircleDollarSign className="w-5 h-5" />
            </span>
            <span className="text-[13px] font-medium text-[#64748B] truncate min-w-0">Total Cash Flow</span>
          </div>
          <div className="mt-3.5 font-display text-[19px] sm:text-[21px] font-bold text-[#0F172A] tabular-nums tracking-tight leading-tight break-words">
            {formatMoney(metrics.totalCashFlow, currency, exchangeRate)}
          </div>
          <div className="mt-2.5 flex flex-wrap items-end justify-between gap-2 min-w-0">
            <span className="inline-flex items-center gap-1 rounded-full bg-emerald-50 px-2 py-0.5 text-[11px] font-semibold text-[#16A34A] whitespace-nowrap">
              <TrendingUp className="w-3 h-3 shrink-0" /> {sales.length} sales
            </span>
            <MiniSparkline values={incomeSpark} color="#14B8A6" height={22} />
          </div>
        </div>

        {/* Cash in Hand */}
        <div className="bk-card p-4 sm:p-5 flex flex-col justify-between min-w-0 overflow-hidden">
          <div className="flex items-center gap-3 min-w-0">
            <span className="w-9 h-9 sm:w-10 sm:h-10 rounded-full bg-emerald-50 text-[#16A34A] flex items-center justify-center shrink-0">
              <Wallet className="w-5 h-5" />
            </span>
            <span className="text-[13px] font-medium text-[#64748B] truncate min-w-0">Cash in Hand</span>
          </div>
          <div className="mt-3.5 font-display text-[19px] sm:text-[21px] font-bold text-[#0F172A] tabular-nums tracking-tight leading-tight break-words">
            {formatMoney(metrics.cashInHand, currency, exchangeRate)}
          </div>
          <div className="mt-2.5 flex flex-wrap items-end justify-between gap-2 min-w-0">
            <span className="inline-flex items-center gap-1 rounded-full bg-emerald-50 px-2 py-0.5 text-[11px] font-semibold text-[#16A34A] whitespace-nowrap">
              <TrendingUp className="w-3 h-3 shrink-0" /> Active drawer
            </span>
            <MiniSparkline values={incomeSpark.map((v) => v * 0.6)} color="#16A34A" height={22} />
          </div>
        </div>

        {/* Net Profit HERO CARD */}
        <div className="bk-card-hero p-4 sm:p-5 text-white flex flex-col justify-between relative min-w-0 overflow-hidden">
          <div className="pointer-events-none absolute -right-8 -top-8 w-28 h-28 rounded-full bg-white/10" />
          <div className="relative flex items-center gap-3 min-w-0">
            <span className="w-9 h-9 sm:w-10 sm:h-10 rounded-full bg-white/20 text-white flex items-center justify-center shrink-0">
              <BarChart3 className="w-5 h-5" />
            </span>
            <span className="text-[13px] font-semibold text-white/90 truncate min-w-0">Net Profit</span>
          </div>
          <div className="relative mt-3.5 font-display text-[20px] sm:text-[22px] font-extrabold text-white tabular-nums tracking-tight leading-tight break-words">
            {formatMoney(metrics.netProfit, currency, exchangeRate)}
          </div>
          <div className="relative mt-2.5 flex flex-wrap items-end justify-between gap-2 min-w-0">
            <span className="inline-flex items-center gap-1 rounded-full bg-white/20 px-2.5 py-0.5 text-[11px] font-semibold text-white backdrop-blur-xs whitespace-nowrap">
              {metrics.netProfit >= 0 ? <TrendingUp className="w-3 h-3 shrink-0" /> : <TrendingDown className="w-3 h-3 shrink-0" />}
              {metrics.totalCashFlow > 0
                ? `${((metrics.netProfit / metrics.totalCashFlow) * 100).toFixed(1)}% margin`
                : 'Live net'}
            </span>
            <MiniSparkline values={profitSpark} color="#FFFFFF" height={22} />
          </div>
        </div>

        {/* Bank + Wallets */}
        <div className="bk-card p-4 sm:p-5 flex flex-col justify-between min-w-0 overflow-hidden">
          <div className="flex items-center gap-3 min-w-0">
            <span className="w-9 h-9 sm:w-10 sm:h-10 rounded-full bg-slate-100 text-[#0F172A] flex items-center justify-center shrink-0">
              <Landmark className="w-5 h-5" />
            </span>
            <span className="text-[13px] font-medium text-[#64748B] truncate min-w-0">Bank + Wallets</span>
          </div>
          <div className="mt-3.5 font-display text-[19px] sm:text-[21px] font-bold text-[#0F172A] tabular-nums tracking-tight leading-tight break-words">
            {formatMoney(metrics.bankAndWallets, currency, exchangeRate)}
          </div>
          <div className="mt-2.5 space-y-1.5 min-w-0">
            <div className="h-2 w-full rounded-full bg-slate-100 overflow-hidden flex">
              <div className="h-full bg-[#0F172A]" style={{ width: `${bankSharePct}%` }} />
              <div className="h-full bg-[#14B8A6] flex-1" />
            </div>
            <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-1 text-[11px] text-[#64748B] tabular-nums">
              <span className="inline-flex items-center gap-1 min-w-0 truncate">
                <Building2 className="w-3 h-3 shrink-0" /> {formatMoney(metrics.bankBalance, currency, exchangeRate)}
              </span>
              <span className="inline-flex items-center gap-1 text-[#0F766E] min-w-0 truncate">
                <Smartphone className="w-3 h-3 shrink-0" /> {formatMoney(metrics.digitalWallets, currency, exchangeRate)}
              </span>
            </div>
          </div>
        </div>

        {/* Total Income vs Expense */}
        <div className="bk-card p-4 sm:p-5 flex flex-col justify-between min-w-0 overflow-hidden sm:col-span-2 lg:col-span-2 2xl:col-span-1">
          <div className="flex items-center justify-between gap-2 min-w-0">
            <span className="text-[13px] font-medium text-[#64748B] truncate">Income vs Expense</span>
          </div>
          <div className="mt-3 space-y-1.5 text-[12.5px] tabular-nums min-w-0">
            <div className="flex items-center justify-between gap-2 min-w-0">
              <span className="text-[#64748B] shrink-0">Income</span>
              <span className="font-display font-bold text-[#16A34A] truncate">
                {formatMoney(metrics.totalCashFlow, currency, exchangeRate)}
              </span>
            </div>
            <div className="flex items-center justify-between gap-2 min-w-0">
              <span className="text-[#64748B] shrink-0">Expense</span>
              <span className="font-display font-bold text-[#DC2626] truncate">
                {formatMoney(metrics.totalExpense, currency, exchangeRate)}
              </span>
            </div>
          </div>
          <div className="mt-3 h-2 w-full rounded-full bg-red-100 overflow-hidden flex">
            <div className="h-full bg-[#14B8A6]" style={{ width: `${incomePct}%` }} />
          </div>
        </div>
      </div>

      {/* Middle Row: Large Smooth Multi-line Chart + Expense Breakdown Donut */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
        <section className="lg:col-span-7 xl:col-span-8 bk-card p-4 sm:p-6 min-w-0 overflow-hidden">
          <div className="flex flex-wrap items-center justify-between gap-3 mb-4">
            <div>
              <h3 className="font-display text-[16px] font-bold text-[#0F172A]">
                Income vs Expense vs Profit
              </h3>
              <p className="text-[12px] text-[#64748B] mt-0.5">Monthly cash flow comparison</p>
            </div>
            <div className="flex flex-wrap items-center gap-4 text-[12px] font-medium text-[#475569]">
              <span className="inline-flex items-center gap-1.5">
                <span className="w-2.5 h-2.5 rounded-full bg-[#14B8A6]" /> Income
              </span>
              <span className="inline-flex items-center gap-1.5">
                <span className="w-2.5 h-2.5 rounded-full bg-[#DC2626]" /> Expense
              </span>
              <span className="inline-flex items-center gap-1.5">
                <span className="w-2.5 h-2.5 rounded-full bg-[#F59E0B]" /> Profit
              </span>
              <button
                type="button"
                onClick={() => onNavigate('analytics')}
                className="inline-flex items-center gap-1 rounded-full bg-teal-50 px-3 py-1 text-[11.5px] font-semibold text-[#0F766E] hover:bg-teal-100 transition-colors cursor-pointer"
              >
                Full Analytics <ArrowRight className="w-3 h-3" />
              </button>
            </div>
          </div>
          <MultiLineComparisonChart
            data={monthlyData}
            currency={currency}
            exchangeRate={exchangeRate}
            showIncome
            showExpense
            showProfit
            profitColor="#F59E0B"
            height={250}
          />
        </section>

        <section className="lg:col-span-5 xl:col-span-4 bk-card p-4 sm:p-6 flex flex-col justify-between min-w-0 overflow-hidden">
          <div className="flex items-start justify-between gap-2 mb-4">
            <div>
              <h3 className="font-display text-[16px] font-bold text-[#0F172A]">
                Expense Breakdown
              </h3>
              <p className="text-[12px] text-[#64748B] mt-0.5">By category share</p>
            </div>
            <button
              type="button"
              onClick={() => onNavigate('expenses')}
              className="text-[12px] font-semibold text-[#0F766E] hover:underline cursor-pointer"
            >
              Manage →
            </button>
          </div>
          <ExpenseDonutChart items={expenseBreakdown} currency={currency} exchangeRate={exchangeRate} centerLabel="Total Expenses" />
        </section>
      </div>

      {/* Bottom Row: Income Source Channel Bars + Recent Transactions */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
        <section className="lg:col-span-5 bk-card p-4 sm:p-6 min-w-0 overflow-hidden">
          <div className="flex items-start justify-between gap-2 mb-3">
            <div>
              <h3 className="font-display text-[16px] font-bold text-[#0F172A]">
                Income Source
              </h3>
              <p className="text-[12px] text-[#64748B] mt-0.5">Revenue by payment channel</p>
            </div>
          </div>
          <CategoryBarChart
            items={incomeSources}
            currency={currency}
            exchangeRate={exchangeRate}
            height={235}
            showChannelIcons
          />
        </section>

        <section className="lg:col-span-7 bk-card p-4 sm:p-6 min-w-0 overflow-hidden">
          <div className="flex items-center justify-between gap-2 mb-4">
            <div>
              <h3 className="font-display text-[16px] font-bold text-[#0F172A]">
                Recent Transactions
              </h3>
              <p className="text-[12px] text-[#64748B] mt-0.5">Latest sales and expense activity</p>
            </div>
            <button
              type="button"
              onClick={() => onNavigate('sales')}
              className="text-[12.5px] font-semibold text-[#0F766E] hover:underline cursor-pointer shrink-0"
            >
              View All →
            </button>
          </div>

          <div className="overflow-x-auto -mx-4 px-4 sm:mx-0 sm:px-0">
            <table className="w-full min-w-[540px] text-left border-collapse">
              <thead>
                <tr className="border-b border-slate-100 text-[11px] font-semibold uppercase tracking-wider text-[#64748B]">
                  <th className="py-2.5 pr-3">Transaction</th>
                  <th className="py-2.5 px-3">Date</th>
                  <th className="py-2.5 px-3">Category</th>
                  <th className="py-2.5 px-3 text-right">Amount</th>
                  <th className="py-2.5 pl-3 text-right">Status</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100/80 text-[13px]">
                {recentTransactions.map((tx) => (
                  <tr key={tx.id} className="hover:bg-slate-50/70 transition-colors">
                    <td className="py-3 pr-3">
                      <div className="flex items-center gap-3">
                        <span
                          className={`w-9 h-9 rounded-xl flex items-center justify-center shrink-0 ${
                            tx.isIncome
                              ? 'bg-teal-50 text-[#0F766E]'
                              : 'bg-red-50 text-[#DC2626]'
                          }`}
                        >
                          {tx.isIncome ? (
                            <ShoppingBag className="w-4 h-4" />
                          ) : (
                            <CircleDollarSign className="w-4 h-4" />
                          )}
                        </span>
                        <div className="min-w-0">
                          <div className="font-semibold text-[#0F172A] truncate max-w-[190px]">
                            {tx.title}
                          </div>
                          <div className="text-[11.5px] text-[#64748B]">{tx.channel}</div>
                        </div>
                      </div>
                    </td>
                    <td className="py-3 px-3 text-[#64748B] text-[12.5px] whitespace-nowrap tabular-nums">
                      {formatDisplayDate(tx.date)}
                    </td>
                    <td className="py-3 px-3">
                      <span className="inline-flex rounded-lg bg-slate-100 px-2.5 py-1 text-[11px] font-semibold text-[#475569] whitespace-nowrap">
                        {tx.category}
                      </span>
                    </td>
                    <td
                      className={`py-3 px-3 text-right font-semibold tabular-nums whitespace-nowrap ${
                        tx.isIncome ? 'text-[#16A34A]' : 'text-[#DC2626]'
                      }`}
                    >
                      {tx.isIncome ? '+' : '-'} {formatMoney(tx.amount, currency, exchangeRate)}
                    </td>
                    <td className="py-3 pl-3 text-right">
                      <StatusLabel status={tx.status} />
                    </td>
                  </tr>
                ))}
                {recentTransactions.length === 0 && (
                  <tr>
                    <td colSpan={5} className="py-10 text-center text-[13px] text-[#94A3B8]">
                      No transactions yet. Click <strong>Enter New Sale</strong> or <strong>Load Sample Data</strong> to begin.
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
        </section>
      </div>

      {/* Dedicated Low Stock Alerts Amber Card */}
      <section className="rounded-2xl border border-amber-200/80 bg-gradient-to-r from-amber-50/90 via-white to-amber-50/40 p-4 sm:p-5 shadow-[0_4px_20px_-8px_rgba(245,158,11,0.18)]">
        <div className="flex flex-wrap items-center justify-between gap-3 mb-3">
          <div className="flex items-center gap-3">
            <span className="w-10 h-10 rounded-full bg-amber-100 text-[#B45309] flex items-center justify-center shrink-0">
              <AlertTriangle className="w-5 h-5" />
            </span>
            <div>
              <h3 className="font-display text-[15px] font-bold text-[#0F172A]">
                Low Stock Alerts
              </h3>
              <p className="text-[12px] text-[#64748B]">
                {lowStockItems.length === 0
                  ? 'All inventory items are well stocked.'
                  : `${lowStockItems.length} product(s) are running low and need restocking.`}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={() => onNavigate('inventory')}
            className="rounded-xl border border-amber-200 bg-white px-3.5 py-1.5 text-[12px] font-semibold text-[#B45309] hover:bg-amber-50 transition-colors cursor-pointer"
          >
            Open Inventory →
          </button>
        </div>

        {lowStockItems.length > 0 && (
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3 pt-1">
            {lowStockItems.map((item) => (
              <div
                key={item.id}
                className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-amber-200/70 bg-white px-3.5 py-2.5 min-w-0 overflow-hidden"
              >
                <div className="min-w-0 flex-1">
                  <div className="text-[13px] font-semibold text-[#0F172A] truncate">{item.name}</div>
                  <div className="text-[11.5px] font-medium text-[#DC2626] tabular-nums">
                    {item.stock === 0 ? 'Out of stock' : `${item.stock} left`} · min {item.reorderThreshold}
                  </div>
                </div>
                <StatusLabel status={item.stock === 0 ? 'Out of Stock' : 'Low Stock'} />
              </div>
            ))}
          </div>
        )}
      </section>
    </div>
  );
};

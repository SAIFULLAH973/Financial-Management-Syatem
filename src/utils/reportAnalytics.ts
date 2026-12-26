import {
  CashSaleRecord,
  CurrencyCode,
  ExpenseRecord,
  ProductRecord,
  VendorPaymentRecord,
  VendorRecord,
  WorkspaceSettings,
} from '../types/finance';
import {
  formatDisplayDate,
  formatMoney,
  formatMonthLabel,
  getTodayISO,
  normalizeExchangeRate,
} from './formatters';

export type ReportDatePreset = 'today' | 'week' | 'month' | 'custom' | 'all';

export type ReportSectionId =
  | 'analytics'
  | 'dashboard'
  | 'sales'
  | 'products'
  | 'vendors'
  | 'vendorPayments'
  | 'expenses'
  | 'bills'
  | 'inventory'
  | 'pnl';

export interface ReportSectionMeta {
  id: ReportSectionId;
  label: string;
  sheetName: string;
  description: string;
}

export const REPORT_SECTIONS: ReportSectionMeta[] = [
  {
    id: 'analytics',
    label: 'Analytics & Insights',
    sheetName: 'Analytics & Insights',
    description: 'KPIs, top rankings, trends, plain-text insights & charts',
  },
  {
    id: 'dashboard',
    label: 'Dashboard Summary',
    sheetName: 'Dashboard Summary',
    description: 'Account balances, cash flow & recent transactions',
  },
  {
    id: 'sales',
    label: 'Sales / Orders',
    sheetName: 'Sales & Orders',
    description: 'Complete sales ledger with invoice, customer, discount & profit',
  },
  {
    id: 'products',
    label: 'Products',
    sheetName: 'Products',
    description: 'Item-by-item product catalog with stock sold, remaining & value',
  },
  {
    id: 'vendors',
    label: 'Vendors',
    sheetName: 'Vendors',
    description: 'Vendor contacts, supplied products, paid, pending & last payment',
  },
  {
    id: 'vendorPayments',
    label: 'Vendor Payments',
    sheetName: 'Vendor Payments',
    description: 'Complete payment history with running remaining balance',
  },
  {
    id: 'expenses',
    label: 'Expenses',
    sheetName: 'Expenses',
    description: 'All bills, paid-to, categories, methods, fines & statuses',
  },
  {
    id: 'bills',
    label: 'Bills & Receipts',
    sheetName: 'Bills',
    description: 'All bills and payment proofs with clickable Cloudinary image links',
  },
  {
    id: 'inventory',
    label: 'Inventory with Stock',
    sheetName: 'Inventory Stock',
    description: 'Live stock quantities, Low/Out-of-Stock highlights & valuations',
  },
  {
    id: 'pnl',
    label: 'Profit & Loss',
    sheetName: 'Profit & Loss',
    description: 'Structured P&L statement with category breakdown',
  },
];

export const DEFAULT_REPORT_SECTIONS: Record<ReportSectionId, boolean> = {
  analytics: true,
  dashboard: true,
  sales: true,
  products: true,
  vendors: true,
  vendorPayments: true,
  expenses: true,
  bills: true,
  inventory: true,
  pnl: true,
};

export interface ReportFilterConfig {
  preset: ReportDatePreset;
  startDate: string; // YYYY-MM-DD (used for custom)
  endDate: string; // YYYY-MM-DD (used for custom)
  sections: Record<ReportSectionId, boolean>;
}

export interface FullReportInput {
  workspace: WorkspaceSettings;
  generatedBy: string;
  products: ProductRecord[];
  sales: CashSaleRecord[];
  expenses: ExpenseRecord[];
  vendors: VendorRecord[];
  vendorPayments: VendorPaymentRecord[];
  filter: ReportFilterConfig;
}

export interface ResolvedDateRange {
  preset: ReportDatePreset;
  startDate: string;
  endDate: string;
  prevStartDate: string;
  prevEndDate: string;
  label: string;
  dayCount: number;
  granularity: 'day' | 'month';
}

export interface TimeSeriesPoint {
  key: string;
  label: string;
  sales: number;
  expenses: number;
  vendorPaid: number;
  profit: number;
}

export interface NamedMetric {
  name: string;
  secondary?: string;
  value: number;
  extra?: number;
  qty?: number;
  sharePct: number;
}

export interface NormalizedVendorPaymentRow {
  id: string;
  vendorId: string;
  vendorName: string;
  paymentDate: string;
  paymentMethod: string;
  amount: number;
  remainingAfter: number;
  notes: string;
  proofImage?: string;
}

export interface BillReportRow {
  date: string;
  billNo: string;
  party: string;
  type: 'Expense Bill' | 'Sale Receipt' | 'Vendor Payment';
  amount: number;
  status: string;
  imageUrl?: string;
}

export interface FullReportData {
  businessName: string;
  generatedBy: string;
  generatedAt: string;
  currency: CurrencyCode;
  exchangeRate: number;
  dateRange: ResolvedDateRange;
  logoDataUrl?: string;

  // Filtered records for date-scoped sections
  filteredSales: CashSaleRecord[];
  filteredExpenses: ExpenseRecord[];
  filteredVendorPayments: NormalizedVendorPaymentRow[];

  // Full master records (no missing rows)
  allProducts: ProductRecord[];
  allVendors: VendorRecord[];
  allSales: CashSaleRecord[];
  allExpenses: ExpenseRecord[];
  allVendorPayments: NormalizedVendorPaymentRow[];

  // KPIs
  kpis: {
    totalSales: number;
    totalCOGS: number;
    grossSalesProfit: number;
    totalDiscounts: number;
    totalUnitsSold: number;
    totalPaidExpenses: number;
    totalFines: number;
    totalUnpaidExpenses: number;
    totalVendorPayments: number;
    totalVendorRemaining: number;
    pendingPayments: number;
    netProfit: number;
    profitMarginPct: number;
    // Live account balances (matches Dashboard)
    openingCash: number;
    openingBank: number;
    openingWallets: number;
    cashInHand: number;
    bankBalance: number;
    digitalWallets: number;
    totalLiquidBalance: number;
  };

  // Previous period comparison
  previous: {
    sales: number;
    expenses: number;
    netProfit: number;
  };

  // Analytics tables
  topProductsBySales: NamedMetric[];
  topProductsByProfit: NamedMetric[];
  topVendorsByAmount: NamedMetric[];
  salesBySource: NamedMetric[];
  salesByCategory: NamedMetric[];
  expenseBreakdown: NamedMetric[];
  timeSeries: TimeSeriesPoint[];

  // Daily stats
  bestDay: { date: string; label: string; sales: number; profit: number } | null;
  worstDay: { date: string; label: string; sales: number; profit: number } | null;
  averageDailySales: number;

  // Plain-text narrative insights
  insights: string[];

  // Dashboard recent transactions (latest 20 within period, or latest 20 overall if empty)
  recentTransactions: {
    date: string;
    type: string;
    description: string;
    category: string;
    method: string;
    amount: number;
    status: string;
    isIncome: boolean;
  }[];

  // Product lookup by id
  productById: Map<string, ProductRecord>;
  // Vendor lookup by id
  vendorById: Map<string, VendorRecord>;
  // Enriched cross-table metrics
  stockSoldByProduct: Map<string, number>;
  productCountByVendor: Map<string, number>;
  lastPaymentByVendor: Map<string, string>;
  billsList: BillReportRow[];
}

function addDaysISO(iso: string, delta: number): string {
  const [y, m, d] = iso.slice(0, 10).split('-').map(Number);
  const dt = new Date(Date.UTC(y || 2025, (m || 1) - 1, (d || 1) + delta));
  return dt.toISOString().slice(0, 10);
}

function diffDaysInclusive(startISO: string, endISO: string): number {
  const s = new Date(`${startISO}T00:00:00Z`).getTime();
  const e = new Date(`${endISO}T00:00:00Z`).getTime();
  if (!Number.isFinite(s) || !Number.isFinite(e) || e < s) return 1;
  return Math.max(1, Math.round((e - s) / 86_400_000) + 1);
}

function getMonthBounds(iso: string): { start: string; end: string } {
  const [y, m] = iso.slice(0, 7).split('-').map(Number);
  const start = new Date(Date.UTC(y, m - 1, 1)).toISOString().slice(0, 10);
  const end = new Date(Date.UTC(y, m, 0)).toISOString().slice(0, 10);
  return { start, end };
}

export function resolveReportDateRange(
  preset: ReportDatePreset,
  customStart: string,
  customEnd: string,
  allDates: string[]
): ResolvedDateRange {
  const today = getTodayISO();
  let startDate = today;
  let endDate = today;
  let prevStartDate = addDaysISO(today, -1);
  let prevEndDate = addDaysISO(today, -1);
  let label = '';

  if (preset === 'today') {
    startDate = today;
    endDate = today;
    prevStartDate = addDaysISO(today, -1);
    prevEndDate = addDaysISO(today, -1);
    label = `Today (${formatDisplayDate(today)})`;
  } else if (preset === 'week') {
    const dt = new Date(`${today}T00:00:00Z`);
    const dayOfWeek = dt.getUTCDay(); // 0=Sun, 1=Mon
    const diffToMon = dayOfWeek === 0 ? -6 : 1 - dayOfWeek;
    startDate = addDaysISO(today, diffToMon);
    endDate = addDaysISO(startDate, 6);
    prevStartDate = addDaysISO(startDate, -7);
    prevEndDate = addDaysISO(startDate, -1);
    label = `This Week (${formatDisplayDate(startDate)} – ${formatDisplayDate(endDate)})`;
  } else if (preset === 'month') {
    const cur = getMonthBounds(today);
    startDate = cur.start;
    endDate = cur.end;
    const prevMid = addDaysISO(startDate, -10);
    const prev = getMonthBounds(prevMid);
    prevStartDate = prev.start;
    prevEndDate = prev.end;
    label = `This Month (${formatMonthLabel(today.slice(0, 7))} ${today.slice(0, 4)})`;
  } else if (preset === 'custom') {
    const s = customStart || today;
    const e = customEnd || today;
    startDate = s <= e ? s : e;
    endDate = s <= e ? e : s;
    const len = diffDaysInclusive(startDate, endDate);
    prevEndDate = addDaysISO(startDate, -1);
    prevStartDate = addDaysISO(prevEndDate, -(len - 1));
    label = `Custom (${formatDisplayDate(startDate)} – ${formatDisplayDate(endDate)})`;
  } else {
    // all time
    const valid = allDates.filter((d) => /^\d{4}-\d{2}-\d{2}/.test(d)).sort();
    startDate = valid[0]?.slice(0, 10) || today;
    endDate = valid[valid.length - 1]?.slice(0, 10) || today;
    if (endDate < today) endDate = today;
    prevStartDate = startDate;
    prevEndDate = startDate;
    label = `All Time (${formatDisplayDate(startDate)} – ${formatDisplayDate(endDate)})`;
  }

  const dayCount = diffDaysInclusive(startDate, endDate);
  const granularity: 'day' | 'month' = dayCount <= 62 ? 'day' : 'month';

  return {
    preset,
    startDate,
    endDate,
    prevStartDate,
    prevEndDate,
    label,
    dayCount,
    granularity,
  };
}

function inDateRange(iso: string | undefined, start: string, end: string): boolean {
  if (!iso) return false;
  const d = iso.slice(0, 10);
  return d >= start && d <= end;
}

function shortDayLabel(iso: string): string {
  const [y, m, d] = iso.slice(0, 10).split('-').map(Number);
  const dt = new Date(Date.UTC(y || 2025, (m || 1) - 1, d || 1));
  return dt.toLocaleDateString('en-GB', { day: '2-digit', month: 'short', timeZone: 'UTC' });
}

export function buildFullReportData(input: FullReportInput): FullReportData {
  const { workspace, generatedBy, products, sales, expenses, vendors, vendorPayments, filter } = input;
  const currency: CurrencyCode = workspace.currency || 'Rs';
  const exchangeRate = normalizeExchangeRate(workspace.exchangeRate);

  const productById = new Map<string, ProductRecord>();
  products.forEach((p) => productById.set(p.id, p));

  const vendorById = new Map<string, VendorRecord>();
  vendors.forEach((v) => vendorById.set(v.id, v));

  // Combine real vendor payment records with any vendor.paidAmount not accounted for by sub-docs
  const realPaymentsByVendor = new Map<string, number>();
  const normalizedPayments: NormalizedVendorPaymentRow[] = vendorPayments.map((vp) => {
    realPaymentsByVendor.set(vp.vendorId, (realPaymentsByVendor.get(vp.vendorId) ?? 0) + vp.amount);
    const v = vendorById.get(vp.vendorId);
    return {
      id: vp.id,
      vendorId: vp.vendorId,
      vendorName: v?.vendorName || 'Vendor',
      paymentDate: (vp.paymentDate || '').slice(0, 10),
      paymentMethod: vp.paymentMethod || 'Bank Transfer',
      amount: vp.amount,
      remainingAfter: 0,
      notes: vp.notes || '',
      proofImage: vp.proofImage,
    };
  });

  // Include recorded balance rows if vendor.paidAmount exceeds subcollection docs (e.g. initial paid on creation)
  vendors.forEach((v) => {
    const recorded = realPaymentsByVendor.get(v.id) ?? 0;
    const diff = Math.round(v.paidAmount - recorded);
    if (diff > 0) {
      normalizedPayments.push({
        id: `bal-${v.id}`,
        vendorId: v.id,
        vendorName: v.vendorName,
        paymentDate: (v.dueDate || getTodayISO()).slice(0, 10),
        paymentMethod: 'Bank Transfer',
        amount: diff,
        remainingAfter: 0,
        notes: 'Recorded initial / settled payment',
      });
    }
  });

  // Compute chronological running remaining balance per vendor
  const paymentsGrouped = new Map<string, NormalizedVendorPaymentRow[]>();
  normalizedPayments.forEach((p) => {
    const arr = paymentsGrouped.get(p.vendorId) ?? [];
    arr.push(p);
    paymentsGrouped.set(p.vendorId, arr);
  });
  paymentsGrouped.forEach((rows, vendorId) => {
    const v = vendorById.get(vendorId);
    let running = v ? v.totalAmount : rows.reduce((s, r) => s + r.amount, 0);
    rows.sort((a, b) => a.paymentDate.localeCompare(b.paymentDate));
    rows.forEach((r) => {
      running = Math.max(0, running - r.amount);
      r.remainingAfter = running;
    });
  });

  normalizedPayments.sort((a, b) => b.paymentDate.localeCompare(a.paymentDate));

  // Cross-table enriched lookups
  const stockSoldByProduct = new Map<string, number>();
  sales.forEach((s) => {
    stockSoldByProduct.set(s.productId, (stockSoldByProduct.get(s.productId) ?? 0) + s.quantity);
  });

  const productCountByVendor = new Map<string, number>();
  products.forEach((p) => {
    const key = (p.vendorName || '').trim().toLowerCase();
    if (key) {
      productCountByVendor.set(key, (productCountByVendor.get(key) ?? 0) + 1);
    }
  });

  const lastPaymentByVendor = new Map<string, string>();
  normalizedPayments.forEach((p) => {
    if (!p.paymentDate) return;
    const prev = lastPaymentByVendor.get(p.vendorId);
    if (!prev || p.paymentDate > prev) {
      lastPaymentByVendor.set(p.vendorId, p.paymentDate);
    }
  });

  const allDates: string[] = [
    ...sales.map((s) => s.saleDate),
    ...expenses.map((e) => e.date),
    ...vendors.map((v) => v.dueDate),
    ...normalizedPayments.map((p) => p.paymentDate),
  ];

  const dateRange = resolveReportDateRange(
    filter.preset,
    filter.startDate,
    filter.endDate,
    allDates
  );

  const isAllTime = filter.preset === 'all';
  const filteredSales = isAllTime
    ? [...sales].sort((a, b) => b.saleDate.localeCompare(a.saleDate))
    : sales
        .filter((s) => inDateRange(s.saleDate, dateRange.startDate, dateRange.endDate))
        .sort((a, b) => b.saleDate.localeCompare(a.saleDate));

  const filteredExpenses = isAllTime
    ? [...expenses].sort((a, b) => b.date.localeCompare(a.date))
    : expenses
        .filter((e) => inDateRange(e.date, dateRange.startDate, dateRange.endDate))
        .sort((a, b) => b.date.localeCompare(a.date));

  const filteredVendorPayments = isAllTime
    ? [...normalizedPayments]
    : normalizedPayments.filter((p) =>
        inDateRange(p.paymentDate, dateRange.startDate, dateRange.endDate)
      );

  // Period KPIs
  const totalSales = filteredSales.reduce((a, s) => a + s.totalAmount, 0);
  const totalCOGS = filteredSales.reduce((a, s) => a + s.buyPrice * s.quantity, 0);
  const grossSalesProfit = filteredSales.reduce((a, s) => a + s.profit, 0);
  const totalDiscounts = filteredSales.reduce((a, s) => a + (s.discount || 0), 0);
  const totalUnitsSold = filteredSales.reduce((a, s) => a + s.quantity, 0);

  const paidExpensesPeriod = filteredExpenses.filter((e) => e.status !== 'Unpaid');
  const totalPaidExpenses = paidExpensesPeriod.reduce((a, e) => a + e.amount, 0);
  const totalFines = paidExpensesPeriod.reduce((a, e) => a + (e.fineAmount || 0), 0);
  const totalUnpaidExpenses = filteredExpenses
    .filter((e) => e.status === 'Unpaid')
    .reduce((a, e) => a + e.amount, 0);

  const totalVendorPayments = filteredVendorPayments.reduce((a, p) => a + p.amount, 0);
  const totalVendorRemaining = vendors.reduce(
    (a, v) => a + Math.max(0, v.totalAmount - v.paidAmount),
    0
  );
  const allUnpaidExpenses = expenses
    .filter((e) => e.status === 'Unpaid')
    .reduce((a, e) => a + e.amount, 0);
  const pendingPayments = allUnpaidExpenses + totalVendorRemaining;

  const totalOutflowPeriod = totalPaidExpenses + totalFines + totalVendorPayments;
  const netProfit = totalSales - totalOutflowPeriod;
  const profitMarginPct = totalSales > 0 ? (netProfit / totalSales) * 100 : 0;

  // Live balances (EXACT match with DashboardView.tsx)
  const openingCash = workspace.openingCash ?? 0;
  const openingBank = workspace.openingBank ?? 0;
  const openingWallets = workspace.openingWallets ?? 0;
  const allPaidExp = expenses.filter((e) => e.status !== 'Unpaid');

  const cashSalesAll = sales
    .filter((s) => s.paymentMethod === 'Cash')
    .reduce((a, b) => a + b.totalAmount, 0);
  const bankSalesAll = sales
    .filter((s) => s.paymentMethod === 'Bank Transfer')
    .reduce((a, b) => a + b.totalAmount, 0);
  const walletSalesAll = sales
    .filter((s) => s.paymentMethod === 'JazzCash' || s.paymentMethod === 'EasyPaisa')
    .reduce((a, b) => a + b.totalAmount, 0);

  const cashExpAll = allPaidExp
    .filter((e) => e.paymentMethod === 'Cash')
    .reduce((a, b) => a + b.amount + (b.fineAmount || 0), 0);
  const bankExpAll = allPaidExp
    .filter((e) => e.paymentMethod === 'Bank Transfer' || !e.paymentMethod)
    .reduce((a, b) => a + b.amount + (b.fineAmount || 0), 0);
  const walletExpAll = allPaidExp
    .filter((e) => e.paymentMethod === 'JazzCash' || e.paymentMethod === 'EasyPaisa')
    .reduce((a, b) => a + b.amount + (b.fineAmount || 0), 0);

  const allVendorPaidTotal = vendors.reduce((a, b) => a + b.paidAmount, 0);
  const cashInHand = openingCash + cashSalesAll - cashExpAll;
  const bankBalance = openingBank + bankSalesAll - bankExpAll - allVendorPaidTotal;
  const digitalWallets = openingWallets + walletSalesAll - walletExpAll;

  // Previous period comparison (for insights)
  const prevSales = isAllTime
    ? 0
    : sales
        .filter((s) => inDateRange(s.saleDate, dateRange.prevStartDate, dateRange.prevEndDate))
        .reduce((a, s) => a + s.totalAmount, 0);
  const prevExpenses = isAllTime
    ? 0
    : expenses
        .filter(
          (e) =>
            e.status !== 'Unpaid' &&
            inDateRange(e.date, dateRange.prevStartDate, dateRange.prevEndDate)
        )
        .reduce((a, e) => a + e.amount + (e.fineAmount || 0), 0) +
      normalizedPayments
        .filter((p) => inDateRange(p.paymentDate, dateRange.prevStartDate, dateRange.prevEndDate))
        .reduce((a, p) => a + p.amount, 0);
  const prevNetProfit = prevSales - prevExpenses;

  // Top 5 Products by Sales & by Profit
  const prodStats = new Map<string, { name: string; sales: number; profit: number; qty: number }>();
  filteredSales.forEach((s) => {
    const key = s.productName || 'Unknown';
    const cur = prodStats.get(key) ?? { name: key, sales: 0, profit: 0, qty: 0 };
    cur.sales += s.totalAmount;
    cur.profit += s.profit;
    cur.qty += s.quantity;
    prodStats.set(key, cur);
  });

  const topProductsBySales: NamedMetric[] = Array.from(prodStats.values())
    .sort((a, b) => b.sales - a.sales)
    .slice(0, 5)
    .map((p) => ({
      name: p.name,
      value: p.sales,
      extra: p.profit,
      qty: p.qty,
      sharePct: totalSales > 0 ? (p.sales / totalSales) * 100 : 0,
    }));

  const topProductsByProfit: NamedMetric[] = Array.from(prodStats.values())
    .sort((a, b) => b.profit - a.profit)
    .slice(0, 5)
    .map((p) => ({
      name: p.name,
      value: p.profit,
      extra: p.sales,
      qty: p.qty,
      sharePct: grossSalesProfit > 0 ? (p.profit / grossSalesProfit) * 100 : 0,
    }));

  // Top 5 Vendors by Amount (all vendors so payables view is comprehensive)
  const totalVendorBilled = vendors.reduce((a, v) => a + v.totalAmount, 0);
  const topVendorsByAmount: NamedMetric[] = [...vendors]
    .sort((a, b) => b.totalAmount - a.totalAmount)
    .slice(0, 5)
    .map((v) => ({
      name: v.vendorName,
      secondary: v.status,
      value: v.totalAmount,
      extra: Math.max(0, v.totalAmount - v.paidAmount),
      sharePct: totalVendorBilled > 0 ? (v.totalAmount / totalVendorBilled) * 100 : 0,
    }));

  // Sales by Source (Payment Channel)
  const sourceMap = new Map<string, { val: number; qty: number }>();
  filteredSales.forEach((s) => {
    const cur = sourceMap.get(s.paymentMethod) ?? { val: 0, qty: 0 };
    cur.val += s.totalAmount;
    cur.qty += s.quantity;
    sourceMap.set(s.paymentMethod, cur);
  });
  const salesBySource: NamedMetric[] = Array.from(sourceMap.entries())
    .sort((a, b) => b[1].val - a[1].val)
    .map(([name, d]) => ({
      name,
      value: d.val,
      qty: d.qty,
      sharePct: totalSales > 0 ? (d.val / totalSales) * 100 : 0,
    }));

  // Sales by Product Category
  const catMap = new Map<string, { val: number; qty: number }>();
  filteredSales.forEach((s) => {
    const prod = productById.get(s.productId);
    const cat = prod?.category || 'General';
    const cur = catMap.get(cat) ?? { val: 0, qty: 0 };
    cur.val += s.totalAmount;
    cur.qty += s.quantity;
    catMap.set(cat, cur);
  });
  const salesByCategory: NamedMetric[] = Array.from(catMap.entries())
    .sort((a, b) => b[1].val - a[1].val)
    .map(([name, d]) => ({
      name,
      value: d.val,
      qty: d.qty,
      sharePct: totalSales > 0 ? (d.val / totalSales) * 100 : 0,
    }));

  // Expense Breakdown by Category (includes paid + late fines in period, plus unpaid if none paid)
  const expCatMap = new Map<string, number>();
  filteredExpenses.forEach((e) => {
    const amt = e.amount + (e.fineAmount || 0);
    expCatMap.set(e.category, (expCatMap.get(e.category) ?? 0) + amt);
  });
  const totalExpForBreakdown = Array.from(expCatMap.values()).reduce((a, b) => a + b, 0);
  const expenseBreakdown: NamedMetric[] = Array.from(expCatMap.entries())
    .sort((a, b) => b[1] - a[1])
    .map(([name, value]) => ({
      name,
      value,
      sharePct: totalExpForBreakdown > 0 ? (value / totalExpForBreakdown) * 100 : 0,
    }));

  // Time Series (Day-wise for <= 62 days, Month-wise otherwise)
  const seriesMap = new Map<string, { sales: number; expenses: number; vendorPaid: number }>();
  const getKey = (iso: string) =>
    dateRange.granularity === 'day' ? iso.slice(0, 10) : iso.slice(0, 7);

  filteredSales.forEach((s) => {
    const k = getKey(s.saleDate);
    const cur = seriesMap.get(k) ?? { sales: 0, expenses: 0, vendorPaid: 0 };
    cur.sales += s.totalAmount;
    seriesMap.set(k, cur);
  });
  paidExpensesPeriod.forEach((e) => {
    const k = getKey(e.date);
    const cur = seriesMap.get(k) ?? { sales: 0, expenses: 0, vendorPaid: 0 };
    cur.expenses += e.amount + (e.fineAmount || 0);
    seriesMap.set(k, cur);
  });
  filteredVendorPayments.forEach((p) => {
    const k = getKey(p.paymentDate);
    const cur = seriesMap.get(k) ?? { sales: 0, expenses: 0, vendorPaid: 0 };
    cur.vendorPaid += p.amount;
    seriesMap.set(k, cur);
  });

  const timeSeries: TimeSeriesPoint[] = Array.from(seriesMap.entries())
    .sort((a, b) => a[0].localeCompare(b[0]))
    .map(([key, v]) => {
      const totalExp = v.expenses + v.vendorPaid;
      return {
        key,
        label:
          dateRange.granularity === 'day'
            ? shortDayLabel(key)
            : `${formatMonthLabel(key)} ${key.slice(2, 4)}`,
        sales: v.sales,
        expenses: totalExp,
        vendorPaid: v.vendorPaid,
        profit: v.sales - totalExp,
      };
    });

  // Daily stats (Best Day, Worst Day, Average Daily Sales)
  const dayMap = new Map<string, { sales: number; exp: number }>();
  filteredSales.forEach((s) => {
    const d = s.saleDate.slice(0, 10);
    const cur = dayMap.get(d) ?? { sales: 0, exp: 0 };
    cur.sales += s.totalAmount;
    dayMap.set(d, cur);
  });
  paidExpensesPeriod.forEach((e) => {
    const d = e.date.slice(0, 10);
    const cur = dayMap.get(d) ?? { sales: 0, exp: 0 };
    cur.exp += e.amount + (e.fineAmount || 0);
    dayMap.set(d, cur);
  });
  filteredVendorPayments.forEach((p) => {
    const d = p.paymentDate.slice(0, 10);
    const cur = dayMap.get(d) ?? { sales: 0, exp: 0 };
    cur.exp += p.amount;
    dayMap.set(d, cur);
  });

  const dayEntries = Array.from(dayMap.entries()).map(([date, v]) => ({
    date,
    label: formatDisplayDate(date),
    sales: v.sales,
    profit: v.sales - v.exp,
  }));

  const activeSaleDays = dayEntries.filter((d) => d.sales > 0);
  const sortedBySales = [...activeSaleDays].sort((a, b) => b.sales - a.sales);
  const bestDay = sortedBySales[0] ?? null;
  const worstDay =
    sortedBySales.length > 0 ? sortedBySales[sortedBySales.length - 1] : null;
  const averageDailySales =
    dateRange.dayCount > 0 ? totalSales / Math.max(1, isAllTime ? Math.max(1, activeSaleDays.length) : dateRange.dayCount) : 0;

  // Plain-text narrative insights
  const insights: string[] = [];
  if (!isAllTime && prevSales > 0) {
    const pct = ((totalSales - prevSales) / prevSales) * 100;
    insights.push(
      `Sales ${pct >= 0 ? 'increased' : 'decreased'} by ${Math.abs(pct).toFixed(1)}% vs previous period (${formatMoney(totalSales, currency, exchangeRate)} vs ${formatMoney(prevSales, currency, exchangeRate)}).`
    );
  } else if (totalSales > 0) {
    insights.push(
      `Total recorded sales for ${dateRange.label} reached ${formatMoney(totalSales, currency, exchangeRate)} across ${filteredSales.length} order(s) and ${totalUnitsSold} unit(s).`
    );
  } else {
    insights.push(`No sales orders were recorded during ${dateRange.label}.`);
  }

  if (!isAllTime && prevExpenses > 0) {
    const pct = ((totalOutflowPeriod - prevExpenses) / prevExpenses) * 100;
    insights.push(
      `Total outflows (expenses, fines & vendor payments) ${pct >= 0 ? 'increased' : 'decreased'} by ${Math.abs(pct).toFixed(1)}% vs previous period (${formatMoney(totalOutflowPeriod, currency, exchangeRate)} vs ${formatMoney(prevExpenses, currency, exchangeRate)}).`
    );
  }

  if (topProductsBySales.length > 0) {
    const top = topProductsBySales[0];
    insights.push(
      `Top product "${top.name}" contributes ${top.sharePct.toFixed(1)}% of total sales (${formatMoney(top.value, currency, exchangeRate)}).`
    );
  }

  if (expenseBreakdown.length > 0) {
    const topExp = expenseBreakdown[0];
    insights.push(
      `Largest expense category is "${topExp.name}" at ${topExp.sharePct.toFixed(1)}% (${formatMoney(topExp.value, currency, exchangeRate)}).`
    );
  }

  if (totalSales > 0) {
    const status =
      profitMarginPct >= 20
        ? 'healthy'
        : profitMarginPct >= 0
        ? 'moderate'
        : 'negative (operating at a loss)';
    insights.push(
      `Net profit margin is ${profitMarginPct.toFixed(1)}% (${status}), generating ${formatMoney(netProfit, currency, exchangeRate)} net profit.`
    );
  }

  if (bestDay) {
    insights.push(
      `Best sales day was ${bestDay.label} with ${formatMoney(bestDay.sales, currency, exchangeRate)} in sales.`
    );
  }

  const lowStockCount = products.filter((p) => p.stock <= p.reorderThreshold).length;
  if (lowStockCount > 0) {
    insights.push(
      `${lowStockCount} product(s) are at or below their reorder stock threshold and require restocking.`
    );
  }

  if (pendingPayments > 0) {
    insights.push(
      `Total pending obligations stand at ${formatMoney(pendingPayments, currency, exchangeRate)} (${formatMoney(allUnpaidExpenses, currency, exchangeRate)} unpaid bills + ${formatMoney(totalVendorRemaining, currency, exchangeRate)} vendor dues).`
    );
  }

  if (totalFines > 0) {
    insights.push(
      `Late payment fines cost ${formatMoney(totalFines, currency, exchangeRate)} during this period — paying bills before deadlines will protect margin.`
    );
  }

  // Recent transactions ledger (matching Dashboard)
  const txSourceSales = filteredSales.length > 0 ? filteredSales : sales.slice(0, 10);
  const txSourceExp = filteredExpenses.length > 0 ? filteredExpenses : expenses.slice(0, 10);
  const txSourceVP = filteredVendorPayments.length > 0 ? filteredVendorPayments : normalizedPayments.slice(0, 8);
  const recentTransactions = [
    ...txSourceSales.map((s) => ({
      date: s.saleDate,
      type: 'Sale',
      description: `${s.productName} (x${s.quantity})`,
      category: 'Sales',
      method: s.paymentMethod,
      amount: s.totalAmount,
      status: 'Paid',
      isIncome: true,
    })),
    ...txSourceExp.map((e) => ({
      date: e.date,
      type: 'Expense',
      description: e.title,
      category: e.category,
      method: e.paymentMethod || '—',
      amount: e.amount + (e.fineAmount || 0),
      status: e.status,
      isIncome: false,
    })),
    ...txSourceVP.map((p) => ({
      date: p.paymentDate,
      type: 'Vendor Payment',
      description: `Paid to ${p.vendorName}`,
      category: 'Vendor',
      method: p.paymentMethod,
      amount: p.amount,
      status: 'Paid',
      isIncome: false,
    })),
  ]
    .sort((a, b) => b.date.localeCompare(a.date))
    .slice(0, 25);

  const generatedAt = new Date().toLocaleString('en-GB', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });

  // Unified Bills & Receipts ledger (all expenses + sales/vendor payments that carry a bill/proof)
  const billsList: BillReportRow[] = [
    ...filteredExpenses.map((e) => ({
      date: (e.date || '').slice(0, 10),
      billNo: e.billNo || `EXP-${e.id.slice(-6).toUpperCase()}`,
      party: e.paidTo || e.category || e.title,
      type: 'Expense Bill' as const,
      amount: e.amount + (e.fineAmount || 0),
      status: e.status,
      imageUrl: e.proofImage,
    })),
    ...filteredSales
      .filter((s) => Boolean(s.proofImage || s.invoiceNo))
      .map((s) => ({
        date: (s.saleDate || '').slice(0, 10),
        billNo: s.invoiceNo || `INV-${s.id.slice(-6).toUpperCase()}`,
        party: s.customerName || 'Walk-in Customer',
        type: 'Sale Receipt' as const,
        amount: s.totalAmount,
        status: 'Paid',
        imageUrl: s.proofImage,
      })),
    ...filteredVendorPayments
      .filter((vp) => Boolean(vp.proofImage))
      .map((vp) => ({
        date: vp.paymentDate,
        billNo: `VPY-${vp.id.slice(-6).toUpperCase()}`,
        party: vp.vendorName,
        type: 'Vendor Payment' as const,
        amount: vp.amount,
        status: 'Paid',
        imageUrl: vp.proofImage,
      })),
  ].sort((a, b) => b.date.localeCompare(a.date));

  return {
    businessName: workspace.businessName || 'BrandKrafte',
    generatedBy: generatedBy || 'Account Owner',
    generatedAt,
    currency,
    exchangeRate,
    dateRange,
    logoDataUrl: workspace.logoDataUrl,
    filteredSales,
    filteredExpenses,
    filteredVendorPayments,
    allProducts: [...products].sort((a, b) => a.name.localeCompare(b.name)),
    allVendors: [...vendors].sort((a, b) => a.dueDate.localeCompare(b.dueDate)),
    allSales: sales,
    allExpenses: expenses,
    allVendorPayments: normalizedPayments,
    kpis: {
      totalSales,
      totalCOGS,
      grossSalesProfit,
      totalDiscounts,
      totalUnitsSold,
      totalPaidExpenses,
      totalFines,
      totalUnpaidExpenses,
      totalVendorPayments,
      totalVendorRemaining,
      pendingPayments,
      netProfit,
      profitMarginPct,
      openingCash,
      openingBank,
      openingWallets,
      cashInHand,
      bankBalance,
      digitalWallets,
      totalLiquidBalance: cashInHand + bankBalance + digitalWallets,
    },
    previous: {
      sales: prevSales,
      expenses: prevExpenses,
      netProfit: prevNetProfit,
    },
    topProductsBySales,
    topProductsByProfit,
    topVendorsByAmount,
    salesBySource,
    salesByCategory,
    expenseBreakdown,
    timeSeries,
    bestDay,
    worstDay,
    averageDailySales,
    insights,
    recentTransactions,
    productById,
    vendorById,
    stockSoldByProduct,
    productCountByVendor,
    lastPaymentByVendor,
    billsList,
  };
}

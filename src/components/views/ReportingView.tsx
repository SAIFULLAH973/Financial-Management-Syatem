import React, { useMemo, useState } from 'react';
import {
  FileDown,
  FileSpreadsheet,
  UploadCloud,
  Calendar,
  TrendingUp,
  Wallet,
  Printer,
  CheckSquare,
  Square,
  Loader2,
  BarChart3,
  Image as ImageIcon,
} from 'lucide-react';
import {
  CashSaleRecord,
  CurrencyCode,
  ExpenseRecord,
  ProductRecord,
  VendorPaymentRecord,
  VendorRecord,
  WorkspaceSettings,
} from '../../types/finance';
import {
  buildStatementSummary,
  exportTemplateExcel,
  exportToExcel,
  exportToPdf,
  parseSpreadsheetFile,
  ReportColumnDef,
  ReportSummaryItem,
} from '../../utils/exports';
import {
  buildFullReportData,
  DEFAULT_REPORT_SECTIONS,
  REPORT_SECTIONS,
  ReportDatePreset,
  ReportSectionId,
} from '../../utils/reportAnalytics';
import { exportFullSystemExcel } from '../../utils/fullReportExcel';
import { exportFullSystemPdf } from '../../utils/fullReportPdf';
import {
  formatDisplayDate,
  formatExchangeRateLabel,
  formatMoney,
  getCurrencyFullLabel,
  getTodayISO,
  normalizeExchangeRate,
} from '../../utils/formatters';

type ReportKind =
  | 'pnl'
  | 'cashflow'
  | 'sales'
  | 'expenses'
  | 'vendors'
  | 'inventory';

interface ReportingViewProps {
  workspace: WorkspaceSettings;
  generatedBy?: string;
  products: ProductRecord[];
  sales: CashSaleRecord[];
  expenses: ExpenseRecord[];
  vendors: VendorRecord[];
  onLoadAllVendorPayments?: () => Promise<VendorPaymentRecord[]>;
  onImportProducts: (rows: Omit<ProductRecord, 'id' | 'ownerId' | 'createdAt' | 'updatedAt'>[]) => Promise<number>;
  onImportExpenses: (rows: { category: string; title: string; amount: number; date: string; deadline: string }[]) => Promise<number>;
  onNotify: (title: string, detail?: string, tone?: 'success' | 'info' | 'warning' | 'error') => void;
}

const REPORT_TABS: { id: ReportKind; label: string; title: string }[] = [
  { id: 'pnl', label: 'Profit & Loss', title: 'Profit & Loss Statement' },
  { id: 'cashflow', label: 'Cash Flow', title: 'Cash Flow Statement' },
  { id: 'sales', label: 'Sales Ledger', title: 'Sales Ledger Report' },
  { id: 'expenses', label: 'Expenses', title: 'Expense Tracking Report' },
  { id: 'vendors', label: 'Vendors', title: 'Vendor Payables Report' },
  { id: 'inventory', label: 'Inventory', title: 'Inventory Valuation & Profit Margin Report' },
];

const DATE_PRESETS: { id: ReportDatePreset; label: string }[] = [
  { id: 'today', label: 'Today' },
  { id: 'week', label: 'This Week' },
  { id: 'month', label: 'This Month' },
  { id: 'custom', label: 'Custom' },
  { id: 'all', label: 'All Time' },
];

export const ReportingView: React.FC<ReportingViewProps> = ({
  workspace,
  generatedBy = 'Account Owner',
  products,
  sales,
  expenses,
  vendors,
  onLoadAllVendorPayments,
  onImportProducts,
  onImportExpenses,
  onNotify,
}) => {
  const currency: CurrencyCode = workspace.currency || 'Rs';
  const exchangeRate = normalizeExchangeRate(workspace.exchangeRate);

  // Full Report Builder Filter State (Default: This Month, ALL sections checked)
  const [fullPreset, setFullPreset] = useState<ReportDatePreset>('month');
  const [customStart, setCustomStart] = useState<string>(() => {
    const t = getTodayISO();
    return `${t.slice(0, 7)}-01`;
  });
  const [customEnd, setCustomEnd] = useState<string>(() => getTodayISO());
  const [selectedSections, setSelectedSections] = useState<Record<ReportSectionId, boolean>>({
    ...DEFAULT_REPORT_SECTIONS,
  });
  const [exportingFullExcel, setExportingFullExcel] = useState(false);
  const [exportingFullPdf, setExportingFullPdf] = useState(false);

  // Single-Tab Quick Preview State (preserved existing functionality)
  const [periodType, setPeriodType] = useState<'monthly' | 'yearly'>('monthly');
  const [selectedPeriod, setSelectedPeriod] = useState<string>(() => getTodayISO().slice(0, 7));
  const [reportKind, setReportKind] = useState<ReportKind>('pnl');
  const [importTarget, setImportTarget] = useState<'products' | 'expenses'>('products');
  const [importing, setImporting] = useState(false);
  const [exportingExcel, setExportingExcel] = useState(false);
  const [exportingPdf, setExportingPdf] = useState(false);
  const [failedLogoUrl, setFailedLogoUrl] = useState<string | null>(null);
  const showHeaderLogo = Boolean(workspace.logoDataUrl && workspace.logoDataUrl !== failedLogoUrl);

  const selectedSectionCount = REPORT_SECTIONS.filter((s) => selectedSections[s.id]).length;

  const toggleSection = (id: ReportSectionId) => {
    setSelectedSections((prev) => ({ ...prev, [id]: !prev[id] }));
  };

  const setAllSections = (val: boolean) => {
    const next: Record<ReportSectionId, boolean> = { ...DEFAULT_REPORT_SECTIONS };
    REPORT_SECTIONS.forEach((s) => {
      next[s.id] = val;
    });
    setSelectedSections(next);
  };

  const prepareFullData = async () => {
    const vendorPayments = onLoadAllVendorPayments ? await onLoadAllVendorPayments() : [];
    return buildFullReportData({
      workspace,
      generatedBy,
      products,
      sales,
      expenses,
      vendors,
      vendorPayments,
      filter: {
        preset: fullPreset,
        startDate: customStart,
        endDate: customEnd,
        sections: selectedSections,
      },
    });
  };

  const handleDownloadFullExcel = async () => {
    if (selectedSectionCount === 0) {
      onNotify('No Sections Selected', 'Please check at least one section to include.', 'warning');
      return;
    }
    setExportingFullExcel(true);
    try {
      const fullData = await prepareFullData();
      await exportFullSystemExcel(fullData, selectedSections);
      onNotify(
        'Full Excel Report Ready',
        `${selectedSectionCount} sheet(s) exported with Analytics, Charts & complete data (${getCurrencyFullLabel(currency)}).`
      );
    } catch (err) {
      console.error('Full Excel export failed:', err);
      onNotify('Export Failed', 'Could not generate full Excel workbook.', 'error');
    } finally {
      setExportingFullExcel(false);
    }
  };

  const handleDownloadFullPdf = async () => {
    if (selectedSectionCount === 0) {
      onNotify('No Sections Selected', 'Please check at least one section to include.', 'warning');
      return;
    }
    setExportingFullPdf(true);
    try {
      const fullData = await prepareFullData();
      await exportFullSystemPdf(fullData, selectedSections);
      onNotify(
        'Full PDF Report Ready',
        `${selectedSectionCount} section(s) exported with centered logo, charts & full tables (${getCurrencyFullLabel(currency)}).`
      );
    } catch (err) {
      console.error('Full PDF export failed:', err);
      onNotify('Export Failed', 'Could not generate full PDF report.', 'error');
    } finally {
      setExportingFullPdf(false);
    }
  };

  // Preview KPI line for selected full-report date range (updates instantaneously)
  const filterPreview = useMemo(() => {
    return buildFullReportData({
      workspace,
      generatedBy,
      products,
      sales,
      expenses,
      vendors,
      vendorPayments: [],
      filter: {
        preset: fullPreset,
        startDate: customStart,
        endDate: customEnd,
        sections: selectedSections,
      },
    });
  }, [workspace, generatedBy, products, sales, expenses, vendors, fullPreset, customStart, customEnd, selectedSections]);

  // Existing single-tab report preview logic
  const availableMonths = useMemo(() => {
    const set = new Set<string>([getTodayISO().slice(0, 7)]);
    sales.forEach((s) => set.add(s.saleDate.slice(0, 7)));
    expenses.forEach((e) => set.add(e.date.slice(0, 7)));
    vendors.forEach((v) => set.add(v.dueDate.slice(0, 7)));
    return Array.from(set).sort().reverse();
  }, [sales, expenses, vendors]);

  const availableYears = useMemo(() => {
    const set = new Set<string>([getTodayISO().slice(0, 4)]);
    sales.forEach((s) => set.add(s.saleDate.slice(0, 4)));
    expenses.forEach((e) => set.add(e.date.slice(0, 4)));
    vendors.forEach((v) => set.add(v.dueDate.slice(0, 4)));
    return Array.from(set).sort().reverse();
  }, [sales, expenses, vendors]);

  const matchPeriod = (iso: string) =>
    periodType === 'monthly'
      ? iso.startsWith(selectedPeriod.slice(0, 7))
      : iso.startsWith(selectedPeriod.slice(0, 4));

  const currentMonthKey = getTodayISO().slice(0, 7);
  const currentYearKey = getTodayISO().slice(0, 4);

  const monthlyNet = useMemo(() => {
    const inc = sales.filter((s) => s.saleDate.startsWith(currentMonthKey)).reduce((a, b) => a + b.totalAmount, 0);
    const exp = expenses
      .filter((e) => e.status !== 'Unpaid' && e.date.startsWith(currentMonthKey))
      .reduce((a, b) => a + b.amount + (b.fineAmount || 0), 0);
    const vnd = vendors
      .filter((v) => v.dueDate.startsWith(currentMonthKey))
      .reduce((a, b) => a + b.paidAmount, 0);
    return inc - exp - vnd;
  }, [sales, expenses, vendors, currentMonthKey]);

  const yearlyNet = useMemo(() => {
    const inc = sales.filter((s) => s.saleDate.startsWith(currentYearKey)).reduce((a, b) => a + b.totalAmount, 0);
    const exp = expenses
      .filter((e) => e.status !== 'Unpaid' && e.date.startsWith(currentYearKey))
      .reduce((a, b) => a + b.amount + (b.fineAmount || 0), 0);
    const vnd = vendors
      .filter((v) => v.dueDate.startsWith(currentYearKey))
      .reduce((a, b) => a + b.paidAmount, 0);
    return inc - exp - vnd;
  }, [sales, expenses, vendors, currentYearKey]);

  const totalCashFlowAll = useMemo(() => sales.reduce((a, b) => a + b.totalAmount, 0), [sales]);

  const filteredSales = sales.filter((s) => matchPeriod(s.saleDate));
  const filteredExpenses = expenses.filter((e) => matchPeriod(e.date));
  const filteredVendors = vendors.filter((v) => matchPeriod(v.dueDate));
  const filteredVendorPaid = filteredVendors
    .filter((v) => v.paidAmount > 0)
    .reduce((s, v) => s + v.paidAmount, 0);

  const totalIncome = filteredSales.reduce((s, r) => s + r.totalAmount, 0);
  const totalBaseExpense = filteredExpenses
    .filter((e) => e.status !== 'Unpaid')
    .reduce((s, e) => s + e.amount, 0);
  const totalFines = filteredExpenses
    .filter((e) => e.status !== 'Unpaid')
    .reduce((s, e) => s + (e.fineAmount || 0), 0);
  const netProfit = totalIncome - (totalBaseExpense + totalFines + filteredVendorPaid);

  const reportSpec = useMemo((): {
    title: string;
    sheetName: string;
    subtitle: string;
    orientation: 'portrait' | 'landscape';
    columns: ReportColumnDef[];
    rows: (string | number | null | undefined)[][];
    totalsRow?: (string | number | null | undefined)[];
    summaryItems: ReportSummaryItem[];
  } => {
    const periodLabel = `${periodType === 'monthly' ? 'Month' : 'Year'}: ${selectedPeriod}`;

    if (reportKind === 'pnl') {
      const totalRecords =
        filteredSales.length +
        filteredExpenses.filter((e) => e.status !== 'Unpaid').length +
        filteredVendors.filter((v) => v.paidAmount > 0).length;
      return {
        title: 'Profit & Loss Statement',
        sheetName: 'Profit & Loss',
        subtitle: periodLabel,
        orientation: 'portrait',
        columns: [
          { header: 'Statement Line Item', align: 'left', type: 'text', width: 52 },
          { header: 'Entries', align: 'right', type: 'number', width: 16 },
          { header: `Amount (${getCurrencyFullLabel(currency)})`, align: 'right', type: 'currency', width: 32 },
        ],
        rows: [
          ['Cash Sales Income', filteredSales.length, totalIncome],
          [
            'Operating Expenses (Paid / Late Paid)',
            filteredExpenses.filter((e) => e.status !== 'Unpaid').length,
            -totalBaseExpense,
          ],
          [
            'Late Payment Fines',
            filteredExpenses.filter((e) => e.status !== 'Unpaid' && e.fineAmount > 0).length,
            -totalFines,
          ],
          [
            'Vendor Payments Disbursed',
            filteredVendors.filter((v) => v.paidAmount > 0).length,
            -filteredVendorPaid,
          ],
        ],
        totalsRow: ['Net Profit / (Loss)', totalRecords, netProfit],
        summaryItems: buildStatementSummary(
          totalIncome,
          totalBaseExpense,
          filteredVendorPaid,
          totalFines,
          totalRecords,
          currency,
          exchangeRate
        ),
      };
    }

    if (reportKind === 'cashflow') {
      const methods = ['Cash', 'JazzCash', 'EasyPaisa', 'Bank Transfer'] as const;
      const rows = methods.map((m) => {
        const inflow = filteredSales
          .filter((s) => s.paymentMethod === m)
          .reduce((s, r) => s + r.totalAmount, 0);
        const expOut = filteredExpenses
          .filter((e) => e.status !== 'Unpaid' && e.paymentMethod === m)
          .reduce((s, e) => s + e.amount + (e.fineAmount || 0), 0);
        return [m, inflow, expOut, inflow - expOut];
      });
      const sumIn = rows.reduce((a, r) => a + Number(r[1]), 0);
      const sumOut = rows.reduce((a, r) => a + Number(r[2]), 0);
      const sumNet = sumIn - sumOut;
      return {
        title: 'Cash Flow Statement',
        sheetName: 'Cash Flow',
        subtitle: periodLabel,
        orientation: 'portrait',
        columns: [
          { header: 'Payment Channel', align: 'left', type: 'text', width: 32 },
          { header: 'Cash Inflow', align: 'right', type: 'currency', width: 22 },
          { header: 'Cash Outflow', align: 'right', type: 'currency', width: 22 },
          { header: 'Net Flow', align: 'right', type: 'currency', width: 24 },
        ],
        rows,
        totalsRow: ['Total Cash Flow', sumIn, sumOut, sumNet],
        summaryItems: [
          { label: 'Active Channels', value: String(methods.length), rawValue: methods.length, valueType: 'number' },
          { label: 'Total Inflows', value: formatMoney(sumIn, currency, exchangeRate), rawValue: sumIn, valueType: 'currency', tone: 'positive' },
          { label: 'Total Outflows', value: formatMoney(sumOut, currency, exchangeRate), rawValue: sumOut, valueType: 'currency', tone: 'negative' },
          { label: 'Net Cash Flow', value: formatMoney(sumNet, currency, exchangeRate), rawValue: sumNet, valueType: 'currency', tone: sumNet >= 0 ? 'accent' : 'negative' },
        ],
      };
    }

    if (reportKind === 'sales') {
      const totalQty = filteredSales.reduce((a, s) => a + s.quantity, 0);
      const totalDiscount = filteredSales.reduce((a, s) => a + (s.discount || 0), 0);
      const totalSalesAmt = filteredSales.reduce((a, s) => a + s.totalAmount, 0);
      const totalProfit = filteredSales.reduce((a, s) => a + s.profit, 0);
      return {
        title: 'Sales Ledger Report',
        sheetName: 'Sales Ledger',
        subtitle: periodLabel,
        orientation: 'landscape',
        columns: [
          { header: 'Date', align: 'center', type: 'date', width: 13 },
          { header: 'Product', align: 'left', type: 'text', width: 27 },
          { header: 'Method', align: 'left', type: 'text', width: 14 },
          { header: 'Qty', align: 'right', type: 'number', width: 7 },
          { header: 'Unit Price', align: 'right', type: 'currency', width: 13 },
          { header: 'Discount', align: 'right', type: 'currency', width: 11 },
          { header: 'Total Amount', align: 'right', type: 'currency', width: 14 },
          { header: 'Profit', align: 'right', type: 'currency', width: 13 },
        ],
        rows: filteredSales.map((s) => [
          formatDisplayDate(s.saleDate),
          s.productName,
          s.paymentMethod,
          s.quantity,
          s.sellPrice,
          s.discount || 0,
          s.totalAmount,
          s.profit,
        ]),
        totalsRow: ['TOTAL', `${filteredSales.length} Sale(s)`, '', totalQty, '', totalDiscount, totalSalesAmt, totalProfit],
        summaryItems: [
          { label: 'Total Records', value: String(filteredSales.length), rawValue: filteredSales.length, valueType: 'number' },
          { label: 'Units Sold', value: totalQty.toLocaleString('en-US'), rawValue: totalQty, valueType: 'number' },
          { label: 'Total Discounts', value: formatMoney(totalDiscount, currency, exchangeRate), rawValue: totalDiscount, valueType: 'currency' },
          { label: 'Total Sales Amount', value: formatMoney(totalSalesAmt, currency, exchangeRate), rawValue: totalSalesAmt, valueType: 'currency', tone: 'positive' },
          { label: 'Total Gross Profit', value: formatMoney(totalProfit, currency, exchangeRate), rawValue: totalProfit, valueType: 'currency', tone: 'accent' },
        ],
      };
    }

    if (reportKind === 'expenses') {
      const paidAmt = filteredExpenses
        .filter((e) => e.status === 'Paid' || e.status === 'Late Paid')
        .reduce((a, e) => a + e.amount + (e.fineAmount || 0), 0);
      const pendingAmt = filteredExpenses
        .filter((e) => e.status === 'Unpaid')
        .reduce((a, e) => a + e.amount, 0);
      const sumAmt = filteredExpenses.reduce((a, e) => a + e.amount, 0);
      const sumFines = filteredExpenses.reduce((a, e) => a + (e.fineAmount || 0), 0);
      return {
        title: 'Expense Tracking Report',
        sheetName: 'Expenses',
        subtitle: periodLabel,
        orientation: 'landscape',
        columns: [
          { header: 'Date', align: 'center', type: 'date', width: 12 },
          { header: 'Deadline', align: 'center', type: 'date', width: 12 },
          { header: 'Category', align: 'left', type: 'text', width: 14 },
          { header: 'Expense Title', align: 'left', type: 'text', width: 24 },
          { header: 'Method', align: 'left', type: 'text', width: 13 },
          { header: 'Status', align: 'center', type: 'text', width: 11 },
          { header: 'Amount', align: 'right', type: 'currency', width: 13 },
          { header: 'Fine', align: 'right', type: 'currency', width: 11 },
          { header: 'Total', align: 'right', type: 'currency', width: 13 },
        ],
        rows: filteredExpenses.map((e) => [
          formatDisplayDate(e.date),
          formatDisplayDate(e.deadline),
          e.category,
          e.title,
          e.paymentMethod || '—',
          e.status,
          e.amount,
          e.fineAmount || 0,
          e.amount + (e.fineAmount || 0),
        ]),
        totalsRow: ['TOTAL', '', '', `${filteredExpenses.length} Expense(s)`, '', '', sumAmt, sumFines, sumAmt + sumFines],
        summaryItems: [
          { label: 'Total Records', value: String(filteredExpenses.length), rawValue: filteredExpenses.length, valueType: 'number' },
          { label: 'Paid (incl. Fines)', value: formatMoney(paidAmt, currency, exchangeRate), rawValue: paidAmt, valueType: 'currency', tone: 'positive' },
          { label: 'Pending / Unpaid', value: formatMoney(pendingAmt, currency, exchangeRate), rawValue: pendingAmt, valueType: 'currency', tone: pendingAmt > 0 ? 'negative' : 'default' },
          { label: 'Total Late Fines', value: formatMoney(sumFines, currency, exchangeRate), rawValue: sumFines, valueType: 'currency', tone: sumFines > 0 ? 'negative' : 'default' },
          { label: 'Grand Total Billed', value: formatMoney(sumAmt + sumFines, currency, exchangeRate), rawValue: sumAmt + sumFines, valueType: 'currency', tone: 'accent' },
        ],
      };
    }

    if (reportKind === 'vendors') {
      const totalBilled = vendors.reduce((a, v) => a + v.totalAmount, 0);
      const totalPaid = vendors.reduce((a, v) => a + v.paidAmount, 0);
      const totalRemaining = totalBilled - totalPaid;
      return {
        title: 'Vendor Payables Report',
        sheetName: 'Vendor Payables',
        subtitle: 'All Active & Settled Payables',
        orientation: 'landscape',
        columns: [
          { header: 'Due Date', align: 'center', type: 'date', width: 13 },
          { header: 'Vendor Name', align: 'left', type: 'text', width: 22 },
          { header: 'Item / Description', align: 'left', type: 'text', width: 28 },
          { header: 'Status', align: 'center', type: 'text', width: 11 },
          { header: 'Total Cost', align: 'right', type: 'currency', width: 14 },
          { header: 'Paid', align: 'right', type: 'currency', width: 14 },
          { header: 'Remaining', align: 'right', type: 'currency', width: 14 },
        ],
        rows: vendors.map((v) => [
          formatDisplayDate(v.dueDate),
          v.vendorName,
          v.itemDescription,
          v.status,
          v.totalAmount,
          v.paidAmount,
          Math.max(0, v.totalAmount - v.paidAmount),
        ]),
        totalsRow: ['TOTAL', `${vendors.length} Vendor(s)`, '', '', totalBilled, totalPaid, totalRemaining],
        summaryItems: [
          { label: 'Total Records', value: String(vendors.length), rawValue: vendors.length, valueType: 'number' },
          { label: 'Total Payable Cost', value: formatMoney(totalBilled, currency, exchangeRate), rawValue: totalBilled, valueType: 'currency' },
          { label: 'Total Paid', value: formatMoney(totalPaid, currency, exchangeRate), rawValue: totalPaid, valueType: 'currency', tone: 'positive' },
          { label: 'Remaining Due', value: formatMoney(totalRemaining, currency, exchangeRate), rawValue: totalRemaining, valueType: 'currency', tone: totalRemaining > 0 ? 'negative' : 'accent' },
        ],
      };
    }

    const totalUnits = products.reduce((a, p) => a + p.stock, 0);
    const totalCostVal = products.reduce((a, p) => a + p.buyPrice * p.stock, 0);
    const totalRetailVal = products.reduce((a, p) => a + p.sellPrice * p.stock, 0);
    const potentialProfit = totalRetailVal - totalCostVal;
    const lowStockCount = products.filter((p) => p.stock <= p.reorderThreshold).length;
    return {
      title: 'Inventory Valuation & Profit Margin Report',
      sheetName: 'Inventory',
      subtitle: 'Current Live Stock Snapshot',
      orientation: 'landscape',
      columns: [
        { header: 'SKU', align: 'left', type: 'text', width: 13 },
        { header: 'Product Name', align: 'left', type: 'text', width: 26 },
        { header: 'Category', align: 'left', type: 'text', width: 14 },
        { header: 'Stock', align: 'right', type: 'number', width: 9 },
        { header: 'Buy Price', align: 'right', type: 'currency', width: 13 },
        { header: 'Sell Price', align: 'right', type: 'currency', width: 13 },
        { header: 'Margin %', align: 'right', type: 'percent', width: 10 },
        { header: 'Stock Value (Cost)', align: 'right', type: 'currency', width: 15 },
      ],
      rows: products.map((p) => {
        const marginPct = p.sellPrice > 0 ? ((p.sellPrice - p.buyPrice) / p.sellPrice) * 100 : 0;
        return [
          p.sku,
          p.name,
          p.category,
          p.stock,
          p.buyPrice,
          p.sellPrice,
          Number(marginPct.toFixed(1)),
          p.buyPrice * p.stock,
        ];
      }),
      totalsRow: [
        'TOTAL',
        `${products.length} Product(s)`,
        `${lowStockCount} Low Stock`,
        totalUnits,
        '',
        '',
        totalRetailVal > 0 ? Number(((potentialProfit / totalRetailVal) * 100).toFixed(1)) : 0,
        totalCostVal,
      ],
      summaryItems: [
        { label: 'Total Products', value: String(products.length), rawValue: products.length, valueType: 'number' },
        { label: 'Total Stock Units', value: totalUnits.toLocaleString('en-US'), rawValue: totalUnits, valueType: 'number' },
        { label: 'Inventory Cost Value', value: formatMoney(totalCostVal, currency, exchangeRate), rawValue: totalCostVal, valueType: 'currency' },
        { label: 'Projected Retail Value', value: formatMoney(totalRetailVal, currency, exchangeRate), rawValue: totalRetailVal, valueType: 'currency', tone: 'positive' },
        { label: 'Potential Gross Profit', value: formatMoney(potentialProfit, currency, exchangeRate), rawValue: potentialProfit, valueType: 'currency', tone: 'accent' },
      ],
    };
  }, [
    reportKind,
    periodType,
    selectedPeriod,
    currency,
    exchangeRate,
    filteredSales,
    filteredExpenses,
    filteredVendors,
    filteredVendorPaid,
    vendors,
    products,
    totalIncome,
    totalBaseExpense,
    totalFines,
    netProfit,
  ]);

  const safeFileSlug =
    workspace.businessName.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/(^-|-$)/g, '') || 'brandkrafte';

  const handleDownloadQuickPdf = async () => {
    setExportingPdf(true);
    try {
      await exportToPdf({
        filename: `${safeFileSlug}-${reportKind}-${selectedPeriod}.pdf`,
        sheetName: reportSpec.sheetName,
        businessName: workspace.businessName,
        reportTitle: reportSpec.title,
        subtitle: reportSpec.subtitle,
        generatedBy,
        currency,
        exchangeRate,
        logoDataUrl: workspace.logoDataUrl,
        columns: reportSpec.columns,
        rows: reportSpec.rows,
        totalsRow: reportSpec.totalsRow,
        summaryItems: reportSpec.summaryItems,
        orientation: reportSpec.orientation,
      });
      onNotify('PDF Downloaded', `${reportSpec.title} saved as PDF.`);
    } catch {
      onNotify('Export Failed', 'Could not generate PDF report.', 'error');
    } finally {
      setExportingPdf(false);
    }
  };

  const handleDownloadQuickExcel = async () => {
    setExportingExcel(true);
    try {
      await exportToExcel({
        filename: `${safeFileSlug}-${reportKind}-${selectedPeriod}.xlsx`,
        sheetName: reportSpec.sheetName,
        businessName: workspace.businessName,
        reportTitle: reportSpec.title,
        subtitle: reportSpec.subtitle,
        generatedBy,
        currency,
        exchangeRate,
        logoDataUrl: workspace.logoDataUrl,
        columns: reportSpec.columns,
        rows: reportSpec.rows,
        totalsRow: reportSpec.totalsRow,
        summaryItems: reportSpec.summaryItems,
        orientation: reportSpec.orientation,
      });
      onNotify('Excel Downloaded', `${reportSpec.title} saved as styled .xlsx workbook.`);
    } catch {
      onNotify('Export Failed', 'Could not generate Excel workbook.', 'error');
    } finally {
      setExportingExcel(false);
    }
  };

  const handlePrint = () => {
    window.print();
  };

  const handleDownloadTemplate = async () => {
    if (importTarget === 'products') {
      await exportTemplateExcel(
        'brandkrafte-inventory-template.xlsx',
        'Products',
        ['SKU', 'Name', 'Category', 'BuyPrice', 'SellPrice', 'Stock', 'ReorderThreshold'],
        [['BK-NEW-1', 'Sample Product Item', 'Hardware', 1500, 2400, 20, 5]],
        [3, 4],
        'Rs'
      );
    } else {
      await exportTemplateExcel(
        'brandkrafte-expenses-template.xlsx',
        'Expenses',
        ['Category', 'Title', 'Amount', 'Date', 'Deadline'],
        [['Utilities', 'Internet Bill', 4500, getTodayISO(), getTodayISO()]],
        [2],
        'Rs'
      );
    }
  };

  const handleImportFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setImporting(true);
    try {
      const rows = await parseSpreadsheetFile(file);
      if (rows.length === 0) {
        onNotify('Empty File', 'No rows found in uploaded spreadsheet.', 'warning');
        return;
      }
      if (importTarget === 'products') {
        const mapped = rows
          .map((r) => ({
            sku: String(r.SKU ?? r.sku ?? `BK-${Math.floor(100 + Math.random() * 899)}`),
            name: String(r.Name ?? r.name ?? '').trim(),
            category: String(r.Category ?? r.category ?? 'General'),
            buyPrice: Number(r.BuyPrice ?? r.buyPrice ?? 0),
            sellPrice: Number(r.SellPrice ?? r.sellPrice ?? 0),
            stock: Number(r.Stock ?? r.stock ?? 0),
            reorderThreshold: Number(r.ReorderThreshold ?? r.reorderThreshold ?? 5),
          }))
          .filter((r) => r.name.length > 0);
        const count = await onImportProducts(mapped);
        onNotify('Import Complete', `${count} inventory products imported.`);
      } else {
        const mapped = rows
          .map((r) => ({
            category: String(r.Category ?? r.category ?? 'Utilities'),
            title: String(r.Title ?? r.title ?? '').trim(),
            amount: Number(r.Amount ?? r.amount ?? 0),
            date: String(r.Date ?? r.date ?? getTodayISO()).slice(0, 10),
            deadline: String(r.Deadline ?? r.deadline ?? getTodayISO()).slice(0, 10),
          }))
          .filter((r) => r.title.length > 0 && r.amount > 0);
        const count = await onImportExpenses(mapped);
        onNotify('Import Complete', `${count} expenses imported.`);
      }
    } catch {
      onNotify('Import Failed', 'Please use a valid .xlsx or .csv file matching the template.', 'error');
    } finally {
      setImporting(false);
      e.target.value = '';
    }
  };

  const formatPreviewCell = (val: string | number | null | undefined, col: ReportColumnDef) => {
    if (val === null || val === undefined || val === '') return '—';
    if (typeof val === 'number' && Number.isFinite(val)) {
      if (col.type === 'currency') return formatMoney(val, currency, exchangeRate);
      if (col.type === 'percent') return `${val.toFixed(1)}%`;
      if (col.type === 'number') return val.toLocaleString('en-US');
    }
    return String(val);
  };

  const alignClass = (col: ReportColumnDef) => {
    const a =
      col.align ??
      (col.type === 'currency' || col.type === 'number' || col.type === 'percent'
        ? 'right'
        : col.type === 'date'
        ? 'center'
        : 'left');
    return a === 'right' ? 'text-right' : a === 'center' ? 'text-center' : 'text-left';
  };

  const printedAt = new Date().toLocaleString('en-GB', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });

  const needsPeriodFilter = reportKind !== 'vendors' && reportKind !== 'inventory';

  return (
    <>
      <div className="space-y-5 print:hidden">
        {/* Top 3 Summary Cards */}
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
          <div className="bk-card p-5">
            <div className="flex items-center gap-3">
              <span className="w-10 h-10 rounded-full bg-teal-50 text-[#0F766E] flex items-center justify-center shrink-0">
                <Calendar className="w-5 h-5" />
              </span>
              <span className="text-[13px] font-medium text-[#64748B]">Monthly Profit & Loss</span>
            </div>
            <div
              className={`mt-4 font-display text-[23px] font-bold tabular-nums ${
                monthlyNet >= 0 ? 'text-[#16A34A]' : 'text-[#DC2626]'
              }`}
            >
              {formatMoney(monthlyNet, currency, exchangeRate)}
            </div>
            <div className="mt-1 text-[11.5px] text-[#64748B]">Period: {currentMonthKey}</div>
          </div>

          <div className="bk-card-hero p-5 text-white relative overflow-hidden">
            <div className="pointer-events-none absolute -right-8 -top-8 w-28 h-28 rounded-full bg-white/10" />
            <div className="relative flex items-center gap-3">
              <span className="w-10 h-10 rounded-full bg-white/20 text-white flex items-center justify-center shrink-0">
                <TrendingUp className="w-5 h-5" />
              </span>
              <span className="text-[13px] font-semibold text-white/90">Yearly Profit & Loss</span>
            </div>
            <div className="relative mt-4 font-display text-[24px] font-extrabold tabular-nums">
              {formatMoney(yearlyNet, currency, exchangeRate)}
            </div>
            <div className="relative mt-1 text-[11.5px] text-white/80">Fiscal Year {currentYearKey}</div>
          </div>

          <div className="bk-card p-5">
            <div className="flex items-center gap-3">
              <span className="w-10 h-10 rounded-full bg-slate-100 text-[#0F172A] flex items-center justify-center shrink-0">
                <Wallet className="w-5 h-5" />
              </span>
              <span className="text-[13px] font-medium text-[#64748B]">Total Cash Flow</span>
            </div>
            <div className="mt-4 font-display text-[23px] font-bold text-[#0F172A] tabular-nums">
              {formatMoney(totalCashFlowAll, currency, exchangeRate)}
            </div>
            <div className="mt-1 text-[11.5px] text-[#64748B]">Cumulative sales inflows</div>
          </div>
        </div>

        {/* FULL SYSTEM REPORT DOWNLOAD BUILDER (Excel + PDF with Logo, Analytics, Charts & All Sheets) */}
        <section className="bk-card overflow-hidden border border-teal-200/80">
          <div className="bg-gradient-to-r from-[#F0FDFA] to-white px-4 sm:px-6 py-4 border-b border-teal-100 flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-3 min-w-0">
              <span className="w-10 h-10 rounded-xl bg-[#0F766E] text-white flex items-center justify-center shrink-0">
                <BarChart3 className="w-5 h-5" />
              </span>
              <div className="min-w-0">
                <h3 className="font-display text-[16px] font-bold text-[#0F172A]">
                  Complete System Report Download
                </h3>
                <p className="text-[12.5px] text-[#64748B]">
                  Light executive theme with centered logo, analytics, charts, and full tabular data across Excel & PDF.
                </p>
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-2.5 w-full sm:w-auto">
              <button
                type="button"
                disabled={exportingFullExcel || selectedSectionCount === 0}
                onClick={handleDownloadFullExcel}
                className="flex-1 sm:flex-initial justify-center inline-flex items-center gap-2 rounded-xl border border-emerald-300 bg-emerald-50 px-4 py-2.5 text-[12.5px] font-semibold text-[#15803D] hover:bg-emerald-100 transition-colors cursor-pointer disabled:opacity-60 whitespace-nowrap"
              >
                {exportingFullExcel ? (
                  <Loader2 className="w-4 h-4 animate-spin" />
                ) : (
                  <FileSpreadsheet className="w-4 h-4" />
                )}
                <span>{exportingFullExcel ? 'Building Excel...' : 'Download Full Excel'}</span>
              </button>
              <button
                type="button"
                disabled={exportingFullPdf || selectedSectionCount === 0}
                onClick={handleDownloadFullPdf}
                className="flex-1 sm:flex-initial justify-center bk-btn-primary inline-flex items-center gap-2 px-4 py-2.5 text-[12.5px] font-semibold cursor-pointer disabled:opacity-60 whitespace-nowrap"
              >
                {exportingFullPdf ? (
                  <Loader2 className="w-4 h-4 animate-spin" />
                ) : (
                  <FileDown className="w-4 h-4" />
                )}
                <span>{exportingFullPdf ? 'Building PDF...' : 'Download Full PDF'}</span>
              </button>
            </div>
          </div>

          <div className="p-4 sm:p-6 space-y-5">
            {/* Step 1: Date Range Filter */}
            <div className="flex flex-wrap items-center justify-between gap-4">
              <div className="max-w-full">
                <div className="text-[11.5px] font-bold uppercase tracking-wider text-[#0F766E] mb-2">
                  1. Date Range
                </div>
                <div className="flex flex-wrap items-center gap-1 rounded-xl bg-slate-100 p-1">
                  {DATE_PRESETS.map((p) => (
                    <button
                      key={p.id}
                      type="button"
                      onClick={() => setFullPreset(p.id)}
                      className={`px-2.5 sm:px-3.5 py-1.5 text-[11.5px] sm:text-[12px] font-semibold rounded-lg transition-colors cursor-pointer whitespace-nowrap ${
                        fullPreset === p.id
                          ? 'bg-[#0F766E] text-white shadow-xs'
                          : 'text-[#64748B] hover:text-[#0F172A]'
                      }`}
                    >
                      {p.label}
                    </button>
                  ))}
                </div>
              </div>

              {fullPreset === 'custom' && (
                <div className="flex flex-wrap items-end gap-3">
                  <div>
                    <label className="block text-[11px] font-semibold text-[#64748B] mb-1">
                      Start Date
                    </label>
                    <input
                      type="date"
                      value={customStart}
                      onChange={(e) => setCustomStart(e.target.value)}
                      className="rounded-xl border border-slate-200 bg-white px-3 py-1.5 text-[12.5px] font-medium text-[#0F172A] focus:border-[#0F766E] focus:outline-none"
                    />
                  </div>
                  <div>
                    <label className="block text-[11px] font-semibold text-[#64748B] mb-1">
                      End Date
                    </label>
                    <input
                      type="date"
                      value={customEnd}
                      onChange={(e) => setCustomEnd(e.target.value)}
                      className="rounded-xl border border-slate-200 bg-white px-3 py-1.5 text-[12.5px] font-medium text-[#0F172A] focus:border-[#0F766E] focus:outline-none"
                    />
                  </div>
                </div>
              )}
            </div>

            {/* Step 2: Section / Sheet Checkboxes */}
            <div>
              <div className="flex flex-wrap items-center justify-between gap-2 mb-2.5">
                <span className="text-[11.5px] font-bold uppercase tracking-wider text-[#0F766E]">
                  2. Sections / Excel Sheets to Include ({selectedSectionCount} of {REPORT_SECTIONS.length})
                </span>
                <div className="flex items-center gap-3 text-[12px] font-semibold">
                  <button
                    type="button"
                    onClick={() => setAllSections(true)}
                    className="text-[#0F766E] hover:underline cursor-pointer"
                  >
                    Select All
                  </button>
                  <span className="text-slate-300">|</span>
                  <button
                    type="button"
                    onClick={() => setAllSections(false)}
                    className="text-[#64748B] hover:text-[#0F172A] hover:underline cursor-pointer"
                  >
                    Clear
                  </button>
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2.5">
                {REPORT_SECTIONS.map((sec) => {
                  const checked = selectedSections[sec.id];
                  return (
                    <button
                      key={sec.id}
                      type="button"
                      onClick={() => toggleSection(sec.id)}
                      className={`flex items-start gap-2.5 rounded-xl border p-3 text-left transition-colors cursor-pointer ${
                        checked
                          ? 'border-[#0F766E]/50 bg-[#F0FDFA]'
                          : 'border-slate-200 bg-white hover:bg-slate-50'
                      }`}
                    >
                      {checked ? (
                        <CheckSquare className="w-4 h-4 text-[#0F766E] shrink-0 mt-0.5" />
                      ) : (
                        <Square className="w-4 h-4 text-slate-400 shrink-0 mt-0.5" />
                      )}
                      <div className="min-w-0">
                        <div className={`text-[12.5px] font-semibold ${checked ? 'text-[#0F172A]' : 'text-[#64748B]'}`}>
                          {sec.label}
                        </div>
                        <div className="text-[11px] text-[#64748B] truncate">
                          {sec.description}
                        </div>
                      </div>
                    </button>
                  );
                })}
              </div>
            </div>

            {/* Live Header & Period Snapshot Strip */}
            <div className="rounded-xl border border-slate-200 bg-[#F8FAFC] px-4 py-3 flex flex-wrap items-center justify-between gap-3 text-[12px]">
              <div className="flex flex-wrap items-center gap-3 text-[#334155]">
                <span className="inline-flex items-center gap-1.5 font-semibold text-[#0F766E]">
                  <ImageIcon className="w-3.5 h-3.5" />
                  {workspace.logoDataUrl ? 'Business logo included (centered)' : 'No logo uploaded (name only)'}
                </span>
                <span className="text-slate-300">|</span>
                <span>
                  <strong className="text-[#0F172A]">{filterPreview.dateRange.label}</strong>
                </span>
                <span className="text-slate-300">|</span>
                <span className="font-semibold text-[#0F766E]">
                  {getCurrencyFullLabel(currency)}
                  {currency === 'USD' ? ` · ${formatExchangeRateLabel(exchangeRate)}` : ''}
                </span>
              </div>
              <div className="flex flex-wrap items-center gap-3 text-[#475569] tabular-nums">
                <span><strong>{filterPreview.filteredSales.length}</strong> sales</span>
                <span><strong>{filterPreview.filteredExpenses.length}</strong> expenses</span>
                <span><strong>{products.length}</strong> products</span>
                <span><strong>{vendors.length}</strong> vendors</span>
              </div>
            </div>
          </div>
        </section>

        {/* Quick Single-Report Preview & Controls */}
        <div className="bk-card p-3.5 sm:p-4 flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-1 rounded-xl bg-slate-100 p-1 w-full sm:w-auto">
            {REPORT_TABS.map((tab) => (
              <button
                key={tab.id}
                type="button"
                onClick={() => setReportKind(tab.id)}
                className={`px-2.5 sm:px-3 py-1.5 text-[11.5px] sm:text-[12px] font-semibold rounded-lg transition-colors cursor-pointer whitespace-nowrap ${
                  reportKind === tab.id
                    ? 'bg-white text-[#0F172A] shadow-xs'
                    : 'text-[#64748B] hover:text-[#0F172A]'
                }`}
              >
                {tab.label}
              </button>
            ))}
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {needsPeriodFilter && (
              <>
                <div className="inline-flex rounded-full bg-slate-100 p-1">
                  <button
                    type="button"
                    onClick={() => {
                      setPeriodType('monthly');
                      setSelectedPeriod(availableMonths[0]);
                    }}
                    className={`px-3 py-1.5 text-[12px] font-semibold rounded-full transition-colors cursor-pointer ${
                      periodType === 'monthly'
                        ? 'bg-[#0F766E] text-white'
                        : 'text-[#64748B]'
                    }`}
                  >
                    Monthly
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setPeriodType('yearly');
                      setSelectedPeriod(availableYears[0]);
                    }}
                    className={`px-3 py-1.5 text-[12px] font-semibold rounded-full transition-colors cursor-pointer ${
                      periodType === 'yearly'
                        ? 'bg-[#0F766E] text-white'
                        : 'text-[#64748B]'
                    }`}
                  >
                    Yearly
                  </button>
                </div>

                <select
                  value={selectedPeriod}
                  onChange={(e) => setSelectedPeriod(e.target.value)}
                  className="rounded-xl border border-slate-200 bg-white px-3 py-1.5 text-[12.5px] font-semibold text-[#0F172A] focus:border-[#0F766E] focus:outline-none"
                >
                  {(periodType === 'monthly' ? availableMonths : availableYears).map((p) => (
                    <option key={p} value={p}>
                      {p}
                    </option>
                  ))}
                </select>
              </>
            )}
            <button
              type="button"
              onClick={handlePrint}
              className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3 py-1.5 text-[12px] font-semibold text-[#0F172A] hover:bg-slate-50 transition-colors cursor-pointer"
            >
              <Printer className="w-3.5 h-3.5" />
              <span>Print</span>
            </button>
            <button
              type="button"
              disabled={exportingExcel}
              onClick={handleDownloadQuickExcel}
              className="inline-flex items-center gap-1.5 rounded-xl border border-emerald-200 bg-emerald-50 px-3 py-1.5 text-[12px] font-semibold text-[#15803D] hover:bg-emerald-100 transition-colors cursor-pointer disabled:opacity-60"
            >
              <FileSpreadsheet className="w-3.5 h-3.5" />
              <span>{exportingExcel ? '...' : 'Excel'}</span>
            </button>
            <button
              type="button"
              disabled={exportingPdf}
              onClick={handleDownloadQuickPdf}
              className="inline-flex items-center gap-1.5 rounded-xl border border-teal-200 bg-teal-50 px-3 py-1.5 text-[12px] font-semibold text-[#0F766E] hover:bg-teal-100 transition-colors cursor-pointer disabled:opacity-60"
            >
              <FileDown className="w-3.5 h-3.5" />
              <span>{exportingPdf ? '...' : 'PDF'}</span>
            </button>
          </div>
        </div>

        {/* Light Centered Preview Document Card */}
        <section className="bk-card overflow-hidden bg-white">
          <div className="bg-white border-b-2 border-[#0F766E] px-4 sm:px-6 py-5 sm:py-6 text-center">
            {showHeaderLogo && (
              <img
                src={workspace.logoDataUrl}
                alt={workspace.businessName}
                onError={() => setFailedLogoUrl(workspace.logoDataUrl || null)}
                className="w-[60px] h-[60px] object-contain mx-auto mb-2.5"
              />
            )}
            <h3 className="font-display text-[20px] font-bold tracking-tight text-[#0F766E]">
              {workspace.businessName}
            </h3>
            <p className="text-[13.5px] font-semibold text-[#0F172A] mt-0.5">{reportSpec.title}</p>
            <p className="text-[12px] text-[#64748B] mt-1">
              {reportSpec.subtitle} · Generated {printedAt} by {generatedBy}
            </p>
            <p className="text-[12px] font-semibold text-[#0F766E] mt-1">
              Currency: {getCurrencyFullLabel(currency)}
              {currency === 'USD' ? ` · ${formatExchangeRateLabel(exchangeRate)}` : ''}
            </p>
          </div>

          {/* Summary Strip */}
          <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-2.5 sm:gap-3 px-4 sm:px-6 py-4 bg-[#F8FAFC] border-b border-slate-200/80">
            {reportSpec.summaryItems.map((item) => (
              <div
                key={item.label}
                className={`rounded-xl border px-3 py-2.5 ${
                  item.tone === 'accent'
                    ? 'bg-[#F0FDFA] border-[#0F766E]/40'
                    : 'bg-white border-slate-200/80'
                }`}
              >
                <div className="text-[10.5px] font-semibold uppercase tracking-wider text-[#64748B]">
                  {item.label}
                </div>
                <div
                  className={`mt-1 font-display text-[14.5px] font-bold tabular-nums break-words ${
                    item.tone === 'positive' || item.tone === 'accent'
                      ? 'text-[#0F766E]'
                      : item.tone === 'negative'
                      ? 'text-[#DC2626]'
                      : 'text-[#0F172A]'
                  }`}
                >
                  {item.value}
                </div>
              </div>
            ))}
          </div>

          {/* Light Brand-Colored Header Table */}
          <div className="overflow-x-auto p-4 sm:p-6">
            <table className="w-full min-w-[600px] border-collapse text-[13px] border border-slate-200">
              <thead>
                <tr className="bg-[#0F766E] text-white text-[11.5px] font-semibold uppercase tracking-wider">
                  {reportSpec.columns.map((col) => (
                    <th
                      key={col.header}
                      className={`py-3 px-3.5 border border-[#0D9488] whitespace-nowrap ${alignClass(col)}`}
                    >
                      {col.header}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {reportSpec.rows.length === 0 ? (
                  <tr>
                    <td
                      colSpan={reportSpec.columns.length}
                      className="py-8 text-center text-[#64748B] italic border border-slate-200"
                    >
                      No records found for the selected period.
                    </td>
                  </tr>
                ) : (
                  reportSpec.rows.map((row, rIdx) => (
                    <tr
                      key={rIdx}
                      className={
                        rIdx % 2 === 1
                          ? 'bg-[#F8FAFC] hover:bg-teal-50/40'
                          : 'bg-white hover:bg-teal-50/40'
                      }
                    >
                      {reportSpec.columns.map((col, cIdx) => {
                        const raw = row[cIdx];
                        const isNeg = col.type === 'currency' && typeof raw === 'number' && raw < 0;
                        return (
                          <td
                            key={col.header}
                            className={`py-2.5 px-3.5 border border-slate-200 align-middle break-words ${
                              col.type === 'currency' ||
                              col.type === 'number' ||
                              col.type === 'percent'
                                ? 'tabular-nums font-medium'
                                : ''
                            } ${isNeg ? 'text-[#DC2626]' : 'text-[#0F172A]'} ${alignClass(col)}`}
                          >
                            {formatPreviewCell(raw, col)}
                          </td>
                        );
                      })}
                    </tr>
                  ))
                )}
                {reportSpec.totalsRow && (
                  <tr className="bg-[#CCFBF1] font-bold border-t-2 border-[#0F766E]">
                    {reportSpec.columns.map((col, cIdx) => {
                      const raw = reportSpec.totalsRow?.[cIdx];
                      const isNeg = typeof raw === 'number' && raw < 0;
                      return (
                        <td
                          key={col.header}
                          className={`py-3 px-3.5 border border-slate-200 tabular-nums ${
                            isNeg ? 'text-[#DC2626]' : 'text-[#0F766E]'
                          } ${alignClass(col)}`}
                        >
                          {raw === '' || raw === null || raw === undefined
                            ? ''
                            : formatPreviewCell(raw, col)}
                        </td>
                      );
                    })}
                  </tr>
                )}
              </tbody>
            </table>
          </div>
        </section>

        {/* Separate Clean Import Card */}
        <section className="bk-card p-4 sm:p-6 border-dashed border-2 border-slate-200/90 bg-slate-50/40">
          <div className="flex flex-wrap items-center justify-between gap-4">
            <div>
              <h3 className="font-display text-[15px] font-bold text-[#0F172A]">
                Import Excel / CSV Data
              </h3>
              <p className="text-[12.5px] text-[#64748B] mt-0.5">
                Bulk import your historical Inventory Products or Expenses directly into the cloud database.
              </p>
            </div>
            <button
              type="button"
              onClick={handleDownloadTemplate}
              className="text-[12.5px] font-semibold text-[#0F766E] hover:underline cursor-pointer"
            >
              Download Sample Template (.xlsx)
            </button>
          </div>

          <div className="mt-4 flex flex-wrap items-center gap-3">
            <select
              value={importTarget}
              onChange={(e) => setImportTarget(e.target.value as 'products' | 'expenses')}
              className="rounded-xl border border-slate-200 bg-white px-3.5 py-2.5 text-[13px] font-medium text-[#0F172A]"
            >
              <option value="products">Import Inventory Products</option>
              <option value="expenses">Import Expenses / Bills</option>
            </select>

            <label className="inline-flex items-center gap-2 rounded-xl border border-[#14B8A6] bg-teal-50 px-5 py-2.5 text-[13px] font-semibold text-[#0F766E] hover:bg-teal-100 transition-colors cursor-pointer">
              <UploadCloud className="w-4 h-4" />
              <span>{importing ? 'Importing...' : 'Import Excel / CSV'}</span>
              <input
                type="file"
                accept=".xlsx,.xls,.csv"
                onChange={handleImportFile}
                className="sr-only"
              />
            </label>
            <span className="text-[12px] text-[#64748B]">
              {products.length} products · {expenses.length} expenses currently stored
            </span>
          </div>
        </section>
      </div>

      {/* Dedicated Light Centered Office-Document Print Layout */}
      <div className="hidden print:block print-report-doc text-[#0F172A] bg-white">
        <div className="bg-white px-5 pb-4 pt-2 border-b-2 border-[#0F766E] text-center">
          {showHeaderLogo && (
            <img
              src={workspace.logoDataUrl}
              alt={workspace.businessName}
              onError={() => setFailedLogoUrl(workspace.logoDataUrl || null)}
              className="w-[60px] h-[60px] object-contain mx-auto mb-2"
            />
          )}
          <div className="text-[18pt] font-bold tracking-tight leading-tight text-[#0F766E]">
            {workspace.businessName}
          </div>
          <div className="text-[11pt] font-semibold text-[#0F172A] mt-1">{reportSpec.title}</div>
          <div className="text-[8.5pt] text-[#475569] mt-1">
            Date Range: {reportSpec.subtitle} · Generated {printedAt} by {generatedBy}
          </div>
          <div className="text-[8.5pt] font-semibold text-[#0F766E] mt-0.5">
            Currency: {getCurrencyFullLabel(currency)}
            {currency === 'USD' ? ` · ${formatExchangeRateLabel(exchangeRate)}` : ''} · Records: {reportSpec.rows.length}
          </div>
        </div>

        <div className="mt-3 grid grid-cols-3 gap-2">
          {reportSpec.summaryItems.map((item) => (
            <div
              key={item.label}
              className={`border rounded px-3 py-2 ${
                item.tone === 'accent'
                  ? 'bg-[#F0FDFA] border-[#0F766E]'
                  : 'bg-white border-[#CBD5E1]'
              }`}
            >
              <div className="text-[7pt] uppercase tracking-wider text-[#64748B] font-semibold">
                {item.label}
              </div>
              <div
                className={`text-[10.5pt] font-bold tabular-nums mt-0.5 ${
                  item.tone === 'positive' || item.tone === 'accent'
                    ? 'text-[#0F766E]'
                    : item.tone === 'negative'
                    ? 'text-[#DC2626]'
                    : 'text-[#0F172A]'
                }`}
              >
                {item.value}
              </div>
            </div>
          ))}
        </div>

        <table className="w-full mt-4 border-collapse text-[8.5pt]">
          <thead>
            <tr className="bg-[#0F766E] text-white">
              {reportSpec.columns.map((col) => (
                <th
                  key={col.header}
                  className={`py-2 px-2.5 border border-[#0D9488] font-bold ${alignClass(col)}`}
                >
                  {col.header}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {reportSpec.rows.length === 0 ? (
              <tr>
                <td
                  colSpan={reportSpec.columns.length}
                  className="py-5 text-center border border-[#CBD5E1] text-[#64748B] italic"
                >
                  No records found for the selected period.
                </td>
              </tr>
            ) : (
              reportSpec.rows.map((row, rIdx) => (
                <tr key={rIdx} className={rIdx % 2 === 1 ? 'bg-[#F8FAFC]' : 'bg-white'}>
                  {reportSpec.columns.map((col, cIdx) => {
                    const raw = row[cIdx];
                    const isNeg = col.type === 'currency' && typeof raw === 'number' && raw < 0;
                    return (
                      <td
                        key={col.header}
                        className={`py-1.5 px-2.5 border border-[#CBD5E1] break-words ${
                          isNeg ? 'text-[#DC2626]' : 'text-[#0F172A]'
                        } ${alignClass(col)}`}
                      >
                        {formatPreviewCell(raw, col)}
                      </td>
                    );
                  })}
                </tr>
              ))
            )}
            {reportSpec.totalsRow && (
              <tr className="bg-[#CCFBF1] font-bold">
                {reportSpec.columns.map((col, cIdx) => {
                  const raw = reportSpec.totalsRow?.[cIdx];
                  const isNeg = typeof raw === 'number' && raw < 0;
                  return (
                    <td
                      key={col.header}
                      className={`py-2 px-2.5 border border-[#0F766E] ${
                        isNeg ? 'text-[#DC2626]' : 'text-[#0F766E]'
                      } ${alignClass(col)}`}
                    >
                      {raw === '' || raw === null || raw === undefined
                        ? ''
                        : formatPreviewCell(raw, col)}
                    </td>
                  );
                })}
              </tr>
            )}
          </tbody>
        </table>

        <div className="mt-4 pt-2 border-t border-[#CBD5E1] text-[7.5pt] text-[#64748B] flex items-center justify-between">
          <span>
            {workspace.businessName} · {reportSpec.title}
          </span>
          <span>
            Generated {printedAt} by {generatedBy}
          </span>
        </div>
      </div>
    </>
  );
};

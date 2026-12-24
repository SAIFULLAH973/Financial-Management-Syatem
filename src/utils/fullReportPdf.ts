import jsPDF from 'jspdf';
import autoTable from 'jspdf-autotable';
import { CurrencyCode } from '../types/finance';
import {
  FullReportData,
  NamedMetric,
  ReportSectionId,
} from './reportAnalytics';
import {
  formatDisplayDate,
  formatExchangeRateLabel,
  formatMoney,
  getCurrencyFullLabel,
} from './formatters';
import {
  prepareLogoForExport,
  renderExpenseBreakdownPiePng,
  renderProfitTrendLinePng,
  renderSalesVsExpensesChartPng,
} from './reportMedia';

// Shared Light Brand Palette (exact parity with Excel)
const ACCENT_RGB: [number, number, number] = [15, 118, 110]; // #0F766E
const ACCENT_SOFT_RGB: [number, number, number] = [240, 253, 250]; // #F0FDFA
const ACCENT_TOTAL_RGB: [number, number, number] = [204, 251, 241]; // #CCFBF1
const TEXT_DARK_RGB: [number, number, number] = [15, 23, 42]; // #0F172A
const TEXT_MUTED_RGB: [number, number, number] = [71, 85, 105]; // #475569
const TEXT_LIGHT_RGB: [number, number, number] = [100, 116, 139]; // #64748B
const ZEBRA_RGB: [number, number, number] = [248, 250, 252]; // #F8FAFC
const BORDER_RGB: [number, number, number] = [203, 213, 225]; // #CBD5E1
const DANGER_RGB: [number, number, number] = [220, 38, 38]; // #DC2626
const SUCCESS_RGB: [number, number, number] = [21, 128, 61]; // #15803D

type Align = 'left' | 'right' | 'center';
type ColKind = 'text' | 'currency' | 'number' | 'percent' | 'date' | 'status';

interface PdfCol {
  header: string;
  kind: ColKind;
  weight: number;
  align?: Align;
}

function alignOf(col: PdfCol): Align {
  if (col.align) return col.align;
  if (col.kind === 'currency' || col.kind === 'number' || col.kind === 'percent') return 'right';
  if (col.kind === 'date' || col.kind === 'status') return 'center';
  return 'left';
}

function fmtCell(
  val: string | number | null | undefined,
  col: PdfCol,
  currency: CurrencyCode,
  rate: number
): string {
  if (val === null || val === undefined || val === '') return '—';
  if (typeof val === 'number' && Number.isFinite(val)) {
    if (col.kind === 'currency') return formatMoney(val, currency, rate);
    if (col.kind === 'percent') return `${val.toFixed(1)}%`;
    if (col.kind === 'number') return val.toLocaleString('en-US');
  }
  return String(val);
}

export async function exportFullSystemPdf(
  data: FullReportData,
  sections: Record<ReportSectionId, boolean>
): Promise<void> {
  // A4 Landscape gives every full-system table crisp, generous breathing room
  const doc = new jsPDF({ orientation: 'landscape', unit: 'pt', format: 'a4' });
  const pageWidth = doc.internal.pageSize.getWidth(); // ~841.89pt
  const pageHeight = doc.internal.pageSize.getHeight(); // ~595.28pt
  const marginX = 32;
  const contentW = pageWidth - marginX * 2;
  const bottomLimit = pageHeight - 44;

  const cur = data.currency;
  const rate = data.exchangeRate;
  const logo = await prepareLogoForExport(data.logoDataUrl, 240);

  let y = 24;

  const ensureSpace = (neededPt: number) => {
    if (y + neededPt > bottomLimit) {
      doc.addPage();
      y = 44;
    }
  };

  const drawSectionHeading = (title: string, subtitle?: string) => {
    ensureSpace(46);
    doc.setFillColor(...ACCENT_SOFT_RGB);
    doc.setDrawColor(...BORDER_RGB);
    doc.setLineWidth(0.5);
    doc.rect(marginX, y, contentW, 24, 'FD');
    // Left teal accent bar
    doc.setFillColor(...ACCENT_RGB);
    doc.rect(marginX, y, 4, 24, 'F');

    doc.setFont('helvetica', 'bold');
    doc.setFontSize(10.5);
    doc.setTextColor(...ACCENT_RGB);
    doc.text(title, marginX + 12, y + 15.5);

    if (subtitle) {
      doc.setFont('helvetica', 'normal');
      doc.setFontSize(8);
      doc.setTextColor(...TEXT_LIGHT_RGB);
      doc.text(subtitle, pageWidth - marginX - 10, y + 15, { align: 'right' });
    }
    y += 30;
  };

  const drawSubHeading = (title: string) => {
    ensureSpace(28);
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(9);
    doc.setTextColor(...TEXT_DARK_RGB);
    doc.text(title, marginX, y + 10);
    doc.setDrawColor(...ACCENT_RGB);
    doc.setLineWidth(0.75);
    doc.line(marginX, y + 14, marginX + contentW, y + 14);
    y += 20;
  };

  const drawDataTable = (
    cols: PdfCol[],
    rows: (string | number | null | undefined)[][],
    totalsRow?: (string | number | null | undefined)[],
    emptyMsg = 'No records found for the selected date range.',
    startX = marginX,
    tableWidth = contentW,
    fontSize = 7.6
  ): number => {
    const totalW = cols.reduce((s, c) => s + c.weight, 0);
    const columnStyles: Record<
      number,
      { halign: Align; cellWidth: number; overflow: 'linebreak' }
    > = {};
    cols.forEach((c, i) => {
      columnStyles[i] = {
        halign: alignOf(c),
        cellWidth: (c.weight / totalW) * tableWidth,
        overflow: 'linebreak',
      };
    });

    const body: string[][] =
      rows.length === 0
        ? [cols.map((_, i) => (i === 0 ? emptyMsg : ''))]
        : rows.map((r) => cols.map((c, i) => fmtCell(r[i], c, cur, rate)));

    const hasTotals = Boolean(totalsRow && totalsRow.length > 0);
    if (hasTotals && totalsRow) {
      body.push(
        cols.map((c, i) =>
          totalsRow[i] === '' || totalsRow[i] === undefined || totalsRow[i] === null
            ? ''
            : fmtCell(totalsRow[i], c, cur, rate)
        )
      );
    }

    autoTable(doc, {
      startY: y,
      margin: {
        top: 40,
        bottom: 42,
        left: startX,
        right: pageWidth - startX - tableWidth,
      },
      tableWidth,
      head: [cols.map((c) => c.header)],
      body,
      theme: 'grid',
      columnStyles,
      headStyles: {
        fillColor: ACCENT_RGB,
        textColor: [255, 255, 255],
        fontStyle: 'bold',
        fontSize: Math.min(8.2, fontSize + 0.3),
        cellPadding: { top: 5.5, right: 5, bottom: 5.5, left: 5 },
        lineColor: ACCENT_RGB,
        lineWidth: 0.4,
        valign: 'middle',
      },
      styles: {
        font: 'helvetica',
        fontSize,
        textColor: TEXT_DARK_RGB,
        cellPadding: { top: 4.5, right: 5, bottom: 4.5, left: 5 },
        lineColor: BORDER_RGB,
        lineWidth: 0.35,
        overflow: 'linebreak',
        valign: 'middle',
      },
      alternateRowStyles: {
        fillColor: ZEBRA_RGB,
      },
      didParseCell: (hook) => {
        const col = cols[hook.column.index];
        if (!col) return;
        if (hook.section === 'head') {
          hook.cell.styles.halign = alignOf(col);
          return;
        }
        if (hook.section === 'body') {
          const isTotals = hasTotals && hook.row.index === body.length - 1;
          if (isTotals) {
            hook.cell.styles.fillColor = ACCENT_TOTAL_RGB;
            hook.cell.styles.fontStyle = 'bold';
            const raw = totalsRow?.[hook.column.index];
            hook.cell.styles.textColor =
              typeof raw === 'number' && raw < 0 ? DANGER_RGB : ACCENT_RGB;
            return;
          }
          if (rows.length > 0) {
            const raw = rows[hook.row.index]?.[hook.column.index];
            if (col.kind === 'currency' && typeof raw === 'number' && raw < 0) {
              hook.cell.styles.textColor = DANGER_RGB;
            }
            if (col.kind === 'percent' && typeof raw === 'number' && raw < 0) {
              hook.cell.styles.textColor = DANGER_RGB;
            }
            if (col.kind === 'status' && typeof raw === 'string') {
              const lower = raw.toLowerCase();
              hook.cell.styles.fontStyle = 'bold';
              if (lower.includes('paid') && !lower.includes('unpaid') && !lower.includes('late')) {
                hook.cell.styles.textColor = SUCCESS_RGB;
              } else if (
                lower.includes('unpaid') ||
                lower.includes('overdue') ||
                lower.includes('out') ||
                lower.includes('late')
              ) {
                hook.cell.styles.textColor = DANGER_RGB;
              }
            }
          } else if (hook.row.index === 0) {
            hook.cell.styles.textColor = TEXT_LIGHT_RGB;
            hook.cell.styles.fontStyle = 'italic';
          }
        }
      },
    });

    const finalY = (doc as unknown as { lastAutoTable?: { finalY?: number } }).lastAutoTable?.finalY ?? y + 30;
    y = finalY + 14;
    return finalY;
  };

  // =========================================================================
  // CENTERED LIGHT HEADER (Page 1) — Identical parity with Excel
  // =========================================================================
  const cx = pageWidth / 2;
  if (logo) {
    const logoSizePt = 45; // ~60x60px crisp fixed square
    doc.addImage(logo.dataUrl, 'PNG', cx - logoSizePt / 2, y, logoSizePt, logoSizePt);
    y += logoSizePt + 8;
  } else {
    y += 4;
  }

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(17.5);
  doc.setTextColor(...ACCENT_RGB);
  doc.text(data.businessName, cx, y + 10, { align: 'center' });
  y += 22;

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(11);
  doc.setTextColor(...TEXT_DARK_RGB);
  doc.text('Complete Financial & Analytics Report', cx, y + 6, { align: 'center' });
  y += 16;

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(8.8);
  doc.setTextColor(...TEXT_MUTED_RGB);
  doc.text(`Date Range: ${data.dateRange.label}`, cx, y + 6, { align: 'center' });
  y += 13;

  doc.setFontSize(8.2);
  doc.setTextColor(...TEXT_LIGHT_RGB);
  doc.text(`Generated: ${data.generatedAt}   |   Generated By: ${data.generatedBy}`, cx, y + 6, { align: 'center' });
  y += 13;

  const rateText =
    cur === 'USD'
      ? `   |   Exchange Rate: ${formatExchangeRateLabel(rate)}`
      : '   |   Base Currency: PKR (Rs)';
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(8.6);
  doc.setTextColor(...ACCENT_RGB);
  doc.text(`Currency: ${getCurrencyFullLabel(cur)}${rateText}`, cx, y + 6, { align: 'center' });
  y += 13;

  doc.setDrawColor(...ACCENT_RGB);
  doc.setLineWidth(1.5);
  doc.line(marginX, y, pageWidth - marginX, y);
  y += 16;

  // =========================================================================
  // SECTION 1: ANALYTICS & INSIGHTS
  // =========================================================================
  if (sections.analytics) {
    drawSectionHeading('1. ANALYTICS & INSIGHTS', data.dateRange.label);

    // 7 KPI Summary Cards (4 top + 3 bottom or 7-across compact grid? 4 + 3 is super clean & readable!)
    const kpiDefs: { label: string; value: string; sub: string; tone: 'teal' | 'pos' | 'neg' | 'dark' }[] = [
      { label: 'TOTAL SALES', value: formatMoney(data.kpis.totalSales, cur, rate), sub: `${data.filteredSales.length} order(s)`, tone: 'pos' },
      { label: 'TOTAL EXPENSES', value: formatMoney(data.kpis.totalPaidExpenses + data.kpis.totalFines, cur, rate), sub: 'Paid + late fines', tone: 'neg' },
      { label: 'NET PROFIT', value: formatMoney(data.kpis.netProfit, cur, rate), sub: 'After vendor payouts', tone: data.kpis.netProfit >= 0 ? 'teal' : 'neg' },
      { label: 'PROFIT MARGIN', value: `${data.kpis.profitMarginPct.toFixed(1)}%`, sub: 'Net / Total Sales', tone: data.kpis.profitMarginPct >= 0 ? 'teal' : 'neg' },
      { label: 'CASH IN HAND', value: formatMoney(data.kpis.cashInHand, cur, rate), sub: 'Live cash balance', tone: 'dark' },
      { label: 'VENDOR PAYMENTS', value: formatMoney(data.kpis.totalVendorPayments, cur, rate), sub: `${data.filteredVendorPayments.length} payment(s)`, tone: 'dark' },
      { label: 'PENDING PAYMENTS', value: formatMoney(data.kpis.pendingPayments, cur, rate), sub: 'Unpaid bills + vendor dues', tone: data.kpis.pendingPayments > 0 ? 'neg' : 'pos' },
    ];

    const gap = 8;
    const row1Cols = 4;
    const cardW1 = (contentW - gap * (row1Cols - 1)) / row1Cols;
    const cardH = 44;

    kpiDefs.slice(0, 4).forEach((k, i) => {
      const x = marginX + i * (cardW1 + gap);
      const fillRgb: [number, number, number] = k.tone === 'teal' ? ACCENT_SOFT_RGB : [255, 255, 255];
      doc.setFillColor(...fillRgb);
      doc.setDrawColor(...(k.tone === 'teal' ? ACCENT_RGB : BORDER_RGB));
      doc.setLineWidth(k.tone === 'teal' ? 0.9 : 0.6);
      doc.roundedRect(x, y, cardW1, cardH, 4, 4, 'FD');

      doc.setFont('helvetica', 'bold');
      doc.setFontSize(7);
      doc.setTextColor(...TEXT_LIGHT_RGB);
      doc.text(k.label, x + 9, y + 12);

      doc.setFontSize(12);
      doc.setTextColor(
        ...(k.tone === 'neg' ? DANGER_RGB : k.tone === 'pos' ? SUCCESS_RGB : k.tone === 'teal' ? ACCENT_RGB : TEXT_DARK_RGB)
      );
      doc.text(k.value, x + 9, y + 28, { maxWidth: cardW1 - 18 });

      doc.setFont('helvetica', 'normal');
      doc.setFontSize(6.8);
      doc.setTextColor(...TEXT_LIGHT_RGB);
      doc.text(k.sub, x + 9, y + 38);
    });
    y += cardH + gap;

    const row2Cols = 3;
    const cardW2 = (contentW - gap * (row2Cols - 1)) / row2Cols;
    kpiDefs.slice(4).forEach((k, i) => {
      const x = marginX + i * (cardW2 + gap);
      doc.setFillColor(255, 255, 255);
      doc.setDrawColor(...BORDER_RGB);
      doc.setLineWidth(0.6);
      doc.roundedRect(x, y, cardW2, cardH, 4, 4, 'FD');

      doc.setFont('helvetica', 'bold');
      doc.setFontSize(7);
      doc.setTextColor(...TEXT_LIGHT_RGB);
      doc.text(k.label, x + 9, y + 12);

      doc.setFontSize(12);
      doc.setTextColor(
        ...(k.tone === 'neg' ? DANGER_RGB : k.tone === 'pos' ? SUCCESS_RGB : TEXT_DARK_RGB)
      );
      doc.text(k.value, x + 9, y + 28, { maxWidth: cardW2 - 18 });

      doc.setFont('helvetica', 'normal');
      doc.setFontSize(6.8);
      doc.setTextColor(...TEXT_LIGHT_RGB);
      doc.text(k.sub, x + 9, y + 38);
    });
    y += cardH + 14;

    // Best Day / Worst Day / Average Daily Sales strip
    const statW = (contentW - gap * 2) / 3;
    const dailyStats = [
      { label: 'BEST SALES DAY', main: data.bestDay ? formatMoney(data.bestDay.sales, cur, rate) : '—', sub: data.bestDay ? data.bestDay.label : 'No sales' },
      { label: 'WORST SALES DAY', main: data.worstDay ? formatMoney(data.worstDay.sales, cur, rate) : '—', sub: data.worstDay ? data.worstDay.label : 'No sales' },
      { label: 'AVERAGE DAILY SALES', main: formatMoney(data.averageDailySales, cur, rate), sub: `Over ${data.dateRange.dayCount} day(s)` },
    ];
    dailyStats.forEach((s, i) => {
      const x = marginX + i * (statW + gap);
      doc.setFillColor(...ZEBRA_RGB);
      doc.setDrawColor(...BORDER_RGB);
      doc.setLineWidth(0.5);
      doc.roundedRect(x, y, statW, 36, 3, 3, 'FD');
      doc.setFont('helvetica', 'bold');
      doc.setFontSize(6.8);
      doc.setTextColor(...ACCENT_RGB);
      doc.text(s.label, x + 10, y + 11);
      doc.setFontSize(10.5);
      doc.setTextColor(...TEXT_DARK_RGB);
      doc.text(s.main, x + 10, y + 26);
      doc.setFont('helvetica', 'normal');
      doc.setFontSize(7.5);
      doc.setTextColor(...TEXT_LIGHT_RGB);
      doc.text(s.sub, x + statW - 10, y + 25, { align: 'right' });
    });
    y += 48;

    // Plain-text Key Insights box
    if (data.insights.length > 0) {
      drawSubHeading('KEY INSIGHTS');
      const lineH = 12.5;
      const boxLines: string[] = [];
      doc.setFont('helvetica', 'normal');
      doc.setFontSize(8.2);
      data.insights.forEach((ins) => {
        const wrapped = doc.splitTextToSize(`•  ${ins}`, contentW - 22) as string[];
        boxLines.push(...wrapped);
      });
      const boxH = boxLines.length * lineH + 14;
      ensureSpace(boxH + 8);
      doc.setFillColor(...ACCENT_SOFT_RGB);
      doc.setDrawColor(...BORDER_RGB);
      doc.setLineWidth(0.5);
      doc.roundedRect(marginX, y, contentW, boxH, 4, 4, 'FD');
      doc.setTextColor(...TEXT_DARK_RGB);
      boxLines.forEach((ln, idx) => {
        doc.text(ln, marginX + 11, y + 13 + idx * lineH);
      });
      y += boxH + 14;
    }

    // Embedded High-DPI Charts (Page 2 of PDF if needed for generous crisp size!)
    ensureSpace(350);
    drawSubHeading('VISUAL CHARTS');
    const barPng = renderSalesVsExpensesChartPng(data.timeSeries, cur, rate);
    const piePng = renderExpenseBreakdownPiePng(data.expenseBreakdown, cur, rate);
    const linePng = renderProfitTrendLinePng(data.timeSeries, cur, rate);

    const chartGap = 12;
    const barW = Math.round((contentW - chartGap) * 0.565);
    const pieW = contentW - chartGap - barW;
    const row1H = Math.round((barW / 520) * 250);

    doc.addImage(barPng, 'PNG', marginX, y, barW, row1H);
    doc.addImage(piePng, 'PNG', marginX + barW + chartGap, y, pieW, row1H);
    y += row1H + 10;

    const lineH = Math.round((contentW / 940) * 210);
    ensureSpace(lineH + 12);
    doc.addImage(linePng, 'PNG', marginX, y, contentW, lineH);
    y += lineH + 16;

    // Top 5 Rankings & Breakdowns
    const drawRankTable = (title: string, items: NamedMetric[], valLabel: string, extraLabel: string) => {
      drawSubHeading(title);
      drawDataTable(
        [
          { header: 'Name', kind: 'text', weight: 38 },
          { header: 'Qty / Status', kind: 'text', weight: 16, align: 'center' },
          { header: valLabel, kind: 'currency', weight: 18 },
          { header: extraLabel, kind: 'currency', weight: 18 },
          { header: 'Share %', kind: 'percent', weight: 10 },
        ],
        items.map((m) => [
          m.name,
          m.secondary ?? (m.qty !== undefined ? `${m.qty} unit(s)` : '—'),
          m.value,
          m.extra ?? 0,
          m.sharePct,
        ]),
        undefined,
        'No data available for this period.'
      );
    };

    drawRankTable('TOP 5 PRODUCTS BY SALES', data.topProductsBySales, 'Sales Amount', 'Profit');
    drawRankTable('TOP 5 PRODUCTS BY PROFIT', data.topProductsByProfit, 'Profit Amount', 'Sales');
    drawRankTable('TOP 5 VENDORS BY AMOUNT', data.topVendorsByAmount, 'Total Billed', 'Remaining Due');

    // Sales by Source & Product Category
    drawSubHeading('SALES BY PAYMENT SOURCE');
    drawDataTable(
      [
        { header: 'Payment Source', kind: 'text', weight: 40 },
        { header: 'Units Sold', kind: 'number', weight: 16 },
        { header: 'Sales Amount', kind: 'currency', weight: 28 },
        { header: 'Share %', kind: 'percent', weight: 16 },
      ],
      data.salesBySource.map((s) => [s.name, s.qty ?? 0, s.value, s.sharePct]),
      ['TOTAL', data.kpis.totalUnitsSold, data.kpis.totalSales, data.kpis.totalSales > 0 ? 100 : 0]
    );

    drawSubHeading('SALES BY PRODUCT CATEGORY');
    drawDataTable(
      [
        { header: 'Category', kind: 'text', weight: 40 },
        { header: 'Units Sold', kind: 'number', weight: 16 },
        { header: 'Sales Amount', kind: 'currency', weight: 28 },
        { header: 'Share %', kind: 'percent', weight: 16 },
      ],
      data.salesByCategory.map((c) => [c.name, c.qty ?? 0, c.value, c.sharePct]),
      ['TOTAL', data.kpis.totalUnitsSold, data.kpis.totalSales, data.kpis.totalSales > 0 ? 100 : 0]
    );

    const periodGran = data.dateRange.granularity === 'day' ? 'DAY-WISE' : 'MONTH-WISE';
    drawSubHeading(`${periodGran} SALES VS EXPENSES VS PROFIT`);
    const tsSales = data.timeSeries.reduce((a, b) => a + b.sales, 0);
    const tsExp = data.timeSeries.reduce((a, b) => a + b.expenses, 0);
    const tsVend = data.timeSeries.reduce((a, b) => a + b.vendorPaid, 0);
    drawDataTable(
      [
        { header: data.dateRange.granularity === 'day' ? 'Date' : 'Month', kind: 'date', weight: 20 },
        { header: 'Sales', kind: 'currency', weight: 20 },
        { header: 'Expenses', kind: 'currency', weight: 20 },
        { header: 'Vendor Paid', kind: 'currency', weight: 20 },
        { header: 'Net Profit', kind: 'currency', weight: 20 },
      ],
      data.timeSeries.map((pt) => [pt.label, pt.sales, pt.expenses, pt.vendorPaid, pt.profit]),
      ['TOTAL', tsSales, tsExp, tsVend, tsSales - tsExp]
    );
  }

  // =========================================================================
  // SECTION 2: DASHBOARD SUMMARY
  // =========================================================================
  if (sections.dashboard) {
    if (y > 90) {
      doc.addPage();
      y = 44;
    }
    drawSectionHeading('2. DASHBOARD SUMMARY', 'Live account balances & recent transactions');
    drawDataTable(
      [
        { header: 'Account / Metric', kind: 'text', weight: 46 },
        { header: 'Scope', kind: 'text', weight: 24, align: 'center' },
        { header: `Amount (${getCurrencyFullLabel(cur)})`, kind: 'currency', weight: 30 },
      ],
      [
        ['Opening Cash Balance', 'Setup', data.kpis.openingCash],
        ['Opening Bank Balance', 'Setup', data.kpis.openingBank],
        ['Opening Digital Wallets', 'Setup', data.kpis.openingWallets],
        ['Cash in Hand', 'Live Balance', data.kpis.cashInHand],
        ['Bank Balance', 'Live Balance', data.kpis.bankBalance],
        ['Digital Wallets (JazzCash / EasyPaisa)', 'Live Balance', data.kpis.digitalWallets],
        ['Total Liquid Balance', 'Live Total', data.kpis.totalLiquidBalance],
        ['Period Sales Revenue', data.dateRange.label, data.kpis.totalSales],
        ['Period Expenses & Late Fines', data.dateRange.label, data.kpis.totalPaidExpenses + data.kpis.totalFines],
        ['Period Vendor Payments', data.dateRange.label, data.kpis.totalVendorPayments],
        ['Period Net Profit / (Loss)', data.dateRange.label, data.kpis.netProfit],
        ['Pending Obligations (Bills + Vendors)', 'All Open', data.kpis.pendingPayments],
      ]
    );

    drawSubHeading('RECENT TRANSACTIONS');
    const txNet = data.recentTransactions.reduce((a, t) => a + (t.isIncome ? t.amount : -t.amount), 0);
    drawDataTable(
      [
        { header: 'Date', kind: 'date', weight: 12 },
        { header: 'Type', kind: 'text', weight: 13 },
        { header: 'Description', kind: 'text', weight: 30 },
        { header: 'Category', kind: 'text', weight: 11 },
        { header: 'Method', kind: 'text', weight: 12 },
        { header: 'Amount', kind: 'currency', weight: 13 },
        { header: 'Status', kind: 'status', weight: 9 },
      ],
      data.recentTransactions.map((t) => [
        formatDisplayDate(t.date),
        t.type,
        t.description,
        t.category,
        t.method,
        t.isIncome ? t.amount : -t.amount,
        t.status,
      ]),
      ['TOTAL', `${data.recentTransactions.length} Txn(s)`, '', '', '', txNet, '']
    );
  }

  // =========================================================================
  // SECTION 3: SALES / ORDERS
  // =========================================================================
  if (sections.sales) {
    if (y > 90) {
      doc.addPage();
      y = 44;
    }
    drawSectionHeading('3. SALES / ORDERS', `${data.filteredSales.length} order(s)`);
    const totQty = data.filteredSales.reduce((a, s) => a + s.quantity, 0);
    const totDisc = data.filteredSales.reduce((a, s) => a + (s.discount || 0), 0);
    const totAmt = data.filteredSales.reduce((a, s) => a + s.totalAmount, 0);
    const totProfit = data.filteredSales.reduce((a, s) => a + s.profit, 0);
    drawDataTable(
      [
        { header: 'Date', kind: 'date', weight: 9.5 },
        { header: 'ID', kind: 'text', weight: 7.5 },
        { header: 'Product Name', kind: 'text', weight: 17 },
        { header: 'Category', kind: 'text', weight: 9 },
        { header: 'Method', kind: 'text', weight: 9.5 },
        { header: 'Qty', kind: 'number', weight: 4.5 },
        { header: 'Buy', kind: 'currency', weight: 8 },
        { header: 'Sell', kind: 'currency', weight: 8 },
        { header: 'Disc.', kind: 'currency', weight: 7 },
        { header: 'Total', kind: 'currency', weight: 9 },
        { header: 'Profit', kind: 'currency', weight: 8 },
        { header: 'Mgn%', kind: 'percent', weight: 5.5 },
      ],
      data.filteredSales.map((s) => {
        const prod = data.productById.get(s.productId);
        const m = s.totalAmount > 0 ? (s.profit / s.totalAmount) * 100 : 0;
        return [
          formatDisplayDate(s.saleDate),
          s.id.slice(-6),
          s.productName,
          prod?.category || 'General',
          s.paymentMethod,
          s.quantity,
          s.buyPrice,
          s.sellPrice,
          s.discount || 0,
          s.totalAmount,
          s.profit,
          m,
        ];
      }),
      ['TOTAL', `${data.filteredSales.length}`, '', '', '', totQty, '', '', totDisc, totAmt, totProfit, totAmt > 0 ? (totProfit / totAmt) * 100 : 0],
      'No sales orders found for the selected date range.',
      marginX,
      contentW,
      7
    );
  }

  // =========================================================================
  // SECTION 4: PRODUCTS
  // =========================================================================
  if (sections.products) {
    if (y > 90) {
      doc.addPage();
      y = 44;
    }
    drawSectionHeading('4. PRODUCTS CATALOG', `${data.allProducts.length} product(s)`);
    const totalStock = data.allProducts.reduce((a, p) => a + p.stock, 0);
    const avgMargin =
      data.allProducts.length > 0
        ? data.allProducts.reduce((a, p) => a + (p.sellPrice > 0 ? ((p.sellPrice - p.buyPrice) / p.sellPrice) * 100 : 0), 0) / data.allProducts.length
        : 0;
    drawDataTable(
      [
        { header: 'SKU', kind: 'text', weight: 10 },
        { header: 'Product Name', kind: 'text', weight: 23 },
        { header: 'Category', kind: 'text', weight: 12 },
        { header: 'Buy Price', kind: 'currency', weight: 10 },
        { header: 'Sell Price', kind: 'currency', weight: 10 },
        { header: 'Unit Profit', kind: 'currency', weight: 10 },
        { header: 'Margin %', kind: 'percent', weight: 7.5 },
        { header: 'Stock', kind: 'number', weight: 6 },
        { header: 'Reorder', kind: 'number', weight: 6 },
        { header: 'Status', kind: 'status', weight: 9.5 },
      ],
      data.allProducts.map((p) => {
        const up = p.sellPrice - p.buyPrice;
        const m = p.sellPrice > 0 ? (up / p.sellPrice) * 100 : 0;
        const status = p.stock <= 0 ? 'Out of Stock' : p.stock <= p.reorderThreshold ? 'Low Stock' : 'In Stock';
        return [p.sku, p.name, p.category, p.buyPrice, p.sellPrice, up, m, p.stock, p.reorderThreshold, status];
      }),
      ['TOTAL', `${data.allProducts.length} Product(s)`, '', '', '', '', avgMargin, totalStock, '', '']
    );
  }

  // =========================================================================
  // SECTION 5: VENDORS
  // =========================================================================
  if (sections.vendors) {
    if (y > 90) {
      doc.addPage();
      y = 44;
    }
    drawSectionHeading('5. VENDORS & PAYABLES', `${data.allVendors.length} vendor(s)`);
    const totBilled = data.allVendors.reduce((a, v) => a + v.totalAmount, 0);
    const totPaid = data.allVendors.reduce((a, v) => a + v.paidAmount, 0);
    const totRem = Math.max(0, totBilled - totPaid);
    drawDataTable(
      [
        { header: 'Due Date', kind: 'date', weight: 11 },
        { header: 'Vendor Name', kind: 'text', weight: 19 },
        { header: 'Item / Description', kind: 'text', weight: 25 },
        { header: 'Total Amount', kind: 'currency', weight: 12 },
        { header: 'Paid Amount', kind: 'currency', weight: 11 },
        { header: 'Remaining', kind: 'currency', weight: 11 },
        { header: '% Paid', kind: 'percent', weight: 7 },
        { header: 'Status', kind: 'status', weight: 9 },
      ],
      data.allVendors.map((v) => {
        const rem = Math.max(0, v.totalAmount - v.paidAmount);
        const pct = v.totalAmount > 0 ? (v.paidAmount / v.totalAmount) * 100 : 0;
        return [formatDisplayDate(v.dueDate), v.vendorName, v.itemDescription, v.totalAmount, v.paidAmount, rem, pct, v.status];
      }),
      ['TOTAL', `${data.allVendors.length} Vendor(s)`, '', totBilled, totPaid, totRem, totBilled > 0 ? (totPaid / totBilled) * 100 : 0, '']
    );
  }

  // =========================================================================
  // SECTION 6: VENDOR PAYMENTS
  // =========================================================================
  if (sections.vendorPayments) {
    if (y > 90) {
      doc.addPage();
      y = 44;
    }
    drawSectionHeading('6. VENDOR PAYMENTS', `${data.filteredVendorPayments.length} payment(s)`);
    const totPaid = data.filteredVendorPayments.reduce((a, p) => a + p.amount, 0);
    drawDataTable(
      [
        { header: 'Payment Date', kind: 'date', weight: 13 },
        { header: 'Payment ID', kind: 'text', weight: 13 },
        { header: 'Vendor Name', kind: 'text', weight: 22 },
        { header: 'Method', kind: 'text', weight: 14 },
        { header: 'Amount Paid', kind: 'currency', weight: 14 },
        { header: 'Notes', kind: 'text', weight: 24 },
      ],
      data.filteredVendorPayments.map((p) => [
        formatDisplayDate(p.paymentDate),
        p.id.slice(-10),
        p.vendorName,
        p.paymentMethod,
        p.amount,
        p.notes || '—',
      ]),
      ['TOTAL', `${data.filteredVendorPayments.length} Payment(s)`, '', '', totPaid, '']
    );
  }

  // =========================================================================
  // SECTION 7: EXPENSES
  // =========================================================================
  if (sections.expenses) {
    if (y > 90) {
      doc.addPage();
      y = 44;
    }
    drawSectionHeading('7. EXPENSES', `${data.filteredExpenses.length} expense(s)`);
    const totAmt = data.filteredExpenses.reduce((a, e) => a + e.amount, 0);
    const totFine = data.filteredExpenses.reduce((a, e) => a + (e.fineAmount || 0), 0);
    drawDataTable(
      [
        { header: 'Date', kind: 'date', weight: 9.5 },
        { header: 'Deadline', kind: 'date', weight: 9.5 },
        { header: 'Paid Date', kind: 'date', weight: 9.5 },
        { header: 'Category', kind: 'text', weight: 10 },
        { header: 'Title', kind: 'text', weight: 19 },
        { header: 'Method', kind: 'text', weight: 10 },
        { header: 'Status', kind: 'status', weight: 8.5 },
        { header: 'Amount', kind: 'currency', weight: 8.5 },
        { header: 'Fine', kind: 'currency', weight: 7 },
        { header: 'Total', kind: 'currency', weight: 8.5 },
      ],
      data.filteredExpenses.map((e) => [
        formatDisplayDate(e.date),
        formatDisplayDate(e.deadline),
        e.paidAtDate ? formatDisplayDate(e.paidAtDate) : '—',
        e.category,
        e.title,
        e.paymentMethod || '—',
        e.status,
        e.amount,
        e.fineAmount || 0,
        e.amount + (e.fineAmount || 0),
      ]),
      ['TOTAL', '', '', '', `${data.filteredExpenses.length} Expense(s)`, '', '', totAmt, totFine, totAmt + totFine],
      'No expenses found for the selected date range.',
      marginX,
      contentW,
      7.1
    );
  }

  // =========================================================================
  // SECTION 8: INVENTORY WITH STOCK
  // =========================================================================
  if (sections.inventory) {
    if (y > 90) {
      doc.addPage();
      y = 44;
    }
    drawSectionHeading('8. INVENTORY WITH STOCK', `${data.allProducts.length} item(s)`);
    const totStock = data.allProducts.reduce((a, p) => a + p.stock, 0);
    const totCost = data.allProducts.reduce((a, p) => a + p.buyPrice * p.stock, 0);
    const totRetail = data.allProducts.reduce((a, p) => a + p.sellPrice * p.stock, 0);
    const totPot = totRetail - totCost;
    drawDataTable(
      [
        { header: 'SKU', kind: 'text', weight: 8.5 },
        { header: 'Product Name', kind: 'text', weight: 18 },
        { header: 'Category', kind: 'text', weight: 9.5 },
        { header: 'Stock', kind: 'number', weight: 5 },
        { header: 'Reorder', kind: 'number', weight: 5.5 },
        { header: 'Status', kind: 'status', weight: 8.5 },
        { header: 'Buy', kind: 'currency', weight: 7.5 },
        { header: 'Sell', kind: 'currency', weight: 7.5 },
        { header: 'Cost Value', kind: 'currency', weight: 9 },
        { header: 'Retail Value', kind: 'currency', weight: 9 },
        { header: 'Pot. Profit', kind: 'currency', weight: 8.5 },
        { header: 'Mgn%', kind: 'percent', weight: 5.5 },
      ],
      data.allProducts.map((p) => {
        const cv = p.buyPrice * p.stock;
        const rv = p.sellPrice * p.stock;
        const pot = rv - cv;
        const m = p.sellPrice > 0 ? ((p.sellPrice - p.buyPrice) / p.sellPrice) * 100 : 0;
        const status = p.stock <= 0 ? 'Out of Stock' : p.stock <= p.reorderThreshold ? 'Low Stock' : 'In Stock';
        return [p.sku, p.name, p.category, p.stock, p.reorderThreshold, status, p.buyPrice, p.sellPrice, cv, rv, pot, m];
      }),
      ['TOTAL', `${data.allProducts.length} Item(s)`, '', totStock, '', '', '', '', totCost, totRetail, totPot, totRetail > 0 ? (totPot / totRetail) * 100 : 0],
      'No inventory products found.',
      marginX,
      contentW,
      7
    );
  }

  // =========================================================================
  // SECTION 9: PROFIT & LOSS
  // =========================================================================
  if (sections.pnl) {
    if (y > 90) {
      doc.addPage();
      y = 44;
    }
    drawSectionHeading('9. PROFIT & LOSS STATEMENT', data.dateRange.label);
    const salesDenom = data.kpis.totalSales > 0 ? data.kpis.totalSales : 0;
    const pct = (v: number) => (salesDenom > 0 ? (v / salesDenom) * 100 : 0);
    const expRows: (string | number)[][] = data.expenseBreakdown.map((ec) => [
      'Operating Expense',
      `${ec.name} Expenses`,
      data.filteredExpenses.filter((e) => e.category === ec.name).length,
      -ec.value,
      pct(-ec.value),
    ]);
    drawDataTable(
      [
        { header: 'Section', kind: 'text', weight: 19 },
        { header: 'Statement Line Item', kind: 'text', weight: 36 },
        { header: 'Entries', kind: 'number', weight: 11 },
        { header: `Amount (${getCurrencyFullLabel(cur)})`, kind: 'currency', weight: 20 },
        { header: '% of Sales', kind: 'percent', weight: 14 },
      ],
      [
        ['Revenue', 'Cash Sales Revenue', data.filteredSales.length, data.kpis.totalSales, pct(data.kpis.totalSales)],
        ['Discounts', 'Sales Discounts Given (info)', data.filteredSales.filter((s) => s.discount > 0).length, -data.kpis.totalDiscounts, pct(-data.kpis.totalDiscounts)],
        ['COGS', 'Cost of Goods Sold', data.filteredSales.length, -data.kpis.totalCOGS, pct(-data.kpis.totalCOGS)],
        ['Gross Margin', 'Gross Product Profit', data.filteredSales.length, data.kpis.grossSalesProfit, pct(data.kpis.grossSalesProfit)],
        ...expRows,
        ['Penalties', 'Late Payment Fines', data.filteredExpenses.filter((e) => e.status !== 'Unpaid' && e.fineAmount > 0).length, -data.kpis.totalFines, pct(-data.kpis.totalFines)],
        ['Vendor Payables', 'Vendor Payments Disbursed', data.filteredVendorPayments.length, -data.kpis.totalVendorPayments, pct(-data.kpis.totalVendorPayments)],
      ],
      [
        'NET RESULT',
        'Net Profit / (Loss)',
        data.filteredSales.length + data.filteredExpenses.length + data.filteredVendorPayments.length,
        data.kpis.netProfit,
        data.kpis.profitMarginPct,
      ]
    );
  }

  // =========================================================================
  // LIGHT MINI-HEADER (Pages 2+) & FOOTER ON EVERY PAGE
  // =========================================================================
  const totalPages = doc.getNumberOfPages();
  for (let p = 1; p <= totalPages; p++) {
    doc.setPage(p);

    if (p > 1) {
      doc.setFillColor(255, 255, 255);
      doc.rect(0, 0, pageWidth, 30, 'F');
      doc.setFont('helvetica', 'bold');
      doc.setFontSize(8.5);
      doc.setTextColor(...ACCENT_RGB);
      doc.text(`${data.businessName} — Complete Financial Report`, marginX, 20);

      doc.setFont('helvetica', 'normal');
      doc.setFontSize(7.8);
      doc.setTextColor(...TEXT_LIGHT_RGB);
      const rightMini =
        cur === 'USD'
          ? `${data.dateRange.label}  |  ${getCurrencyFullLabel(cur)}  |  ${formatExchangeRateLabel(rate)}`
          : `${data.dateRange.label}  |  ${getCurrencyFullLabel(cur)}`;
      doc.text(rightMini, pageWidth - marginX, 20, { align: 'right' });

      doc.setDrawColor(...ACCENT_RGB);
      doc.setLineWidth(1);
      doc.line(marginX, 27, pageWidth - marginX, 27);
    }

    // Footer divider & text
    const footY = pageHeight - 22;
    doc.setDrawColor(...BORDER_RGB);
    doc.setLineWidth(0.5);
    doc.line(marginX, footY - 10, pageWidth - marginX, footY - 10);

    doc.setFont('helvetica', 'normal');
    doc.setFontSize(7.5);
    doc.setTextColor(...TEXT_LIGHT_RGB);
    doc.text(`${data.businessName} — Financial Report`, marginX, footY + 2);
    doc.text(`Generated ${data.generatedAt}`, pageWidth / 2, footY + 2, { align: 'center' });

    doc.setFont('helvetica', 'bold');
    doc.setTextColor(...ACCENT_RGB);
    doc.text(`Page ${p} of ${totalPages}`, pageWidth - marginX, footY + 2, { align: 'right' });
  }

  const slug = data.businessName.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/(^-|-$)/g, '') || 'brandkrafte';
  const curTag = cur === 'USD' ? 'USD' : 'PKR';
  doc.save(`${slug}-full-report-${data.dateRange.preset}-${curTag}.pdf`);
}

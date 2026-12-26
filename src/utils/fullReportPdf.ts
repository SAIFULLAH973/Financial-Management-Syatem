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
const WARN_TEXT_RGB: [number, number, number] = [146, 64, 14]; // #92400E
const LINK_BLUE_RGB: [number, number, number] = [2, 132, 199]; // #0284C7
const LOW_STOCK_RGB: [number, number, number] = [254, 249, 195]; // #FEF9C3
const OUT_STOCK_RGB: [number, number, number] = [254, 226, 226]; // #FEE2E2

type Align = 'left' | 'right' | 'center';
type ColKind = 'text' | 'currency' | 'number' | 'percent' | 'date' | 'status' | 'link';
type PdfCellInput = string | number | null | undefined | { text: string; url: string };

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
  val: PdfCellInput,
  col: PdfCol,
  currency: CurrencyCode,
  rate: number
): string {
  if (val === null || val === undefined || val === '') return '—';
  if (typeof val === 'object' && 'text' in val) return val.text;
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
    rows: PdfCellInput[][],
    totalsRow?: PdfCellInput[],
    emptyMsg = 'No records found for the selected date range.',
    startX = marginX,
    tableWidth = contentW,
    fontSize = 7.2,
    getRowBg?: (row: PdfCellInput[]) => [number, number, number] | null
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
        fontSize: Math.min(8, fontSize + 0.3),
        cellPadding: { top: 5, right: 4, bottom: 5, left: 4 },
        lineColor: ACCENT_RGB,
        lineWidth: 0.4,
        valign: 'middle',
      },
      styles: {
        font: 'helvetica',
        fontSize,
        textColor: TEXT_DARK_RGB,
        cellPadding: { top: 4, right: 4, bottom: 4, left: 4 },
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
            const rowData = rows[hook.row.index];
            const rowBg = getRowBg && rowData ? getRowBg(rowData) : null;
            if (rowBg) {
              hook.cell.styles.fillColor = rowBg;
            }
            const raw = rowData?.[hook.column.index];
            if (raw && typeof raw === 'object' && 'url' in raw) {
              hook.cell.styles.textColor = LINK_BLUE_RGB;
              hook.cell.styles.fontStyle = 'bold';
            }
            if (col.kind === 'currency' && typeof raw === 'number' && raw < 0) {
              hook.cell.styles.textColor = DANGER_RGB;
            }
            if (col.kind === 'percent' && typeof raw === 'number' && raw < 0) {
              hook.cell.styles.textColor = DANGER_RGB;
            }
            if (col.kind === 'status' && typeof raw === 'string') {
              const lower = raw.toLowerCase();
              hook.cell.styles.fontStyle = 'bold';
              if (
                (lower.includes('paid') && !lower.includes('unpaid') && !lower.includes('late')) ||
                lower.includes('in stock')
              ) {
                hook.cell.styles.textColor = SUCCESS_RGB;
              } else if (lower.includes('low stock') || lower.includes('partial')) {
                hook.cell.styles.textColor = WARN_TEXT_RGB;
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
      didDrawCell: (hook) => {
        if (hook.section !== 'body' || rows.length === 0) return;
        const isTotals = hasTotals && hook.row.index === body.length - 1;
        if (isTotals) return;
        const raw = rows[hook.row.index]?.[hook.column.index];
        if (raw && typeof raw === 'object' && 'url' in raw && raw.url) {
          doc.link(hook.cell.x, hook.cell.y, hook.cell.width, hook.cell.height, { url: raw.url });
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
        { header: 'Date', kind: 'date', weight: 8.5 },
        { header: 'Invoice No', kind: 'text', weight: 9 },
        { header: 'Customer', kind: 'text', weight: 10 },
        { header: 'Product Name', kind: 'text', weight: 14.5 },
        { header: 'Qty', kind: 'number', weight: 4.5 },
        { header: 'Cost', kind: 'currency', weight: 7.5 },
        { header: 'Sale', kind: 'currency', weight: 7.5 },
        { header: 'Disc.', kind: 'currency', weight: 6.5 },
        { header: 'Total', kind: 'currency', weight: 8.5 },
        { header: 'Profit', kind: 'currency', weight: 8 },
        { header: 'Method', kind: 'text', weight: 9 },
        { header: 'Status', kind: 'status', weight: 6.5 },
      ],
      data.filteredSales.map((s) => [
        formatDisplayDate(s.saleDate),
        s.invoiceNo || `INV-${s.id.slice(-6).toUpperCase()}`,
        s.customerName || 'Walk-in',
        s.productName,
        s.quantity,
        s.buyPrice,
        s.sellPrice,
        s.discount || 0,
        s.totalAmount,
        s.profit,
        s.paymentMethod,
        'Paid',
      ]),
      ['TOTAL', `${data.filteredSales.length} Order(s)`, '', '', totQty, '', '', totDisc, totAmt, totProfit, '', ''],
      'No sales orders found for the selected date range.',
      marginX,
      contentW,
      6.7
    );
  }

  const pdfStockBg = (statusIdx: number) => (row: PdfCellInput[]): [number, number, number] | null => {
    const t = String(row[statusIdx] ?? '').toLowerCase();
    if (t.includes('out of stock')) return OUT_STOCK_RGB;
    if (t.includes('low stock')) return LOW_STOCK_RGB;
    return null;
  };

  // =========================================================================
  // SECTION 4: PRODUCTS (Item-by-Item Details)
  // =========================================================================
  if (sections.products) {
    if (y > 90) {
      doc.addPage();
      y = 44;
    }
    drawSectionHeading('4. PRODUCTS CATALOG (ITEM-BY-ITEM)', `${data.allProducts.length} product(s)`);
    const totQty = data.allProducts.reduce((a, p) => a + p.stock + (data.stockSoldByProduct.get(p.id) ?? 0), 0);
    const totSold = data.allProducts.reduce((a, p) => a + (data.stockSoldByProduct.get(p.id) ?? 0), 0);
    const totRem = data.allProducts.reduce((a, p) => a + p.stock, 0);
    const totCostVal = data.allProducts.reduce((a, p) => a + p.buyPrice * p.stock, 0);
    const totSaleVal = data.allProducts.reduce((a, p) => a + p.sellPrice * p.stock, 0);
    drawDataTable(
      [
        { header: 'Product Name', kind: 'text', weight: 15 },
        { header: 'Category', kind: 'text', weight: 8 },
        { header: 'SKU', kind: 'text', weight: 7.5 },
        { header: 'Cost', kind: 'currency', weight: 7 },
        { header: 'Sale', kind: 'currency', weight: 7 },
        { header: 'Profit/Item', kind: 'currency', weight: 7.5 },
        { header: 'Total Qty', kind: 'number', weight: 5.5 },
        { header: 'Sold', kind: 'number', weight: 4.5 },
        { header: 'Left', kind: 'number', weight: 4.5 },
        { header: 'Val (Cost)', kind: 'currency', weight: 8.5 },
        { header: 'Val (Sale)', kind: 'currency', weight: 8.5 },
        { header: 'Status', kind: 'status', weight: 7.5 },
        { header: 'Vendor', kind: 'text', weight: 9 },
      ],
      data.allProducts.map((p) => {
        const up = p.sellPrice - p.buyPrice;
        const sold = data.stockSoldByProduct.get(p.id) ?? 0;
        const rem = p.stock;
        const status = rem <= 0 ? 'Out of Stock' : rem <= p.reorderThreshold ? 'Low Stock' : 'In Stock';
        return [
          p.name,
          p.category,
          p.sku,
          p.buyPrice,
          p.sellPrice,
          up,
          rem + sold,
          sold,
          rem,
          p.buyPrice * rem,
          p.sellPrice * rem,
          status,
          p.vendorName || '—',
        ];
      }),
      [`TOTAL (${data.allProducts.length})`, '', '', '', '', '', totQty, totSold, totRem, totCostVal, totSaleVal, '', ''],
      'No products found.',
      marginX,
      contentW,
      6.4,
      pdfStockBg(11)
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
    const totSupplied = data.allVendors.reduce(
      (a, v) => a + (data.productCountByVendor.get(v.vendorName.trim().toLowerCase()) ?? 0),
      0
    );
    const totBilled = data.allVendors.reduce((a, v) => a + v.totalAmount, 0);
    const totPaid = data.allVendors.reduce((a, v) => a + v.paidAmount, 0);
    const totRem = Math.max(0, totBilled - totPaid);
    drawDataTable(
      [
        { header: 'Vendor Name', kind: 'text', weight: 16 },
        { header: 'Phone', kind: 'text', weight: 10 },
        { header: 'Address', kind: 'text', weight: 14 },
        { header: 'Products', kind: 'number', weight: 6.5 },
        { header: 'Total Amount', kind: 'currency', weight: 11 },
        { header: 'Paid Amount', kind: 'currency', weight: 10.5 },
        { header: 'Pending', kind: 'currency', weight: 10.5 },
        { header: 'Last Payment', kind: 'date', weight: 10 },
        { header: 'Status', kind: 'status', weight: 8 },
      ],
      data.allVendors.map((v) => {
        const rem = Math.max(0, v.totalAmount - v.paidAmount);
        const prodCount = data.productCountByVendor.get(v.vendorName.trim().toLowerCase()) ?? 0;
        const lastPay = data.lastPaymentByVendor.get(v.id);
        return [
          v.vendorName,
          v.phone || '—',
          v.address || '—',
          prodCount,
          v.totalAmount,
          v.paidAmount,
          rem,
          lastPay ? formatDisplayDate(lastPay) : '—',
          v.status,
        ];
      }),
      [`TOTAL (${data.allVendors.length})`, '', '', totSupplied, totBilled, totPaid, totRem, '', ''],
      'No vendors found.',
      marginX,
      contentW,
      6.9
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
        { header: 'Date', kind: 'date', weight: 12 },
        { header: 'Vendor Name', kind: 'text', weight: 22 },
        { header: 'Amount Paid', kind: 'currency', weight: 14 },
        { header: 'Remaining Bal.', kind: 'currency', weight: 14 },
        { header: 'Payment Method', kind: 'text', weight: 14 },
        { header: 'Note', kind: 'text', weight: 24 },
      ],
      data.filteredVendorPayments.map((p) => [
        formatDisplayDate(p.paymentDate),
        p.vendorName,
        p.amount,
        p.remainingAfter,
        p.paymentMethod,
        p.notes || '—',
      ]),
      ['TOTAL', `${data.filteredVendorPayments.length} Payment(s)`, totPaid, data.kpis.totalVendorRemaining, '', '']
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
        { header: 'Category', kind: 'text', weight: 10 },
        { header: 'Description', kind: 'text', weight: 21 },
        { header: 'Amount', kind: 'currency', weight: 9.5 },
        { header: 'Paid To', kind: 'text', weight: 12 },
        { header: 'Method', kind: 'text', weight: 10.5 },
        { header: 'Status', kind: 'status', weight: 9 },
        { header: 'Late Fine', kind: 'currency', weight: 8 },
        { header: 'Total', kind: 'currency', weight: 10.5 },
      ],
      data.filteredExpenses.map((e) => [
        formatDisplayDate(e.date),
        e.category,
        e.title + (e.notes ? ` (${e.notes})` : ''),
        e.amount,
        e.paidTo || '—',
        e.paymentMethod || '—',
        e.status,
        e.fineAmount || 0,
        e.amount + (e.fineAmount || 0),
      ]),
      ['TOTAL', '', `${data.filteredExpenses.length} Expense(s)`, totAmt, '', '', '', totFine, totAmt + totFine],
      'No expenses found for the selected date range.',
      marginX,
      contentW,
      7
    );
  }

  // =========================================================================
  // SECTION 8: BILLS & RECEIPTS (Clickable Cloudinary Image Links)
  // =========================================================================
  if (sections.bills) {
    if (y > 90) {
      doc.addPage();
      y = 44;
    }
    drawSectionHeading('8. BILLS & RECEIPTS', `${data.billsList.length} bill(s)`);
    const totAmt = data.billsList.reduce((a, b) => a + b.amount, 0);
    const withImg = data.billsList.filter((b) => Boolean(b.imageUrl)).length;
    drawDataTable(
      [
        { header: 'Date', kind: 'date', weight: 11 },
        { header: 'Bill No', kind: 'text', weight: 13 },
        { header: 'Vendor / Customer', kind: 'text', weight: 22 },
        { header: 'Type', kind: 'text', weight: 14 },
        { header: 'Amount', kind: 'currency', weight: 13 },
        { header: 'Status', kind: 'status', weight: 10 },
        { header: 'Bill Image Link', kind: 'link', weight: 17 },
      ],
      data.billsList.map((b) => {
        const linkCell: PdfCellInput =
          b.imageUrl && b.imageUrl.startsWith('http')
            ? { text: 'View Bill', url: b.imageUrl }
            : b.imageUrl
            ? 'Embedded (Legacy)'
            : '—';
        return [
          formatDisplayDate(b.date),
          b.billNo,
          b.party,
          b.type,
          b.amount,
          b.status,
          linkCell,
        ];
      }),
      ['TOTAL', `${data.billsList.length} Bill(s)`, '', '', totAmt, '', `${withImg} Image(s)`]
    );
  }

  // =========================================================================
  // SECTION 9: INVENTORY WITH STOCK (Low Yellow / Out Red)
  // =========================================================================
  if (sections.inventory) {
    if (y > 90) {
      doc.addPage();
      y = 44;
    }
    drawSectionHeading('9. INVENTORY WITH STOCK', `${data.allProducts.length} item(s)`);
    const totQty = data.allProducts.reduce((a, p) => a + p.stock + (data.stockSoldByProduct.get(p.id) ?? 0), 0);
    const totSold = data.allProducts.reduce((a, p) => a + (data.stockSoldByProduct.get(p.id) ?? 0), 0);
    const totRem = data.allProducts.reduce((a, p) => a + p.stock, 0);
    const totCost = data.allProducts.reduce((a, p) => a + p.buyPrice * p.stock, 0);
    const totRetail = data.allProducts.reduce((a, p) => a + p.sellPrice * p.stock, 0);
    const totPot = totRetail - totCost;
    drawDataTable(
      [
        { header: 'SKU', kind: 'text', weight: 7.5 },
        { header: 'Product Name', kind: 'text', weight: 15 },
        { header: 'Vendor', kind: 'text', weight: 9.5 },
        { header: 'Total Qty', kind: 'number', weight: 5 },
        { header: 'Sold', kind: 'number', weight: 4.5 },
        { header: 'Left', kind: 'number', weight: 4.5 },
        { header: 'Status', kind: 'status', weight: 7.5 },
        { header: 'Cost', kind: 'currency', weight: 7 },
        { header: 'Sale', kind: 'currency', weight: 7 },
        { header: 'Cost Val', kind: 'currency', weight: 8.5 },
        { header: 'Sale Val', kind: 'currency', weight: 8.5 },
        { header: 'Pot. Profit', kind: 'currency', weight: 8.5 },
        { header: 'Mgn%', kind: 'percent', weight: 5 },
      ],
      data.allProducts.map((p) => {
        const sold = data.stockSoldByProduct.get(p.id) ?? 0;
        const rem = p.stock;
        const cv = p.buyPrice * rem;
        const rv = p.sellPrice * rem;
        const pot = rv - cv;
        const m = p.sellPrice > 0 ? ((p.sellPrice - p.buyPrice) / p.sellPrice) * 100 : 0;
        const status = rem <= 0 ? 'Out of Stock' : rem <= p.reorderThreshold ? 'Low Stock' : 'In Stock';
        return [
          p.sku,
          p.name,
          p.vendorName || '—',
          rem + sold,
          sold,
          rem,
          status,
          p.buyPrice,
          p.sellPrice,
          cv,
          rv,
          pot,
          m,
        ];
      }),
      ['TOTAL', `${data.allProducts.length} Item(s)`, '', totQty, totSold, totRem, '', '', '', totCost, totRetail, totPot, totRetail > 0 ? (totPot / totRetail) * 100 : 0],
      'No inventory products found.',
      marginX,
      contentW,
      6.4,
      pdfStockBg(6)
    );
  }

  // =========================================================================
  // SECTION 10: PROFIT & LOSS
  // =========================================================================
  if (sections.pnl) {
    if (y > 90) {
      doc.addPage();
      y = 44;
    }
    drawSectionHeading('10. PROFIT & LOSS STATEMENT', data.dateRange.label);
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

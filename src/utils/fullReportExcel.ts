import type ExcelJS from 'exceljs';
import { CurrencyCode } from '../types/finance';
import {
  FullReportData,
  NamedMetric,
  ReportSectionId,
} from './reportAnalytics';
import {
  convertPkrToDisplay,
  formatDisplayDate,
  formatExchangeRateLabel,
  getCurrencyFullLabel,
  getExcelCurrencyFormat,
} from './formatters';
import { NormalizedLogoImage, prepareLogoForExport } from './reportMedia';
import { ExcelChartRangeSpec, injectNativeExcelCharts } from './excelCharts';

// Consistent Light Brand Theme (shared with PDF)
const ACCENT = 'FF0F766E'; // Brand Emerald Teal
const ACCENT_SOFT = 'FFF0FDFA'; // Soft Teal Tint
const ACCENT_TOTAL = 'FFCCFBF1'; // Totals Highlight Tint
const TEXT_DARK = 'FF0F172A'; // Crisp Dark Slate
const TEXT_MUTED = 'FF475569'; // Secondary Slate
const TEXT_LIGHT = 'FF64748B'; // Subtle Slate
const ZEBRA = 'FFF8FAFC'; // Light Grey Zebra
const WHITE = 'FFFFFFFF';
const BORDER_HEX = 'FFCBD5E1';
const DANGER = 'FFDC2626';
const SUCCESS = 'FF15803D';
const WARN_TEXT = 'FF92400E';
const LINK_BLUE = 'FF0284C7';
const LOW_STOCK_FILL = 'FFFEF9C3'; // Light yellow for Low Stock rows
const OUT_STOCK_FILL = 'FFFEE2E2'; // Light red for Out of Stock rows

const THIN_BORDER = {
  top: { style: 'thin' as const, color: { argb: BORDER_HEX } },
  bottom: { style: 'thin' as const, color: { argb: BORDER_HEX } },
  left: { style: 'thin' as const, color: { argb: BORDER_HEX } },
  right: { style: 'thin' as const, color: { argb: BORDER_HEX } },
};

const TOTAL_BORDER = {
  top: { style: 'medium' as const, color: { argb: ACCENT } },
  bottom: { style: 'double' as const, color: { argb: ACCENT } },
  left: { style: 'thin' as const, color: { argb: BORDER_HEX } },
  right: { style: 'thin' as const, color: { argb: BORDER_HEX } },
};

function sanitizeSheetName(name: string): string {
  return name.replace(/[\\/?*[\]:]/g, ' ').trim().slice(0, 31) || 'Sheet';
}

function toExcelMoney(pkr: number, currency: CurrencyCode, rate: number): number {
  const v = convertPkrToDisplay(pkr, currency, rate);
  return currency === 'USD' ? Number(v.toFixed(2)) : Math.round(v);
}

function colLetter(n1Based: number): string {
  let n = n1Based;
  let out = '';
  while (n > 0) {
    const r = (n - 1) % 26;
    out = String.fromCharCode(65 + r) + out;
    n = Math.floor((n - 1) / 26);
  }
  return out;
}

function triggerDownload(bytes: Uint8Array, filename: string): void {
  const blob = new Blob([bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength) as ArrayBuffer], {
    type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename.endsWith('.xlsx') ? filename : `${filename}.xlsx`;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  setTimeout(() => URL.revokeObjectURL(url), 1500);
}

/**
 * Adds the centered light-theme header block to a worksheet:
 * Optional Logo (fixed ~56x56px, centered, never stretched) ->
 * Business Name -> Report Title -> Date Range -> Generated Date/Time ->
 * Currency & Exchange Rate -> Accent divider line.
 */
function writeCenteredHeader(
  ws: ExcelJS.Worksheet,
  data: FullReportData,
  sheetTitle: string,
  colCount: number,
  colWidths: number[],
  logoImageId: number | null,
  logo: NormalizedLogoImage | null
): number {
  let rowIdx = 1;

  // Apply column widths BEFORE computing logo center offset
  colWidths.forEach((w, i) => {
    ws.getColumn(i + 1).width = w;
  });

  if (logoImageId !== null && logo) {
    // Reserve clean white rows (~58pt = ~77px) so a 56x56px logo sits gracefully centered above business name
    ws.getRow(1).height = 20;
    ws.getRow(2).height = 20;
    ws.getRow(3).height = 18;
    ws.mergeCells(1, 1, 3, colCount);
    for (let r = 1; r <= 3; r++) {
      for (let c = 1; c <= colCount; c++) {
        ws.getCell(r, c).fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: WHITE } };
      }
    }

    // Compute approximate horizontal pixel width of all columns to center the 56px logo precisely
    const pxWidths = colWidths.map((w) => Math.max(40, w * 7 + 5));
    const totalPx = pxWidths.reduce((a, b) => a + b, 0);
    const logoPx = 56;
    const startPx = Math.max(0, (totalPx - logoPx) / 2);

    let accum = 0;
    let startCol = 0;
    for (let i = 0; i < pxWidths.length; i++) {
      if (accum + pxWidths[i] > startPx) {
        startCol = i + (startPx - accum) / pxWidths[i];
        break;
      }
      accum += pxWidths[i];
    }

    ws.addImage(logoImageId, {
      tl: { col: startCol, row: 0.18 },
      ext: { width: logoPx, height: logoPx },
      editAs: 'absolute',
    });
    rowIdx = 4;
  }

  // Business Name (Centered, bold teal/dark)
  ws.mergeCells(rowIdx, 1, rowIdx, colCount);
  const nameCell = ws.getCell(rowIdx, 1);
  nameCell.value = data.businessName;
  nameCell.font = { name: 'Calibri', size: 17, bold: true, color: { argb: ACCENT } };
  nameCell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: WHITE } };
  nameCell.alignment = { horizontal: 'center', vertical: 'middle' };
  ws.getRow(rowIdx).height = 28;
  rowIdx++;

  // Report Title
  ws.mergeCells(rowIdx, 1, rowIdx, colCount);
  const titleCell = ws.getCell(rowIdx, 1);
  titleCell.value = sheetTitle;
  titleCell.font = { name: 'Calibri', size: 12, bold: true, color: { argb: TEXT_DARK } };
  titleCell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: WHITE } };
  titleCell.alignment = { horizontal: 'center', vertical: 'middle' };
  ws.getRow(rowIdx).height = 20;
  rowIdx++;

  // Date Range
  ws.mergeCells(rowIdx, 1, rowIdx, colCount);
  const rangeCell = ws.getCell(rowIdx, 1);
  rangeCell.value = `Date Range: ${data.dateRange.label}`;
  rangeCell.font = { name: 'Calibri', size: 9.5, color: { argb: TEXT_MUTED } };
  rangeCell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: WHITE } };
  rangeCell.alignment = { horizontal: 'center', vertical: 'middle' };
  ws.getRow(rowIdx).height = 17;
  rowIdx++;

  // Generated Date & Time + By
  ws.mergeCells(rowIdx, 1, rowIdx, colCount);
  const genCell = ws.getCell(rowIdx, 1);
  genCell.value = `Generated: ${data.generatedAt}   |   By: ${data.generatedBy}`;
  genCell.font = { name: 'Calibri', size: 9, color: { argb: TEXT_LIGHT } };
  genCell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: WHITE } };
  genCell.alignment = { horizontal: 'center', vertical: 'middle' };
  ws.getRow(rowIdx).height = 16;
  rowIdx++;

  // Currency & Exchange Rate
  ws.mergeCells(rowIdx, 1, rowIdx, colCount);
  const curCell = ws.getCell(rowIdx, 1);
  const rateInfo =
    data.currency === 'USD'
      ? `   |   Exchange Rate: ${formatExchangeRateLabel(data.exchangeRate)}`
      : '   |   Base Currency: PKR (Rs)';
  curCell.value = `Currency: ${getCurrencyFullLabel(data.currency)}${rateInfo}`;
  curCell.font = { name: 'Calibri', size: 9.5, bold: true, color: { argb: ACCENT } };
  curCell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: WHITE } };
  curCell.alignment = { horizontal: 'center', vertical: 'middle' };
  for (let c = 1; c <= colCount; c++) {
    ws.getCell(rowIdx, c).border = {
      bottom: { style: 'medium', color: { argb: ACCENT } },
    };
  }
  ws.getRow(rowIdx).height = 20;
  rowIdx++;

  // Clean breathing row
  ws.getRow(rowIdx).height = 10;
  rowIdx++;

  return rowIdx;
}

function configurePrintSetup(ws: ExcelJS.Worksheet, data: FullReportData, title: string, printTitleRow?: number) {
  ws.pageSetup = {
    paperSize: 9, // A4
    orientation: 'landscape',
    fitToPage: true,
    fitToWidth: 1,
    fitToHeight: 0,
    margins: { left: 0.35, right: 0.35, top: 0.45, bottom: 0.55, header: 0.2, footer: 0.25 },
  };
  if (printTitleRow) {
    ws.pageSetup.printTitlesRow = `${printTitleRow}:${printTitleRow}`;
  }
  ws.headerFooter = {
    oddFooter: `&L${data.businessName} — ${title}&CGenerated ${data.generatedAt}&RPage &P of &N`,
  };
}

type ColType = 'text' | 'currency' | 'number' | 'percent' | 'date' | 'status' | 'link';
type CellInput = string | number | null | undefined | { text: string; hyperlink: string };

interface SheetColDef {
  header: string;
  type: ColType;
  width: number;
  align?: 'left' | 'right' | 'center';
}

function alignOf(col: SheetColDef): 'left' | 'right' | 'center' {
  if (col.align) return col.align;
  if (col.type === 'currency' || col.type === 'number' || col.type === 'percent') return 'right';
  if (col.type === 'date' || col.type === 'status' || col.type === 'link') return 'center';
  return 'left';
}

function applyAutoFilter(ws: ExcelJS.Worksheet, headerRow: number, dataEndRow: number, colCount: number) {
  if (colCount <= 0) return;
  ws.autoFilter = {
    from: { row: headerRow, column: 1 },
    to: { row: Math.max(headerRow, dataEndRow), column: colCount },
  };
}

function writeSectionBanner(
  ws: ExcelJS.Worksheet,
  rowIdx: number,
  colStart: number,
  colEnd: number,
  text: string
): number {
  if (colEnd > colStart) ws.mergeCells(rowIdx, colStart, rowIdx, colEnd);
  const cell = ws.getCell(rowIdx, colStart);
  cell.value = text;
  cell.font = { name: 'Calibri', size: 11, bold: true, color: { argb: ACCENT } };
  cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: ACCENT_SOFT } };
  cell.alignment = { horizontal: 'left', vertical: 'middle', indent: 1 };
  for (let c = colStart; c <= colEnd; c++) {
    ws.getCell(rowIdx, c).border = {
      left: c === colStart ? { style: 'medium', color: { argb: ACCENT } } : undefined,
      bottom: { style: 'thin', color: { argb: ACCENT } },
      top: { style: 'thin', color: { argb: BORDER_HEX } },
      right: c === colEnd ? { style: 'thin', color: { argb: BORDER_HEX } } : undefined,
    };
  }
  ws.getRow(rowIdx).height = 23;
  return rowIdx + 1;
}

function writeStyledTable(
  ws: ExcelJS.Worksheet,
  startRow: number,
  columns: SheetColDef[],
  rows: CellInput[][],
  currency: CurrencyCode,
  exchangeRate: number,
  totalsRow?: CellInput[],
  colOffset = 0,
  emptyMessage = 'No records found for the selected date range.',
  getRowFill?: (rowVals: CellInput[], rowIdx: number) => string | null
): { headerRow: number; endRow: number; dataStartRow: number; dataEndRow: number } {
  const headerRowIdx = startRow;
  const hRow = ws.getRow(headerRowIdx);
  hRow.height = 26;

  columns.forEach((col, i) => {
    const cell = hRow.getCell(colOffset + i + 1);
    cell.value = col.header;
    cell.font = { name: 'Calibri', size: 10, bold: true, color: { argb: WHITE } };
    cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: ACCENT } };
    cell.alignment = { horizontal: alignOf(col), vertical: 'middle', wrapText: true };
    cell.border = {
      top: { style: 'thin', color: { argb: ACCENT } },
      bottom: { style: 'medium', color: { argb: 'FF0D9488' } },
      left: { style: 'thin', color: { argb: 'FF14B8A6' } },
      right: { style: 'thin', color: { argb: 'FF14B8A6' } },
    };
  });

  let cur = headerRowIdx + 1;
  const dataStartRow = cur;

  if (rows.length === 0) {
    ws.mergeCells(cur, colOffset + 1, cur, colOffset + columns.length);
    const eCell = ws.getCell(cur, colOffset + 1);
    eCell.value = emptyMessage;
    eCell.font = { name: 'Calibri', size: 10, italic: true, color: { argb: TEXT_LIGHT } };
    eCell.alignment = { horizontal: 'center', vertical: 'middle' };
    eCell.border = THIN_BORDER;
    ws.getRow(cur).height = 24;
    cur++;
  } else {
    rows.forEach((rVals, rIdx) => {
      const row = ws.getRow(cur);
      const customFill = getRowFill ? getRowFill(rVals, rIdx) : null;
      const bg = customFill || (rIdx % 2 === 1 ? ZEBRA : WHITE);
      let maxLines = 1;

      columns.forEach((col, i) => {
        const raw = rVals[i];
        const cell = row.getCell(colOffset + i + 1);
        let fontColor = TEXT_DARK;
        let isUnderline = false;

        if (raw && typeof raw === 'object' && 'hyperlink' in raw) {
          cell.value = { text: raw.text, hyperlink: raw.hyperlink };
          fontColor = LINK_BLUE;
          isUnderline = true;
        } else if (typeof raw === 'number' && Number.isFinite(raw)) {
          if (col.type === 'currency') {
            const v = toExcelMoney(raw, currency, exchangeRate);
            cell.value = v;
            cell.numFmt = getExcelCurrencyFormat(currency);
            if (v < 0) fontColor = DANGER;
          } else if (col.type === 'percent') {
            cell.value = Number(raw.toFixed(1));
            cell.numFmt = '0.0"%"';
            if (raw < 0) fontColor = DANGER;
          } else if (col.type === 'number') {
            cell.value = raw;
            cell.numFmt = '#,##0';
          } else {
            cell.value = raw;
          }
        } else {
          const text = raw === null || raw === undefined || raw === '' ? '—' : String(raw);
          cell.value = text;
          if (col.type === 'status') {
            const lower = text.toLowerCase();
            if (
              (lower.includes('paid') && !lower.includes('unpaid') && !lower.includes('late')) ||
              lower.includes('in stock')
            ) {
              fontColor = SUCCESS;
            } else if (lower.includes('low stock') || lower.includes('partial')) {
              fontColor = WARN_TEXT;
            } else if (
              lower.includes('unpaid') ||
              lower.includes('overdue') ||
              lower.includes('out') ||
              lower.includes('late')
            ) {
              fontColor = DANGER;
            }
          }
          const charsPerLine = Math.max(10, col.width - 2);
          maxLines = Math.max(maxLines, Math.ceil(text.length / charsPerLine));
        }

        cell.font = {
          name: 'Calibri',
          size: 10,
          color: { argb: fontColor },
          bold: col.type === 'status',
          underline: isUnderline,
        };
        cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: bg } };
        cell.alignment = { horizontal: alignOf(col), vertical: 'middle', wrapText: true };
        cell.border = THIN_BORDER;
      });

      row.height = Math.max(20, Math.min(60, maxLines * 14 + 6));
      cur++;
    });
  }

  const dataEndRow = Math.max(dataStartRow, cur - 1);

  if (totalsRow) {
    const tRow = ws.getRow(cur);
    tRow.height = 24;
    columns.forEach((col, i) => {
      const raw = totalsRow[i];
      const cell = tRow.getCell(colOffset + i + 1);
      let isNeg = false;
      if (typeof raw === 'number' && Number.isFinite(raw)) {
        if (col.type === 'currency') {
          const v = toExcelMoney(raw, currency, exchangeRate);
          cell.value = v;
          cell.numFmt = getExcelCurrencyFormat(currency);
          isNeg = v < 0;
        } else if (col.type === 'percent') {
          cell.value = Number(raw.toFixed(1));
          cell.numFmt = '0.0"%"';
          isNeg = raw < 0;
        } else if (col.type === 'number') {
          cell.value = raw;
          cell.numFmt = '#,##0';
        } else {
          cell.value = raw;
        }
      } else {
        cell.value = raw === null || raw === undefined ? '' : String(raw);
      }

      cell.font = { name: 'Calibri', size: 10.5, bold: true, color: { argb: isNeg ? DANGER : ACCENT } };
      cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: ACCENT_TOTAL } };
      cell.alignment = { horizontal: alignOf(col), vertical: 'middle', wrapText: true };
      cell.border = TOTAL_BORDER;
    });
    cur++;
  }

  return { headerRow: headerRowIdx, endRow: cur, dataStartRow, dataEndRow };
}

function autoFitWidths(
  columns: SheetColDef[],
  rows: CellInput[][],
  currency: CurrencyCode,
  exchangeRate: number
): number[] {
  return columns.map((col, idx) => {
    let maxLen = col.header.length;
    rows.slice(0, 120).forEach((r) => {
      const v = r[idx];
      if (v === null || v === undefined) return;
      if (typeof v === 'object' && 'text' in v) {
        maxLen = Math.max(maxLen, v.text.length + 2);
      } else if (typeof v === 'number' && col.type === 'currency') {
        const num = toExcelMoney(v, currency, exchangeRate);
        maxLen = Math.max(maxLen, String(num).length + 6);
      } else {
        maxLen = Math.max(maxLen, String(v).split('\n')[0].length);
      }
    });
    return Math.min(44, Math.max(col.width, Math.min(34, maxLen + 4)));
  });
}

function writeRankingBlock(
  ws: ExcelJS.Worksheet,
  startRow: number,
  title: string,
  items: NamedMetric[],
  valueHeader: string,
  extraHeader: string | null,
  currency: CurrencyCode,
  exchangeRate: number,
  colCount: number
): { endRow: number; dataStartRow: number; dataEndRow: number } {
  let r = writeSectionBanner(ws, startRow, 1, colCount, title);
  const cols: SheetColDef[] = [
    { header: 'Name', type: 'text', width: 28 },
    { header: valueHeader, type: 'currency', width: 16 },
    ...(extraHeader ? [{ header: extraHeader, type: 'currency' as ColType, width: 16 }] : []),
    { header: 'Share %', type: 'percent', width: 12 },
  ];
  // Pad remaining columns cleanly if sheet is wider
  while (cols.length < colCount && cols.length < 5) {
    cols.splice(1, 0, { header: 'Units / Status', type: 'text', width: 15, align: 'center' });
  }

  const rows = items.map((m) => {
    const base: (string | number | null | undefined)[] = [m.name];
    while (base.length < cols.length - (extraHeader ? 3 : 2)) {
      base.push(m.secondary ?? (m.qty !== undefined ? `${m.qty} unit(s)` : '—'));
    }
    base.push(m.value);
    if (extraHeader) base.push(m.extra ?? 0);
    base.push(m.sharePct);
    return base;
  });

  const activeCols = cols.slice(0, Math.min(cols.length, colCount));
  const res = writeStyledTable(ws, r, activeCols, rows, currency, exchangeRate, undefined, 0, 'No data available.');
  return { endRow: res.endRow, dataStartRow: res.dataStartRow, dataEndRow: res.dataEndRow };
}

export async function exportFullSystemExcel(
  data: FullReportData,
  sections: Record<ReportSectionId, boolean>
): Promise<void> {
  const ExcelJSModule = await import('exceljs');
  const ExcelJS = ExcelJSModule.default ?? ExcelJSModule;
  const workbook = new ExcelJS.Workbook();
  workbook.creator = data.generatedBy;
  workbook.created = new Date();
  workbook.modified = new Date();
  workbook.title = `${data.businessName} — Complete Financial Report`;

  const logo = await prepareLogoForExport(data.logoDataUrl, 240);
  const logoImageId = logo
    ? workbook.addImage({ base64: logo.base64, extension: 'png' })
    : null;

  const cur = data.currency;
  const rate = data.exchangeRate;

  let analyticsChartSpec: ExcelChartRangeSpec | null = null;

  // ------------------------------------------------------------------
  // 1. ANALYTICS & INSIGHTS (First Sheet)
  // ------------------------------------------------------------------
  if (sections.analytics) {
    const sheetName = 'Analytics & Insights';
    const ws = workbook.addWorksheet(sanitizeSheetName(sheetName));
    const widths = [26, 16, 16, 16, 15, 16, 16, 16, 14];
    const colCount = widths.length;

    let r = writeCenteredHeader(
      ws,
      data,
      'Analytics & Insights Report',
      colCount,
      widths,
      logoImageId,
      logo
    );
    ws.views = [{ state: 'frozen', ySplit: r - 1, showGridLines: true }];

    // KPI Summary Table
    r = writeSectionBanner(ws, r, 1, colCount, 'KPI SUMMARY');
    const kpiRows: [string, number | string, ColType, string][] = [
      ['Total Sales (Period)', data.kpis.totalSales, 'currency', `${data.filteredSales.length} order(s), ${data.kpis.totalUnitsSold} unit(s)`],
      ['Total Expenses (Paid + Fines)', data.kpis.totalPaidExpenses + data.kpis.totalFines, 'currency', `Includes ${data.kpis.totalFines > 0 ? 'late fines' : 'no late fines'}`],
      ['Net Profit / (Loss)', data.kpis.netProfit, 'currency', 'Sales minus paid expenses, fines & vendor payments'],
      ['Profit Margin %', data.kpis.profitMarginPct, 'percent', data.kpis.profitMarginPct >= 20 ? 'Healthy margin' : data.kpis.profitMarginPct >= 0 ? 'Positive margin' : 'Operating loss'],
      ['Cash in Hand (Live)', data.kpis.cashInHand, 'currency', 'Opening cash + cash sales - cash expenses'],
      ['Total Vendor Payments (Period)', data.kpis.totalVendorPayments, 'currency', `${data.filteredVendorPayments.length} disbursement(s)`],
      ['Pending Payments (Total Due)', data.kpis.pendingPayments, 'currency', 'Unpaid bills + remaining vendor payables'],
    ];

    const kpiHeader = ws.getRow(r);
    kpiHeader.height = 24;
    [
      [1, 3, 'Metric', 'left'],
      [4, 5, 'Value', 'right'],
      [6, 9, 'Details', 'left'],
    ].forEach(([cs, ce, lbl, align]) => {
      if ((ce as number) > (cs as number)) ws.mergeCells(r, cs as number, r, ce as number);
      const c = ws.getCell(r, cs as number);
      c.value = lbl as string;
      c.font = { name: 'Calibri', size: 10, bold: true, color: { argb: WHITE } };
      c.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: ACCENT } };
      c.alignment = { horizontal: align as 'left' | 'right', vertical: 'middle', indent: 1 };
      for (let x = cs as number; x <= (ce as number); x++) ws.getCell(r, x).border = THIN_BORDER;
    });
    r++;

    kpiRows.forEach(([label, val, type, note], idx) => {
      const bg = idx === 2 ? ACCENT_SOFT : idx % 2 === 1 ? ZEBRA : WHITE;
      ws.mergeCells(r, 1, r, 3);
      ws.mergeCells(r, 4, r, 5);
      ws.mergeCells(r, 6, r, 9);

      const lc = ws.getCell(r, 1);
      lc.value = label;
      lc.font = { name: 'Calibri', size: 10, bold: idx === 2, color: { argb: TEXT_DARK } };
      lc.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: bg } };
      lc.alignment = { horizontal: 'left', vertical: 'middle', indent: 1 };

      const vc = ws.getCell(r, 4);
      let vColor = TEXT_DARK;
      if (type === 'currency') {
        const num = toExcelMoney(val as number, cur, rate);
        vc.value = num;
        vc.numFmt = getExcelCurrencyFormat(cur);
        vColor = num < 0 ? DANGER : idx === 2 ? ACCENT : TEXT_DARK;
      } else if (type === 'percent') {
        vc.value = Number((val as number).toFixed(1));
        vc.numFmt = '0.0"%"';
        vColor = (val as number) < 0 ? DANGER : SUCCESS;
      }
      vc.font = { name: 'Calibri', size: 11, bold: true, color: { argb: vColor } };
      vc.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: bg } };
      vc.alignment = { horizontal: 'right', vertical: 'middle' };

      const nc = ws.getCell(r, 6);
      nc.value = note;
      nc.font = { name: 'Calibri', size: 9.5, italic: true, color: { argb: TEXT_LIGHT } };
      nc.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: bg } };
      nc.alignment = { horizontal: 'left', vertical: 'middle', indent: 1 };

      for (let x = 1; x <= 9; x++) ws.getCell(r, x).border = THIN_BORDER;
      ws.getRow(r).height = 21;
      r++;
    });

    r++; // blank row

    // Best Day / Worst Day / Average Daily Sales
    r = writeSectionBanner(ws, r, 1, colCount, 'DAILY SALES PERFORMANCE');
    const dailyCols: SheetColDef[] = [
      { header: 'Best Sales Day', type: 'text', width: 26, align: 'center' },
      { header: 'Best Day Sales', type: 'currency', width: 16, align: 'right' },
      { header: 'Worst Sales Day', type: 'text', width: 20, align: 'center' },
      { header: 'Worst Day Sales', type: 'currency', width: 16, align: 'right' },
      { header: 'Average Daily Sales', type: 'currency', width: 18, align: 'right' },
    ];
    r = writeStyledTable(
      ws,
      r,
      dailyCols,
      [
        [
          data.bestDay ? data.bestDay.label : '—',
          data.bestDay ? data.bestDay.sales : 0,
          data.worstDay ? data.worstDay.label : '—',
          data.worstDay ? data.worstDay.sales : 0,
          data.averageDailySales,
        ],
      ],
      cur,
      rate
    ).endRow;

    r++;

    // Plain Text Insights
    r = writeSectionBanner(ws, r, 1, colCount, 'KEY INSIGHTS');
    data.insights.forEach((line, idx) => {
      ws.mergeCells(r, 1, r, colCount);
      const cell = ws.getCell(r, 1);
      cell.value = `•  ${line}`;
      cell.font = { name: 'Calibri', size: 10, color: { argb: TEXT_DARK } };
      cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: idx % 2 === 1 ? ZEBRA : WHITE } };
      cell.alignment = { horizontal: 'left', vertical: 'middle', wrapText: true, indent: 1 };
      for (let x = 1; x <= colCount; x++) ws.getCell(r, x).border = THIN_BORDER;
      ws.getRow(r).height = Math.max(20, Math.ceil(line.length / 95) * 14 + 6);
      r++;
    });

    r++;

    // Space reserved for the 3 NATIVE EXCEL CHARTS (Bar, Pie, Line)
    const chartsAnchorRow = r - 1; // 0-indexed row for OOXML anchor
    for (let i = 0; i < 31; i++) {
      ws.getRow(r + i).height = 18;
    }
    r += 32;

    // Top 5 Products by Sales & Profit
    r = writeRankingBlock(ws, r, 'TOP 5 PRODUCTS BY SALES', data.topProductsBySales, 'Sales Amount', 'Profit', cur, rate, 5).endRow;
    r++;
    r = writeRankingBlock(ws, r, 'TOP 5 PRODUCTS BY PROFIT', data.topProductsByProfit, 'Profit Amount', 'Sales', cur, rate, 5).endRow;
    r++;
    r = writeRankingBlock(ws, r, 'TOP 5 VENDORS BY AMOUNT', data.topVendorsByAmount, 'Total Billed', 'Remaining Due', cur, rate, 5).endRow;
    r++;

    // Sales by Source (Payment Method)
    r = writeSectionBanner(ws, r, 1, 5, 'SALES BY PAYMENT SOURCE');
    r = writeStyledTable(
      ws,
      r,
      [
        { header: 'Payment Source', type: 'text', width: 26 },
        { header: 'Units Sold', type: 'number', width: 14 },
        { header: 'Sales Amount', type: 'currency', width: 18 },
        { header: 'Share %', type: 'percent', width: 14 },
      ],
      data.salesBySource.map((s) => [s.name, s.qty ?? 0, s.value, s.sharePct]),
      cur,
      rate,
      ['TOTAL', data.kpis.totalUnitsSold, data.kpis.totalSales, data.kpis.totalSales > 0 ? 100 : 0]
    ).endRow;
    r++;

    // Sales by Product Category
    r = writeSectionBanner(ws, r, 1, 5, 'SALES BY PRODUCT CATEGORY');
    r = writeStyledTable(
      ws,
      r,
      [
        { header: 'Category', type: 'text', width: 26 },
        { header: 'Units Sold', type: 'number', width: 14 },
        { header: 'Sales Amount', type: 'currency', width: 18 },
        { header: 'Share %', type: 'percent', width: 14 },
      ],
      data.salesByCategory.map((c) => [c.name, c.qty ?? 0, c.value, c.sharePct]),
      cur,
      rate,
      ['TOTAL', data.kpis.totalUnitsSold, data.kpis.totalSales, data.kpis.totalSales > 0 ? 100 : 0]
    ).endRow;
    r++;

    // Expense Breakdown Table (SOURCE DATA FOR NATIVE PIE CHART)
    r = writeSectionBanner(ws, r, 1, 4, 'EXPENSE BREAKDOWN BY CATEGORY');
    const expTotal = data.expenseBreakdown.reduce((a, b) => a + b.value, 0);
    const expTableRes = writeStyledTable(
      ws,
      r,
      [
        { header: 'Expense Category', type: 'text', width: 26 },
        { header: 'Amount', type: 'currency', width: 18 },
        { header: 'Share %', type: 'percent', width: 14 },
      ],
      data.expenseBreakdown.map((e) => [e.name, e.value, e.sharePct]),
      cur,
      rate,
      ['TOTAL', expTotal, expTotal > 0 ? 100 : 0]
    );
    r = expTableRes.endRow + 1;

    // Day-wise / Month-wise Sales vs Expenses vs Profit (SOURCE DATA FOR NATIVE BAR & LINE CHARTS)
    const periodLabel = data.dateRange.granularity === 'day' ? 'DAY-WISE' : 'MONTH-WISE';
    r = writeSectionBanner(ws, r, 1, 5, `${periodLabel} SALES VS EXPENSES VS PROFIT`);
    const tsRows = data.timeSeries.map((pt) => [pt.label, pt.sales, pt.expenses, pt.profit, pt.vendorPaid]);
    const tsTotalSales = data.timeSeries.reduce((a, b) => a + b.sales, 0);
    const tsTotalExp = data.timeSeries.reduce((a, b) => a + b.expenses, 0);
    const tsTotalVendor = data.timeSeries.reduce((a, b) => a + b.vendorPaid, 0);
    const tsTableRes = writeStyledTable(
      ws,
      r,
      [
        { header: data.dateRange.granularity === 'day' ? 'Date' : 'Month', type: 'date', width: 18 },
        { header: 'Sales', type: 'currency', width: 16 },
        { header: 'Expenses', type: 'currency', width: 16 },
        { header: 'Net Profit', type: 'currency', width: 16 },
        { header: 'Vendor Paid', type: 'currency', width: 16 },
      ],
      tsRows,
      cur,
      rate,
      ['TOTAL', tsTotalSales, tsTotalExp, tsTotalSales - tsTotalExp, tsTotalVendor]
    );

    analyticsChartSpec = {
      sheetName,
      anchorStartRow: chartsAnchorRow,
      series:
        data.timeSeries.length > 0
          ? {
              headerRow: tsTableRes.headerRow,
              startRow: tsTableRes.dataStartRow,
              endRow: tsTableRes.dataEndRow,
              labelCol: 'A',
              salesCol: 'B',
              expensesCol: 'C',
              profitCol: 'D',
            }
          : undefined,
      expenseBreakdown:
        data.expenseBreakdown.length > 0
          ? {
              title: 'Expense Breakdown',
              startRow: expTableRes.dataStartRow,
              endRow: expTableRes.dataEndRow,
              labelCol: 'A',
              valueCol: 'B',
            }
          : undefined,
    };

    configurePrintSetup(ws, data, sheetName);
  }

  // ------------------------------------------------------------------
  // 2. DASHBOARD SUMMARY
  // ------------------------------------------------------------------
  if (sections.dashboard) {
    const title = 'Dashboard Summary';
    const ws = workbook.addWorksheet(sanitizeSheetName(title));
    const widths = [14, 16, 28, 14, 16, 16, 14];
    let r = writeCenteredHeader(ws, data, title, widths.length, widths, logoImageId, logo);

    r = writeSectionBanner(ws, r, 1, widths.length, 'LIVE ACCOUNT BALANCES & PERIOD OVERVIEW');
    const summaryCols: SheetColDef[] = [
      { header: 'Account / Metric', type: 'text', width: 28 },
      { header: 'Scope', type: 'text', width: 16, align: 'center' },
      { header: 'Amount', type: 'currency', width: 18 },
    ];
    r = writeStyledTable(
      ws,
      r,
      summaryCols,
      [
        ['Opening Cash Balance', 'Setup', data.kpis.openingCash],
        ['Opening Bank Balance', 'Setup', data.kpis.openingBank],
        ['Opening Digital Wallets', 'Setup', data.kpis.openingWallets],
        ['Cash in Hand', 'Live Balance', data.kpis.cashInHand],
        ['Bank Balance', 'Live Balance', data.kpis.bankBalance],
        ['Digital Wallets (JazzCash / EasyPaisa)', 'Live Balance', data.kpis.digitalWallets],
        ['Total Liquid Balance', 'Live Total', data.kpis.totalLiquidBalance],
        ['Period Sales Revenue', 'Selected Range', data.kpis.totalSales],
        ['Period Expenses & Fines', 'Selected Range', data.kpis.totalPaidExpenses + data.kpis.totalFines],
        ['Period Vendor Payments', 'Selected Range', data.kpis.totalVendorPayments],
        ['Period Net Profit / (Loss)', 'Selected Range', data.kpis.netProfit],
        ['Total Pending Obligations', 'All Open', data.kpis.pendingPayments],
      ],
      cur,
      rate
    ).endRow;

    r++;
    r = writeSectionBanner(ws, r, 1, widths.length, 'RECENT TRANSACTIONS');
    const txCols: SheetColDef[] = [
      { header: 'Date', type: 'date', width: 13 },
      { header: 'Type', type: 'text', width: 15 },
      { header: 'Description', type: 'text', width: 30 },
      { header: 'Category', type: 'text', width: 14 },
      { header: 'Method', type: 'text', width: 15 },
      { header: 'Amount', type: 'currency', width: 16 },
      { header: 'Status', type: 'status', width: 12 },
    ];
    const txRows = data.recentTransactions.map((t) => [
      formatDisplayDate(t.date),
      t.type,
      t.description,
      t.category,
      t.method,
      t.isIncome ? t.amount : -t.amount,
      t.status,
    ]);
    const txNet = data.recentTransactions.reduce((a, t) => a + (t.isIncome ? t.amount : -t.amount), 0);
    const txRes = writeStyledTable(
      ws,
      r,
      txCols,
      txRows,
      cur,
      rate,
      ['TOTAL', `${data.recentTransactions.length} Txn(s)`, '', '', '', txNet, '']
    );
    ws.views = [{ state: 'frozen', ySplit: txRes.headerRow, showGridLines: true }];
    applyAutoFilter(ws, txRes.headerRow, txRes.dataEndRow, txCols.length);
    configurePrintSetup(ws, data, title, txRes.headerRow);
  }

  // ------------------------------------------------------------------
  // 3. SALES / ORDERS
  // ------------------------------------------------------------------
  if (sections.sales) {
    const title = 'Sales';
    const cols: SheetColDef[] = [
      { header: 'Date', type: 'date', width: 13 },
      { header: 'Invoice No', type: 'text', width: 15 },
      { header: 'Customer Name', type: 'text', width: 20 },
      { header: 'Product Name', type: 'text', width: 25 },
      { header: 'Quantity', type: 'number', width: 10 },
      { header: 'Cost Price', type: 'currency', width: 13 },
      { header: 'Sale Price', type: 'currency', width: 13 },
      { header: 'Discount', type: 'currency', width: 12 },
      { header: 'Total Amount', type: 'currency', width: 15 },
      { header: 'Profit', type: 'currency', width: 14 },
      { header: 'Payment Method', type: 'text', width: 15 },
      { header: 'Status', type: 'status', width: 11 },
    ];
    const rows: CellInput[][] = data.filteredSales.map((s) => [
      formatDisplayDate(s.saleDate),
      s.invoiceNo || `INV-${s.id.slice(-6).toUpperCase()}`,
      s.customerName || 'Walk-in Customer',
      s.productName,
      s.quantity,
      s.buyPrice,
      s.sellPrice,
      s.discount || 0,
      s.totalAmount,
      s.profit,
      s.paymentMethod,
      'Paid',
    ]);
    const widths = autoFitWidths(cols, rows, cur, rate);
    const ws = workbook.addWorksheet(sanitizeSheetName(title));
    const r = writeCenteredHeader(ws, data, 'Sales / Orders Ledger', cols.length, widths, logoImageId, logo);
    const totQty = data.filteredSales.reduce((a, s) => a + s.quantity, 0);
    const totDisc = data.filteredSales.reduce((a, s) => a + (s.discount || 0), 0);
    const totAmt = data.filteredSales.reduce((a, s) => a + s.totalAmount, 0);
    const totProfit = data.filteredSales.reduce((a, s) => a + s.profit, 0);
    const res = writeStyledTable(ws, r, cols, rows, cur, rate, [
      'TOTAL',
      `${rows.length} Order(s)`,
      '',
      '',
      totQty,
      '',
      '',
      totDisc,
      totAmt,
      totProfit,
      '',
      '',
    ]);
    ws.views = [{ state: 'frozen', ySplit: res.headerRow, showGridLines: true }];
    applyAutoFilter(ws, res.headerRow, res.dataEndRow, cols.length);
    configurePrintSetup(ws, data, title, res.headerRow);
  }

  // Helper for Low Stock (yellow) / Out of Stock (red) row highlight
  const stockRowHighlight = (statusColIdx: number) => (rowVals: CellInput[]): string | null => {
    const statusText = String(rowVals[statusColIdx] ?? '').toLowerCase();
    if (statusText.includes('out of stock')) return OUT_STOCK_FILL;
    if (statusText.includes('low stock')) return LOW_STOCK_FILL;
    return null;
  };

  // ------------------------------------------------------------------
  // 4. PRODUCTS (Full Item-by-Item Details)
  // ------------------------------------------------------------------
  if (sections.products) {
    const title = 'Products';
    const cols: SheetColDef[] = [
      { header: 'Product Name', type: 'text', width: 26 },
      { header: 'Category', type: 'text', width: 15 },
      { header: 'SKU / Code', type: 'text', width: 14 },
      { header: 'Cost Price', type: 'currency', width: 13 },
      { header: 'Sale Price', type: 'currency', width: 13 },
      { header: 'Profit Per Item', type: 'currency', width: 14 },
      { header: 'Total Stock Qty', type: 'number', width: 13 },
      { header: 'Stock Sold', type: 'number', width: 11 },
      { header: 'Stock Remaining', type: 'number', width: 13 },
      { header: 'Stock Value (Cost)', type: 'currency', width: 16 },
      { header: 'Stock Value (Sale)', type: 'currency', width: 16 },
      { header: 'Status', type: 'status', width: 13 },
      { header: 'Vendor Name', type: 'text', width: 20 },
      { header: 'Last Updated', type: 'date', width: 14 },
    ];
    const rows: CellInput[][] = data.allProducts.map((p) => {
      const unitProfit = p.sellPrice - p.buyPrice;
      const sold = data.stockSoldByProduct.get(p.id) ?? 0;
      const remaining = p.stock;
      const totalStock = remaining + sold;
      const costVal = p.buyPrice * remaining;
      const saleVal = p.sellPrice * remaining;
      const status =
        remaining <= 0 ? 'Out of Stock' : remaining <= p.reorderThreshold ? 'Low Stock' : 'In Stock';
      const updRaw = p.updatedAt as { toDate?: () => Date } | string | undefined;
      const updStr =
        updRaw && typeof updRaw === 'object' && typeof updRaw.toDate === 'function'
          ? formatDisplayDate(updRaw.toDate().toISOString().slice(0, 10))
          : typeof updRaw === 'string' && updRaw
          ? formatDisplayDate(updRaw.slice(0, 10))
          : '—';
      return [
        p.name,
        p.category,
        p.sku,
        p.buyPrice,
        p.sellPrice,
        unitProfit,
        totalStock,
        sold,
        remaining,
        costVal,
        saleVal,
        status,
        p.vendorName || '—',
        updStr,
      ];
    });
    const widths = autoFitWidths(cols, rows, cur, rate);
    const ws = workbook.addWorksheet(sanitizeSheetName(title));
    const r = writeCenteredHeader(ws, data, 'Products Catalog (Item-by-Item)', cols.length, widths, logoImageId, logo);
    const totQty = data.allProducts.reduce((a, p) => a + p.stock + (data.stockSoldByProduct.get(p.id) ?? 0), 0);
    const totSold = data.allProducts.reduce((a, p) => a + (data.stockSoldByProduct.get(p.id) ?? 0), 0);
    const totRem = data.allProducts.reduce((a, p) => a + p.stock, 0);
    const totCostVal = data.allProducts.reduce((a, p) => a + p.buyPrice * p.stock, 0);
    const totSaleVal = data.allProducts.reduce((a, p) => a + p.sellPrice * p.stock, 0);
    const res = writeStyledTable(
      ws,
      r,
      cols,
      rows,
      cur,
      rate,
      [
        `TOTAL (${rows.length} Products)`,
        '',
        '',
        '',
        '',
        '',
        totQty,
        totSold,
        totRem,
        totCostVal,
        totSaleVal,
        '',
        '',
        '',
      ],
      0,
      'No products found.',
      stockRowHighlight(11)
    );
    ws.views = [{ state: 'frozen', ySplit: res.headerRow, showGridLines: true }];
    applyAutoFilter(ws, res.headerRow, res.dataEndRow, cols.length);
    configurePrintSetup(ws, data, title, res.headerRow);
  }

  // ------------------------------------------------------------------
  // 5. VENDORS
  // ------------------------------------------------------------------
  if (sections.vendors) {
    const title = 'Vendors';
    const cols: SheetColDef[] = [
      { header: 'Vendor Name', type: 'text', width: 24 },
      { header: 'Phone', type: 'text', width: 15 },
      { header: 'Address', type: 'text', width: 24 },
      { header: 'Total Products Supplied', type: 'number', width: 15 },
      { header: 'Total Amount', type: 'currency', width: 15 },
      { header: 'Paid Amount', type: 'currency', width: 15 },
      { header: 'Pending Amount', type: 'currency', width: 15 },
      { header: 'Last Payment Date', type: 'date', width: 15 },
      { header: 'Status', type: 'status', width: 12 },
    ];
    const rows: CellInput[][] = data.allVendors.map((v) => {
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
    });
    const widths = autoFitWidths(cols, rows, cur, rate);
    const ws = workbook.addWorksheet(sanitizeSheetName(title));
    const r = writeCenteredHeader(ws, data, 'Vendors & Payables Directory', cols.length, widths, logoImageId, logo);
    const totSupplied = data.allVendors.reduce(
      (a, v) => a + (data.productCountByVendor.get(v.vendorName.trim().toLowerCase()) ?? 0),
      0
    );
    const totBilled = data.allVendors.reduce((a, v) => a + v.totalAmount, 0);
    const totPaid = data.allVendors.reduce((a, v) => a + v.paidAmount, 0);
    const totRem = Math.max(0, totBilled - totPaid);
    const res = writeStyledTable(ws, r, cols, rows, cur, rate, [
      `TOTAL (${rows.length} Vendors)`,
      '',
      '',
      totSupplied,
      totBilled,
      totPaid,
      totRem,
      '',
      '',
    ]);
    ws.views = [{ state: 'frozen', ySplit: res.headerRow, showGridLines: true }];
    applyAutoFilter(ws, res.headerRow, res.dataEndRow, cols.length);
    configurePrintSetup(ws, data, title, res.headerRow);
  }

  // ------------------------------------------------------------------
  // 6. VENDOR PAYMENTS (with chronological running Remaining Balance)
  // ------------------------------------------------------------------
  if (sections.vendorPayments) {
    const title = 'Vendor Payments';
    const cols: SheetColDef[] = [
      { header: 'Date', type: 'date', width: 14 },
      { header: 'Vendor Name', type: 'text', width: 24 },
      { header: 'Amount Paid', type: 'currency', width: 16 },
      { header: 'Remaining Balance', type: 'currency', width: 17 },
      { header: 'Payment Method', type: 'text', width: 16 },
      { header: 'Note', type: 'text', width: 32 },
    ];
    const rows: CellInput[][] = data.filteredVendorPayments.map((p) => [
      formatDisplayDate(p.paymentDate),
      p.vendorName,
      p.amount,
      p.remainingAfter,
      p.paymentMethod,
      p.notes || '—',
    ]);
    const widths = autoFitWidths(cols, rows, cur, rate);
    const ws = workbook.addWorksheet(sanitizeSheetName(title));
    const r = writeCenteredHeader(ws, data, 'Vendor Payments History', cols.length, widths, logoImageId, logo);
    const totPaid = data.filteredVendorPayments.reduce((a, p) => a + p.amount, 0);
    const res = writeStyledTable(ws, r, cols, rows, cur, rate, [
      'TOTAL',
      `${rows.length} Payment(s)`,
      totPaid,
      data.kpis.totalVendorRemaining,
      '',
      '',
    ]);
    ws.views = [{ state: 'frozen', ySplit: res.headerRow, showGridLines: true }];
    applyAutoFilter(ws, res.headerRow, res.dataEndRow, cols.length);
    configurePrintSetup(ws, data, title, res.headerRow);
  }

  // ------------------------------------------------------------------
  // 7. EXPENSES
  // ------------------------------------------------------------------
  if (sections.expenses) {
    const title = 'Expenses';
    const cols: SheetColDef[] = [
      { header: 'Date', type: 'date', width: 13 },
      { header: 'Category', type: 'text', width: 15 },
      { header: 'Description', type: 'text', width: 28 },
      { header: 'Amount', type: 'currency', width: 14 },
      { header: 'Paid To', type: 'text', width: 18 },
      { header: 'Payment Method', type: 'text', width: 15 },
      { header: 'Status', type: 'status', width: 12 },
      { header: 'Late Fine', type: 'currency', width: 13 },
      { header: 'Total', type: 'currency', width: 15 },
    ];
    const rows: CellInput[][] = data.filteredExpenses.map((e) => [
      formatDisplayDate(e.date),
      e.category,
      e.title + (e.notes ? ` (${e.notes})` : ''),
      e.amount,
      e.paidTo || '—',
      e.paymentMethod || '—',
      e.status,
      e.fineAmount || 0,
      e.amount + (e.fineAmount || 0),
    ]);
    const widths = autoFitWidths(cols, rows, cur, rate);
    const ws = workbook.addWorksheet(sanitizeSheetName(title));
    const r = writeCenteredHeader(ws, data, 'Expenses Report', cols.length, widths, logoImageId, logo);
    const totAmt = data.filteredExpenses.reduce((a, e) => a + e.amount, 0);
    const totFine = data.filteredExpenses.reduce((a, e) => a + (e.fineAmount || 0), 0);
    const res = writeStyledTable(ws, r, cols, rows, cur, rate, [
      'TOTAL',
      '',
      `${rows.length} Expense(s)`,
      totAmt,
      '',
      '',
      '',
      totFine,
      totAmt + totFine,
    ]);
    ws.views = [{ state: 'frozen', ySplit: res.headerRow, showGridLines: true }];
    applyAutoFilter(ws, res.headerRow, res.dataEndRow, cols.length);
    configurePrintSetup(ws, data, title, res.headerRow);
  }

  // ------------------------------------------------------------------
  // 8. BILLS & RECEIPTS (Clickable Cloudinary Image Links)
  // ------------------------------------------------------------------
  if (sections.bills) {
    const title = 'Bills';
    const cols: SheetColDef[] = [
      { header: 'Date', type: 'date', width: 13 },
      { header: 'Bill No', type: 'text', width: 16 },
      { header: 'Vendor / Customer', type: 'text', width: 24 },
      { header: 'Type', type: 'text', width: 16 },
      { header: 'Amount', type: 'currency', width: 15 },
      { header: 'Status', type: 'status', width: 12 },
      { header: 'Bill Image Link', type: 'link', width: 20 },
    ];
    const rows: CellInput[][] = data.billsList.map((b) => {
      const linkCell: CellInput =
        b.imageUrl && b.imageUrl.startsWith('http')
          ? { text: 'View Bill', hyperlink: b.imageUrl }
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
    });
    const widths = autoFitWidths(cols, rows, cur, rate);
    const ws = workbook.addWorksheet(sanitizeSheetName(title));
    const r = writeCenteredHeader(ws, data, 'Bills & Receipts Ledger', cols.length, widths, logoImageId, logo);
    const totAmt = data.billsList.reduce((a, b) => a + b.amount, 0);
    const withImageCount = data.billsList.filter((b) => Boolean(b.imageUrl)).length;
    const res = writeStyledTable(ws, r, cols, rows, cur, rate, [
      'TOTAL',
      `${rows.length} Bill(s)`,
      '',
      '',
      totAmt,
      '',
      `${withImageCount} Image(s)`,
    ]);
    ws.views = [{ state: 'frozen', ySplit: res.headerRow, showGridLines: true }];
    applyAutoFilter(ws, res.headerRow, res.dataEndRow, cols.length);
    configurePrintSetup(ws, data, title, res.headerRow);
  }

  // ------------------------------------------------------------------
  // 9. INVENTORY WITH STOCK (Low Stock Yellow & Out of Stock Red Rows)
  // ------------------------------------------------------------------
  if (sections.inventory) {
    const title = 'Inventory Stock';
    const cols: SheetColDef[] = [
      { header: 'SKU / Code', type: 'text', width: 13 },
      { header: 'Product Name', type: 'text', width: 25 },
      { header: 'Category', type: 'text', width: 14 },
      { header: 'Vendor Name', type: 'text', width: 18 },
      { header: 'Total Stock Qty', type: 'number', width: 12 },
      { header: 'Stock Sold', type: 'number', width: 10 },
      { header: 'Stock Remaining', type: 'number', width: 12 },
      { header: 'Reorder Level', type: 'number', width: 12 },
      { header: 'Status', type: 'status', width: 13 },
      { header: 'Cost Price', type: 'currency', width: 13 },
      { header: 'Sale Price', type: 'currency', width: 13 },
      { header: 'Stock Value (Cost)', type: 'currency', width: 15 },
      { header: 'Stock Value (Sale)', type: 'currency', width: 15 },
      { header: 'Potential Profit', type: 'currency', width: 15 },
      { header: 'Margin %', type: 'percent', width: 10 },
    ];
    const rows: CellInput[][] = data.allProducts.map((p) => {
      const sold = data.stockSoldByProduct.get(p.id) ?? 0;
      const rem = p.stock;
      const totalStock = rem + sold;
      const costVal = p.buyPrice * rem;
      const saleVal = p.sellPrice * rem;
      const potProfit = saleVal - costVal;
      const margin = p.sellPrice > 0 ? ((p.sellPrice - p.buyPrice) / p.sellPrice) * 100 : 0;
      const status = rem <= 0 ? 'Out of Stock' : rem <= p.reorderThreshold ? 'Low Stock' : 'In Stock';
      return [
        p.sku,
        p.name,
        p.category,
        p.vendorName || '—',
        totalStock,
        sold,
        rem,
        p.reorderThreshold,
        status,
        p.buyPrice,
        p.sellPrice,
        costVal,
        saleVal,
        potProfit,
        margin,
      ];
    });
    const widths = autoFitWidths(cols, rows, cur, rate);
    const ws = workbook.addWorksheet(sanitizeSheetName(title));
    const r = writeCenteredHeader(ws, data, 'Inventory with Stock Valuation', cols.length, widths, logoImageId, logo);
    const totQty = data.allProducts.reduce((a, p) => a + p.stock + (data.stockSoldByProduct.get(p.id) ?? 0), 0);
    const totSold = data.allProducts.reduce((a, p) => a + (data.stockSoldByProduct.get(p.id) ?? 0), 0);
    const totRem = data.allProducts.reduce((a, p) => a + p.stock, 0);
    const totCost = data.allProducts.reduce((a, p) => a + p.buyPrice * p.stock, 0);
    const totRetail = data.allProducts.reduce((a, p) => a + p.sellPrice * p.stock, 0);
    const totPot = totRetail - totCost;
    const res = writeStyledTable(
      ws,
      r,
      cols,
      rows,
      cur,
      rate,
      [
        'TOTAL',
        `${rows.length} Item(s)`,
        '',
        '',
        totQty,
        totSold,
        totRem,
        '',
        '',
        '',
        '',
        totCost,
        totRetail,
        totPot,
        totRetail > 0 ? (totPot / totRetail) * 100 : 0,
      ],
      0,
      'No inventory products found.',
      stockRowHighlight(8)
    );
    ws.views = [{ state: 'frozen', ySplit: res.headerRow, showGridLines: true }];
    applyAutoFilter(ws, res.headerRow, res.dataEndRow, cols.length);
    configurePrintSetup(ws, data, title, res.headerRow);
  }

  // ------------------------------------------------------------------
  // 10. PROFIT & LOSS
  // ------------------------------------------------------------------
  if (sections.pnl) {
    const title = 'Profit & Loss';
    const cols: SheetColDef[] = [
      { header: 'Section', type: 'text', width: 20 },
      { header: 'Line Item', type: 'text', width: 34 },
      { header: 'Entries', type: 'number', width: 12 },
      { header: `Amount (${getCurrencyFullLabel(cur)})`, type: 'currency', width: 20 },
      { header: '% of Sales', type: 'percent', width: 14 },
    ];
    const salesDenom = data.kpis.totalSales > 0 ? data.kpis.totalSales : 0;
    const pctOfSales = (v: number) => (salesDenom > 0 ? (v / salesDenom) * 100 : 0);

    const expCatLines: (string | number)[][] = data.expenseBreakdown.map((ec) => [
      'Operating Expense',
      `${ec.name} Expenses`,
      data.filteredExpenses.filter((e) => e.category === ec.name).length,
      -ec.value,
      pctOfSales(-ec.value),
    ]);

    const rows: (string | number)[][] = [
      ['Revenue', 'Cash Sales Revenue', data.filteredSales.length, data.kpis.totalSales, pctOfSales(data.kpis.totalSales)],
      ['Discounts', 'Sales Discounts Given (info)', data.filteredSales.filter((s) => s.discount > 0).length, -data.kpis.totalDiscounts, pctOfSales(-data.kpis.totalDiscounts)],
      ['COGS', 'Cost of Goods Sold', data.filteredSales.length, -data.kpis.totalCOGS, pctOfSales(-data.kpis.totalCOGS)],
      ['Gross Margin', 'Gross Product Profit', data.filteredSales.length, data.kpis.grossSalesProfit, pctOfSales(data.kpis.grossSalesProfit)],
      ...expCatLines,
      ['Penalties', 'Late Payment Fines', data.filteredExpenses.filter((e) => e.status !== 'Unpaid' && e.fineAmount > 0).length, -data.kpis.totalFines, pctOfSales(-data.kpis.totalFines)],
      ['Vendor Payables', 'Vendor Payments Disbursed', data.filteredVendorPayments.length, -data.kpis.totalVendorPayments, pctOfSales(-data.kpis.totalVendorPayments)],
    ];

    const widths = autoFitWidths(cols, rows, cur, rate);
    const ws = workbook.addWorksheet(sanitizeSheetName(title));
    const r = writeCenteredHeader(ws, data, 'Profit & Loss Statement', cols.length, widths, logoImageId, logo);
    const res = writeStyledTable(ws, r, cols, rows, cur, rate, [
      'NET RESULT',
      'Net Profit / (Loss)',
      data.filteredSales.length + data.filteredExpenses.length + data.filteredVendorPayments.length,
      data.kpis.netProfit,
      data.kpis.profitMarginPct,
    ]);
    ws.views = [{ state: 'frozen', ySplit: res.headerRow, showGridLines: true }];
    applyAutoFilter(ws, res.headerRow, res.dataEndRow, cols.length);
    configurePrintSetup(ws, data, title, res.headerRow);
  }

  // Fallback guard in case user somehow unchecked all sheets
  if (workbook.worksheets.length === 0) {
    const ws = workbook.addWorksheet('Summary');
    ws.getCell(1, 1).value = 'No sections selected for export.';
  }

  // Write workbook buffer & inject REAL native Excel charts on the Analytics sheet
  const rawBuffer = await workbook.xlsx.writeBuffer();
  const finalBytes = analyticsChartSpec
    ? await injectNativeExcelCharts(rawBuffer, analyticsChartSpec)
    : new Uint8Array(rawBuffer);

  const slug = data.businessName.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/(^-|-$)/g, '') || 'brandkrafte';
  const curTag = cur === 'USD' ? 'USD' : 'PKR';
  triggerDownload(finalBytes, `${slug}-full-report-${data.dateRange.preset}-${curTag}.xlsx`);
}

// Re-export colLetter to silence unused if refactored later
export { colLetter };

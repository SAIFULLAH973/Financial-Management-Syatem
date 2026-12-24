import * as XLSX from 'xlsx';
import jsPDF from 'jspdf';
import autoTable from 'jspdf-autotable';
import { CurrencyCode } from '../types/finance';
import {
  convertPkrToDisplay,
  formatExchangeRateLabel,
  formatMoney,
  getCurrencyFullLabel,
  getExcelCurrencyFormat,
  normalizeExchangeRate,
} from './formatters';
import { prepareLogoForExport } from './reportMedia';

export type ReportColumnAlign = 'left' | 'right' | 'center';
export type ReportColumnType = 'text' | 'currency' | 'number' | 'percent' | 'date';

export interface ReportColumnDef {
  header: string;
  align?: ReportColumnAlign;
  type?: ReportColumnType;
  width?: number; // relative weight for PDF / minimum Excel character width hint
}

export interface ReportSummaryItem {
  label: string;
  value: string;
  rawValue?: number;
  valueType?: 'currency' | 'number' | 'percent' | 'text';
  tone?: 'default' | 'positive' | 'negative' | 'accent';
}

export interface ExportReportOptions {
  filename: string;
  sheetName: string;
  businessName: string;
  reportTitle: string;
  subtitle: string;
  generatedBy: string;
  currency: CurrencyCode;
  exchangeRate?: number;
  logoDataUrl?: string;
  columns: ReportColumnDef[];
  rows: (string | number | null | undefined)[][];
  totalsRow?: (string | number | null | undefined)[];
  summaryItems?: ReportSummaryItem[];
  orientation?: 'portrait' | 'landscape';
}

function getColumnAlign(col: ReportColumnDef): ReportColumnAlign {
  if (col.align) return col.align;
  if (col.type === 'currency' || col.type === 'number' || col.type === 'percent') return 'right';
  if (col.type === 'date') return 'center';
  return 'left';
}

function formatCellForPdf(
  val: string | number | null | undefined,
  col: ReportColumnDef,
  currency: CurrencyCode,
  exchangeRate?: number
): string {
  if (val === null || val === undefined || val === '') return '—';
  if (typeof val === 'number' && Number.isFinite(val)) {
    if (col.type === 'currency') return formatMoney(val, currency, exchangeRate);
    if (col.type === 'percent') return `${val.toFixed(1)}%`;
    if (col.type === 'number') return val.toLocaleString('en-US');
  }
  return String(val);
}

function getFormattedReportTimestamp(): string {
  return new Date().toLocaleString('en-GB', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });
}

function sanitizeSheetName(name: string): string {
  return name.replace(/[\\/?*[\]:]/g, ' ').trim().slice(0, 31) || 'Report';
}

function triggerBlobDownload(blob: Blob, filename: string): void {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  setTimeout(() => URL.revokeObjectURL(url), 1500);
}

function estimateDisplayLength(
  val: string | number | null | undefined,
  col: ReportColumnDef,
  currency: CurrencyCode,
  exchangeRate?: number
): number {
  if (val === null || val === undefined) return 3;
  if (typeof val === 'number' && Number.isFinite(val)) {
    if (col.type === 'currency') return formatMoney(val, currency, exchangeRate).length;
    if (col.type === 'percent') return `${val.toFixed(1)}%`.length;
    return val.toLocaleString('en-US').length;
  }
  const s = String(val);
  return s.split('\n').reduce((m, line) => Math.max(m, line.length), 0);
}

const THIN_BORDER = {
  top: { style: 'thin' as const, color: { argb: 'FFCBD5E1' } },
  bottom: { style: 'thin' as const, color: { argb: 'FFCBD5E1' } },
  left: { style: 'thin' as const, color: { argb: 'FFCBD5E1' } },
  right: { style: 'thin' as const, color: { argb: 'FFCBD5E1' } },
};

const TOTALS_BORDER = {
  top: { style: 'medium' as const, color: { argb: 'FF0F766E' } },
  bottom: { style: 'double' as const, color: { argb: 'FF0F766E' } },
  left: { style: 'thin' as const, color: { argb: 'FFCBD5E1' } },
  right: { style: 'thin' as const, color: { argb: 'FFCBD5E1' } },
};

export async function exportToExcel(opts: ExportReportOptions): Promise<void> {
  const ExcelJSModule = await import('exceljs');
  const ExcelJS = ExcelJSModule.default ?? ExcelJSModule;
  const workbook = new ExcelJS.Workbook();
  const reportDate = getFormattedReportTimestamp();
  const rate = normalizeExchangeRate(opts.exchangeRate);
  const colCount = Math.max(2, opts.columns.length);

  workbook.creator = opts.generatedBy || opts.businessName;
  workbook.created = new Date();
  workbook.modified = new Date();
  workbook.title = `${opts.businessName} — ${opts.reportTitle}`;

  const ws = workbook.addWorksheet(sanitizeSheetName(opts.sheetName), {
    pageSetup: {
      paperSize: 9, // A4
      orientation: (opts.orientation ?? (colCount >= 6 ? 'landscape' : 'portrait')),
      fitToPage: true,
      fitToWidth: 1,
      fitToHeight: 0,
      margins: { left: 0.4, right: 0.4, top: 0.5, bottom: 0.6, header: 0.25, footer: 0.3 },
    },
    headerFooter: {
      oddFooter: `&L${opts.businessName} — ${opts.reportTitle}&RPage &P of &N`,
    },
    properties: { defaultRowHeight: 20 },
  });

  // 1. Centered Light Header (Logo + Business Name + Title + Date Range + Rate)
  const logo = await prepareLogoForExport(opts.logoDataUrl, 240);
  let currentRow = 1;
  if (logo) {
    const logoId = workbook.addImage({ base64: logo.base64, extension: 'png' });
    ws.getRow(1).height = 20;
    ws.getRow(2).height = 20;
    ws.getRow(3).height = 18;
    ws.mergeCells(1, 1, 3, colCount);
    const estColWidths = opts.columns.map((c) => Math.max(12, c.width ?? 14));
    const pxWidths = estColWidths.map((w) => Math.max(40, w * 7 + 5));
    const totalPx = pxWidths.reduce((a, b) => a + b, 0);
    const startPx = Math.max(0, (totalPx - 54) / 2);
    let acc = 0;
    let startCol = 0;
    for (let i = 0; i < pxWidths.length; i++) {
      if (acc + pxWidths[i] > startPx) {
        startCol = i + (startPx - acc) / pxWidths[i];
        break;
      }
      acc += pxWidths[i];
    }
    ws.addImage(logoId, { tl: { col: startCol, row: 0.15 }, ext: { width: 54, height: 54 }, editAs: 'absolute' });
    currentRow = 4;
  }

  ws.mergeCells(currentRow, 1, currentRow, colCount);
  const titleCell = ws.getCell(currentRow, 1);
  titleCell.value = opts.businessName;
  titleCell.font = { name: 'Calibri', size: 17, bold: true, color: { argb: 'FF0F766E' } };
  titleCell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFFFFFFF' } };
  titleCell.alignment = { vertical: 'middle', horizontal: 'center' };
  ws.getRow(currentRow).height = 28;
  currentRow++;

  ws.mergeCells(currentRow, 1, currentRow, colCount);
  const subCell = ws.getCell(currentRow, 1);
  subCell.value = `${opts.reportTitle}  |  ${opts.subtitle}`;
  subCell.font = { name: 'Calibri', size: 11.5, bold: true, color: { argb: 'FF0F172A' } };
  subCell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFFFFFFF' } };
  subCell.alignment = { vertical: 'middle', horizontal: 'center' };
  ws.getRow(currentRow).height = 20;
  currentRow++;

  ws.mergeCells(currentRow, 1, currentRow, colCount);
  const metaCell = ws.getCell(currentRow, 1);
  const rateSuffix = opts.currency === 'USD' ? `    •    Rate: ${formatExchangeRateLabel(rate)}` : '';
  metaCell.value = `Generated: ${reportDate}    •    By: ${opts.generatedBy}    •    Currency: ${getCurrencyFullLabel(opts.currency)}${rateSuffix}    •    Records: ${opts.rows.length}`;
  metaCell.font = { name: 'Calibri', size: 9.5, color: { argb: 'FF475569' } };
  metaCell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFFFFFFF' } };
  metaCell.alignment = { vertical: 'middle', horizontal: 'center' };
  for (let c = 1; c <= colCount; c++) {
    ws.getCell(currentRow, c).border = { bottom: { style: 'medium', color: { argb: 'FF0F766E' } } };
  }
  ws.getRow(currentRow).height = 20;
  currentRow++;

  ws.getRow(currentRow).height = 10;
  currentRow++;

  // 4. Executive Summary Section
  if (opts.summaryItems && opts.summaryItems.length > 0) {
    ws.mergeCells(currentRow, 1, currentRow, colCount);
    const sumHead = ws.getCell(currentRow, 1);
    sumHead.value = 'SUMMARY OVERVIEW';
    sumHead.font = { name: 'Calibri', size: 9.5, bold: true, color: { argb: 'FF0F172A' } };
    sumHead.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFE2E8F0' } };
    sumHead.alignment = { vertical: 'middle', horizontal: 'left', indent: 1 };
    sumHead.border = THIN_BORDER;
    ws.getRow(currentRow).height = 20;
    currentRow += 1;

    const labelEndCol = Math.max(1, colCount - 1);
    opts.summaryItems.forEach((item, idx) => {
      if (labelEndCol > 1) {
        ws.mergeCells(currentRow, 1, currentRow, labelEndCol);
      }
      const lbl = ws.getCell(currentRow, 1);
      lbl.value = item.label;
      const isAccent = item.tone === 'accent';
      const rowBg = isAccent ? 'FFECFDF5' : idx % 2 === 1 ? 'FFF8FAFC' : 'FFFFFFFF';
      lbl.font = {
        name: 'Calibri',
        size: 10,
        bold: isAccent,
        color: { argb: isAccent ? 'FF0F766E' : 'FF334155' },
      };
      lbl.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: rowBg } };
      lbl.alignment = { vertical: 'middle', horizontal: 'left', indent: 1 };
      for (let c = 1; c <= labelEndCol; c++) {
        ws.getCell(currentRow, c).border = THIN_BORDER;
      }

      const valCell = ws.getCell(currentRow, colCount);
      if (typeof item.rawValue === 'number' && Number.isFinite(item.rawValue)) {
        if (item.valueType === 'currency') {
          const displayVal = convertPkrToDisplay(item.rawValue, opts.currency, rate);
          valCell.value = opts.currency === 'USD' ? Number(displayVal.toFixed(2)) : Math.round(displayVal);
          valCell.numFmt = getExcelCurrencyFormat(opts.currency);
        } else if (item.valueType === 'percent') {
          valCell.value = item.rawValue;
          valCell.numFmt = '0.0"%"';
        } else {
          valCell.value = item.rawValue;
          valCell.numFmt = '#,##0';
        }
      } else {
        valCell.value = item.value;
      }
      const valColor =
        item.tone === 'positive'
          ? 'FF16A34A'
          : item.tone === 'negative'
          ? 'FFDC2626'
          : item.tone === 'accent'
          ? 'FF0F766E'
          : 'FF0F172A';
      valCell.font = { name: 'Calibri', size: 10, bold: true, color: { argb: valColor } };
      valCell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: rowBg } };
      valCell.alignment = { vertical: 'middle', horizontal: 'right' };
      valCell.border = THIN_BORDER;
      ws.getRow(currentRow).height = 20;
      currentRow += 1;
    });

    ws.getRow(currentRow).height = 10;
    currentRow += 1;
  }

  // 5. Data Table Header Row
  const headerRowIdx = currentRow;
  const headerRow = ws.getRow(headerRowIdx);
  headerRow.height = 26;

  opts.columns.forEach((col, cIdx) => {
    const cell = headerRow.getCell(cIdx + 1);
    cell.value = col.header;
    cell.font = { name: 'Calibri', size: 10, bold: true, color: { argb: 'FFFFFFFF' } };
    cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FF0F766E' } };
    cell.alignment = {
      vertical: 'middle',
      horizontal: getColumnAlign(col),
      wrapText: true,
    };
    cell.border = {
      top: { style: 'thin', color: { argb: 'FF0F766E' } },
      bottom: { style: 'medium', color: { argb: 'FF0D9488' } },
      left: { style: 'thin', color: { argb: 'FF14B8A6' } },
      right: { style: 'thin', color: { argb: 'FF14B8A6' } },
    };
  });

  // Repeat header row when printing Excel & freeze header row on scroll
  ws.pageSetup.printTitlesRow = `${headerRowIdx}:${headerRowIdx}`;
  ws.views = [{ state: 'frozen', ySplit: headerRowIdx, showGridLines: true }];

  currentRow += 1;

  // 6. Data Rows
  if (opts.rows.length === 0) {
    ws.mergeCells(currentRow, 1, currentRow, colCount);
    const emptyCell = ws.getCell(currentRow, 1);
    emptyCell.value = 'No records found for the selected period.';
    emptyCell.font = { name: 'Calibri', size: 10, italic: true, color: { argb: 'FF64748B' } };
    emptyCell.alignment = { vertical: 'middle', horizontal: 'center' };
    emptyCell.border = THIN_BORDER;
    ws.getRow(currentRow).height = 26;
    currentRow += 1;
  } else {
    opts.rows.forEach((rowVals, rIdx) => {
      const row = ws.getRow(currentRow);
      const isZebra = rIdx % 2 === 1;
      const bg = isZebra ? 'FFF8FAFC' : 'FFFFFFFF';
      let maxLines = 1;

      opts.columns.forEach((col, cIdx) => {
        const raw = rowVals[cIdx];
        const cell = row.getCell(cIdx + 1);
        const align = getColumnAlign(col);

        if (typeof raw === 'number' && Number.isFinite(raw)) {
          if (col.type === 'currency') {
            const displayVal = convertPkrToDisplay(raw, opts.currency, rate);
            cell.value = opts.currency === 'USD' ? Number(displayVal.toFixed(2)) : Math.round(displayVal);
            cell.numFmt = getExcelCurrencyFormat(opts.currency);
          } else if (col.type === 'percent') {
            cell.value = raw;
            cell.numFmt = '0.0"%"';
          } else if (col.type === 'number') {
            cell.value = raw;
            cell.numFmt = '#,##0';
          } else {
            cell.value = raw;
          }
        } else {
          const text = raw === null || raw === undefined || raw === '' ? '—' : String(raw);
          cell.value = text;
          const approxWidth = Math.max(12, col.width ? col.width * 1.4 : 20);
          maxLines = Math.max(maxLines, Math.ceil(text.length / approxWidth));
        }

        let fontColor = 'FF0F172A';
        if (col.type === 'currency' && typeof raw === 'number') {
          if (raw < 0) fontColor = 'FFDC2626';
        }
        cell.font = { name: 'Calibri', size: 10, color: { argb: fontColor } };
        cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: bg } };
        cell.alignment = { vertical: 'middle', horizontal: align, wrapText: true };
        cell.border = THIN_BORDER;
      });

      row.height = Math.max(21, Math.min(64, maxLines * 15 + 6));
      currentRow += 1;
    });
  }

  // 7. Totals Row
  if (opts.totalsRow && opts.totalsRow.length > 0) {
    const tRow = ws.getRow(currentRow);
    tRow.height = 25;
    opts.columns.forEach((col, cIdx) => {
      const raw = opts.totalsRow?.[cIdx];
      const cell = tRow.getCell(cIdx + 1);
      if (typeof raw === 'number' && Number.isFinite(raw)) {
        if (col.type === 'currency') {
          const displayVal = convertPkrToDisplay(raw, opts.currency, rate);
          cell.value = opts.currency === 'USD' ? Number(displayVal.toFixed(2)) : Math.round(displayVal);
          cell.numFmt = getExcelCurrencyFormat(opts.currency);
        } else if (col.type === 'percent') {
          cell.value = raw;
          cell.numFmt = '0.0"%"';
        } else if (col.type === 'number') {
          cell.value = raw;
          cell.numFmt = '#,##0';
        } else {
          cell.value = raw;
        }
      } else {
        cell.value = raw === null || raw === undefined ? '' : String(raw);
      }
      const isNegative = typeof raw === 'number' && raw < 0;
      cell.font = {
        name: 'Calibri',
        size: 10.5,
        bold: true,
        color: { argb: isNegative ? 'FFDC2626' : 'FF0F766E' },
      };
      cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFECFDF5' } };
      cell.alignment = { vertical: 'middle', horizontal: getColumnAlign(col), wrapText: true };
      cell.border = TOTALS_BORDER;
    });
    currentRow += 1;
  }

  // 8. Footer Note
  currentRow += 1;
  ws.mergeCells(currentRow, 1, currentRow, colCount);
  const footCell = ws.getCell(currentRow, 1);
  footCell.value = `Official Financial Report  •  ${opts.businessName}  •  Generated on ${reportDate} by ${opts.generatedBy}`;
  footCell.font = { name: 'Calibri', size: 8.5, italic: true, color: { argb: 'FF64748B' } };
  footCell.alignment = { vertical: 'middle', horizontal: 'center' };
  ws.getRow(currentRow).height = 18;

  // 9. Auto-fit Column Widths (never cut or overflow)
  opts.columns.forEach((col, cIdx) => {
    let maxLen = col.header.length;
    opts.rows.forEach((r) => {
      maxLen = Math.max(maxLen, estimateDisplayLength(r[cIdx], col, opts.currency, rate));
    });
    if (opts.totalsRow) {
      maxLen = Math.max(maxLen, estimateDisplayLength(opts.totalsRow[cIdx], col, opts.currency, rate));
    }
    const hint = col.width ?? 12;
    const width = Math.min(46, Math.max(hint, 12, maxLen + 5));
    ws.getColumn(cIdx + 1).width = width;
  });

  const buffer = await workbook.xlsx.writeBuffer();
  const blob = new Blob([buffer], {
    type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  });
  const finalName = opts.filename.endsWith('.xlsx') ? opts.filename : `${opts.filename}.xlsx`;
  triggerBlobDownload(blob, finalName);
}

export async function exportTemplateExcel(
  filename: string,
  sheetName: string,
  headers: string[],
  sampleRows: (string | number)[][],
  currencyCols: number[] = [],
  currency: CurrencyCode = 'Rs'
): Promise<void> {
  const ExcelJSModule = await import('exceljs');
  const ExcelJS = ExcelJSModule.default ?? ExcelJSModule;
  const workbook = new ExcelJS.Workbook();
  const ws = workbook.addWorksheet(sanitizeSheetName(sheetName));

  const headerRow = ws.getRow(1);
  headerRow.height = 26;
  headers.forEach((h, i) => {
    const cell = headerRow.getCell(i + 1);
    cell.value = h;
    cell.font = { name: 'Calibri', size: 10, bold: true, color: { argb: 'FFFFFFFF' } };
    cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FF0F172A' } };
    cell.alignment = { vertical: 'middle', horizontal: currencyCols.includes(i) ? 'right' : 'left' };
    cell.border = {
      top: { style: 'thin', color: { argb: 'FF0F172A' } },
      bottom: { style: 'medium', color: { argb: 'FF14B8A6' } },
      left: { style: 'thin', color: { argb: 'FF334155' } },
      right: { style: 'thin', color: { argb: 'FF334155' } },
    };
  });

  sampleRows.forEach((rVals, rIdx) => {
    const row = ws.getRow(rIdx + 2);
    row.height = 21;
    headers.forEach((_, cIdx) => {
      const cell = row.getCell(cIdx + 1);
      cell.value = rVals[cIdx];
      cell.font = { name: 'Calibri', size: 10, color: { argb: 'FF0F172A' } };
      cell.border = THIN_BORDER;
      if (currencyCols.includes(cIdx) && typeof rVals[cIdx] === 'number') {
        cell.numFmt = getExcelCurrencyFormat(currency);
        cell.alignment = { vertical: 'middle', horizontal: 'right' };
      } else {
        cell.alignment = { vertical: 'middle', horizontal: 'left' };
      }
    });
  });

  ws.views = [{ state: 'frozen', ySplit: 1 }];
  headers.forEach((h, i) => {
    let maxLen = h.length;
    sampleRows.forEach((r) => {
      maxLen = Math.max(maxLen, String(r[i] ?? '').length);
    });
    ws.getColumn(i + 1).width = Math.min(40, Math.max(14, maxLen + 6));
  });

  const buffer = await workbook.xlsx.writeBuffer();
  const blob = new Blob([buffer], {
    type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  });
  triggerBlobDownload(blob, filename.endsWith('.xlsx') ? filename : `${filename}.xlsx`);
}

export async function exportToPdf(opts: ExportReportOptions): Promise<void> {
  const orientation = opts.orientation ?? (opts.columns.length >= 6 ? 'landscape' : 'portrait');
  const doc = new jsPDF({ orientation, unit: 'pt', format: 'a4' });
  const pageWidth = doc.internal.pageSize.getWidth();
  const pageHeight = doc.internal.pageSize.getHeight();
  const marginX = 36;
  const contentWidth = pageWidth - marginX * 2;
  const reportDate = getFormattedReportTimestamp();
  const rate = normalizeExchangeRate(opts.exchangeRate);
  const logo = await prepareLogoForExport(opts.logoDataUrl, 240);

  // Light Centered Header (Logo above Business Name)
  const cx = pageWidth / 2;
  let cursorY = 26;
  if (logo) {
    const logoSize = 44;
    doc.addImage(logo.dataUrl, 'PNG', cx - logoSize / 2, cursorY, logoSize, logoSize);
    cursorY += logoSize + 8;
  }

  doc.setTextColor(15, 118, 110); // #0F766E
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(17.5);
  doc.text(opts.businessName, cx, cursorY + 10, { align: 'center' });
  cursorY += 22;

  doc.setFontSize(11);
  doc.setTextColor(15, 23, 42);
  doc.text(opts.reportTitle, cx, cursorY + 6, { align: 'center' });
  cursorY += 16;

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(8.8);
  doc.setTextColor(71, 85, 105);
  doc.text(`Date Range: ${opts.subtitle}   |   Records: ${opts.rows.length}`, cx, cursorY + 5, { align: 'center' });
  cursorY += 13;

  doc.setFontSize(8.2);
  doc.setTextColor(100, 116, 139);
  doc.text(`Generated: ${reportDate}   |   By: ${opts.generatedBy}`, cx, cursorY + 5, { align: 'center' });
  cursorY += 13;

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(8.6);
  doc.setTextColor(15, 118, 110);
  const curLine = opts.currency === 'USD'
    ? `Currency: ${getCurrencyFullLabel(opts.currency)}   |   Exchange Rate: ${formatExchangeRateLabel(rate)}`
    : `Currency: ${getCurrencyFullLabel(opts.currency)}`;
  doc.text(curLine, cx, cursorY + 5, { align: 'center' });
  cursorY += 12;

  doc.setDrawColor(15, 118, 110);
  doc.setLineWidth(1.5);
  doc.line(marginX, cursorY, pageWidth - marginX, cursorY);
  cursorY += 16;

  // Summary Cards Grid
  if (opts.summaryItems && opts.summaryItems.length > 0) {
    const items = opts.summaryItems;
    const colsPerRow = orientation === 'landscape'
      ? Math.min(4, items.length)
      : Math.min(3, items.length);
    const gap = 8;
    const cardW = (contentWidth - gap * (colsPerRow - 1)) / colsPerRow;
    const cardH = 42;

    items.forEach((item, idx) => {
      const r = Math.floor(idx / colsPerRow);
      const c = idx % colsPerRow;
      const x = marginX + c * (cardW + gap);
      const y = cursorY + r * (cardH + gap);

      const isAccent = item.tone === 'accent';
      const isNeg = item.tone === 'negative';
      const isPos = item.tone === 'positive';

      if (isAccent) {
        doc.setFillColor(236, 253, 245);
        doc.setDrawColor(16, 185, 129);
      } else {
        doc.setFillColor(255, 255, 255);
        doc.setDrawColor(203, 213, 225);
      }
      doc.setLineWidth(0.6);
      doc.roundedRect(x, y, cardW, cardH, 4, 4, 'FD');

      doc.setFont('helvetica', 'normal');
      doc.setFontSize(7.2);
      doc.setTextColor(100, 116, 139);
      doc.text(item.label.toUpperCase(), x + 9, y + 14, { maxWidth: cardW - 18 });

      doc.setFont('helvetica', 'bold');
      doc.setFontSize(10.5);
      if (isPos || isAccent) {
        doc.setTextColor(15, 118, 110);
      } else if (isNeg) {
        doc.setTextColor(220, 38, 38);
      } else {
        doc.setTextColor(15, 23, 42);
      }
      doc.text(item.value, x + 9, y + 32, { maxWidth: cardW - 18 });
    });

    const totalGridRows = Math.ceil(items.length / colsPerRow);
    cursorY += totalGridRows * cardH + (totalGridRows - 1) * gap + 14;
  }

  // Build proportional column widths so nothing overflows or clips
  const totalWeight = opts.columns.reduce((sum, col) => sum + (col.width ?? 16), 0);
  const columnStyles: Record<
    number,
    { halign: ReportColumnAlign; cellWidth: number; overflow: 'linebreak' }
  > = {};
  opts.columns.forEach((col, i) => {
    columnStyles[i] = {
      halign: getColumnAlign(col),
      cellWidth: ((col.width ?? 16) / totalWeight) * contentWidth,
      overflow: 'linebreak',
    };
  });

  const bodyRows = opts.rows.map((r) =>
    opts.columns.map((col, cIdx) => formatCellForPdf(r[cIdx], col, opts.currency, rate))
  );

  const hasTotals = Boolean(opts.totalsRow && opts.totalsRow.length > 0);
  if (hasTotals && opts.totalsRow) {
    bodyRows.push(
      opts.columns.map((col, cIdx) =>
        opts.totalsRow?.[cIdx] === '' || opts.totalsRow?.[cIdx] === undefined || opts.totalsRow?.[cIdx] === null
          ? ''
          : formatCellForPdf(opts.totalsRow[cIdx], col, opts.currency, rate)
      )
    );
  }

  if (bodyRows.length === 0) {
    bodyRows.push(
      opts.columns.map((_, i) => (i === 0 ? 'No records found for the selected period.' : ''))
    );
  }

  autoTable(doc, {
    startY: cursorY,
    margin: { top: 44, right: marginX, bottom: 48, left: marginX },
    head: [opts.columns.map((c) => c.header)],
    body: bodyRows,
    theme: 'grid',
    tableWidth: contentWidth,
    columnStyles,
    headStyles: {
      fillColor: [15, 118, 110],
      textColor: [255, 255, 255],
      fontStyle: 'bold',
      fontSize: orientation === 'landscape' ? 8 : 8.5,
      cellPadding: { top: 7, right: 6, bottom: 7, left: 6 },
      lineColor: [15, 118, 110],
      lineWidth: 0.4,
      valign: 'middle',
    },
    styles: {
      font: 'helvetica',
      fontSize: orientation === 'landscape' ? 7.8 : 8.5,
      textColor: [15, 23, 42],
      cellPadding: { top: 6, right: 6, bottom: 6, left: 6 },
      lineColor: [203, 213, 225],
      lineWidth: 0.4,
      overflow: 'linebreak',
      valign: 'middle',
    },
    alternateRowStyles: {
      fillColor: [248, 250, 252],
    },
    didParseCell: (data) => {
      if (data.section === 'head') {
        data.cell.styles.halign = getColumnAlign(opts.columns[data.column.index]);
      }
      if (data.section === 'body' && hasTotals && data.row.index === bodyRows.length - 1) {
        data.cell.styles.fillColor = [236, 253, 245];
        data.cell.styles.fontStyle = 'bold';
        const raw = opts.totalsRow?.[data.column.index];
        if (typeof raw === 'number' && raw < 0) {
          data.cell.styles.textColor = [220, 38, 38];
        } else {
          data.cell.styles.textColor = [15, 118, 110];
        }
      } else if (data.section === 'body' && opts.rows.length > 0) {
        const col = opts.columns[data.column.index];
        const raw = opts.rows[data.row.index]?.[data.column.index];
        if (col?.type === 'currency' && typeof raw === 'number' && raw < 0) {
          data.cell.styles.textColor = [220, 38, 38];
        }
      }
    },
  });

  // Add repeating mini-header (pages 2+) and Footer + Page X of Y on EVERY page
  const totalPages = doc.getNumberOfPages();
  for (let p = 1; p <= totalPages; p++) {
    doc.setPage(p);

    if (p > 1) {
      doc.setFillColor(255, 255, 255);
      doc.rect(0, 0, pageWidth, 28, 'F');
      doc.setFont('helvetica', 'bold');
      doc.setFontSize(8.5);
      doc.setTextColor(15, 118, 110);
      doc.text(`${opts.businessName} — ${opts.reportTitle}`, marginX, 18);
      doc.setFont('helvetica', 'normal');
      doc.setTextColor(100, 116, 139);
      doc.text(opts.subtitle, pageWidth - marginX, 18, { align: 'right' });
      doc.setDrawColor(15, 118, 110);
      doc.setLineWidth(0.9);
      doc.line(marginX, 25, pageWidth - marginX, 25);
    }

    // Footer divider line
    const footY = pageHeight - 28;
    doc.setDrawColor(203, 213, 225);
    doc.setLineWidth(0.5);
    doc.line(marginX, footY - 8, pageWidth - marginX, footY - 8);

    doc.setFont('helvetica', 'normal');
    doc.setFontSize(7.8);
    doc.setTextColor(100, 116, 139);
    doc.text(
      `${opts.businessName}  ·  ${opts.reportTitle}  ·  Generated ${reportDate} by ${opts.generatedBy}`,
      marginX,
      footY + 4
    );
    doc.setFont('helvetica', 'bold');
    doc.setTextColor(15, 23, 42);
    doc.text(`Page ${p} of ${totalPages}`, pageWidth - marginX, footY + 4, { align: 'right' });
  }

  doc.save(opts.filename.endsWith('.pdf') ? opts.filename : `${opts.filename}.pdf`);
}

export async function parseSpreadsheetFile(file: File): Promise<Record<string, unknown>[]> {
  const buf = await file.arrayBuffer();
  const workbook = XLSX.read(buf, { type: 'array' });
  const firstSheet = workbook.SheetNames[0];
  if (!firstSheet) return [];
  const ws = workbook.Sheets[firstSheet];
  return XLSX.utils.sheet_to_json<Record<string, unknown>>(ws, { defval: '' });
}

export function buildStatementSummary(
  income: number,
  expense: number,
  vendorPaid: number,
  fines: number,
  totalRecords: number,
  currency: CurrencyCode,
  exchangeRate?: number
): ReportSummaryItem[] {
  const totalOutflow = expense + fines + vendorPaid;
  const netProfit = income - totalOutflow;
  const margin = income > 0 ? (netProfit / income) * 100 : 0;
  return [
    {
      label: 'Total Records',
      value: totalRecords.toLocaleString('en-US'),
      rawValue: totalRecords,
      valueType: 'number',
      tone: 'default',
    },
    {
      label: 'Cash Sales Income',
      value: formatMoney(income, currency, exchangeRate),
      rawValue: income,
      valueType: 'currency',
      tone: 'positive',
    },
    {
      label: 'Operating Expenses',
      value: formatMoney(expense, currency, exchangeRate),
      rawValue: expense,
      valueType: 'currency',
      tone: 'negative',
    },
    {
      label: 'Late Fines',
      value: formatMoney(fines, currency, exchangeRate),
      rawValue: fines,
      valueType: 'currency',
      tone: fines > 0 ? 'negative' : 'default',
    },
    {
      label: 'Vendor Payments',
      value: formatMoney(vendorPaid, currency, exchangeRate),
      rawValue: vendorPaid,
      valueType: 'currency',
      tone: 'default',
    },
    {
      label: 'Net Profit / (Loss)',
      value: formatMoney(netProfit, currency, exchangeRate),
      rawValue: netProfit,
      valueType: 'currency',
      tone: netProfit >= 0 ? 'accent' : 'negative',
    },
    {
      label: 'Profit Margin %',
      value: `${margin.toFixed(1)}%`,
      rawValue: Number(margin.toFixed(1)),
      valueType: 'percent',
      tone: margin >= 0 ? 'positive' : 'negative',
    },
  ];
}

import { CurrencyCode } from '../types/finance';
import { NamedMetric, TimeSeriesPoint } from './reportAnalytics';
import { convertPkrToDisplay, formatRawMoney } from './formatters';

export interface NormalizedLogoImage {
  dataUrl: string;
  base64: string;
  extension: 'png';
  width: number;
  height: number;
}

const CHART_PALETTE = [
  '#0F766E', // Brand Teal
  '#0284C7', // Sky Blue
  '#D97706', // Warm Amber
  '#DC2626', // Coral Red
  '#7C3AED', // Indigo Violet
  '#16A34A', // Emerald Green
  '#64748B', // Cool Slate
];

/**
 * Loads and normalizes a user-uploaded business logo (data URL or remote URL)
 * into a crisp, aspect-ratio-preserving transparent PNG suitable for both
 * PDF and Excel exports. Returns null on missing/invalid images so no broken
 * image icon is ever rendered.
 */
export async function prepareLogoForExport(
  logoUrl?: string,
  targetBoxPx = 240
): Promise<NormalizedLogoImage | null> {
  if (!logoUrl || typeof logoUrl !== 'string' || !logoUrl.trim()) return null;
  if (typeof document === 'undefined') return null;

  try {
    const img = await new Promise<HTMLImageElement>((resolve, reject) => {
      const el = new Image();
      if (!logoUrl.startsWith('data:')) {
        el.crossOrigin = 'anonymous';
      }
      el.onload = () => resolve(el);
      el.onerror = () => reject(new Error('Logo load failed'));
      el.src = logoUrl;
    });

    const natW = img.naturalWidth || img.width;
    const natH = img.naturalHeight || img.height;
    if (!natW || !natH) return null;

    const scale = Math.min(targetBoxPx / natW, targetBoxPx / natH);
    const drawW = Math.max(1, Math.round(natW * scale));
    const drawH = Math.max(1, Math.round(natH * scale));

    const canvas = document.createElement('canvas');
    canvas.width = targetBoxPx;
    canvas.height = targetBoxPx;
    const ctx = canvas.getContext('2d');
    if (!ctx) return null;

    ctx.clearRect(0, 0, targetBoxPx, targetBoxPx);
    const offsetX = Math.round((targetBoxPx - drawW) / 2);
    const offsetY = Math.round((targetBoxPx - drawH) / 2);
    ctx.drawImage(img, offsetX, offsetY, drawW, drawH);

    const dataUrl = canvas.toDataURL('image/png');
    const base64 = dataUrl.split(',')[1] || '';
    if (!base64) return null;

    return {
      dataUrl,
      base64,
      extension: 'png',
      width: targetBoxPx,
      height: targetBoxPx,
    };
  } catch {
    return null;
  }
}

function formatCompactTick(val: number, currency: CurrencyCode): string {
  const sym = currency === 'USD' ? '$' : 'Rs ';
  const abs = Math.abs(val);
  const sign = val < 0 ? '-' : '';
  if (abs >= 1_000_000) return `${sign}${sym}${(abs / 1_000_000).toFixed(1)}M`;
  if (abs >= 1_000) return `${sign}${sym}${(abs / 1_000).toFixed(abs >= 10_000 ? 0 : 1)}k`;
  return `${sign}${sym}${currency === 'USD' ? abs.toFixed(0) : Math.round(abs)}`;
}

function setupCardCanvas(w: number, h: number): {
  canvas: HTMLCanvasElement;
  ctx: CanvasRenderingContext2D;
} {
  const scale = 2;
  const canvas = document.createElement('canvas');
  canvas.width = w * scale;
  canvas.height = h * scale;
  const ctx = canvas.getContext('2d')!;
  ctx.scale(scale, scale);

  // Clean light white background with subtle slate border
  ctx.fillStyle = '#FFFFFF';
  ctx.fillRect(0, 0, w, h);
  ctx.strokeStyle = '#CBD5E1';
  ctx.lineWidth = 1;
  ctx.strokeRect(0.5, 0.5, w - 1, h - 1);

  return { canvas, ctx };
}

function drawChartTitle(ctx: CanvasRenderingContext2D, title: string, subtitle?: string) {
  ctx.fillStyle = '#0F172A';
  ctx.font = 'bold 13px Helvetica, Arial, sans-serif';
  ctx.textAlign = 'left';
  ctx.textBaseline = 'top';
  ctx.fillText(title, 16, 13);
  if (subtitle) {
    ctx.fillStyle = '#64748B';
    ctx.font = '10px Helvetica, Arial, sans-serif';
    ctx.fillText(subtitle, 16, 30);
  }
}

function drawEmptyState(ctx: CanvasRenderingContext2D, w: number, h: number, msg: string) {
  ctx.fillStyle = '#94A3B8';
  ctx.font = 'italic 11px Helvetica, Arial, sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(msg, w / 2, h / 2 + 12);
}

/**
 * 1. Grouped Bar Chart: Sales vs Expenses
 */
export function renderSalesVsExpensesChartPng(
  series: TimeSeriesPoint[],
  currency: CurrencyCode,
  exchangeRate: number
): string {
  const W = 520;
  const H = 250;
  const { canvas, ctx } = setupCardCanvas(W, H);
  drawChartTitle(ctx, 'Sales vs Expenses', 'Comparison across selected period');

  // Legend top-right
  const legendY = 18;
  ctx.fillStyle = '#0F766E';
  ctx.fillRect(W - 165, legendY, 10, 10);
  ctx.fillStyle = '#334155';
  ctx.font = '10px Helvetica, Arial, sans-serif';
  ctx.textAlign = 'left';
  ctx.textBaseline = 'middle';
  ctx.fillText('Sales', W - 151, legendY + 5);

  ctx.fillStyle = '#DC2626';
  ctx.fillRect(W - 105, legendY, 10, 10);
  ctx.fillStyle = '#334155';
  ctx.fillText('Expenses', W - 91, legendY + 5);

  if (series.length === 0) {
    drawEmptyState(ctx, W, H, 'No sales or expense entries for this period.');
    return canvas.toDataURL('image/png');
  }

  const shown = series.slice(-14); // keep labels crisp and readable
  const conv = shown.map((p) => ({
    label: p.label,
    sales: convertPkrToDisplay(p.sales, currency, exchangeRate),
    expenses: convertPkrToDisplay(p.expenses, currency, exchangeRate),
  }));

  const maxVal = Math.max(
    currency === 'USD' ? 10 : 1000,
    ...conv.flatMap((c) => [c.sales, c.expenses])
  );
  const niceMax = maxVal * 1.15;

  const padL = 62;
  const padR = 16;
  const padT = 54;
  const padB = 40;
  const plotW = W - padL - padR;
  const plotH = H - padT - padB;

  // Gridlines & Y-axis labels
  const steps = 4;
  ctx.font = '9.5px Helvetica, Arial, sans-serif';
  for (let i = 0; i <= steps; i++) {
    const val = (niceMax / steps) * i;
    const y = padT + plotH - (plotH * i) / steps;
    ctx.strokeStyle = i === 0 ? '#94A3B8' : '#E2E8F0';
    ctx.lineWidth = i === 0 ? 1 : 0.7;
    ctx.beginPath();
    ctx.moveTo(padL, y);
    ctx.lineTo(padL + plotW, y);
    ctx.stroke();

    ctx.fillStyle = '#64748B';
    ctx.textAlign = 'right';
    ctx.textBaseline = 'middle';
    ctx.fillText(formatCompactTick(val, currency), padL - 8, y);
  }

  const groupW = plotW / conv.length;
  const barW = Math.max(4, Math.min(20, groupW * 0.32));
  const gap = Math.max(1.5, Math.min(4, groupW * 0.06));
  const labelEvery = conv.length > 9 ? Math.ceil(conv.length / 8) : 1;

  conv.forEach((c, i) => {
    const cx = padL + i * groupW + groupW / 2;
    const sH = Math.max(0, (c.sales / niceMax) * plotH);
    const eH = Math.max(0, (c.expenses / niceMax) * plotH);

    // Sales bar
    ctx.fillStyle = '#0F766E';
    ctx.fillRect(cx - barW - gap / 2, padT + plotH - sH, barW, sH);

    // Expenses bar
    ctx.fillStyle = '#DC2626';
    ctx.fillRect(cx + gap / 2, padT + plotH - eH, barW, eH);

    if (i % labelEvery === 0 || i === conv.length - 1) {
      ctx.fillStyle = '#475569';
      ctx.font = '8.5px Helvetica, Arial, sans-serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'top';
      ctx.fillText(c.label, cx, padT + plotH + 8);
    }
  });

  return canvas.toDataURL('image/png');
}

/**
 * 2. Pie / Donut Chart: Expense Breakdown
 */
export function renderExpenseBreakdownPiePng(
  items: NamedMetric[],
  currency: CurrencyCode,
  exchangeRate: number
): string {
  const W = 400;
  const H = 250;
  const { canvas, ctx } = setupCardCanvas(W, H);
  drawChartTitle(ctx, 'Expense Breakdown', 'Share by expense category');

  const topItems = items.slice(0, 6);
  const total = topItems.reduce((a, b) => a + b.value, 0);
  if (topItems.length === 0 || total <= 0) {
    drawEmptyState(ctx, W, H, 'No expense records in this period.');
    return canvas.toDataURL('image/png');
  }

  const cx = 102;
  const cy = 142;
  const outerR = 72;
  const innerR = 34;
  let angle = -Math.PI / 2;

  topItems.forEach((item, idx) => {
    const slice = (item.value / total) * Math.PI * 2;
    ctx.beginPath();
    ctx.moveTo(cx, cy);
    ctx.arc(cx, cy, outerR, angle, angle + slice);
    ctx.closePath();
    ctx.fillStyle = CHART_PALETTE[idx % CHART_PALETTE.length];
    ctx.fill();
    ctx.strokeStyle = '#FFFFFF';
    ctx.lineWidth = 1.5;
    ctx.stroke();
    angle += slice;
  });

  // Clean donut hole
  ctx.beginPath();
  ctx.arc(cx, cy, innerR, 0, Math.PI * 2);
  ctx.fillStyle = '#FFFFFF';
  ctx.fill();

  const totalDisp = formatRawMoney(convertPkrToDisplay(total, currency, exchangeRate), currency);
  ctx.fillStyle = '#64748B';
  ctx.font = '8px Helvetica, Arial, sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText('TOTAL', cx, cy - 8);
  ctx.fillStyle = '#0F172A';
  ctx.font = 'bold 9.5px Helvetica, Arial, sans-serif';
  ctx.fillText(totalDisp.length > 11 ? formatCompactTick(convertPkrToDisplay(total, currency, exchangeRate), currency) : totalDisp, cx, cy + 6);

  // Right Legend
  const legX = 196;
  let legY = 72;
  topItems.forEach((item, idx) => {
    const color = CHART_PALETTE[idx % CHART_PALETTE.length];
    const pct = total > 0 ? (item.value / total) * 100 : 0;
    const dispAmt = formatRawMoney(convertPkrToDisplay(item.value, currency, exchangeRate), currency);

    ctx.fillStyle = color;
    ctx.fillRect(legX, legY + 2, 10, 10);

    ctx.fillStyle = '#0F172A';
    ctx.font = 'bold 9.5px Helvetica, Arial, sans-serif';
    ctx.textAlign = 'left';
    ctx.textBaseline = 'top';
    const shortName = item.name.length > 16 ? `${item.name.slice(0, 15)}…` : item.name;
    ctx.fillText(shortName, legX + 16, legY);

    ctx.fillStyle = '#64748B';
    ctx.font = '9px Helvetica, Arial, sans-serif';
    ctx.fillText(`${dispAmt} (${pct.toFixed(1)}%)`, legX + 16, legY + 12);
    legY += 28;
  });

  return canvas.toDataURL('image/png');
}

/**
 * 3. Line Chart: Daily / Monthly Profit Trend
 */
export function renderProfitTrendLinePng(
  series: TimeSeriesPoint[],
  currency: CurrencyCode,
  exchangeRate: number
): string {
  const W = 940;
  const H = 210;
  const { canvas, ctx } = setupCardCanvas(W, H);
  drawChartTitle(ctx, 'Profit Trend', 'Net profit movement over the selected period');

  if (series.length === 0) {
    drawEmptyState(ctx, W, H, 'No trend data available for this period.');
    return canvas.toDataURL('image/png');
  }

  const conv = series.map((p) => ({
    label: p.label,
    profit: convertPkrToDisplay(p.profit, currency, exchangeRate),
  }));

  const rawMin = Math.min(0, ...conv.map((c) => c.profit));
  const rawMax = Math.max(currency === 'USD' ? 10 : 1000, ...conv.map((c) => c.profit));
  const range = Math.max(1, rawMax - rawMin);
  const niceMin = rawMin < 0 ? rawMin - range * 0.1 : 0;
  const niceMax = rawMax + range * 0.12;
  const totalSpan = Math.max(1, niceMax - niceMin);

  const padL = 68;
  const padR = 24;
  const padT = 50;
  const padB = 36;
  const plotW = W - padL - padR;
  const plotH = H - padT - padB;

  const yFor = (val: number) => padT + plotH - ((val - niceMin) / totalSpan) * plotH;

  // Grid lines
  const steps = 4;
  for (let i = 0; i <= steps; i++) {
    const val = niceMin + (totalSpan / steps) * i;
    const y = yFor(val);
    ctx.strokeStyle = '#E2E8F0';
    ctx.lineWidth = 0.7;
    ctx.beginPath();
    ctx.moveTo(padL, y);
    ctx.lineTo(padL + plotW, y);
    ctx.stroke();

    ctx.fillStyle = '#64748B';
    ctx.font = '9.5px Helvetica, Arial, sans-serif';
    ctx.textAlign = 'right';
    ctx.textBaseline = 'middle';
    ctx.fillText(formatCompactTick(val, currency), padL - 8, y);
  }

  // Zero baseline
  const zeroY = yFor(0);
  ctx.strokeStyle = '#94A3B8';
  ctx.lineWidth = 1;
  ctx.setLineDash([4, 3]);
  ctx.beginPath();
  ctx.moveTo(padL, zeroY);
  ctx.lineTo(padL + plotW, zeroY);
  ctx.stroke();
  ctx.setLineDash([]);

  const xFor = (i: number) =>
    conv.length === 1 ? padL + plotW / 2 : padL + (i / (conv.length - 1)) * plotW;

  // Soft teal gradient fill under line
  const grad = ctx.createLinearGradient(0, padT, 0, padT + plotH);
  grad.addColorStop(0, 'rgba(15, 118, 110, 0.20)');
  grad.addColorStop(1, 'rgba(15, 118, 110, 0.01)');
  ctx.beginPath();
  ctx.moveTo(xFor(0), zeroY);
  conv.forEach((c, i) => ctx.lineTo(xFor(i), yFor(c.profit)));
  ctx.lineTo(xFor(conv.length - 1), zeroY);
  ctx.closePath();
  ctx.fillStyle = grad;
  ctx.fill();

  // Profit line stroke
  ctx.strokeStyle = '#0F766E';
  ctx.lineWidth = 2.5;
  ctx.beginPath();
  conv.forEach((c, i) => {
    if (i === 0) ctx.moveTo(xFor(i), yFor(c.profit));
    else ctx.lineTo(xFor(i), yFor(c.profit));
  });
  ctx.stroke();

  // Dots & X-axis labels
  const labelEvery = conv.length > 14 ? Math.ceil(conv.length / 10) : 1;
  conv.forEach((c, i) => {
    const x = xFor(i);
    const y = yFor(c.profit);
    ctx.beginPath();
    ctx.arc(x, y, 3.8, 0, Math.PI * 2);
    ctx.fillStyle = c.profit < 0 ? '#DC2626' : '#0F766E';
    ctx.fill();
    ctx.strokeStyle = '#FFFFFF';
    ctx.lineWidth = 1.5;
    ctx.stroke();

    if (i % labelEvery === 0 || i === conv.length - 1) {
      ctx.fillStyle = '#475569';
      ctx.font = '8.5px Helvetica, Arial, sans-serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'top';
      ctx.fillText(c.label, x, padT + plotH + 8);
    }
  });

  return canvas.toDataURL('image/png');
}

import React, { useState } from 'react';
import { Banknote, Building2, Smartphone, Wallet } from 'lucide-react';
import { CurrencyCode } from '../types/finance';
import {
  convertPkrToDisplay,
  formatMoney,
  formatRawMoney,
  getCurrencySymbol,
} from '../utils/formatters';

export interface MonthlyChartPoint {
  label: string;
  income: number;
  expense: number;
  profit: number;
}

/** Smooth Catmull-Rom to Cubic Bezier SVG path generator */
function buildSmoothLinePath(pts: { x: number; y: number }[]): string {
  if (pts.length === 0) return '';
  if (pts.length === 1) return `M ${pts[0].x.toFixed(1)} ${pts[0].y.toFixed(1)}`;
  if (pts.length === 2) {
    return `M ${pts[0].x.toFixed(1)} ${pts[0].y.toFixed(1)} L ${pts[1].x.toFixed(1)} ${pts[1].y.toFixed(1)}`;
  }

  let d = `M ${pts[0].x.toFixed(1)} ${pts[0].y.toFixed(1)}`;
  const tension = 0.22;
  for (let i = 0; i < pts.length - 1; i++) {
    const p0 = pts[i === 0 ? i : i - 1];
    const p1 = pts[i];
    const p2 = pts[i + 1];
    const p3 = pts[i + 2 < pts.length ? i + 2 : i + 1];

    const cp1x = p1.x + (p2.x - p0.x) * tension;
    const cp1y = p1.y + (p2.y - p0.y) * tension;
    const cp2x = p2.x - (p3.x - p1.x) * tension;
    const cp2y = p2.y - (p3.y - p1.y) * tension;
    d += ` C ${cp1x.toFixed(1)} ${cp1y.toFixed(1)}, ${cp2x.toFixed(1)} ${cp2y.toFixed(1)}, ${p2.x.toFixed(1)} ${p2.y.toFixed(1)}`;
  }
  return d;
}

function buildSmoothAreaPath(pts: { x: number; y: number }[], baseY: number): string {
  if (pts.length === 0) return '';
  const line = buildSmoothLinePath(pts);
  const last = pts[pts.length - 1];
  const first = pts[0];
  return `${line} L ${last.x.toFixed(1)} ${baseY.toFixed(1)} L ${first.x.toFixed(1)} ${baseY.toFixed(1)} Z`;
}

export const MiniSparkline: React.FC<{
  values: number[];
  color?: string;
  height?: number;
}> = ({ values, color = '#14B8A6', height = 28 }) => {
  const safeVals = values.length >= 2 ? values : [10, 14, 12, 18, 16, 22];
  const width = 72;
  const max = Math.max(...safeVals);
  const min = Math.min(...safeVals);
  const span = Math.max(1, max - min);
  const pts = safeVals.map((v, i) => ({
    x: (i / (safeVals.length - 1)) * (width - 6) + 3,
    y: height - 4 - ((v - min) / span) * (height - 8),
  }));
  const gradId = `sp-${color.replace('#', '')}-${height}`;

  return (
    <svg width={width} height={height} viewBox={`0 0 ${width} ${height}`} className="overflow-hidden max-w-full shrink-0" aria-hidden="true">
      <defs>
        <linearGradient id={gradId} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stopColor={color} stopOpacity="0.28" />
          <stop offset="100%" stopColor={color} stopOpacity="0" />
        </linearGradient>
      </defs>
      <path d={buildSmoothAreaPath(pts, height - 1)} fill={`url(#${gradId})`} />
      <path
        d={buildSmoothLinePath(pts)}
        fill="none"
        stroke={color}
        strokeWidth="2"
        strokeLinecap="round"
      />
      <circle cx={pts[pts.length - 1].x} cy={pts[pts.length - 1].y} r="2.6" fill={color} />
    </svg>
  );
};

interface MultiLineChartProps {
  data: MonthlyChartPoint[];
  currency: CurrencyCode;
  exchangeRate?: number;
  showIncome?: boolean;
  showExpense?: boolean;
  showProfit?: boolean;
  height?: number;
  profitColor?: string;
}

export const MultiLineComparisonChart: React.FC<MultiLineChartProps> = ({
  data,
  currency,
  exchangeRate,
  showIncome = true,
  showExpense = true,
  showProfit = true,
  height = 250,
  profitColor = '#F59E0B',
}) => {
  const [hoverIdx, setHoverIdx] = useState<number | null>(null);
  const width = 640;
  const padLeft = currency === 'USD' ? 62 : 68;
  const padRight = 22;
  const padTop = 20;
  const padBottom = 32;
  const plotW = width - padLeft - padRight;
  const plotH = height - padTop - padBottom;

  const displayData = data.map((d) => ({
    label: d.label,
    income: convertPkrToDisplay(d.income, currency, exchangeRate),
    expense: convertPkrToDisplay(d.expense, currency, exchangeRate),
    profit: convertPkrToDisplay(d.profit, currency, exchangeRate),
  }));

  const allValues = displayData.flatMap((d) => [
    showIncome ? d.income : 0,
    showExpense ? d.expense : 0,
    showProfit ? d.profit : 0,
  ]);
  const minFloor = currency === 'USD' ? 10 : 1000;
  const maxRaw = Math.max(minFloor, ...allValues);
  const minRaw = Math.min(0, ...allValues);
  const span = Math.max(minFloor, maxRaw - minRaw);
  const yTicks = [0, 0.25, 0.5, 0.75, 1].map((t) => minRaw + span * t);

  const getX = (idx: number) =>
    displayData.length <= 1 ? padLeft + plotW / 2 : padLeft + (idx / (displayData.length - 1)) * plotW;

  const getY = (val: number) => padTop + plotH - ((val - minRaw) / span) * plotH;
  const baseY = getY(Math.max(0, minRaw));

  const formatTick = (tick: number) => {
    const abs = Math.abs(tick);
    const sign = tick < 0 ? '-' : '';
    const sym = getCurrencySymbol(currency);
    const sep = currency === 'Rs' ? ' ' : '';
    if (abs >= 1000000) return `${sign}${sym}${sep}${(abs / 1000000).toFixed(1)}M`;
    if (abs >= 1000) return `${sign}${sym}${sep}${(abs / 1000).toFixed(abs % 1000 === 0 ? 0 : 1)}k`;
    return `${sign}${sym}${sep}${Math.round(abs)}`;
  };

  if (displayData.length === 0) {
    return (
      <div className="flex flex-col items-center justify-center text-[13px] text-[#64748B]" style={{ height }}>
        <p className="font-medium text-[#0F172A]">No chart data yet</p>
        <p className="text-[12px] text-[#94A3B8] mt-1">Record cash sales or expenses to view trends.</p>
      </div>
    );
  }

  const incomePts = displayData.map((d, i) => ({ x: getX(i), y: getY(d.income) }));
  const expensePts = displayData.map((d, i) => ({ x: getX(i), y: getY(d.expense) }));
  const profitPts = displayData.map((d, i) => ({ x: getX(i), y: getY(d.profit) }));

  return (
    <div className="relative w-full min-w-0 overflow-hidden">
      <svg
        viewBox={`0 0 ${width} ${height}`}
        className="w-full h-auto block overflow-hidden select-none"
        style={{ maxHeight: height }}
        role="img"
        aria-label="Income, Expense, and Profit smooth area chart"
      >
        <defs>
          <linearGradient id="bkGradIncome" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor="#14B8A6" stopOpacity="0.28" />
            <stop offset="100%" stopColor="#14B8A6" stopOpacity="0.01" />
          </linearGradient>
          <linearGradient id="bkGradExpense" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor="#DC2626" stopOpacity="0.20" />
            <stop offset="100%" stopColor="#DC2626" stopOpacity="0.01" />
          </linearGradient>
          <linearGradient id="bkGradProfit" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor={profitColor} stopOpacity="0.26" />
            <stop offset="100%" stopColor={profitColor} stopOpacity="0.02" />
          </linearGradient>
        </defs>

        {yTicks.map((tick, idx) => {
          const y = getY(tick);
          return (
            <g key={idx}>
              <line
                x1={padLeft}
                x2={width - padRight}
                y1={y}
                y2={y}
                stroke={idx === 0 ? '#E2E8F0' : '#F1F5F9'}
                strokeDasharray={idx === 0 ? undefined : '4 4'}
                strokeWidth="1"
              />
              <text
                x={padLeft - 10}
                y={y + 4}
                textAnchor="end"
                className="fill-[#94A3B8] text-[11px] font-medium tabular-nums"
              >
                {formatTick(tick)}
              </text>
            </g>
          );
        })}

        {data.map((d, i) => (
          <text
            key={d.label}
            x={getX(i)}
            y={height - 6}
            textAnchor="middle"
            className={`text-[11px] transition-colors ${
              hoverIdx === i ? 'fill-[#0F172A] font-semibold' : 'fill-[#94A3B8] font-medium'
            }`}
          >
            {d.label}
          </text>
        ))}

        {showIncome && (
          <>
            <path d={buildSmoothAreaPath(incomePts, baseY)} fill="url(#bkGradIncome)" />
            <path d={buildSmoothLinePath(incomePts)} fill="none" stroke="#14B8A6" strokeWidth="2.8" strokeLinecap="round" />
          </>
        )}

        {showExpense && (
          <>
            <path d={buildSmoothAreaPath(expensePts, baseY)} fill="url(#bkGradExpense)" />
            <path d={buildSmoothLinePath(expensePts)} fill="none" stroke="#DC2626" strokeWidth="2.5" strokeLinecap="round" />
          </>
        )}

        {showProfit && (
          <>
            <path d={buildSmoothAreaPath(profitPts, baseY)} fill="url(#bkGradProfit)" />
            <path d={buildSmoothLinePath(profitPts)} fill="none" stroke={profitColor} strokeWidth="2.6" strokeLinecap="round" />
          </>
        )}

        {hoverIdx !== null && data[hoverIdx] && (
          <g>
            <line
              x1={getX(hoverIdx)}
              x2={getX(hoverIdx)}
              y1={padTop}
              y2={padTop + plotH}
              stroke="#CBD5E1"
              strokeDasharray="4 4"
              strokeWidth="1.2"
            />
            {showIncome && <circle cx={incomePts[hoverIdx].x} cy={incomePts[hoverIdx].y} r="5" fill="#14B8A6" stroke="#fff" strokeWidth="2.2" />}
            {showExpense && <circle cx={expensePts[hoverIdx].x} cy={expensePts[hoverIdx].y} r="5" fill="#DC2626" stroke="#fff" strokeWidth="2.2" />}
            {showProfit && <circle cx={profitPts[hoverIdx].x} cy={profitPts[hoverIdx].y} r="5" fill={profitColor} stroke="#fff" strokeWidth="2.2" />}
          </g>
        )}

        {data.map((d, i) => {
          const step = data.length <= 1 ? plotW : plotW / (data.length - 1);
          const x = data.length <= 1 ? padLeft : Math.max(padLeft, getX(i) - step / 2);
          const w = data.length <= 1 ? plotW : step;
          return (
            <rect
              key={`hit-${d.label}`}
              x={x}
              y={padTop}
              width={w}
              height={plotH + 22}
              fill="transparent"
              className="cursor-pointer"
              onMouseEnter={() => setHoverIdx(i)}
              onMouseLeave={() => setHoverIdx(null)}
            />
          );
        })}
      </svg>

      {hoverIdx !== null && displayData[hoverIdx] && (
        <div
          className="pointer-events-none absolute top-3 z-20 rounded-xl border border-slate-200/80 bg-white/95 backdrop-blur-sm px-3 py-2 shadow-xl text-[11.5px] sm:text-[12px] min-w-[140px] max-w-[calc(100%-16px)]"
          style={{
            left: `${Math.min(58, Math.max(4, (hoverIdx / Math.max(1, displayData.length - 1)) * 56))}%`,
          }}
        >
          <div className="font-display font-bold text-[#0F172A] mb-1.5">{displayData[hoverIdx].label}</div>
          <div className="space-y-1">
            {showIncome && (
              <div className="flex items-center justify-between gap-4 tabular-nums">
                <span className="flex items-center gap-1.5 text-[#64748B]">
                  <span className="w-2 h-2 rounded-full bg-[#14B8A6]" /> Income
                </span>
                <span className="font-semibold text-[#0F172A]">{formatRawMoney(displayData[hoverIdx].income, currency)}</span>
              </div>
            )}
            {showExpense && (
              <div className="flex items-center justify-between gap-4 tabular-nums">
                <span className="flex items-center gap-1.5 text-[#64748B]">
                  <span className="w-2 h-2 rounded-full bg-[#DC2626]" /> Expense
                </span>
                <span className="font-semibold text-[#0F172A]">{formatRawMoney(displayData[hoverIdx].expense, currency)}</span>
              </div>
            )}
            {showProfit && (
              <div className="flex items-center justify-between gap-4 tabular-nums pt-0.5 border-t border-slate-100">
                <span className="flex items-center gap-1.5 text-[#64748B]">
                  <span className="w-2 h-2 rounded-full" style={{ backgroundColor: profitColor }} /> Profit
                </span>
                <span className="font-bold text-[#0F766E]">{formatRawMoney(displayData[hoverIdx].profit, currency)}</span>
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
};

export interface BarDatum {
  label: string;
  value: number;
  color: string;
}

interface CategoryBarChartProps {
  items: BarDatum[];
  currency: CurrencyCode;
  exchangeRate?: number;
  height?: number;
  showChannelIcons?: boolean;
  onSelect?: (label: string) => void;
}

const renderChannelIcon = (label: string) => {
  const key = label.toLowerCase();
  if (key.includes('cash') && !key.includes('jazz')) {
    return (
      <span className="inline-flex items-center justify-center w-6 h-6 rounded-md bg-teal-50 text-[#0F766E]">
        <Banknote className="w-3.5 h-3.5" />
      </span>
    );
  }
  if (key.includes('jazz')) {
    return (
      <span className="inline-flex items-center justify-center w-6 h-6 rounded-full bg-red-50 text-[#DC2626] font-bold text-[11px]">
        J
      </span>
    );
  }
  if (key.includes('easy')) {
    return (
      <span className="inline-flex items-center justify-center w-6 h-6 rounded-full bg-emerald-50 text-[#16A34A]">
        <Smartphone className="w-3.5 h-3.5" />
      </span>
    );
  }
  if (key.includes('bank')) {
    return (
      <span className="inline-flex items-center justify-center w-6 h-6 rounded-md bg-slate-100 text-[#0F172A]">
        <Building2 className="w-3.5 h-3.5" />
      </span>
    );
  }
  return (
    <span className="inline-flex items-center justify-center w-6 h-6 rounded-md bg-amber-50 text-[#B45309]">
      <Wallet className="w-3.5 h-3.5" />
    </span>
  );
};

export const CategoryBarChart: React.FC<CategoryBarChartProps> = ({
  items,
  currency,
  exchangeRate,
  height = 230,
  showChannelIcons = false,
  onSelect,
}) => {
  const [hovered, setHovered] = useState<string | null>(null);

  if (items.length === 0) {
    return (
      <div className="flex items-center justify-center text-[12.5px] text-[#94A3B8]" style={{ height }}>
        No data recorded yet.
      </div>
    );
  }

  const maxVal = Math.max(1000, ...items.map((i) => i.value));
  const yMax = Math.ceil(maxVal / 1000) * 1000;
  const barAreaH = showChannelIcons ? height - 62 : height - 44;

  return (
    <div className="w-full min-w-0 overflow-hidden" style={{ minHeight: height }}>
      <div className="relative flex items-end justify-around gap-1.5 sm:gap-3 px-1 sm:px-2 pt-7" style={{ height: barAreaH + 28 }}>
        {/* Light dashed horizontal backdrop lines */}
        <div className="pointer-events-none absolute inset-x-0 top-7 bottom-0 flex flex-col justify-between">
          {[0, 1, 2, 3].map((idx) => (
            <div
              key={idx}
              className={`w-full ${idx === 3 ? 'border-b border-slate-200' : 'border-b border-dashed border-slate-100'}`}
            />
          ))}
        </div>

        {items.map((item) => {
          const pct = item.value > 0 ? Math.max(6, (item.value / yMax) * 100) : 2;
          const isH = hovered === item.label;
          return (
            <div
              key={item.label}
              onMouseEnter={() => setHovered(item.label)}
              onMouseLeave={() => setHovered(null)}
              onClick={() => onSelect?.(item.label)}
              className={`relative z-10 flex-1 min-w-0 max-w-[78px] h-full flex flex-col items-center justify-end group ${
                onSelect ? 'cursor-pointer' : ''
              }`}
            >
              <span
                className={`mb-1.5 text-[9.5px] sm:text-[11px] font-semibold tabular-nums max-w-full truncate transition-colors ${
                  isH ? 'text-[#0F172A]' : 'text-[#64748B]'
                }`}
                title={formatMoney(item.value, currency, exchangeRate)}
              >
                {formatMoney(item.value, currency, exchangeRate)}
              </span>
              <div
                className="w-full rounded-t-lg transition-all duration-200"
                style={{
                  height: `${pct}%`,
                  background: `linear-gradient(180deg, ${item.color} 0%, ${item.color}CC 100%)`,
                  opacity: hovered && !isH ? 0.65 : 1,
                  transform: isH ? 'translateY(-2px)' : undefined,
                  boxShadow: isH ? `0 8px 18px -6px ${item.color}88` : undefined,
                }}
              />
            </div>
          );
        })}
      </div>

      {/* Labels row below baseline */}
      <div className="flex items-center justify-around gap-1.5 sm:gap-3 px-1 sm:px-2 pt-3">
        {items.map((item) => (
          <div key={`lbl-${item.label}`} className="flex-1 max-w-[96px] flex items-center justify-center gap-1 min-w-0">
            {showChannelIcons && <span className="shrink-0">{renderChannelIcon(item.label)}</span>}
            <span className="text-[10.5px] sm:text-[11.5px] font-medium text-[#475569] truncate">
              {item.label === 'Bank Transfer' ? 'Bank' : item.label}
            </span>
          </div>
        ))}
      </div>
    </div>
  );
};

interface DonutProps {
  items: BarDatum[];
  currency: CurrencyCode;
  exchangeRate?: number;
  centerLabel?: string;
}

export const ExpenseDonutChart: React.FC<DonutProps> = ({
  items,
  currency,
  exchangeRate,
  centerLabel = 'Total Expenses',
}) => {
  const [hovered, setHovered] = useState<string | null>(null);
  const total = items.reduce((s, i) => s + i.value, 0);

  if (total <= 0) {
    return (
      <div className="h-[220px] flex flex-col items-center justify-center text-[12.5px] text-[#94A3B8]">
        <p className="font-medium text-[#0F172A]">No expenses in this period</p>
        <p className="text-[12px] mt-1">Add expenses to view category percentages.</p>
      </div>
    );
  }

  const radius = 66;
  const strokeW = 28;
  const circumference = 2 * Math.PI * radius;
  let offsetAcc = 0;
  const activeItem = items.find((i) => i.label === hovered);

  return (
    <div className="flex flex-col xl:flex-row items-center gap-4 xl:gap-5 min-w-0">
      <div className="relative shrink-0 max-w-full">
        <svg width="176" height="176" viewBox="0 0 188 188" className="max-w-full h-auto" role="img" aria-label="Expense breakdown donut chart">
          <circle cx="94" cy="94" r={radius} fill="none" stroke="#F1F5F9" strokeWidth={strokeW} />
          {items.map((item) => {
            const pct = item.value / total;
            const dash = Math.max(0, pct * circumference - 2);
            const currentOffset = offsetAcc;
            offsetAcc += pct * circumference;
            return (
              <circle
                key={item.label}
                cx="94"
                cy="94"
                r={radius}
                fill="none"
                stroke={item.color}
                strokeWidth={hovered === item.label ? strokeW + 5 : strokeW}
                strokeDasharray={`${dash} ${circumference - dash}`}
                strokeDashoffset={-currentOffset}
                transform="rotate(-90 94 94)"
                opacity={hovered && hovered !== item.label ? 0.48 : 1}
                className="transition-all duration-150 cursor-pointer"
                onMouseEnter={() => setHovered(item.label)}
                onMouseLeave={() => setHovered(null)}
              />
            );
          })}
        </svg>
        <div className="pointer-events-none absolute inset-0 flex flex-col items-center justify-center text-center px-5">
          <span className="font-display text-[15px] sm:text-[16px] font-bold text-[#0F172A] tabular-nums leading-tight break-words max-w-[104px]">
            {activeItem ? `${Math.round((activeItem.value / total) * 100)}%` : formatMoney(total, currency, exchangeRate)}
          </span>
          <span className="text-[10.5px] font-medium text-[#64748B] truncate max-w-[96px] mt-0.5">
            {activeItem ? activeItem.label : centerLabel}
          </span>
        </div>
      </div>

      <div className="flex-1 w-full min-w-0 space-y-2 text-[12px] sm:text-[12.5px]">
        {items.map((item) => {
          const pct = Math.round((item.value / total) * 100);
          const isH = hovered === item.label;
          return (
            <div
              key={item.label}
              onMouseEnter={() => setHovered(item.label)}
              onMouseLeave={() => setHovered(null)}
              className={`flex items-center justify-between gap-2 rounded-xl px-2 py-1.5 min-w-0 transition-colors cursor-default ${
                isH ? 'bg-slate-50' : ''
              }`}
            >
              <div className="flex items-center gap-2 min-w-0 flex-1">
                <span
                  className="w-2.5 h-2.5 rounded-full shrink-0"
                  style={{ backgroundColor: item.color }}
                />
                <span className="text-[#0F172A] font-medium truncate">{item.label}</span>
              </div>
              <div className="flex items-center gap-2 tabular-nums shrink-0">
                <span className="text-[#0F172A] font-semibold whitespace-nowrap">{formatMoney(item.value, currency, exchangeRate)}</span>
                <span className="text-[11px] font-bold text-[#14B8A6] w-8 text-right">{pct}%</span>
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
};

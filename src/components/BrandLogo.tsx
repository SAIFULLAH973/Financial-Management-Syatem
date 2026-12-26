import React, { useEffect, useState } from 'react';
import {
  DEFAULT_BRAND_LOGO_FALLBACK,
  DEFAULT_BRAND_LOGO_URL,
} from '../services/cloudinaryService';

interface BrandLogoProps {
  businessName?: string;
  logoDataUrl?: string;
  compact?: boolean;
  tone?: 'dark' | 'light';
  subtitle?: string;
}

export const BrandLogo: React.FC<BrandLogoProps> = ({
  businessName = 'BrandKrafte',
  logoDataUrl,
  compact = false,
  tone = 'dark',
  subtitle,
}) => {
  const size = compact ? 30 : 38;
  const isLight = tone === 'light';
  const [fallbackStep, setFallbackStep] = useState<0 | 1 | 2>(0);

  const primarySrc = (logoDataUrl || '').trim() || DEFAULT_BRAND_LOGO_URL;

  useEffect(() => {
    setFallbackStep(0);
  }, [primarySrc]);

  const activeSrc =
    fallbackStep === 0
      ? primarySrc
      : fallbackStep === 1 && primarySrc !== DEFAULT_BRAND_LOGO_FALLBACK
      ? DEFAULT_BRAND_LOGO_FALLBACK
      : null;

  return (
    <div className="flex items-center gap-2.5 sm:gap-3 select-none min-w-0 max-w-full">
      {activeSrc ? (
        <img
          src={activeSrc}
          alt={businessName || 'BrandKrafte'}
          onError={() =>
            setFallbackStep((prev) =>
              prev === 0 && primarySrc !== DEFAULT_BRAND_LOGO_FALLBACK ? 1 : 2
            )
          }
          style={{ width: size, height: size }}
          className="rounded-xl object-contain p-0.5 border border-slate-200/70 shrink-0 shadow-sm bg-white"
        />
      ) : (
        <svg
          width={size}
          height={size}
          viewBox="0 0 40 40"
          fill="none"
          xmlns="http://www.w3.org/2000/svg"
          aria-hidden="true"
          className="shrink-0"
        >
          <defs>
            <linearGradient id={`bkLogoGrad-${tone}`} x1="0" y1="0" x2="40" y2="40" gradientUnits="userSpaceOnUse">
              <stop offset="0%" stopColor="#14B8A6" />
              <stop offset="100%" stopColor="#0F766E" />
            </linearGradient>
          </defs>
          <rect
            width="40"
            height="40"
            rx="11"
            fill={isLight ? 'rgba(20,184,166,0.16)' : `url(#bkLogoGrad-${tone})`}
          />
          <path
            d="M11 9.5C11 8.67157 11.6716 8 12.5 8H22.2C26.4 8 29 10.3 29 13.7C29 15.9 27.7 17.6 25.6 18.5C28.4 19.3 30 21.4 30 24.3C30 28.4 26.8 31 22 31H12.5C11.6716 31 11 30.3284 11 29.5V9.5Z"
            fill={isLight ? '#14B8A6' : '#FFFFFF'}
          />
          <path
            d="M15.8 12.6H21.4C23.4 12.6 24.5 13.5 24.5 14.9C24.5 16.3 23.4 17.2 21.4 17.2H15.8V12.6Z"
            fill={isLight ? '#0F172A' : '#0F766E'}
          />
          <path
            d="M15.8 21.2H21.9C24.1 21.2 25.3 22.3 25.3 24C25.3 25.7 24.1 26.8 21.9 26.8H15.8V21.2Z"
            fill={isLight ? '#0F172A' : '#0F766E'}
          />
        </svg>
      )}
      <div className="min-w-0 leading-tight">
        <span
          className={`block font-display font-bold tracking-tight truncate ${
            compact ? 'text-[15px]' : 'text-[18px]'
          } ${isLight ? 'text-white' : 'text-[#0F172A]'}`}
        >
          {businessName}
        </span>
        {subtitle && (
          <span
            className={`block text-[9.5px] font-semibold tracking-[0.18em] uppercase truncate mt-0.5 ${
              isLight ? 'text-teal-300/80' : 'text-[#64748B]'
            }`}
          >
            {subtitle}
          </span>
        )}
      </div>
    </div>
  );
};

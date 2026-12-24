import React from 'react';
import { RefreshCw, X } from 'lucide-react';
import { useRegisterSW } from 'virtual:pwa-register/react';

export const PWAUpdatePrompt: React.FC = () => {
  const {
    needRefresh: [needRefresh, setNeedRefresh],
    updateServiceWorker,
  } = useRegisterSW({
    onRegisteredSW(_swUrl, registration) {
      if (registration) {
        // Check gently for deployed updates while online without forcing reloads
        const interval = setInterval(() => {
          if (typeof navigator !== 'undefined' && navigator.onLine) {
            void registration.update();
          }
        }, 60 * 60 * 1000);
        return () => clearInterval(interval);
      }
      return undefined;
    },
  });

  if (!needRefresh) return null;

  return (
    <div className="fixed bottom-5 left-1/2 -translate-x-1/2 z-[90] flex items-center gap-2 rounded-full bg-[#0F172A] text-white pl-4 pr-2 py-2 shadow-[0_14px_30px_-8px_rgba(15,23,42,0.45)] border border-teal-400/35 max-w-[92vw]">
      <button
        type="button"
        onClick={() => updateServiceWorker(true)}
        className="inline-flex items-center gap-2 text-[12.5px] font-semibold text-white hover:text-teal-300 transition-colors cursor-pointer whitespace-nowrap"
      >
        <RefreshCw className="w-3.5 h-3.5 text-[#14B8A6]" />
        <span>New update available, tap to refresh</span>
      </button>
      <button
        type="button"
        onClick={() => setNeedRefresh(false)}
        aria-label="Dismiss update notification"
        className="rounded-full p-1 text-slate-400 hover:bg-white/10 hover:text-white cursor-pointer"
      >
        <X className="w-3.5 h-3.5" />
      </button>
    </div>
  );
};

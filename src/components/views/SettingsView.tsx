import React, { useEffect, useState } from 'react';
import {
  Save,
  LogOut,
  ShieldCheck,
  Building2,
  Wallet,
  CreditCard,
  Check,
  RefreshCw,
} from 'lucide-react';
import {
  ALL_PAYMENT_METHODS,
  CurrencyCode,
  ExchangeRateSource,
  PaymentMethod,
  WorkspaceSettings,
} from '../../types/finance';
import {
  convertDisplayToPkr,
  DEFAULT_EXCHANGE_RATE,
  fetchLiveUsdToPkrRate,
  formatExchangeRateLabel,
  formatInputFromPkr,
  formatRateUpdatedAt,
  getCurrencySymbol,
  hashPin,
  normalizeExchangeRate,
} from '../../utils/formatters';
import { ProofUpload } from '../ProofUpload';
import { DEFAULT_BRAND_LOGO_URL } from '../../services/cloudinaryService';
import { clearFormDraft, loadFormDraft, saveFormDraft } from '../../services/offlineDb';
import { useReportUnsavedChanges } from '../../hooks/useUnsavedChanges';

interface SettingsViewProps {
  workspace: WorkspaceSettings;
  userEmail?: string | null;
  onCurrencyChange?: (currency: CurrencyCode) => Promise<void> | void;
  onExchangeRateChange?: (payload: {
    exchangeRate: number;
    exchangeRateUpdatedAt: string;
    exchangeRateSource: ExchangeRateSource;
  }) => Promise<void> | void;
  onSaveSettings: (
    patch: Partial<Omit<WorkspaceSettings, 'ownerId' | 'createdAt' | 'updatedAt'>>
  ) => Promise<void>;
  onSignOut: () => Promise<void>;
}

export const SettingsView: React.FC<SettingsViewProps> = ({
  workspace,
  onCurrencyChange,
  onExchangeRateChange,
  onSaveSettings,
  onSignOut,
}) => {
  const activeRate = normalizeExchangeRate(workspace.exchangeRate ?? DEFAULT_EXCHANGE_RATE);

  const [businessName, setBusinessName] = useState(workspace.businessName || 'BrandKrafte');
  const [currency, setCurrency] = useState<CurrencyCode>(workspace.currency || 'Rs');
  const [rateInput, setRateInput] = useState<string>(String(activeRate));
  const [rateSource, setRateSource] = useState<ExchangeRateSource>(
    workspace.exchangeRateSource || 'Manual'
  );
  const [rateUpdatedAt, setRateUpdatedAt] = useState<string | undefined>(
    workspace.exchangeRateUpdatedAt
  );
  const [fetchingRate, setFetchingRate] = useState(false);
  const [rateNotice, setRateNotice] = useState<{ text: string; ok: boolean } | null>(null);

  const [logoDataUrl, setLogoDataUrl] = useState<string | undefined>(workspace.logoDataUrl);
  const [enabledMethods, setEnabledMethods] = useState<PaymentMethod[]>(
    workspace.enabledPaymentMethods?.length
      ? workspace.enabledPaymentMethods
      : ['Cash', 'JazzCash', 'EasyPaisa', 'Bank Transfer']
  );

  // Opening balances are edited in the active display currency and saved in PKR base
  const [openingCash, setOpeningCash] = useState(() =>
    formatInputFromPkr(workspace.openingCash ?? 0, workspace.currency || 'Rs', activeRate)
  );
  const [openingBank, setOpeningBank] = useState(() =>
    formatInputFromPkr(workspace.openingBank ?? 0, workspace.currency || 'Rs', activeRate)
  );
  const [openingWallets, setOpeningWallets] = useState(() =>
    formatInputFromPkr(workspace.openingWallets ?? 0, workspace.currency || 'Rs', activeRate)
  );
  const [openingDirty, setOpeningDirty] = useState(false);

  const [saving, setSaving] = useState(false);
  const [saveMessage, setSaveMessage] = useState<{ text: string; ok: boolean } | null>(null);

  // Security / Workspace Lock PIN / Password
  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [pwMessage, setPwMessage] = useState<string | null>(null);
  const [pwSaving, setPwSaving] = useState(false);
  const [draftLoaded, setDraftLoaded] = useState(false);

  const isDirty = Boolean(
    businessName !== (workspace.businessName || 'BrandKrafte') ||
      logoDataUrl !== workspace.logoDataUrl ||
      openingDirty ||
      Number(rateInput) !== activeRate ||
      newPassword.length > 0 ||
      confirmPassword.length > 0
  );
  useReportUnsavedChanges('settings-form', isDirty);

  useEffect(() => {
    setCurrency(workspace.currency || 'Rs');
  }, [workspace.currency]);

  useEffect(() => {
    setLogoDataUrl(workspace.logoDataUrl || undefined);
  }, [workspace.logoDataUrl]);

  useEffect(() => {
    setRateInput(String(activeRate));
    if (workspace.exchangeRateSource) {
      setRateSource(workspace.exchangeRateSource);
    }
    if (workspace.exchangeRateUpdatedAt) {
      setRateUpdatedAt(workspace.exchangeRateUpdatedAt);
    }
  }, [activeRate, workspace.exchangeRateSource, workspace.exchangeRateUpdatedAt]);

  // Keep Opening Balance fields aligned with active currency/rate whenever not mid-edit
  useEffect(() => {
    if (openingDirty) return;
    setOpeningCash(formatInputFromPkr(workspace.openingCash ?? 0, currency, activeRate));
    setOpeningBank(formatInputFromPkr(workspace.openingBank ?? 0, currency, activeRate));
    setOpeningWallets(formatInputFromPkr(workspace.openingWallets ?? 0, currency, activeRate));
  }, [currency, activeRate, workspace.openingCash, workspace.openingBank, workspace.openingWallets, openingDirty]);

  useEffect(() => {
    void loadFormDraft<{
      businessName?: string;
      logoDataUrl?: string;
    }>('settings-form').then((d) => {
      if (d) {
        if (d.businessName) setBusinessName(d.businessName);
        if (d.logoDataUrl) setLogoDataUrl(d.logoDataUrl);
      }
      setDraftLoaded(true);
    });
  }, []);

  useEffect(() => {
    if (!draftLoaded) return;
    if (businessName !== (workspace.businessName || 'BrandKrafte') || logoDataUrl !== workspace.logoDataUrl) {
      void saveFormDraft('settings-form', {
        businessName,
        logoDataUrl,
      });
    } else {
      void clearFormDraft('settings-form');
    }
  }, [draftLoaded, businessName, logoDataUrl, workspace.businessName, workspace.logoDataUrl]);

  const toggleMethod = (m: PaymentMethod) => {
    setEnabledMethods((prev) => {
      if (prev.includes(m)) {
        if (prev.length === 1) return prev;
        return prev.filter((item) => item !== m);
      }
      return [...prev, m];
    });
  };

  const handleAutoUpdateRate = async () => {
    if (fetchingRate) return;
    setRateNotice(null);
    setFetchingRate(true);
    try {
      const liveRate = await fetchLiveUsdToPkrRate();
      const nowIso = new Date().toISOString();
      setRateInput(String(liveRate));
      setRateSource('Auto');
      setRateUpdatedAt(nowIso);
      await onExchangeRateChange?.({
        exchangeRate: liveRate,
        exchangeRateUpdatedAt: nowIso,
        exchangeRateSource: 'Auto',
      });
      setRateNotice({
        text: `Rate updated: ${formatExchangeRateLabel(liveRate)}`,
        ok: true,
      });
    } catch {
      setRateNotice({
        text: 'Could not fetch live rate, please check internet or enter manually',
        ok: false,
      });
    } finally {
      setFetchingRate(false);
    }
  };

  const handleManualRateBlurOrApply = async () => {
    const parsed = Number(rateInput);
    if (!Number.isFinite(parsed) || parsed < 1 || parsed > 100000) {
      setRateNotice({
        text: 'Enter a valid rate between 1 and 100,000 PKR per USD.',
        ok: false,
      });
      return;
    }
    const cleanRate = Number(parsed.toFixed(2));
    const nowIso = new Date().toISOString();
    setRateInput(String(cleanRate));
    setRateSource('Manual');
    setRateUpdatedAt(nowIso);
    await onExchangeRateChange?.({
      exchangeRate: cleanRate,
      exchangeRateUpdatedAt: nowIso,
      exchangeRateSource: 'Manual',
    });
    setRateNotice({
      text: `Manual rate saved: ${formatExchangeRateLabel(cleanRate)}`,
      ok: true,
    });
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaveMessage(null);
    setSaving(true);
    try {
      const parsedRate = Number(rateInput);
      const validRate =
        Number.isFinite(parsedRate) && parsedRate >= 1 && parsedRate <= 100000
          ? Number(parsedRate.toFixed(2))
          : activeRate;
      const rateChanged = Math.abs(validRate - activeRate) > 0.0001;
      const nextRateSource: ExchangeRateSource = rateChanged ? 'Manual' : rateSource;
      const nextRateUpdatedAt = rateChanged ? new Date().toISOString() : rateUpdatedAt;

      const patch: Partial<Omit<WorkspaceSettings, 'ownerId' | 'createdAt' | 'updatedAt'>> = {
        businessName: businessName.trim() || 'BrandKrafte',
        currency,
        exchangeRate: validRate,
        exchangeRateSource: nextRateSource,
        enabledPaymentMethods: enabledMethods,
        openingCash: Math.max(0, convertDisplayToPkr(Number(openingCash) || 0, currency, validRate)),
        openingBank: Math.max(0, convertDisplayToPkr(Number(openingBank) || 0, currency, validRate)),
        openingWallets: Math.max(0, convertDisplayToPkr(Number(openingWallets) || 0, currency, validRate)),
      };
      if (nextRateUpdatedAt) {
        patch.exchangeRateUpdatedAt = nextRateUpdatedAt;
      }
      if (logoDataUrl) patch.logoDataUrl = logoDataUrl;
      await onSaveSettings(patch);
      setRateSource(nextRateSource);
      setRateUpdatedAt(nextRateUpdatedAt);
      setOpeningDirty(false);
      await clearFormDraft('settings-form');
      setSaveMessage({ text: 'Settings saved successfully.', ok: true });
    } catch {
      setSaveMessage({
        text: 'Could not save settings. Please check your connection and try again.',
        ok: false,
      });
    } finally {
      setSaving(false);
    }
  };

  const handleUpdatePassword = async (e: React.FormEvent) => {
    e.preventDefault();
    setPwMessage(null);
    if (newPassword.length < 4) {
      setPwMessage('Password must be at least 4 characters.');
      return;
    }
    if (newPassword !== confirmPassword) {
      setPwMessage('Passwords do not match.');
      return;
    }
    setPwSaving(true);
    try {
      const hashed = await hashPin(newPassword);
      await onSaveSettings({ securityPinHash: hashed });
      setNewPassword('');
      setConfirmPassword('');
      setPwMessage('Password updated successfully.');
    } catch {
      setPwMessage('Could not update password. Please check your connection and try again.');
    } finally {
      setPwSaving(false);
    }
  };

  return (
    <div className="space-y-5 max-w-4xl">
      <div>
        <h2 className="font-display text-[19px] font-bold text-[#0F172A] tracking-tight">
          Account Settings
        </h2>
        <p className="text-[13px] text-[#64748B] mt-0.5">
          Manage business name, logo, active payment methods, currency & live exchange rate, opening balances, and password security.
        </p>
      </div>

      {/* Business Profile & Payment Configuration */}
      <form onSubmit={handleSave} className="bk-card p-5 sm:p-6 space-y-6">
        <div className="flex items-center gap-3 pb-4 border-b border-slate-100">
          <div className="w-10 h-10 rounded-xl bg-teal-50 border border-teal-100 flex items-center justify-center shrink-0">
            <Building2 className="w-5 h-5 text-[#0F766E]" />
          </div>
          <div>
            <h3 className="font-display text-[15px] font-bold text-[#0F172A]">
              Business Identity
            </h3>
            <p className="text-[12px] text-[#64748B]">
              Customize your business display name and logo.
            </p>
          </div>
        </div>

        <div className="grid grid-cols-1 gap-4">
          <div>
            <label className="block text-[12px] font-semibold text-[#0F172A] mb-1.5">
              Business Name
            </label>
            <input
              required
              value={businessName}
              onChange={(e) => setBusinessName(e.target.value)}
              placeholder="e.g. BrandKrafte"
              className="bk-input"
            />
          </div>
        </div>

        <div className="space-y-2">
          <ProofUpload
            label="Business Logo"
            folder="logos"
            value={logoDataUrl}
            showOpenLink={false}
            onChange={(nextUrl) => {
              setLogoDataUrl(nextUrl);
              void onSaveSettings({ logoDataUrl: nextUrl ?? '' })
                .then(() => {
                  setSaveMessage({
                    text: nextUrl
                      ? 'Business logo uploaded to Cloudinary and saved across the app.'
                      : 'Business logo removed.',
                    ok: true,
                  });
                })
                .catch((err) => {
                  setSaveMessage({
                    text: err instanceof Error ? err.message : 'Could not save logo URL.',
                    ok: false,
                  });
                });
            }}
          />
          {!logoDataUrl && (
            <button
              type="button"
              onClick={() => {
                setLogoDataUrl(DEFAULT_BRAND_LOGO_URL);
                void onSaveSettings({ logoDataUrl: DEFAULT_BRAND_LOGO_URL })
                  .then(() => {
                    setSaveMessage({
                      text: 'Default BrandKrafte BK logo restored and saved.',
                      ok: true,
                    });
                  })
                  .catch((err) => {
                    setSaveMessage({
                      text: err instanceof Error ? err.message : 'Could not restore default logo.',
                      ok: false,
                    });
                  });
              }}
              className="text-[12px] font-semibold text-[#0F766E] hover:underline cursor-pointer"
            >
              Restore default BK logo
            </button>
          )}
        </div>

        {/* Currency & Exchange Rate */}
        <div className="pt-4 border-t border-slate-100 space-y-4">
          <div>
            <h3 className="font-display text-[14px] font-bold text-[#0F172A]">
              Currency & Exchange Rate
            </h3>
            <p className="text-[12px] text-[#64748B] mt-0.5">
              Database stays in PKR (Rs) base currency. Switching to USD converts all amounts for display and reverse-converts new entries back to PKR.
            </p>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label className="block text-[12px] font-semibold text-[#0F172A] mb-1.5">
                Display Currency
              </label>
              <select
                value={currency}
                onChange={(e) => {
                  const next = e.target.value as CurrencyCode;
                  setCurrency(next);
                  setOpeningDirty(false);
                  void onCurrencyChange?.(next);
                }}
                className="bk-input"
              >
                <option value="Rs">Pakistani Rupee (PKR — Rs)</option>
                <option value="USD">US Dollar (USD — $)</option>
              </select>
            </div>

            <div>
              <label className="block text-[12px] font-semibold text-[#0F172A] mb-1.5">
                Exchange Rate (1 USD = PKR)
              </label>
              <div className="flex items-center gap-2">
                <input
                  type="number"
                  min="1"
                  max="100000"
                  step="0.01"
                  value={rateInput}
                  onChange={(e) => {
                    setRateInput(e.target.value);
                    setRateSource('Manual');
                    setRateNotice(null);
                  }}
                  className="bk-input flex-1 tabular-nums font-semibold"
                />
                <button
                  type="button"
                  onClick={handleManualRateBlurOrApply}
                  className="rounded-xl border border-slate-200 bg-white px-3.5 py-2.5 text-[12px] font-semibold text-[#0F172A] hover:bg-slate-50 transition-colors cursor-pointer whitespace-nowrap"
                >
                  Apply
                </button>
              </div>
            </div>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl bg-slate-50/90 border border-slate-200/80 px-4 py-3">
            <div className="space-y-0.5 text-[12px] text-[#475569]">
              <div className="font-semibold text-[#0F172A] tabular-nums">
                Active Rate: {formatExchangeRateLabel(activeRate)}
              </div>
              <div className="text-[11.5px] text-[#64748B]">
                Last updated: <span className="font-medium text-[#334155]">{formatRateUpdatedAt(rateUpdatedAt)}</span>
                {' · '}
                Source: <span className="font-semibold text-[#0F766E]">{rateSource}</span>
              </div>
            </div>

            <button
              type="button"
              disabled={fetchingRate}
              onClick={handleAutoUpdateRate}
              className="inline-flex items-center gap-2 rounded-xl border border-teal-200 bg-white px-4 py-2 text-[12.5px] font-semibold text-[#0F766E] hover:bg-teal-50 transition-colors cursor-pointer disabled:opacity-60 whitespace-nowrap"
            >
              <RefreshCw className={`w-4 h-4 ${fetchingRate ? 'animate-spin' : ''}`} />
              <span>{fetchingRate ? 'Updating...' : 'Auto Update Rate'}</span>
            </button>
          </div>

          {rateNotice && (
            <div
              className={`rounded-xl px-3.5 py-2 text-[12.5px] font-medium ${
                rateNotice.ok
                  ? 'bg-emerald-50 text-[#16A34A] border border-emerald-100'
                  : 'bg-red-50 text-[#DC2626] border border-red-100'
              }`}
            >
              {rateNotice.text}
            </div>
          )}
        </div>

        {/* Payment Methods */}
        <div className="pt-2 border-t border-slate-100 space-y-3">
          <div className="flex items-center gap-2.5">
            <CreditCard className="w-4 h-4 text-[#0F766E]" />
            <label className="text-[13.5px] font-display font-semibold text-[#0F172A]">
              Payment Methods
            </label>
          </div>
          <p className="text-[12px] text-[#64748B]">
            Select which payment channels remain active across sales and expense tracking.
          </p>
          <div className="flex flex-wrap gap-2.5">
            {ALL_PAYMENT_METHODS.map((m) => {
              const active = enabledMethods.includes(m);
              return (
                <button
                  key={m}
                  type="button"
                  onClick={() => toggleMethod(m)}
                  className={`inline-flex items-center gap-1.5 rounded-xl px-4 py-2 text-[12.5px] font-semibold transition-all cursor-pointer border ${
                    active
                      ? 'bg-gradient-to-r from-[#0F766E] to-[#14B8A6] border-transparent text-white shadow-[0_4px_12px_-2px_rgba(15,118,110,0.35)]'
                      : 'border-slate-200 bg-white text-[#64748B] hover:border-slate-300 hover:text-[#0F172A]'
                  }`}
                >
                  {active && <Check className="w-3.5 h-3.5" />}
                  <span>{m}</span>
                </button>
              );
            })}
          </div>
        </div>

        {/* Opening Balances */}
        <div className="pt-2 border-t border-slate-100 space-y-3">
          <div className="flex items-center gap-2.5">
            <Wallet className="w-4 h-4 text-[#0F766E]" />
            <label className="text-[13.5px] font-display font-semibold text-[#0F172A]">
              Opening Balances
            </label>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
            <div>
              <label className="block text-[12px] font-medium text-[#64748B] mb-1.5">
                Opening Cash ({getCurrencySymbol(currency)})
              </label>
              <input
                type="number"
                min="0"
                step="any"
                value={openingCash}
                onChange={(e) => {
                  setOpeningCash(e.target.value);
                  setOpeningDirty(true);
                }}
                className="bk-input tabular-nums font-medium"
              />
            </div>
            <div>
              <label className="block text-[12px] font-medium text-[#64748B] mb-1.5">
                Opening Bank ({getCurrencySymbol(currency)})
              </label>
              <input
                type="number"
                min="0"
                step="any"
                value={openingBank}
                onChange={(e) => {
                  setOpeningBank(e.target.value);
                  setOpeningDirty(true);
                }}
                className="bk-input tabular-nums font-medium"
              />
            </div>
            <div>
              <label className="block text-[12px] font-medium text-[#64748B] mb-1.5">
                Opening Wallets ({getCurrencySymbol(currency)})
              </label>
              <input
                type="number"
                min="0"
                step="any"
                value={openingWallets}
                onChange={(e) => {
                  setOpeningWallets(e.target.value);
                  setOpeningDirty(true);
                }}
                className="bk-input tabular-nums font-medium"
              />
            </div>
          </div>
        </div>

        {saveMessage && (
          <div
            className={`rounded-xl px-3.5 py-2 text-[12.5px] font-medium ${
              saveMessage.ok
                ? 'bg-emerald-50 text-[#16A34A] border border-emerald-100'
                : 'bg-red-50 text-[#DC2626] border border-red-100'
            }`}
          >
            {saveMessage.text}
          </div>
        )}

        <div className="flex justify-end pt-2 border-t border-slate-100">
          <button
            type="submit"
            disabled={saving}
            className="bk-btn-primary inline-flex items-center gap-2 px-5 py-2.5 text-[13px] font-semibold cursor-pointer disabled:opacity-60"
          >
            <Save className="w-4 h-4" />
            <span>{saving ? 'Saving...' : 'Save Settings'}</span>
          </button>
        </div>
      </form>

      {/* Update Password Card */}
      <form onSubmit={handleUpdatePassword} className="bk-card p-5 sm:p-6 space-y-4">
        <div className="flex items-center gap-3 pb-3 border-b border-slate-100">
          <div className="w-10 h-10 rounded-xl bg-amber-50 border border-amber-100 flex items-center justify-center shrink-0">
            <ShieldCheck className="w-5 h-5 text-[#D97706]" />
          </div>
          <div>
            <h3 className="font-display text-[15px] font-bold text-[#0F172A]">
              Update Password
            </h3>
            <p className="text-[12px] text-[#64748B]">
              Set or update your workspace access password / PIN.
            </p>
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <div>
            <label className="block text-[12px] font-semibold text-[#0F172A] mb-1.5">
              New Password / PIN
            </label>
            <input
              type="password"
              value={newPassword}
              onChange={(e) => setNewPassword(e.target.value)}
              placeholder="Enter new password"
              className="bk-input"
            />
          </div>
          <div>
            <label className="block text-[12px] font-semibold text-[#0F172A] mb-1.5">
              Confirm Password
            </label>
            <input
              type="password"
              value={confirmPassword}
              onChange={(e) => setConfirmPassword(e.target.value)}
              placeholder="Re-enter new password"
              className="bk-input"
            />
          </div>
        </div>

        {pwMessage && (
          <div
            className={`rounded-xl px-3.5 py-2 text-[12.5px] font-medium ${
              pwMessage.includes('success')
                ? 'bg-emerald-50 text-[#16A34A] border border-emerald-100'
                : 'bg-red-50 text-[#DC2626] border border-red-100'
            }`}
          >
            {pwMessage}
          </div>
        )}

        <div className="flex flex-wrap items-center justify-between gap-3 pt-2 border-t border-slate-100">
          <button
            type="submit"
            disabled={pwSaving}
            className="inline-flex items-center justify-center rounded-xl bg-[#0F172A] px-5 py-2.5 text-[13px] font-semibold text-white hover:bg-[#1E293B] transition-colors cursor-pointer disabled:opacity-60"
          >
            {pwSaving ? 'Updating...' : 'Update Password'}
          </button>

          <button
            type="button"
            onClick={onSignOut}
            className="inline-flex items-center gap-1.5 rounded-xl border border-red-200 bg-red-50/70 px-4 py-2.5 text-[13px] font-semibold text-[#DC2626] hover:bg-red-100/80 transition-colors cursor-pointer"
          >
            <LogOut className="w-4 h-4" />
            <span>Sign Out</span>
          </button>
        </div>
      </form>
    </div>
  );
};

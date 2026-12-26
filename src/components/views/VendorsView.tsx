import React, { useEffect, useState } from 'react';
import { Plus, CreditCard, History, Briefcase, CheckCircle2, AlertCircle } from 'lucide-react';
import {
  CurrencyCode,
  PaymentMethod,
  VendorPaymentRecord,
  VendorRecord,
  WorkspaceSettings,
} from '../../types/finance';
import {
  convertDisplayToPkr,
  convertPkrToDisplay,
  formatDisplayDate,
  formatInputFromPkr,
  formatMoney,
  formatRawMoney,
  getCurrencySymbol,
  getTodayISO,
  normalizeExchangeRate,
} from '../../utils/formatters';
import { ProofUpload, ProofLightboxButton } from '../ProofUpload';
import { StatusLabel } from '../StatusText';
import { Modal } from '../Modal';
import { clearFormDraft, loadFormDraft, saveFormDraft } from '../../services/offlineDb';
import { useReportUnsavedChanges } from '../../hooks/useUnsavedChanges';

interface VendorsViewProps {
  workspace: WorkspaceSettings;
  vendors: VendorRecord[];
  onAddVendor: (payload: {
    vendorName: string;
    itemDescription: string;
    totalAmount: number;
    initialPaid: number;
    dueDate: string;
    paymentMethod?: PaymentMethod;
    proofImage?: string;
    phone?: string;
    address?: string;
  }) => Promise<void>;
  onPayVendor: (
    vendor: VendorRecord,
    payload: {
      amount: number;
      paymentMethod: PaymentMethod;
      proofImage?: string;
      notes?: string;
    }
  ) => Promise<void>;
  onFetchHistory: (vendorId: string) => Promise<VendorPaymentRecord[]>;
}

export const VendorsView: React.FC<VendorsViewProps> = ({
  workspace,
  vendors,
  onAddVendor,
  onPayVendor,
  onFetchHistory,
}) => {
  const currency: CurrencyCode = workspace.currency || 'Rs';
  const exchangeRate = normalizeExchangeRate(workspace.exchangeRate);

  const [addVendorOpen, setAddVendorOpen] = useState(false);
  const [vendorName, setVendorName] = useState('');
  const [itemDescription, setItemDescription] = useState('');
  const [totalAmount, setTotalAmount] = useState('');
  const [initialPaid, setInitialPaid] = useState('0');
  const [dueDate, setDueDate] = useState(getTodayISO());
  const [initMethod, setInitMethod] = useState<PaymentMethod>('Bank Transfer');
  const [initProof, setInitProof] = useState<string | undefined>(undefined);
  const [phone, setPhone] = useState('');
  const [address, setAddress] = useState('');
  const [saving, setSaving] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);

  const [payModalOpen, setPayModalOpen] = useState(false);
  const [selectedVendorId, setSelectedVendorId] = useState('');
  const [payAmt, setPayAmt] = useState('');
  const [payMethod, setPayMethod] = useState<PaymentMethod>('Bank Transfer');
  const [payProof, setPayProof] = useState<string | undefined>(undefined);
  const [payNotes, setPayNotes] = useState('');
  const [payingBusy, setPayingBusy] = useState(false);
  const [payError, setPayError] = useState<string | null>(null);

  const [historyVendor, setHistoryVendor] = useState<VendorRecord | null>(null);
  const [historyRows, setHistoryRows] = useState<VendorPaymentRecord[]>([]);
  const [loadingHistory, setLoadingHistory] = useState(false);
  const [draftLoaded, setDraftLoaded] = useState(false);

  const isDirty = Boolean(
    addVendorOpen && (vendorName.trim() || itemDescription.trim() || totalAmount || initProof)
  );
  useReportUnsavedChanges('vendor-form', isDirty);

  useEffect(() => {
    void loadFormDraft<{
      addVendorOpen?: boolean;
      vendorName?: string;
      itemDescription?: string;
      totalAmount?: string;
      initialPaid?: string;
      dueDate?: string;
      initMethod?: PaymentMethod;
      initProof?: string;
    }>('vendor-form').then((d) => {
      if (d) {
        if (d.vendorName) setVendorName(d.vendorName);
        if (d.itemDescription) setItemDescription(d.itemDescription);
        if (d.totalAmount) setTotalAmount(d.totalAmount);
        if (d.initialPaid !== undefined) setInitialPaid(d.initialPaid);
        if (d.dueDate) setDueDate(d.dueDate);
        if (d.initMethod) setInitMethod(d.initMethod);
        if (d.initProof) setInitProof(d.initProof);
        if (d.addVendorOpen) setAddVendorOpen(true);
      }
      setDraftLoaded(true);
    });
  }, []);

  useEffect(() => {
    if (!draftLoaded) return;
    if (isDirty) {
      void saveFormDraft('vendor-form', {
        addVendorOpen,
        vendorName,
        itemDescription,
        totalAmount,
        initialPaid,
        dueDate,
        initMethod,
        initProof,
      });
    } else {
      void clearFormDraft('vendor-form');
    }
  }, [draftLoaded, isDirty, addVendorOpen, vendorName, itemDescription, totalAmount, initialPaid, dueDate, initMethod, initProof]);

  const openVendors = vendors.filter((v) => v.totalAmount - v.paidAmount > 0);
  const activePayVendor = vendors.find((v) => v.id === selectedVendorId) ?? null;

  const openPaymentModal = (vendor?: VendorRecord) => {
    const target = vendor ?? openVendors[0];
    if (target) {
      setSelectedVendorId(target.id);
      setPayAmt(formatInputFromPkr(Math.max(0, target.totalAmount - target.paidAmount), currency, exchangeRate));
    } else {
      setSelectedVendorId('');
      setPayAmt('');
    }
    setPayProof(undefined);
    setPayNotes('');
    setPayError(null);
    setPayModalOpen(true);
  };

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!vendorName.trim() || !itemDescription.trim() || !totalAmount) return;
    setFormError(null);
    setSaving(true);
    try {
      const totalPkr = Math.max(1, convertDisplayToPkr(Number(totalAmount), currency, exchangeRate));
      const paidPkr = Math.min(totalPkr, Math.max(0, convertDisplayToPkr(Number(initialPaid) || 0, currency, exchangeRate)));
      await onAddVendor({
        vendorName: vendorName.trim(),
        itemDescription: itemDescription.trim(),
        totalAmount: totalPkr,
        initialPaid: paidPkr,
        dueDate,
        paymentMethod: initMethod,
        proofImage: initProof,
        phone: phone.trim() || undefined,
        address: address.trim() || undefined,
      });
      setVendorName('');
      setItemDescription('');
      setTotalAmount('');
      setInitialPaid('0');
      setPhone('');
      setAddress('');
      setInitProof(undefined);
      setAddVendorOpen(false);
    } catch {
      setFormError('Could not save vendor. Please check your connection and try again.');
    } finally {
      setSaving(false);
    }
  };

  const handleOpenHistory = async (v: VendorRecord) => {
    setHistoryVendor(v);
    setHistoryRows([]);
    setLoadingHistory(true);
    try {
      const rows = await onFetchHistory(v.id);
      setHistoryRows(rows.sort((a, b) => b.paymentDate.localeCompare(a.paymentDate)));
    } catch {
      setHistoryRows([]);
    } finally {
      setLoadingHistory(false);
    }
  };

  const handlePaySubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!activePayVendor || !payAmt || payingBusy) return;
    setPayError(null);
    setPayingBusy(true);
    try {
      const remainingPkr = Math.max(0, activePayVendor.totalAmount - activePayVendor.paidAmount);
      const rawPkr = Math.max(1, convertDisplayToPkr(Number(payAmt), currency, exchangeRate));
      const amtPkr = Math.min(remainingPkr, rawPkr);
      await onPayVendor(activePayVendor, {
        amount: amtPkr,
        paymentMethod: payMethod,
        proofImage: payProof,
        notes: payNotes,
      });
      setPayModalOpen(false);
      setPayAmt('');
      setPayProof(undefined);
      setPayNotes('');
    } catch {
      setPayError('Could not save vendor payment. Please check your connection and try again.');
    } finally {
      setPayingBusy(false);
    }
  };

  const totalDue = vendors.reduce((s, v) => s + Math.max(0, v.totalAmount - v.paidAmount), 0);
  const totalPaid = vendors.reduce((s, v) => s + v.paidAmount, 0);

  return (
    <div className="space-y-5">
      {/* Page Action Header with BOTH modal buttons */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <p className="text-[13.5px] text-[#64748B]">
          Track supplier balances, due dates, payment history, and uploaded transfer proofs.
        </p>
        <div className="flex flex-wrap items-center gap-2.5">
          <button
            type="button"
            disabled={openVendors.length === 0}
            onClick={() => openPaymentModal()}
            className="inline-flex items-center gap-1.5 rounded-xl border border-teal-200 bg-teal-50 px-4 py-2.5 text-[13px] font-semibold text-[#0F766E] hover:bg-teal-100 transition-colors cursor-pointer disabled:opacity-50 whitespace-nowrap"
          >
            <CreditCard className="w-4 h-4" />
            <span>+ Add Vendor Payment</span>
          </button>
          <button
            type="button"
            onClick={() => setAddVendorOpen(true)}
            className="bk-btn-primary inline-flex items-center gap-1.5 px-4 py-2.5 text-[13px] font-semibold cursor-pointer whitespace-nowrap"
          >
            <Plus className="w-4 h-4" />
            <span>Add New Vendor</span>
          </button>
        </div>
      </div>

      {/* Summary Strip */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
        <div className="bk-card p-4 sm:p-5 min-w-0 overflow-hidden">
          <div className="flex items-center gap-3 min-w-0">
            <span className="w-10 h-10 rounded-full bg-slate-100 text-[#0F172A] flex items-center justify-center shrink-0">
              <Briefcase className="w-5 h-5" />
            </span>
            <span className="text-[13px] font-medium text-[#64748B] truncate">Active Vendors</span>
          </div>
          <div className="mt-3 font-display text-[20px] sm:text-[22px] font-bold text-[#0F172A] tabular-nums leading-tight break-words">
            {vendors.length}
          </div>
        </div>

        <div className="bk-card p-4 sm:p-5 min-w-0 overflow-hidden">
          <div className="flex items-center gap-3 min-w-0">
            <span className="w-10 h-10 rounded-full bg-emerald-50 text-[#16A34A] flex items-center justify-center shrink-0">
              <CheckCircle2 className="w-5 h-5" />
            </span>
            <span className="text-[13px] font-medium text-[#64748B] truncate">Total Paid</span>
          </div>
          <div className="mt-3 font-display text-[20px] sm:text-[22px] font-bold text-[#16A34A] tabular-nums leading-tight break-words">
            {formatMoney(totalPaid, currency, exchangeRate)}
          </div>
        </div>

        <div className="bk-card p-4 sm:p-5 min-w-0 overflow-hidden">
          <div className="flex items-center gap-3 min-w-0">
            <span className="w-10 h-10 rounded-full bg-red-50 text-[#DC2626] flex items-center justify-center shrink-0">
              <AlertCircle className="w-5 h-5" />
            </span>
            <span className="text-[13px] font-medium text-[#64748B] truncate">Remaining Payable</span>
          </div>
          <div className="mt-3 font-display text-[20px] sm:text-[22px] font-bold text-[#DC2626] tabular-nums leading-tight break-words">
            {formatMoney(totalDue, currency, exchangeRate)}
          </div>
        </div>
      </div>

      {/* Full-Width Vendors Table (Desktop) + Cards (Mobile) */}
      <section className="bk-card p-4 sm:p-6">
        <h3 className="font-display text-[16px] font-bold text-[#0F172A] mb-4">
          Vendor Accounts ({vendors.length})
        </h3>

        {/* Mobile Cards */}
        <div className="md:hidden space-y-3">
          {vendors.map((v) => {
            const rem = Math.max(0, v.totalAmount - v.paidAmount);
            return (
              <div key={v.id} className="rounded-xl border border-slate-200/80 bg-slate-50/40 p-3.5 space-y-2.5">
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0">
                    <div className="font-semibold text-[14px] text-[#0F172A] break-words">{v.vendorName}</div>
                    <div className="text-[11.5px] text-[#64748B] break-words">{v.itemDescription}</div>
                    {(v.phone || v.address) && (
                      <div className="text-[11px] text-[#64748B] mt-0.5 break-words">
                        {[v.phone, v.address].filter(Boolean).join(' · ')}
                      </div>
                    )}
                  </div>
                  <StatusLabel status={v.status === 'Partial' ? 'Pending' : v.status} />
                </div>
                <div className="grid grid-cols-3 gap-2 pt-2 border-t border-slate-200/60 text-[11.5px] tabular-nums">
                  <div>
                    <span className="block text-[#64748B]">Total</span>
                    <span className="font-semibold text-[#0F172A]">{formatMoney(v.totalAmount, currency, exchangeRate)}</span>
                  </div>
                  <div>
                    <span className="block text-[#64748B]">Paid</span>
                    <span className="font-semibold text-[#16A34A]">{formatMoney(v.paidAmount, currency, exchangeRate)}</span>
                  </div>
                  <div className="text-right">
                    <span className="block text-[#64748B]">Remaining</span>
                    <span className="font-bold text-[#DC2626]">{formatMoney(rem, currency, exchangeRate)}</span>
                  </div>
                </div>
                <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
                  <span className="text-[11.5px] text-[#64748B]">Due: {formatDisplayDate(v.dueDate)}</span>
                  <div className="flex items-center gap-1.5">
                    <button
                      type="button"
                      onClick={() => handleOpenHistory(v)}
                      className="inline-flex items-center gap-1 rounded-xl border border-slate-200 bg-white px-2.5 py-1.5 text-[11.5px] font-semibold text-[#0F172A] cursor-pointer"
                    >
                      <History className="w-3.5 h-3.5" /> History
                    </button>
                    {rem > 0 && (
                      <button
                        type="button"
                        onClick={() => openPaymentModal(v)}
                        className="inline-flex items-center gap-1 rounded-xl bg-gradient-to-r from-[#0F766E] to-[#14B8A6] px-3 py-1.5 text-[11.5px] font-semibold text-white cursor-pointer"
                      >
                        <CreditCard className="w-3.5 h-3.5" /> Pay
                      </button>
                    )}
                  </div>
                </div>
              </div>
            );
          })}
          {vendors.length === 0 && (
            <div className="py-10 text-center text-[13px] text-[#94A3B8]">
              No vendor payables yet. Tap <strong className="text-[#0F172A]">+ Add New Vendor</strong> to add your first supplier.
            </div>
          )}
        </div>

        {/* Desktop Table */}
        <div className="hidden md:block overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="border-b border-slate-100 text-[11px] font-semibold uppercase tracking-wider text-[#64748B]">
                <th className="py-3 pr-3">Vendor & Item</th>
                <th className="py-3 px-3 text-right">Total</th>
                <th className="py-3 px-3 text-right">Paid</th>
                <th className="py-3 px-3 text-right">Remaining</th>
                <th className="py-3 px-3">Due Date</th>
                <th className="py-3 px-3">Status</th>
                <th className="py-3 pl-3 text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 text-[13px]">
              {vendors.map((v) => {
                const rem = Math.max(0, v.totalAmount - v.paidAmount);
                return (
                  <tr key={v.id} className="hover:bg-slate-50/70 transition-colors">
                    <td className="py-3.5 pr-3">
                      <div className="font-semibold text-[#0F172A]">{v.vendorName}</div>
                      <div className="text-[11.5px] text-[#64748B]">{v.itemDescription}</div>
                      {(v.phone || v.address) && (
                        <div className="text-[11px] text-[#94A3B8]">
                          {[v.phone, v.address].filter(Boolean).join(' · ')}
                        </div>
                      )}
                    </td>
                    <td className="py-3.5 px-3 text-right text-[#0F172A] font-medium tabular-nums whitespace-nowrap">
                      {formatMoney(v.totalAmount, currency, exchangeRate)}
                    </td>
                    <td className="py-3.5 px-3 text-right font-semibold text-[#16A34A] tabular-nums whitespace-nowrap">
                      {formatMoney(v.paidAmount, currency, exchangeRate)}
                    </td>
                    <td className="py-3.5 px-3 text-right font-bold text-[#DC2626] tabular-nums whitespace-nowrap">
                      {formatMoney(rem, currency, exchangeRate)}
                    </td>
                    <td className="py-3.5 px-3 text-[12.5px] text-[#64748B] whitespace-nowrap">
                      {formatDisplayDate(v.dueDate)}
                    </td>
                    <td className="py-3.5 px-3">
                      <StatusLabel status={v.status === 'Partial' ? 'Pending' : v.status} />
                    </td>
                    <td className="py-3.5 pl-3 text-right whitespace-nowrap space-x-1.5">
                      <button
                        type="button"
                        onClick={() => handleOpenHistory(v)}
                        className="inline-flex items-center gap-1 rounded-xl border border-slate-200 bg-white px-2.5 py-1.5 text-[11.5px] font-semibold text-[#0F172A] hover:bg-slate-50 cursor-pointer"
                      >
                        <History className="w-3.5 h-3.5" /> History
                      </button>
                      {rem > 0 && (
                        <button
                          type="button"
                          onClick={() => openPaymentModal(v)}
                          className="inline-flex items-center gap-1 rounded-xl bg-gradient-to-r from-[#0F766E] to-[#14B8A6] px-3 py-1.5 text-[11.5px] font-semibold text-white hover:brightness-105 cursor-pointer"
                        >
                          <CreditCard className="w-3.5 h-3.5" /> Pay
                        </button>
                      )}
                    </td>
                  </tr>
                );
              })}
              {vendors.length === 0 && (
                <tr>
                  <td colSpan={7} className="py-12 text-center text-[#94A3B8]">
                    No vendor payables yet. Click <strong className="text-[#0F172A]">+ Add New Vendor</strong> above to add your first supplier purchase.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </section>

      {/* Add New Vendor Modal */}
      <Modal
        open={addVendorOpen}
        title="Add New Vendor"
        subtitle="Record a supplier purchase and optional initial deposit."
        onClose={() => setAddVendorOpen(false)}
      >
        <form onSubmit={handleCreate} className="space-y-4">
          <div>
            <label className="block text-[12px] font-semibold text-[#334155] mb-1.5">Vendor Name</label>
            <input
              required
              value={vendorName}
              onChange={(e) => setVendorName(e.target.value)}
              placeholder="e.g. PakTech Distributors"
              className="bk-input"
            />
          </div>
          <div>
            <label className="block text-[12px] font-semibold text-[#334155] mb-1.5">What Was Purchased</label>
            <input
              required
              value={itemDescription}
              onChange={(e) => setItemDescription(e.target.value)}
              placeholder="e.g. 10 POS Terminals Batch"
              className="bk-input"
            />
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
            <div>
              <label className="block text-[12px] font-semibold text-[#334155] mb-1.5">Phone (Optional)</label>
              <input value={phone} onChange={(e) => setPhone(e.target.value)} placeholder="e.g. 0300-1234567" className="bk-input" />
            </div>
            <div>
              <label className="block text-[12px] font-semibold text-[#334155] mb-1.5">Address (Optional)</label>
              <input value={address} onChange={(e) => setAddress(e.target.value)} placeholder="City / Market address" className="bk-input" />
            </div>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
            <div>
              <label className="block text-[12px] font-semibold text-[#334155] mb-1.5">Total Cost ({getCurrencySymbol(currency)})</label>
              <input type="number" min="0.01" step="any" required value={totalAmount} onChange={(e) => setTotalAmount(e.target.value)} className="bk-input tabular-nums" />
              {currency === 'USD' && Number(totalAmount) > 0 && (
                <p className="mt-1 text-[10.5px] text-[#64748B] tabular-nums">
                  Saved in PKR: {formatRawMoney(convertDisplayToPkr(Number(totalAmount), 'USD', exchangeRate), 'Rs')}
                </p>
              )}
            </div>
            <div>
              <label className="block text-[12px] font-semibold text-[#334155] mb-1.5">Already Paid ({getCurrencySymbol(currency)})</label>
              <input type="number" min="0" step="any" value={initialPaid} onChange={(e) => setInitialPaid(e.target.value)} className="bk-input tabular-nums" />
            </div>
          </div>
          <div>
            <label className="block text-[12px] font-semibold text-[#334155] mb-1.5">Due Date</label>
            <input type="date" value={dueDate} onChange={(e) => setDueDate(e.target.value)} className="bk-input" />
          </div>
          {Number(initialPaid) > 0 && (
            <>
              <div>
                <label className="block text-[12px] font-semibold text-[#334155] mb-1.5">Payment Method</label>
                <select value={initMethod} onChange={(e) => setInitMethod(e.target.value as PaymentMethod)} className="bk-input">
                  {workspace.enabledPaymentMethods.map((m) => (
                    <option key={m} value={m}>{m}</option>
                  ))}
                </select>
              </div>
              <ProofUpload label="Initial Payment Proof" folder="vendors" value={initProof} onChange={setInitProof} />
            </>
          )}
          {formError && <p className="text-[12px] font-medium text-[#DC2626]">{formError}</p>}
          <div className="flex justify-end gap-2.5 pt-2 border-t border-slate-100">
            <button type="button" onClick={() => setAddVendorOpen(false)} className="rounded-xl border border-slate-200 px-4 py-2 text-[13px] font-semibold text-[#64748B] cursor-pointer">
              Cancel
            </button>
            <button type="submit" disabled={saving} className="bk-btn-primary px-5 py-2 text-[13px] font-semibold disabled:opacity-60 cursor-pointer">
              {saving ? 'Saving...' : 'Save Vendor'}
            </button>
          </div>
        </form>
      </Modal>

      {/* Add Vendor Payment Modal */}
      <Modal
        open={payModalOpen}
        title="Add Vendor Payment"
        subtitle="Record an installment with payment proof."
        onClose={() => setPayModalOpen(false)}
      >
        <form onSubmit={handlePaySubmit} className="space-y-4">
          <div>
            <label className="block text-[12px] font-semibold text-[#334155] mb-1.5">Select Vendor</label>
            <select
              required
              value={selectedVendorId}
              onChange={(e) => {
                setSelectedVendorId(e.target.value);
                const found = vendors.find((v) => v.id === e.target.value);
                if (found) {
                  setPayAmt(formatInputFromPkr(Math.max(0, found.totalAmount - found.paidAmount), currency, exchangeRate));
                }
              }}
              className="bk-input"
            >
              <option value="">Choose vendor with balance due...</option>
              {openVendors.map((v) => (
                <option key={v.id} value={v.id}>
                  {v.vendorName} — Remaining: {formatMoney(v.totalAmount - v.paidAmount, currency, exchangeRate)}
                </option>
              ))}
            </select>
          </div>

          {activePayVendor && (
            <div className="rounded-xl bg-red-50/70 border border-red-100 p-3.5 flex justify-between items-center tabular-nums">
              <span className="text-[12.5px] text-[#64748B]">Remaining Balance</span>
              <span className="font-display text-[17px] font-bold text-[#DC2626]">
                {formatMoney(activePayVendor.totalAmount - activePayVendor.paidAmount, currency, exchangeRate)}
              </span>
            </div>
          )}

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
            <div>
              <label className="block text-[12px] font-semibold text-[#334155] mb-1.5">Amount ({getCurrencySymbol(currency)})</label>
              <input
                type="number"
                min="0.01"
                step="any"
                max={
                  activePayVendor
                    ? Number((convertPkrToDisplay(activePayVendor.totalAmount - activePayVendor.paidAmount, currency, exchangeRate) + 0.01).toFixed(2))
                    : undefined
                }
                required
                value={payAmt}
                onChange={(e) => setPayAmt(e.target.value)}
                className="bk-input tabular-nums"
              />
            </div>
            <div>
              <label className="block text-[12px] font-semibold text-[#334155] mb-1.5">Payment Method</label>
              <select value={payMethod} onChange={(e) => setPayMethod(e.target.value as PaymentMethod)} className="bk-input">
                {workspace.enabledPaymentMethods.map((m) => (
                  <option key={m} value={m}>{m}</option>
                ))}
              </select>
            </div>
          </div>

          <ProofUpload label="Upload Payment Proof" folder="vendors" value={payProof} onChange={setPayProof} />

          <div>
            <label className="block text-[12px] font-semibold text-[#334155] mb-1.5">Notes (Optional)</label>
            <input value={payNotes} onChange={(e) => setPayNotes(e.target.value)} className="bk-input" />
          </div>

          {payError && <p className="text-[12px] font-medium text-[#DC2626]">{payError}</p>}

          <div className="flex justify-end gap-2.5 pt-2 border-t border-slate-100">
            <button type="button" onClick={() => setPayModalOpen(false)} className="rounded-xl border border-slate-200 px-4 py-2 text-[13px] font-semibold text-[#64748B] cursor-pointer">
              Cancel
            </button>
            <button type="submit" disabled={!activePayVendor || payingBusy} className="bk-btn-primary px-5 py-2 text-[13px] font-semibold disabled:opacity-50 cursor-pointer">
              {payingBusy ? 'Saving...' : 'Save Payment'}
            </button>
          </div>
        </form>
      </Modal>

      {/* Payment History Modal */}
      <Modal
        open={Boolean(historyVendor)}
        title={historyVendor ? `Payment History · ${historyVendor.vendorName}` : 'Payment History'}
        onClose={() => setHistoryVendor(null)}
      >
        {loadingHistory ? (
          <div className="py-8 text-center text-[13px] text-[#94A3B8]">Loading payment history...</div>
        ) : historyRows.length === 0 ? (
          <div className="py-8 text-center text-[13px] text-[#94A3B8]">No payments recorded for this vendor yet.</div>
        ) : (
          <div className="divide-y divide-slate-100 text-[13px]">
            {historyRows.map((row) => (
              <div key={row.id} className="py-3 flex items-center justify-between gap-3">
                <div>
                  <div className="font-bold text-[#0F172A] tabular-nums">
                    {formatMoney(row.amount, currency, exchangeRate)} <span className="text-[#64748B] font-medium">· {row.paymentMethod}</span>
                  </div>
                  <div className="text-[11.5px] text-[#64748B] mt-0.5">
                    {formatDisplayDate(row.paymentDate)} {row.notes ? `· ${row.notes}` : ''}
                  </div>
                </div>
                {row.proofImage && <ProofLightboxButton dataUrl={row.proofImage} label="Proof" />}
              </div>
            ))}
          </div>
        )}
      </Modal>
    </div>
  );
};

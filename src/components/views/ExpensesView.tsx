import React, { useEffect, useMemo, useState } from 'react';
import {
  Plus,
  Trash2,
  CheckCircle2,
  AlertTriangle,
  CircleDollarSign,
  Clock,
} from 'lucide-react';
import {
  CurrencyCode,
  DEFAULT_EXPENSE_CATEGORIES,
  ExpenseRecord,
  ExpenseStatus,
  PaymentMethod,
  WorkspaceSettings,
} from '../../types/finance';
import {
  convertDisplayToPkr,
  daysUntil,
  formatDisplayDate,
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

interface ExpensesViewProps {
  workspace: WorkspaceSettings;
  expenses: ExpenseRecord[];
  onAddExpense: (payload: {
    category: string;
    title: string;
    amount: number;
    fineAmount: number;
    date: string;
    deadline: string;
    status: ExpenseStatus;
    paymentMethod?: PaymentMethod;
    proofImage?: string;
    notes?: string;
    billNo?: string;
    paidTo?: string;
  }) => Promise<void>;
  onPayExpense: (
    expense: ExpenseRecord,
    payload: {
      status: 'Paid' | 'Late Paid';
      fineAmount: number;
      paymentMethod: PaymentMethod;
      proofImage?: string;
      notes?: string;
    }
  ) => Promise<void>;
  onDeleteExpense: (id: string) => Promise<void>;
  onAddCustomCategory: (name: string) => Promise<void>;
}

export const ExpensesView: React.FC<ExpensesViewProps> = ({
  workspace,
  expenses,
  onAddExpense,
  onPayExpense,
  onDeleteExpense,
  onAddCustomCategory,
}) => {
  const currency: CurrencyCode = workspace.currency || 'Rs';
  const exchangeRate = normalizeExchangeRate(workspace.exchangeRate);
  const categories = useMemo(() => {
    const base = new Set([...DEFAULT_EXPENSE_CATEGORIES, ...(workspace.customExpenseCategories || [])]);
    return Array.from(base);
  }, [workspace.customExpenseCategories]);

  const [addModalOpen, setAddModalOpen] = useState(false);
  const [category, setCategory] = useState(categories[0] || 'Rent');
  const [newCategoryInput, setNewCategoryInput] = useState('');
  const [title, setTitle] = useState('');
  const [amount, setAmount] = useState('');
  const [date, setDate] = useState(getTodayISO());
  const [deadline, setDeadline] = useState(getTodayISO());
  const [status, setStatus] = useState<ExpenseStatus>('Unpaid');
  const [fineAmount, setFineAmount] = useState('0');
  const [paymentMethod, setPaymentMethod] = useState<PaymentMethod>('Bank Transfer');
  const [proofImage, setProofImage] = useState<string | undefined>(undefined);
  const [billNo, setBillNo] = useState('');
  const [paidTo, setPaidTo] = useState('');
  const [notes, setNotes] = useState('');
  const [saving, setSaving] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);

  const [payingExpense, setPayingExpense] = useState<ExpenseRecord | null>(null);
  const [payFine, setPayFine] = useState('0');
  const [payMethod, setPayMethod] = useState<PaymentMethod>('Bank Transfer');
  const [payProof, setPayProof] = useState<string | undefined>(undefined);
  const [payNotes, setPayNotes] = useState('');
  const [payingBusy, setPayingBusy] = useState(false);
  const [payError, setPayError] = useState<string | null>(null);
  const [draftLoaded, setDraftLoaded] = useState(false);

  const isDirty = Boolean(addModalOpen && (title.trim() || amount || notes.trim() || proofImage));
  useReportUnsavedChanges('expense-form', isDirty);

  useEffect(() => {
    void loadFormDraft<{
      addModalOpen?: boolean;
      category?: string;
      title?: string;
      amount?: string;
      date?: string;
      deadline?: string;
      status?: ExpenseStatus;
      fineAmount?: string;
      paymentMethod?: PaymentMethod;
      proofImage?: string;
      notes?: string;
    }>('expense-form').then((d) => {
      if (d) {
        if (d.category) setCategory(d.category);
        if (d.title) setTitle(d.title);
        if (d.amount) setAmount(d.amount);
        if (d.date) setDate(d.date);
        if (d.deadline) setDeadline(d.deadline);
        if (d.status) setStatus(d.status);
        if (d.fineAmount !== undefined) setFineAmount(d.fineAmount);
        if (d.paymentMethod) setPaymentMethod(d.paymentMethod);
        if (d.proofImage) setProofImage(d.proofImage);
        if (d.notes) setNotes(d.notes);
        if (d.addModalOpen) setAddModalOpen(true);
      }
      setDraftLoaded(true);
    });
  }, []);

  useEffect(() => {
    if (!draftLoaded) return;
    if (isDirty) {
      void saveFormDraft('expense-form', {
        addModalOpen,
        category,
        title,
        amount,
        date,
        deadline,
        status,
        fineAmount,
        paymentMethod,
        proofImage,
        notes,
      });
    } else {
      void clearFormDraft('expense-form');
    }
  }, [draftLoaded, isDirty, addModalOpen, category, title, amount, date, deadline, status, fineAmount, paymentMethod, proofImage, notes]);

  const handleAddCustomCat = async () => {
    const clean = newCategoryInput.trim();
    if (!clean) return;
    await onAddCustomCategory(clean);
    setCategory(clean);
    setNewCategoryInput('');
  };

  const resetAddForm = () => {
    setCategory(categories[0] || 'Rent');
    setNewCategoryInput('');
    setTitle('');
    setAmount('');
    setDate(getTodayISO());
    setDeadline(getTodayISO());
    setStatus('Unpaid');
    setFineAmount('0');
    setProofImage(undefined);
    setBillNo('');
    setPaidTo('');
    setNotes('');
    setFormError(null);
    void clearFormDraft('expense-form');
  };

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!title.trim() || !amount) return;
    setFormError(null);
    setSaving(true);
    try {
      const overdue = status === 'Unpaid' ? false : daysUntil(deadline) < 0;
      const effectiveStatus: ExpenseStatus =
        status === 'Paid' && overdue ? 'Late Paid' : status;
      await onAddExpense({
        category,
        title: title.trim(),
        amount: convertDisplayToPkr(Number(amount), currency, exchangeRate),
        fineAmount:
          effectiveStatus === 'Late Paid'
            ? convertDisplayToPkr(Number(fineAmount) || 0, currency, exchangeRate)
            : 0,
        date,
        deadline,
        status: effectiveStatus,
        paymentMethod: effectiveStatus !== 'Unpaid' ? paymentMethod : undefined,
        proofImage: effectiveStatus !== 'Unpaid' ? proofImage : undefined,
        billNo: billNo.trim() || undefined,
        paidTo: paidTo.trim() || undefined,
        notes,
      });
      resetAddForm();
      setAddModalOpen(false);
    } catch {
      setFormError('Could not save expense. Please check your connection and try again.');
    } finally {
      setSaving(false);
    }
  };

  const handleConfirmPay = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!payingExpense || payingBusy) return;
    setPayError(null);
    setPayingBusy(true);
    try {
      const isPastDeadline = daysUntil(payingExpense.deadline) < 0;
      const fineValDisplay = Number(payFine) || 0;
      const fineValPkr = convertDisplayToPkr(fineValDisplay, currency, exchangeRate);
      await onPayExpense(payingExpense, {
        status: isPastDeadline || fineValPkr > 0 ? 'Late Paid' : 'Paid',
        fineAmount: fineValPkr,
        paymentMethod: payMethod,
        proofImage: payProof,
        notes: payNotes,
      });
      setPayingExpense(null);
      setPayFine('0');
      setPayProof(undefined);
      setPayNotes('');
    } catch {
      setPayError('Could not save payment. Please check your connection and try again.');
    } finally {
      setPayingBusy(false);
    }
  };

  const totalPaid = expenses
    .filter((e) => e.status !== 'Unpaid')
    .reduce((s, e) => s + e.amount + (e.fineAmount || 0), 0);
  const unpaidCount = expenses.filter((e) => e.status === 'Unpaid').length;
  const totalFines = expenses.reduce((s, e) => s + (e.fineAmount || 0), 0);

  return (
    <div className="space-y-5">
      {/* Page Action Header */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <p className="text-[13.5px] text-[#64748B]">
          Track bills, deadlines, late-payment fines, and receipts with automated daily reminders.
        </p>
        <button
          type="button"
          onClick={() => {
            resetAddForm();
            setAddModalOpen(true);
          }}
          className="bk-btn-primary inline-flex items-center gap-1.5 px-4 py-2.5 text-[13px] font-semibold cursor-pointer whitespace-nowrap"
        >
          <Plus className="w-4 h-4" />
          <span>Add New Expense</span>
        </button>
      </div>

      {/* Summary Strip */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
        <div className="bk-card p-4 sm:p-5 min-w-0 overflow-hidden">
          <div className="flex items-center gap-3 min-w-0">
            <span className="w-10 h-10 rounded-full bg-red-50 text-[#DC2626] flex items-center justify-center shrink-0">
              <CircleDollarSign className="w-5 h-5" />
            </span>
            <span className="text-[13px] font-medium text-[#64748B] truncate">Total Paid Expenses</span>
          </div>
          <div className="mt-3 font-display text-[20px] sm:text-[22px] font-bold text-[#0F172A] tabular-nums leading-tight break-words">
            {formatMoney(totalPaid, currency, exchangeRate)}
          </div>
        </div>

        <div className="bk-card p-4 sm:p-5 min-w-0 overflow-hidden">
          <div className="flex items-center gap-3 min-w-0">
            <span className="w-10 h-10 rounded-full bg-amber-50 text-[#D97706] flex items-center justify-center shrink-0">
              <Clock className="w-5 h-5" />
            </span>
            <span className="text-[13px] font-medium text-[#64748B] truncate">Unpaid Bills Pending</span>
          </div>
          <div className="mt-3 font-display text-[20px] sm:text-[22px] font-bold text-[#B45309] tabular-nums leading-tight break-words">
            {unpaidCount} bills
          </div>
        </div>

        <div className="bk-card p-4 sm:p-5 min-w-0 overflow-hidden">
          <div className="flex items-center gap-3 min-w-0">
            <span className="w-10 h-10 rounded-full bg-red-50 text-[#DC2626] flex items-center justify-center shrink-0">
              <AlertTriangle className="w-5 h-5" />
            </span>
            <span className="text-[13px] font-medium text-[#64748B] truncate">Total Late Fines</span>
          </div>
          <div className="mt-3 font-display text-[20px] sm:text-[22px] font-bold text-[#DC2626] tabular-nums leading-tight break-words">
            {formatMoney(totalFines, currency, exchangeRate)}
          </div>
        </div>
      </div>

      {/* Full-Width Expenses Table (Desktop) + Cards (Mobile) */}
      <section className="bk-card p-4 sm:p-6">
        <h3 className="font-display text-[16px] font-bold text-[#0F172A] mb-4">
          Expenses & Bills Ledger ({expenses.length})
        </h3>

        {/* Mobile Cards */}
        <div className="md:hidden space-y-3">
          {expenses.map((exp) => {
            const left = daysUntil(exp.deadline);
            const isOverdueUnpaid = exp.status === 'Unpaid' && left < 0;
            return (
              <div key={exp.id} className="rounded-xl border border-slate-200/80 bg-slate-50/40 p-3.5 space-y-2.5">
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0">
                    <div className="font-semibold text-[14px] text-[#0F172A] break-words">{exp.title}</div>
                    <div className="flex flex-wrap items-center gap-1.5 mt-1">
                      <span className="inline-flex rounded-md bg-slate-200/70 px-2 py-0.5 text-[10.5px] font-medium text-[#475569]">
                        {exp.category}
                      </span>
                      {exp.billNo && <span className="text-[11px] text-[#64748B]">#{exp.billNo}</span>}
                      {exp.paidTo && <span className="text-[11px] text-[#64748B]">· {exp.paidTo}</span>}
                    </div>
                  </div>
                  <StatusLabel status={isOverdueUnpaid ? 'Late Paid' : exp.status === 'Unpaid' ? 'Pending' : exp.status} />
                </div>
                <div className="grid grid-cols-3 gap-2 pt-2 border-t border-slate-200/60 text-[11.5px] tabular-nums">
                  <div>
                    <span className="block text-[#64748B]">Amount</span>
                    <span className="font-semibold text-[#0F172A]">{formatMoney(exp.amount, currency, exchangeRate)}</span>
                  </div>
                  <div>
                    <span className="block text-[#64748B]">Fine</span>
                    <span className="font-semibold text-[#DC2626]">{exp.fineAmount > 0 ? formatMoney(exp.fineAmount, currency, exchangeRate) : '—'}</span>
                  </div>
                  <div className="text-right">
                    <span className="block text-[#64748B]">Deadline</span>
                    <span className={isOverdueUnpaid ? 'font-semibold text-[#DC2626]' : 'text-[#475569]'}>
                      {formatDisplayDate(exp.deadline)}
                    </span>
                  </div>
                </div>
                <div className="flex flex-wrap items-center justify-end gap-1.5 pt-1">
                  {exp.proofImage && <ProofLightboxButton dataUrl={exp.proofImage} label="Receipt" />}
                  {exp.status === 'Unpaid' && (
                    <button
                      type="button"
                      onClick={() => {
                        setPayingExpense(exp);
                        setPayFine('0');
                      }}
                      className="inline-flex items-center gap-1 rounded-xl bg-gradient-to-r from-[#0F766E] to-[#14B8A6] px-3 py-1.5 text-[11.5px] font-semibold text-white cursor-pointer"
                    >
                      <CheckCircle2 className="w-3.5 h-3.5" /> Pay Bill
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() => onDeleteExpense(exp.id)}
                    className="rounded-lg border border-red-100 bg-white p-1.5 text-[#DC2626] cursor-pointer"
                    title="Delete expense"
                  >
                    <Trash2 className="w-4 h-4" />
                  </button>
                </div>
              </div>
            );
          })}
          {expenses.length === 0 && (
            <div className="py-10 text-center text-[13px] text-[#94A3B8]">
              No expenses logged yet. Tap <strong className="text-[#0F172A]">+ Add New Expense</strong> to add a bill.
            </div>
          )}
        </div>

        {/* Desktop Table */}
        <div className="hidden md:block overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="border-b border-slate-100 text-[11px] font-semibold uppercase tracking-wider text-[#64748B]">
                <th className="py-3 pr-3">Bill & Category</th>
                <th className="py-3 px-3 text-right">Amount</th>
                <th className="py-3 px-3 text-right">Fine</th>
                <th className="py-3 px-3">Deadline</th>
                <th className="py-3 px-3">Status</th>
                <th className="py-3 px-3">Proof</th>
                <th className="py-3 pl-3 text-right">Action</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 text-[13px]">
              {expenses.map((exp) => {
                const left = daysUntil(exp.deadline);
                const isOverdueUnpaid = exp.status === 'Unpaid' && left < 0;
                return (
                  <tr key={exp.id} className="hover:bg-slate-50/70 transition-colors">
                    <td className="py-3.5 pr-3">
                      <div className="font-semibold text-[#0F172A]">{exp.title}</div>
                      <div className="flex flex-wrap items-center gap-1.5 mt-1">
                        <span className="inline-flex rounded-md bg-slate-100 px-2 py-0.5 text-[11px] font-medium text-[#475569]">
                          {exp.category}
                        </span>
                        {exp.billNo && <span className="text-[11px] text-[#64748B]">#{exp.billNo}</span>}
                        {exp.paidTo && <span className="text-[11px] text-[#64748B]">· {exp.paidTo}</span>}
                      </div>
                    </td>
                    <td className="py-3.5 px-3 text-right font-semibold text-[#0F172A] tabular-nums whitespace-nowrap">
                      {formatMoney(exp.amount, currency, exchangeRate)}
                    </td>
                    <td className="py-3.5 px-3 text-right font-semibold text-[#DC2626] tabular-nums whitespace-nowrap">
                      {exp.fineAmount > 0 ? formatMoney(exp.fineAmount, currency, exchangeRate) : '—'}
                    </td>
                    <td className="py-3.5 px-3 text-[12.5px] whitespace-nowrap">
                      <div className={isOverdueUnpaid ? 'text-[#DC2626] font-semibold' : 'text-[#475569]'}>
                        {formatDisplayDate(exp.deadline)}
                      </div>
                      {isOverdueUnpaid && (
                        <div className="text-[11px] text-[#DC2626] font-medium">
                          {Math.abs(left)}d overdue
                        </div>
                      )}
                    </td>
                    <td className="py-3.5 px-3">
                      <StatusLabel status={isOverdueUnpaid ? 'Late Paid' : exp.status === 'Unpaid' ? 'Pending' : exp.status} />
                    </td>
                    <td className="py-3.5 px-3">
                      {exp.proofImage ? (
                        <ProofLightboxButton dataUrl={exp.proofImage} label="Receipt" />
                      ) : (
                        <span className="text-[#94A3B8]">—</span>
                      )}
                    </td>
                    <td className="py-3.5 pl-3 text-right whitespace-nowrap space-x-1.5">
                      {exp.status === 'Unpaid' && (
                        <button
                          type="button"
                          onClick={() => {
                            setPayingExpense(exp);
                            setPayFine('0');
                          }}
                          className="inline-flex items-center gap-1 rounded-xl bg-gradient-to-r from-[#0F766E] to-[#14B8A6] px-3 py-1.5 text-[11.5px] font-semibold text-white hover:brightness-105 cursor-pointer"
                        >
                          <CheckCircle2 className="w-3.5 h-3.5" /> Pay Bill
                        </button>
                      )}
                      <button
                        type="button"
                        onClick={() => onDeleteExpense(exp.id)}
                        className="rounded-lg p-1.5 text-[#94A3B8] hover:bg-red-50 hover:text-[#DC2626] cursor-pointer"
                        title="Delete expense"
                      >
                        <Trash2 className="w-4 h-4" />
                      </button>
                    </td>
                  </tr>
                );
              })}
              {expenses.length === 0 && (
                <tr>
                  <td colSpan={7} className="py-12 text-center text-[#94A3B8]">
                    No expenses logged yet. Click <strong className="text-[#0F172A]">+ Add New Expense</strong> above to add a bill.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </section>

      {/* Add New Expense Modal */}
      <Modal
        open={addModalOpen}
        title="Add New Expense"
        subtitle="Track bill deadlines, status, fines, and receipts."
        onClose={() => setAddModalOpen(false)}
      >
        <form onSubmit={handleCreate} className="space-y-4">
          <div>
            <label className="block text-[12px] font-semibold text-[#334155] mb-1.5">
              Category
            </label>
            <select
              value={category}
              onChange={(e) => setCategory(e.target.value)}
              className="bk-input"
            >
              {categories.map((c) => (
                <option key={c} value={c}>{c}</option>
              ))}
            </select>
            <div className="mt-2 flex gap-2">
              <input
                value={newCategoryInput}
                onChange={(e) => setNewCategoryInput(e.target.value)}
                placeholder="Add custom category..."
                className="bk-input py-1.5 text-[12px]"
              />
              <button
                type="button"
                onClick={handleAddCustomCat}
                className="rounded-xl border border-slate-200 bg-slate-50 px-3.5 text-[12px] font-semibold text-[#0F172A] hover:bg-slate-100 cursor-pointer whitespace-nowrap"
              >
                + Add
              </button>
            </div>
          </div>

          <div>
            <label className="block text-[12px] font-semibold text-[#334155] mb-1.5">
              Expense Title / Bill Name
            </label>
            <input
              required
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              placeholder="e.g. Monthly Electricity Bill"
              className="bk-input"
            />
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
            <div>
              <label className="block text-[12px] font-semibold text-[#334155] mb-1.5">
                Bill No (Optional)
              </label>
              <input
                value={billNo}
                onChange={(e) => setBillNo(e.target.value)}
                placeholder="e.g. BILL-104"
                className="bk-input"
              />
            </div>
            <div>
              <label className="block text-[12px] font-semibold text-[#334155] mb-1.5">
                Paid To (Optional)
              </label>
              <input
                value={paidTo}
                onChange={(e) => setPaidTo(e.target.value)}
                placeholder="Company / Person"
                className="bk-input"
              />
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
            <div>
              <label className="block text-[12px] font-semibold text-[#334155] mb-1.5">
                Amount ({getCurrencySymbol(currency)})
              </label>
              <input
                type="number"
                min="0.01"
                step="any"
                required
                value={amount}
                onChange={(e) => setAmount(e.target.value)}
                className="bk-input tabular-nums"
              />
              {currency === 'USD' && Number(amount) > 0 && (
                <p className="mt-1 text-[10.5px] text-[#64748B] tabular-nums">
                  Saved in PKR: {formatRawMoney(convertDisplayToPkr(Number(amount), 'USD', exchangeRate), 'Rs')}
                </p>
              )}
            </div>
            <div>
              <label className="block text-[12px] font-semibold text-[#334155] mb-1.5">
                Status
              </label>
              <select
                value={status}
                onChange={(e) => setStatus(e.target.value as ExpenseStatus)}
                className="bk-input"
              >
                <option value="Unpaid">Unpaid</option>
                <option value="Paid">Paid</option>
                <option value="Late Paid">Late Paid</option>
              </select>
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
            <div>
              <label className="block text-[12px] font-semibold text-[#334155] mb-1.5">Bill Date</label>
              <input type="date" value={date} onChange={(e) => setDate(e.target.value)} className="bk-input" />
            </div>
            <div>
              <label className="block text-[12px] font-semibold text-[#334155] mb-1.5">Deadline</label>
              <input type="date" value={deadline} onChange={(e) => setDeadline(e.target.value)} className="bk-input" />
            </div>
          </div>

          {status !== 'Unpaid' && (
            <>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                <div>
                  <label className="block text-[12px] font-semibold text-[#334155] mb-1.5">Payment Method</label>
                  <select
                    value={paymentMethod}
                    onChange={(e) => setPaymentMethod(e.target.value as PaymentMethod)}
                    className="bk-input"
                  >
                    {workspace.enabledPaymentMethods.map((m) => (
                      <option key={m} value={m}>{m}</option>
                    ))}
                  </select>
                </div>
                {status === 'Late Paid' && (
                  <div>
                    <label className="block text-[12px] font-semibold text-[#DC2626] mb-1.5">Late Fine ({getCurrencySymbol(currency)})</label>
                    <input
                      type="number"
                      min="0"
                      step="any"
                      value={fineAmount}
                      onChange={(e) => setFineAmount(e.target.value)}
                      className="bk-input border-red-200 text-[#DC2626] tabular-nums"
                    />
                  </div>
                )}
              </div>
              <ProofUpload label="Bill Receipt / Proof Image" folder="bills" value={proofImage} onChange={setProofImage} />
            </>
          )}

          <div>
            <label className="block text-[12px] font-semibold text-[#334155] mb-1.5">Notes (Optional)</label>
            <input value={notes} onChange={(e) => setNotes(e.target.value)} placeholder="Reference or meter number" className="bk-input" />
          </div>

          {formError && <p className="text-[12px] font-medium text-[#DC2626]">{formError}</p>}

          <div className="flex items-center justify-end gap-2.5 pt-2 border-t border-slate-100">
            <button
              type="button"
              onClick={() => setAddModalOpen(false)}
              className="rounded-xl border border-slate-200 bg-white px-4 py-2 text-[13px] font-semibold text-[#64748B] hover:bg-slate-50 cursor-pointer"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={saving}
              className="bk-btn-primary px-5 py-2 text-[13px] font-semibold disabled:opacity-60 cursor-pointer"
            >
              {saving ? 'Saving...' : 'Save Expense'}
            </button>
          </div>
        </form>
      </Modal>

      {/* Pay Bill Modal */}
      <Modal
        open={Boolean(payingExpense)}
        title={payingExpense ? `Pay Bill: ${payingExpense.title}` : 'Pay Bill'}
        subtitle="Upload receipt proof to close daily notifications."
        onClose={() => setPayingExpense(null)}
      >
        {payingExpense && (
          <form onSubmit={handleConfirmPay} className="space-y-4">
            <div className="rounded-xl bg-slate-50 border border-slate-100 p-3.5 flex justify-between items-center tabular-nums">
              <span className="text-[13px] text-[#64748B]">Bill Amount</span>
              <span className="font-display text-[17px] font-bold text-[#0F172A]">
                {formatMoney(payingExpense.amount, currency, exchangeRate)}
              </span>
            </div>

            {daysUntil(payingExpense.deadline) < 0 && (
              <div className="rounded-xl border border-red-200 bg-red-50 px-3.5 py-2.5 text-[12.5px] text-[#DC2626]">
                Deadline crossed ({formatDisplayDate(payingExpense.deadline)}). Status will be saved as <strong>Late Paid</strong>.
              </div>
            )}

            <div>
              <label className="block text-[12px] font-semibold text-[#334155] mb-1.5">Payment Method</label>
              <select value={payMethod} onChange={(e) => setPayMethod(e.target.value as PaymentMethod)} className="bk-input">
                {workspace.enabledPaymentMethods.map((m) => (
                  <option key={m} value={m}>{m}</option>
                ))}
              </select>
            </div>

            <div>
              <label className="block text-[12px] font-semibold text-[#334155] mb-1.5">
                Late Payment Fine ({getCurrencySymbol(currency)}, enter 0 if none)
              </label>
              <input type="number" min="0" step="any" value={payFine} onChange={(e) => setPayFine(e.target.value)} className="bk-input tabular-nums" />
            </div>

            <ProofUpload label="Upload Bill Receipt / Proof" folder="bills" value={payProof} onChange={setPayProof} />

            <div>
              <label className="block text-[12px] font-semibold text-[#334155] mb-1.5">Notes (Optional)</label>
              <input value={payNotes} onChange={(e) => setPayNotes(e.target.value)} className="bk-input" />
            </div>

            {payError && <p className="text-[12px] font-medium text-[#DC2626]">{payError}</p>}

            <div className="flex justify-end gap-2.5 pt-2 border-t border-slate-100">
              <button
                type="button"
                onClick={() => setPayingExpense(null)}
                className="rounded-xl border border-slate-200 bg-white px-4 py-2 text-[13px] font-semibold text-[#64748B] hover:bg-slate-50 cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={payingBusy}
                className="bk-btn-primary px-5 py-2 text-[13px] font-semibold disabled:opacity-60 cursor-pointer"
              >
                {payingBusy ? 'Saving...' : 'Save Payment'}
              </button>
            </div>
          </form>
        )}
      </Modal>
    </div>
  );
};

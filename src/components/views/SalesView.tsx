import React, { useEffect, useMemo, useState } from 'react';
import { Trash2, ShoppingBag, Plus, TrendingUp, CircleDollarSign } from 'lucide-react';
import {
  CashSaleRecord,
  CurrencyCode,
  PaymentMethod,
  ProductRecord,
  WorkspaceSettings,
} from '../../types/finance';
import {
  convertDisplayToPkr,
  convertPkrToDisplay,
  formatInputFromPkr,
  formatMoney,
  formatRawMoney,
  formatTimestamp,
  getCurrencySymbol,
  getTodayISO,
  normalizeExchangeRate,
} from '../../utils/formatters';
import { ProofUpload, ProofLightboxButton } from '../ProofUpload';
import { StatusLabel } from '../StatusText';
import { Modal } from '../Modal';
import { clearFormDraft, loadFormDraft, saveFormDraft } from '../../services/offlineDb';
import { useReportUnsavedChanges } from '../../hooks/useUnsavedChanges';

interface SalesViewProps {
  workspace: WorkspaceSettings;
  products: ProductRecord[];
  sales: CashSaleRecord[];
  onRecordSale: (
    product: ProductRecord,
    payload: {
      sellPrice: number;
      quantity: number;
      discount: number;
      paymentMethod: PaymentMethod;
      proofImage?: string;
      notes?: string;
      saleDate: string;
      invoiceNo?: string;
      customerName?: string;
    }
  ) => Promise<void>;
  onDeleteSale: (sale: CashSaleRecord) => Promise<void>;
  onGoToInventory: () => void;
}

export const SalesView: React.FC<SalesViewProps> = ({
  workspace,
  products,
  sales,
  onRecordSale,
  onDeleteSale,
  onGoToInventory,
}) => {
  const currency: CurrencyCode = workspace.currency || 'Rs';
  const exchangeRate = normalizeExchangeRate(workspace.exchangeRate);
  const enabledMethods =
    workspace.enabledPaymentMethods.length > 0
      ? workspace.enabledPaymentMethods
      : (['Cash', 'JazzCash', 'EasyPaisa', 'Bank Transfer'] as PaymentMethod[]);

  const [modalOpen, setModalOpen] = useState(false);
  const [productId, setProductId] = useState('');
  const [sellPrice, setSellPrice] = useState('');
  const [quantity, setQuantity] = useState('1');
  const [discount, setDiscount] = useState('0');
  const [paymentMethod, setPaymentMethod] = useState<PaymentMethod>(enabledMethods[0]);
  const [saleDate, setSaleDate] = useState(getTodayISO());
  const [invoiceNo, setInvoiceNo] = useState('');
  const [customerName, setCustomerName] = useState('');
  const [notes, setNotes] = useState('');
  const [proofImage, setProofImage] = useState<string | undefined>(undefined);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [draftLoaded, setDraftLoaded] = useState(false);

  const isDirty = Boolean(
    modalOpen && (productId || sellPrice || notes.trim() || proofImage || discount !== '0' || quantity !== '1')
  );
  useReportUnsavedChanges('sales-form', isDirty);

  useEffect(() => {
    void loadFormDraft<{
      modalOpen?: boolean;
      productId?: string;
      sellPrice?: string;
      quantity?: string;
      discount?: string;
      paymentMethod?: PaymentMethod;
      saleDate?: string;
      notes?: string;
      proofImage?: string;
    }>('sales-form').then((d) => {
      if (d) {
        if (d.productId) setProductId(d.productId);
        if (d.sellPrice) setSellPrice(d.sellPrice);
        if (d.quantity) setQuantity(d.quantity);
        if (d.discount !== undefined) setDiscount(d.discount);
        if (d.paymentMethod) setPaymentMethod(d.paymentMethod);
        if (d.saleDate) setSaleDate(d.saleDate);
        if (d.notes) setNotes(d.notes);
        if (d.proofImage) setProofImage(d.proofImage);
        if (d.modalOpen) setModalOpen(true);
      }
      setDraftLoaded(true);
    });
  }, []);

  useEffect(() => {
    if (!draftLoaded) return;
    if (isDirty) {
      void saveFormDraft('sales-form', {
        modalOpen,
        productId,
        sellPrice,
        quantity,
        discount,
        paymentMethod,
        saleDate,
        notes,
        proofImage,
      });
    } else {
      void clearFormDraft('sales-form');
    }
  }, [draftLoaded, isDirty, modalOpen, productId, sellPrice, quantity, discount, paymentMethod, saleDate, notes, proofImage]);

  const selectedProduct = useMemo(
    () => products.find((p) => p.id === productId),
    [products, productId]
  );

  const resetForm = () => {
    setProductId('');
    setSellPrice('');
    setQuantity('1');
    setDiscount('0');
    setPaymentMethod(enabledMethods[0]);
    setSaleDate(getTodayISO());
    setInvoiceNo('');
    setCustomerName('');
    setNotes('');
    setProofImage(undefined);
    setError(null);
    void clearFormDraft('sales-form');
  };

  const handleSelectProduct = (id: string) => {
    setProductId(id);
    const prod = products.find((p) => p.id === id);
    if (prod) {
      setSellPrice(formatInputFromPkr(prod.sellPrice, currency, exchangeRate));
      setQuantity('1');
    }
    setError(null);
  };

  const qtyNum = Math.max(0, Number(quantity) || 0);
  const priceNum = Math.max(0, Number(sellPrice) || 0);
  const discNum = Math.max(0, Number(discount) || 0);
  const totalAmountDisplay = Math.max(0, priceNum * qtyNum - discNum);
  const estProfitDisplay = selectedProduct
    ? totalAmountDisplay - convertPkrToDisplay(selectedProduct.buyPrice, currency, exchangeRate) * qtyNum
    : 0;
  const sellPricePkrPreview = convertDisplayToPkr(priceNum, currency, exchangeRate);
  const needsProof = paymentMethod === 'JazzCash' || paymentMethod === 'EasyPaisa';

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    if (!selectedProduct) {
      setError('Please select an in-stock product from Inventory.');
      return;
    }
    if (selectedProduct.stock <= 0) {
      setError('This product is out of stock and cannot be sold.');
      return;
    }
    if (qtyNum <= 0 || qtyNum > selectedProduct.stock) {
      setError(`Quantity must be between 1 and ${selectedProduct.stock}.`);
      return;
    }
    if (priceNum <= 0) {
      setError('Enter a valid selling price.');
      return;
    }

    setSubmitting(true);
    try {
      await onRecordSale(selectedProduct, {
        sellPrice: convertDisplayToPkr(priceNum, currency, exchangeRate),
        quantity: qtyNum,
        discount: convertDisplayToPkr(discNum, currency, exchangeRate),
        paymentMethod,
        proofImage,
        notes,
        saleDate,
        invoiceNo: invoiceNo.trim() || undefined,
        customerName: customerName.trim() || undefined,
      });
      resetForm();
      setModalOpen(false);
    } catch {
      setError('Could not save sale. Please check your connection and try again.');
    } finally {
      setSubmitting(false);
    }
  };

  const totalSalesRev = sales.reduce((s, r) => s + r.totalAmount, 0);
  const totalSalesProfit = sales.reduce((s, r) => s + r.profit, 0);
  const totalUnits = sales.reduce((s, r) => s + r.quantity, 0);

  return (
    <div className="space-y-5">
      {/* Page Action Header */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <p className="text-[13.5px] text-[#64748B]">
          Direct cash sales only — stock deducts automatically from Inventory on every entry.
        </p>
        <button
          type="button"
          onClick={() => {
            resetForm();
            setModalOpen(true);
          }}
          className="bk-btn-primary inline-flex items-center gap-1.5 px-4 py-2.5 text-[13px] font-semibold cursor-pointer whitespace-nowrap"
        >
          <Plus className="w-4 h-4" />
          <span>Enter New Sale</span>
        </button>
      </div>

      {/* Top Summary Strip */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
        <div className="bk-card p-4 sm:p-5 min-w-0 overflow-hidden">
          <div className="flex items-center gap-3 min-w-0">
            <span className="w-10 h-10 rounded-full bg-teal-50 text-[#0F766E] flex items-center justify-center shrink-0">
              <CircleDollarSign className="w-5 h-5" />
            </span>
            <span className="text-[13px] font-medium text-[#64748B] truncate">Total Cash Sales</span>
          </div>
          <div className="mt-3 font-display text-[20px] sm:text-[22px] font-bold text-[#0F172A] tabular-nums leading-tight break-words">
            {formatMoney(totalSalesRev, currency, exchangeRate)}
          </div>
        </div>

        <div className="bk-card p-4 sm:p-5 min-w-0 overflow-hidden">
          <div className="flex items-center gap-3 min-w-0">
            <span className="w-10 h-10 rounded-full bg-emerald-50 text-[#16A34A] flex items-center justify-center shrink-0">
              <TrendingUp className="w-5 h-5" />
            </span>
            <span className="text-[13px] font-medium text-[#64748B] truncate">Net Sales Profit</span>
          </div>
          <div className="mt-3 font-display text-[20px] sm:text-[22px] font-bold text-[#16A34A] tabular-nums leading-tight break-words">
            {formatMoney(totalSalesProfit, currency, exchangeRate)}
          </div>
        </div>

        <div className="bk-card p-4 sm:p-5 min-w-0 overflow-hidden">
          <div className="flex items-center gap-3 min-w-0">
            <span className="w-10 h-10 rounded-full bg-amber-50 text-[#D97706] flex items-center justify-center shrink-0">
              <ShoppingBag className="w-5 h-5" />
            </span>
            <span className="text-[13px] font-medium text-[#64748B] truncate">Units Sold</span>
          </div>
          <div className="mt-3 font-display text-[20px] sm:text-[22px] font-bold text-[#0F172A] tabular-nums leading-tight break-words">
            {totalUnits} units
          </div>
        </div>
      </div>

      {/* Full-Width Sales Ledger Table (Desktop) + Cards (Mobile) */}
      <section className="bk-card p-4 sm:p-6">
        <div className="flex flex-wrap items-center justify-between gap-2 mb-4">
          <h3 className="font-display text-[16px] font-bold text-[#0F172A]">
            Cash Sales Ledger ({sales.length})
          </h3>
          {products.length === 0 && (
            <button
              type="button"
              onClick={onGoToInventory}
              className="text-[12.5px] font-semibold text-[#0F766E] hover:underline cursor-pointer"
            >
              + Add Products First →
            </button>
          )}
        </div>

        {/* Mobile Cards */}
        <div className="md:hidden space-y-3">
          {sales.map((sale) => (
            <div key={sale.id} className="rounded-xl border border-slate-200/80 bg-slate-50/40 p-3.5 space-y-2.5">
              <div className="flex items-start justify-between gap-2">
                <div className="min-w-0">
                  <div className="font-semibold text-[14px] text-[#0F172A] break-words">{sale.productName}</div>
                  <div className="text-[11.5px] text-[#64748B] truncate">
                    {sale.invoiceNo || `INV-${sale.id.slice(-6).toUpperCase()}`}
                    {sale.customerName ? ` · ${sale.customerName}` : ''}
                  </div>
                  {sale.notes && <div className="text-[11px] text-[#94A3B8] break-words">{sale.notes}</div>}
                </div>
                <StatusLabel status={sale.paymentMethod === 'Cash' ? 'Paid' : sale.paymentMethod} />
              </div>
              <div className="grid grid-cols-3 gap-2 pt-2 border-t border-slate-200/60 text-[11.5px] tabular-nums">
                <div>
                  <span className="block text-[#64748B]">Qty</span>
                  <span className="font-semibold text-[#0F172A]">{sale.quantity}</span>
                </div>
                <div>
                  <span className="block text-[#64748B]">Total</span>
                  <span className="font-semibold text-[#0F172A]">{formatMoney(sale.totalAmount, currency, exchangeRate)}</span>
                </div>
                <div className="text-right">
                  <span className="block text-[#64748B]">Profit</span>
                  <span className="font-bold text-[#16A34A]">+{formatMoney(sale.profit, currency, exchangeRate)}</span>
                </div>
              </div>
              <div className="flex items-center justify-between gap-2 pt-1">
                <span className="text-[11px] text-[#64748B]">{formatTimestamp(sale.createdAt, sale.saleDate)}</span>
                <div className="flex items-center gap-1.5">
                  {sale.proofImage && <ProofLightboxButton dataUrl={sale.proofImage} label="Proof" />}
                  <button
                    type="button"
                    onClick={() => onDeleteSale(sale)}
                    title="Delete sale and restore stock"
                    className="rounded-lg border border-red-100 bg-white p-1.5 text-[#DC2626] cursor-pointer"
                  >
                    <Trash2 className="w-4 h-4" />
                  </button>
                </div>
              </div>
            </div>
          ))}
          {sales.length === 0 && (
            <div className="py-10 text-center text-[13px] text-[#94A3B8]">
              No cash sales recorded yet. Tap <strong className="text-[#0F172A]">+ Enter New Sale</strong> to begin.
            </div>
          )}
        </div>

        {/* Desktop Table */}
        <div className="hidden md:block overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="border-b border-slate-100 text-[11px] font-semibold uppercase tracking-wider text-[#64748B]">
                <th className="py-3 pr-3">Product & Customer</th>
                <th className="py-3 px-3 text-right">Qty</th>
                <th className="py-3 px-3 text-right">Total Amount</th>
                <th className="py-3 px-3 text-right">Profit</th>
                <th className="py-3 px-3">Method</th>
                <th className="py-3 px-3">Timestamp</th>
                <th className="py-3 px-3">Proof</th>
                <th className="py-3 pl-3 text-right">Action</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 text-[13px]">
              {sales.map((sale) => (
                <tr key={sale.id} className="hover:bg-slate-50/70 transition-colors">
                  <td className="py-3.5 pr-3">
                    <div className="font-semibold text-[#0F172A]">{sale.productName}</div>
                    <div className="text-[11.5px] text-[#64748B]">
                      {sale.invoiceNo || `INV-${sale.id.slice(-6).toUpperCase()}`}
                      {sale.customerName ? ` · ${sale.customerName}` : ''}
                    </div>
                    {sale.notes && <div className="text-[11px] text-[#94A3B8]">{sale.notes}</div>}
                  </td>
                  <td className="py-3.5 px-3 text-right text-[#475569] tabular-nums">{sale.quantity}</td>
                  <td className="py-3.5 px-3 text-right font-semibold text-[#0F172A] tabular-nums whitespace-nowrap">
                    {formatMoney(sale.totalAmount, currency, exchangeRate)}
                  </td>
                  <td className="py-3.5 px-3 text-right font-semibold text-[#16A34A] tabular-nums whitespace-nowrap">
                    +{formatMoney(sale.profit, currency, exchangeRate)}
                  </td>
                  <td className="py-3.5 px-3">
                    <StatusLabel status={sale.paymentMethod === 'Cash' ? 'Paid' : sale.paymentMethod} />
                  </td>
                  <td className="py-3.5 px-3 text-[12px] text-[#64748B] whitespace-nowrap">
                    {formatTimestamp(sale.createdAt, sale.saleDate)}
                  </td>
                  <td className="py-3.5 px-3">
                    {sale.proofImage ? (
                      <ProofLightboxButton dataUrl={sale.proofImage} label="View" />
                    ) : (
                      <span className="text-[#94A3B8]">—</span>
                    )}
                  </td>
                  <td className="py-3.5 pl-3 text-right">
                    <button
                      type="button"
                      onClick={() => onDeleteSale(sale)}
                      title="Delete sale and restore stock"
                      className="rounded-lg p-1.5 text-[#94A3B8] hover:bg-red-50 hover:text-[#DC2626] transition-colors cursor-pointer"
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  </td>
                </tr>
              ))}
              {sales.length === 0 && (
                <tr>
                  <td colSpan={8} className="py-12 text-center text-[#94A3B8]">
                    No cash sales recorded yet. Click <strong className="text-[#0F172A]">+ Enter New Sale</strong> above to record your first sale.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </section>

      {/* New Cash Sale Modal */}
      <Modal
        open={modalOpen}
        title="Enter New Cash Sale"
        subtitle="Inventory stock updates automatically after saving."
        onClose={() => setModalOpen(false)}
      >
        <form onSubmit={handleSubmit} className="space-y-4">
          <div>
            <label className="block text-[12px] font-semibold text-[#334155] mb-1.5">
              Select Product (Inventory)
            </label>
            <select
              required
              value={productId}
              onChange={(e) => handleSelectProduct(e.target.value)}
              className="bk-input"
            >
              <option value="">Choose an in-stock product...</option>
              {products.map((p) => (
                <option key={p.id} value={p.id} disabled={p.stock <= 0}>
                  {p.name} — {p.stock <= 0 ? 'OUT OF STOCK' : `${p.stock} left (${formatMoney(p.sellPrice, currency, exchangeRate)})`}
                </option>
              ))}
            </select>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
            <div>
              <label className="block text-[12px] font-semibold text-[#334155] mb-1.5">
                Invoice No (Optional)
              </label>
              <input
                value={invoiceNo}
                onChange={(e) => setInvoiceNo(e.target.value)}
                placeholder="Auto generated"
                className="bk-input"
              />
            </div>
            <div>
              <label className="block text-[12px] font-semibold text-[#334155] mb-1.5">
                Customer Name (Optional)
              </label>
              <input
                value={customerName}
                onChange={(e) => setCustomerName(e.target.value)}
                placeholder="Walk-in Customer"
                className="bk-input"
              />
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
            <div>
              <label className="block text-[12px] font-semibold text-[#334155] mb-1.5">
                Sell Price ({getCurrencySymbol(currency)})
              </label>
              <input
                type="number"
                min="0.01"
                step="any"
                required
                value={sellPrice}
                onChange={(e) => setSellPrice(e.target.value)}
                className="bk-input tabular-nums"
              />
              {currency === 'USD' && priceNum > 0 && (
                <p className="mt-1 text-[10.5px] text-[#64748B] tabular-nums">
                  Saved in PKR: {formatRawMoney(sellPricePkrPreview, 'Rs')}
                </p>
              )}
            </div>
            <div>
              <label className="block text-[12px] font-semibold text-[#334155] mb-1.5">
                Quantity {selectedProduct ? `(max ${selectedProduct.stock})` : ''}
              </label>
              <input
                type="number"
                min="1"
                max={selectedProduct?.stock || 9999}
                required
                value={quantity}
                onChange={(e) => setQuantity(e.target.value)}
                className="bk-input tabular-nums"
              />
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
            <div>
              <label className="block text-[12px] font-semibold text-[#334155] mb-1.5">
                Payment Method
              </label>
              <select
                value={paymentMethod}
                onChange={(e) => setPaymentMethod(e.target.value as PaymentMethod)}
                className="bk-input"
              >
                {enabledMethods.map((m) => (
                  <option key={m} value={m}>{m}</option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-[12px] font-semibold text-[#334155] mb-1.5">
                Discount ({getCurrencySymbol(currency)})
              </label>
              <input
                type="number"
                min="0"
                step="any"
                value={discount}
                onChange={(e) => setDiscount(e.target.value)}
                className="bk-input tabular-nums"
              />
            </div>
          </div>

          <div>
            <label className="block text-[12px] font-semibold text-[#334155] mb-1.5">
              Sale Date
            </label>
            <input
              type="date"
              value={saleDate}
              onChange={(e) => setSaleDate(e.target.value)}
              className="bk-input"
            />
          </div>

          {(needsProof || paymentMethod === 'Bank Transfer') && (
            <ProofUpload
              label={
                needsProof
                  ? `${paymentMethod} Screenshot Proof`
                  : 'Bank Transfer Screenshot Proof (Optional)'
              }
              folder="sales"
              value={proofImage}
              onChange={setProofImage}
            />
          )}

          <div>
            <label className="block text-[12px] font-semibold text-[#334155] mb-1.5">
              Notes (Optional)
            </label>
            <input
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              placeholder="Optional reference or note"
              className="bk-input"
            />
          </div>

          <div className="rounded-xl bg-teal-50/70 border border-teal-100 px-4 py-3 space-y-1.5 tabular-nums">
            <div className="flex justify-between text-[13px]">
              <span className="text-[#475569] font-medium">Total Cash Sale</span>
              <span className="font-display font-bold text-[#0F172A]">{formatRawMoney(totalAmountDisplay, currency)}</span>
            </div>
            {selectedProduct && (
              <div className="flex justify-between text-[12.5px]">
                <span className="text-[#475569]">Calculated Profit</span>
                <span className={`font-bold ${estProfitDisplay >= 0 ? 'text-[#16A34A]' : 'text-[#DC2626]'}`}>
                  {formatRawMoney(estProfitDisplay, currency)}
                </span>
              </div>
            )}
          </div>

          {error && <p className="text-[12px] font-medium text-[#DC2626]">{error}</p>}

          <div className="flex items-center justify-end gap-2.5 pt-2 border-t border-slate-100">
            <button
              type="button"
              onClick={() => setModalOpen(false)}
              className="rounded-xl border border-slate-200 bg-white px-4 py-2 text-[13px] font-semibold text-[#64748B] hover:bg-slate-50 cursor-pointer"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={submitting || !selectedProduct}
              className="bk-btn-primary px-5 py-2 text-[13px] font-semibold disabled:opacity-50 cursor-pointer"
            >
              {submitting ? 'Saving...' : 'Save Sale'}
            </button>
          </div>
        </form>
      </Modal>
    </div>
  );
};

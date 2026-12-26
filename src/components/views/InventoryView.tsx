import React, { useEffect, useState } from 'react';
import {
  Plus,
  PackagePlus,
  Trash2,
  Pencil,
  Check,
  X,
  Boxes,
  TrendingUp,
  AlertTriangle,
} from 'lucide-react';
import { CurrencyCode, ProductRecord, WorkspaceSettings } from '../../types/finance';
import {
  convertDisplayToPkr,
  formatInputFromPkr,
  formatMoney,
  formatRawMoney,
  getCurrencySymbol,
  normalizeExchangeRate,
} from '../../utils/formatters';
import { StatusLabel } from '../StatusText';
import { Modal } from '../Modal';
import { ProofUpload } from '../ProofUpload';
import { SafeImage } from '../SafeImage';
import { clearFormDraft, loadFormDraft, saveFormDraft } from '../../services/offlineDb';
import { useReportUnsavedChanges } from '../../hooks/useUnsavedChanges';

interface InventoryViewProps {
  workspace: WorkspaceSettings;
  products: ProductRecord[];
  onAddProduct: (payload: Omit<ProductRecord, 'id' | 'ownerId' | 'createdAt' | 'updatedAt'>) => Promise<void>;
  onUpdateProduct: (id: string, patch: Partial<ProductRecord>) => Promise<void>;
  onDeleteProduct: (id: string) => Promise<void>;
}

export const InventoryView: React.FC<InventoryViewProps> = ({
  workspace,
  products,
  onAddProduct,
  onUpdateProduct,
  onDeleteProduct,
}) => {
  const currency: CurrencyCode = workspace.currency || 'Rs';
  const exchangeRate = normalizeExchangeRate(workspace.exchangeRate);
  const [modalOpen, setModalOpen] = useState(false);
  const [name, setName] = useState('');
  const [sku, setSku] = useState('');
  const [category, setCategory] = useState('General');
  const [buyPrice, setBuyPrice] = useState('');
  const [sellPrice, setSellPrice] = useState('');
  const [stock, setStock] = useState('');
  const [reorderThreshold, setReorderThreshold] = useState('5');
  const [vendorName, setVendorName] = useState('');
  const [imageUrl, setImageUrl] = useState<string | undefined>(undefined);
  const [saving, setSaving] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);

  const [editingId, setEditingId] = useState<string | null>(null);
  const [editBuy, setEditBuy] = useState('');
  const [editSell, setEditSell] = useState('');
  const [editStock, setEditStock] = useState('');
  const [editVendor, setEditVendor] = useState('');
  const [editImageUrl, setEditImageUrl] = useState<string | undefined>(undefined);
  const [draftLoaded, setDraftLoaded] = useState(false);

  const isDirty = Boolean(
    modalOpen && (name.trim() || sku.trim() || vendorName.trim() || imageUrl || buyPrice || sellPrice || stock)
  );
  useReportUnsavedChanges('inventory-form', isDirty);

  useEffect(() => {
    void loadFormDraft<{
      modalOpen?: boolean;
      name?: string;
      sku?: string;
      category?: string;
      buyPrice?: string;
      sellPrice?: string;
      stock?: string;
      reorderThreshold?: string;
      vendorName?: string;
      imageUrl?: string;
    }>('inventory-form').then((d) => {
      if (d) {
        if (d.name) setName(d.name);
        if (d.sku) setSku(d.sku);
        if (d.category) setCategory(d.category);
        if (d.buyPrice) setBuyPrice(d.buyPrice);
        if (d.sellPrice) setSellPrice(d.sellPrice);
        if (d.stock) setStock(d.stock);
        if (d.reorderThreshold) setReorderThreshold(d.reorderThreshold);
        if (d.vendorName) setVendorName(d.vendorName);
        if (d.imageUrl) setImageUrl(d.imageUrl);
        if (d.modalOpen) setModalOpen(true);
      }
      setDraftLoaded(true);
    });
  }, []);

  useEffect(() => {
    if (!draftLoaded) return;
    if (isDirty) {
      void saveFormDraft('inventory-form', {
        modalOpen,
        name,
        sku,
        category,
        buyPrice,
        sellPrice,
        stock,
        reorderThreshold,
        vendorName,
        imageUrl,
      });
    } else {
      void clearFormDraft('inventory-form');
    }
  }, [draftLoaded, isDirty, modalOpen, name, sku, category, buyPrice, sellPrice, stock, reorderThreshold, vendorName, imageUrl]);

  const resetForm = () => {
    setName('');
    setSku('');
    setCategory('General');
    setBuyPrice('');
    setSellPrice('');
    setStock('');
    setReorderThreshold('5');
    setVendorName('');
    setImageUrl(undefined);
    setFormError(null);
    void clearFormDraft('inventory-form');
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!name.trim() || !buyPrice || !sellPrice) return;
    setFormError(null);
    setSaving(true);
    try {
      await onAddProduct({
        sku: sku.trim() || `BK-${Math.floor(100 + Math.random() * 899)}`,
        name: name.trim(),
        category: category.trim() || 'General',
        buyPrice: convertDisplayToPkr(Number(buyPrice), currency, exchangeRate),
        sellPrice: convertDisplayToPkr(Number(sellPrice), currency, exchangeRate),
        stock: Number(stock) || 0,
        reorderThreshold: Number(reorderThreshold) || 5,
        vendorName: vendorName.trim() || undefined,
        imageUrl,
      });
      resetForm();
      setModalOpen(false);
    } catch {
      setFormError('Could not save product. Please check your connection and try again.');
    } finally {
      setSaving(false);
    }
  };

  const startEdit = (p: ProductRecord) => {
    setEditingId(p.id);
    setEditBuy(formatInputFromPkr(p.buyPrice, currency, exchangeRate));
    setEditSell(formatInputFromPkr(p.sellPrice, currency, exchangeRate));
    setEditStock(String(p.stock));
    setEditVendor(p.vendorName || '');
    setEditImageUrl(p.imageUrl);
  };

  const saveEdit = async (p: ProductRecord) => {
    const patch: Partial<ProductRecord> = {
      buyPrice: editBuy !== '' ? convertDisplayToPkr(Number(editBuy), currency, exchangeRate) : p.buyPrice,
      sellPrice: editSell !== '' ? convertDisplayToPkr(Number(editSell), currency, exchangeRate) : p.sellPrice,
      stock: Number(editStock) >= 0 ? Number(editStock) : p.stock,
    };
    if (editVendor.trim()) patch.vendorName = editVendor.trim();
    if (editImageUrl) patch.imageUrl = editImageUrl;
    await onUpdateProduct(p.id, patch);
    setEditingId(null);
  };

  const totalCostVal = products.reduce((s, p) => s + p.buyPrice * p.stock, 0);
  const totalRetailVal = products.reduce((s, p) => s + p.sellPrice * p.stock, 0);
  const potentialProfit = totalRetailVal - totalCostVal;
  const lowStockCount = products.filter((p) => p.stock <= p.reorderThreshold).length;

  return (
    <div className="space-y-5">
      {/* Page Action Header */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <p className="text-[13.5px] text-[#64748B]">
          Compare buy price vs sell price, track automatic unit profit margins, and monitor stock levels.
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
          <span>Add New Product</span>
        </button>
      </div>

      {/* Summary Strip */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
        <div className="bk-card p-4 sm:p-5 min-w-0 overflow-hidden">
          <div className="flex items-center gap-3 min-w-0">
            <span className="w-10 h-10 rounded-full bg-slate-100 text-[#0F172A] flex items-center justify-center shrink-0">
              <Boxes className="w-5 h-5" />
            </span>
            <span className="text-[13px] font-medium text-[#64748B] truncate">Stock Cost Valuation</span>
          </div>
          <div className="mt-3 font-display text-[20px] sm:text-[22px] font-bold text-[#0F172A] tabular-nums leading-tight break-words">
            {formatMoney(totalCostVal, currency, exchangeRate)}
          </div>
        </div>

        <div className="bk-card p-4 sm:p-5 min-w-0 overflow-hidden">
          <div className="flex items-center gap-3 min-w-0">
            <span className="w-10 h-10 rounded-full bg-emerald-50 text-[#16A34A] flex items-center justify-center shrink-0">
              <TrendingUp className="w-5 h-5" />
            </span>
            <span className="text-[13px] font-medium text-[#64748B] truncate">Potential Stock Profit</span>
          </div>
          <div className="mt-3 font-display text-[20px] sm:text-[22px] font-bold text-[#16A34A] tabular-nums leading-tight break-words">
            {formatMoney(potentialProfit, currency, exchangeRate)}
          </div>
        </div>

        <div className="bk-card p-4 sm:p-5 min-w-0 overflow-hidden">
          <div className="flex items-center gap-3 min-w-0">
            <span className="w-10 h-10 rounded-full bg-amber-50 text-[#D97706] flex items-center justify-center shrink-0">
              <AlertTriangle className="w-5 h-5" />
            </span>
            <span className="text-[13px] font-medium text-[#64748B] truncate">Low / Out of Stock</span>
          </div>
          <div className="mt-3 font-display text-[20px] sm:text-[22px] font-bold text-[#B45309] tabular-nums leading-tight break-words">
            {lowStockCount} SKUs
          </div>
        </div>
      </div>

      {/* Full-Width Inventory Table (Desktop) + Cards (Mobile) */}
      <section className="bk-card p-4 sm:p-6">
        <h3 className="font-display text-[16px] font-bold text-[#0F172A] mb-4">
          Stock & Profit Margin Table ({products.length})
        </h3>

        {/* Mobile Cards */}
        <div className="md:hidden space-y-3">
          {products.map((p) => {
            const unitProfit = p.sellPrice - p.buyPrice;
            const marginPct = p.sellPrice > 0 ? (unitProfit / p.sellPrice) * 100 : 0;
            const statusLabel =
              p.stock === 0
                ? 'Out of Stock'
                : p.stock <= p.reorderThreshold
                ? 'Low Stock'
                : 'In Stock';
            const rowTint =
              p.stock === 0
                ? 'bg-red-50/50 border-red-200/70'
                : p.stock <= p.reorderThreshold
                ? 'bg-amber-50/50 border-amber-200/70'
                : 'bg-slate-50/50 border-slate-200/80';
            const isEditing = editingId === p.id;
            return (
              <div key={p.id} className={`rounded-xl border p-3.5 space-y-3 ${rowTint}`}>
                <div className="flex items-start gap-3">
                  <SafeImage
                    src={p.imageUrl}
                    alt={p.name}
                    className="w-12 h-12 rounded-xl object-cover border border-slate-200 shrink-0 bg-white"
                    fallbackClassName="w-12 h-12 rounded-xl shrink-0"
                    iconClassName="w-5 h-5 text-slate-400"
                  />
                  <div className="min-w-0 flex-1">
                    <div className="font-semibold text-[14px] text-[#0F172A] break-words">{p.name}</div>
                    <div className="text-[11.5px] text-[#64748B] truncate">
                      {p.sku} · {p.category}{p.vendorName ? ` · ${p.vendorName}` : ''}
                    </div>
                    <div className="mt-1.5"><StatusLabel status={statusLabel} /></div>
                  </div>
                </div>

                {isEditing ? (
                  <div className="space-y-2.5 pt-2 border-t border-slate-200/70">
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                      <label className="block">
                        <span className="block text-[11px] font-medium text-[#64748B] mb-1">Buy Price</span>
                        <input
                          type="number"
                          step="any"
                          value={editBuy}
                          onChange={(e) => setEditBuy(e.target.value)}
                          className="bk-input py-1.5 text-[12.5px] tabular-nums"
                        />
                      </label>
                      <label className="block">
                        <span className="block text-[11px] font-medium text-[#64748B] mb-1">Sell Price</span>
                        <input
                          type="number"
                          step="any"
                          value={editSell}
                          onChange={(e) => setEditSell(e.target.value)}
                          className="bk-input py-1.5 text-[12.5px] tabular-nums"
                        />
                      </label>
                      <label className="block">
                        <span className="block text-[11px] font-medium text-[#64748B] mb-1">Stock</span>
                        <input
                          type="number"
                          value={editStock}
                          onChange={(e) => setEditStock(e.target.value)}
                          className="bk-input py-1.5 text-[12.5px] tabular-nums"
                        />
                      </label>
                      <label className="block">
                        <span className="block text-[11px] font-medium text-[#64748B] mb-1">Vendor</span>
                        <input
                          placeholder="Vendor name"
                          value={editVendor}
                          onChange={(e) => setEditVendor(e.target.value)}
                          className="bk-input py-1.5 text-[12.5px]"
                        />
                      </label>
                    </div>
                    <ProofUpload
                      label="Product Image"
                      folder="products"
                      value={editImageUrl}
                      onChange={setEditImageUrl}
                    />
                  </div>
                ) : (
                  <div className="grid grid-cols-2 gap-2 pt-2 border-t border-slate-200/60 text-[12px] tabular-nums">
                    <div>
                      <span className="block text-[#64748B]">Buy / Sell</span>
                      <span className="font-semibold text-[#0F172A]">
                        {formatMoney(p.buyPrice, currency, exchangeRate)} / {formatMoney(p.sellPrice, currency, exchangeRate)}
                      </span>
                    </div>
                    <div className="text-right">
                      <span className="block text-[#64748B]">Stock</span>
                      <span className="font-bold text-[#0F172A]">{p.stock} units</span>
                    </div>
                    <div className="col-span-2 flex items-center justify-between pt-1">
                      <span className="text-[#64748B]">Unit Profit ({marginPct.toFixed(1)}%)</span>
                      <span className={`font-bold ${unitProfit >= 0 ? 'text-[#16A34A]' : 'text-[#DC2626]'}`}>
                        {formatMoney(unitProfit, currency, exchangeRate)}
                      </span>
                    </div>
                  </div>
                )}

                <div className="flex flex-wrap items-center justify-end gap-1.5 pt-1">
                  {isEditing ? (
                    <>
                      <button
                        type="button"
                        onClick={() => saveEdit(p)}
                        className="inline-flex items-center gap-1 rounded-lg bg-[#0F766E] px-3 py-1.5 text-[12px] font-semibold text-white cursor-pointer"
                      >
                        <Check className="w-3.5 h-3.5" /> Save
                      </button>
                      <button
                        type="button"
                        onClick={() => setEditingId(null)}
                        className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-[12px] font-semibold text-[#64748B] cursor-pointer"
                      >
                        <X className="w-3.5 h-3.5" /> Cancel
                      </button>
                    </>
                  ) : (
                    <>
                      <button
                        type="button"
                        onClick={() => onUpdateProduct(p.id, { stock: p.stock + 10 })}
                        className="inline-flex items-center gap-1 rounded-xl border border-teal-200 bg-teal-50 px-2.5 py-1.5 text-[11.5px] font-semibold text-[#0F766E] cursor-pointer"
                      >
                        <PackagePlus className="w-3.5 h-3.5" /> +10
                      </button>
                      <button
                        type="button"
                        onClick={() => startEdit(p)}
                        className="rounded-lg border border-slate-200 bg-white p-1.5 text-[#64748B] cursor-pointer"
                        title="Edit product"
                      >
                        <Pencil className="w-4 h-4" />
                      </button>
                      <button
                        type="button"
                        onClick={() => onDeleteProduct(p.id)}
                        className="rounded-lg border border-red-100 bg-white p-1.5 text-[#DC2626] cursor-pointer"
                        title="Delete product"
                      >
                        <Trash2 className="w-4 h-4" />
                      </button>
                    </>
                  )}
                </div>
              </div>
            );
          })}
          {products.length === 0 && (
            <div className="py-10 text-center text-[13px] text-[#94A3B8]">
              No products in inventory yet. Tap <strong className="text-[#0F172A]">+ Add New Product</strong> to begin.
            </div>
          )}
        </div>

        {/* Desktop Table */}
        <div className="hidden md:block overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="border-b border-slate-100 text-[11px] font-semibold uppercase tracking-wider text-[#64748B]">
                <th className="py-3 pr-3">Product & SKU</th>
                <th className="py-3 px-3 text-right">Buy Price</th>
                <th className="py-3 px-3 text-right">Sell Price</th>
                <th className="py-3 px-3 text-right">Unit Profit</th>
                <th className="py-3 px-3 text-right">Stock</th>
                <th className="py-3 px-3">Status</th>
                <th className="py-3 pl-3 text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 text-[13px]">
              {products.map((p) => {
                const unitProfit = p.sellPrice - p.buyPrice;
                const marginPct = p.sellPrice > 0 ? (unitProfit / p.sellPrice) * 100 : 0;
                const statusLabel =
                  p.stock === 0
                    ? 'Out of Stock'
                    : p.stock <= p.reorderThreshold
                    ? 'Low Stock'
                    : 'In Stock';
                const rowBg =
                  p.stock === 0
                    ? 'bg-red-50/40 hover:bg-red-50/70'
                    : p.stock <= p.reorderThreshold
                    ? 'bg-amber-50/40 hover:bg-amber-50/70'
                    : 'hover:bg-slate-50/70';
                const isEditing = editingId === p.id;

                return (
                  <tr key={p.id} className={`${rowBg} transition-colors`}>
                    <td className="py-3.5 pr-3">
                      <div className="flex items-center gap-3 min-w-0">
                        <SafeImage
                          src={p.imageUrl}
                          alt={p.name}
                          className="w-10 h-10 rounded-lg object-cover border border-slate-200 shrink-0 bg-white"
                          fallbackClassName="w-10 h-10 rounded-lg shrink-0"
                          iconClassName="w-4 h-4 text-slate-400"
                        />
                        <div className="min-w-0">
                          <div className="font-semibold text-[#0F172A] break-words">{p.name}</div>
                          <div className="text-[11.5px] text-[#64748B]">
                            {p.sku} · {p.category}{p.vendorName ? ` · ${p.vendorName}` : ''}
                          </div>
                        </div>
                      </div>
                    </td>
                    <td className="py-3.5 px-3 text-right tabular-nums whitespace-nowrap">
                      {isEditing ? (
                        <input
                          type="number"
                          step="any"
                          value={editBuy}
                          onChange={(e) => setEditBuy(e.target.value)}
                          className="w-24 rounded-lg border border-slate-300 px-2 py-1 text-right bg-white"
                        />
                      ) : (
                        formatMoney(p.buyPrice, currency, exchangeRate)
                      )}
                    </td>
                    <td className="py-3.5 px-3 text-right tabular-nums whitespace-nowrap">
                      {isEditing ? (
                        <input
                          type="number"
                          step="any"
                          value={editSell}
                          onChange={(e) => setEditSell(e.target.value)}
                          className="w-24 rounded-lg border border-slate-300 px-2 py-1 text-right bg-white"
                        />
                      ) : (
                        formatMoney(p.sellPrice, currency, exchangeRate)
                      )}
                    </td>
                    <td className="py-3.5 px-3 text-right tabular-nums whitespace-nowrap">
                      <div className={`font-bold ${unitProfit >= 0 ? 'text-[#16A34A]' : 'text-[#DC2626]'}`}>
                        {formatMoney(unitProfit, currency, exchangeRate)}
                      </div>
                      <div className="text-[11px] text-[#64748B]">{marginPct.toFixed(1)}% margin</div>
                    </td>
                    <td className="py-3.5 px-3 text-right font-bold text-[#0F172A] tabular-nums">
                      {isEditing ? (
                        <input
                          type="number"
                          value={editStock}
                          onChange={(e) => setEditStock(e.target.value)}
                          className="w-20 rounded-lg border border-slate-300 px-2 py-1 text-right bg-white"
                        />
                      ) : (
                        p.stock
                      )}
                    </td>
                    <td className="py-3.5 px-3">
                      <StatusLabel status={statusLabel} />
                    </td>
                    <td className="py-3.5 pl-3 text-right whitespace-nowrap space-x-1">
                      {isEditing ? (
                        <>
                          <button
                            type="button"
                            onClick={() => saveEdit(p)}
                            className="rounded-lg bg-[#0F766E] p-1.5 text-white cursor-pointer"
                          >
                            <Check className="w-3.5 h-3.5" />
                          </button>
                          <button
                            type="button"
                            onClick={() => setEditingId(null)}
                            className="rounded-lg border border-slate-200 bg-white p-1.5 text-[#64748B] cursor-pointer"
                          >
                            <X className="w-3.5 h-3.5" />
                          </button>
                        </>
                      ) : (
                        <>
                          <button
                            type="button"
                            onClick={() => onUpdateProduct(p.id, { stock: p.stock + 10 })}
                            title="Restock +10"
                            className="inline-flex items-center gap-1 rounded-xl border border-teal-200 bg-teal-50 px-2.5 py-1 text-[11.5px] font-semibold text-[#0F766E] hover:bg-teal-100 cursor-pointer"
                          >
                            <PackagePlus className="w-3.5 h-3.5" /> +10
                          </button>
                          <button
                            type="button"
                            onClick={() => startEdit(p)}
                            title="Edit product"
                            className="rounded-lg p-1.5 text-[#64748B] hover:bg-slate-100 cursor-pointer"
                          >
                            <Pencil className="w-4 h-4" />
                          </button>
                          <button
                            type="button"
                            onClick={() => onDeleteProduct(p.id)}
                            title="Delete product"
                            className="rounded-lg p-1.5 text-[#94A3B8] hover:bg-red-50 hover:text-[#DC2626] cursor-pointer"
                          >
                            <Trash2 className="w-4 h-4" />
                          </button>
                        </>
                      )}
                    </td>
                  </tr>
                );
              })}
              {products.length === 0 && (
                <tr>
                  <td colSpan={7} className="py-12 text-center text-[#94A3B8]">
                    No products in inventory yet. Click <strong className="text-[#0F172A]">+ Add New Product</strong> above to begin.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </section>

      {/* Add New Product Modal */}
      <Modal
        open={modalOpen}
        title="Add New Product"
        subtitle="Buy and sell pricing automatically calculates profit margin."
        onClose={() => setModalOpen(false)}
      >
        <form onSubmit={handleSubmit} className="space-y-4">
          <div>
            <label className="block text-[12px] font-semibold text-[#334155] mb-1.5">Product Name</label>
            <input
              required
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="e.g. Smart POS Terminal"
              className="bk-input"
            />
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
            <div>
              <label className="block text-[12px] font-semibold text-[#334155] mb-1.5">SKU</label>
              <input value={sku} onChange={(e) => setSku(e.target.value)} placeholder="Auto generated" className="bk-input" />
            </div>
            <div>
              <label className="block text-[12px] font-semibold text-[#334155] mb-1.5">Category</label>
              <input value={category} onChange={(e) => setCategory(e.target.value)} className="bk-input" />
            </div>
          </div>
          <div>
            <label className="block text-[12px] font-semibold text-[#334155] mb-1.5">Vendor Name (Optional)</label>
            <input value={vendorName} onChange={(e) => setVendorName(e.target.value)} placeholder="Supplier / distributor name" className="bk-input" />
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
            <div>
              <label className="block text-[12px] font-semibold text-[#334155] mb-1.5">Buy Price ({getCurrencySymbol(currency)})</label>
              <input type="number" min="0" step="any" required value={buyPrice} onChange={(e) => setBuyPrice(e.target.value)} className="bk-input tabular-nums" />
            </div>
            <div>
              <label className="block text-[12px] font-semibold text-[#334155] mb-1.5">Sell Price ({getCurrencySymbol(currency)})</label>
              <input type="number" min="0" step="any" required value={sellPrice} onChange={(e) => setSellPrice(e.target.value)} className="bk-input tabular-nums" />
            </div>
          </div>
          {currency === 'USD' && (Number(buyPrice) > 0 || Number(sellPrice) > 0) && (
            <p className="text-[10.5px] text-[#64748B] tabular-nums">
              Saved in PKR — Buy: {formatRawMoney(convertDisplayToPkr(Number(buyPrice) || 0, 'USD', exchangeRate), 'Rs')} · Sell: {formatRawMoney(convertDisplayToPkr(Number(sellPrice) || 0, 'USD', exchangeRate), 'Rs')}
            </p>
          )}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
            <div>
              <label className="block text-[12px] font-semibold text-[#334155] mb-1.5">Opening Stock</label>
              <input type="number" min="0" required value={stock} onChange={(e) => setStock(e.target.value)} className="bk-input tabular-nums" />
            </div>
            <div>
              <label className="block text-[12px] font-semibold text-[#334155] mb-1.5">Low Stock Alert At</label>
              <input type="number" min="0" value={reorderThreshold} onChange={(e) => setReorderThreshold(e.target.value)} className="bk-input tabular-nums" />
            </div>
          </div>

          <ProofUpload
            label="Product Image (Optional)"
            folder="products"
            value={imageUrl}
            onChange={setImageUrl}
          />

          {buyPrice && sellPrice && (
            <div className="rounded-xl bg-teal-50/70 border border-teal-100 px-4 py-3 flex justify-between text-[13px] tabular-nums">
              <span className="text-[#475569] font-medium">Calculated Unit Profit</span>
              <span className={`font-bold ${Number(sellPrice) - Number(buyPrice) >= 0 ? 'text-[#16A34A]' : 'text-[#DC2626]'}`}>
                {formatRawMoney(Number(sellPrice) - Number(buyPrice), currency)} (
                {Number(sellPrice) > 0
                  ? (((Number(sellPrice) - Number(buyPrice)) / Number(sellPrice)) * 100).toFixed(1)
                  : '0'}
                %)
              </span>
            </div>
          )}

          {formError && <p className="text-[12px] font-medium text-[#DC2626]">{formError}</p>}

          <div className="flex justify-end gap-2.5 pt-2 border-t border-slate-100">
            <button type="button" onClick={() => setModalOpen(false)} className="rounded-xl border border-slate-200 px-4 py-2 text-[13px] font-semibold text-[#64748B] cursor-pointer">
              Cancel
            </button>
            <button type="submit" disabled={saving} className="bk-btn-primary px-5 py-2 text-[13px] font-semibold disabled:opacity-60 cursor-pointer">
              {saving ? 'Saving...' : 'Save Product'}
            </button>
          </div>
        </form>
      </Modal>
    </div>
  );
};

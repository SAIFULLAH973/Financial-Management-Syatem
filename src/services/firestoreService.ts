import {
  collection,
  doc,
  getDoc,
  getDocs,
  limit,
  query,
  serverTimestamp,
  setDoc,
  updateDoc,
  deleteDoc,
  where,
  writeBatch,
  increment,
} from 'firebase/firestore';
import { db, handleFirestoreError, OperationType } from '../firebase';
import {
  CashSaleRecord,
  DEFAULT_EXPENSE_CATEGORIES,
  ExpenseRecord,
  ExpenseStatus,
  PaymentMethod,
  ProductRecord,
  VendorPaymentRecord,
  VendorRecord,
  WorkspaceSettings,
} from '../types/finance';
import {
  cacheCurrencyConfig,
  generateSafeId,
  getTodayISO,
  loadCachedCurrencyConfig,
} from '../utils/formatters';
import { DEFAULT_BRAND_LOGO_URL } from './cloudinaryService';
import { enqueueOfflineUpload } from './offlineDb';

function isCurrentlyOffline(): boolean {
  return typeof navigator !== 'undefined' && !navigator.onLine;
}

/**
 * Firestore persists writes synchronously into IndexedDB cache and fires onSnapshot
 * immediately. When offline, the server ACK promise stays pending until connectivity
 * returns, so resolve right after local enqueue so UI modals close immediately.
 */
async function commitOfflineSafe(writePromise: Promise<void>): Promise<void> {
  if (isCurrentlyOffline()) {
    writePromise.catch(() => {
      // Retained in Firestore persistent local cache for silent retry on reconnect.
    });
    await new Promise((resolve) => setTimeout(resolve, 60));
    return;
  }
  await writePromise;
}

async function queueProofIfOffline(
  uid: string,
  docPath: string,
  fieldName: string,
  dataUrl: string | undefined,
  prefix: string
): Promise<void> {
  if (!dataUrl || !dataUrl.startsWith('data:')) return;
  if (!isCurrentlyOffline()) return;
  await enqueueOfflineUpload({
    ownerId: uid,
    docPath,
    fieldName,
    storagePath: `users/${uid}/${prefix}/${Date.now()}_${Math.random().toString(36).slice(2, 8)}.jpg`,
    dataUrl,
  });
}

export function buildDefaultWorkspace(uid: string): WorkspaceSettings {
  const cfg = loadCachedCurrencyConfig();
  return {
    ownerId: uid,
    businessName: 'BrandKrafte',
    logoDataUrl: DEFAULT_BRAND_LOGO_URL,
    currency: cfg.currency,
    exchangeRate: cfg.exchangeRate,
    exchangeRateUpdatedAt: cfg.exchangeRateUpdatedAt,
    exchangeRateSource: cfg.exchangeRateSource,
    enabledPaymentMethods: ['Cash', 'JazzCash', 'EasyPaisa', 'Bank Transfer'],
    customExpenseCategories: [...DEFAULT_EXPENSE_CATEGORIES],
    openingCash: 54210,
    openingBank: 255000,
    openingWallets: 36460,
  };
}

export async function ensureWorkspaceExists(uid: string): Promise<void> {
  const path = `users/${uid}`;
  try {
    const ref = doc(db, 'users', uid);
    let exists = false;
    try {
      const snap = await getDoc(ref);
      exists = snap.exists();
    } catch (readErr) {
      if (isCurrentlyOffline()) return;
      throw readErr;
    }
    if (!exists) {
      const cfg = loadCachedCurrencyConfig();
      const docPayload: Record<string, unknown> = {
        ownerId: uid,
        businessName: 'BrandKrafte',
        logoDataUrl: DEFAULT_BRAND_LOGO_URL,
        currency: cfg.currency,
        exchangeRate: cfg.exchangeRate,
        exchangeRateSource: cfg.exchangeRateSource,
        enabledPaymentMethods: ['Cash', 'JazzCash', 'EasyPaisa', 'Bank Transfer'],
        customExpenseCategories: [...DEFAULT_EXPENSE_CATEGORIES],
        openingCash: 54210,
        openingBank: 255000,
        openingWallets: 36460,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      };
      if (cfg.exchangeRateUpdatedAt) {
        docPayload.exchangeRateUpdatedAt = cfg.exchangeRateUpdatedAt;
      }
      await commitOfflineSafe(setDoc(ref, docPayload));
    }
  } catch (err) {
    if (isCurrentlyOffline()) return;
    handleFirestoreError(err, OperationType.WRITE, path);
  }
}

export async function updateWorkspaceSettings(
  uid: string,
  patch: Partial<Omit<WorkspaceSettings, 'ownerId' | 'createdAt' | 'updatedAt'>>
): Promise<void> {
  const path = `users/${uid}`;
  try {
    if (
      patch.currency !== undefined ||
      patch.exchangeRate !== undefined ||
      patch.exchangeRateUpdatedAt !== undefined ||
      patch.exchangeRateSource !== undefined
    ) {
      cacheCurrencyConfig({
        currency: patch.currency,
        exchangeRate: patch.exchangeRate,
        exchangeRateUpdatedAt: patch.exchangeRateUpdatedAt,
        exchangeRateSource: patch.exchangeRateSource,
      });
    }
    await ensureWorkspaceExists(uid);
    if (patch.logoDataUrl) {
      await queueProofIfOffline(uid, path, 'logoDataUrl', patch.logoDataUrl, 'logos');
    }
    const ref = doc(db, 'users', uid);
    await commitOfflineSafe(
      updateDoc(ref, {
        ...patch,
        updatedAt: serverTimestamp(),
      })
    );
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, path);
  }
}

export async function createProduct(
  uid: string,
  input: Omit<ProductRecord, 'id' | 'ownerId' | 'createdAt' | 'updatedAt'>
): Promise<string> {
  const id = generateSafeId('prod');
  const path = `users/${uid}/products/${id}`;
  try {
    const prodPayload: Record<string, unknown> = {
      ownerId: uid,
      sku: input.sku.trim().slice(0, 40),
      name: input.name.trim().slice(0, 100),
      category: input.category.trim().slice(0, 60) || 'General',
      buyPrice: Math.max(0, Number(input.buyPrice) || 0),
      sellPrice: Math.max(0, Number(input.sellPrice) || 0),
      stock: Math.max(0, Number(input.stock) || 0),
      reorderThreshold: Math.max(0, Number(input.reorderThreshold) || 5),
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    };
    if (input.vendorName && input.vendorName.trim()) {
      prodPayload.vendorName = input.vendorName.trim().slice(0, 100);
    }
    if (input.imageUrl && input.imageUrl.trim()) {
      prodPayload.imageUrl = input.imageUrl.trim();
    }
    await commitOfflineSafe(setDoc(doc(db, 'users', uid, 'products', id), prodPayload));
    return id;
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, path);
  }
}

export async function updateProduct(
  uid: string,
  productId: string,
  patch: Partial<Omit<ProductRecord, 'id' | 'ownerId' | 'createdAt' | 'updatedAt'>>
): Promise<void> {
  const path = `users/${uid}/products/${productId}`;
  try {
    await commitOfflineSafe(
      updateDoc(doc(db, 'users', uid, 'products', productId), {
        ...patch,
        updatedAt: serverTimestamp(),
      })
    );
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, path);
  }
}

export async function deleteProduct(uid: string, productId: string): Promise<void> {
  const path = `users/${uid}/products/${productId}`;
  try {
    await commitOfflineSafe(deleteDoc(doc(db, 'users', uid, 'products', productId)));
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, path);
  }
}

/**
 * Atomic Cash Sale Transaction:
 * Writes sale record with serverTimestamp() AND decrements Inventory product stock atomically.
 */
export async function recordCashSale(
  uid: string,
  product: ProductRecord,
  input: {
    sellPrice: number;
    quantity: number;
    discount: number;
    paymentMethod: PaymentMethod;
    proofImage?: string;
    notes?: string;
    saleDate?: string;
    invoiceNo?: string;
    customerName?: string;
  }
): Promise<string> {
  const saleId = generateSafeId('sale');
  const path = `users/${uid}/sales/${saleId}`;
  const totalAmount = Math.max(0, input.sellPrice * input.quantity - input.discount);
  const profit = totalAmount - product.buyPrice * input.quantity;

  const payload: Record<string, unknown> = {
    ownerId: uid,
    productId: product.id,
    productName: product.name.slice(0, 100),
    buyPrice: Number(product.buyPrice),
    sellPrice: Number(input.sellPrice),
    quantity: Number(input.quantity),
    discount: Number(input.discount) || 0,
    totalAmount,
    profit,
    paymentMethod: input.paymentMethod,
    saleDate: input.saleDate || getTodayISO(),
    createdAt: serverTimestamp(),
  };

  if (input.invoiceNo && input.invoiceNo.trim()) {
    payload.invoiceNo = input.invoiceNo.trim().slice(0, 60);
  }
  if (input.customerName && input.customerName.trim()) {
    payload.customerName = input.customerName.trim().slice(0, 100);
  }
  if (input.proofImage) payload.proofImage = input.proofImage;
  if (input.notes && input.notes.trim()) payload.notes = input.notes.trim().slice(0, 300);

  try {
    await queueProofIfOffline(uid, path, 'proofImage', input.proofImage, 'sales-proofs');
    const batch = writeBatch(db);
    batch.set(doc(db, 'users', uid, 'sales', saleId), payload);
    batch.update(doc(db, 'users', uid, 'products', product.id), {
      stock: increment(-input.quantity),
      updatedAt: serverTimestamp(),
    });
    await commitOfflineSafe(batch.commit());
    return saleId;
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, path);
  }
}

export async function deleteCashSale(uid: string, sale: CashSaleRecord): Promise<void> {
  const path = `users/${uid}/sales/${sale.id}`;
  try {
    const batch = writeBatch(db);
    batch.delete(doc(db, 'users', uid, 'sales', sale.id));
    if (sale.productId) {
      const prodRef = doc(db, 'users', uid, 'products', sale.productId);
      let productExists = true;
      try {
        const prodSnap = await getDoc(prodRef);
        productExists = prodSnap.exists();
      } catch {
        productExists = false;
      }
      if (productExists) {
        batch.update(prodRef, {
          stock: increment(sale.quantity),
          updatedAt: serverTimestamp(),
        });
      }
    }
    await commitOfflineSafe(batch.commit());
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, path);
  }
}

export async function createExpense(
  uid: string,
  input: {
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
  }
): Promise<string> {
  const id = generateSafeId('exp');
  const path = `users/${uid}/expenses/${id}`;
  const payload: Record<string, unknown> = {
    ownerId: uid,
    category: input.category.trim().slice(0, 60),
    title: input.title.trim().slice(0, 120),
    amount: Math.max(0, Number(input.amount) || 0),
    fineAmount: Math.max(0, Number(input.fineAmount) || 0),
    date: input.date || getTodayISO(),
    deadline: input.deadline || getTodayISO(),
    status: input.status,
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  };

  if (input.status !== 'Unpaid') {
    payload.paymentMethod = input.paymentMethod || 'Cash';
    payload.paidAtDate = getTodayISO();
  }
  if (input.billNo && input.billNo.trim()) {
    payload.billNo = input.billNo.trim().slice(0, 60);
  }
  if (input.paidTo && input.paidTo.trim()) {
    payload.paidTo = input.paidTo.trim().slice(0, 100);
  }
  if (input.proofImage) payload.proofImage = input.proofImage;
  if (input.notes && input.notes.trim()) payload.notes = input.notes.trim().slice(0, 300);

  try {
    await queueProofIfOffline(uid, path, 'proofImage', input.proofImage, 'expense-proofs');
    await commitOfflineSafe(setDoc(doc(db, 'users', uid, 'expenses', id), payload));
    return id;
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, path);
  }
}

export async function payExpenseBill(
  uid: string,
  expense: ExpenseRecord,
  input: {
    status: 'Paid' | 'Late Paid';
    fineAmount: number;
    paymentMethod: PaymentMethod;
    proofImage?: string;
    notes?: string;
  }
): Promise<void> {
  const path = `users/${uid}/expenses/${expense.id}`;
  const patch: Record<string, unknown> = {
    status: input.status,
    fineAmount: Math.max(0, Number(input.fineAmount) || 0),
    paymentMethod: input.paymentMethod,
    paidAtDate: getTodayISO(),
    updatedAt: serverTimestamp(),
  };
  if (input.proofImage) patch.proofImage = input.proofImage;
  if (input.notes && input.notes.trim()) patch.notes = input.notes.trim().slice(0, 300);

  try {
    await queueProofIfOffline(uid, path, 'proofImage', input.proofImage, 'expense-proofs');
    await commitOfflineSafe(updateDoc(doc(db, 'users', uid, 'expenses', expense.id), patch));
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, path);
  }
}

export async function deleteExpense(uid: string, expenseId: string): Promise<void> {
  const path = `users/${uid}/expenses/${expenseId}`;
  try {
    await commitOfflineSafe(deleteDoc(doc(db, 'users', uid, 'expenses', expenseId)));
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, path);
  }
}

export async function createVendorPayable(
  uid: string,
  input: {
    vendorName: string;
    itemDescription: string;
    totalAmount: number;
    initialPaid: number;
    dueDate: string;
    paymentMethod?: PaymentMethod;
    proofImage?: string;
    phone?: string;
    address?: string;
  }
): Promise<string> {
  const vendorId = generateSafeId('vnd');
  const path = `users/${uid}/vendors/${vendorId}`;
  const total = Math.max(1, Number(input.totalAmount));
  const paid = Math.min(total, Math.max(0, Number(input.initialPaid) || 0));
  const status = paid >= total ? 'Paid' : paid > 0 ? 'Partial' : 'Unpaid';

  try {
    const vendorPayload: Record<string, unknown> = {
      ownerId: uid,
      vendorName: input.vendorName.trim().slice(0, 100),
      itemDescription: input.itemDescription.trim().slice(0, 200),
      totalAmount: total,
      paidAmount: paid,
      dueDate: input.dueDate || getTodayISO(),
      status,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    };
    if (input.phone && input.phone.trim()) {
      vendorPayload.phone = input.phone.trim().slice(0, 40);
    }
    if (input.address && input.address.trim()) {
      vendorPayload.address = input.address.trim().slice(0, 200);
    }
    const batch = writeBatch(db);
    batch.set(doc(db, 'users', uid, 'vendors', vendorId), vendorPayload);

    if (paid > 0) {
      const payId = generateSafeId('vpay');
      const payPath = `users/${uid}/vendors/${vendorId}/payments/${payId}`;
      const payPayload: Record<string, unknown> = {
        ownerId: uid,
        vendorId,
        amount: paid,
        paymentMethod: input.paymentMethod || 'Bank Transfer',
        paymentDate: getTodayISO(),
        notes: 'Initial deposit at purchase',
        createdAt: serverTimestamp(),
      };
      if (input.proofImage) {
        payPayload.proofImage = input.proofImage;
        await queueProofIfOffline(uid, payPath, 'proofImage', input.proofImage, 'vendor-proofs');
      }
      batch.set(doc(db, 'users', uid, 'vendors', vendorId, 'payments', payId), payPayload);
    }

    await commitOfflineSafe(batch.commit());
    return vendorId;
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, path);
  }
}

export async function recordVendorPayment(
  uid: string,
  vendor: VendorRecord,
  input: {
    amount: number;
    paymentMethod: PaymentMethod;
    proofImage?: string;
    notes?: string;
  }
): Promise<void> {
  const payId = generateSafeId('vpay');
  const path = `users/${uid}/vendors/${vendor.id}/payments/${payId}`;
  const remaining = Math.max(0, vendor.totalAmount - vendor.paidAmount);
  if (remaining <= 0) return;
  const amount = Math.min(remaining, Math.max(1, Number(input.amount) || 0));
  const newPaid = vendor.paidAmount + amount;
  const newStatus = newPaid >= vendor.totalAmount ? 'Paid' : 'Partial';

  const payPayload: Record<string, unknown> = {
    ownerId: uid,
    vendorId: vendor.id,
    amount,
    paymentMethod: input.paymentMethod,
    paymentDate: getTodayISO(),
    createdAt: serverTimestamp(),
  };
  if (input.proofImage) payPayload.proofImage = input.proofImage;
  if (input.notes && input.notes.trim()) payPayload.notes = input.notes.trim().slice(0, 250);

  try {
    await queueProofIfOffline(uid, path, 'proofImage', input.proofImage, 'vendor-proofs');
    const batch = writeBatch(db);
    batch.set(doc(db, 'users', uid, 'vendors', vendor.id, 'payments', payId), payPayload);
    batch.update(doc(db, 'users', uid, 'vendors', vendor.id), {
      paidAmount: newPaid,
      status: newStatus,
      updatedAt: serverTimestamp(),
    });
    await commitOfflineSafe(batch.commit());
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, path);
  }
}

export async function listVendorPayments(
  uid: string,
  vendorId: string
): Promise<VendorPaymentRecord[]> {
  const path = `users/${uid}/vendors/${vendorId}/payments`;
  try {
    const q = query(
      collection(db, 'users', uid, 'vendors', vendorId, 'payments'),
      where('ownerId', '==', uid),
      limit(50)
    );
    const snap = await getDocs(q);
    return snap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<VendorPaymentRecord, 'id'>) }));
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, path);
  }
}

export async function listAllVendorPayments(
  uid: string,
  vendorIds: string[]
): Promise<VendorPaymentRecord[]> {
  if (vendorIds.length === 0) return [];
  const results = await Promise.all(
    vendorIds.map(async (vendorId) => {
      try {
        const q = query(
          collection(db, 'users', uid, 'vendors', vendorId, 'payments'),
          where('ownerId', '==', uid),
          limit(200)
        );
        const snap = await getDocs(q);
        return snap.docs.map((d) => ({
          id: d.id,
          ...(d.data() as Omit<VendorPaymentRecord, 'id'>),
        }));
      } catch {
        return [] as VendorPaymentRecord[];
      }
    })
  );
  return results
    .flat()
    .sort((a, b) => (b.paymentDate || '').localeCompare(a.paymentDate || ''));
}

export async function acknowledgeNotification(uid: string, notifKey: string): Promise<void> {
  const safeId = notifKey.replace(/[^a-zA-Z0-9_-]/g, '_').slice(0, 120);
  const path = `users/${uid}/notificationAcks/${safeId}`;
  try {
    await commitOfflineSafe(
      setDoc(doc(db, 'users', uid, 'notificationAcks', safeId), {
        ownerId: uid,
        notifKey: notifKey.slice(0, 140),
        seenAt: serverTimestamp(),
      })
    );
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, path);
  }
}

/**
 * Explicit user-triggered sample data loader (<= 10 docs total per rules recommendation).
 */
export async function loadSampleBusinessData(uid: string): Promise<void> {
  const today = new Date();
  const daysOffset = (offset: number) => {
    const d = new Date(today);
    d.setDate(d.getDate() + offset);
    return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
  };

  try {
    const p1 = 'sample_pos_terminal';
    const p2 = 'sample_rfid_tags';
    const p3 = 'sample_thermal_rolls';
    const p4 = 'sample_barcode_scanner';

    // Step 1: Products first (so sales exist() check succeeds)
    const prodBatch = writeBatch(db);
    prodBatch.set(doc(db, 'users', uid, 'products', p1), {
      ownerId: uid,
      sku: 'BK-POS-101',
      name: 'Smart POS Terminal Pro',
      category: 'Hardware',
      buyPrice: 28000,
      sellPrice: 42000,
      stock: 4,
      reorderThreshold: 6,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    prodBatch.set(doc(db, 'users', uid, 'products', p2), {
      ownerId: uid,
      sku: 'BK-RFD-204',
      name: 'RFID Inventory Tag Pack',
      category: 'Accessories',
      buyPrice: 1200,
      sellPrice: 2100,
      stock: 28,
      reorderThreshold: 10,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    prodBatch.set(doc(db, 'users', uid, 'products', p3), {
      ownerId: uid,
      sku: 'BK-THM-309',
      name: 'Thermal Receipt Paper Box',
      category: 'Consumables',
      buyPrice: 2400,
      sellPrice: 3600,
      stock: 5,
      reorderThreshold: 8,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    prodBatch.set(doc(db, 'users', uid, 'products', p4), {
      ownerId: uid,
      sku: 'BK-SCN-412',
      name: 'Wireless Barcode Scanner',
      category: 'Hardware',
      buyPrice: 8500,
      sellPrice: 13500,
      stock: 16,
      reorderThreshold: 5,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    await prodBatch.commit();

    // Step 2: Sample Cash Sales, Expenses & Vendor
    const dataBatch = writeBatch(db);
    dataBatch.set(doc(db, 'users', uid, 'sales', 'sample_sale_1'), {
      ownerId: uid,
      productId: p1,
      productName: 'Smart POS Terminal Pro',
      buyPrice: 28000,
      sellPrice: 42000,
      quantity: 2,
      discount: 2000,
      totalAmount: 82000,
      profit: 26000,
      paymentMethod: 'Bank Transfer',
      saleDate: daysOffset(-2),
      createdAt: serverTimestamp(),
    });
    dataBatch.set(doc(db, 'users', uid, 'sales', 'sample_sale_2'), {
      ownerId: uid,
      productId: p4,
      productName: 'Wireless Barcode Scanner',
      buyPrice: 8500,
      sellPrice: 13500,
      quantity: 3,
      discount: 0,
      totalAmount: 40500,
      profit: 15000,
      paymentMethod: 'JazzCash',
      saleDate: daysOffset(-1),
      createdAt: serverTimestamp(),
    });
    dataBatch.set(doc(db, 'users', uid, 'sales', 'sample_sale_3'), {
      ownerId: uid,
      productId: p2,
      productName: 'RFID Inventory Tag Pack',
      buyPrice: 1200,
      sellPrice: 2100,
      quantity: 8,
      discount: 300,
      totalAmount: 16500,
      profit: 6900,
      paymentMethod: 'EasyPaisa',
      saleDate: daysOffset(0),
      createdAt: serverTimestamp(),
    });
    dataBatch.set(doc(db, 'users', uid, 'expenses', 'sample_exp_rent'), {
      ownerId: uid,
      category: 'Rent',
      title: 'Office & Store Lease',
      amount: 35000,
      fineAmount: 0,
      date: daysOffset(-12),
      deadline: daysOffset(-5),
      status: 'Paid',
      paymentMethod: 'Bank Transfer',
      paidAtDate: daysOffset(-6),
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    dataBatch.set(doc(db, 'users', uid, 'expenses', 'sample_exp_util'), {
      ownerId: uid,
      category: 'Utilities',
      title: 'Electricity & Fiber Internet',
      amount: 14500,
      fineAmount: 0,
      date: daysOffset(-4),
      deadline: daysOffset(2),
      status: 'Unpaid',
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    dataBatch.set(doc(db, 'users', uid, 'expenses', 'sample_exp_logistics'), {
      ownerId: uid,
      category: 'Logistics',
      title: 'Courier & Freight Dispatch',
      amount: 9200,
      fineAmount: 800,
      date: daysOffset(-15),
      deadline: daysOffset(-8),
      status: 'Late Paid',
      paymentMethod: 'Cash',
      paidAtDate: daysOffset(-6),
      notes: 'Includes late surcharge',
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    dataBatch.set(doc(db, 'users', uid, 'vendors', 'sample_vendor_1'), {
      ownerId: uid,
      vendorName: 'PakTech Hardware Distributors',
      itemDescription: 'POS Terminals & Barcode Scanners Lot #14',
      totalAmount: 120000,
      paidAmount: 75000,
      dueDate: daysOffset(3),
      status: 'Partial',
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });

    await dataBatch.commit();
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, `users/${uid}`);
  }
}

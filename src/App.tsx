import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  onAuthStateChanged,
  signInWithPopup,
  signOut,
  User,
} from 'firebase/auth';
import {
  collection,
  doc,
  limit,
  onSnapshot,
  query,
  where,
} from 'firebase/firestore';
import {
  LayoutGrid,
  ShoppingBag,
  CircleDollarSign,
  Briefcase,
  Boxes,
  FileSpreadsheet,
  Bell,
  LineChart,
  Settings,
  Menu,
  X,
  LogOut,
  Loader2,
  ShieldCheck,
  RefreshCw,
  Wifi,
  WifiOff,
  CloudUpload,
} from 'lucide-react';
import { auth, db, googleProvider, handleFirestoreError, OperationType, syncPendingWrites } from './firebase';
import {
  loadActiveModuleId,
  processOfflineUploadQueue,
  saveActiveModuleId,
  subscribeUploadQueueCount,
} from './services/offlineDb';
import { useOnlineStatus } from './hooks/useOnlineStatus';
import { UnsavedChangesProvider } from './hooks/useUnsavedChanges';
import { PWAInstallButton } from './components/PWAInstallButton';
import { PWAUpdatePrompt } from './components/PWAUpdatePrompt';
import {
  CashSaleRecord,
  CurrencyCode,
  DEFAULT_EXPENSE_CATEGORIES,
  ExchangeRateSource,
  ExpenseRecord,
  NavModuleId,
  ProductRecord,
  SmartNotificationItem,
  ToastNotice,
  VendorRecord,
  WorkspaceSettings,
} from './types/finance';
import {
  acknowledgeNotification,
  buildDefaultWorkspace,
  createExpense,
  createProduct,
  createVendorPayable,
  deleteCashSale,
  deleteExpense,
  deleteProduct,
  ensureWorkspaceExists,
  listAllVendorPayments,
  listVendorPayments,
  loadSampleBusinessData,
  payExpenseBill,
  recordCashSale,
  recordVendorPayment,
  updateProduct,
  updateWorkspaceSettings,
} from './services/firestoreService';
import {
  cacheCurrencyConfig,
  daysUntil,
  formatDisplayDate,
  formatExchangeRateLabel,
  formatMoney,
  getCurrencyFullLabel,
  getTodayISO,
  loadCachedCurrencyConfig,
  normalizeExchangeRate,
  setActiveExchangeRate,
} from './utils/formatters';
import { BrandLogo } from './components/BrandLogo';
import { DEFAULT_BRAND_LOGO_URL } from './services/cloudinaryService';
import { DashboardView } from './components/views/DashboardView';
import { SalesView } from './components/views/SalesView';
import { ExpensesView } from './components/views/ExpensesView';
import { VendorsView } from './components/views/VendorsView';
import { InventoryView } from './components/views/InventoryView';
import { ReportingView } from './components/views/ReportingView';
import { NotificationsView } from './components/views/NotificationsView';
import { AnalyticsView } from './components/views/AnalyticsView';
import { SettingsView } from './components/views/SettingsView';

const NAV_ITEMS: {
  id: NavModuleId;
  label: string;
  title: string;
  icon: React.ComponentType<{ className?: string }>;
}[] = [
  { id: 'dashboard', label: 'Dashboard', title: 'Dashboard', icon: LayoutGrid },
  { id: 'sales', label: 'Sales Management', title: 'Sales Management', icon: ShoppingBag },
  { id: 'expenses', label: 'Expense Tracking', title: 'Expense Tracking', icon: CircleDollarSign },
  { id: 'vendors', label: 'Vendor Payables', title: 'Vendor Payables', icon: Briefcase },
  { id: 'inventory', label: 'Inventory & Margin', title: 'Inventory & Profit Margin', icon: Boxes },
  { id: 'reporting', label: 'Reporting', title: 'Financial Reporting', icon: FileSpreadsheet },
  { id: 'notifications', label: 'Notifications', title: 'Notifications', icon: Bell },
  { id: 'analytics', label: 'Analytics / Profits', title: 'Analytics & Profits', icon: LineChart },
  { id: 'settings', label: 'Account Settings', title: 'Account Settings', icon: Settings },
];

class ErrorBoundary extends React.Component<
  { children: React.ReactNode },
  { hasError: boolean; message: string }
> {
  constructor(props: { children: React.ReactNode }) {
    super(props);
    this.state = { hasError: false, message: '' };
  }
  static getDerivedStateFromError(error: Error) {
    return { hasError: true, message: error.message };
  }
  render() {
    if (this.state.hasError) {
      return (
        <div className="min-h-screen flex items-center justify-center bg-[#F8FAFC] p-6">
          <div className="max-w-md w-full bk-card p-7 text-center space-y-4">
            <h2 className="font-display text-[19px] font-bold text-[#0F172A]">
              Something went wrong
            </h2>
            <p className="text-[13px] text-[#64748B] break-words">
              {this.state.message || 'An unexpected error occurred.'}
            </p>
            <button
              type="button"
              onClick={() => window.location.reload()}
              className="bk-btn-primary px-5 py-2.5 text-[13px] font-semibold cursor-pointer"
            >
              Reload Application
            </button>
          </div>
        </div>
      );
    }
    return this.props.children;
  }
}

function BrandKrafteApp() {
  const [authReady, setAuthReady] = useState(false);
  const [user, setUser] = useState<User | null>(null);
  const [signingIn, setSigningIn] = useState(false);
  const [authError, setAuthError] = useState<string | null>(null);

  const isOnline = useOnlineStatus();
  const [activeModule, setActiveModule] = useState<NavModuleId>('dashboard');
  const [routeRestored, setRouteRestored] = useState(false);
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [loadingSample, setLoadingSample] = useState(false);
  const [manualSyncing, setManualSyncing] = useState(false);
  const [queuedUploads, setQueuedUploads] = useState(0);
  const [snapshotMeta, setSnapshotMeta] = useState<
    Record<string, { fromCache: boolean; hasPendingWrites: boolean }>
  >({});
  const [toasts, setToasts] = useState<ToastNotice[]>([]);

  // Restore last visited page from IndexedDB on refresh/reopen (never force redirect to dashboard)
  useEffect(() => {
    let mounted = true;
    void loadActiveModuleId().then((saved) => {
      if (!mounted) return;
      if (saved && NAV_ITEMS.some((n) => n.id === saved)) {
        setActiveModule(saved as NavModuleId);
      }
      setRouteRestored(true);
    });
    return () => {
      mounted = false;
    };
  }, []);

  useEffect(() => {
    if (!routeRestored) return;
    void saveActiveModuleId(activeModule);
  }, [activeModule, routeRestored]);

  // Track queued offline photo/document uploads in IndexedDB
  useEffect(() => {
    return subscribeUploadQueueCount(setQueuedUploads);
  }, []);

  // Firestore Live State
  const initialCurrencyCfg = useMemo(() => loadCachedCurrencyConfig(), []);
  const [workspace, setWorkspace] = useState<WorkspaceSettings | null>(null);
  const [liveCurrency, setLiveCurrency] = useState<CurrencyCode>(initialCurrencyCfg.currency);
  const [liveExchangeRate, setLiveExchangeRate] = useState<number>(initialCurrencyCfg.exchangeRate);
  const [liveRateUpdatedAt, setLiveRateUpdatedAt] = useState<string | undefined>(
    initialCurrencyCfg.exchangeRateUpdatedAt
  );
  const [liveRateSource, setLiveRateSource] = useState<ExchangeRateSource>(
    initialCurrencyCfg.exchangeRateSource
  );
  const [products, setProducts] = useState<ProductRecord[]>([]);
  const [sales, setSales] = useState<CashSaleRecord[]>([]);
  const [expenses, setExpenses] = useState<ExpenseRecord[]>([]);
  const [vendors, setVendors] = useState<VendorRecord[]>([]);
  const [seenKeys, setSeenKeys] = useState<Set<string>>(new Set());

  const pushToast = (
    title: string,
    detail?: string,
    tone: ToastNotice['tone'] = 'success'
  ) => {
    const id = `toast-${Date.now()}-${Math.random()}`;
    setToasts((prev) => [...prev.slice(-2), { id, title, detail, tone }]);
    setTimeout(() => setToasts((prev) => prev.filter((t) => t.id !== id)), 3500);
  };

  const updateMeta = (key: string, fromCache: boolean, hasPendingWrites: boolean) => {
    setSnapshotMeta((prev) => {
      const cur = prev[key];
      if (cur && cur.fromCache === fromCache && cur.hasPendingWrites === hasPendingWrites) {
        return prev;
      }
      return { ...prev, [key]: { fromCache, hasPendingWrites } };
    });
  };

  // Auth listener
  useEffect(() => {
    const unsub = onAuthStateChanged(auth, async (u) => {
      setUser(u);
      if (u) {
        try {
          await ensureWorkspaceExists(u.uid);
        } catch (err) {
          console.error(err);
        }
      } else {
        setWorkspace(null);
        setProducts([]);
        setSales([]);
        setExpenses([]);
        setVendors([]);
        setSeenKeys(new Set());
      }
      setAuthReady(true);
    });
    return unsub;
  }, []);

  // Firestore real-time listeners gated on authReady && user?.uid (with metadata changes for sync status)
  const uid = user?.uid;

  // Automatically flush queued offline photo/document uploads when back online
  useEffect(() => {
    if (!uid || !isOnline) return;
    void processOfflineUploadQueue(uid).then((count) => {
      if (count > 0) {
        pushToast('Offline Files Synced', `${count} queued receipt/image(s) uploaded.`);
      }
    });
  }, [uid, isOnline]);

  useEffect(() => {
    if (!authReady || !uid) return;

    const unsubWs = onSnapshot(
      doc(db, 'users', uid),
      { includeMetadataChanges: true },
      (snap) => {
        updateMeta('workspace', snap.metadata.fromCache, snap.metadata.hasPendingWrites);
        if (snap.exists()) {
          const data = snap.data() as WorkspaceSettings;
          setWorkspace(data);
          const nextPatch: Partial<{
            currency: CurrencyCode;
            exchangeRate: number;
            exchangeRateUpdatedAt: string;
            exchangeRateSource: ExchangeRateSource;
          }> = {};
          if (data.currency === 'USD' || data.currency === 'Rs') {
            setLiveCurrency(data.currency);
            nextPatch.currency = data.currency;
          }
          if (typeof data.exchangeRate === 'number' && Number.isFinite(data.exchangeRate) && data.exchangeRate >= 1) {
            const norm = normalizeExchangeRate(data.exchangeRate);
            setLiveExchangeRate(norm);
            setActiveExchangeRate(norm);
            nextPatch.exchangeRate = norm;
          }
          if (typeof data.exchangeRateUpdatedAt === 'string' && data.exchangeRateUpdatedAt) {
            setLiveRateUpdatedAt(data.exchangeRateUpdatedAt);
            nextPatch.exchangeRateUpdatedAt = data.exchangeRateUpdatedAt;
          }
          if (data.exchangeRateSource === 'Auto' || data.exchangeRateSource === 'Manual') {
            setLiveRateSource(data.exchangeRateSource);
            nextPatch.exchangeRateSource = data.exchangeRateSource;
          }
          if (Object.keys(nextPatch).length > 0) {
            cacheCurrencyConfig(nextPatch);
          }
        } else {
          setWorkspace(buildDefaultWorkspace(uid));
        }
      },
      (err) => {
        if (typeof navigator !== 'undefined' && !navigator.onLine) return;
        handleFirestoreError(err, OperationType.GET, `users/${uid}`);
      }
    );

    const unsubProd = onSnapshot(
      query(collection(db, 'users', uid, 'products'), where('ownerId', '==', uid), limit(200)),
      { includeMetadataChanges: true },
      (snap) => {
        updateMeta('products', snap.metadata.fromCache, snap.metadata.hasPendingWrites);
        const list = snap.docs
          .map((d) => ({ id: d.id, ...(d.data() as Omit<ProductRecord, 'id'>) }))
          .sort((a, b) => a.name.localeCompare(b.name));
        setProducts(list);
      },
      (err) => {
        if (typeof navigator !== 'undefined' && !navigator.onLine) return;
        handleFirestoreError(err, OperationType.LIST, `users/${uid}/products`);
      }
    );

    const unsubSales = onSnapshot(
      query(collection(db, 'users', uid, 'sales'), where('ownerId', '==', uid), limit(250)),
      { includeMetadataChanges: true },
      (snap) => {
        updateMeta('sales', snap.metadata.fromCache, snap.metadata.hasPendingWrites);
        const list = snap.docs
          .map((d) => ({ id: d.id, ...(d.data() as Omit<CashSaleRecord, 'id'>) }))
          .sort((a, b) => b.saleDate.localeCompare(a.saleDate));
        setSales(list);
      },
      (err) => {
        if (typeof navigator !== 'undefined' && !navigator.onLine) return;
        handleFirestoreError(err, OperationType.LIST, `users/${uid}/sales`);
      }
    );

    const unsubExpenses = onSnapshot(
      query(collection(db, 'users', uid, 'expenses'), where('ownerId', '==', uid), limit(250)),
      { includeMetadataChanges: true },
      (snap) => {
        updateMeta('expenses', snap.metadata.fromCache, snap.metadata.hasPendingWrites);
        const list = snap.docs
          .map((d) => ({ id: d.id, ...(d.data() as Omit<ExpenseRecord, 'id'>) }))
          .sort((a, b) => b.date.localeCompare(a.date));
        setExpenses(list);
      },
      (err) => {
        if (typeof navigator !== 'undefined' && !navigator.onLine) return;
        handleFirestoreError(err, OperationType.LIST, `users/${uid}/expenses`);
      }
    );

    const unsubVendors = onSnapshot(
      query(collection(db, 'users', uid, 'vendors'), where('ownerId', '==', uid), limit(150)),
      { includeMetadataChanges: true },
      (snap) => {
        updateMeta('vendors', snap.metadata.fromCache, snap.metadata.hasPendingWrites);
        const list = snap.docs
          .map((d) => ({ id: d.id, ...(d.data() as Omit<VendorRecord, 'id'>) }))
          .sort((a, b) => a.dueDate.localeCompare(b.dueDate));
        setVendors(list);
      },
      (err) => {
        if (typeof navigator !== 'undefined' && !navigator.onLine) return;
        handleFirestoreError(err, OperationType.LIST, `users/${uid}/vendors`);
      }
    );

    const unsubAcks = onSnapshot(
      query(collection(db, 'users', uid, 'notificationAcks'), where('ownerId', '==', uid), limit(200)),
      { includeMetadataChanges: true },
      (snap) => {
        updateMeta('acks', snap.metadata.fromCache, snap.metadata.hasPendingWrites);
        setSeenKeys(new Set(snap.docs.map((d) => String(d.data().notifKey || d.id))));
      },
      (err) => {
        if (typeof navigator !== 'undefined' && !navigator.onLine) return;
        handleFirestoreError(err, OperationType.LIST, `users/${uid}/notificationAcks`);
      }
    );

    return () => {
      unsubWs();
      unsubProd();
      unsubSales();
      unsubExpenses();
      unsubVendors();
      unsubAcks();
    };
  }, [authReady, uid]);

  const metaValues = Object.values(snapshotMeta);
  const hasPendingWrites = metaValues.some((m) => m.hasPendingWrites);
  const allFromCache = metaValues.length > 0 && metaValues.every((m) => m.fromCache);
  const syncState: 'offline' | 'syncing' | 'synced' =
    !isOnline
      ? 'offline'
      : hasPendingWrites || queuedUploads > 0 || manualSyncing
      ? 'syncing'
      : 'synced';

  const handleManualSync = async () => {
    if (!isOnline || manualSyncing) return;
    setManualSyncing(true);
    try {
      const uploaded = uid ? await processOfflineUploadQueue(uid) : 0;
      await syncPendingWrites();
      pushToast(
        'Synced',
        uploaded > 0
          ? `All records synced and ${uploaded} queued file(s) uploaded.`
          : 'All changes are up to date.'
      );
    } catch {
      pushToast('Sync Pending', 'Could not reach server right now. Changes stay safe on device.', 'warning');
    } finally {
      setManualSyncing(false);
    }
  };

  const restoredLogoForUidRef = useRef<string | null>(null);
  useEffect(() => {
    if (!uid || !workspace) return;
    if (restoredLogoForUidRef.current === uid) return;
    if ((workspace.logoDataUrl || '').trim()) {
      restoredLogoForUidRef.current = uid;
      return;
    }
    restoredLogoForUidRef.current = uid;
    void updateWorkspaceSettings(uid, { logoDataUrl: DEFAULT_BRAND_LOGO_URL }).catch(() => {
      // Non-fatal: effectiveWorkspace still displays DEFAULT_BRAND_LOGO_URL
    });
  }, [uid, workspace]);

  const effectiveWorkspace: WorkspaceSettings = useMemo(() => {
    setActiveExchangeRate(liveExchangeRate);
    const base = workspace ?? buildDefaultWorkspace(uid || 'guest');
    return {
      ...base,
      logoDataUrl: (base.logoDataUrl || '').trim() || DEFAULT_BRAND_LOGO_URL,
      currency: liveCurrency,
      exchangeRate: liveExchangeRate,
      exchangeRateUpdatedAt: liveRateUpdatedAt,
      exchangeRateSource: liveRateSource,
    };
  }, [workspace, uid, liveCurrency, liveExchangeRate, liveRateUpdatedAt, liveRateSource]);

  const handleCurrencyChange = async (nextCurrency: CurrencyCode) => {
    if (nextCurrency !== 'Rs' && nextCurrency !== 'USD') return;
    setLiveCurrency(nextCurrency);
    cacheCurrencyConfig({ currency: nextCurrency });
    setWorkspace((prev) => (prev ? { ...prev, currency: nextCurrency } : prev));
    pushToast(
      'Currency Updated',
      nextCurrency === 'USD'
        ? `Showing USD (${formatExchangeRateLabel(liveExchangeRate)}).`
        : 'Now displaying original PKR (Rs) amounts.'
    );
    if (uid) {
      try {
        await updateWorkspaceSettings(uid, { currency: nextCurrency });
      } catch {
        pushToast('Currency Sync Pending', 'Saved on this device; will sync when online.', 'warning');
      }
    }
  };

  const handleExchangeRateChange = async (payload: {
    exchangeRate: number;
    exchangeRateUpdatedAt: string;
    exchangeRateSource: ExchangeRateSource;
  }) => {
    const safeRate = normalizeExchangeRate(payload.exchangeRate);
    setLiveExchangeRate(safeRate);
    setActiveExchangeRate(safeRate);
    setLiveRateUpdatedAt(payload.exchangeRateUpdatedAt);
    setLiveRateSource(payload.exchangeRateSource);
    cacheCurrencyConfig({
      exchangeRate: safeRate,
      exchangeRateUpdatedAt: payload.exchangeRateUpdatedAt,
      exchangeRateSource: payload.exchangeRateSource,
    });
    setWorkspace((prev) =>
      prev
        ? {
            ...prev,
            exchangeRate: safeRate,
            exchangeRateUpdatedAt: payload.exchangeRateUpdatedAt,
            exchangeRateSource: payload.exchangeRateSource,
          }
        : prev
    );
    if (uid) {
      try {
        await updateWorkspaceSettings(uid, {
          exchangeRate: safeRate,
          exchangeRateUpdatedAt: payload.exchangeRateUpdatedAt,
          exchangeRateSource: payload.exchangeRateSource,
        });
      } catch {
        pushToast('Rate Sync Pending', 'Rate saved on this device; will sync when online.', 'warning');
      }
    }
  };

  // Smart Notifications Engine
  const notifications: SmartNotificationItem[] = useMemo(() => {
    const currency = effectiveWorkspace.currency || 'Rs';
    const rate = normalizeExchangeRate(effectiveWorkspace.exchangeRate);
    const today = getTodayISO();
    const list: SmartNotificationItem[] = [];

    expenses.forEach((exp) => {
      if (exp.status === 'Unpaid') {
        const daysLeft = daysUntil(exp.deadline);
        if (daysLeft < 0) {
          list.push({
            key: `exp-overdue-${exp.id}-${today}`,
            kind: 'deadline-crossed',
            severity: 'critical',
            title: `Deadline Crossed — ${exp.title}`,
            message: `Bill Not Paid - Deadline: ${formatDisplayDate(exp.deadline)}. ${Math.abs(daysLeft)} day(s) overdue. Status requires Late Paid with Fine.`,
            date: formatDisplayDate(exp.deadline),
            targetModule: 'expenses',
            entityId: exp.id,
            actionLabel: 'Pay with Fine',
            seen: false,
          });
        } else if (daysLeft <= 3) {
          list.push({
            key: `exp-near-${exp.id}-${today}`,
            kind: 'deadline-near',
            severity: 'warning',
            title: `Deadline Near — ${exp.title}`,
            message: `Bill Not Paid - Deadline: ${formatDisplayDate(exp.deadline)} (${daysLeft === 0 ? 'Due Today' : `${daysLeft} day(s) left`}). Upload receipt after paying.`,
            date: formatDisplayDate(exp.deadline),
            targetModule: 'expenses',
            entityId: exp.id,
            actionLabel: 'Pay Bill',
            seen: false,
          });
        } else {
          list.push({
            key: `exp-daily-${exp.id}-${today}`,
            kind: 'bill-unpaid',
            severity: 'info',
            title: `Bill Not Paid — ${exp.title}`,
            message: `Daily Reminder · Amount: ${formatMoney(exp.amount, currency, rate)} · Deadline: ${formatDisplayDate(exp.deadline)}.`,
            date: formatDisplayDate(exp.deadline),
            targetModule: 'expenses',
            entityId: exp.id,
            actionLabel: 'View Bill',
            seen: false,
          });
        }
      } else if (exp.status === 'Late Paid' && exp.fineAmount > 0) {
        const key = `exp-fine-${exp.id}`;
        list.push({
          key,
          kind: 'late-fine',
          severity: 'warning',
          title: `Late Paid with Fine — ${exp.title}`,
          message: `Paid ${formatMoney(exp.amount, currency, rate)} + Fine ${formatMoney(exp.fineAmount, currency, rate)}.`,
          date: formatDisplayDate(exp.paidAtDate || exp.deadline),
          targetModule: 'expenses',
          entityId: exp.id,
          actionLabel: 'Inspect',
          seen: seenKeys.has(key),
        });
      }
    });

    products.forEach((p) => {
      if (p.stock <= p.reorderThreshold) {
        list.push({
          key: `stock-${p.id}`,
          kind: 'low-stock',
          severity: p.stock === 0 ? 'critical' : 'warning',
          title: p.stock === 0 ? `Out of Stock — ${p.name}` : `Low Stock Alert — ${p.name}`,
          message: `${p.stock} unit(s) remaining (minimum threshold: ${p.reorderThreshold}).`,
          targetModule: 'inventory',
          entityId: p.id,
          actionLabel: 'Restock',
          seen: false,
        });
      }
    });

    vendors.forEach((v) => {
      const rem = v.totalAmount - v.paidAmount;
      if (rem > 0) {
        const daysLeft = daysUntil(v.dueDate);
        list.push({
          key: `vendor-${v.id}-${today}`,
          kind: 'vendor-due',
          severity: daysLeft < 0 ? 'critical' : 'warning',
          title: `Vendor Payment Due — ${v.vendorName}`,
          message: `Remaining balance: ${formatMoney(rem, currency, rate)} (${daysLeft < 0 ? `${Math.abs(daysLeft)}d overdue` : `due ${formatDisplayDate(v.dueDate)}`}).`,
          date: formatDisplayDate(v.dueDate),
          targetModule: 'vendors',
          entityId: v.id,
          actionLabel: 'Pay Vendor',
          seen: false,
        });
      }
    });

    return list.sort((a, b) => {
      const rank = { critical: 0, warning: 1, info: 2 };
      return Number(a.seen) - Number(b.seen) || rank[a.severity] - rank[b.severity];
    });
  }, [expenses, products, vendors, effectiveWorkspace.currency, effectiveWorkspace.exchangeRate, seenKeys]);

  const unreadCount = notifications.filter((n) => !n.seen).length;
  const activeNav = NAV_ITEMS.find((n) => n.id === activeModule) ?? NAV_ITEMS[0];

  const [authPopupBlocked, setAuthPopupBlocked] = useState(false);

  const handleGoogleSignIn = async () => {
    setSigningIn(true);
    setAuthError(null);
    setAuthPopupBlocked(false);
    try {
      await signInWithPopup(auth, googleProvider);
    } catch (err) {
      const code =
        err && typeof err === 'object' && 'code' in err
          ? String((err as { code: unknown }).code)
          : '';
      if (code === 'auth/popup-blocked') {
        setAuthPopupBlocked(true);
        setAuthError(
          'Browser ya preview window ne Google sign-in popup block kar diya hai. Address bar se popups allow karein ya neeche diye gaye button se app ko new tab mein khol kar sign in karein.'
        );
      } else if (code === 'auth/popup-closed-by-user' || code === 'auth/cancelled-popup-request') {
        setAuthError('Sign-in popup band ho gaya. Dobara koshish karein.');
      } else if (code === 'auth/unauthorized-domain') {
        setAuthError('Yeh domain Firebase Authorized Domains list mein shamil nahi hai.');
      } else {
        setAuthError(err instanceof Error ? err.message : 'Sign-in cancelled.');
      }
    } finally {
      setSigningIn(false);
    }
  };

  const handleSignOut = async () => {
    await signOut(auth);
  };

  const handleNavigate = (mod: NavModuleId) => {
    setActiveModule(mod);
    setMobileMenuOpen(false);
  };

  const handleLoadSample = async () => {
    if (!uid) return;
    setLoadingSample(true);
    try {
      await loadSampleBusinessData(uid);
      pushToast('Sample Data Loaded', 'Products, cash sales, bills, and vendor payables added.');
    } catch {
      pushToast('Could not load sample data', 'Please verify connection.', 'error');
    } finally {
      setLoadingSample(false);
    }
  };

  // Loading Splash (wait for both auth readiness and restored page ID)
  if (!authReady || !routeRestored) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-[#F8FAFC]">
        <div className="bk-card px-6 py-4 flex items-center gap-3 text-[#0F172A] text-[14px] font-medium">
          <Loader2 className="w-5 h-5 animate-spin text-[#0F766E]" />
          <span>Connecting to BrandKrafte...</span>
        </div>
      </div>
    );
  }

  // Executive Sign-In Screen
  if (!user) {
    return (
      <div className="min-h-screen flex flex-col items-center justify-center bg-[#F8FAFC] px-4 py-10 relative overflow-hidden">
        {/* Subtle ambient accent glows */}
        <div className="pointer-events-none absolute -top-32 -right-32 w-96 h-96 rounded-full bg-teal-500/10 blur-3xl" />
        <div className="pointer-events-none absolute -bottom-32 -left-32 w-96 h-96 rounded-full bg-slate-900/8 blur-3xl" />

        <div className="relative w-full max-w-md bk-card overflow-hidden">
          {/* Deep Navy Accent Top Band */}
          <div className="bk-sidebar px-8 pt-8 pb-7">
            <BrandLogo
              businessName="BrandKrafte"
              logoDataUrl={DEFAULT_BRAND_LOGO_URL}
              tone="light"
              subtitle="FINANCE SUITE"
            />
            <h1 className="font-display text-[22px] font-bold text-white tracking-tight mt-5">
              Finance Management System
            </h1>
            <p className="text-[13px] text-slate-300 leading-relaxed mt-1.5">
              Sign in securely to manage cash sales, live inventory margins, expenses with deadlines & fines, vendor payables, PDF/Excel reports, and profit analytics.
            </p>
          </div>

          <div className="p-8 space-y-5 bg-white">
            <div className="space-y-3">
              <button
                type="button"
                disabled={signingIn}
                onClick={handleGoogleSignIn}
                className="w-full bk-btn-primary inline-flex items-center justify-center gap-2.5 px-4 py-3 text-[13.5px] font-semibold cursor-pointer disabled:opacity-60"
              >
                {signingIn ? (
                  <>
                    <Loader2 className="w-4 h-4 animate-spin" />
                    <span>Signing in...</span>
                  </>
                ) : (
                  <>
                    <ShieldCheck className="w-4 h-4" />
                    <span>Continue with Google</span>
                  </>
                )}
              </button>

              {authError && (
                <div className="rounded-xl border border-red-200 bg-red-50 px-3.5 py-3 text-[12px] text-[#DC2626] space-y-2.5">
                  <p className="leading-relaxed">{authError}</p>
                  {authPopupBlocked && (
                    <a
                      href={typeof window !== 'undefined' ? window.location.href : '/'}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex items-center justify-center rounded-lg bg-white border border-red-200 px-3.5 py-1.5 text-[12px] font-semibold text-[#0F172A] hover:bg-slate-50 transition-colors shadow-xs"
                    >
                      Open App in New Tab
                    </a>
                  )}
                </div>
              )}
            </div>

            <div className="pt-4 border-t border-slate-100 text-[11.5px] text-[#64748B] flex items-center justify-between">
              <span>Real-time Cloud Sync</span>
              <span className="font-medium text-[#0F766E]">Private Owner Ledger</span>
            </div>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-screen flex bg-[#F8FAFC] text-[#0F172A] overflow-x-hidden">
      {mobileMenuOpen && (
        <div
          className="fixed inset-0 z-40 bg-slate-950/55 backdrop-blur-[2px] lg:hidden"
          onClick={() => setMobileMenuOpen(false)}
        />
      )}

      {/* Left Deep Navy Gradient Sidebar (256px) */}
      <aside
        className={`fixed inset-y-0 left-0 z-50 w-[256px] bk-sidebar text-white flex flex-col justify-between transition-transform duration-200 lg:sticky lg:top-0 lg:h-screen lg:translate-x-0 shrink-0 shadow-[4px_0_24px_-12px_rgba(15,23,42,0.45)] ${
          mobileMenuOpen ? 'translate-x-0' : '-translate-x-full'
        }`}
      >
        <div className="flex flex-col min-h-0 flex-1">
          <div className="h-[76px] px-5 flex items-center justify-between border-b border-white/10 shrink-0">
            <button
              type="button"
              onClick={() => handleNavigate('dashboard')}
              className="cursor-pointer min-w-0 text-left"
            >
              <BrandLogo
                businessName={effectiveWorkspace.businessName}
                logoDataUrl={effectiveWorkspace.logoDataUrl}
                tone="light"
                subtitle="FINANCE SUITE"
              />
            </button>
            <button
              type="button"
              onClick={() => setMobileMenuOpen(false)}
              className="lg:hidden rounded-lg p-1.5 text-slate-300 hover:bg-white/10 hover:text-white cursor-pointer"
            >
              <X className="w-4 h-4" />
            </button>
          </div>

          <nav className="flex-1 overflow-y-auto px-3.5 py-5 space-y-1">
            {NAV_ITEMS.map((item) => {
              const Icon = item.icon;
              const isActive = activeModule === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => handleNavigate(item.id)}
                  className={`w-full flex items-center justify-between gap-2 rounded-xl px-3.5 py-2.5 text-[13.5px] font-medium transition-all duration-150 whitespace-nowrap cursor-pointer ${
                    isActive
                      ? 'bg-gradient-to-r from-[#0F766E] to-[#14B8A6] text-white shadow-[0_6px_18px_-4px_rgba(20,184,166,0.52)]'
                      : 'text-slate-300/90 hover:bg-white/[0.07] hover:text-white'
                  }`}
                >
                  <span className="flex items-center gap-3 min-w-0">
                    <Icon
                      className={`w-[18px] h-[18px] shrink-0 ${
                        isActive ? 'text-white' : 'text-slate-400'
                      }`}
                    />
                    <span className="truncate">{item.label}</span>
                  </span>
                  {item.id === 'notifications' && unreadCount > 0 && (
                    <span
                      className={`min-w-[20px] h-[20px] px-1.5 rounded-full text-[11px] font-bold flex items-center justify-center tabular-nums ${
                        isActive
                          ? 'bg-white/25 text-white'
                          : 'bg-[#DC2626] text-white shadow-xs'
                      }`}
                    >
                      {unreadCount}
                    </span>
                  )}
                </button>
              );
            })}
          </nav>
        </div>

        <div className="border-t border-white/10 px-4 py-4 flex items-center justify-between gap-2.5 shrink-0">
          <div className="flex items-center gap-3 min-w-0">
            {user.photoURL ? (
              <img
                src={user.photoURL}
                alt={user.displayName || 'Account'}
                referrerPolicy="no-referrer"
                className="w-9 h-9 rounded-full object-cover ring-2 ring-teal-400/40 shrink-0"
              />
            ) : (
              <div className="w-9 h-9 rounded-full bg-gradient-to-br from-[#0F766E] to-[#14B8A6] text-white flex items-center justify-center text-[13px] font-bold shrink-0">
                {(user.displayName || 'Owner')[0].toUpperCase()}
              </div>
            )}
            <div className="min-w-0 leading-tight">
              <div className="text-[13px] font-semibold text-white truncate">
                {user.displayName || 'Account Owner'}
              </div>
              <div className="text-[11px] text-slate-400 truncate mt-0.5">Finance Manager</div>
            </div>
          </div>
          <button
            type="button"
            onClick={handleSignOut}
            title="Sign out"
            className="rounded-lg p-2 text-slate-400 hover:bg-red-500/15 hover:text-red-300 transition-colors cursor-pointer"
          >
            <LogOut className="w-4 h-4" />
          </button>
        </div>
      </aside>

      {/* Main Content Area */}
      <div className="flex-1 flex flex-col min-w-0 overflow-x-hidden">
        <header className="sticky top-0 z-30 h-[64px] sm:h-[68px] bg-white/95 backdrop-blur-md border-b border-slate-200/80 px-3 sm:px-6 lg:px-8 flex items-center justify-between gap-2 sm:gap-4 shrink-0">
          <div className="flex items-center gap-2 sm:gap-3 min-w-0 flex-1">
            <button
              type="button"
              onClick={() => setMobileMenuOpen(true)}
              className="lg:hidden rounded-xl border border-slate-200 p-2 text-[#0F172A] hover:bg-slate-50 cursor-pointer shrink-0"
            >
              <Menu className="w-4 h-4" />
            </button>
            <div className="min-w-0 leading-tight">
              <h1 className="font-display text-[15.5px] sm:text-[21px] font-bold text-[#0F172A] tracking-tight truncate">
                {activeNav.title}
              </h1>
              <p className="hidden sm:block text-[12px] text-[#64748B] truncate mt-0.5">
                {activeModule === 'dashboard'
                  ? `Welcome back${user.displayName ? `, ${user.displayName.split(' ')[0]}` : ''} — here's your financial overview.`
                  : `${effectiveWorkspace.businessName} · Finance Management System`}
              </p>
            </div>
          </div>

          <div className="flex items-center gap-1.5 sm:gap-2.5 shrink-0">
            {/* Sync / Connectivity Status Pill */}
            <div
              title={
                syncState === 'offline'
                  ? 'Offline — changes are saved in IndexedDB on this device'
                  : syncState === 'syncing'
                  ? 'Uploading pending changes to cloud'
                  : allFromCache
                  ? 'Online — reading cached data while confirming sync'
                  : 'Online — all changes synced'
              }
              className={`hidden md:inline-flex items-center gap-1.5 rounded-full px-3 py-1.5 text-[11.5px] font-semibold border whitespace-nowrap ${
                syncState === 'offline'
                  ? 'bg-amber-50 text-[#B45309] border-amber-200'
                  : syncState === 'syncing'
                  ? 'bg-teal-50 text-[#0F766E] border-teal-200'
                  : 'bg-emerald-50 text-[#15803D] border-emerald-200'
              }`}
            >
              {syncState === 'offline' ? (
                <>
                  <WifiOff className="w-3.5 h-3.5" />
                  <span>Offline - Changes saved on device</span>
                </>
              ) : syncState === 'syncing' ? (
                <>
                  <CloudUpload className="w-3.5 h-3.5 animate-pulse" />
                  <span>Syncing - Pending changes uploading</span>
                </>
              ) : (
                <>
                  <Wifi className="w-3.5 h-3.5" />
                  <span>Online - Synced</span>
                </>
              )}
            </div>

            {/* In-App Refresh / Sync Button (disabled while offline) */}
            <button
              type="button"
              disabled={!isOnline || manualSyncing}
              onClick={handleManualSync}
              title={
                !isOnline
                  ? 'Offline — sync resumes automatically when online'
                  : 'Sync pending changes now'
              }
              className="rounded-xl border border-slate-200/80 bg-white p-2.5 text-[#64748B] hover:border-teal-300 hover:bg-teal-50/50 hover:text-[#0F766E] transition-colors cursor-pointer disabled:opacity-45 disabled:cursor-not-allowed disabled:hover:border-slate-200/80 disabled:hover:bg-white disabled:hover:text-[#64748B]"
            >
              <RefreshCw className={`w-[17px] h-[17px] ${manualSyncing ? 'animate-spin text-[#0F766E]' : ''}`} />
            </button>

            <PWAInstallButton />

            <button
              type="button"
              onClick={() => handleNavigate('notifications')}
              title="Notifications"
              className="relative rounded-xl border border-slate-200/80 bg-white p-2.5 text-[#64748B] hover:border-teal-300 hover:bg-teal-50/50 hover:text-[#0F766E] transition-colors cursor-pointer"
            >
              <Bell className="w-[18px] h-[18px]" />
              {unreadCount > 0 && (
                <span className="absolute -top-1 -right-1 min-w-[18px] h-[18px] px-1 rounded-full bg-[#DC2626] text-white text-[10px] font-bold flex items-center justify-center tabular-nums shadow-xs ring-2 ring-white">
                  {unreadCount}
                </span>
              )}
            </button>

            <div className="hidden sm:block h-7 w-px bg-slate-200" />

            <button
              type="button"
              onClick={() => handleNavigate('settings')}
              title="Business Profile & Settings"
              className="cursor-pointer rounded-xl px-1 sm:px-1.5 py-1 hover:bg-slate-50 transition-colors max-w-[140px] sm:max-w-none shrink-0"
            >
              <span className="hidden sm:block">
                <BrandLogo
                  compact
                  tone="dark"
                  businessName={effectiveWorkspace.businessName}
                  logoDataUrl={effectiveWorkspace.logoDataUrl}
                />
              </span>
              <span className="block sm:hidden">
                <BrandLogo
                  compact
                  tone="dark"
                  businessName=""
                  logoDataUrl={effectiveWorkspace.logoDataUrl}
                />
              </span>
            </button>
          </div>
        </header>

        {/* Mobile Sync Status Strip (shown on small screens below header) */}
        <div
          className={`md:hidden px-4 py-1.5 text-[11.5px] font-semibold flex items-center justify-center gap-1.5 border-b ${
            syncState === 'offline'
              ? 'bg-amber-50 text-[#B45309] border-amber-200/70'
              : syncState === 'syncing'
              ? 'bg-teal-50 text-[#0F766E] border-teal-200/70'
              : 'bg-emerald-50 text-[#15803D] border-emerald-200/70'
          }`}
        >
          {syncState === 'offline' ? (
            <>
              <WifiOff className="w-3.5 h-3.5" />
              <span>Offline - Changes saved on device</span>
            </>
          ) : syncState === 'syncing' ? (
            <>
              <CloudUpload className="w-3.5 h-3.5 animate-pulse" />
              <span>Syncing - Pending changes uploading</span>
            </>
          ) : (
            <>
              <Wifi className="w-3.5 h-3.5" />
              <span>Online - Synced</span>
            </>
          )}
        </div>

        <main className="flex-1 p-3.5 sm:p-6 lg:p-7 max-w-[1520px] w-full min-w-0 overflow-x-hidden mx-auto">
          {activeModule === 'dashboard' && (
            <DashboardView
              workspace={effectiveWorkspace}
              products={products}
              sales={sales}
              expenses={expenses}
              vendors={vendors}
              onNavigate={handleNavigate}
              onQuickNewSale={() => handleNavigate('sales')}
              onLoadSampleData={handleLoadSample}
              loadingSample={loadingSample}
            />
          )}

          {activeModule === 'sales' && (
            <SalesView
              workspace={effectiveWorkspace}
              products={products}
              sales={sales}
              onRecordSale={async (product, payload) => {
                if (!uid) return;
                await recordCashSale(uid, product, payload);
                pushToast(
                  'Cash Sale Saved',
                  `${product.name} ×${payload.quantity} · Stock updated in Inventory`
                );
              }}
              onDeleteSale={async (sale) => {
                if (!uid) return;
                await deleteCashSale(uid, sale);
                pushToast('Sale Removed', 'Stock restored to Inventory.', 'info');
              }}
              onGoToInventory={() => handleNavigate('inventory')}
            />
          )}

          {activeModule === 'expenses' && (
            <ExpensesView
              workspace={effectiveWorkspace}
              expenses={expenses}
              onAddExpense={async (payload) => {
                if (!uid) return;
                await createExpense(uid, payload);
                pushToast('Expense Saved', `${payload.title} · ${payload.status}`);
              }}
              onPayExpense={async (exp, payload) => {
                if (!uid) return;
                await payExpenseBill(uid, exp, payload);
                pushToast('Bill Paid', `${exp.title} marked as ${payload.status}`);
              }}
              onDeleteExpense={async (id) => {
                if (!uid) return;
                await deleteExpense(uid, id);
                pushToast('Expense Deleted', undefined, 'info');
              }}
              onAddCustomCategory={async (name) => {
                if (!uid) return;
                const merged = Array.from(
                  new Set([
                    ...DEFAULT_EXPENSE_CATEGORIES,
                    ...(effectiveWorkspace.customExpenseCategories || []),
                    name,
                  ])
                ).slice(0, 25);
                await updateWorkspaceSettings(uid, { customExpenseCategories: merged });
                pushToast('Category Added', `"${name}" is now available in your list.`);
              }}
            />
          )}

          {activeModule === 'vendors' && (
            <VendorsView
              workspace={effectiveWorkspace}
              vendors={vendors}
              onAddVendor={async (payload) => {
                if (!uid) return;
                await createVendorPayable(uid, payload);
                pushToast('Vendor Added', payload.vendorName);
              }}
              onPayVendor={async (vendor, payload) => {
                if (!uid) return;
                await recordVendorPayment(uid, vendor, payload);
                pushToast('Vendor Payment Saved', `${vendor.vendorName} balance updated.`);
              }}
              onFetchHistory={async (vendorId) => {
                if (!uid) return [];
                return listVendorPayments(uid, vendorId);
              }}
            />
          )}

          {activeModule === 'inventory' && (
            <InventoryView
              workspace={effectiveWorkspace}
              products={products}
              onAddProduct={async (payload) => {
                if (!uid) return;
                await createProduct(uid, payload);
                pushToast('Product Added', `${payload.name} saved to Inventory.`);
              }}
              onUpdateProduct={async (id, patch) => {
                if (!uid) return;
                await updateProduct(uid, id, patch);
                pushToast('Inventory Updated', 'Product pricing/stock saved.');
              }}
              onDeleteProduct={async (id) => {
                if (!uid) return;
                await deleteProduct(uid, id);
                pushToast('Product Deleted', undefined, 'info');
              }}
            />
          )}

          {activeModule === 'reporting' && (
            <ReportingView
              workspace={effectiveWorkspace}
              generatedBy={user.displayName || user.email || 'Account Owner'}
              products={products}
              sales={sales}
              expenses={expenses}
              vendors={vendors}
              onLoadAllVendorPayments={async () => {
                if (!uid) return [];
                return listAllVendorPayments(
                  uid,
                  vendors.map((v) => v.id)
                );
              }}
              onImportProducts={async (rows) => {
                if (!uid) return 0;
                for (const row of rows) {
                  await createProduct(uid, row);
                }
                return rows.length;
              }}
              onImportExpenses={async (rows) => {
                if (!uid) return 0;
                for (const row of rows) {
                  await createExpense(uid, {
                    ...row,
                    fineAmount: 0,
                    status: 'Unpaid',
                  });
                }
                return rows.length;
              }}
              onNotify={pushToast}
            />
          )}

          {activeModule === 'notifications' && (
            <NotificationsView
              notifications={notifications}
              onAcknowledge={async (key) => {
                if (!uid) return;
                await acknowledgeNotification(uid, key);
                pushToast('Notification Dismissed', undefined, 'info');
              }}
              onNavigate={handleNavigate}
            />
          )}

          {activeModule === 'analytics' && (
            <AnalyticsView
              workspace={effectiveWorkspace}
              sales={sales}
              expenses={expenses}
              vendors={vendors}
            />
          )}

          {activeModule === 'settings' && (
            <SettingsView
              workspace={effectiveWorkspace}
              userEmail={user.email}
              onCurrencyChange={handleCurrencyChange}
              onExchangeRateChange={handleExchangeRateChange}
              onSaveSettings={async (patch) => {
                if (!uid) return;
                const cachePatch: Partial<{
                  currency: CurrencyCode;
                  exchangeRate: number;
                  exchangeRateUpdatedAt: string;
                  exchangeRateSource: ExchangeRateSource;
                }> = {};
                if (patch.currency === 'USD' || patch.currency === 'Rs') {
                  setLiveCurrency(patch.currency);
                  cachePatch.currency = patch.currency;
                }
                if (typeof patch.exchangeRate === 'number' && Number.isFinite(patch.exchangeRate) && patch.exchangeRate >= 1) {
                  const norm = normalizeExchangeRate(patch.exchangeRate);
                  setLiveExchangeRate(norm);
                  setActiveExchangeRate(norm);
                  cachePatch.exchangeRate = norm;
                }
                if (patch.exchangeRateUpdatedAt) {
                  setLiveRateUpdatedAt(patch.exchangeRateUpdatedAt);
                  cachePatch.exchangeRateUpdatedAt = patch.exchangeRateUpdatedAt;
                }
                if (patch.exchangeRateSource === 'Auto' || patch.exchangeRateSource === 'Manual') {
                  setLiveRateSource(patch.exchangeRateSource);
                  cachePatch.exchangeRateSource = patch.exchangeRateSource;
                }
                if (Object.keys(cachePatch).length > 0) {
                  cacheCurrencyConfig(cachePatch);
                }
                await updateWorkspaceSettings(uid, patch);
                pushToast('Settings Saved', 'Business preferences updated.');
              }}
              onSignOut={handleSignOut}
            />
          )}
        </main>
      </div>

      {/* Toast Stack */}
      {toasts.length > 0 && (
        <div className="no-print fixed bottom-5 right-5 z-50 space-y-2.5 max-w-xs">
          {toasts.map((t) => (
            <div
              key={t.id}
              className={`rounded-xl px-4 py-3 shadow-[0_12px_28px_-6px_rgba(15,23,42,0.28)] border text-[12.5px] text-white ${
                t.tone === 'error'
                  ? 'bg-[#DC2626] border-red-400/30'
                  : t.tone === 'warning'
                  ? 'bg-[#D97706] border-amber-300/30'
                  : 'bg-[#0F172A] border-teal-400/30'
              }`}
            >
              <div className="font-display font-semibold">{t.title}</div>
              {t.detail && <div className="text-[11.5px] text-white/85 mt-0.5">{t.detail}</div>}
            </div>
          ))}
        </div>
      )}
    </div>
  );
}

export default function App() {
  return (
    <ErrorBoundary>
      <UnsavedChangesProvider>
        <BrandKrafteApp />
        <PWAUpdatePrompt />
      </UnsavedChangesProvider>
    </ErrorBoundary>
  );
}

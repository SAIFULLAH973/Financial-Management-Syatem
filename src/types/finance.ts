export type NavModuleId =
  | 'dashboard'
  | 'sales'
  | 'expenses'
  | 'vendors'
  | 'inventory'
  | 'reporting'
  | 'notifications'
  | 'analytics'
  | 'settings';

export type PaymentMethod = 'Cash' | 'JazzCash' | 'EasyPaisa' | 'Bank Transfer';

export type ExpenseStatus = 'Paid' | 'Unpaid' | 'Late Paid';

export type CurrencyCode = 'Rs' | 'USD';

export type ExchangeRateSource = 'Auto' | 'Manual';

export type DateFilterPreset = 'today' | 'week' | 'month' | 'year' | 'custom';

export interface WorkspaceSettings {
  ownerId: string;
  businessName: string;
  currency: CurrencyCode;
  exchangeRate?: number;
  exchangeRateUpdatedAt?: string;
  exchangeRateSource?: ExchangeRateSource;
  logoDataUrl?: string;
  enabledPaymentMethods: PaymentMethod[];
  customExpenseCategories: string[];
  securityPinHash?: string;
  openingCash?: number;
  openingBank?: number;
  openingWallets?: number;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface ProductRecord {
  id: string;
  ownerId: string;
  sku: string;
  name: string;
  category: string;
  buyPrice: number;
  sellPrice: number;
  stock: number;
  reorderThreshold: number;
  imageUrl?: string;
  vendorName?: string;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface CashSaleRecord {
  id: string;
  ownerId: string;
  productId: string;
  productName: string;
  buyPrice: number;
  sellPrice: number;
  quantity: number;
  discount: number;
  totalAmount: number;
  profit: number;
  paymentMethod: PaymentMethod;
  invoiceNo?: string;
  customerName?: string;
  proofImage?: string;
  notes?: string;
  saleDate: string; // YYYY-MM-DD
  createdAt?: unknown;
}

export interface ExpenseRecord {
  id: string;
  ownerId: string;
  category: string;
  title: string;
  amount: number;
  fineAmount: number;
  date: string; // YYYY-MM-DD
  deadline: string; // YYYY-MM-DD
  status: ExpenseStatus;
  paymentMethod?: PaymentMethod;
  paidAtDate?: string;
  billNo?: string;
  paidTo?: string;
  proofImage?: string;
  notes?: string;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface VendorRecord {
  id: string;
  ownerId: string;
  vendorName: string;
  itemDescription: string;
  phone?: string;
  address?: string;
  totalAmount: number;
  paidAmount: number;
  dueDate: string; // YYYY-MM-DD
  status: 'Unpaid' | 'Partial' | 'Paid';
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface VendorPaymentRecord {
  id: string;
  ownerId: string;
  vendorId: string;
  amount: number;
  paymentMethod: PaymentMethod;
  paymentDate: string; // YYYY-MM-DD
  proofImage?: string;
  notes?: string;
  createdAt?: unknown;
}

export interface SmartNotificationItem {
  key: string;
  kind: 'bill-unpaid' | 'deadline-near' | 'deadline-crossed' | 'late-fine' | 'low-stock' | 'vendor-due';
  severity: 'critical' | 'warning' | 'info';
  title: string;
  message: string;
  date?: string;
  targetModule: NavModuleId;
  entityId: string;
  actionLabel: string;
  seen: boolean;
}

export interface ToastNotice {
  id: string;
  title: string;
  detail?: string;
  tone: 'success' | 'info' | 'warning' | 'error';
}

export const DEFAULT_EXPENSE_CATEGORIES = [
  'Rent',
  'Utilities',
  'Logistics',
  'Maintenance',
  'Salary',
  'Marketing',
];

export const ALL_PAYMENT_METHODS: PaymentMethod[] = [
  'Cash',
  'JazzCash',
  'EasyPaisa',
  'Bank Transfer',
];

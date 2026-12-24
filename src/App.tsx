/**
 * ============================================================================
 * src/App.tsx — Aplikasi Utama E-Commerce Ummi Barokah Shop
 * ============================================================================
 * Struktur file:
 * 1. Tipe Data & Interface (Produk, Pesanan, Pengguna, Kategori, Log)
 * 2. Konstanta, Data Awal, & Fungsi Utilitas
 * 3. Komponen Utama App (State, Efek Sinkronisasi API, & Handler Aksi)
 * 4. Tampilan Halaman per Peran (Pengunjung/Pelanggan, Admin, Owner)
 * 5. Modal Dialog (Produk, Stok, Alamat, Pembatalan, Penolakan QRIS)
 * 6. Subkomponen Pendukung (OrderCard & SalesChart)
 *
 * Daftar URL dan hak akses tiap halaman ada di src/routes.ts.
 */

import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { flushSync } from 'react-dom';
import { Navigate, useLocation, useNavigate, useNavigationType } from 'react-router';
import {
  AlertTriangle,
  ArrowDownRight,
  ArrowRight,
  ArrowUpRight,
  Banknote,
  Check,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  CircleHelp,
  Clock3,
  ClipboardList,
  Copy,
  Download,
  Eye,
  EyeOff,
  ExternalLink,
  Filter,
  ImagePlus,
  MapPin,
  MessageCircle,
  Minus,
  Moon,
  Package,
  Pencil,
  Plus,
  Printer,
  QrCode,
  Search,
  ShieldCheck,
  ShoppingBag,
  ShoppingBasket,
  ShoppingCart,
  SlidersHorizontal,
  Sparkles,
  Store,
  Sun,
  Trash2,
  TrendingUp,
  Truck,
  UserRound,
  UsersRound,
  X,
  Zap,
} from 'lucide-react';
import { QrisCard, QrisGuideAccordion } from './components/QrisCard';
import { QrisModal } from './components/QrisModal';
import { canAccessPage, getHomePage, matchPage, pagePath } from './routes';
import type { Page, UserRole } from './routes';
import { compressImageFile } from './utils/image';
import { formatRupiah } from './utils/qris';

// ============================================================================
// 1. Tipe Data & Interface
// ============================================================================

type NoticeType = 'success' | 'warning' | 'error';

interface ConfirmDialogState {
  title: string;
  message: string;
  confirmLabel: string;
  cancelLabel?: string;
  tone?: 'danger' | 'warning' | 'primary';
  onConfirm: () => void | Promise<void>;
}

interface PendingPurchase {
  productId: string;
  quantity: number;
}

/** Data yang ikut disimpan di riwayat browser, sehingga tetap ada setelah refresh. */
interface NavigationState {
  from?: string;
  purchase?: PendingPurchase;
  buyNow?: boolean;
  returnTo?: 'tracking' | 'history' | 'admin' | 'admin-orders';
}

type PaymentMethod = 'QRIS' | 'Tunai';
type OrderStatus =
  | 'Menunggu pembayaran'
  | 'Menunggu konfirmasi'
  | 'Diproses'
  | 'Siap diambil'
  | 'Selesai'
  | 'Dikembalikan'
  | 'Dibatalkan';

interface Product {
  id: string;
  name: string;
  category: string;
  price: number;
  stock: number;
  unit: string;
  image: string;
  description: string;
  isActive: boolean;
}

interface OrderItem {
  productId: string;
  name: string;
  quantity: number;
  price: number;
}

interface Order {
  id: string;
  customer: string;
  phone: string;
  service: string;
  address?: string;
  payment: PaymentMethod;
  items: OrderItem[];
  subtotal: number;
  deliveryConfirmed: boolean;
  total: number;
  status: OrderStatus;
  /** URL gambar di API (bukan data URL); kosong berarti belum ada foto/bukti. */
  proofPhoto?: string;
  paymentProof?: string;
  paymentRejectionReason?: string;
  paymentDeadlineAt?: string;
  paymentVerifiedAt?: string;
  paymentStatus?: string;
  paidAt?: string;
  note?: string;
  statusHistory?: Array<{
    fromStatus?: string;
    toStatus: string;
    reason?: string;
    createdAt?: string;
  }>;
  createdAt: string;
}

interface CategoryItem {
  id: number;
  name: string;
  description: string;
}

interface StockHistoryItem {
  id: number;
  productId: string;
  productName: string;
  userName: string;
  orderId?: string;
  changeType: string;
  quantity: number;
  stockBefore: number;
  stockAfter: number;
  note: string;
  createdAt?: string;
}

interface AuditLogItem {
  id: number;
  userName: string;
  action: string;
  entityType: string;
  entityId: string;
  details: string;
  ipAddress: string;
  createdAt?: string;
}

interface AuthUser {
  id: number;
  displayName: string;
  loginId: string;
  role: UserRole;
  phone: string | null;
  email: string | null;
  address: string;
  isActive: boolean;
}

interface AuthResponse {
  user?: AuthUser;
  users?: AuthUser[];
  error?: string;
}

// ============================================================================
// 2. Konstanta, Data Awal Katalog, & Utilitas Aplikasi
// ============================================================================

const mapUrl = 'https://share.google/KEx1LBMOWt8WlvomY';
const productImages = {
  rice: 'https://images.unsplash.com/photo-1586201375761-83865001e31c?auto=format&fit=crop&w=700&q=85',
  eggs: 'https://images.unsplash.com/photo-1506976785307-8732e854ad03?auto=format&fit=crop&w=700&q=85',
  oil: 'https://images.unsplash.com/photo-1474979266404-7eaacbcd87c5?auto=format&fit=crop&w=700&q=85',
  coffee:
    'https://images.unsplash.com/photo-1559056199-641a0ac8b55e?auto=format&fit=crop&w=700&q=85',
  noodles:
    'https://images.unsplash.com/photo-1569718212165-3a8278d5f624?auto=format&fit=crop&w=700&q=85',
  sugar:
    'https://images.unsplash.com/photo-1581441363689-1f3c3c414635?auto=format&fit=crop&w=700&q=85',
};

const startingProducts: Product[] = [
  {
    id: 'beras-01',
    name: 'Beras pulen pilihan',
    category: 'Sembako',
    price: 72000,
    stock: 18,
    unit: '5 kg',
    image: productImages.rice,
    description:
      'Beras pulen berkualitas dengan tekstur lembut dan aroma harum, cocok untuk santapan keluarga setiap hari.',
    isActive: true,
  },
  {
    id: 'telur-01',
    name: 'Telur ayam negeri',
    category: 'Sembako',
    price: 28500,
    stock: 12,
    unit: '1 kg',
    image: productImages.eggs,
    description:
      'Telur ayam segar pilihan untuk lauk, kue, dan berbagai kebutuhan memasak sehari-hari.',
    isActive: true,
  },
  {
    id: 'minyak-01',
    name: 'Minyak goreng bersih',
    category: 'Sembako',
    price: 36500,
    stock: 8,
    unit: '2 L',
    image: productImages.oil,
    description: 'Minyak goreng untuk memasak dan menggoreng berbagai hidangan favorit keluarga.',
    isActive: true,
  },
  {
    id: 'kopi-01',
    name: 'Kopi pilihan Umi',
    category: 'Minuman',
    price: 18500,
    stock: 5,
    unit: '250 g',
    image: productImages.coffee,
    description:
      'Kopi pilihan dengan cita rasa nikmat untuk menemani waktu santai maupun memulai hari.',
    isActive: true,
  },
  {
    id: 'mi-01',
    name: 'Mi instan favorit',
    category: 'Makanan Instan',
    price: 3500,
    stock: 30,
    unit: '1 pcs',
    image: productImages.noodles,
    description: 'Mi instan praktis dan lezat untuk pilihan makanan cepat saji di rumah.',
    isActive: true,
  },
  {
    id: 'gula-01',
    name: 'Gula pasir putih',
    category: 'Sembako',
    price: 17500,
    stock: 14,
    unit: '1 kg',
    image: productImages.sugar,
    description: 'Gula pasir putih untuk minuman, kue, dan aneka hidangan rumahan.',
    isActive: true,
  },
];

const defaultCategoryNames = [
  'Sembako',
  'Makanan Instan',
  'Minuman',
  'Kebutuhan Rumah',
  'Bumbu Dapur',
];
const categoryAliases: Record<string, string[]> = {
  'Makanan Instan': ['Makanan', 'Makanan Instan'],
  'Kebutuhan Rumah': ['Rumah tangga', 'Kebutuhan Rumah'],
};
const money = formatRupiah;
const productsPerPage = 12;
// Batas kolom INTEGER di PostgreSQL; server menolak angka di atasnya.
const maxInteger = 2147483647;
/** Diubah setiap login/logout supaya tab lain di browser yang sama ikut memeriksa sesi. */
const sessionChangeKey = 'umi-session-changed';
const paymentDeadlineDuration = 24 * 60 * 60 * 1000;

/** Menghitung daftar produk terlaris berdasarkan total unit terjual dan omzet. */
function computeTopSellingProducts(orderList: Order[], limit = 5) {
  return Array.from(
    orderList
      .flatMap((order) => order.items)
      .reduce((map, item) => {
        const current = map.get(item.productId) ?? {
          productId: item.productId,
          name: item.name,
          quantity: 0,
          revenue: 0,
        };
        current.quantity += item.quantity;
        current.revenue += item.price * item.quantity;
        map.set(item.productId, current);
        return map;
      }, new Map<string, { productId: string; name: string; quantity: number; revenue: number }>())
      .values(),
  )
    .sort((a, b) => b.quantity - a.quantity || b.revenue - a.revenue)
    .slice(0, limit);
}

const orderFlowSteps = [
  'Dibuat',
  'Konfirmasi Pembayaran',
  'Pesanan Diproses',
  'Pesanan Sedang Menuju Alamat',
  'Selesai',
] as const;

function getOrderStatusLabel(status: OrderStatus): string {
  switch (status) {
    case 'Menunggu pembayaran':
    case 'Menunggu konfirmasi':
      return 'Konfirmasi Pembayaran';
    case 'Diproses':
      return 'Pesanan Diproses';
    case 'Siap diambil':
      return 'Pesanan Sedang Menuju Alamat';
    default:
      return status;
  }
}

function getOrderStepIndex(status: OrderStatus): number {
  switch (status) {
    case 'Menunggu pembayaran':
    case 'Menunggu konfirmasi':
      return 1;
    case 'Diproses':
      return 2;
    case 'Siap diambil':
      return 3;
    case 'Selesai':
      return 4;
    default:
      return 0;
  }
}

function formatAdminGreeting(user: AuthUser): string {
  const source = user.loginId || user.displayName || 'Admin';
  const cleaned = source
    .replace(/([_-]?admin)$/i, '')
    .replace(/^admin[_-\s]*/i, '')
    .replace(/[_.-]+/g, ' ')
    .trim();
  if (!cleaned) {
    return `Hi, ${user.displayName || 'Admin'}!`;
  }
  const formatted = cleaned
    .split(/\s+/)
    .map((part) => part.charAt(0).toUpperCase() + part.slice(1).toLowerCase())
    .join(' ');
  return `Hi, Admin ${formatted}!`;
}

function getOrderCompletedAt(order: Order): string | undefined {
  return [...(order.statusHistory ?? [])]
    .reverse()
    .find((item) => item.toStatus === 'Selesai')?.createdAt;
}

function buildWhatsAppOrderUrl(adminPhone: string, merchantName: string, order: Order): string {
  let digits = String(adminPhone || '').replace(/\D/g, '');
  if (digits.startsWith('0')) digits = `62${digits.slice(1)}`;
  const text = encodeURIComponent(
    `Halo ${merchantName}, saya ingin menanyakan pesanan #${order.id} (${getOrderStatusLabel(order.status)}).`,
  );
  return `https://wa.me/${digits}?text=${text}`;
}

function getPaymentDeadline(order: Order): number {
  return order.paymentDeadlineAt
    ? Date.parse(order.paymentDeadlineAt)
    : Date.parse(order.createdAt) + paymentDeadlineDuration;
}

function isUnpaidQrisOrder(order: Order): boolean {
  return (
    order.payment === 'QRIS' &&
    !order.paymentProof &&
    ['Menunggu pembayaran', 'Menunggu konfirmasi'].includes(order.status)
  );
}

function canCustomerCancelOrder(order: Order): boolean {
  if (order.status === 'Menunggu pembayaran') return !order.paymentProof;
  if (order.status !== 'Menunggu konfirmasi') return false;
  if (order.payment === 'Tunai') return true;
  return order.service === 'Diantar manual' && !order.deliveryConfirmed && !order.paymentProof;
}

async function readAuthResponse(response: Response): Promise<AuthResponse> {
  if (!response.headers.get('content-type')?.includes('application/json')) {
    throw new Error('Layanan login belum aktif. Restart server dengan menjalankan npm run dev.');
  }
  return (await response.json()) as AuthResponse;
}

function loadData<T>(key: string, fallback: T): T {
  try {
    const value = localStorage.getItem(key);
    return value ? (JSON.parse(value) as T) : fallback;
  } catch {
    return fallback;
  }
}

// ============================================================================
// 3. Komponen Utama App (State, Sinkronisasi Database, & Handler Aksi)
// ============================================================================

function App() {
  const location = useLocation();
  const navigate = useNavigate();
  const navigationType = useNavigationType();
  const navigationState = location.state as NavigationState | null;
  const { page: routePage, id: routeId } = matchPage(location.pathname);
  const [user, setUser] = useState<AuthUser | null>(null);
  const [authReady, setAuthReady] = useState(false);
  const [authBusy, setAuthBusy] = useState(false);
  const [authError, setAuthError] = useState('');
  const [authName, setAuthName] = useState('');
  const [authUsername, setAuthUsername] = useState('');
  const [authEmail, setAuthEmail] = useState('');
  const [authPhone, setAuthPhone] = useState('');
  const [authLoginId, setAuthLoginId] = useState('');
  const [authPassword, setAuthPassword] = useState('');
  const [showLoginPassword, setShowLoginPassword] = useState(false);
  const [authConfirmPassword, setAuthConfirmPassword] = useState('');
  const [theme, setTheme] = useState<'light' | 'dark'>(() => loadData('umi-theme', 'light'));
  const [categoriesList, setCategoriesList] = useState<CategoryItem[]>(() =>
    defaultCategoryNames.map((name, index) => ({ id: index + 1, name, description: '' })),
  );
  const [products, setProducts] = useState<Product[]>(startingProducts);
  const [orders, setOrders] = useState<Order[]>([]);
  const [stockHistories, setStockHistories] = useState<StockHistoryItem[]>([]);
  const [auditLogs, setAuditLogs] = useState<AuditLogItem[]>([]);
  const [qrisImage, setQrisImage] = useState<string>('');
  const [storeReady, setStoreReady] = useState(false);
  const [cart, setCart] = useState<Record<string, number>>({});
  const cartLoadedRef = useRef(false);
  const pendingPurchaseRef = useRef<PendingPurchase | null>(null);
  const pendingBuyNowRef = useRef(false);
  const [selectedQuantity, setSelectedQuantity] = useState(1);
  const [cartEditMode, setCartEditMode] = useState(false);
  const [selectedCartIds, setSelectedCartIds] = useState<string[]>([]);
  const [lowStockModalOpen, setLowStockModalOpen] = useState(false);
  const [query, setQuery] = useState('');
  const [category, setCategory] = useState('Semua');
  const [sort, setSort] = useState('Terbaru');
  const [catalogPage, setCatalogPage] = useState(1);
  const [hideOutOfStock, setHideOutOfStock] = useState(false);
  const [checkoutNote, setCheckoutNote] = useState('');
  const [addProductOpen, setAddProductOpen] = useState(false);
  const [newProductImageData, setNewProductImageData] = useState('');
  const [editingProduct, setEditingProduct] = useState<Product | null>(null);
  const [previewProduct, setPreviewProduct] = useState<Product | null>(null);
  const [previewMode, setPreviewMode] = useState<'card' | 'detail'>('card');
  const [editProductName, setEditProductName] = useState('');
  const [editProductCategory, setEditProductCategory] = useState('');
  const [editProductPrice, setEditProductPrice] = useState('');
  const [editProductUnit, setEditProductUnit] = useState('');
  const [editProductImage, setEditProductImage] = useState('');
  const [editProductDescription, setEditProductDescription] = useState('');
  const [stockModalProduct, setStockModalProduct] = useState<Product | null>(null);
  const [stockMode, setStockMode] = useState<'add' | 'subtract' | 'set'>('add');
  const [stockAmount, setStockAmount] = useState('1');
  const [stockNote, setStockNote] = useState('');
  const [newCategoryName, setNewCategoryName] = useState('');
  const [newCategoryDescription, setNewCategoryDescription] = useState('');
  const [trackQuery, setTrackQuery] = useState('');
  const [trackingTab, setTrackingTab] = useState<'Belum Bayar' | 'Dikemas' | 'Dikirim'>(
    'Belum Bayar',
  );
  const [historyQuery, setHistoryQuery] = useState('');
  const [historyTab, setHistoryTab] = useState<'Selesai' | 'Dikembalikan' | 'Dibatalkan'>(
    'Selesai',
  );
  const [adminCategory, setAdminCategory] = useState('Semua');
  const [adminOrderStatus, setAdminOrderStatus] = useState('Semua');
  const [adminOrderPayment, setAdminOrderPayment] = useState('Semua');
  const [adminOrderDate, setAdminOrderDate] = useState('');
  const [adminOrderQuery, setAdminOrderQuery] = useState('');
  const [adminCancelOrderTarget, setAdminCancelOrderTarget] = useState<Order | null>(null);
  const [adminCancelReason, setAdminCancelReason] = useState('');
  const [rejectionOrder, setRejectionOrder] = useState<Order | null>(null);
  const [rejectionReason, setRejectionReason] = useState('');
  const [customRejectionReason, setCustomRejectionReason] = useState('');
  const [reportFrom, setReportFrom] = useState('');
  const [reportTo, setReportTo] = useState('');
  const [reportPaymentFilter, setReportPaymentFilter] = useState<'Semua' | PaymentMethod>('Semua');
  const [customer, setCustomer] = useState('');
  const [phone, setPhone] = useState('');
  const [service, setService] = useState('Ambil di toko');
  const [deliveryAddress, setDeliveryAddress] = useState('');
  const [deliveryAddressOpen, setDeliveryAddressOpen] = useState(false);
  const [adminPhone, setAdminPhone] = useState<string>('081234567890');
  const [merchantName, setMerchantName] = useState<string>('UMMI BAROKAH SHOP');
  const [qrisModalOpen, setQrisModalOpen] = useState(false);
  const [payment, setPayment] = useState<PaymentMethod>('Tunai');
  const [qrisUploadError, setQrisUploadError] = useState('');
  const [profileName, setProfileName] = useState('');
  const [profilePhone, setProfilePhone] = useState('');
  const [profileAddress, setProfileAddress] = useState('');
  const [profileBusy, setProfileBusy] = useState(false);
  const [profileError, setProfileError] = useState('');
  const [currentPassword, setCurrentPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [confirmNewPassword, setConfirmNewPassword] = useState('');
  const [passwordError, setPasswordError] = useState('');
  const [passwordBusy, setPasswordBusy] = useState(false);
  const [managedUsers, setManagedUsers] = useState<AuthUser[]>([]);
  const [accountsError, setAccountsError] = useState('');
  const [accountsBusy, setAccountsBusy] = useState(false);
  const [editingAdminAccount, setEditingAdminAccount] = useState<AuthUser | null>(null);
  const [editAdminName, setEditAdminName] = useState('');
  const [editAdminUsername, setEditAdminUsername] = useState('');
  const [editAdminEmail, setEditAdminEmail] = useState('');
  const [editAdminPhone, setEditAdminPhone] = useState('');
  const [editAdminError, setEditAdminError] = useState('');
  const [editAdminBusy, setEditAdminBusy] = useState(false);
  const qrisInput = useRef<HTMLInputElement>(null);
  const searchInput = useRef<HTMLInputElement>(null);
  const cancelledOrderIds = useRef(new Set<string>());
  const [notice, setNotice] = useState('');
  const [noticeType, setNoticeType] = useState<NoticeType>('success');
  const [confirmDialog, setConfirmDialog] = useState<ConfirmDialogState | null>(null);
  const [confirmBusy, setConfirmBusy] = useState(false);
  const noticeTimer = useRef<number | undefined>(undefined);

  const homePage = getHomePage(user?.role ?? 'guest');
  const currentSelectedProduct =
    routePage === 'product-detail'
      ? (products.find((product) => product.id === routeId) ?? null)
      : null;
  const redirect = getRedirect();
  const waitingForData =
    routePage === 'login' || routePage === 'register'
      ? !authReady
      : routePage === 'product-detail'
        ? !currentSelectedProduct && !storeReady
        : ['cart', 'checkout', 'tracking', 'history', 'order-detail'].includes(routePage) &&
        !storeReady;
  /** Halaman yang boleh ditampilkan sekarang; 'loading' selama sesi atau data masih dimuat. */
  const page: Page | 'loading' =
    redirect || waitingForData || !canAccessPage(user?.role ?? 'guest', routePage)
      ? 'loading'
      : routePage;

  function getRedirect(): { to: string; state?: NavigationState } | null {
    if (!authReady) return null;
    if (!canAccessPage(user?.role ?? 'guest', routePage)) {
      if (!user) return { to: pagePath('login'), state: { from: location.pathname } };
      if (routePage === 'login' || routePage === 'register') {
        if (navigationState?.purchase && user.role === 'customer') {
          return { to: pagePath(navigationState.buyNow ? 'checkout' : 'cart') };
        }
        const from = navigationState?.from;
        if (from && canAccessPage(user.role, matchPage(from).page)) return { to: from };
      }
      return { to: pagePath(homePage) };
    }
    if (
      routePage === 'checkout' &&
      storeReady &&
      !pendingPurchaseRef.current &&
      !pendingBuyNowRef.current &&
      !products.some(({ id }) => cart[id])
    ) {
      return { to: pagePath('cart') };
    }
    return null;
  }

  useLayoutEffect(() => {
    // Tombol back/forward memakai posisi scroll yang dipulihkan browser.
    if (navigationType !== 'POP') window.scrollTo({ top: 0, behavior: 'instant' });
  }, [location.key, navigationType]);
  useEffect(() => {
    setShowLoginPassword(false);
    setAddProductOpen(false);
    setEditingProduct(null);
    setPreviewProduct(null);
    setStockModalProduct(null);
    setAdminCancelOrderTarget(null);
    setRejectionOrder(null);
    setRejectionReason('');
    setCustomRejectionReason('');
    setEditingAdminAccount(null);
    setLowStockModalOpen(false);
    setConfirmDialog(null);
    setCartEditMode(false);
    setSelectedCartIds([]);
    setQrisModalOpen(false);
    setDeliveryAddressOpen(false);
    setSelectedQuantity(1);
  }, [location.pathname]);
  useEffect(() => {
    let active = true;
    fetch('/api/auth/me')
      .then(async (response) => {
        if (response.status === 401) return;
        const result = await readAuthResponse(response);
        if (!response.ok) throw new Error(result.error || 'Gagal memeriksa sesi login.');
        if (active && result.user) setUser(result.user);
      })
      .catch((error: unknown) => {
        if (active) {
          setAuthError(
            error instanceof Error
              ? `Server login tidak dapat dihubungi: ${error.message}`
              : 'Server login tidak dapat dihubungi.',
          );
        }
      })
      .finally(() => {
        if (active) setAuthReady(true);
      });
    return () => {
      active = false;
    };
  }, []);

  useEffect(() => {
    if (user?.role === 'customer') {
      setCustomer(user.displayName);
      setPhone(user.phone ?? '');
      setDeliveryAddress(user.address ?? '');
    }
    if (user) {
      setProfileName(user.displayName);
      setProfilePhone(user.phone ?? '');
      setProfileAddress(user.address ?? '');
    }
  }, [user]);
  useEffect(() => {
    if (user?.role !== 'owner' || page !== 'accounts') return;
    let active = true;
    setAccountsBusy(true);
    setAccountsError('');
    fetch('/api/auth/users')
      .then(async (response) => {
        const result = await readAuthResponse(response);
        if (!response.ok) throw new Error(result.error || 'Gagal memuat daftar akun.');
        if (active) setManagedUsers(result.users ?? []);
      })
      .catch((error: unknown) => {
        if (active) {
          setAccountsError(error instanceof Error ? error.message : 'Gagal memuat daftar akun.');
        }
      })
      .finally(() => {
        if (active) setAccountsBusy(false);
      });
    return () => {
      active = false;
    };
  }, [page, user]);
  useEffect(() => {
    function focusProductSearch(event: KeyboardEvent) {
      if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === 'k') {
        event.preventDefault();
        searchInput.current?.focus();
      }
    }
    document.addEventListener('keydown', focusProductSearch);
    return () => document.removeEventListener('keydown', focusProductSearch);
  }, []);

  function clearAccountData() {
    setCart({});
    setOrders([]);
    setStockHistories([]);
    setAuditLogs([]);
    cartLoadedRef.current = false;
  }

  /**
   * Cookie sesi dipakai bersama oleh semua tab. Bila akun diganti di tab lain, tab ini
   * harus ikut berganti; kalau tidak, aksinya ditolak server atau mengenai akun yang salah.
   */
  async function syncSession() {
    try {
      const response = await fetch('/api/auth/me');
      if (!response.ok && response.status !== 401) return;
      const nextUser = response.ok ? ((await readAuthResponse(response)).user ?? null) : null;
      if (nextUser?.id === user?.id) return;
      clearAccountData();
      setUser(nextUser);
      if (user) {
        flash(
          nextUser
            ? `Akun di browser ini berganti menjadi ${nextUser.displayName}.`
            : 'Sesi login sudah berakhir. Silakan masuk kembali.',
        );
      }
    } catch {
      // Dicoba lagi pada pembaruan data berikutnya
    }
  }

  useEffect(() => {
    if (!authReady) return;
    const handleStorage = (event: StorageEvent) => {
      if (event.key === sessionChangeKey) void syncSession();
    };
    window.addEventListener('storage', handleStorage);
    return () => window.removeEventListener('storage', handleStorage);
  }, [authReady, user?.id]);

  async function refreshStore(syncCart = false) {
    try {
      const response = await fetch('/api/store/bootstrap');
      if (!response.ok) return;
      const data = await response.json();
      if (data.userId !== undefined && data.userId !== (user?.id ?? null)) {
        await syncSession();
        return;
      }
      if (Array.isArray(data.categories) && data.categories.length > 0) {
        setCategoriesList(data.categories);
      }
      if (Array.isArray(data.products)) setProducts(data.products);
      if (Array.isArray(data.orders)) setOrders(data.orders);
      if (Array.isArray(data.stockHistories)) setStockHistories(data.stockHistories);
      if (Array.isArray(data.auditLogs)) setAuditLogs(data.auditLogs);
      if (data.settings) {
        setQrisImage(data.settings.qrisImage ?? '');
        if (data.settings.adminPhone) setAdminPhone(data.settings.adminPhone);
        if (data.settings.merchantName) setMerchantName(data.settings.merchantName);
      }
      if (syncCart && data.cart && typeof data.cart === 'object') {
        const nextCart: Record<string, number> = { ...data.cart };
        const purchase = pendingPurchaseRef.current;
        if (purchase && user?.role === 'customer') {
          nextCart[purchase.productId] = (nextCart[purchase.productId] ?? 0) + purchase.quantity;
          pendingPurchaseRef.current = null;
          pendingBuyNowRef.current = false;
        }
        setCart(nextCart);
        cartLoadedRef.current = true;
      }
      setStoreReady(true);
    } catch {
      // ignore transient poll failures
    }
  }

  useEffect(() => {
    if (!authReady) return;
    cartLoadedRef.current = false;
    setStoreReady(false);
    void refreshStore(true);
    const timerId = window.setInterval(() => {
      void refreshStore(false);
    }, 15000);
    return () => window.clearInterval(timerId);
  }, [authReady, user?.id]);

  useEffect(() => {
    if (!storeReady || !cartLoadedRef.current || user?.role !== 'customer') return;
    const timerId = window.setTimeout(() => {
      void fetch('/api/store/cart', {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ cart }),
      });
    }, 250);
    return () => window.clearTimeout(timerId);
  }, [cart, storeReady, user?.role]);

  useEffect(() => {
    if (!orders.some(isUnpaidQrisOrder)) return;
    const timerId = window.setInterval(() => {
      const hasExpired = orders.some(
        (order) => isUnpaidQrisOrder(order) && getPaymentDeadline(order) <= Date.now(),
      );
      if (hasExpired) {
        void refreshStore(false);
      }
    }, 5000);
    return () => window.clearInterval(timerId);
  }, [orders]);
  useEffect(() => localStorage.setItem('umi-theme', JSON.stringify(theme)), [theme]);
  useEffect(() => {
    if (page === 'checkout' && user?.role === 'customer' && !deliveryAddress && user.address) {
      setDeliveryAddress(user.address);
    }
  }, [page, user?.role, user?.address]);

  async function submitAuth(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const registering = routePage === 'register';
    if (registering) {
      const digits = authPhone.replace(/\D/g, '');
      if (digits.length < 12 || digits.length > 15) {
        setAuthError('Nomor telepon harus terdiri dari 12 sampai 15 digit.');
        return;
      }
      if (
        authPassword.length < 10 ||
        authPassword.length > 128 ||
        !/[A-Za-z]/.test(authPassword) ||
        !/[0-9]/.test(authPassword)
      ) {
        setAuthError('Password minimal 10 karakter dan harus mengandung huruf serta angka.');
        return;
      }
      if (authPassword !== authConfirmPassword) {
        setAuthError('Password dan konfirmasi password tidak sama.');
        return;
      }
    }
    setAuthBusy(true);
    setAuthError('');
    try {
      const response = await fetch(`/api/auth/${registering ? 'register' : 'login'}`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(
          registering
            ? {
              name: authName,
              username: authUsername,
              email: authEmail,
              phone: authPhone,
              password: authPassword,
            }
            : { loginId: authLoginId, password: authPassword },
        ),
      });
      const result = await readAuthResponse(response);
      if (!response.ok) throw new Error(result.error || 'Login gagal.');
      if (!result.user) throw new Error('Server tidak mengembalikan informasi akun.');
      const signedInUser = result.user;
      // Setelah akun masuk, getRedirect() membawa pengguna ke halaman tujuannya.
      pendingPurchaseRef.current =
        signedInUser.role === 'customer' ? (navigationState?.purchase ?? null) : null;
      pendingBuyNowRef.current =
        signedInUser.role === 'customer' && Boolean(navigationState?.buyNow);
      setUser(signedInUser);
      localStorage.setItem(sessionChangeKey, String(Date.now()));
      setShowLoginPassword(false);
      setAuthPassword('');
      setAuthConfirmPassword('');
      if (registering) {
        setAuthName('');
        setAuthUsername('');
        setAuthEmail('');
        setAuthPhone('');
      }
      setAuthError('');
    } catch (error) {
      setAuthError(error instanceof Error ? error.message : 'Login gagal. Coba lagi.');
    } finally {
      setAuthBusy(false);
    }
  }

  function logout() {
    openConfirm({
      title: 'Keluar dari akun?',
      message: `Apakah Anda yakin ingin keluar dari akun ${user?.displayName ?? ''}? Anda perlu masuk kembali untuk mengakses pesanan dan keranjang.`,
      confirmLabel: 'Ya, Keluar',
      cancelLabel: 'Batal',
      tone: 'warning',
      onConfirm: async () => {
        setAuthBusy(true);
        setAuthError('');
        try {
          const response = await fetch('/api/auth/logout', { method: 'POST' });
          const result = await readAuthResponse(response);
          if (!response.ok) throw new Error(result.error || 'Gagal keluar.');
          setUser(null);
          localStorage.setItem(sessionChangeKey, String(Date.now()));
          navigate(pagePath('shop'), { replace: true });
          setShowLoginPassword(false);
          clearAccountData();
          flash('Anda berhasil keluar dari akun.', 'success');
        } catch (error) {
          const message = error instanceof Error ? error.message : 'Gagal keluar. Coba lagi.';
          setAuthError(message);
          flash(message, 'error');
        } finally {
          setAuthBusy(false);
        }
      },
    });
  }

  async function saveProfile(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const digits = profilePhone.replace(/\D/g, '');
    if (digits.length < 12 || digits.length > 15) {
      setProfileError('Nomor telepon harus terdiri dari 12 sampai 15 digit.');
      return;
    }
    setProfileBusy(true);
    setProfileError('');
    try {
      const response = await fetch('/api/auth/profile', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          name: profileName,
          phone: profilePhone,
          address: profileAddress,
        }),
      });
      const result = await readAuthResponse(response);
      if (!response.ok) throw new Error(result.error || 'Gagal memperbarui profil.');
      if (!result.user) throw new Error('Server tidak mengembalikan informasi akun.');
      setUser(result.user);
      flash('Profil berhasil diperbarui.');
    } catch (error) {
      setProfileError(error instanceof Error ? error.message : 'Gagal memperbarui profil.');
    } finally {
      setProfileBusy(false);
    }
  }

  async function changeOwnPassword(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setPasswordError('');
    if (newPassword !== confirmNewPassword) {
      setPasswordError('Konfirmasi password baru tidak sama.');
      return;
    }
    setPasswordBusy(true);
    try {
      const response = await fetch('/api/auth/password', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ currentPassword, newPassword, confirmPassword: confirmNewPassword }),
      });
      const result = await readAuthResponse(response);
      if (!response.ok) throw new Error(result.error || 'Gagal mengganti password.');
      setCurrentPassword('');
      setNewPassword('');
      setConfirmNewPassword('');
      flash('Password berhasil diganti.');
    } catch (error) {
      setPasswordError(error instanceof Error ? error.message : 'Gagal mengganti password.');
    } finally {
      setPasswordBusy(false);
    }
  }

  async function refreshManagedUsers() {
    const response = await fetch('/api/auth/users');
    const result = await readAuthResponse(response);
    if (!response.ok) throw new Error(result.error || 'Gagal memuat daftar akun.');
    setManagedUsers(result.users ?? []);
  }

  async function createStaffAccount(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = event.currentTarget;
    const data = new FormData(form);
    setAccountsBusy(true);
    setAccountsError('');
    try {
      const response = await fetch('/api/auth/users', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          name: data.get('name'),
          username: data.get('username'),
          email: data.get('email'),
          phone: data.get('phone'),
          password: data.get('password'),
          role: 'admin',
        }),
      });
      const result = await readAuthResponse(response);
      if (!response.ok) throw new Error(result.error || 'Gagal membuat akun admin.');
      form.reset();
      await refreshManagedUsers();
      flash('Akun admin berhasil dibuat.');
    } catch (error) {
      setAccountsError(error instanceof Error ? error.message : 'Gagal membuat akun admin.');
    } finally {
      setAccountsBusy(false);
    }
  }

  async function saveEditedAdminAccount(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!editingAdminAccount) return;
    setEditAdminBusy(true);
    setEditAdminError('');
    try {
      const response = await fetch(`/api/auth/users/${editingAdminAccount.id}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          name: editAdminName.trim(),
          username: editAdminUsername.trim(),
          email: editAdminEmail.trim(),
          phone: editAdminPhone.trim(),
        }),
      });
      const result = await readAuthResponse(response);
      if (!response.ok) throw new Error(result.error || 'Gagal memperbarui akun admin.');
      await refreshManagedUsers();
      setEditingAdminAccount(null);
      flash('Data akun admin berhasil diperbarui.');
    } catch (error) {
      setEditAdminError(error instanceof Error ? error.message : 'Gagal memperbarui akun admin.');
    } finally {
      setEditAdminBusy(false);
    }
  }

  function openConfirm(config: ConfirmDialogState) {
    setConfirmDialog(config);
  }

  function deleteAdminAccount(account: AuthUser) {
    openConfirm({
      title: 'Hapus akun admin?',
      message: `Akun admin ${account.displayName} (@${account.loginId}) akan dihapus secara permanen dan tidak dapat dipulihkan.`,
      confirmLabel: 'Ya, Hapus Akun',
      tone: 'danger',
      onConfirm: async () => {
        setAccountsError('');
        try {
          const response = await fetch(`/api/auth/users/${account.id}`, {
            method: 'DELETE',
          });
          const result = await readAuthResponse(response);
          if (!response.ok) throw new Error(result.error || 'Gagal menghapus akun admin.');
          await refreshManagedUsers();
          flash(`Akun admin ${account.displayName} berhasil dihapus.`, 'warning');
        } catch (error) {
          const message = error instanceof Error ? error.message : 'Gagal menghapus akun admin.';
          setAccountsError(message);
          flash(message, 'error');
        }
      },
    });
  }

  function toggleManagedAccount(account: AuthUser) {
    const nextIsActive = !account.isActive;
    const executeToggle = async () => {
      setAccountsError('');
      try {
        const response = await fetch(`/api/auth/users/${account.id}/status`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ isActive: nextIsActive }),
        });
        const result = await readAuthResponse(response);
        if (!response.ok) throw new Error(result.error || 'Gagal mengubah status akun.');
        await refreshManagedUsers();
        flash(
          nextIsActive ? 'Akun admin berhasil diaktifkan.' : 'Akun admin telah dinonaktifkan.',
          nextIsActive ? 'success' : 'warning',
        );
      } catch (error) {
        const message = error instanceof Error ? error.message : 'Gagal mengubah status akun.';
        setAccountsError(message);
        flash(message, 'error');
      }
    };
    if (!nextIsActive) {
      openConfirm({
        title: 'Nonaktifkan akun admin?',
        message: `Akun ${account.displayName} (@${account.loginId}) akan langsung keluar dan tidak dapat login sampai diaktifkan kembali.`,
        confirmLabel: 'Ya, Nonaktifkan',
        tone: 'warning',
        onConfirm: executeToggle,
      });
      return;
    }
    void executeToggle();
  }

  function goToPage(nextPage: Page, id?: string, state?: NavigationState) {
    const path = pagePath(nextPage, id);
    if (path === location.pathname) return;
    setAuthError('');
    const go = () => navigate(path, { state });
    const transitionDocument = document as Document & {
      startViewTransition?: (callback: () => void) => {
        ready: Promise<void>;
        updateCallbackDone: Promise<void>;
        finished: Promise<void>;
      };
    };
    if (!transitionDocument.startViewTransition) {
      go();
      return;
    }
    try {
      const transition = transitionDocument.startViewTransition(() => flushSync(go));
      void Promise.allSettled([
        transition.ready,
        transition.updateCallbackDone,
        transition.finished,
      ]);
    } catch {
      go();
    }
  }

  const categories = ['Semua', ...categoriesList.map((item) => item.name)];
  const cartCount = Object.values(cart).reduce((sum, quantity) => sum + quantity, 0);
  const cartItems = products
    .filter((product) => cart[product.id])
    .map((product) => ({ ...product, quantity: cart[product.id] }));
  const cartTotal = cartItems.reduce((sum, product) => sum + product.price * product.quantity, 0);
  const selectedRemainingStock = currentSelectedProduct
    ? Math.max(0, currentSelectedProduct.stock - (cart[currentSelectedProduct.id] ?? 0))
    : 0;
  const visibleProducts = products
    .filter(
      (product) =>
        category === 'Semua' ||
        (categoryAliases[category] ?? [category]).includes(product.category),
    )
    .filter((product) => !hideOutOfStock || product.stock > 0)
    .filter(
      (product) =>
        product.name.toLowerCase().includes(query.toLowerCase()) ||
        product.description.toLowerCase().includes(query.toLowerCase()),
    )
    .sort((a, b) =>
      sort === 'Harga terendah'
        ? a.price - b.price
        : sort === 'Harga tertinggi'
          ? b.price - a.price
          : 0,
    );
  const catalogPageCount = Math.max(1, Math.ceil(visibleProducts.length / productsPerPage));
  const currentCatalogPage = Math.min(catalogPage, catalogPageCount);
  const paginatedProducts = visibleProducts.slice(
    (currentCatalogPage - 1) * productsPerPage,
    currentCatalogPage * productsPerPage,
  );
  const activeOrders = orders.filter(
    (order) =>
      order.status !== 'Selesai' &&
      order.status !== 'Dibatalkan' &&
      order.status !== 'Dikembalikan',
  );
  const historyOrders = orders.filter(
    (order) =>
      order.status === 'Selesai' ||
      order.status === 'Dibatalkan' ||
      order.status === 'Dikembalikan',
  );
  const trackingCounts = {
    'Belum Bayar': activeOrders.filter((order) =>
      ['Menunggu pembayaran', 'Menunggu konfirmasi'].includes(order.status),
    ).length,
    Dikemas: activeOrders.filter((order) => order.status === 'Diproses').length,
    Dikirim: activeOrders.filter((order) => order.status === 'Siap diambil').length,
  };
  const trackedOrders = activeOrders.filter((order) => {
    const matchesTab =
      trackingTab === 'Belum Bayar'
        ? ['Menunggu pembayaran', 'Menunggu konfirmasi'].includes(order.status)
        : trackingTab === 'Dikemas'
          ? order.status === 'Diproses'
          : order.status === 'Siap diambil';
    if (!matchesTab) return false;
    const needle = trackQuery.trim();
    if (!needle) return true;
    return order.id.toLowerCase().includes(needle.toLowerCase()) || order.phone.includes(needle);
  });
  const filteredHistoryOrders = historyOrders.filter(
    (order) =>
      order.status === historyTab &&
      order.id.toLowerCase().includes(historyQuery.trim().toLowerCase()),
  );
  const historyCounts = {
    Selesai: historyOrders.filter((order) => order.status === 'Selesai').length,
    Dikembalikan: historyOrders.filter((order) => order.status === 'Dikembalikan').length,
    Dibatalkan: historyOrders.filter((order) => order.status === 'Dibatalkan').length,
  };
  const reportOrders = orders.filter((order) => {
    if (order.status !== 'Selesai') return false;
    if (reportPaymentFilter !== 'Semua' && order.payment !== reportPaymentFilter) return false;
    const orderDate = order.createdAt.slice(0, 10);
    return (!reportFrom || orderDate >= reportFrom) && (!reportTo || orderDate <= reportTo);
  });
  const reportTotal = reportOrders.reduce((sum, order) => sum + order.total, 0);
  const reportAverage = reportOrders.length ? Math.round(reportTotal / reportOrders.length) : 0;
  const topSellingProducts = computeTopSellingProducts(reportOrders);
  const ownerTopSellingProducts = computeTopSellingProducts(
    orders.filter((order) => order.status === 'Selesai'),
  );
  const lowStockProducts = products
    .filter((product) => product.stock < 5)
    .sort((a, b) => a.stock - b.stock || a.name.localeCompare(b.name));
  const adminVisibleOrders = orders.filter((order) => {
    if (adminOrderStatus === 'Menunggu') {
      if (!order.status.startsWith('Menunggu')) return false;
    } else if (adminOrderStatus !== 'Semua' && order.status !== adminOrderStatus) {
      return false;
    }
    if (adminOrderPayment !== 'Semua' && order.payment !== adminOrderPayment) return false;
    if (adminOrderDate && order.createdAt.slice(0, 10) !== adminOrderDate) return false;
    if (adminOrderQuery.trim()) {
      const needle = adminOrderQuery.trim().toLowerCase();
      if (
        !order.id.toLowerCase().includes(needle) &&
        !order.customer.toLowerCase().includes(needle) &&
        !order.phone.includes(needle)
      ) {
        return false;
      }
    }
    return true;
  });
  const adminVisibleProducts = products.filter(
    (product) =>
      adminCategory === 'Semua' ||
      (categoryAliases[adminCategory] ?? [adminCategory]).includes(product.category),
  );
  const selectedCustomerOrder =
    routePage === 'order-detail' ? orders.find((order) => order.id === routeId) : undefined;
  const selectedAdminOrder =
    routePage === 'admin-order-detail' ? orders.find((order) => order.id === routeId) : undefined;
  const orderDetailReturnPage =
    navigationState?.returnTo ??
    (selectedCustomerOrder && historyOrders.includes(selectedCustomerOrder)
      ? 'history'
      : 'tracking');
  const adminOrderReturnPage: Page =
    navigationState?.returnTo === 'admin' ? 'admin' : 'admin-orders';

  function flash(message: string, type: NoticeType = 'success') {
    setNotice(message);
    setNoticeType(type);
    // Batalkan timer lama supaya pesan baru tidak ikut terhapus sebelum terbaca.
    window.clearTimeout(noticeTimer.current);
    noticeTimer.current = window.setTimeout(() => setNotice(''), type === 'error' ? 3800 : 3000);
  }

  function exportSalesToExcel() {
    const escapeCsv = (value: string | number) => {
      const text = String(value);
      const safeText = /^[\s]*[=+\-@]/.test(text) ? `'${text}` : text;
      return `"${safeText.replace(/"/g, '""')}"`;
    };
    const rows = [
      ['No. Pesanan', 'Tanggal', 'Pelanggan', 'Telepon', 'Pembayaran', 'Status', 'Total', 'Produk'],
      ...reportOrders.map((order) => [
        order.id,
        new Date(order.createdAt).toLocaleString('id-ID'),
        order.customer,
        order.phone,
        order.payment,
        order.status,
        order.total,
        order.items.map((item) => `${item.name} x${item.quantity}`).join('; '),
      ]),
    ];
    const csv = `\uFEFF${rows.map((row) => row.map(escapeCsv).join(',')).join('\r\n')}`;
    const url = URL.createObjectURL(new Blob([csv], { type: 'text/csv;charset=utf-8' }));
    const link = document.createElement('a');
    link.href = url;
    link.download = `laporan-penjualan-${new Date().toISOString().slice(0, 10)}.csv`;
    link.click();
    window.setTimeout(() => URL.revokeObjectURL(url), 1000);
  }

  function addToCartQuick(product: Product, goToCheckout = false) {
    if (!product.isActive) {
      flash('Produk ini sedang tidak tersedia.');
      return;
    }
    if (!authReady) {
      flash('Sedang memeriksa sesi login. Coba lanjutkan sebentar lagi.');
      return;
    }
    const existingQty = cart[product.id] ?? 0;
    const remainingStock = product.stock - existingQty;
    if (!user) {
      goToPage('login', undefined, {
        purchase: { productId: product.id, quantity: 1 },
        buyNow: goToCheckout,
      });
      return;
    }
    if (goToCheckout) {
      if (existingQty === 0) {
        if (remainingStock < 1) {
          flash('Stok produk sedang habis.');
          return;
        }
        setCart((current) => ({ ...current, [product.id]: 1 }));
      }
      goToPage('checkout');
      return;
    }
    if (remainingStock < 1) {
      flash('Jumlah di keranjang sudah mencapai batas stok.');
      return;
    }
    setCart((current) => ({
      ...current,
      [product.id]: (current[product.id] ?? 0) + 1,
    }));
    flash(`${product.name} ditambahkan ke keranjang.`);
  }

  function addSelectedToCart(goToCheckout = false) {
    const currentProduct = currentSelectedProduct;
    if (!currentProduct) return;
    if (!currentProduct.isActive) {
      flash('Produk ini sedang tidak tersedia.');
      return;
    }
    if (!authReady) {
      flash('Sedang memeriksa sesi login. Coba lanjutkan sebentar lagi.');
      return;
    }
    const existingQty = cart[currentProduct.id] ?? 0;
    const remainingStock = currentProduct.stock - existingQty;
    if (!user) {
      goToPage('login', undefined, {
        purchase: { productId: currentProduct.id, quantity: selectedQuantity },
        buyNow: goToCheckout,
      });
      return;
    }
    if (goToCheckout && existingQty > 0 && remainingStock < 1) {
      goToPage('checkout');
      return;
    }
    if (selectedQuantity < 1 || selectedQuantity > remainingStock) {
      flash('Jumlah melebihi stok yang tersedia.');
      return;
    }
    setCart((current) => ({
      ...current,
      [currentProduct.id]: (current[currentProduct.id] ?? 0) + selectedQuantity,
    }));
    if (goToCheckout) {
      goToPage('checkout');
      return;
    }
    flash(
      `${selectedQuantity} ${currentProduct.unit} ${currentProduct.name} ditambahkan ke keranjang.`,
    );
  }

  function removeCartItem(productId: string, name: string) {
    openConfirm({
      title: 'Hapus produk dari keranjang?',
      message: `Yakin ingin menghapus "${name}" dari keranjang belanja Anda?`,
      confirmLabel: 'Ya, Hapus',
      tone: 'warning',
      onConfirm: () => {
        setCart((current) => {
          const next = { ...current };
          delete next[productId];
          return next;
        });
        setSelectedCartIds((current) => current.filter((id) => id !== productId));
        flash(`${name} dihapus dari keranjang.`, 'warning');
      },
    });
  }

  function toggleCartSelect(productId: string) {
    setSelectedCartIds((current) =>
      current.includes(productId)
        ? current.filter((id) => id !== productId)
        : [...current, productId],
    );
  }

  function toggleCartSelectAll() {
    const allIds = cartItems.map((item) => item.id);
    if (allIds.length > 0 && selectedCartIds.length === allIds.length) {
      setSelectedCartIds([]);
    } else {
      setSelectedCartIds(allIds);
    }
  }

  function buyAgain(order: Order) {
    let addedCount = 0;
    const skippedNames: string[] = [];
    const nextCart: Record<string, number> = { ...cart };
    for (const item of order.items) {
      const product = products.find((candidate) => candidate.id === item.productId);
      if (!product || !product.isActive || product.stock <= 0) {
        skippedNames.push(item.name);
        continue;
      }
      const currentQty = nextCart[product.id] ?? 0;
      const targetQty = Math.min(product.stock, currentQty + item.quantity);
      if (targetQty > currentQty) {
        nextCart[product.id] = targetQty;
        addedCount += 1;
      } else {
        skippedNames.push(item.name);
      }
    }
    if (addedCount > 0) {
      setCart(nextCart);
      flash(
        skippedNames.length > 0
          ? `Produk tersedia ditambahkan ke keranjang (${skippedNames.length} produk sedang habis/tidak aktif).`
          : 'Produk dari pesanan ditambahkan kembali ke keranjang.',
        skippedNames.length > 0 ? 'warning' : 'success',
      );
      goToPage('cart');
    } else {
      flash('Semua produk pada pesanan ini sedang tidak tersedia atau stok habis.', 'warning');
    }
  }

  function deleteSelectedCartItems() {
    if (selectedCartIds.length === 0) return;
    const removeCount = selectedCartIds.length;
    const idsToDelete = [...selectedCartIds];
    openConfirm({
      title: `Hapus ${removeCount} produk terpilih?`,
      message: `Semua ${removeCount} produk yang dipilih akan dihapus dari keranjang belanja Anda.`,
      confirmLabel: 'Ya, Hapus Semua',
      tone: 'warning',
      onConfirm: () => {
        setCart((current) => {
          const next = { ...current };
          for (const id of idsToDelete) {
            delete next[id];
          }
          return next;
        });
        setSelectedCartIds([]);
        setCartEditMode(false);
        flash(`${removeCount} produk dihapus dari keranjang.`, 'warning');
      },
    });
  }

  function updateQuantity(productId: string, change: number) {
    const product = products.find((item) => item.id === productId);
    const currentQty = cart[productId] ?? 0;
    const nextQuantity = currentQty + change;
    if (nextQuantity <= 0 && product) {
      removeCartItem(productId, product.name);
      return;
    }
    if (change > 0 && (!product?.isActive || !product.stock || nextQuantity > product.stock)) {
      flash('Jumlah sudah mencapai batas stok yang tersedia.', 'warning');
      return;
    }
    setCart((current) => {
      if (nextQuantity <= 0) {
        const next = { ...current };
        delete next[productId];
        return next;
      }
      return { ...current, [productId]: Math.min(nextQuantity, product?.stock ?? nextQuantity) };
    });
  }

  async function placeOrder(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (cartItems.length === 0) return;
    const unavailableItems = cartItems.filter(
      (product) => !product.isActive || product.quantity > product.stock,
    );
    if (unavailableItems.length > 0) {
      setCart((current) => {
        const next = { ...current };
        for (const product of unavailableItems) {
          if (!product.isActive || product.stock === 0) {
            delete next[product.id];
          } else {
            next[product.id] = product.stock;
          }
        }
        return next;
      });
      flash('Keranjang diperbarui karena stok atau ketersediaan produk berubah.');
      return;
    }
    if (service === 'Diantar manual' && !deliveryAddress.trim()) {
      setDeliveryAddressOpen(true);
      return;
    }
    try {
      const response = await fetch('/api/store/orders', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          customer,
          phone,
          service,
          address: service === 'Diantar manual' ? deliveryAddress.trim() : '',
          note: checkoutNote.trim(),
          payment,
          items: cartItems.map(({ id, quantity }) => ({ productId: id, quantity })),
        }),
      });
      const result = await response.json();
      if (!response.ok) {
        flash(result.error || 'Gagal membuat pesanan.');
        void refreshStore(false);
        return;
      }
      if (Array.isArray(result.orders)) setOrders(result.orders);
      if (Array.isArray(result.products)) setProducts(result.products);
      setCart({});
      setCheckoutNote('');
      setTrackQuery(result.order?.id ?? '');
      setTrackingTab('Belum Bayar');
      navigate(pagePath('tracking'), { replace: true });
      flash(`Pesanan ${result.order?.id ?? ''} berhasil dibuat. Silakan selesaikan pembayaran.`);
    } catch {
      flash('Gagal menghubungi server. Coba lagi.');
    }
  }

  async function confirmPaymentByCustomer(order: Order, proofUrl: string) {
    if (
      order.payment !== 'QRIS' ||
      !proofUrl.startsWith('data:image/') ||
      getPaymentDeadline(order) <= Date.now() ||
      !['Menunggu pembayaran', 'Menunggu konfirmasi'].includes(order.status)
    ) {
      flash('Unggah bukti gambar QRIS untuk pesanan yang masih menunggu pembayaran.');
      return;
    }
    try {
      const response = await fetch(
        `/api/store/orders/${encodeURIComponent(order.id)}/payment-proof`,
        {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ proofUrl }),
        },
      );
      const result = await response.json();
      if (!response.ok) {
        flash(result.error || 'Gagal mengirim bukti pembayaran.');
        return;
      }
      if (Array.isArray(result.orders)) setOrders(result.orders);
      flash(`Bukti pembayaran pesanan ${order.id} dikirim ke admin untuk diverifikasi.`);
    } catch {
      flash('Gagal menghubungi server. Coba lagi.');
    }
  }

  async function rejectPaymentProof() {
    if (!rejectionOrder) return;
    const reason =
      rejectionReason === 'Alasan lain'
        ? customRejectionReason.trim()
        : rejectionReason || 'Bukti pembayaran ditolak oleh admin.';
    if (rejectionReason === 'Alasan lain' && !reason) return;
    try {
      const response = await fetch(
        `/api/store/orders/${encodeURIComponent(rejectionOrder.id)}/reject-payment`,
        {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ reason }),
        },
      );
      const result = await response.json();
      if (!response.ok) {
        flash(result.error || 'Gagal menolak bukti pembayaran.');
        return;
      }
      if (Array.isArray(result.orders)) setOrders(result.orders);
      flash(`Bukti pembayaran pesanan ${rejectionOrder.id} ditolak.`, 'warning');
      setRejectionOrder(null);
      setRejectionReason('');
      setCustomRejectionReason('');
    } catch {
      flash('Gagal menghubungi server. Coba lagi.');
    }
  }

  function cancelOrder(order: Order) {
    const currentOrder = orders.find((item) => item.id === order.id);
    if (
      !currentOrder ||
      cancelledOrderIds.current.has(currentOrder.id) ||
      !canCustomerCancelOrder(currentOrder)
    ) {
      return;
    }
    openConfirm({
      title: 'Batalkan pesanan ini?',
      message:
        'Apakah Anda yakin ingin membatalkan pesanan ini? Stok barang akan dikembalikan ke toko.',
      confirmLabel: 'Ya, Batalkan Pesanan',
      cancelLabel: 'Tidak, Kembali',
      tone: 'danger',
      onConfirm: async () => {
        cancelledOrderIds.current.add(currentOrder.id);
        try {
          const response = await fetch(
            `/api/store/orders/${encodeURIComponent(currentOrder.id)}/cancel`,
            {
              method: 'POST',
              headers: { 'Content-Type': 'application/json' },
              body: JSON.stringify({ reason: 'Dibatalkan oleh pelanggan.' }),
            },
          );
          const result = await response.json();
          if (!response.ok) {
            cancelledOrderIds.current.delete(currentOrder.id);
            flash(result.error || 'Gagal membatalkan pesanan.', 'error');
            return;
          }
          if (Array.isArray(result.orders)) setOrders(result.orders);
          if (Array.isArray(result.products)) setProducts(result.products);
          flash(`Pesanan ${currentOrder.id} telah dibatalkan.`, 'warning');
        } catch {
          cancelledOrderIds.current.delete(currentOrder.id);
          flash('Gagal menghubungi server. Coba lagi.', 'error');
        }
      },
    });
  }

  async function saveStoreSettings(partial: {
    qrisImage?: string;
    adminPhone?: string;
    merchantName?: string;
  }) {
    try {
      const response = await fetch('/api/store/settings', {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(partial),
      });
      const result = await response.json();
      if (!response.ok) {
        flash(result.error || 'Gagal menyimpan pengaturan toko.');
        return false;
      }
      if (result.settings) {
        setQrisImage(result.settings.qrisImage ?? '');
        if (result.settings.adminPhone) setAdminPhone(result.settings.adminPhone);
        if (result.settings.merchantName) setMerchantName(result.settings.merchantName);
      }
      return true;
    } catch {
      flash('Gagal menghubungi server.');
      return false;
    }
  }

  async function handleQrisUpload(event: React.ChangeEvent<HTMLInputElement>) {
    const input = event.currentTarget;
    const file = input.files?.[0];
    if (!file) return;
    setQrisUploadError('');
    try {
      const nextImage = await compressImageFile(file, {
        maxDimension: 1000,
        quality: 0.92,
        label: 'QRIS',
      });
      setQrisImage(nextImage);
      const ok = await saveStoreSettings({ qrisImage: nextImage });
      if (ok) flash('QRIS toko berhasil diperbarui.');
    } catch (error) {
      setQrisUploadError(
        error instanceof Error ? error.message : 'Gambar QRIS tidak dapat diproses.',
      );
    } finally {
      input.value = '';
    }
  }

  async function advanceOrder(order: Order) {
    try {
      const response = await fetch(`/api/store/orders/${encodeURIComponent(order.id)}/advance`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
      });
      const result = await response.json();
      if (!response.ok) {
        flash(result.error || 'Gagal memperbarui status pesanan.');
        return;
      }
      if (Array.isArray(result.orders)) setOrders(result.orders);
      const updatedOrder = Array.isArray(result.orders)
        ? result.orders.find((item: Order) => item.id === order.id)
        : undefined;
      flash(
        updatedOrder
          ? `Status pesanan ${order.id} diperbarui: ${getOrderStatusLabel(updatedOrder.status)}.`
          : `Status pesanan ${order.id} berhasil diperbarui.`,
      );
    } catch {
      flash('Gagal menghubungi server. Coba lagi.');
    }
  }

  function confirmAdvanceOrder(order: Order) {
    const isQrisVerify =
      order.payment === 'QRIS' &&
      Boolean(order.paymentProof) &&
      ['Menunggu pembayaran', 'Menunggu konfirmasi'].includes(order.status);
    const title = isQrisVerify
      ? `Terima pembayaran ${order.id}?`
      : order.status === 'Diproses'
        ? `Tandai ${order.id} sedang menuju alamat?`
        : `Konfirmasi pesanan ${order.id}?`;
    const message = isQrisVerify
      ? `Pastikan dana sebesar ${money(order.total)} sudah masuk. Setelah diterima, status pesanan akan berubah menjadi Pesanan Diproses.`
      : order.status === 'Diproses'
        ? 'Status pesanan akan diperbarui menjadi Pesanan Sedang Menuju Alamat.'
        : 'Status pesanan akan dilanjutkan ke tahap berikutnya.';
    openConfirm({
      title,
      message,
      confirmLabel: isQrisVerify ? 'Ya, Terima Pembayaran' : 'Ya, Lanjutkan',
      cancelLabel: 'Batal',
      tone: 'primary',
      onConfirm: () => advanceOrder(order),
    });
  }

  function confirmCompleteOrderByAdmin(order: Order, proofPhoto: string) {
    openConfirm({
      title: `Tandai pesanan ${order.id} selesai?`,
      message:
        order.payment === 'Tunai'
          ? `Pastikan pesanan telah diterima dan pembayaran tunai sebesar ${money(order.total)} sudah diterima.`
          : 'Pastikan pesanan sudah benar-benar diterima oleh pelanggan. Pesanan akan dipindahkan ke riwayat selesai.',
      confirmLabel: 'Ya, Tandai Selesai',
      cancelLabel: 'Batal',
      tone: 'primary',
      onConfirm: () => markOrderReceived(order, proofPhoto),
    });
  }

  async function markOrderReceived(order: Order, proofPhoto: string) {
    try {
      const response = await fetch(`/api/store/orders/${encodeURIComponent(order.id)}/receive`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ proofPhoto }),
      });
      const result = await response.json();
      if (!response.ok) {
        flash(result.error || 'Gagal mengonfirmasi penerimaan pesanan.');
        return;
      }
      if (Array.isArray(result.orders)) setOrders(result.orders);
      flash(`Penerimaan pesanan ${order.id} berhasil dikonfirmasi.`);
    } catch {
      flash('Gagal menghubungi server. Coba lagi.');
    }
  }

  async function submitStockAdjustment(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!stockModalProduct) return;
    const quantity = Math.floor(Number(stockAmount));
    const note = stockNote.trim();
    if (!note) {
      flash('Keterangan penyesuaian stok wajib diisi.');
      return;
    }
    try {
      const response = await fetch(
        `/api/store/products/${encodeURIComponent(stockModalProduct.id)}/stock`,
        {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ mode: stockMode, quantity, note }),
        },
      );
      const result = await response.json();
      if (!response.ok) {
        flash(result.error || 'Gagal menyesuaikan stok.');
        return;
      }
      if (Array.isArray(result.products)) setProducts(result.products);
      if (Array.isArray(result.stockHistories)) setStockHistories(result.stockHistories);
      setStockModalProduct(null);
      setStockNote('');
      flash('Stok produk berhasil diperbarui.');
    } catch {
      flash('Gagal menghubungi server.');
    }
  }

  async function submitAdminCancelOrder(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!adminCancelOrderTarget) return;
    const reason = adminCancelReason.trim();
    if (!reason) {
      flash('Alasan pembatalan wajib diisi.');
      return;
    }
    try {
      const response = await fetch(
        `/api/store/orders/${encodeURIComponent(adminCancelOrderTarget.id)}/cancel`,
        {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ reason }),
        },
      );
      const result = await response.json();
      if (!response.ok) {
        flash(result.error || 'Gagal membatalkan pesanan.');
        return;
      }
      if (Array.isArray(result.orders)) setOrders(result.orders);
      if (Array.isArray(result.products)) setProducts(result.products);
      void refreshStore(false);
      flash(`Pesanan ${adminCancelOrderTarget.id} dibatalkan dan stok dikembalikan.`, 'warning');
      setAdminCancelOrderTarget(null);
      setAdminCancelReason('');
    } catch {
      flash('Gagal menghubungi server.');
    }
  }

  async function createCategory(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const name = newCategoryName.trim();
    if (name.length < 2) {
      flash('Nama kategori minimal 2 karakter.');
      return;
    }
    try {
      const response = await fetch('/api/store/categories', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ name, description: newCategoryDescription.trim() }),
      });
      const result = await response.json();
      if (!response.ok) {
        flash(result.error || 'Gagal menambahkan kategori.');
        return;
      }
      if (Array.isArray(result.categories)) setCategoriesList(result.categories);
      setNewCategoryName('');
      setNewCategoryDescription('');
      flash('Kategori baru berhasil ditambahkan.');
    } catch {
      flash('Gagal menghubungi server.');
    }
  }

  function deleteCategory(categoryItem: CategoryItem) {
    openConfirm({
      title: 'Hapus kategori?',
      message: `Yakin ingin menghapus kategori "${categoryItem.name}"?`,
      confirmLabel: 'Ya, Hapus Kategori',
      tone: 'danger',
      onConfirm: async () => {
        try {
          const response = await fetch(`/api/store/categories/${categoryItem.id}`, {
            method: 'DELETE',
          });
          const result = await response.json();
          if (!response.ok) {
            flash(result.error || 'Kategori tidak dapat dihapus.', 'error');
            return;
          }
          if (Array.isArray(result.categories)) setCategoriesList(result.categories);
          flash(`Kategori "${categoryItem.name}" berhasil dihapus.`, 'warning');
        } catch {
          flash('Gagal menghubungi server.', 'error');
        }
      },
    });
  }

  async function compressProductImageFile(file: File, onDone: (dataUrl: string) => void) {
    try {
      const dataUrl = await compressImageFile(file, {
        maxDimension: 900,
        quality: 0.85,
        label: 'foto produk',
      });
      onDone(dataUrl);
    } catch (error) {
      flash(error instanceof Error ? error.message : 'Foto produk tidak dapat diproses.');
    }
  }

  function toggleProductAvailability(productId: string) {
    const product = products.find((item) => item.id === productId);
    const executeToggle = async () => {
      try {
        const response = await fetch(
          `/api/store/products/${encodeURIComponent(productId)}/toggle`,
          {
            method: 'POST',
          },
        );
        const result = await response.json();
        if (!response.ok) {
          flash(result.error || 'Gagal mengubah status produk.', 'error');
          return;
        }
        if (Array.isArray(result.products)) setProducts(result.products);
        flash(
          result.isActive ? 'Produk berhasil diaktifkan.' : 'Produk telah dinonaktifkan.',
          result.isActive ? 'success' : 'warning',
        );
      } catch {
        flash('Gagal menghubungi server.', 'error');
      }
    };
    if (product?.isActive) {
      openConfirm({
        title: `Nonaktifkan "${product.name}"?`,
        message: 'Produk yang dinonaktifkan tidak dapat dibeli pelanggan sampai diaktifkan kembali.',
        confirmLabel: 'Ya, Nonaktifkan',
        tone: 'warning',
        onConfirm: executeToggle,
      });
      return;
    }
    void executeToggle();
  }

  async function saveEditedProduct(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!editingProduct) return;
    const description = editProductDescription.trim();
    if (description.length < 10 || description.length > 500) {
      flash('Deskripsi harus terdiri dari 10 sampai 500 karakter.');
      return;
    }
    try {
      const response = await fetch(`/api/store/products/${encodeURIComponent(editingProduct.id)}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          name: editProductName.trim(),
          category: editProductCategory,
          price: Number(editProductPrice),
          unit: editProductUnit.trim() || 'pcs',
          image: editProductImage.trim() || editingProduct.image,
          description,
        }),
      });
      const result = await response.json();
      if (!response.ok) {
        flash(result.error || 'Gagal memperbarui produk.');
        return;
      }
      if (Array.isArray(result.products)) setProducts(result.products);
      setEditingProduct(null);
      flash('Data produk berhasil diperbarui.');
    } catch {
      flash('Gagal menghubungi server.');
    }
  }

  async function createProduct(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const formData = new FormData(event.currentTarget);
    const payload = {
      name: String(formData.get('name')).trim(),
      category: String(formData.get('category')),
      price: Number(formData.get('price')),
      stock: Number(formData.get('stock')),
      unit: String(formData.get('unit')).trim() || 'pcs',
      image: newProductImageData || String(formData.get('image')).trim() || productImages.rice,
      description: String(formData.get('description')).trim(),
    };
    try {
      const response = await fetch('/api/store/products', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      });
      const result = await response.json();
      if (!response.ok) {
        flash(result.error || 'Gagal menambahkan produk.');
        return;
      }
      if (Array.isArray(result.products)) setProducts(result.products);
      setNewProductImageData('');
      setAddProductOpen(false);
      void refreshStore(false);
      flash('Produk berhasil ditambahkan.');
    } catch {
      flash('Gagal menghubungi server.');
    }
  }

  // ==========================================================================
  // 4. Konfigurasi Menu Navigasi & Render Halaman Utama
  // ==========================================================================

  const navItems: { id: Page; label: string; icon: typeof Store }[] =
    user?.role === 'customer'
      ? [
        { id: 'shop', label: 'Belanja', icon: Store },
        { id: 'tracking', label: 'Pesanan', icon: ClipboardList },
        { id: 'history', label: 'Riwayat Pesanan', icon: Clock3 },
        { id: 'profile', label: 'Profil', icon: UserRound },
      ]
      : user?.role === 'admin'
        ? [
          { id: 'admin', label: 'Dashboard', icon: SlidersHorizontal },
          { id: 'admin-products', label: 'Produk', icon: Package },
          { id: 'admin-orders', label: 'Pesanan', icon: ClipboardList },
          { id: 'owner-reports', label: 'Laporan', icon: Download },
        ]
        : user?.role === 'owner'
          ? [
            { id: 'owner', label: 'Dashboard', icon: TrendingUp },
            { id: 'owner-reports', label: 'Laporan', icon: Download },
            { id: 'accounts', label: 'Kelola Admin', icon: UsersRound },
            { id: 'profile', label: 'Profil', icon: UserRound },
          ]
          : [
            { id: 'shop', label: 'Belanja', icon: Store },
            { id: 'tracking', label: 'Pesanan', icon: ClipboardList },
            { id: 'history', label: 'Riwayat Pesanan', icon: Clock3 },
          ];
  const isActiveNav = (id: Page) =>
    routePage === id ||
    (id === 'shop' && ['cart', 'checkout', 'product-detail'].includes(routePage)) ||
    (routePage === 'admin-order-detail' && id === adminOrderReturnPage) ||
    (routePage === 'order-detail' && id === orderDetailReturnPage);
  const showingAuth = page === 'login' || page === 'register';

  return (
    <div className={`app-shell ${page === 'register' ? 'register-shell' : ''}`} data-theme={theme}>
      {!showingAuth && (
        <header className="topbar">
          <button
            className="brand"
            onClick={() => goToPage(homePage)}
            aria-label="Ummi Barokah Shop, ke beranda"
          >
            <span className="brand-mark">
              <ShoppingBasket size={23} strokeWidth={2.2} />
            </span>
            <span className="brand-copy">
              <strong>Ummi Barokah</strong>
              <small>SHOP · BELANJA DEKAT</small>
            </span>
          </button>
          <div className="store-status-badge">
            <span className="live-dot" />
            <span>
              {!user
                ? 'Jelajahi katalog'
                : user.role === 'customer'
                  ? 'Buka Sekarang · Siap Antar'
                  : user.displayName}
            </span>
          </div>
          <nav className="main-nav" aria-label="Navigasi utama">
            {navItems.map(({ id, label, icon: Icon }) => (
              <button
                key={id}
                className={`nav-link ${isActiveNav(id) ? 'active' : ''}`}
                onClick={() => {
                  if (!user && id === 'shop' && page === 'shop') {
                    document.getElementById('catalog')?.scrollIntoView({ behavior: 'smooth' });
                  } else goToPage(id);
                }}
              >
                <Icon size={16} />
                <span>{label}</span>
                {id === 'tracking' && activeOrders.length > 0 && <i className="nav-dot" />}
              </button>
            ))}
          </nav>
          <div className="top-actions">
            <button
              className="theme-toggle"
              onClick={() => setTheme((current) => (current === 'light' ? 'dark' : 'light'))}
              aria-label={theme === 'light' ? 'Aktifkan mode gelap' : 'Aktifkan mode terang'}
              title={theme === 'light' ? 'Mode gelap' : 'Mode terang'}
            >
              {theme === 'light' ? <Moon size={17} /> : <Sun size={17} />}
            </button>
            {user?.role === 'customer' && (
              <button
                className="cart-button"
                onClick={() => goToPage('cart')}
                aria-label={`Keranjang, ${cartCount} barang`}
              >
                <ShoppingCart size={19} />
                <span className="cart-label">Keranjang</span>
                {cartCount > 0 && <b key={cartCount}>{cartCount}</b>}
              </button>
            )}
            {!user && (
              <button className="auth-login" onClick={() => goToPage('login')}>
                Masuk
              </button>
            )}
            {user && (
              <button className="auth-logout" onClick={logout} disabled={authBusy}>
                Keluar
              </button>
            )}
          </div>
        </header>
      )}

      <main
        className={`main-content ${showingAuth ? `auth-main ${page === 'register' ? 'register-main' : ''}` : ''}`}
      >
        {/* --- Pengalihan, Pemuatan Data, & URL Tidak Dikenal --- */}
        {redirect && <Navigate to={redirect.to} state={redirect.state} replace />}
        {page === 'loading' && !redirect && (
          <p className="page-subtitle" role="status">
            Memuat halaman…
          </p>
        )}
        {page === 'not-found' && (
          <div className="empty-state large">
            <CircleHelp size={28} />
            <h3>Halaman tidak ditemukan</h3>
            <p>Periksa kembali alamat yang dibuka.</p>
            <button className="text-action" onClick={() => goToPage(homePage)}>
              Kembali ke beranda <ArrowRight size={15} />
            </button>
          </div>
        )}
        {/* --- Halaman Registrasi & Login --- */}
        {showingAuth &&
          (page === 'register' ? (
            <section className="auth-card register-card" aria-labelledby="register-title">
              <div className="register-form-panel">
                <h1 id="register-title">Register</h1>
                <form className="auth-form" onSubmit={submitAuth}>
                  <label className="form-label">
                    Nama Lengkap
                    <input
                      autoComplete="name"
                      autoFocus
                      required
                      minLength={2}
                      maxLength={80}
                      value={authName}
                      onChange={(event) => setAuthName(event.target.value)}
                    />
                  </label>
                  <label className="form-label">
                    Username
                    <input
                      autoComplete="username"
                      required
                      minLength={3}
                      maxLength={32}
                      pattern="[A-Za-z0-9._-]+"
                      title="Gunakan huruf, angka, titik, garis bawah, atau tanda hubung."
                      value={authUsername}
                      onChange={(event) => setAuthUsername(event.target.value)}
                    />
                  </label>
                  <label className="form-label">
                    Email
                    <input
                      autoComplete="email"
                      type="email"
                      required
                      maxLength={254}
                      value={authEmail}
                      onChange={(event) => setAuthEmail(event.target.value)}
                    />
                  </label>
                  <label className="form-label">
                    No Telepon / Whatsapp
                    <input
                      autoComplete="tel"
                      type="tel"
                      required
                      minLength={12}
                      maxLength={15}
                      pattern="[0-9+\-\s]{12,20}"
                      title="Nomor telepon harus terdiri dari 12 sampai 15 digit angka."
                      value={authPhone}
                      onChange={(event) => setAuthPhone(event.target.value)}
                      placeholder="Contoh: 081234567890"
                    />
                  </label>
                  <label className="form-label">
                    Password
                    <input
                      autoComplete="new-password"
                      type="password"
                      required
                      minLength={10}
                      maxLength={128}
                      value={authPassword}
                      onChange={(event) => setAuthPassword(event.target.value)}
                      placeholder="Minimal 10 karakter (huruf & angka)"
                    />
                  </label>
                  <label className="form-label">
                    Konfirmasi Password
                    <input
                      autoComplete="new-password"
                      type="password"
                      required
                      minLength={10}
                      maxLength={128}
                      value={authConfirmPassword}
                      onChange={(event) => setAuthConfirmPassword(event.target.value)}
                    />
                  </label>
                  {authError && (
                    <p className="auth-error" role="alert">
                      {authError}
                    </p>
                  )}
                  <button
                    className="checkout-button auth-submit register-submit"
                    type="submit"
                    disabled={authBusy}
                  >
                    {authBusy ? 'Memproses…' : 'Register'}
                  </button>
                </form>
                <button
                  className="text-action register-switch"
                  type="button"
                  onClick={() => goToPage('login', undefined, navigationState ?? undefined)}
                >
                  Sudah punya akun? Masuk
                </button>
                <button
                  className="text-action auth-switch"
                  type="button"
                  onClick={() => goToPage('shop')}
                >
                  Kembali melihat katalog
                </button>
              </div>
              <aside className="register-brand-panel" aria-label="Ummi Barokah">
                <div className="register-brand-lockup">
                  <span className="register-brand-icon">
                    <ShoppingBasket size={34} strokeWidth={2.2} />
                  </span>
                  <span>
                    Ummi
                    <br />
                    Barokah
                  </span>
                </div>
              </aside>
            </section>
          ) : (
            <section className="auth-card login-card">
              <div className="auth-brand-mark">
                <ShoppingBasket size={25} />
              </div>
              <p className="eyebrow">UMMI BAROKAH SHOP</p>
              <h1>Masuk ke akun</h1>
              <p className="auth-description">
                Masuk atau daftar untuk melanjutkan pembelian. Pelanggan dapat masuk dengan email,
                username, atau nomor telepon.
              </p>
              <form className="auth-form" onSubmit={submitAuth}>
                <label className="form-label">
                  Email, username, atau nomor telepon
                  <input
                    autoComplete="username"
                    required
                    value={authLoginId}
                    onChange={(event) => setAuthLoginId(event.target.value)}
                    placeholder="Masukkan akun Anda"
                  />
                </label>
                <label className="form-label">
                  Password
                  <div className="password-input-wrap">
                    <input
                      autoComplete="current-password"
                      type={showLoginPassword ? 'text' : 'password'}
                      required
                      maxLength={128}
                      value={authPassword}
                      onChange={(event) => setAuthPassword(event.target.value)}
                    />
                    <button
                      className="password-toggle"
                      type="button"
                      aria-label={showLoginPassword ? 'Sembunyikan password' : 'Tampilkan password'}
                      aria-pressed={showLoginPassword}
                      title={showLoginPassword ? 'Sembunyikan password' : 'Tampilkan password'}
                      onClick={() => setShowLoginPassword((visible) => !visible)}
                    >
                      {showLoginPassword ? <EyeOff size={17} /> : <Eye size={17} />}
                    </button>
                  </div>
                </label>
                {authError && (
                  <p className="auth-error" role="alert">
                    {authError}
                  </p>
                )}
                <button className="checkout-button auth-submit" type="submit" disabled={authBusy}>
                  {authBusy ? 'Memproses…' : 'Masuk'}
                </button>
              </form>
              <button
                className="text-action auth-switch"
                type="button"
                onClick={() => goToPage('register', undefined, navigationState ?? undefined)}
              >
                Belum punya akun pelanggan? Daftar
              </button>
              <button
                className="text-action auth-switch"
                type="button"
                onClick={() => goToPage('shop')}
              >
                Kembali melihat katalog
              </button>
            </section>
          ))}
        {/* --- Halaman Detail Produk --- */}
        {page === 'product-detail' && currentSelectedProduct && (
          <section className="page-section product-detail-page">
            <button type="button" className="product-detail-back" onClick={() => goToPage('shop')}>
              <ChevronLeft size={17} /> Kembali ke katalog
            </button>
            <div className="product-detail-layout">
              <div className="product-detail-image">
                <img src={currentSelectedProduct.image} alt={currentSelectedProduct.name} />
              </div>
              <div className="product-detail-content">
                <p className="eyebrow">
                  {currentSelectedProduct.category} · {currentSelectedProduct.unit}
                </p>
                <h1>{currentSelectedProduct.name}</h1>
                <strong className="product-detail-price">
                  {money(currentSelectedProduct.price)}
                </strong>
                <p className="product-detail-stock">
                  {currentSelectedProduct.isActive
                    ? `${selectedRemainingStock} tersedia`
                    : 'Produk sedang tidak tersedia'}
                </p>
                <div className="product-detail-description">
                  <h2>Deskripsi produk</h2>
                  <p>{currentSelectedProduct.description || 'Deskripsi belum tersedia.'}</p>
                </div>
                {currentSelectedProduct.isActive && selectedRemainingStock > 0 ? (
                  <>
                    <label className="quantity-picker-label" htmlFor="product-detail-quantity">
                      Jumlah yang ingin dibeli
                    </label>
                    <div className="quantity-picker product-detail-quantity">
                      <button
                        className="icon-button"
                        type="button"
                        onClick={() => setSelectedQuantity((quantity) => Math.max(1, quantity - 1))}
                        disabled={selectedQuantity <= 1}
                        aria-label="Kurangi jumlah"
                      >
                        <Minus size={17} />
                      </button>
                      <input
                        id="product-detail-quantity"
                        type="number"
                        min="1"
                        max={selectedRemainingStock}
                        value={selectedQuantity}
                        onChange={(event) => {
                          const quantity = Number(event.target.value);
                          setSelectedQuantity(
                            Math.max(
                              1,
                              Math.min(selectedRemainingStock, Math.floor(quantity) || 1),
                            ),
                          );
                        }}
                        aria-label="Jumlah barang"
                      />
                      <button
                        className="icon-button"
                        type="button"
                        onClick={() =>
                          setSelectedQuantity((quantity) =>
                            Math.min(selectedRemainingStock, quantity + 1),
                          )
                        }
                        disabled={selectedQuantity >= selectedRemainingStock}
                        aria-label="Tambah jumlah"
                      >
                        <Plus size={17} />
                      </button>
                    </div>
                    <div className="quantity-subtotal">
                      <span>Subtotal</span>
                      <strong>{money(currentSelectedProduct.price * selectedQuantity)}</strong>
                    </div>
                  </>
                ) : (
                  <p className="unavailable-product-note" role="status">
                    {currentSelectedProduct.isActive
                      ? 'Produk sedang kehabisan stok.'
                      : 'Produk sedang tidak tersedia.'}
                  </p>
                )}
                <div className="product-detail-actions">
                  <button
                    type="button"
                    className="cart-outline-button product-detail-cart-btn"
                    onClick={() => addSelectedToCart(false)}
                    disabled={
                      !currentSelectedProduct.isActive ||
                      selectedRemainingStock < 1 ||
                      selectedQuantity > selectedRemainingStock
                    }
                    aria-label={`Tambah ${selectedQuantity} barang ke keranjang`}
                    title="Tambah ke keranjang"
                  >
                    <ShoppingCart size={20} />
                  </button>
                  <button
                    type="button"
                    className="checkout-button product-detail-buy-btn"
                    onClick={() => addSelectedToCart(true)}
                    disabled={
                      !currentSelectedProduct.isActive ||
                      selectedRemainingStock < 1 ||
                      (selectedQuantity > selectedRemainingStock &&
                        (cart[currentSelectedProduct.id] ?? 0) < 1)
                    }
                  >
                    {currentSelectedProduct.isActive
                      ? selectedRemainingStock < 1 && (cart[currentSelectedProduct.id] ?? 0) < 1
                        ? 'Stok habis'
                        : 'Beli Sekarang'
                      : 'Produk tidak aktif'}
                  </button>
                </div>
              </div>
            </div>
          </section>
        )}
        {page === 'product-detail' && !currentSelectedProduct && (
          <div className="empty-state large">
            <CircleHelp size={28} />
            <h3>Produk tidak ditemukan</h3>
            <p>Produk mungkin sudah tidak tersedia di katalog.</p>
            <button className="text-action" onClick={() => goToPage('shop')}>
              Lihat katalog <ArrowRight size={15} />
            </button>
          </div>
        )}
        {/* --- Halaman Beranda & Katalog Produk --- */}
        {page === 'shop' && (
          <>
            <section className="welcome-row">
              <div>
                <p className="eyebrow">
                  <span className="eyebrow-dot" /> TOKO HARIAN ANDALAN KELUARGA
                </p>
                <h1>Ummi Barokah Shop</h1>
                <p className="welcome-subtitle">
                  Belanja kebutuhan harian, lebih mudah dari rumah.
                </p>
              </div>
              <a className="map-chip" href={mapUrl} target="_blank" rel="noreferrer">
                <MapPin size={16} />
                <span>Lihat lokasi toko</span>
                <ArrowUpRight size={15} />
              </a>
            </section>

            <section className="hero-banner">
              <div className="hero-copy">
                <span className="hero-kicker">
                  <Sparkles size={14} /> BELANJA PRAKTIS, HATI TENANG
                </span>
                <h2>
                  Kebutuhan rumah
                  <br />
                  ada di dekatmu.
                </h2>
                <p>
                  Pilih produk favorit, pesan online, lalu tentukan cara pembayaran dan metode
                  pengambilan.
                </p>
                <div className="hero-badges-row">
                  <span className="hero-badge-item">
                    <Zap size={14} />
                    <span>Siap 15 Menit</span>
                  </span>
                  <span className="hero-badge-item">
                    <Truck size={14} />
                    <span>Antar / Ambil Toko</span>
                  </span>
                </div>
                <button
                  className="hero-cta"
                  onClick={() =>
                    (
                      document.getElementById('catalog-products') ??
                      document.getElementById('catalog')
                    )?.scrollIntoView({ behavior: 'smooth', block: 'start' })
                  }
                >
                  Mulai belanja <ArrowRight size={16} />
                </button>
              </div>
              <div
                className="hero-photo"
                role="img"
                aria-label="Bahan makanan segar untuk kebutuhan sehari-hari"
              >
                <div className="hero-photo-tag">
                  <span className="tag-spark">✳</span>
                  <span>
                    Belanja hari ini
                    <br />
                    <b>lebih ringkas.</b>
                  </span>
                </div>
              </div>
            </section>

            <section className="catalog-section" id="catalog">
              <div className="section-heading">
                <div>
                  <p className="eyebrow">PILIHAN UNTUK HARI INI</p>
                  <h2>Belanja kebutuhan</h2>
                </div>
                <span className="catalog-count">{visibleProducts.length} produk</span>
              </div>
              <div className="catalog-controls">
                <div className="category-list" aria-label="Kategori produk">
                  {categories.map((item) => (
                    <button
                      key={item}
                      className={`category-pill ${category === item ? 'selected' : ''}`}
                      onClick={() => {
                        setCategory(item);
                        setCatalogPage(1);
                      }}
                    >
                      {item}
                    </button>
                  ))}
                  <label className="stock-filter">
                    <input
                      type="checkbox"
                      checked={hideOutOfStock}
                      onChange={(event) => {
                        setHideOutOfStock(event.target.checked);
                        setCatalogPage(1);
                      }}
                    />
                    Sembunyikan stok habis
                  </label>
                </div>
                <div className="catalog-tools">
                  <label className="search-field">
                    <Search size={17} />
                    <input
                      ref={searchInput}
                      value={query}
                      onChange={(event) => {
                        setQuery(event.target.value);
                        setCatalogPage(1);
                      }}
                      placeholder="Cari produk..."
                    />
                    <kbd>⌘ K</kbd>
                  </label>
                  <label className="sort-field">
                    <Filter size={15} />
                    <select
                      value={sort}
                      onChange={(event) => {
                        setSort(event.target.value);
                        setCatalogPage(1);
                      }}
                    >
                      <option>Terbaru</option>
                      <option>Harga terendah</option>
                      <option>Harga tertinggi</option>
                    </select>
                    <ChevronDown size={14} />
                  </label>
                </div>
              </div>

              {visibleProducts.length > 0 ? (
                <div className="product-grid" id="catalog-products">
                  {paginatedProducts.map((product, index) => (
                    <article
                      className="product-card product-card-clickable"
                      key={product.id}
                      style={{ animationDelay: `${index * 55}ms` }}
                      onClick={() => goToPage('product-detail', product.id)}
                      onKeyDown={(event) => {
                        if (event.target === event.currentTarget && (event.key === 'Enter' || event.key === ' ')) {
                          event.preventDefault();
                          goToPage('product-detail', product.id);
                        }
                      }}
                      tabIndex={0}
                      role="link"
                      aria-label={`Lihat detail ${product.name}`}
                    >
                      <div className="product-image-wrap">
                        <div className="product-image-trigger">
                          <img src={product.image} alt={product.name} />
                        </div>
                        <span
                          className={`stock-tag ${product.stock > 0 && product.stock < 5 ? 'low' : ''} ${!product.isActive || product.stock === 0 ? 'unavailable' : ''
                            }`}
                        >
                          {!product.isActive
                            ? 'Tidak aktif'
                            : product.stock === 0
                              ? 'Stok Habis'
                              : product.stock < 5
                                ? `Menipis · Sisa ${product.stock}`
                                : product.category}
                        </span>
                      </div>
                      <div className="product-info">
                        <p className="product-category">
                          {product.category} <span>·</span> {product.unit}
                        </p>
                        <h3>{product.name}</h3>
                        <p className="product-description">
                          {product.description || 'Deskripsi belum tersedia.'}
                        </p>
                        <div className="product-footer" onClick={(event) => event.stopPropagation()}>
                          <div className="product-price-block">
                            <strong>{money(product.price)}</strong>
                            <small>Stok {product.stock}</small>
                          </div>
                          <div className="product-card-actions">
                            <button
                              type="button"
                              className="cart-outline-button card-cart-button"
                              onClick={(event) => {
                                event.stopPropagation();
                                addToCartQuick(product, false);
                              }}
                              disabled={
                                !product.isActive ||
                                product.stock === 0 ||
                                (cart[product.id] ?? 0) >= product.stock
                              }
                              aria-label={`Tambah ${product.name} ke keranjang`}
                              title={
                                !product.isActive
                                  ? 'Produk sedang tidak aktif'
                                  : product.stock === 0
                                    ? 'Stok habis'
                                    : 'Tambah ke keranjang'
                              }
                            >
                              <ShoppingCart size={16} />
                              {(cart[product.id] ?? 0) > 0 && (
                                <span className="card-cart-count">{cart[product.id]}</span>
                              )}
                            </button>
                            <button
                              type="button"
                              className="buy-now-button"
                              onClick={(event) => {
                                event.stopPropagation();
                                addToCartQuick(product, true);
                              }}
                              disabled={!product.isActive || product.stock === 0}
                            >
                              Beli Sekarang
                            </button>
                          </div>
                        </div>
                      </div>
                    </article>
                  ))}
                </div>
              ) : (
                <div className="empty-state">
                  <Search size={24} />
                  <h3>Produk belum ditemukan</h3>
                  <p>Coba kata kunci atau kategori lain.</p>
                </div>
              )}
              {catalogPageCount > 1 && (
                <nav className="catalog-pagination" aria-label="Paginasi katalog">
                  <button
                    className="catalog-page-button"
                    type="button"
                    onClick={() =>
                      setCatalogPage((pageNumber) =>
                        Math.max(1, Math.min(pageNumber, catalogPageCount) - 1),
                      )
                    }
                    disabled={currentCatalogPage === 1}
                  >
                    <ChevronLeft size={16} />
                    Sebelumnya
                  </button>
                  <span aria-live="polite">
                    Halaman <strong>{currentCatalogPage}</strong> dari {catalogPageCount}
                  </span>
                  <button
                    className="catalog-page-button"
                    type="button"
                    onClick={() =>
                      setCatalogPage(() => Math.min(catalogPageCount, currentCatalogPage + 1))
                    }
                    disabled={currentCatalogPage === catalogPageCount}
                  >
                    Selanjutnya
                    <ChevronRight size={16} />
                  </button>
                </nav>
              )}
            </section>
            <section className="service-strip">
              <div>
                <span className="service-icon green">
                  <Store size={19} />
                </span>
                <div>
                  <strong>Ambil langsung di toko</strong>
                  <small>Pesanan disiapkan setelah dikonfirmasi</small>
                </div>
              </div>
              <div>
                <span className="service-icon blue">
                  <Truck size={19} />
                </span>
                <div>
                  <strong>Pengantaran manual</strong>
                  <small>Atur langsung dengan admin toko</small>
                </div>
              </div>
            </section>
          </>
        )}

        {/* --- Halaman Keranjang Belanja --- */}
        {user?.role === 'customer' && page === 'cart' && (
          <section className="page-section cart-page">
            <div className="page-heading">
              <div>
                <p className="eyebrow">BELANJAANMU</p>
                <h1>Keranjang belanja</h1>
                <p className="page-subtitle">{cartCount} barang siap untuk checkout.</p>
              </div>
              <button className="text-action cart-continue-button" onClick={() => goToPage('shop')}>
                <ChevronLeft size={16} /> Lanjut belanja
              </button>
            </div>
            {cartItems.length ? (
              <div className="cart-page-layout">
                <div className="cart-page-items">
                  <div className="cart-shipping-meter">
                    <div className="meter-text">
                      <span>
                        {cartTotal >= 100000
                          ? '🎉 Pesanan memenuhi syarat pengantaran prioritas!'
                          : `Tambah ${money(Math.max(0, 100000 - cartTotal))} lagi untuk layanan prioritas!`}
                      </span>
                    </div>
                    <div className="meter-bar-track">
                      <div
                        className="meter-bar-fill"
                        style={{ width: `${Math.min(100, (cartTotal / 100000) * 100)}%` }}
                      />
                    </div>
                  </div>
                  <div className="cart-manage-toolbar">
                    {cartEditMode ? (
                      <>
                        <label className="cart-select-all">
                          <input
                            type="checkbox"
                            checked={
                              cartItems.length > 0 && selectedCartIds.length === cartItems.length
                            }
                            onChange={toggleCartSelectAll}
                          />
                          <span>Pilih semua ({cartItems.length})</span>
                        </label>
                        <div className="cart-manage-actions">
                          <button
                            type="button"
                            className="cart-bulk-delete-btn"
                            disabled={selectedCartIds.length === 0}
                            onClick={deleteSelectedCartItems}
                          >
                            <Trash2 size={14} /> Hapus ({selectedCartIds.length})
                          </button>
                          <button
                            type="button"
                            className="quiet-button"
                            onClick={() => {
                              setCartEditMode(false);
                              setSelectedCartIds([]);
                            }}
                          >
                            Selesai
                          </button>
                        </div>
                      </>
                    ) : (
                      <>
                        <span className="cart-toolbar-label">Daftar produk ({cartItems.length})</span>
                        <button
                          type="button"
                          className="quiet-button cart-edit-toggle"
                          onClick={() => {
                            setCartEditMode(true);
                            setSelectedCartIds([]);
                          }}
                        >
                          <Pencil size={13} /> Edit
                        </button>
                      </>
                    )}
                  </div>
                  <div className="cart-lines">
                    {cartItems.map((item) => (
                      <div
                        className={`cart-line ${cartEditMode ? 'is-editing' : ''}`}
                        key={item.id}
                      >
                        {cartEditMode && (
                          <input
                            type="checkbox"
                            className="cart-item-checkbox"
                            checked={selectedCartIds.includes(item.id)}
                            onChange={() => toggleCartSelect(item.id)}
                            aria-label={`Pilih ${item.name}`}
                          />
                        )}
                        <img src={item.image} alt="" />
                        <div className="cart-line-info">
                          <strong>{item.name}</strong>
                          <small>
                            {money(item.price)} / {item.unit}
                          </small>
                          <b>{money(item.price * item.quantity)}</b>
                        </div>
                        <div className="cart-line-controls">
                          <div className="quantity-control">
                            <button
                              type="button"
                              onClick={() => updateQuantity(item.id, -1)}
                              aria-label={`Kurangi ${item.name}`}
                            >
                              <Minus size={13} />
                            </button>
                            <span>{item.quantity}</span>
                            <button
                              type="button"
                              onClick={() => updateQuantity(item.id, 1)}
                              disabled={!item.isActive || item.quantity >= item.stock}
                              aria-label={`Tambah ${item.name}`}
                            >
                              <Plus size={13} />
                            </button>
                          </div>
                          {!cartEditMode && (
                            <button
                              type="button"
                              className="cart-delete-button"
                              onClick={() => removeCartItem(item.id, item.name)}
                              aria-label={`Hapus ${item.name} dari keranjang`}
                              title="Hapus produk"
                            >
                              <Trash2 size={15} />
                            </button>
                          )}
                        </div>
                      </div>
                    ))}
                  </div>
                </div>
                <aside className="cart-page-summary">
                  <p className="eyebrow">RINGKASAN PESANAN</p>
                  <div>
                    <span>Subtotal ({cartCount} barang)</span>
                    <strong>{money(cartTotal)}</strong>
                  </div>
                  <small>Biaya pengantaran, bila ada, dibicarakan langsung dengan admin.</small>
                  <button className="checkout-button" onClick={() => goToPage('checkout')}>
                    Lanjut ke checkout <ArrowRight size={17} />
                  </button>
                </aside>
              </div>
            ) : (
              <div className="empty-state large cart-empty-state">
                <ShoppingBag size={30} />
                <h3>Keranjang masih kosong</h3>
                <p>Yuk, pilih kebutuhan yang kamu cari.</p>
                <button className="text-action" onClick={() => goToPage('shop')}>
                  Kembali belanja <ArrowRight size={15} />
                </button>
              </div>
            )}
          </section>
        )}

        {/* --- Halaman Checkout --- */}
        {page === 'checkout' && (
          <section className="page-section cart-page">
            <div className="page-heading">
              <div>
                <p className="eyebrow">SATU LANGKAH LAGI</p>
                <h1>Konfirmasi pesanan</h1>
              </div>
              <button className="text-action cart-continue-button" onClick={() => goToPage('cart')}>
                <ChevronLeft size={16} /> Kembali ke keranjang
              </button>
            </div>
            <form className="checkout-form" onSubmit={placeOrder}>
              <label className="form-label">
                Nama penerima
                <input
                  required
                  minLength={2}
                  maxLength={80}
                  value={customer}
                  onChange={(event) => setCustomer(event.target.value)}
                  placeholder="Nama lengkap"
                />
              </label>
              <label className="form-label">
                Nomor WhatsApp
                <input
                  required
                  type="tel"
                  minLength={12}
                  maxLength={15}
                  pattern="[0-9+\-\s]{12,20}"
                  title="Nomor telepon harus terdiri dari 12 sampai 15 digit angka."
                  value={phone}
                  onChange={(event) => setPhone(event.target.value)}
                  placeholder="08xx xxxx xxxx"
                />
              </label>
              <fieldset className="choice-field">
                <legend>Cara menerima pesanan</legend>
                <label className={`choice-card ${service === 'Ambil di toko' ? 'chosen' : ''}`}>
                  <input
                    type="radio"
                    name="service"
                    value="Ambil di toko"
                    checked={service === 'Ambil di toko'}
                    onChange={() => setService('Ambil di toko')}
                  />
                  <Store size={18} />
                  <span>
                    <strong>Ambil di toko</strong>
                    <small>Admin memberi tahu saat siap</small>
                  </span>
                  <Check size={16} />
                </label>
                <label className={`choice-card ${service === 'Diantar manual' ? 'chosen' : ''}`}>
                  <input
                    type="radio"
                    name="service"
                    value="Diantar manual"
                    checked={service === 'Diantar manual'}
                    onChange={() => {
                      setService('Diantar manual');
                      if (!deliveryAddress && user?.address) {
                        setDeliveryAddress(user.address);
                      }
                    }}
                  />
                  <Truck size={18} />
                  <span>
                    <strong>Diantar manual</strong>
                    <small>Pengantaran dikoordinasikan langsung dengan admin</small>
                  </span>
                  <Check size={16} />
                </label>
              </fieldset>
              {service === 'Diantar manual' && (
                <div className="checkout-address-card">
                  <div className="checkout-address-head">
                    <span className="checkout-address-label">
                      <MapPin size={15} /> Alamat Pengiriman
                    </span>
                    <button
                      type="button"
                      className="checkout-change-address-btn"
                      onClick={() => setDeliveryAddressOpen(true)}
                    >
                      {deliveryAddress.trim() ? 'Ubah Alamat' : 'Tambah Alamat'}
                    </button>
                  </div>
                  {deliveryAddress.trim() ? (
                    <div className="checkout-address-body">
                      <strong>
                        {customer || user?.displayName} · {phone || user?.phone}
                      </strong>
                      <p>{deliveryAddress}</p>
                      {user?.address && deliveryAddress.trim() === user.address.trim() && (
                        <small className="saved-address-badge">Alamat tersimpan dari profil</small>
                      )}
                    </div>
                  ) : (
                    <p className="checkout-address-empty">
                      Belum ada alamat tersimpan. Tambahkan alamat pengiriman atau lengkapi di
                      halaman Profil agar otomatis terisi.
                    </p>
                  )}
                </div>
              )}
              <fieldset className="choice-field">
                <legend>Metode pembayaran</legend>
                <div className="payment-options">
                  <label
                    className={`payment-card qris-card-select ${payment === 'QRIS' ? 'chosen' : ''}`}
                  >
                    <span className="qris-recommend-badge">
                      <Sparkles size={9} /> Rekomendasi
                    </span>
                    <input
                      type="radio"
                      name="payment"
                      value="QRIS"
                      checked={payment === 'QRIS'}
                      onChange={() => setPayment('QRIS')}
                    />
                    <QrCode size={20} />
                    <strong>QRIS (Non-Tunai)</strong>
                    <small>BCA, Mandiri, BRI, GoPay, OVO, DANA, ShopeePay</small>
                  </label>
                  <label className={`payment-card ${payment === 'Tunai' ? 'chosen' : ''}`}>
                    <input
                      type="radio"
                      name="payment"
                      value="Tunai"
                      checked={payment === 'Tunai'}
                      onChange={() => setPayment('Tunai')}
                    />
                    <Banknote size={20} />
                    <strong>Tunai</strong>
                    <small>Saat ambil di toko / sesuai kurir</small>
                  </label>
                </div>
              </fieldset>
              <label className="form-label">
                Catatan pesanan <span className="optional">opsional</span>
                <input
                  maxLength={255}
                  value={checkoutNote}
                  onChange={(event) => setCheckoutNote(event.target.value)}
                  placeholder="Contoh: Bungkus terpisah atau titip di teras"
                />
              </label>
              <div className="checkout-total">
                <span>Total belanja</span>
                <strong>{money(cartTotal)}</strong>
              </div>
              <button className="checkout-button" type="submit">
                {payment === 'QRIS' ? 'Lanjut Bayar dengan QRIS' : 'Buat Pesanan'}{' '}
                <ArrowRight size={17} />
              </button>
              <p className="checkout-note">
                <CircleHelp size={14} />
                {payment === 'QRIS'
                  ? 'Kode QRIS resmi beserta nominal pesanan akan langsung ditampilkan untuk dipindai setelah pesanan dibuat.'
                  : 'Pesanan akan disiapkan oleh toko. Pembayaran dilakukan secara tunai saat pengambilan atau pengantaran.'}
              </p>
            </form>
          </section>
        )}

        {/* --- Halaman Pelacakan & Riwayat Pesanan Pelanggan --- */}
        {user && page === 'tracking' && (
          <section className="page-section tracking-page">
            <div className="page-heading">
              <div>
                <p className="eyebrow">PESANAN BERJALAN</p>
                <h1>Pesanan saya</h1>
                <p className="page-subtitle">
                  Pantau pesanan mulai dari belum bayar, dikemas, hingga dikirim ke alamat Anda.
                </p>
              </div>
              <span className="heading-icon">
                <Package size={21} />
              </span>
            </div>
            <div className="history-tabs" role="tablist" aria-label="Status pesanan berjalan">
              {(['Belum Bayar', 'Dikemas', 'Dikirim'] as const).map((tab) => (
                <button
                  key={tab}
                  type="button"
                  role="tab"
                  aria-selected={trackingTab === tab}
                  className={`history-tab-button ${trackingTab === tab ? 'active' : ''}`}
                  onClick={() => setTrackingTab(tab)}
                >
                  <span>{tab}</span>
                  <b>{trackingCounts[tab]}</b>
                </button>
              ))}
            </div>
            <div className="tracking-search">
              <Search size={18} />
              <input
                value={trackQuery}
                onChange={(event) => setTrackQuery(event.target.value)}
                placeholder="Masukkan nomor pesanan, contoh: UB-123456"
              />
              <button onClick={() => setTrackQuery(trackQuery.trim())}>Cari pesanan</button>
            </div>
            {trackedOrders.length === 0 ? (
              <div className="empty-state large">
                <ClipboardList size={30} />
                <h3>Tidak ada pesanan di tab {trackingTab}</h3>
                <p>
                  {trackQuery.trim()
                    ? 'Tidak ada pesanan yang cocok dengan pencarian Anda.'
                    : `Pesanan berstatus ${trackingTab.toLowerCase()} akan muncul di sini.`}
                </p>
                {historyOrders.length > 0 && (
                  <button className="text-action" onClick={() => goToPage('history')}>
                    Lihat riwayat pesanan <ArrowRight size={15} />
                  </button>
                )}
                <button className="text-action" onClick={() => goToPage('shop')}>
                  Mulai belanja <ArrowRight size={15} />
                </button>
              </div>
            ) : (
              <div className="order-list">
                {trackedOrders.map((order) => (
                  <OrderSummaryCard
                    key={order.id}
                    order={order}
                    products={products}
                    admin={false}
                    onCancel={cancelOrder}
                    onViewDetails={(selectedOrder) => {
                      goToPage('order-detail', selectedOrder.id, { returnTo: 'tracking' });
                    }}
                  />
                ))}
              </div>
            )}
          </section>
        )}

        {user && page === 'history' && (
          <section className="page-section tracking-page">
            <div className="page-heading">
              <div>
                <p className="eyebrow">RIWAYAT BELANJA</p>
                <h1>Riwayat pesanan</h1>
                <p className="page-subtitle">
                  Lihat pesanan selesai, dikembalikan, atau dibatalkan dan pesan kembali dengan
                  cepat.
                </p>
              </div>
              <span className="heading-icon">
                <Clock3 size={21} />
              </span>
            </div>
            <div className="history-tabs" role="tablist" aria-label="Kategori riwayat pesanan">
              {(['Selesai', 'Dikembalikan', 'Dibatalkan'] as const).map((tab) => (
                <button
                  key={tab}
                  type="button"
                  role="tab"
                  aria-selected={historyTab === tab}
                  className={`history-tab-button ${historyTab === tab ? 'active' : ''}`}
                  onClick={() => setHistoryTab(tab)}
                >
                  <span>{tab}</span>
                  <b>{historyCounts[tab]}</b>
                </button>
              ))}
            </div>
            <div className="tracking-search">
              <Search size={18} />
              <input
                value={historyQuery}
                onChange={(event) => setHistoryQuery(event.target.value)}
                placeholder="Cari nomor pesanan"
              />
              <button onClick={() => setHistoryQuery(historyQuery.trim())}>Cari pesanan</button>
            </div>
            {filteredHistoryOrders.length === 0 ? (
              <div className="empty-state large">
                <ClipboardList size={30} />
                <h3>Belum ada pesanan {historyTab.toLowerCase()}</h3>
                <p>
                  {historyQuery.trim()
                    ? 'Tidak ada pesanan yang cocok dengan pencarian nomor pesanan.'
                    : `Pesanan berstatus ${historyTab.toLowerCase()} akan tampil di bagian ini.`}
                </p>
                <button className="text-action" onClick={() => goToPage('shop')}>
                  Mulai belanja <ArrowRight size={15} />
                </button>
              </div>
            ) : (
              <div className="history-shopee-list">
                {filteredHistoryOrders.map((order) => (
                  <article className="history-shopee-card" key={order.id}>
                    <div className="history-shopee-header">
                      <div>
                        <strong className="order-number">{order.id}</strong>
                        <small>
                          {new Date(order.createdAt).toLocaleString('id-ID', {
                            dateStyle: 'medium',
                            timeStyle: 'short',
                          })}
                        </small>
                      </div>
                      <span
                        className={`status-badge ${order.status === 'Selesai'
                          ? 'done'
                          : order.status === 'Dikembalikan'
                            ? 'pending'
                            : 'cancelled'
                          }`}
                      >
                        <i />
                        {order.status}
                      </span>
                    </div>
                    <div
                      className="order-summary-clickable"
                      onClick={() => goToPage('order-detail', order.id, { returnTo: 'history' })}
                      onKeyDown={(event) => {
                        if (event.key === 'Enter' || event.key === ' ') {
                          event.preventDefault();
                          goToPage('order-detail', order.id, { returnTo: 'history' });
                        }
                      }}
                      role="link"
                      tabIndex={0}
                    >
                      <div className="history-shopee-items">
                        {(() => {
                          const visibleItems = order.items.slice(0, 2);
                          const extraCount = Math.max(0, order.items.length - visibleItems.length);
                          return (
                            <>
                              {visibleItems.map((item) => {
                                const catalogProduct = products.find(
                                  (product) => product.id === item.productId,
                                );
                                return (
                                  <div className="history-shopee-item" key={item.productId}>
                                    {catalogProduct?.image ? (
                                      <img src={catalogProduct.image} alt={item.name} />
                                    ) : (
                                      <span className="history-item-placeholder">
                                        <Package size={20} />
                                      </span>
                                    )}
                                    <div className="history-shopee-item-info">
                                      <strong>{item.name}</strong>
                                      <small>
                                        {item.quantity} pcs × {money(item.price)}
                                      </small>
                                    </div>
                                    <strong className="history-shopee-item-price">
                                      {money(item.price * item.quantity)}
                                    </strong>
                                  </div>
                                );
                              })}
                              {extraCount > 0 && (
                                <div className="order-summary-more">
                                  <span>Lihat {extraCount} produk lainnya</span>
                                </div>
                              )}
                            </>
                          );
                        })()}
                      </div>
                    </div>
                    <div className="history-shopee-footer">
                      <div className="history-shopee-total">
                        <span>
                          Total Pesanan ({order.items.reduce((sum, item) => sum + item.quantity, 0)}{' '}
                          barang):
                        </span>
                        <strong>{money(order.total)}</strong>
                      </div>
                      <div className="history-shopee-actions">
                        <button
                          type="button"
                          className="quiet-button"
                          onClick={() =>
                            goToPage('order-detail', order.id, { returnTo: 'history' })
                          }
                        >
                          Lihat Detail
                        </button>
                        <button
                          type="button"
                          className="primary-button history-buy-again-btn"
                          onClick={() => buyAgain(order)}
                        >
                          Beli Lagi
                        </button>
                      </div>
                    </div>
                  </article>
                ))}
              </div>
            )}
          </section>
        )}

        {user?.role === 'customer' && page === 'order-detail' && (
          <section className="page-section tracking-page">
            <div className="page-heading">
              <div>
                <p className="eyebrow">PESANAN SAYA</p>
                <h1>Detail pesanan</h1>
                <p className="page-subtitle">Informasi lengkap dan perkembangan pesanan Anda.</p>
              </div>
              <span className="heading-icon">
                <ClipboardList size={21} />
              </span>
            </div>
            <button
              className="text-action back-to-history"
              onClick={() => goToPage(orderDetailReturnPage)}
            >
              <ChevronLeft size={15} /> Kembali ke{' '}
              {orderDetailReturnPage === 'tracking' ? 'pesanan' : 'riwayat'}
            </button>
            {selectedCustomerOrder ? (
              <div className="shopee-detail-wrap">
                {/* Area cetak khusus (tersembunyi di layar, tercetak persis seperti nota Admin) */}
                <div className="print-only-invoice">
                  <InvoiceReceipt order={selectedCustomerOrder} merchantName={merchantName} />
                </div>

                <div
                  className={`shopee-detail-screen no-print ${selectedCustomerOrder.payment === 'QRIS' &&
                    ['Menunggu pembayaran', 'Menunggu konfirmasi'].includes(
                      selectedCustomerOrder.status,
                    )
                    ? 'is-qris-pay-view'
                    : ''
                    }`}
                >
                  {/* Kolom Kiri (Utama): No. Pesanan & Status, Daftar Produk, Bukti */}
                  <div className="shopee-detail-left">
                    {/* Card Header Status & No. Pesanan di ATAS */}
                    <div className="shopee-detail-card shopee-status-banner">
                      <div className="shopee-status-head">
                        <div>
                          <div className="shopee-top-order-id">
                            <span>No. Pesanan</span>
                            <strong>{selectedCustomerOrder.id}</strong>
                            <button
                              type="button"
                              className="shopee-copy-btn"
                              onClick={() => {
                                void navigator.clipboard?.writeText(selectedCustomerOrder.id);
                                flash(
                                  `Nomor pesanan ${selectedCustomerOrder.id} disalin.`,
                                  'success',
                                );
                              }}
                              aria-label="Salin nomor pesanan"
                            >
                              <Copy size={12} /> Salin
                            </button>
                          </div>
                          <h2>{getOrderStatusLabel(selectedCustomerOrder.status)}</h2>
                        </div>
                        <span
                          className={`status-badge ${selectedCustomerOrder.status === 'Selesai'
                            ? 'done'
                            : selectedCustomerOrder.status === 'Dibatalkan'
                              ? 'cancelled'
                              : 'pending'
                            }`}
                        >
                          <i />
                          {getOrderStatusLabel(selectedCustomerOrder.status)}
                        </span>
                      </div>

                      {['Selesai', 'Dikembalikan', 'Dibatalkan'].includes(
                        selectedCustomerOrder.status,
                      ) && (
                          <div className="shopee-history-meta-inline">
                            <div className="shopee-meta-row">
                              <span>Metode Pembayaran</span>
                              <strong>{selectedCustomerOrder.payment}</strong>
                            </div>
                            <div className="shopee-meta-row">
                              <span>Waktu Pemesanan</span>
                              <strong>
                                {new Date(selectedCustomerOrder.createdAt).toLocaleString('id-ID', {
                                  dateStyle: 'medium',
                                  timeStyle: 'short',
                                })}
                              </strong>
                            </div>
                            {(selectedCustomerOrder.paidAt ||
                              selectedCustomerOrder.paymentVerifiedAt) && (
                                <div className="shopee-meta-row">
                                  <span>Waktu Pembayaran</span>
                                  <strong>
                                    {new Date(
                                      selectedCustomerOrder.paidAt ||
                                      selectedCustomerOrder.paymentVerifiedAt ||
                                      '',
                                    ).toLocaleString('id-ID', {
                                      dateStyle: 'medium',
                                      timeStyle: 'short',
                                    })}
                                  </strong>
                                </div>
                              )}
                            {getOrderCompletedAt(selectedCustomerOrder) && (
                              <div className="shopee-meta-row">
                                <span>Waktu Selesai</span>
                                <strong>
                                  {new Date(
                                    getOrderCompletedAt(selectedCustomerOrder) || '',
                                  ).toLocaleString('id-ID', {
                                    dateStyle: 'medium',
                                    timeStyle: 'short',
                                  })}
                                </strong>
                              </div>
                            )}
                          </div>
                        )}
                    </div>

                    {/* Banner Status QRIS tepat di bawah Status Card (sesuai desain mockup) */}
                    {selectedCustomerOrder.payment === 'QRIS' &&
                      ['Menunggu pembayaran', 'Menunggu konfirmasi'].includes(
                        selectedCustomerOrder.status,
                      ) && (
                        <div className="order-qris-status-banner shopee-qris-left-banner">
                          <div className="pulse-dot-wrap">
                            <span className="pulse-dot" />
                            <span className="pulse-ping" />
                          </div>
                          <div>
                            <strong>
                              {selectedCustomerOrder.paymentProof
                                ? 'Bukti Pembayaran Sedang Ditinjau Admin Toko'
                                : selectedCustomerOrder.status === 'Menunggu pembayaran'
                                  ? 'Menunggu Pembayaran Non-Tunai QRIS'
                                  : 'Menunggu Konfirmasi Pesanan'}
                            </strong>
                            <p>
                              {selectedCustomerOrder.paymentProof
                                ? 'Bukti transfer sudah dikirim untuk diverifikasi admin.'
                                : selectedCustomerOrder.status === 'Menunggu pembayaran'
                                  ? 'Pindai kode QRIS melalui m-Banking atau e-Wallet apa saja.'
                                  : 'Menunggu konfirmasi admin sebelum pembayaran dilanjutkan.'}
                            </p>
                          </div>
                        </div>
                      )}

                    {/* Card Produk yang Dipesan (Foto, Nama, Jumlah, Subtotal, Total) */}
                    <div className="shopee-detail-card">
                      <div className="shopee-section-title">
                        <Store size={16} />
                        <strong>{merchantName}</strong>
                      </div>
                      <div className="shopee-detail-items">
                        {selectedCustomerOrder.items.map((item) => {
                          const catalogProduct = products.find(
                            (product) => product.id === item.productId,
                          );
                          return (
                            <div className="history-shopee-item" key={item.productId}>
                              {catalogProduct?.image ? (
                                <img src={catalogProduct.image} alt={item.name} />
                              ) : (
                                <span className="history-item-placeholder">
                                  <Package size={20} />
                                </span>
                              )}
                              <div className="history-shopee-item-info">
                                <strong>{item.name}</strong>
                                <small>
                                  x{item.quantity} pcs · {money(item.price)}
                                </small>
                              </div>
                              <strong className="history-shopee-item-price">
                                {money(item.price * item.quantity)}
                              </strong>
                            </div>
                          );
                        })}
                      </div>
                      <div className="shopee-detail-total-row">
                        <span>Total Pesanan</span>
                        <strong>{money(selectedCustomerOrder.total)}</strong>
                      </div>
                      {['Menunggu pembayaran', 'Menunggu konfirmasi'].includes(
                        selectedCustomerOrder.status,
                      ) && (
                          <div className="shopee-unpaid-inline-actions">
                            {canCustomerCancelOrder(selectedCustomerOrder) ? (
                              <button
                                type="button"
                                className="order-action cancel-order-action"
                                onClick={() => cancelOrder(selectedCustomerOrder)}
                              >
                                <X size={14} /> Batalkan pesanan
                              </button>
                            ) : (
                              <span />
                            )}
                            <button
                              type="button"
                              className="quiet-button shopee-print-receipt-subtle"
                              onClick={() => window.print()}
                            >
                              <Printer size={15} /> Cetak Struk
                            </button>
                          </div>
                        )}
                    </div>

                    {/* Pada tampilan bayar QRIS: Card Alamat & Accordion Panduan di kolom kiri */}
                    {selectedCustomerOrder.payment === 'QRIS' &&
                      ['Menunggu pembayaran', 'Menunggu konfirmasi'].includes(
                        selectedCustomerOrder.status,
                      ) && (
                        <>
                          <div className="shopee-detail-card">
                            <div className="shopee-section-title">
                              <MapPin size={16} />
                              <strong>
                                {selectedCustomerOrder.service === 'Ambil di toko'
                                  ? 'Ambil di Toko'
                                  : 'Alamat Pengiriman'}
                              </strong>
                            </div>
                            <p className="shopee-address-name">
                              {selectedCustomerOrder.customer} · {selectedCustomerOrder.phone}
                            </p>
                            <p className="shopee-address-text">
                              {selectedCustomerOrder.service === 'Ambil di toko'
                                ? `${merchantName} (silakan ambil pesanan langsung di toko)`
                                : selectedCustomerOrder.address || '-'}
                            </p>
                            {selectedCustomerOrder.note && (
                              <p className="shopee-address-note">
                                Catatan: {selectedCustomerOrder.note}
                              </p>
                            )}
                          </div>
                          <div className="shopee-qris-left-guide">
                            <QrisGuideAccordion
                              merchantName={merchantName}
                              formattedMoney={money(selectedCustomerOrder.total)}
                            />
                          </div>
                        </>
                      )}

                    {/* Notice Penolakan Bukti Pembayaran */}
                    {selectedCustomerOrder.paymentRejectionReason && (
                      <div className="payment-rejection-notice" role="status">
                        <strong>Bukti pembayaran perlu diperbaiki</strong>
                        <span>Alasan: {selectedCustomerOrder.paymentRejectionReason}</span>
                        <small>Silakan kirim ulang bukti pembayaran yang sesuai.</small>
                      </div>
                    )}

                    {/* Bukti Transfer / Bukti Penerimaan (+ Cetak Struk di samping bukti QRIS saat Dikemas/Dikirim) */}
                    {(selectedCustomerOrder.paymentProof ||
                      selectedCustomerOrder.proofPhoto ||
                      ['Diproses', 'Siap diambil'].includes(selectedCustomerOrder.status)) && (
                        <div className="shopee-detail-card shopee-proofs-card">
                          {(selectedCustomerOrder.paymentProof ||
                            ['Diproses', 'Siap diambil'].includes(selectedCustomerOrder.status)) && (
                              <div className="shopee-proof-print-row">
                                {selectedCustomerOrder.paymentProof && (
                                  <a
                                    className="proof-photo"
                                    href={selectedCustomerOrder.paymentProof}
                                    target="_blank"
                                    rel="noreferrer"
                                  >
                                    <img
                                      src={selectedCustomerOrder.paymentProof}
                                      alt="Bukti transfer pembayaran QRIS"
                                    />
                                    <span>Foto Bukti Transfer QRIS</span>
                                    <ArrowUpRight size={14} />
                                  </a>
                                )}
                                {['Diproses', 'Siap diambil'].includes(
                                  selectedCustomerOrder.status,
                                ) && (
                                    <button
                                      type="button"
                                      className="quiet-button shopee-print-receipt-subtle"
                                      onClick={() => window.print()}
                                    >
                                      <Printer size={15} /> Cetak Struk
                                    </button>
                                  )}
                              </div>
                            )}
                          {selectedCustomerOrder.proofPhoto && (
                            <a
                              className="proof-photo"
                              href={selectedCustomerOrder.proofPhoto}
                              target="_blank"
                              rel="noreferrer"
                            >
                              <img
                                src={selectedCustomerOrder.proofPhoto}
                                alt="Bukti foto penerimaan pesanan"
                              />
                              <span>Foto bukti penerimaan</span>
                              <ArrowUpRight size={14} />
                            </a>
                          )}
                        </div>
                      )}
                  </div>

                  {/* Kolom Kanan (Sidebar Desktop): Alamat, QRIS, WA, Aksi, & Cetak Struk */}
                  <aside className="shopee-detail-right">
                    {/* Card Info Alamat Pengiriman / Ambil di Toko (bila bukan tampilan bayar QRIS) */}
                    {!(
                      selectedCustomerOrder.payment === 'QRIS' &&
                      ['Menunggu pembayaran', 'Menunggu konfirmasi'].includes(
                        selectedCustomerOrder.status,
                      )
                    ) && (
                        <div className="shopee-detail-card">
                          <div className="shopee-section-title">
                            <MapPin size={16} />
                            <strong>
                              {selectedCustomerOrder.service === 'Ambil di toko'
                                ? 'Ambil di Toko'
                                : 'Alamat Pengiriman'}
                            </strong>
                          </div>
                          <p className="shopee-address-name">
                            {selectedCustomerOrder.customer} · {selectedCustomerOrder.phone}
                          </p>
                          <p className="shopee-address-text">
                            {selectedCustomerOrder.service === 'Ambil di toko'
                              ? `${merchantName} (silakan ambil pesanan langsung di toko)`
                              : selectedCustomerOrder.address || '-'}
                          </p>
                          {selectedCustomerOrder.note && (
                            <p className="shopee-address-note">
                              Catatan: {selectedCustomerOrder.note}
                            </p>
                          )}
                        </div>
                      )}

                    {/* Kartu Pembayaran QRIS (persis seperti desain mockup di kanan) */}
                    {selectedCustomerOrder.payment === 'QRIS' &&
                      ['Menunggu pembayaran', 'Menunggu konfirmasi'].includes(
                        selectedCustomerOrder.status,
                      ) && (
                        <div className="shopee-qris-panel">
                          <QrisCard
                            compact
                            hideGuide
                            hideChannelsFooter
                            orderId={selectedCustomerOrder.id}
                            total={selectedCustomerOrder.total}
                            customerName={selectedCustomerOrder.customer}
                            customImage={qrisImage}
                            merchantName={merchantName}
                            adminPhone={adminPhone}
                            existingProof={selectedCustomerOrder.paymentProof}
                            paymentDeadlineAt={getPaymentDeadline(selectedCustomerOrder)}
                            onPaymentConfirmed={(proofUrl) =>
                              confirmPaymentByCustomer(selectedCustomerOrder, proofUrl)
                            }
                          />
                        </div>
                      )}

                    {/* Lokasi Toko (bila QRIS sudah terverifikasi) */}
                    {selectedCustomerOrder.payment === 'QRIS' &&
                      (selectedCustomerOrder.paymentVerifiedAt ||
                        (selectedCustomerOrder.paymentProof &&
                          ['Diproses', 'Siap diambil', 'Selesai'].includes(
                            selectedCustomerOrder.status,
                          ))) &&
                      selectedCustomerOrder.status !== 'Dibatalkan' && (
                        <div className="order-location-card">
                          <span className="order-location-icon">
                            <MapPin size={20} />
                          </span>
                          <div className="order-location-copy">
                            <p className="eyebrow">PEMBAYARAN TERVERIFIKASI</p>
                            <strong>Lokasi toko Ummi Barokah</strong>
                            <span>Petunjuk arah tersedia selama pesanan ini.</span>
                          </div>
                          <a
                            className="primary-button"
                            href={mapUrl}
                            target="_blank"
                            rel="noreferrer"
                          >
                            Google Maps <ArrowUpRight size={14} />
                          </a>
                        </div>
                      )}

                    {/* Tombol Chat Penjual di WhatsApp (disembunyikan pada tab Belum Bayar) */}
                    {!['Menunggu pembayaran', 'Menunggu konfirmasi'].includes(
                      selectedCustomerOrder.status,
                    ) && (
                        <a
                          className="shopee-wa-button"
                          href={buildWhatsAppOrderUrl(
                            adminPhone,
                            merchantName,
                            selectedCustomerOrder,
                          )}
                          target="_blank"
                          rel="noreferrer"
                        >
                          <MessageCircle size={18} />
                          <span>Hubungi Admin di WhatsApp</span>
                          <ArrowUpRight size={15} />
                        </a>
                      )}

                    {/* Tindakan Pesanan (Menerima Pesanan sebagai tombol utama mencolok) */}
                    {!['Menunggu pembayaran', 'Menunggu konfirmasi'].includes(
                      selectedCustomerOrder.status,
                    ) && (
                        <div className="shopee-detail-card shopee-detail-bottom-actions">
                          <CustomerOrderDetailActions
                            order={selectedCustomerOrder}
                            onReceive={markOrderReceived}
                            onCancel={cancelOrder}
                          />
                          {!['Diproses', 'Siap diambil'].includes(selectedCustomerOrder.status) && (
                            <button
                              type="button"
                              className="quiet-button shopee-print-receipt-subtle"
                              onClick={() => window.print()}
                            >
                              <Printer size={15} /> Cetak Struk
                            </button>
                          )}
                        </div>
                      )}
                  </aside>
                </div>
              </div>
            ) : (
              <div className="empty-state large">
                <CircleHelp size={28} />
                <h3>Pesanan tidak ditemukan</h3>
                <p>Pesanan mungkin tidak tersedia di akun ini.</p>
                <button className="text-action" onClick={() => goToPage(orderDetailReturnPage)}>
                  Kembali ke daftar pesanan <ArrowRight size={15} />
                </button>
              </div>
            )}
          </section>
        )}

        {/* --- Halaman Profil & Ganti Password Pengguna --- */}
        {user && page === 'profile' && (
          <section className="page-section profile-page">
            <div className="page-heading">
              <div>
                <p className="eyebrow">PENGATURAN AKUN</p>
                <h1>Profil saya</h1>
                <p className="page-subtitle">Perbarui informasi akun dan keamanan password.</p>
              </div>
              <span className="heading-icon">
                <UserRound size={21} />
              </span>
            </div>
            <div className="admin-block">
              <div className="block-heading">
                <div>
                  <p className="eyebrow">INFORMASI PENGGUNA</p>
                  <h2>Data profil</h2>
                </div>
              </div>
              <form className="auth-form" onSubmit={saveProfile}>
                <div className="form-row">
                  <label className="form-label">
                    Nama lengkap
                    <input
                      required
                      minLength={2}
                      maxLength={80}
                      value={profileName}
                      onChange={(event) => setProfileName(event.target.value)}
                    />
                  </label>
                  <label className="form-label">
                    Username
                    <input value={user.loginId} readOnly />
                  </label>
                </div>
                <div className="form-row">
                  <label className="form-label">
                    Email
                    <input value={user.email ?? '-'} readOnly />
                  </label>
                  <label className="form-label">
                    Nomor telepon
                    <input
                      required
                      type="tel"
                      minLength={12}
                      maxLength={15}
                      pattern="[0-9+\-\s]{12,20}"
                      title="Nomor telepon harus terdiri dari 12 sampai 15 digit angka."
                      value={profilePhone}
                      onChange={(event) => setProfilePhone(event.target.value)}
                    />
                  </label>
                </div>
                {user.role === 'customer' && (
                  <label className="form-label">
                    Alamat
                    <textarea
                      rows={3}
                      maxLength={500}
                      value={profileAddress}
                      onChange={(event) => setProfileAddress(event.target.value)}
                      placeholder="Alamat lengkap (opsional)"
                    />
                  </label>
                )}
                {profileError && (
                  <p className="auth-error" role="alert">
                    {profileError}
                  </p>
                )}
                <button className="primary-button" type="submit" disabled={profileBusy}>
                  {profileBusy ? 'Menyimpan…' : 'Simpan profil'}
                </button>
              </form>
            </div>
            <div className="admin-block">
              <div className="block-heading">
                <div>
                  <p className="eyebrow">KEAMANAN AKUN</p>
                  <h2>Ganti password</h2>
                </div>
              </div>
              <form className="auth-form" onSubmit={changeOwnPassword}>
                <label className="form-label">
                  Password saat ini
                  <input
                    type="password"
                    autoComplete="current-password"
                    required
                    maxLength={128}
                    value={currentPassword}
                    onChange={(event) => setCurrentPassword(event.target.value)}
                  />
                </label>
                <div className="form-row">
                  <label className="form-label">
                    Password baru
                    <input
                      type="password"
                      autoComplete="new-password"
                      required
                      minLength={10}
                      maxLength={128}
                      value={newPassword}
                      onChange={(event) => setNewPassword(event.target.value)}
                    />
                  </label>
                  <label className="form-label">
                    Konfirmasi password baru
                    <input
                      type="password"
                      autoComplete="new-password"
                      required
                      minLength={10}
                      maxLength={128}
                      value={confirmNewPassword}
                      onChange={(event) => setConfirmNewPassword(event.target.value)}
                    />
                  </label>
                </div>
                <small className="page-subtitle">
                  Minimal 10 karakter, berisi huruf dan angka.
                </small>
                {passwordError && (
                  <p className="auth-error" role="alert">
                    {passwordError}
                  </p>
                )}
                <button className="primary-button" type="submit" disabled={passwordBusy}>
                  {passwordBusy ? 'Memproses…' : 'Ganti password'}
                </button>
              </form>
            </div>
          </section>
        )}

        {/* --- Halaman Kelola Akun Admin & Audit Log (Owner) --- */}
        {user?.role === 'owner' && page === 'accounts' && (
          <section className="page-section admin-page">
            <div className="page-heading">
              <div>
                <p className="eyebrow">WEWENANG OWNER</p>
                <h1>Kelola akun admin</h1>
                <p className="page-subtitle">
                  Tambah, ubah, aktifkan/nonaktifkan, atau hapus akun Admin toko.
                </p>
              </div>
              <span className="heading-icon blue">
                <UsersRound size={21} />
              </span>
            </div>
            <div className="admin-block">
              <div className="block-heading">
                <div>
                  <p className="eyebrow">AKUN ADMIN</p>
                  <h2>Tambah akun Admin</h2>
                </div>
              </div>
              <form className="auth-form" onSubmit={createStaffAccount}>
                <div className="form-row">
                  <label className="form-label">
                    Nama lengkap
                    <input name="name" required minLength={2} maxLength={80} />
                  </label>
                  <label className="form-label">
                    Username
                    <input
                      name="username"
                      required
                      minLength={3}
                      maxLength={32}
                      pattern="[A-Za-z0-9._-]+"
                    />
                  </label>
                </div>
                <div className="form-row">
                  <label className="form-label">
                    Email
                    <input name="email" type="email" required maxLength={254} />
                  </label>
                  <label className="form-label">
                    Nomor telepon
                    <input
                      name="phone"
                      type="tel"
                      required
                      minLength={12}
                      maxLength={15}
                      pattern="[0-9+\-\s]{12,20}"
                      title="Nomor telepon harus terdiri dari 12 sampai 15 digit angka."
                    />
                  </label>
                </div>
                <label className="form-label">
                  Password awal
                  <input
                    name="password"
                    type="password"
                    required
                    minLength={12}
                    maxLength={128}
                    autoComplete="new-password"
                  />
                </label>
                <small className="page-subtitle">
                  Password minimal 12 karakter, berisi huruf dan angka.
                </small>
                {accountsError && (
                  <p className="auth-error" role="alert">
                    {accountsError}
                  </p>
                )}
                <button className="primary-button" type="submit" disabled={accountsBusy}>
                  {accountsBusy ? 'Menyimpan…' : 'Tambah akun admin'}
                </button>
              </form>
            </div>
            <div className="admin-block">
              <div className="block-heading">
                <div>
                  <p className="eyebrow">ADMIN TERDAFTAR</p>
                  <h2>
                    Daftar akun admin <span>{managedUsers.length}</span>
                  </h2>
                </div>
              </div>
              {accountsBusy && <p className="page-subtitle">Memuat daftar akun admin…</p>}
              {accountsError && (
                <p className="auth-error" role="alert">
                  {accountsError}
                </p>
              )}
              <div className="table-wrap">
                <table className="data-table">
                  <thead>
                    <tr>
                      <th>ADMIN</th>
                      <th>TELEPON</th>
                      <th>STATUS</th>
                      <th>AKSI</th>
                    </tr>
                  </thead>
                  <tbody>
                    {managedUsers.map((account) => (
                      <tr key={account.id}>
                        <td>
                          <div>
                            <strong>{account.displayName}</strong>
                            <small>
                              @{account.loginId} · {account.email}
                            </small>
                          </div>
                        </td>
                        <td data-label="Telepon">{account.phone ?? '-'}</td>
                        <td data-label="Status">
                          <span
                            className={`status-badge ${account.isActive ? 'done' : 'cancelled'}`}
                          >
                            <i />
                            {account.isActive ? 'Aktif' : 'Nonaktif'}
                          </span>
                        </td>
                        <td>
                          <div className="account-actions">
                            <button
                              type="button"
                              className="quiet-button"
                              onClick={() => {
                                setEditingAdminAccount(account);
                                setEditAdminName(account.displayName);
                                setEditAdminUsername(account.loginId);
                                setEditAdminEmail(account.email ?? '');
                                setEditAdminPhone(account.phone ?? '');
                                setEditAdminError('');
                              }}
                            >
                              <Pencil size={13} /> Edit
                            </button>
                            <button
                              type="button"
                              className="quiet-button"
                              onClick={() => void toggleManagedAccount(account)}
                            >
                              {account.isActive ? 'Nonaktifkan' : 'Aktifkan'}
                            </button>
                            <button
                              type="button"
                              className="quiet-button account-delete-button"
                              onClick={() => void deleteAdminAccount(account)}
                            >
                              <Trash2 size={13} /> Hapus
                            </button>
                          </div>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
              {!accountsBusy && managedUsers.length === 0 && (
                <div className="table-empty">Belum ada akun admin.</div>
              )}
            </div>
            <div className="admin-block">
              <div className="block-heading">
                <div>
                  <p className="eyebrow">KEAMANAN &amp; PELACAKAN</p>
                  <h2>
                    Audit log aktivitas <span>{auditLogs.length}</span>
                  </h2>
                </div>
              </div>
              <div className="table-wrap">
                <table className="data-table">
                  <thead>
                    <tr>
                      <th>WAKTU</th>
                      <th>PENGGUNA</th>
                      <th>AKTIVITAS</th>
                      <th>ENTITAS</th>
                    </tr>
                  </thead>
                  <tbody>
                    {auditLogs.slice(0, 25).map((log) => (
                      <tr key={log.id}>
                        <td data-label="Waktu">
                          {log.createdAt
                            ? new Date(log.createdAt).toLocaleString('id-ID', {
                              dateStyle: 'short',
                              timeStyle: 'short',
                            })
                            : '-'}
                        </td>
                        <td data-label="Pengguna">{log.userName}</td>
                        <td data-label="Aktivitas">
                          <span className="table-category">{log.action}</span>
                        </td>
                        <td data-label="Entitas">
                          {log.entityType || '-'}
                          {log.entityId ? ` #${log.entityId}` : ''}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
              {auditLogs.length === 0 && (
                <div className="table-empty">Belum ada aktivitas tercatat.</div>
              )}
            </div>
          </section>
        )}

        {/* --- Halaman Detail Pesanan Admin (Konsep Struk / Nota Digital) --- */}
        {user?.role === 'admin' && page === 'admin-order-detail' && (
          <section className="page-section admin-page admin-order-detail-page">
            <button
              type="button"
              className="product-detail-back no-print"
              onClick={() => goToPage(adminOrderReturnPage)}
            >
              <ChevronLeft size={17} /> Kembali ke{' '}
              {adminOrderReturnPage === 'admin' ? 'dashboard' : 'daftar pesanan'}
            </button>
            {selectedAdminOrder ? (
              <div className="admin-invoice-layout">
                {/* Kolom Kiri: Kartu Struk / Nota Digital */}
                <InvoiceReceipt
                  order={selectedAdminOrder}
                  merchantName={merchantName}
                  showProofLinks
                />

                {/* Kolom Kanan: Progres Status, Linimasa Terbuka, & Tombol Aksi */}
                <aside className="admin-invoice-sidebar no-print">
                  <div className="invoice-side-card">
                    <p className="eyebrow">PROGRES PESANAN</p>
                    <h2>Tahapan pesanan</h2>
                    <ol className="invoice-progress-list">
                      {orderFlowSteps.map((stepLabel, index) => {
                        const currentIndex = getOrderStepIndex(selectedAdminOrder.status);
                        const isCancelled = selectedAdminOrder.status === 'Dibatalkan';
                        const isCompleted =
                          !isCancelled &&
                          (index === 0 ||
                            index < currentIndex ||
                            selectedAdminOrder.status === 'Selesai');
                        const isCurrent =
                          !isCancelled &&
                          selectedAdminOrder.status !== 'Selesai' &&
                          index === currentIndex;
                        return (
                          <li
                            key={stepLabel}
                            className={`invoice-progress-item ${isCompleted ? 'completed' : isCurrent ? 'current' : ''
                              }`}
                          >
                            <span className="invoice-progress-dot">
                              {isCompleted ? <Check size={13} /> : index + 1}
                            </span>
                            <span>{stepLabel}</span>
                          </li>
                        );
                      })}
                    </ol>
                  </div>

                  {!['Selesai', 'Dibatalkan'].includes(selectedAdminOrder.status) && (
                    <div className="invoice-side-card">
                      <p className="eyebrow">TINDAKAN ADMIN</p>
                      <h2>Kelola pesanan</h2>
                      {renderAdminOrderActions({
                        order: selectedAdminOrder,
                        onAdvance: confirmAdvanceOrder,
                        onReceive: confirmCompleteOrderByAdmin,
                        onRejectPayment: setRejectionOrder,
                        onAdminCancel: (targetOrder) => {
                          setAdminCancelOrderTarget(targetOrder);
                          setAdminCancelReason('');
                        },
                      })}
                    </div>
                  )}

                  <div className="invoice-side-card">
                    <p className="eyebrow">RIWAYAT</p>
                    <h2>
                      Linimasa status ({selectedAdminOrder.statusHistory?.length ?? 0})
                    </h2>
                    {selectedAdminOrder.statusHistory &&
                      selectedAdminOrder.statusHistory.length > 0 ? (
                      <ul className="invoice-timeline-list">
                        {selectedAdminOrder.statusHistory.map((item, index) => (
                          <li key={`${item.toStatus}-${index}`}>
                            <span className="invoice-timeline-marker" />
                            <div>
                              <strong>{getOrderStatusLabel(item.toStatus as OrderStatus)}</strong>
                              {item.reason && <p>{item.reason}</p>}
                              {item.createdAt && (
                                <small>
                                  {new Date(item.createdAt).toLocaleString('id-ID', {
                                    dateStyle: 'medium',
                                    timeStyle: 'short',
                                  })}
                                </small>
                              )}
                            </div>
                          </li>
                        ))}
                      </ul>
                    ) : (
                      <p className="page-subtitle">Belum ada riwayat perubahan status.</p>
                    )}
                  </div>
                </aside>
              </div>
            ) : (
              <div className="empty-state large">
                <CircleHelp size={28} />
                <h3>Pesanan tidak ditemukan</h3>
                <p>Pesanan mungkin sudah dihapus atau ID tidak valid.</p>
                <button className="text-action" onClick={() => goToPage('admin-orders')}>
                  Kembali ke daftar pesanan <ArrowRight size={15} />
                </button>
              </div>
            )}
          </section>
        )}

        {/* --- Ruang Kerja Admin (Dashboard, Produk/Kategori/Stok, Pesanan) --- */}
        {user?.role === 'admin' && ['admin', 'admin-products', 'admin-orders'].includes(page) && (
          <section className="page-section admin-page">
            {page === 'admin' && (
              <div className="admin-greeting-banner">
                <p className="admin-greeting-text">{formatAdminGreeting(user)}</p>
                <span>Selamat bertugas di ruang kerja Ummi Barokah Shop.</span>
              </div>
            )}
            <div className="page-heading">
              <div>
                <p className="eyebrow">RUANG KERJA TOKO</p>
                <h1>
                  {page === 'admin'
                    ? 'Dashboard admin'
                    : page === 'admin-products'
                      ? 'Kelola produk'
                      : 'Kelola pesanan'}
                </h1>
                <p className="page-subtitle">
                  {page === 'admin'
                    ? 'Ringkasan operasional dan pembayaran yang perlu diverifikasi.'
                    : page === 'admin-products'
                      ? 'Kelola katalog, kategori, harga, dan stok produk.'
                      : 'Tinjau pembayaran dan perbarui status pesanan pelanggan.'}
                </p>
              </div>
              <span className="heading-icon orange">
                <SlidersHorizontal size={21} />
              </span>
            </div>
            {page === 'admin' && (
              <div className="admin-stats admin-stats-grid">
                <button
                  type="button"
                  className="admin-kpi-card"
                  onClick={() => {
                    setAdminCategory('Semua');
                    goToPage('admin-products');
                  }}
                >
                  <span>PRODUK AKTIF</span>
                  <strong>{products.filter((product) => product.isActive).length}</strong>
                  <small>
                    <Package size={13} /> Lihat halaman produk
                  </small>
                </button>
                <button
                  type="button"
                  className="admin-kpi-card"
                  onClick={() => {
                    setAdminOrderStatus('Menunggu');
                    goToPage('admin-orders');
                  }}
                >
                  <span>PESANAN BARU</span>
                  <strong>
                    {orders.filter((order) => order.status.startsWith('Menunggu')).length}
                  </strong>
                  <small>
                    <Clock3 size={13} /> Perlu ditinjau
                  </small>
                </button>
                <button
                  type="button"
                  className="admin-kpi-card is-warning"
                  onClick={() => setLowStockModalOpen(true)}
                >
                  <span>STOK MENIPIS / HABIS</span>
                  <strong>{lowStockProducts.length}</strong>
                  <small>
                    <ArrowDownRight size={13} /> Klik untuk lihat detail
                  </small>
                </button>
                <button
                  type="button"
                  className="admin-kpi-card"
                  onClick={() => {
                    setAdminOrderStatus('Menunggu konfirmasi');
                    goToPage('admin-orders');
                  }}
                >
                  <span>MENUNGGU VERIFIKASI</span>
                  <strong>
                    {orders.filter((order) => order.status === 'Menunggu konfirmasi').length}
                  </strong>
                  <small>
                    <ShieldCheck size={13} /> Menunggu tindakan admin
                  </small>
                </button>
                <button
                  type="button"
                  className="admin-kpi-card"
                  onClick={() => {
                    setAdminOrderStatus('Siap diambil');
                    goToPage('admin-orders');
                  }}
                >
                  <span>PESANAN SIAP DIANTAR</span>
                  <strong>
                    {orders.filter((order) => order.status === 'Siap diambil').length}
                  </strong>
                  <small>
                    <Truck size={13} /> Sedang menuju alamat
                  </small>
                </button>
                <button
                  type="button"
                  className="admin-kpi-card is-success"
                  onClick={() => {
                    setAdminOrderStatus('Selesai');
                    goToPage('admin-orders');
                  }}
                >
                  <span>PESANAN SELESAI</span>
                  <strong>{orders.filter((order) => order.status === 'Selesai').length}</strong>
                  <small>
                    <Check size={13} /> Transaksi selesai
                  </small>
                </button>
              </div>
            )}
            {page === 'admin' && (
              <div className="admin-block">
                <div className="block-heading">
                  <div>
                    <p className="eyebrow">PEMBAYARAN</p>
                    <h2>
                      Bukti QRIS menunggu verifikasi{' '}
                      <span>
                        {
                          orders.filter(
                            (order) =>
                              order.payment === 'QRIS' &&
                              order.status === 'Menunggu konfirmasi' &&
                              Boolean(order.paymentProof),
                          ).length
                        }
                      </span>
                    </h2>
                  </div>
                  <button
                    className="quiet-button"
                    onClick={() => {
                      setAdminOrderStatus('Semua');
                      goToPage('admin-orders');
                    }}
                  >
                    Semua pesanan <ArrowRight size={14} />
                  </button>
                </div>
                {orders.some(
                  (order) =>
                    order.payment === 'QRIS' &&
                    order.status === 'Menunggu konfirmasi' &&
                    Boolean(order.paymentProof),
                ) ? (
                  <div className="order-list compact">
                    {orders
                      .filter(
                        (order) =>
                          order.payment === 'QRIS' &&
                          order.status === 'Menunggu konfirmasi' &&
                          Boolean(order.paymentProof),
                      )
                      .map((order) => (
                        <OrderSummaryCard
                          key={order.id}
                          order={order}
                          products={products}
                          admin
                          onAdvance={confirmAdvanceOrder}
                          onRejectPayment={setRejectionOrder}
                          onViewDetails={(selectedOrder) =>
                            goToPage('admin-order-detail', selectedOrder.id, { returnTo: 'admin' })
                          }
                        />
                      ))}
                  </div>
                ) : (
                  <div className="table-empty">
                    <ClipboardList size={22} />
                    <span>Tidak ada bukti pembayaran yang menunggu verifikasi.</span>
                  </div>
                )}
              </div>
            )}
            {page === 'admin-products' && (
              <>
                <div className="admin-block">
                  <div className="block-heading">
                    <div>
                      <p className="eyebrow">INVENTARIS</p>
                      <h2>
                        Produk toko <span>{adminVisibleProducts.length}</span>
                      </h2>
                    </div>
                    <button className="primary-button" onClick={() => setAddProductOpen(true)}>
                      <Plus size={16} /> Tambah produk
                    </button>
                  </div>
                  <label className="admin-category-filter">
                    <Filter size={15} />
                    <span>Filter kategori</span>
                    <select
                      value={adminCategory}
                      onChange={(event) => setAdminCategory(event.target.value)}
                    >
                      {categories.map((item) => (
                        <option key={item} value={item}>
                          {item}
                        </option>
                      ))}
                    </select>
                  </label>
                  <div className="table-wrap desktop-inventory-only">
                    <table className="data-table inventory-table">
                      <thead>
                        <tr>
                          <th>PRODUK</th>
                          <th>KATEGORI</th>
                          <th>HARGA</th>
                          <th>STOK</th>
                          <th>STATUS</th>
                          <th>AKSI</th>
                        </tr>
                      </thead>
                      <tbody>
                        {adminVisibleProducts.map((product) => (
                          <tr key={product.id}>
                            <td>
                              <div className="table-product">
                                <img src={product.image} alt="" />
                                <span>
                                  <strong>{product.name}</strong>
                                  <small>{product.unit}</small>
                                </span>
                              </div>
                            </td>
                            <td data-label="Kategori">
                              <span className="table-category">{product.category}</span>
                            </td>
                            <td data-label="Harga">{money(product.price)}</td>
                            <td data-label="Stok">
                              <div className="stock-cell-wrap">
                                <span
                                  className={`stock-number ${product.stock < 5 ? 'warning' : ''}`}
                                >
                                  {product.stock}
                                </span>
                                {product.stock === 0 ? (
                                  <small className="stock-status-pill empty">Habis</small>
                                ) : product.stock < 5 ? (
                                  <small className="stock-status-pill low">Menipis</small>
                                ) : null}
                              </div>
                            </td>
                            <td data-label="Status">
                              <span
                                className={`status-badge ${product.isActive ? 'done' : 'cancelled'}`}
                              >
                                <i />
                                {product.isActive ? 'Aktif' : 'Nonaktif'}
                              </span>
                            </td>
                            <td>
                              <div className="product-admin-actions">
                                <button
                                  type="button"
                                  className="table-action-btn is-stock"
                                  onClick={() => {
                                    setStockModalProduct(product);
                                    setStockMode('add');
                                    setStockAmount('1');
                                    setStockNote('');
                                  }}
                                >
                                  Sesuaikan stok
                                </button>
                                <button
                                  type="button"
                                  className={`table-action-btn ${product.isActive ? 'is-danger' : 'is-stock'}`}
                                  onClick={() => toggleProductAvailability(product.id)}
                                >
                                  {product.isActive ? 'Nonaktifkan' : 'Aktifkan'}
                                </button>
                                <button
                                  type="button"
                                  className="table-action-btn is-edit"
                                  onClick={() => {
                                    setEditingProduct(product);
                                    setEditProductName(product.name);
                                    setEditProductCategory(product.category);
                                    setEditProductPrice(String(product.price));
                                    setEditProductUnit(product.unit);
                                    setEditProductImage(product.image);
                                    setEditProductDescription(product.description);
                                  }}
                                >
                                  Edit produk
                                </button>
                                <button
                                  type="button"
                                  className="table-action-btn is-preview"
                                  onClick={() => {
                                    setPreviewMode('card');
                                    setPreviewProduct(product);
                                  }}
                                >
                                  <Eye size={13} /> Pratinjau
                                </button>
                              </div>
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                  <div className="admin-product-mobile-list">
                    {adminVisibleProducts.map((product) => (
                      <article className="admin-product-mobile-card" key={product.id}>
                        <div className="admin-product-mobile-head">
                          <img src={product.image} alt={product.name} />
                          <div className="admin-product-mobile-title">
                            <strong>{product.name}</strong>
                            <small>
                              {product.unit} · {product.category}
                            </small>
                          </div>
                          <span
                            className={`status-badge ${product.isActive ? 'done' : 'cancelled'}`}
                          >
                            <i />
                            {product.isActive ? 'Aktif' : 'Nonaktif'}
                          </span>
                        </div>
                        <div className="admin-product-mobile-meta">
                          <div>
                            <span className="admin-product-mobile-label">Harga</span>
                            <strong>{money(product.price)}</strong>
                          </div>
                          <div>
                            <span className="admin-product-mobile-label">Stok</span>
                            <div className="stock-cell-wrap">
                              <strong
                                className={`stock-number ${product.stock < 5 ? 'warning' : ''}`}
                              >
                                {product.stock}
                              </strong>
                              {product.stock === 0 ? (
                                <small className="stock-status-pill empty">Habis</small>
                              ) : product.stock < 5 ? (
                                <small className="stock-status-pill low">Menipis</small>
                              ) : null}
                            </div>
                          </div>
                        </div>
                        <div className="admin-product-mobile-actions">
                          <button
                            type="button"
                            className="table-action-btn is-stock"
                            onClick={() => {
                              setStockModalProduct(product);
                              setStockMode('add');
                              setStockAmount('1');
                              setStockNote('');
                            }}
                          >
                            Sesuaikan stok
                          </button>
                          <button
                            type="button"
                            className="table-action-btn is-edit"
                            onClick={() => {
                              setEditingProduct(product);
                              setEditProductName(product.name);
                              setEditProductCategory(product.category);
                              setEditProductPrice(String(product.price));
                              setEditProductUnit(product.unit);
                              setEditProductImage(product.image);
                              setEditProductDescription(product.description);
                            }}
                          >
                            Edit produk
                          </button>
                          <button
                            type="button"
                            className="table-action-btn is-preview"
                            onClick={() => {
                              setPreviewMode('card');
                              setPreviewProduct(product);
                            }}
                          >
                            Pratinjau
                          </button>
                          <button
                            type="button"
                            className={`table-action-btn ${product.isActive ? 'is-danger' : 'is-stock'}`}
                            onClick={() => toggleProductAvailability(product.id)}
                          >
                            {product.isActive ? 'Nonaktifkan' : 'Aktifkan'}
                          </button>
                        </div>
                      </article>
                    ))}
                  </div>
                </div>
                <div className="admin-block qris-settings">
                  <div className="block-heading">
                    <div>
                      <p className="eyebrow">PEMBAYARAN NON-TUNAI</p>
                      <h2>QRIS Toko &amp; Pengaturan</h2>
                    </div>
                    <div className="qris-admin-actions">
                      <input
                        ref={qrisInput}
                        className="visually-hidden"
                        type="file"
                        accept="image/*"
                        aria-label="Unggah gambar QRIS toko"
                        onChange={handleQrisUpload}
                      />
                      <button
                        type="button"
                        className="primary-button"
                        onClick={() => qrisInput.current?.click()}
                      >
                        <ImagePlus size={16} />
                        {qrisImage ? 'Ganti Foto/Stiker QRIS' : 'Unggah Stiker QRIS Fisik'}
                      </button>
                      {qrisImage ? (
                        <button
                          type="button"
                          className="quiet-button"
                          onClick={() => {
                            openConfirm({
                              title: 'Reset ke QRIS Digital?',
                              message:
                                'Foto stiker QRIS khusus yang sedang dipakai akan dihapus dan sistem akan kembali ke QRIS Digital standar.',
                              confirmLabel: 'Ya, Reset QRIS',
                              cancelLabel: 'Batal',
                              tone: 'warning',
                              onConfirm: () => {
                                setQrisImage('');
                                void saveStoreSettings({ qrisImage: '' });
                                flash(
                                  'Kembali menggunakan QRIS Digital Standar Sistem.',
                                  'warning',
                                );
                              },
                            });
                          }}
                        >
                          Reset ke QRIS Digital
                        </button>
                      ) : (
                        <button
                          type="button"
                          className="quiet-button"
                          onClick={() => setQrisModalOpen(true)}
                        >
                          <QrCode size={15} /> Pratinjau QRIS
                        </button>
                      )}
                    </div>
                  </div>

                  {/* Merchant settings inputs */}
                  <div
                    style={{
                      display: 'grid',
                      gridTemplateColumns: 'repeat(auto-fit, minmax(240px, 1fr))',
                      gap: '12px',
                      marginBottom: '18px',
                    }}
                  >
                    <label className="form-label" style={{ marginBottom: 0 }}>
                      Nama Usaha / Toko di QRIS
                      <input
                        type="text"
                        value={merchantName}
                        onChange={(e) => {
                          const value = e.target.value.toUpperCase();
                          setMerchantName(value);
                          void saveStoreSettings({ merchantName: value });
                        }}
                        placeholder="Contoh: UMMI BAROKAH SHOP"
                      />
                    </label>
                    <label className="form-label" style={{ marginBottom: 0 }}>
                      Nomor WhatsApp Admin (Konfirmasi Transfer)
                      <input
                        type="tel"
                        maxLength={15}
                        value={adminPhone}
                        onChange={(e) => {
                          const value = e.target.value;
                          setAdminPhone(value);
                          void saveStoreSettings({ adminPhone: value });
                        }}
                        placeholder="081234567890"
                      />
                    </label>
                  </div>

                  <div
                    style={{
                      display: 'flex',
                      alignItems: 'center',
                      gap: '10px',
                      padding: '10px 14px',
                      background: '#f0fdf4',
                      border: '1px solid #bbf7d0',
                      borderRadius: '10px',
                      marginBottom: '16px',
                    }}
                  >
                    <span className="live-dot" />
                    <span style={{ fontSize: '12px', color: '#166534', fontWeight: 700 }}>
                      Status:{' '}
                      {qrisImage
                        ? 'Menggunakan Foto Stiker QRIS Khusus (Gambar Sendiri)'
                        : 'Menggunakan QRIS Digital Dinamis (ASPI / Bank Indonesia Standard)'}
                    </span>
                  </div>

                  {/* Live preview in admin */}
                  <div style={{ maxWidth: '440px', margin: '0 auto' }}>
                    <QrisCard
                      compact
                      customImage={qrisImage}
                      merchantName={merchantName}
                      adminPhone={adminPhone}
                    />
                  </div>

                  {qrisUploadError && (
                    <p className="upload-error" role="alert">
                      {qrisUploadError}
                    </p>
                  )}
                </div>
                <div className="admin-block">
                  <div className="block-heading">
                    <div>
                      <p className="eyebrow">PENGELOMPOKAN</p>
                      <h2>
                        Kelola kategori <span>{categoriesList.length}</span>
                      </h2>
                    </div>
                  </div>
                  <form className="inline-category-form" onSubmit={createCategory}>
                    <input
                      required
                      minLength={2}
                      maxLength={60}
                      value={newCategoryName}
                      onChange={(event) => setNewCategoryName(event.target.value)}
                      placeholder="Nama kategori baru"
                    />
                    <input
                      maxLength={255}
                      value={newCategoryDescription}
                      onChange={(event) => setNewCategoryDescription(event.target.value)}
                      placeholder="Deskripsi singkat (opsional)"
                    />
                    <button className="primary-button" type="submit">
                      <Plus size={15} /> Tambah kategori
                    </button>
                  </form>
                  <div className="category-chip-grid">
                    {categoriesList.map((item) => {
                      const usedCount = products.filter(
                        (product) => product.category.toLowerCase() === item.name.toLowerCase(),
                      ).length;
                      return (
                        <div className="category-manage-chip" key={item.id}>
                          <div>
                            <strong>{item.name}</strong>
                            <small>{usedCount} produk</small>
                          </div>
                          <button
                            type="button"
                            className="quiet-button"
                            disabled={usedCount > 0}
                            title={
                              usedCount > 0
                                ? 'Kategori yang masih digunakan produk tidak dapat dihapus'
                                : 'Hapus kategori'
                            }
                            onClick={() => void deleteCategory(item)}
                          >
                            <X size={14} />
                          </button>
                        </div>
                      );
                    })}
                  </div>
                </div>
                <div className="admin-block">
                  <div className="block-heading">
                    <div>
                      <p className="eyebrow">RIWAYAT INVENTARIS</p>
                      <h2>
                        Riwayat perubahan stok <span>{stockHistories.length}</span>
                      </h2>
                    </div>
                  </div>
                  <div className="table-wrap">
                    <table className="data-table">
                      <thead>
                        <tr>
                          <th>WAKTU</th>
                          <th>PRODUK</th>
                          <th>JENIS</th>
                          <th>PERUBAHAN</th>
                          <th>KETERANGAN</th>
                          <th>OLEH</th>
                        </tr>
                      </thead>
                      <tbody>
                        {stockHistories.slice(0, 20).map((history) => (
                          <tr key={history.id}>
                            <td data-label="Waktu">
                              {history.createdAt
                                ? new Date(history.createdAt).toLocaleString('id-ID', {
                                  dateStyle: 'short',
                                  timeStyle: 'short',
                                })
                                : '-'}
                            </td>
                            <td data-label="Produk">{history.productName}</td>
                            <td data-label="Jenis">
                              <span className="table-category">{history.changeType}</span>
                            </td>
                            <td data-label="Perubahan">
                              <span className="stock-change-cell">
                                <span>{history.stockBefore}</span>
                                <span aria-hidden="true">→</span>
                                <strong>{history.stockAfter}</strong>
                              </span>
                            </td>
                            <td data-label="Keterangan">{history.note}</td>
                            <td data-label="Oleh">{history.userName}</td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                  {stockHistories.length === 0 && (
                    <div className="table-empty">Belum ada riwayat perubahan stok.</div>
                  )}
                </div>
              </>
            )}
            {page === 'admin-orders' && (
              <div className="admin-block">
                <div className="block-heading">
                  <div>
                    <p className="eyebrow">TRANSAKSI</p>
                    <h2>
                      Pesanan masuk <span>{adminVisibleOrders.length}</span>
                    </h2>
                  </div>
                </div>
                <div className="admin-order-filters">
                  <input
                    value={adminOrderQuery}
                    onChange={(event) => setAdminOrderQuery(event.target.value)}
                    placeholder="Cari no. pesanan, nama, atau telepon..."
                  />
                  <select
                    aria-label="Filter status pesanan"
                    value={adminOrderStatus}
                    onChange={(event) => setAdminOrderStatus(event.target.value)}
                  >
                    <option value="Semua">Semua status</option>
                    <option value="Menunggu">Konfirmasi Pembayaran (Semua)</option>
                    <option value="Menunggu pembayaran">Menunggu pembayaran</option>
                    <option value="Menunggu konfirmasi">Menunggu konfirmasi</option>
                    <option value="Diproses">Pesanan Diproses</option>
                    <option value="Siap diambil">Pesanan Sedang Menuju Alamat</option>
                    <option value="Selesai">Selesai</option>
                    <option value="Dibatalkan">Dibatalkan</option>
                  </select>
                  <select
                    aria-label="Filter metode pembayaran"
                    value={adminOrderPayment}
                    onChange={(event) => setAdminOrderPayment(event.target.value)}
                  >
                    <option value="Semua">Semua pembayaran</option>
                    <option value="QRIS">QRIS</option>
                    <option value="Tunai">Tunai</option>
                  </select>
                  <input
                    aria-label="Filter tanggal pesanan"
                    type="date"
                    value={adminOrderDate}
                    onChange={(event) => setAdminOrderDate(event.target.value)}
                  />
                </div>
                {adminVisibleOrders.length ? (
                  <div className="order-list compact">
                    {adminVisibleOrders.map((order) => (
                      <OrderSummaryCard
                        key={order.id}
                        order={order}
                        products={products}
                        admin
                        onAdvance={confirmAdvanceOrder}
                        onReceive={confirmCompleteOrderByAdmin}
                        onRejectPayment={setRejectionOrder}
                        onAdminCancel={(targetOrder) => {
                          setAdminCancelOrderTarget(targetOrder);
                          setAdminCancelReason('');
                        }}
                        onViewDetails={(selectedOrder) =>
                          goToPage('admin-order-detail', selectedOrder.id, {
                            returnTo: 'admin-orders',
                          })
                        }
                      />
                    ))}
                  </div>
                ) : (
                  <div className="table-empty">
                    <ClipboardList size={22} />
                    <span>Tidak ada pesanan yang sesuai filter.</span>
                  </div>
                )}
              </div>
            )}
          </section>
        )}

        {/* --- Halaman Dashboard Owner --- */}
        {user?.role === 'owner' && page === 'owner' && (
          <section className="page-section owner-page">
            <div className="page-heading">
              <div>
                <p className="eyebrow">RINGKASAN USAHA</p>
                <h1>Aktivitas toko</h1>
                <p className="page-subtitle">
                  Pantau transaksi dan kondisi operasional Ummi Barokah Shop.
                </p>
              </div>
              <span className="heading-icon blue">
                <TrendingUp size={21} />
              </span>
              <button
                className="primary-button owner-report-link"
                onClick={() => goToPage('owner-reports')}
              >
                <Download size={15} /> Laporan penjualan
              </button>
            </div>
            <div className="owner-stats">
              <div className="metric-card dark">
                <span className="metric-label">
                  TOTAL PENJUALAN SELESAI <TrendingUp size={15} />
                </span>
                <strong>
                  {money(
                    orders
                      .filter((order) => order.status === 'Selesai')
                      .reduce((sum, order) => sum + order.total, 0),
                  )}
                </strong>
                <small>Dari pesanan berstatus selesai</small>
                <span className="metric-decoration">UMI</span>
              </div>
              <div className="metric-card">
                <span className="metric-label">TOTAL PESANAN</span>
                <strong>{orders.length}</strong>
                <small>
                  <ShoppingBag size={13} /> Seluruh status pesanan
                </small>
                <span className="metric-accent lime" />
              </div>
              <div className="metric-card">
                <span className="metric-label">PESANAN DIPROSES</span>
                <strong>
                  {
                    orders.filter((order) =>
                      [
                        'Menunggu pembayaran',
                        'Menunggu konfirmasi',
                        'Diproses',
                        'Siap diambil',
                      ].includes(order.status),
                    ).length
                  }
                </strong>
                <small>
                  <Clock3 size={13} /> Belum selesai
                </small>
                <span className="metric-accent peach" />
              </div>
              <div className="metric-card">
                <span className="metric-label">PRODUK TERSEDIA</span>
                <strong>
                  {products.filter((product) => product.stock > 0).length}
                  <em> / {products.length}</em>
                </strong>
                <small>
                  <Package size={13} /> Produk dengan stok
                </small>
                <span className="metric-accent blue" />
              </div>
            </div>
            <div className="owner-grid owner-grid-extended">
              <section className="owner-panel sales-panel">
                <div className="panel-title">
                  <div>
                    <p className="eyebrow">PERFORMA PENJUALAN</p>
                    <h2>Pesanan per bulan</h2>
                  </div>
                  <span className="period-chip">
                    6 bulan terakhir <ChevronDown size={13} />
                  </span>
                </div>
                <SalesChart orders={orders} />
              </section>
              <section className="owner-panel status-panel">
                <div className="panel-title">
                  <div>
                    <p className="eyebrow">OPERASIONAL</p>
                    <h2>Status pesanan</h2>
                  </div>
                  <span className="panel-icon">
                    <ClipboardList size={17} />
                  </span>
                </div>
                <div className="status-breakdown">
                  {[
                    {
                      label: 'Dibuat / Konfirmasi Pembayaran',
                      count: orders.filter((order) =>
                        ['Menunggu pembayaran', 'Menunggu konfirmasi'].includes(order.status),
                      ).length,
                    },
                    {
                      label: 'Pesanan Diproses',
                      count: orders.filter((order) => order.status === 'Diproses').length,
                    },
                    {
                      label: 'Pesanan Sedang Menuju Alamat',
                      count: orders.filter((order) => order.status === 'Siap diambil').length,
                    },
                    {
                      label: 'Selesai',
                      count: orders.filter((order) => order.status === 'Selesai').length,
                    },
                    {
                      label: 'Dibatalkan',
                      count: orders.filter((order) => order.status === 'Dibatalkan').length,
                    },
                  ].map((item, index) => (
                    <div className="status-line" key={item.label}>
                      <span className={`status-marker marker-${index}`} />
                      <span>{item.label}</span>
                      <strong>{item.count}</strong>
                    </div>
                  ))}
                </div>
              </section>
              <section className="owner-panel low-stock-panel">
                <div className="panel-title">
                  <div>
                    <p className="eyebrow">LAPORAN KPI STOK</p>
                    <h2>
                      Produk stok menipis <span>{lowStockProducts.length}</span>
                    </h2>
                  </div>
                  <span className="panel-icon warning">
                    <AlertTriangle size={17} />
                  </span>
                </div>
                {lowStockProducts.length > 0 ? (
                  <div className="low-stock-kpi-list">
                    {lowStockProducts.map((product) => (
                      <div className="low-stock-kpi-row" key={product.id}>
                        <img src={product.image} alt="" />
                        <div className="low-stock-kpi-info">
                          <strong>{product.name}</strong>
                          <small>
                            {product.category} · {product.unit}
                          </small>
                        </div>
                        <span
                          className={`stock-status-pill ${product.stock === 0 ? 'empty' : 'low'}`}
                        >
                          {product.stock === 0 ? 'Habis' : `Sisa ${product.stock}`}
                        </span>
                      </div>
                    ))}
                  </div>
                ) : (
                  <div className="table-empty">
                    <Check size={18} />
                    <span>Semua stok produk berada di atas batas aman (≥ 5 unit).</span>
                  </div>
                )}
              </section>
            </div>
            <section className="owner-panel top-products-panel">
              <div className="panel-title">
                <div>
                  <p className="eyebrow">PERFORMA PRODUK</p>
                  <h2>Produk terlaris</h2>
                </div>
              </div>
              {ownerTopSellingProducts.length > 0 ? (
                <div className="top-products-list">
                  {ownerTopSellingProducts.map((item, index) => (
                    <div className="top-product-row" key={item.productId}>
                      <span className="top-product-rank">#{index + 1}</span>
                      <div>
                        <strong>{item.name}</strong>
                        <small>{item.quantity} terjual</small>
                      </div>
                      <strong>{money(item.revenue)}</strong>
                    </div>
                  ))}
                </div>
              ) : (
                <div className="table-empty">
                  <span>Belum ada produk terjual dari pesanan selesai.</span>
                </div>
              )}
            </section>
            <div className="owner-panel recent-panel">
              <div className="panel-title">
                <div>
                  <p className="eyebrow">AKTIVITAS TERBARU</p>
                  <h2>Pesanan terkini</h2>
                </div>
              </div>
              {orders.length ? (
                <div className="table-wrap owner-recent-table-wrap">
                  <table className="data-table owner-recent-table">
                    <thead>
                      <tr>
                        <th>PEMESAN</th>
                        <th>PRODUK</th>
                        <th>TOTAL</th>
                        <th>STATUS TERAKHIR</th>
                      </tr>
                    </thead>
                    <tbody>
                      {orders.slice(0, 6).map((order) => {
                        const firstItem = order.items[0];
                        const extraItems = Math.max(0, order.items.length - 1);
                        return (
                          <tr key={order.id}>
                            <td data-label="Pemesan">
                              <strong>{order.customer}</strong>
                              <small>
                                {order.id} ·{' '}
                                {new Date(order.createdAt).toLocaleString('id-ID', {
                                  day: 'numeric',
                                  month: 'short',
                                  hour: '2-digit',
                                  minute: '2-digit',
                                })}
                              </small>
                            </td>
                            <td data-label="Produk">
                              <span>
                                {firstItem
                                  ? `${firstItem.name} ×${firstItem.quantity}`
                                  : '-'}
                              </span>
                              {extraItems > 0 && (
                                <small>+{extraItems} produk lainnya</small>
                              )}
                            </td>
                            <td data-label="Total">
                              <strong>{money(order.total)}</strong>
                              <small>{order.payment}</small>
                            </td>
                            <td data-label="Status">
                              <span
                                className={`status-badge ${order.status === 'Selesai'
                                  ? 'done'
                                  : order.status === 'Dibatalkan'
                                    ? 'cancelled'
                                    : 'pending'
                                  }`}
                              >
                                <i />
                                {getOrderStatusLabel(order.status)}
                              </span>
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              ) : (
                <div className="table-empty">
                  <span className="empty-pulse" />
                  <span>Data penjualan akan tercatat setelah pesanan pertama selesai.</span>
                </div>
              )}
            </div>
          </section>
        )}

        {/* --- Halaman Laporan Penjualan (Owner & Admin) --- */}
        {(user?.role === 'owner' || user?.role === 'admin') && page === 'owner-reports' && (
          <section className="page-section owner-page sales-report-page">
            <div className="page-heading">
              <div>
                <p className="eyebrow">LAPORAN USAHA</p>
                <h1>Laporan penjualan</h1>
                <p className="page-subtitle">
                  Penjualan dari pesanan yang telah selesai. Pilih rentang tanggal dan metode
                  pembayaran untuk melihat atau mengekspor laporan.
                </p>
              </div>
              <span className="heading-icon blue">
                <TrendingUp size={21} />
              </span>
            </div>
            <div className="sales-report-controls no-print">
              <label className="form-label">
                Dari tanggal
                <input
                  type="date"
                  value={reportFrom}
                  max={reportTo || undefined}
                  onChange={(event) => setReportFrom(event.target.value)}
                />
              </label>
              <label className="form-label">
                Sampai tanggal
                <input
                  type="date"
                  value={reportTo}
                  min={reportFrom || undefined}
                  onChange={(event) => setReportTo(event.target.value)}
                />
              </label>
              <label className="form-label">
                Metode pembayaran
                <select
                  value={reportPaymentFilter}
                  onChange={(event) =>
                    setReportPaymentFilter(event.target.value as 'Semua' | PaymentMethod)
                  }
                >
                  <option value="Semua">Semua metode</option>
                  <option value="QRIS">QRIS</option>
                  <option value="Tunai">Tunai</option>
                </select>
              </label>
              <button className="primary-button" onClick={exportSalesToExcel}>
                <Download size={15} /> Ekspor CSV
              </button>
              <button className="quiet-button" onClick={() => window.print()}>
                <Printer size={15} /> Cetak / Simpan PDF
              </button>
            </div>
            <div className="sales-report-print-area">
              <div className="print-report-heading">
                <h1>Laporan Penjualan · Ummi Barokah Shop</h1>
                <p>
                  {reportFrom || reportTo
                    ? `${reportFrom || 'Awal'} s.d. ${reportTo || 'Sekarang'}`
                    : 'Semua tanggal'}
                </p>
              </div>
              <div className="sales-report-summary">
                <div>
                  <span>Total penjualan</span>
                  <strong>{money(reportTotal)}</strong>
                </div>
                <div>
                  <span>Pesanan selesai</span>
                  <strong>{reportOrders.length}</strong>
                </div>
                <div>
                  <span>Rata-rata pesanan</span>
                  <strong>{money(reportAverage)}</strong>
                </div>
              </div>
              {topSellingProducts.length > 0 && (
                <div className="report-top-products">
                  <h3>Produk terlaris periode ini</h3>
                  <div className="top-products-list">
                    {topSellingProducts.map((item, index) => (
                      <div className="top-product-row" key={item.productId}>
                        <span className="top-product-rank">#{index + 1}</span>
                        <div>
                          <strong>{item.name}</strong>
                          <small>{item.quantity} unit terjual</small>
                        </div>
                        <strong>{money(item.revenue)}</strong>
                      </div>
                    ))}
                  </div>
                </div>
              )}
              <div className="table-wrap">
                <table className="data-table sales-report-table">
                  <thead>
                    <tr>
                      <th>TANGGAL</th>
                      <th>NO. PESANAN</th>
                      <th>PELANGGAN</th>
                      <th>PEMBAYARAN</th>
                      <th>PRODUK</th>
                      <th>TOTAL</th>
                    </tr>
                  </thead>
                  <tbody>
                    {reportOrders.map((order) => (
                      <tr key={order.id}>
                        <td data-label="Tanggal">
                          {new Date(order.createdAt).toLocaleDateString('id-ID', {
                            dateStyle: 'medium',
                          })}
                        </td>
                        <td data-label="No. pesanan">{order.id}</td>
                        <td data-label="Pelanggan">{order.customer}</td>
                        <td data-label="Pembayaran">{order.payment}</td>
                        <td data-label="Produk">
                          {order.items.map((item) => `${item.name} ×${item.quantity}`).join(', ')}
                        </td>
                        <td data-label="Total">{money(order.total)}</td>
                      </tr>
                    ))}
                    {reportOrders.length === 0 && (
                      <tr>
                        <td colSpan={6} className="report-empty">
                          Tidak ada penjualan selesai pada periode ini.
                        </td>
                      </tr>
                    )}
                  </tbody>
                </table>
              </div>
            </div>
          </section>
        )}
      </main>

      {!showingAuth && (
        <footer className="site-footer">
          <span>© 2026 Ummi Barokah Shop</span>
          <span>Belanja dekat, hati hangat.</span>
          <a href={mapUrl} target="_blank" rel="noreferrer">
            <MapPin size={14} /> Lokasi toko <ArrowUpRight size={13} />
          </a>
        </footer>
      )}

      {/* ====================================================================
          5. Modal Dialog (Produk, Stok, Alamat, Pembatalan, Penolakan QRIS)
         ==================================================================== */}
      {previewProduct && (
        <div
          className="overlay modal-overlay preview-overlay"
          onMouseDown={(event) => {
            if (event.target === event.currentTarget) setPreviewProduct(null);
          }}
        >
          <section className="modal product-preview-modal" role="dialog" aria-modal="true">
            <div className="modal-heading">
              <div>
                <p className="eyebrow">PRATINJAU TAMPILAN PELANGGAN</p>
                <h2>Pratinjau produk</h2>
              </div>
              <button
                type="button"
                className="icon-button"
                onClick={() => setPreviewProduct(null)}
                aria-label="Tutup"
              >
                <X size={20} />
              </button>
            </div>
            <div className="preview-mode-tabs" role="tablist" aria-label="Mode pratinjau produk">
              <button
                type="button"
                role="tab"
                aria-selected={previewMode === 'card'}
                className={`history-tab-button ${previewMode === 'card' ? 'active' : ''}`}
                onClick={() => setPreviewMode('card')}
              >
                Kartu Katalog
              </button>
              <button
                type="button"
                role="tab"
                aria-selected={previewMode === 'detail'}
                className={`history-tab-button ${previewMode === 'detail' ? 'active' : ''}`}
                onClick={() => setPreviewMode('detail')}
              >
                Halaman Detail
              </button>
            </div>
            {previewMode === 'card' ? (
              <div className="preview-card-stage">
                <article className="product-card">
                  <div className="product-image-wrap">
                    <div className="product-image-trigger">
                      <img src={previewProduct.image} alt={previewProduct.name} />
                    </div>
                    <span
                      className={`stock-tag ${
                        previewProduct.stock > 0 && previewProduct.stock < 5 ? 'low' : ''
                      } ${!previewProduct.isActive || previewProduct.stock === 0 ? 'unavailable' : ''}`}
                    >
                      {!previewProduct.isActive
                        ? 'Tidak aktif'
                        : previewProduct.stock === 0
                          ? 'Stok Habis'
                          : previewProduct.stock < 5
                            ? `Menipis · Sisa ${previewProduct.stock}`
                            : previewProduct.category}
                    </span>
                  </div>
                  <div className="product-info">
                    <p className="product-category">
                      {previewProduct.category} <span>·</span> {previewProduct.unit}
                    </p>
                    <h3>{previewProduct.name}</h3>
                    <p className="product-description">
                      {previewProduct.description || 'Deskripsi belum tersedia.'}
                    </p>
                    <div className="product-footer">
                      <div className="product-price-block">
                        <strong>{money(previewProduct.price)}</strong>
                        <small>Stok {previewProduct.stock}</small>
                      </div>
                      <div className="product-card-actions">
                        <button
                          type="button"
                          className="cart-outline-button card-cart-button"
                          disabled
                          aria-label="Pratinjau tombol keranjang"
                        >
                          <ShoppingCart size={16} />
                        </button>
                        <button type="button" className="buy-now-button" disabled>
                          Beli Sekarang
                        </button>
                      </div>
                    </div>
                  </div>
                </article>
              </div>
            ) : (
              <div className="product-detail-layout preview-detail-layout">
                <div className="product-detail-image">
                  <img src={previewProduct.image} alt={previewProduct.name} />
                </div>
                <div className="product-detail-content">
                  <p className="eyebrow">
                    {previewProduct.category} · {previewProduct.unit}
                  </p>
                  <h1>{previewProduct.name}</h1>
                  <strong className="product-detail-price">{money(previewProduct.price)}</strong>
                  <p className="product-detail-stock">
                    {previewProduct.isActive
                      ? `${previewProduct.stock} tersedia`
                      : 'Produk sedang tidak tersedia'}
                  </p>
                  <div className="product-detail-description">
                    <h2>Deskripsi produk</h2>
                    <p>{previewProduct.description || 'Deskripsi belum tersedia.'}</p>
                  </div>
                  <div className="product-detail-actions">
                    <button
                      type="button"
                      className="cart-outline-button product-detail-cart-btn"
                      disabled
                      aria-label="Pratinjau tombol keranjang"
                    >
                      <ShoppingCart size={20} />
                    </button>
                    <button type="button" className="checkout-button product-detail-buy-btn" disabled>
                      {previewProduct.isActive
                        ? previewProduct.stock < 1
                          ? 'Stok habis'
                          : 'Beli Sekarang'
                        : 'Produk tidak aktif'}
                    </button>
                  </div>
                </div>
              </div>
            )}
          </section>
        </div>
      )}

      {addProductOpen && (
        <div
          className="overlay modal-overlay"
          onMouseDown={(event) => {
            if (event.target === event.currentTarget) setAddProductOpen(false);
          }}
        >
          <section className="modal product-modal">
            <div className="modal-heading">
              <div>
                <p className="eyebrow">INVENTARIS TOKO</p>
                <h2>Tambah produk</h2>
              </div>
              <button
                className="icon-button"
                onClick={() => setAddProductOpen(false)}
                aria-label="Tutup"
              >
                <X size={20} />
              </button>
            </div>
            <form onSubmit={createProduct}>
              <label className="form-label">
                Nama produk
                <input
                  name="name"
                  required
                  minLength={2}
                  maxLength={120}
                  placeholder="Contoh: Tepung terigu"
                />
              </label>
              <div className="form-row">
                <label className="form-label">
                  Kategori
                  <select name="category" defaultValue={categoriesList[0]?.name ?? 'Sembako'}>
                    {categoriesList.map((item) => (
                      <option key={item.id} value={item.name}>
                        {item.name}
                      </option>
                    ))}
                  </select>
                </label>
                <label className="form-label">
                  Satuan
                  <input name="unit" placeholder="1 kg" />
                </label>
              </div>
              <div className="form-row">
                <label className="form-label">
                  Harga (Rp)
                  <input
                    name="price"
                    type="number"
                    min="1"
                    max={maxInteger}
                    required
                    placeholder="15000"
                  />
                </label>
                <label className="form-label">
                  Stok awal
                  <input
                    name="stock"
                    type="number"
                    min="0"
                    max={maxInteger}
                    required
                    placeholder="10"
                  />
                </label>
              </div>
              <label className="form-label">
                Foto produk (URL atau unggah maks. 2 MB) <span className="optional">opsional</span>
                <input name="image" type="url" placeholder="https://..." />
                <input
                  type="file"
                  accept="image/*"
                  onChange={(event) => {
                    const file = event.currentTarget.files?.[0];
                    if (file) void compressProductImageFile(file, setNewProductImageData);
                  }}
                />
              </label>
              <label className="form-label">
                Deskripsi produk
                <textarea
                  name="description"
                  required
                  minLength={10}
                  rows={4}
                  maxLength={500}
                  placeholder="Jelaskan kualitas, manfaat, atau detail produk (10-500 karakter)"
                />
              </label>
              <div className="product-modal-actions">
                <button
                  type="button"
                  className="quiet-button product-preview-trigger"
                  onClick={(event) => {
                    const form = event.currentTarget.form;
                    const formData = form ? new FormData(form) : null;
                    setPreviewMode('card');
                    setPreviewProduct({
                      id: 'preview-new',
                      name: String(formData?.get('name') ?? '').trim() || 'Nama produk baru',
                      category:
                        String(formData?.get('category') ?? '').trim() ||
                        categoriesList[0]?.name ||
                        'Sembako',
                      price: Math.max(0, Number(formData?.get('price')) || 0),
                      stock: Math.max(0, Math.floor(Number(formData?.get('stock')) || 0)),
                      unit: String(formData?.get('unit') ?? '').trim() || 'pcs',
                      image:
                        newProductImageData ||
                        String(formData?.get('image') ?? '').trim() ||
                        productImages.rice,
                      description:
                        String(formData?.get('description') ?? '').trim() ||
                        'Deskripsi produk akan ditampilkan di sini.',
                      isActive: true,
                    });
                  }}
                >
                  <Eye size={16} /> Pratinjau
                </button>
                <button className="checkout-button" type="submit">
                  <Plus size={17} /> Simpan produk
                </button>
              </div>
            </form>
          </section>
        </div>
      )}

      {editingProduct && (
        <div
          className="overlay modal-overlay"
          onMouseDown={(event) => {
            if (event.target === event.currentTarget) {
              setEditingProduct(null);
            }
          }}
        >
          <section className="modal product-modal" role="dialog" aria-modal="true">
            <div className="modal-heading">
              <div>
                <p className="eyebrow">INVENTARIS TOKO</p>
                <h2>Edit produk</h2>
                <p className="page-subtitle">{editingProduct.name}</p>
              </div>
              <button
                className="icon-button"
                onClick={() => setEditingProduct(null)}
                aria-label="Tutup"
              >
                <X size={20} />
              </button>
            </div>
            <form className="auth-form" onSubmit={saveEditedProduct}>
              <label className="form-label">
                Nama produk
                <input
                  required
                  maxLength={120}
                  value={editProductName}
                  onChange={(event) => setEditProductName(event.target.value)}
                />
              </label>
              <div className="form-row">
                <label className="form-label">
                  Kategori
                  <select
                    value={editProductCategory}
                    onChange={(event) => setEditProductCategory(event.target.value)}
                  >
                    {categoriesList.map((item) => (
                      <option key={item.id} value={item.name}>
                        {item.name}
                      </option>
                    ))}
                  </select>
                </label>
                <label className="form-label">
                  Satuan
                  <input
                    maxLength={30}
                    value={editProductUnit}
                    onChange={(event) => setEditProductUnit(event.target.value)}
                  />
                </label>
              </div>
              <label className="form-label">
                Harga (Rp)
                <input
                  type="number"
                  min={1}
                  max={maxInteger}
                  required
                  value={editProductPrice}
                  onChange={(event) => setEditProductPrice(event.target.value)}
                />
              </label>
              <label className="form-label">
                URL atau unggah foto baru (maks. 2 MB)
                <input
                  value={/^(data:|\/api\/)/.test(editProductImage) ? '' : editProductImage}
                  onChange={(event) => setEditProductImage(event.target.value)}
                  placeholder="https://..."
                />
                <input
                  type="file"
                  accept="image/*"
                  onChange={(event) => {
                    const file = event.currentTarget.files?.[0];
                    if (file) void compressProductImageFile(file, setEditProductImage);
                  }}
                />
              </label>
              <label className="form-label">
                Deskripsi produk
                <textarea
                  required
                  minLength={10}
                  maxLength={500}
                  rows={4}
                  value={editProductDescription}
                  onChange={(event) => setEditProductDescription(event.target.value)}
                  placeholder="Jelaskan kualitas, manfaat, atau detail produk"
                />
              </label>
              <small className="page-subtitle">Masukkan 10 sampai 500 karakter.</small>
              <div className="product-modal-actions">
                <button
                  type="button"
                  className="quiet-button product-preview-trigger"
                  onClick={() => {
                    setPreviewMode('card');
                    setPreviewProduct({
                      ...editingProduct,
                      name: editProductName.trim() || editingProduct.name,
                      category: editProductCategory || editingProduct.category,
                      price: Math.max(0, Number(editProductPrice) || 0),
                      unit: editProductUnit.trim() || 'pcs',
                      image: editProductImage.trim() || editingProduct.image,
                      description:
                        editProductDescription.trim() ||
                        'Deskripsi produk akan ditampilkan di sini.',
                    });
                  }}
                >
                  <Eye size={16} /> Pratinjau
                </button>
                <button className="checkout-button" type="submit">
                  Simpan perubahan produk
                </button>
              </div>
            </form>
          </section>
        </div>
      )}

      {stockModalProduct && (
        <div
          className="overlay modal-overlay"
          onMouseDown={(event) => {
            if (event.target === event.currentTarget) setStockModalProduct(null);
          }}
        >
          <section className="modal address-modal" role="dialog" aria-modal="true">
            <div className="modal-heading">
              <div>
                <p className="eyebrow">KELOLA STOK</p>
                <h2>Sesuaikan stok</h2>
                <p className="page-subtitle">
                  {stockModalProduct.name} (Stok saat ini: {stockModalProduct.stock})
                </p>
              </div>
              <button
                className="icon-button"
                onClick={() => setStockModalProduct(null)}
                aria-label="Tutup"
              >
                <X size={20} />
              </button>
            </div>
            <form className="auth-form" onSubmit={submitStockAdjustment}>
              <label className="form-label">
                Jenis penyesuaian
                <select
                  value={stockMode}
                  onChange={(event) =>
                    setStockMode(event.target.value as 'add' | 'subtract' | 'set')
                  }
                >
                  <option value="add">Tambah stok (Restock)</option>
                  <option value="subtract">Kurangi stok (Penjualan toko / rusak)</option>
                  <option value="set">Atur ulang jumlah stok</option>
                </select>
              </label>
              <label className="form-label">
                {stockMode === 'set' ? 'Stok baru' : 'Jumlah'}
                <input
                  type="number"
                  required
                  min={stockMode === 'set' ? 0 : 1}
                  max={maxInteger}
                  value={stockAmount}
                  onChange={(event) => setStockAmount(event.target.value)}
                />
              </label>
              <label className="form-label">
                Keterangan
                <input
                  required
                  maxLength={255}
                  value={stockNote}
                  onChange={(event) => setStockNote(event.target.value)}
                  placeholder="Contoh: Restock supplier atau koreksi stok"
                />
              </label>
              <button className="checkout-button" type="submit">
                Simpan penyesuaian stok
              </button>
            </form>
          </section>
        </div>
      )}

      {adminCancelOrderTarget && (
        <div
          className="overlay modal-overlay"
          onMouseDown={(event) => {
            if (event.target === event.currentTarget) setAdminCancelOrderTarget(null);
          }}
        >
          <section className="modal address-modal" role="dialog" aria-modal="true">
            <div className="modal-heading">
              <div>
                <p className="eyebrow">KELOLA PESANAN</p>
                <h2>Batalkan pesanan {adminCancelOrderTarget.id}</h2>
              </div>
              <button
                className="icon-button"
                onClick={() => setAdminCancelOrderTarget(null)}
                aria-label="Tutup"
              >
                <X size={20} />
              </button>
            </div>
            <form className="auth-form" onSubmit={submitAdminCancelOrder}>
              <label className="form-label">
                Alasan pembatalan
                <textarea
                  required
                  rows={3}
                  maxLength={255}
                  value={adminCancelReason}
                  onChange={(event) => setAdminCancelReason(event.target.value)}
                  placeholder="Jelaskan alasan pembatalan pesanan (stok akan otomatis dikembalikan)"
                />
              </label>
              <button className="checkout-button reject-confirm-button" type="submit">
                Batalkan pesanan &amp; kembalikan stok
              </button>
            </form>
          </section>
        </div>
      )}

      {lowStockModalOpen && (
        <div
          className="overlay modal-overlay"
          onMouseDown={(event) => {
            if (event.target === event.currentTarget) setLowStockModalOpen(false);
          }}
        >
          <section className="modal low-stock-modal" role="dialog" aria-modal="true">
            <div className="modal-heading">
              <div>
                <p className="eyebrow">PERINGATAN INVENTARIS</p>
                <h2>Produk stok menipis / habis ({lowStockProducts.length})</h2>
                <p className="page-subtitle">
                  Daftar produk dengan sisa stok di bawah 5 unit yang perlu segera di-restock.
                </p>
              </div>
              <button
                className="icon-button"
                onClick={() => setLowStockModalOpen(false)}
                aria-label="Tutup"
              >
                <X size={20} />
              </button>
            </div>
            {lowStockProducts.length > 0 ? (
              <div className="low-stock-modal-list">
                {lowStockProducts.map((product) => (
                  <div className="low-stock-modal-item" key={product.id}>
                    <img src={product.image} alt="" />
                    <div className="low-stock-modal-info">
                      <strong>{product.name}</strong>
                      <small>
                        {product.category} · {product.unit} · {money(product.price)}
                      </small>
                    </div>
                    <span
                      className={`stock-status-pill ${product.stock === 0 ? 'empty' : 'low'}`}
                    >
                      {product.stock === 0 ? 'Habis (0)' : `Sisa ${product.stock}`}
                    </span>
                    <button
                      type="button"
                      className="quiet-button"
                      onClick={() => {
                        setLowStockModalOpen(false);
                        setStockModalProduct(product);
                        setStockMode('add');
                        setStockAmount('5');
                        setStockNote('');
                      }}
                    >
                      Restock
                    </button>
                  </div>
                ))}
              </div>
            ) : (
              <div className="table-empty">
                <Check size={20} />
                <span>Tidak ada produk yang stoknya menipis saat ini.</span>
              </div>
            )}
            <div className="low-stock-modal-footer">
              <button
                type="button"
                className="primary-button"
                onClick={() => {
                  setLowStockModalOpen(false);
                  setAdminCategory('Semua');
                  goToPage('admin-products');
                }}
              >
                Buka Halaman Produk <ArrowRight size={15} />
              </button>
            </div>
          </section>
        </div>
      )}

      {editingAdminAccount && (
        <div
          className="overlay modal-overlay"
          onMouseDown={(event) => {
            if (event.target === event.currentTarget && !editAdminBusy) {
              setEditingAdminAccount(null);
            }
          }}
        >
          <section className="modal address-modal" role="dialog" aria-modal="true">
            <div className="modal-heading">
              <div>
                <p className="eyebrow">KELOLA ADMIN</p>
                <h2>Edit akun admin</h2>
                <p className="page-subtitle">
                  Perbarui informasi akun @{editingAdminAccount.loginId}.
                </p>
              </div>
              <button
                className="icon-button"
                onClick={() => setEditingAdminAccount(null)}
                aria-label="Tutup"
                disabled={editAdminBusy}
              >
                <X size={20} />
              </button>
            </div>
            <form className="auth-form" onSubmit={saveEditedAdminAccount}>
              <label className="form-label">
                Nama lengkap
                <input
                  required
                  minLength={2}
                  maxLength={80}
                  value={editAdminName}
                  onChange={(event) => setEditAdminName(event.target.value)}
                />
              </label>
              <label className="form-label">
                Username
                <input
                  required
                  minLength={3}
                  maxLength={32}
                  pattern="[A-Za-z0-9._-]+"
                  value={editAdminUsername}
                  onChange={(event) => setEditAdminUsername(event.target.value)}
                />
              </label>
              <label className="form-label">
                Email
                <input
                  type="email"
                  required
                  maxLength={254}
                  value={editAdminEmail}
                  onChange={(event) => setEditAdminEmail(event.target.value)}
                />
              </label>
              <label className="form-label">
                Nomor telepon
                <input
                  type="tel"
                  required
                  minLength={12}
                  maxLength={15}
                  pattern="[0-9+\-\s]{12,20}"
                  title="Nomor telepon harus terdiri dari 12 sampai 15 digit angka."
                  value={editAdminPhone}
                  onChange={(event) => setEditAdminPhone(event.target.value)}
                />
              </label>
              {editAdminError && (
                <p className="auth-error" role="alert">
                  {editAdminError}
                </p>
              )}
              <button className="checkout-button" type="submit" disabled={editAdminBusy}>
                {editAdminBusy ? 'Menyimpan…' : 'Simpan perubahan'}
              </button>
            </form>
          </section>
        </div>
      )}

      {deliveryAddressOpen && (
        <div className="overlay modal-overlay address-overlay">
          <section className="modal address-modal">
            <div className="modal-heading">
              <div>
                <p className="eyebrow">PENGANTARAN MANUAL</p>
                <h2>Alamat tujuan</h2>
              </div>
              <button
                className="icon-button"
                onClick={() => setDeliveryAddressOpen(false)}
                aria-label="Tutup"
              >
                <X size={20} />
              </button>
            </div>
            <form
              onSubmit={(event) => {
                event.preventDefault();
                setDeliveryAddressOpen(false);
              }}
            >
              <label className="form-label">
                Alamat lengkap
                <textarea
                  autoFocus
                  required
                  rows={4}
                  maxLength={500}
                  value={deliveryAddress}
                  onChange={(event) => setDeliveryAddress(event.target.value)}
                  placeholder="Nama jalan, nomor rumah, RT/RW, kelurahan, kecamatan, dan patokan"
                />
              </label>
              <p className="checkout-note">
                <Truck size={14} /> Admin akan memeriksa alamat dan menambahkan biaya antar sebelum
                pesanan diproses.
              </p>
              <button className="checkout-button" type="submit">
                Simpan alamat <Check size={16} />
              </button>
            </form>
          </section>
        </div>
      )}

      {rejectionOrder && (
        <div
          className="overlay modal-overlay"
          onMouseDown={(event) => {
            if (event.target === event.currentTarget) {
              setRejectionOrder(null);
              setRejectionReason('');
              setCustomRejectionReason('');
            }
          }}
        >
          <section
            className="modal rejection-modal"
            role="dialog"
            aria-modal="true"
            aria-labelledby="reject-payment-title"
          >
            <div className="modal-heading">
              <div>
                <p className="eyebrow">VERIFIKASI PEMBAYARAN</p>
                <h2 id="reject-payment-title">Tolak bukti pembayaran</h2>
              </div>
              <button
                className="icon-button"
                onClick={() => {
                  setRejectionOrder(null);
                  setRejectionReason('');
                  setCustomRejectionReason('');
                }}
                aria-label="Tutup"
              >
                <X size={20} />
              </button>
            </div>
            <p className="page-subtitle">
              Pesanan {rejectionOrder.id}. Pilih alasan agar pelanggan tahu apa yang perlu
              diperbaiki.
            </p>
            {rejectionOrder.paymentProof && (
              <a
                className="proof-photo rejection-proof-preview"
                href={rejectionOrder.paymentProof}
                target="_blank"
                rel="noreferrer"
              >
                <img src={rejectionOrder.paymentProof} alt="Bukti pembayaran yang akan ditolak" />
                <span>Lihat bukti pembayaran</span>
                <ExternalLink size={14} />
              </a>
            )}
            <label className="form-label">
              Alasan penolakan <span className="optional">opsional / disarankan</span>
              <select
                value={rejectionReason}
                onChange={(event) => setRejectionReason(event.target.value)}
              >
                <option value="">Pilih alasan (opsional)</option>
                <option>Bukti pembayaran tidak terbaca</option>
                <option>Nominal pembayaran tidak sesuai</option>
                <option>Bukti bukan transaksi untuk pesanan ini</option>
                <option>Bukti pembayaran terpotong atau tidak lengkap</option>
                <option>Transaksi belum berhasil</option>
                <option>Alasan lain</option>
              </select>
            </label>
            {rejectionReason === 'Alasan lain' && (
              <label className="form-label">
                Jelaskan alasan
                <textarea
                  required
                  rows={3}
                  maxLength={235}
                  value={customRejectionReason}
                  onChange={(event) => setCustomRejectionReason(event.target.value)}
                  placeholder="Tulis alasan yang jelas untuk pelanggan"
                />
              </label>
            )}
            <button
              className="checkout-button reject-confirm-button"
              disabled={rejectionReason === 'Alasan lain' && !customRejectionReason.trim()}
              onClick={rejectPaymentProof}
            >
              Tolak dan beri tahu pelanggan <X size={15} />
            </button>
          </section>
        </div>
      )}

      {confirmDialog && (
        <div
          className="overlay modal-overlay confirm-overlay"
          onMouseDown={(event) => {
            if (event.target === event.currentTarget && !confirmBusy) {
              setConfirmDialog(null);
            }
          }}
        >
          <section
            className={`modal confirm-modal tone-${confirmDialog.tone ?? 'warning'}`}
            role="alertdialog"
            aria-modal="true"
            aria-labelledby="confirm-dialog-title"
          >
            <div className={`confirm-modal-icon tone-${confirmDialog.tone ?? 'warning'}`}>
              <AlertTriangle size={24} />
            </div>
            <h2 id="confirm-dialog-title">{confirmDialog.title}</h2>
            <p className="confirm-modal-message">{confirmDialog.message}</p>
            <div className="confirm-modal-actions">
              <button
                type="button"
                className="quiet-button"
                disabled={confirmBusy}
                onClick={() => setConfirmDialog(null)}
              >
                {confirmDialog.cancelLabel ?? 'Batal'}
              </button>
              <button
                type="button"
                className={`confirm-action-button tone-${confirmDialog.tone ?? 'warning'}`}
                disabled={confirmBusy}
                onClick={async () => {
                  setConfirmBusy(true);
                  try {
                    await confirmDialog.onConfirm();
                  } finally {
                    setConfirmBusy(false);
                    setConfirmDialog(null);
                  }
                }}
              >
                {confirmBusy ? 'Memproses…' : confirmDialog.confirmLabel}
              </button>
            </div>
          </section>
        </div>
      )}

      {notice && (
        <div className={`toast toast-${noticeType}`} role="status" aria-live="polite">
          <span>
            {noticeType === 'warning' ? (
              <AlertTriangle size={15} />
            ) : noticeType === 'error' ? (
              <X size={15} />
            ) : (
              <Check size={15} />
            )}
          </span>
          {notice}
        </div>
      )}

      {/* Mobile Bottom Navigation Bar */}
      {user && (
        <nav className="mobile-bottom-nav" aria-label="Navigasi mobile">
          {navItems.map(({ id, label, icon: Icon }) => (
            <button
              key={id}
              type="button"
              className={`mobile-nav-item ${isActiveNav(id) ? 'active' : ''}`}
              onClick={() => goToPage(id)}
            >
              <Icon size={18} />
              <span>{label}</span>
              {id === 'tracking' && activeOrders.length > 0 && <span className="mobile-nav-dot" />}
            </button>
          ))}
        </nav>
      )}

      {/* Global QRIS Modal for Viewing Store QR */}
      <QrisModal
        isOpen={qrisModalOpen}
        onClose={() => setQrisModalOpen(false)}
        customImage={qrisImage}
        merchantName={merchantName}
        adminPhone={adminPhone}
      />
    </div>
  );
}

// ============================================================================
// 6. Subkomponen Pendukung: OrderCard (Kartu Pesanan) & SalesChart (Grafik)
// ============================================================================

function OrderSummaryCard({
  order,
  products,
  admin,
  onAdvance,
  onReceive,
  onRejectPayment,
  onAdminCancel,
  onCancel,
  onViewDetails,
}: {
  order: Order;
  products: Product[];
  admin: boolean;
  onAdvance?: (order: Order) => void;
  onReceive?: (order: Order, proofPhoto: string) => void;
  onRejectPayment?: (order: Order) => void;
  onAdminCancel?: (order: Order) => void;
  onCancel?: (order: Order) => void;
  onViewDetails: (order: Order) => void;
}) {
  const visibleItems = order.items.slice(0, 2);
  const extraCount = Math.max(0, order.items.length - visibleItems.length);
  const totalQty = order.items.reduce((sum, item) => sum + item.quantity, 0);
  const awaitingQrisCustomer =
    !admin &&
    order.payment === 'QRIS' &&
    !order.paymentProof &&
    ['Menunggu pembayaran', 'Menunggu konfirmasi'].includes(order.status);

  return (
    <article className="order-summary-card">
      <div
        className="order-summary-clickable"
        onClick={() => onViewDetails(order)}
        onKeyDown={(event) => {
          if (event.key === 'Enter' || event.key === ' ') {
            event.preventDefault();
            onViewDetails(order);
          }
        }}
        role="link"
        tabIndex={0}
      >
        <div className="history-shopee-header">
          <div>
            <strong className="order-number">{order.id}</strong>
            <small>
              {new Date(order.createdAt).toLocaleString('id-ID', {
                dateStyle: 'medium',
                timeStyle: 'short',
              })}
              {admin ? ` · ${order.customer} (${order.service})` : ` · ${order.service}`}
            </small>
          </div>
          <span
            className={`status-badge ${order.status === 'Selesai'
              ? 'done'
              : order.status === 'Dibatalkan'
                ? 'cancelled'
                : 'pending'
              }`}
          >
            <i />
            {getOrderStatusLabel(order.status)}
          </span>
        </div>
        <div className="history-shopee-items">
          {visibleItems.map((item) => {
            const catalogProduct = products.find((product) => product.id === item.productId);
            return (
              <div className="history-shopee-item" key={item.productId}>
                {catalogProduct?.image ? (
                  <img src={catalogProduct.image} alt={item.name} />
                ) : (
                  <span className="history-item-placeholder">
                    <Package size={20} />
                  </span>
                )}
                <div className="history-shopee-item-info">
                  <strong>{item.name}</strong>
                  <small>
                    {item.quantity} pcs × {money(item.price)}
                  </small>
                </div>
                <strong className="history-shopee-item-price">
                  {money(item.price * item.quantity)}
                </strong>
              </div>
            );
          })}
          {extraCount > 0 && (
            <div className="order-summary-more">
              <span>Lihat {extraCount} produk lainnya</span>
            </div>
          )}
        </div>
      </div>
      <div className="history-shopee-footer order-summary-footer">
        <div className="history-shopee-total">
          <span>
            Total Pesanan ({totalQty} barang · {order.payment}
            {order.paymentStatus ? ` · ${order.paymentStatus}` : ''}):
          </span>
          <strong>{money(order.total)}</strong>
        </div>
        <div className="history-shopee-actions order-summary-actions">
          {admin &&
            !['Selesai', 'Dibatalkan'].includes(order.status) &&
            onAdvance &&
            renderAdminOrderActions({
              order,
              onAdvance,
              onReceive,
              onRejectPayment,
              onAdminCancel,
            })}
          {!admin && onCancel && canCustomerCancelOrder(order) && (
            <button
              type="button"
              className="order-action cancel-order-action"
              onClick={() => onCancel(order)}
            >
              <X size={14} /> Batalkan
            </button>
          )}
          <button
            type="button"
            className={awaitingQrisCustomer ? 'primary-button order-summary-detail-btn' : 'quiet-button order-summary-detail-btn'}
            onClick={() => onViewDetails(order)}
          >
            {awaitingQrisCustomer ? 'Bayar & Detail' : 'Lihat Detail'}
            <ChevronRight size={14} />
          </button>
        </div>
      </div>
    </article>
  );
}

function CustomerOrderDetailActions({
  order,
  onReceive,
  onCancel,
}: {
  order: Order;
  onReceive: (order: Order, proofPhoto: string) => void;
  onCancel: (order: Order) => void;
}) {
  const [uploadError, setUploadError] = useState('');
  const [uploading, setUploading] = useState(false);
  const receiptInput = useRef<HTMLInputElement>(null);
  const awaitingCustomerReceipt =
    order.status === 'Siap diambil' ||
    (order.service === 'Diantar manual' && order.status === 'Diproses');

  async function handleProofUpload(event: React.ChangeEvent<HTMLInputElement>) {
    const input = event.currentTarget;
    const file = input.files?.[0];
    if (!file) return;
    setUploadError('');
    setUploading(true);
    try {
      const dataUrl = await compressImageFile(file, {
        maxDimension: 1280,
        quality: 0.78,
        label: 'foto bukti penerimaan',
      });
      onReceive(order, dataUrl);
    } catch (error) {
      setUploadError(error instanceof Error ? error.message : 'Foto tidak dapat diproses.');
    } finally {
      input.value = '';
      setUploading(false);
    }
  }

  return (
    <div className="customer-detail-actions">
      {awaitingCustomerReceipt && (
        <div className="receipt-upload">
          <input
            ref={receiptInput}
            className="visually-hidden"
            type="file"
            accept="image/*"
            aria-label="Pilih foto bukti penerimaan"
            onChange={handleProofUpload}
          />
          <button
            type="button"
            className="order-action receive-action"
            disabled={uploading}
            onClick={() => receiptInput.current?.click()}
          >
            {uploading ? 'Memproses foto…' : 'Menerima pesanan'} <ImagePlus size={15} />
          </button>
          <small>Unggah foto barang yang sudah diterima untuk menyelesaikan pesanan.</small>
          {uploadError && (
            <p className="upload-error" role="alert">
              {uploadError}
            </p>
          )}
        </div>
      )}
      {canCustomerCancelOrder(order) && (
        <button
          type="button"
          className="order-action cancel-order-action"
          onClick={() => onCancel(order)}
        >
          <X size={14} /> Batalkan pesanan
        </button>
      )}
    </div>
  );
}

function InvoiceReceipt({
  order,
  merchantName,
  showProofLinks = false,
}: {
  order: Order;
  merchantName: string;
  showProofLinks?: boolean;
}) {
  return (
    <article className="invoice-receipt" aria-label="Struk digital pesanan">
      <div className="invoice-receipt-header">
        <div>
          <p className="eyebrow">STRUK / NOTA PESANAN</p>
          <h1>{merchantName}</h1>
          <small className="invoice-order-id">{order.id}</small>
        </div>
        <div className="invoice-header-actions">
          <span
            className={`status-badge ${order.status === 'Selesai'
              ? 'done'
              : order.status === 'Dibatalkan'
                ? 'cancelled'
                : 'pending'
              }`}
          >
            <i />
            {getOrderStatusLabel(order.status)}
          </span>
          <button
            type="button"
            className="primary-button invoice-print-btn no-print"
            onClick={() => window.print()}
          >
            <Printer size={15} /> Cetak Struk
          </button>
        </div>
      </div>

      <div className="invoice-info-grid">
        <div>
          <span className="invoice-info-label">Nomor Pesanan</span>
          <strong>{order.id}</strong>
        </div>
        <div>
          <span className="invoice-info-label">Tanggal &amp; Waktu</span>
          <strong>
            {new Date(order.createdAt).toLocaleString('id-ID', {
              dateStyle: 'long',
              timeStyle: 'short',
            })}
          </strong>
        </div>
        <div>
          <span className="invoice-info-label">Nama Pembeli</span>
          <strong>{order.customer}</strong>
        </div>
        <div>
          <span className="invoice-info-label">Nomor WhatsApp</span>
          <strong>{order.phone}</strong>
        </div>
        <div className="invoice-info-full">
          <span className="invoice-info-label">Pengiriman / Pengambilan</span>
          <strong>
            {order.service === 'Ambil di toko'
              ? 'Ambil di toko'
              : order.address || 'Diantar manual'}
          </strong>
        </div>
        {order.note && (
          <div className="invoice-info-full">
            <span className="invoice-info-label">Catatan Pesanan</span>
            <strong>{order.note}</strong>
          </div>
        )}
      </div>

      <div className="invoice-table-wrap">
        <table className="invoice-items-table">
          <thead>
            <tr>
              <th>Nama Produk</th>
              <th className="text-center">Qty</th>
              <th className="text-right">Harga Satuan</th>
              <th className="text-right">Subtotal</th>
            </tr>
          </thead>
          <tbody>
            {order.items.map((item) => (
              <tr key={item.productId}>
                <td>{item.name}</td>
                <td className="text-center">{item.quantity}</td>
                <td className="text-right">{money(item.price)}</td>
                <td className="text-right">{money(item.price * item.quantity)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      <div className="invoice-summary">
        <div className="invoice-summary-row">
          <span>Metode Pembayaran</span>
          <strong>{order.payment}</strong>
        </div>
        <div className="invoice-summary-row">
          <span>Status Bayar</span>
          <strong>{order.paymentStatus || 'Belum Dibayar'}</strong>
        </div>
        <div className="invoice-summary-row invoice-total-row">
          <span>Total Akhir</span>
          <strong>{money(order.total)}</strong>
        </div>
      </div>

      {showProofLinks && (order.paymentProof || order.proofPhoto) && (
        <div className="invoice-proofs no-print">
          {order.paymentProof && (
            <a
              className="proof-photo"
              href={order.paymentProof}
              target="_blank"
              rel="noreferrer"
            >
              <img src={order.paymentProof} alt="Bukti transfer pembayaran QRIS" />
              <span>Foto Bukti Transfer QRIS ({order.customer})</span>
              <ArrowUpRight size={14} />
            </a>
          )}
          {order.proofPhoto && (
            <a className="proof-photo" href={order.proofPhoto} target="_blank" rel="noreferrer">
              <img src={order.proofPhoto} alt="Bukti foto penerimaan pesanan" />
              <span>Foto bukti penerimaan</span>
              <ArrowUpRight size={14} />
            </a>
          )}
        </div>
      )}
    </article>
  );
}

function renderAdminOrderActions({
  order,
  onAdvance,
  onReceive,
  onRejectPayment,
  onAdminCancel,
}: {
  order: Order;
  onAdvance: (order: Order) => void;
  onReceive?: (order: Order, proofPhoto: string) => void;
  onRejectPayment?: (order: Order) => void;
  onAdminCancel?: (order: Order) => void;
}) {
  const isQrisAwaitingUpload =
    order.payment === 'QRIS' &&
    ['Menunggu pembayaran', 'Menunggu konfirmasi'].includes(order.status) &&
    !order.paymentProof &&
    !(order.service === 'Diantar manual' && !order.deliveryConfirmed);
  const isQrisAwaitingVerify =
    order.payment === 'QRIS' &&
    Boolean(order.paymentProof) &&
    ['Menunggu pembayaran', 'Menunggu konfirmasi'].includes(order.status);

  if (isQrisAwaitingUpload) {
    return (
      <div className="admin-order-actions">
        <span className="awaiting-proof-label" role="status">
          <Clock3 size={14} /> Menunggu bukti pembayaran
        </span>
        {onAdminCancel && (
          <button
            type="button"
            className="order-action cancel-order-action"
            onClick={() => onAdminCancel(order)}
          >
            <X size={14} /> Batalkan Pesanan
          </button>
        )}
      </div>
    );
  }

  if (isQrisAwaitingVerify) {
    return (
      <div className="admin-order-actions">
        <button
          type="button"
          className="order-action accept-payment-action"
          onClick={() => onAdvance(order)}
        >
          <Check size={14} /> Terima Pembayaran
        </button>
        <button
          type="button"
          className="order-action reject-payment-action"
          onClick={() => onRejectPayment?.(order)}
        >
          <X size={14} /> Tolak Bukti
        </button>
      </div>
    );
  }

  const nextActionLabel =
    order.service === 'Diantar manual' &&
      !order.deliveryConfirmed &&
      order.status === 'Menunggu konfirmasi'
      ? 'Konfirmasi pesanan'
      : order.status === 'Menunggu pembayaran' || order.status === 'Menunggu konfirmasi'
        ? 'Konfirmasi pembayaran'
        : order.status === 'Diproses'
          ? 'Tandai sedang menuju alamat'
          : undefined;

  return (
    <div className="admin-order-actions">
      {nextActionLabel && (
        <button type="button" className="order-action" onClick={() => onAdvance(order)}>
          {nextActionLabel} <ChevronRight size={14} />
        </button>
      )}
      {order.status === 'Siap diambil' && onReceive && (
        <button
          type="button"
          className="order-action receive-action"
          onClick={() => onReceive(order, '')}
        >
          <Check size={14} /> Tandai selesai{order.payment === 'Tunai' ? ' (Lunas)' : ''}
        </button>
      )}
      {onAdminCancel && (
        <button
          type="button"
          className="order-action cancel-order-action"
          onClick={() => onAdminCancel(order)}
        >
          <X size={14} /> Batalkan Pesanan
        </button>
      )}
    </div>
  );
}

function OrderCard({
  order,
  admin,
  readOnly = false,
  qrisImage,
  merchantName,
  adminPhone,
  onAdvance,
  onReceive,
  onCustomerMarkPaid,
  onCancel,
  onAdminCancel,
  onRejectPayment,
  onViewDetails,
}: {
  order: Order;
  admin: boolean;
  readOnly?: boolean;
  qrisImage: string;
  merchantName: string;
  adminPhone: string;
  onAdvance: (order: Order) => void;
  onReceive?: (order: Order, proofPhoto: string) => void;
  onCustomerMarkPaid?: (order: Order, proofUrl: string) => void;
  onCancel?: (order: Order) => void;
  onAdminCancel?: (order: Order) => void;
  onRejectPayment?: (order: Order) => void;
  onViewDetails?: (order: Order) => void;
}) {
  const [uploadError, setUploadError] = useState('');
  const [uploading, setUploading] = useState(false);
  const receiptInput = useRef<HTMLInputElement>(null);
  const awaitingCustomerReceipt =
    Boolean(onReceive) &&
    !admin &&
    !readOnly &&
    (order.status === 'Siap diambil' ||
      (order.service === 'Diantar manual' && order.status === 'Diproses'));
  const currentStepIndex = getOrderStepIndex(order.status);
  const isCancelled = order.status === 'Dibatalkan';

  async function handleProofUpload(event: React.ChangeEvent<HTMLInputElement>) {
    const input = event.currentTarget;
    const file = input.files?.[0];
    if (!file) return;
    setUploadError('');
    setUploading(true);
    try {
      const dataUrl = await compressImageFile(file, {
        maxDimension: 1280,
        quality: 0.78,
        label: 'foto bukti penerimaan',
      });
      onReceive?.(order, dataUrl);
    } catch (error) {
      setUploadError(error instanceof Error ? error.message : 'Foto tidak dapat diproses.');
    } finally {
      input.value = '';
      setUploading(false);
    }
  }

  return (
    <article className="order-card">
      <div className="order-card-top">
        <div>
          <span className="order-number">{order.id}</span>
          <small>
            {new Date(order.createdAt).toLocaleString('id-ID', {
              dateStyle: 'medium',
              timeStyle: 'short',
            })}
          </small>
        </div>
        <span
          className={`status-badge ${order.status === 'Selesai' ? 'done' : order.status === 'Dibatalkan' ? 'cancelled' : 'pending'}`}
        >
          <i />
          {getOrderStatusLabel(order.status)}
        </span>
      </div>

      {/* Modern 5-Step Status Stepper Timeline */}
      <div className="order-status-stepper order-status-stepper-5">
        {orderFlowSteps.map((stepLabel, index) => {
          const isCompleted =
            !isCancelled &&
            (index === 0 || index < currentStepIndex || order.status === 'Selesai');
          const isCurrent =
            !isCancelled && order.status !== 'Selesai' && index === currentStepIndex;
          return (
            <div className="stepper-segment" key={stepLabel}>
              {index > 0 && (
                <div
                  className={`stepper-line ${!isCancelled && (index <= currentStepIndex || order.status === 'Selesai')
                    ? 'completed'
                    : ''
                    }`}
                />
              )}
              <div
                className={`stepper-step ${isCompleted ? 'completed' : isCurrent ? 'current' : ''}`}
              >
                <span className="stepper-dot">
                  {isCompleted ? <Check size={11} /> : index + 1}
                </span>
                <span>{stepLabel}</span>
              </div>
            </div>
          );
        })}
      </div>

      <div className="order-card-detail">
        <div>
          <strong>{order.customer}</strong>
          <small>
            {order.phone} · {order.service}
          </small>
          <small>{order.items.map((item) => `${item.name} ×${item.quantity}`).join(', ')}</small>
          {order.address && <small className="order-address">Alamat antar: {order.address}</small>}
          {order.note && <small className="order-note">Catatan: {order.note}</small>}
        </div>
        <div className="order-card-total">
          <small>
            Total pesanan · {order.payment}
            {order.paymentStatus ? ` (${order.paymentStatus})` : ''}
          </small>
          <strong>{money(order.total)}</strong>
        </div>
      </div>

      {order.statusHistory && order.statusHistory.length > 0 && (
        <details className="order-timeline-details">
          <summary>Linimasa riwayat status ({order.statusHistory.length})</summary>
          <ul className="order-timeline-list">
            {order.statusHistory.map((item, index) => (
              <li key={`${item.toStatus}-${index}`}>
                <strong>{getOrderStatusLabel(item.toStatus as OrderStatus)}</strong>
                {item.reason && <span> · {item.reason}</span>}
                {item.createdAt && (
                  <small>
                    {new Date(item.createdAt).toLocaleString('id-ID', {
                      dateStyle: 'short',
                      timeStyle: 'short',
                    })}
                  </small>
                )}
              </li>
            ))}
          </ul>
        </details>
      )}

      {order.paymentRejectionReason && !admin && (
        <div className="payment-rejection-notice" role="status">
          <strong>Bukti pembayaran perlu diperbaiki</strong>
          <span>Alasan: {order.paymentRejectionReason}</span>
          <small>Silakan kirim ulang bukti pembayaran yang sesuai.</small>
        </div>
      )}

      {/* QRIS Interactive Payment Card for Customer */}
      {!admin &&
        !readOnly &&
        order.payment === 'QRIS' &&
        (order.status === 'Menunggu pembayaran' || order.status === 'Menunggu konfirmasi') && (
          <div className="order-qris-highlight">
            <div className="order-qris-status-banner">
              <div className="pulse-dot-wrap">
                <span className="pulse-dot" />
                <span className="pulse-ping" />
              </div>
              <div>
                <strong>
                  {order.paymentProof
                    ? 'Bukti Pembayaran Sedang Ditinjau Admin Toko'
                    : order.status === 'Menunggu pembayaran'
                      ? 'Menunggu Pembayaran Non-Tunai QRIS'
                      : 'Menunggu Konfirmasi Pesanan'}
                </strong>
                <p>
                  {order.paymentProof
                    ? 'Bukti transfer sudah dikirim. Admin akan memverifikasi dan menyiapkan pesanan.'
                    : order.status === 'Menunggu pembayaran'
                      ? 'Pindai kode QRIS berikut melalui BCA, Mandiri, BRI, GoPay, OVO, DANA, ShopeePay atau m-Banking apa saja.'
                      : 'Admin akan mengonfirmasi pesanan sebelum proses pembayaran dilanjutkan.'}
                </p>
              </div>
            </div>
            <QrisCard
              orderId={order.id}
              total={order.total}
              customerName={order.customer}
              customImage={qrisImage}
              merchantName={merchantName}
              adminPhone={adminPhone}
              existingProof={order.paymentProof}
              paymentDeadlineAt={getPaymentDeadline(order)}
              onPaymentConfirmed={(proofUrl) => onCustomerMarkPaid?.(order, proofUrl)}
            />
          </div>
        )}

      {/* Payment Proof Photo Link for Customer and Admin */}
      {order.paymentProof && (
        <a className="proof-photo" href={order.paymentProof} target="_blank" rel="noreferrer">
          <img src={order.paymentProof} alt="Bukti transfer pembayaran QRIS" loading="lazy" />
          <span>Foto Bukti Transfer QRIS ({order.customer})</span>
          <ArrowUpRight size={14} />
        </a>
      )}

      {/* Receipt Proof Photo for Receiving Order */}
      {order.proofPhoto && (
        <a className="proof-photo" href={order.proofPhoto} target="_blank" rel="noreferrer">
          <img src={order.proofPhoto} alt="Bukti foto penerimaan pesanan" loading="lazy" />
          <span>Foto bukti penerimaan</span>
          <ArrowUpRight size={14} />
        </a>
      )}

      {admin &&
        !['Selesai', 'Dibatalkan'].includes(order.status) &&
        renderAdminOrderActions({
          order,
          onAdvance,
          onReceive,
          onRejectPayment,
          onAdminCancel,
        })}

      {order.status === 'Selesai' && (
        <div className="customer-invoice-wrap">
          <InvoiceReceipt order={order} merchantName={merchantName} />
        </div>
      )}

      {awaitingCustomerReceipt && (
        <div className="receipt-upload">
          <input
            ref={receiptInput}
            className="visually-hidden"
            type="file"
            accept="image/*"
            aria-label="Pilih foto bukti penerimaan"
            onChange={handleProofUpload}
          />
          <button
            className="order-action receive-action"
            disabled={uploading}
            onClick={() => receiptInput.current?.click()}
          >
            {uploading ? 'Memproses foto...' : 'Menerima pesanan'} <ImagePlus size={15} />
          </button>
          <small>Unggah foto barang yang sudah diterima untuk menyelesaikan pesanan.</small>
          {uploadError && (
            <p className="upload-error" role="alert">
              {uploadError}
            </p>
          )}
        </div>
      )}

      {!admin && !readOnly && onCancel && canCustomerCancelOrder(order) && (
        <button
          type="button"
          className="order-action cancel-order-action"
          onClick={() => onCancel(order)}
        >
          <X size={14} /> Batalkan pesanan
        </button>
      )}
      {onViewDetails && (
        <button
          type="button"
          className="order-action view-order-details"
          onClick={() => onViewDetails(order)}
        >
          Lihat detail pesanan <ChevronRight size={14} />
        </button>
      )}
    </article>
  );
}

function SalesChart({ orders }: { orders: Order[] }) {
  const months = Array.from({ length: 6 }, (_, index) => {
    const date = new Date();
    date.setDate(1);
    date.setMonth(date.getMonth() - (5 - index));
    const monthOrders = orders.filter((order) => {
      const orderDate = new Date(order.createdAt);
      return (
        order.status === 'Selesai' &&
        orderDate.getMonth() === date.getMonth() &&
        orderDate.getFullYear() === date.getFullYear()
      );
    });
    return {
      label: date.toLocaleDateString('id-ID', { month: 'short' }),
      total: monthOrders.reduce((sum, order) => sum + order.total, 0),
      count: monthOrders.length,
    };
  });
  const max = Math.max(...months.map((month) => month.total), 1);
  return (
    <div className="chart-wrap">
      <div className="chart-y-labels">
        <span>{money(max).replace(',00', '')}</span>
        <span>{money(max / 2).replace(',00', '')}</span>
        <span>Rp0</span>
      </div>
      <div className="chart-area">
        <div className="chart-gridline top" />
        <div className="chart-gridline middle" />
        <div className="chart-gridline bottom" />
        {months.map((month) => (
          <div className="chart-column" key={month.label}>
            <div className="chart-bar-space">
              <div
                className={`chart-bar ${month.total ? 'has-value' : ''}`}
                style={{ height: `${Math.max((month.total / max) * 100, month.total ? 7 : 2)}%` }}
                title={`${month.count} pesanan selesai · ${money(month.total)}`}
              />
            </div>
            <small>{month.label}</small>
          </div>
        ))}
      </div>
    </div>
  );
}

export default App;

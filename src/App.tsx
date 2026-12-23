/**
 * ============================================================================
 * src/App.tsx — Aplikasi Utama E-Commerce Umi Barokah Shop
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
  Download,
  Eye,
  EyeOff,
  ExternalLink,
  Filter,
  Heart,
  ImagePlus,
  MapPin,
  Minus,
  Moon,
  Package,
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
  TrendingUp,
  Truck,
  UserRound,
  UsersRound,
  X,
  Zap,
} from 'lucide-react';
import { QrisCard } from './components/QrisCard';
import { QrisModal } from './components/QrisModal';
import { canAccessPage, getHomePage, matchPage, pagePath } from './routes';
import type { Page, UserRole } from './routes';
import { compressImageFile } from './utils/image';
import { formatRupiah } from './utils/qris';

// ============================================================================
// 1. Tipe Data & Interface
// ============================================================================

interface PendingPurchase {
  productId: string;
  quantity: number;
}

/** Data yang ikut disimpan di riwayat browser, sehingga tetap ada setelah refresh. */
interface NavigationState {
  from?: string;
  purchase?: PendingPurchase;
  returnTo?: 'tracking' | 'history';
}

type PaymentMethod = 'QRIS' | 'Tunai';
type OrderStatus =
  | 'Menunggu pembayaran'
  | 'Menunggu konfirmasi'
  | 'Diproses'
  | 'Siap diambil'
  | 'Selesai'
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

function canAccessPage(role: UserRole, page: Page): boolean {
  if (page === 'profile') return role === 'customer';
  if (role === 'customer')
    return (
      page === 'shop' ||
      page === 'cart' ||
      page === 'product-detail' ||
      page === 'tracking' ||
      page === 'history' ||
      page === 'order-detail'
    );
  if (role === 'admin')
    return (
      page === 'admin' ||
      page === 'admin-products' ||
      page === 'admin-orders'
    );
  return page === 'owner' || page === 'owner-reports' || page === 'accounts';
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
  const [selectedQuantity, setSelectedQuantity] = useState(1);
  const [query, setQuery] = useState('');
  const [category, setCategory] = useState('Semua');
  const [sort, setSort] = useState('Terbaru');
  const [catalogPage, setCatalogPage] = useState(1);
  const [hideOutOfStock, setHideOutOfStock] = useState(false);
  const [checkoutNote, setCheckoutNote] = useState('');
  const [addProductOpen, setAddProductOpen] = useState(false);
  const [newProductImageData, setNewProductImageData] = useState('');
  const [editingProduct, setEditingProduct] = useState<Product | null>(null);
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
  const [historyQuery, setHistoryQuery] = useState('');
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
  const [lowStockOpen, setLowStockOpen] = useState(false);
  const [reportFrom, setReportFrom] = useState('');
  const [reportTo, setReportTo] = useState('');
  const [reportPaymentFilter, setReportPaymentFilter] = useState<'Semua' | PaymentMethod>('Semua');
  const [customer, setCustomer] = useState('');
  const [phone, setPhone] = useState('');
  const [service, setService] = useState('Ambil di toko');
  const [deliveryAddress, setDeliveryAddress] = useState('');
  const [deliveryAddressOpen, setDeliveryAddressOpen] = useState(false);
  const [adminPhone, setAdminPhone] = useState<string>('081234567890');
  const [merchantName, setMerchantName] = useState<string>('UMI BAROKAH SHOP');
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
  const [resetAccountTarget, setResetAccountTarget] = useState<AuthUser | null>(null);
  const [resetAccountPassword, setResetAccountPassword] = useState('');
  const [resetAccountError, setResetAccountError] = useState('');
  const [resetAccountBusy, setResetAccountBusy] = useState(false);
  const qrisInput = useRef<HTMLInputElement>(null);
  const searchInput = useRef<HTMLInputElement>(null);
  const cancelledOrderIds = useRef(new Set<string>());
  const [notice, setNotice] = useState('');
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
        if (navigationState?.purchase && user.role === 'customer') return { to: pagePath('cart') };
        const from = navigationState?.from;
        if (from && canAccessPage(user.role, matchPage(from).page)) return { to: from };
      }
      return { to: pagePath(homePage) };
    }
    if (routePage === 'checkout' && storeReady && !products.some(({ id }) => cart[id])) {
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
    setStockModalProduct(null);
    setAdminCancelOrderTarget(null);
    setRejectionOrder(null);
    setRejectionReason('');
    setCustomRejectionReason('');
    setResetAccountTarget(null);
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
    if (page === 'checkout' && user?.role === 'customer' && !deliveryAddress) {
      setDeliveryAddress(user.address || '');
    }
  }, [page, user, deliveryAddress]);
  useEffect(() => {
    if (page === 'checkout' && service === 'Diantar manual') setDeliveryAddressOpen(true);
  }, [page, deliveryAddress, service]);

  async function submitAuth(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const registering = routePage === 'register';
    if (registering && authPassword !== authConfirmPassword) {
      setAuthError('Password dan konfirmasi password tidak sama.');
      return;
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

  async function logout() {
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
    } catch (error) {
      setAuthError(error instanceof Error ? error.message : 'Gagal keluar. Coba lagi.');
    } finally {
      setAuthBusy(false);
    }
  }

  async function saveProfile(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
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
      if (!response.ok) throw new Error(result.error || 'Gagal membuat akun.');
      form.reset();
      await refreshManagedUsers();
      flash('Akun berhasil dibuat.');
    } catch (error) {
      setAccountsError(error instanceof Error ? error.message : 'Gagal membuat akun.');
    } finally {
      setAccountsBusy(false);
    }
  }

  async function toggleManagedAccount(account: AuthUser) {
    const nextIsActive = !account.isActive;
    if (
      !nextIsActive &&
      !window.confirm(
        `Nonaktifkan akun ${account.displayName}? Pengguna tersebut akan langsung keluar.`,
      )
    ) {
      return;
    }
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
      flash(nextIsActive ? 'Akun diaktifkan.' : 'Akun dinonaktifkan.');
    } catch (error) {
      setAccountsError(error instanceof Error ? error.message : 'Gagal mengubah status akun.');
    }
  }

  async function submitAccountPasswordReset(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!resetAccountTarget) return;
    setResetAccountBusy(true);
    setResetAccountError('');
    try {
      const response = await fetch(`/api/auth/users/${resetAccountTarget.id}/password`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ password: resetAccountPassword }),
      });
      const result = await readAuthResponse(response);
      if (!response.ok) throw new Error(result.error || 'Gagal mengatur ulang password.');
      setResetAccountPassword('');
      setResetAccountTarget(null);
      flash('Password akun berhasil diatur ulang. Sesi pengguna tersebut telah diakhiri.');
    } catch (error) {
      setResetAccountError(
        error instanceof Error ? error.message : 'Gagal mengatur ulang password.',
      );
    } finally {
      setResetAccountBusy(false);
    }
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
    (order) => order.status !== 'Selesai' && order.status !== 'Dibatalkan',
  );
  const historyOrders = orders.filter(
    (order) => order.status === 'Selesai' || order.status === 'Dibatalkan',
  );
  const trackedOrders = activeOrders.filter(
    (order) =>
      order.id.toLowerCase().includes(trackQuery.trim().toLowerCase()) ||
      order.phone.includes(trackQuery.trim()),
  );
  const filteredHistoryOrders = historyOrders.filter((order) =>
    order.id.toLowerCase().includes(historyQuery.trim().toLowerCase()),
  );
  const reportOrders = orders.filter((order) => {
    if (order.status !== 'Selesai') return false;
    if (reportPaymentFilter !== 'Semua' && order.payment !== reportPaymentFilter) return false;
    const orderDate = order.createdAt.slice(0, 10);
    return (!reportFrom || orderDate >= reportFrom) && (!reportTo || orderDate <= reportTo);
  });
  const reportTotal = reportOrders.reduce((sum, order) => sum + order.total, 0);
  const reportAverage = reportOrders.length ? Math.round(reportTotal / reportOrders.length) : 0;
  const reportQrisOrders = reportOrders.filter((order) => order.payment === 'QRIS');
  const reportCashOrders = reportOrders.filter((order) => order.payment === 'Tunai');
  const topSellingProducts = computeTopSellingProducts(reportOrders);
  const ownerTopSellingProducts = computeTopSellingProducts(
    orders.filter((order) => order.status === 'Selesai'),
  );
  const adminVisibleOrders = orders.filter((order) => {
    if (adminOrderStatus !== 'Semua' && order.status !== adminOrderStatus) return false;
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
  const orderDetailReturnPage =
    navigationState?.returnTo ??
    (selectedCustomerOrder && historyOrders.includes(selectedCustomerOrder)
      ? 'history'
      : 'tracking');

  function flash(message: string) {
    setNotice(message);
    // Batalkan timer lama supaya pesan baru tidak ikut terhapus sebelum terbaca.
    window.clearTimeout(noticeTimer.current);
    noticeTimer.current = window.setTimeout(() => setNotice(''), 2600);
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

  function addSelectedToCart() {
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
    const remainingStock = currentProduct.stock - (cart[currentProduct.id] ?? 0);
    if (selectedQuantity < 1 || selectedQuantity > remainingStock) {
      flash('Jumlah melebihi stok yang tersedia.');
      return;
    }
    if (!user) {
      goToPage('login', undefined, {
        purchase: { productId: currentProduct.id, quantity: selectedQuantity },
      });
      return;
    }
    setCart((current) => ({
      ...current,
      [currentProduct.id]: (current[currentProduct.id] ?? 0) + selectedQuantity,
    }));
    flash(`${selectedQuantity} ${currentProduct.unit} ${currentProduct.name} ditambahkan.`);
    goToPage('shop');
  }

  function updateQuantity(productId: string, change: number) {
    setCart((current) => {
      const nextQuantity = (current[productId] ?? 0) + change;
      if (nextQuantity <= 0) {
        const next = { ...current };
        delete next[productId];
        return next;
      }
      const product = products.find((item) => item.id === productId);
      if (change > 0 && (!product?.isActive || !product.stock)) return current;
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
    if (!rejectionOrder || !rejectionReason) return;
    const reason =
      rejectionReason === 'Alasan lain' ? customRejectionReason.trim() : rejectionReason;
    if (!reason) return;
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
      flash(`Bukti pembayaran pesanan ${rejectionOrder.id} ditolak.`);
      setRejectionOrder(null);
      setRejectionReason('');
      setCustomRejectionReason('');
    } catch {
      flash('Gagal menghubungi server. Coba lagi.');
    }
  }

  async function cancelOrder(order: Order) {
    const currentOrder = orders.find((item) => item.id === order.id);
    if (
      !currentOrder ||
      cancelledOrderIds.current.has(currentOrder.id) ||
      !canCustomerCancelOrder(currentOrder)
    ) {
      return;
    }
    if (!window.confirm(`Batalkan pesanan ${currentOrder.id}? Stok barang akan dikembalikan.`)) {
      return;
    }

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
        flash(result.error || 'Gagal membatalkan pesanan.');
        return;
      }
      if (Array.isArray(result.orders)) setOrders(result.orders);
      if (Array.isArray(result.products)) setProducts(result.products);
      flash(`Pesanan ${currentOrder.id} berhasil dibatalkan.`);
    } catch {
      cancelledOrderIds.current.delete(currentOrder.id);
      flash('Gagal menghubungi server. Coba lagi.');
    }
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
    } catch {
      flash('Gagal menghubungi server. Coba lagi.');
    }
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
      flash(`Pesanan ${adminCancelOrderTarget.id} dibatalkan dan stok dikembalikan.`);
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

  async function deleteCategory(categoryItem: CategoryItem) {
    if (!window.confirm(`Hapus kategori "${categoryItem.name}"?`)) return;
    try {
      const response = await fetch(`/api/store/categories/${categoryItem.id}`, {
        method: 'DELETE',
      });
      const result = await response.json();
      if (!response.ok) {
        flash(result.error || 'Kategori tidak dapat dihapus.');
        return;
      }
      if (Array.isArray(result.categories)) setCategoriesList(result.categories);
      flash('Kategori berhasil dihapus.');
    } catch {
      flash('Gagal menghubungi server.');
    }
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

  async function toggleProductAvailability(productId: string) {
    try {
      const response = await fetch(`/api/store/products/${encodeURIComponent(productId)}/toggle`, {
        method: 'POST',
      });
      const result = await response.json();
      if (!response.ok) {
        flash(result.error || 'Gagal mengubah status produk.');
        return;
      }
      if (Array.isArray(result.products)) setProducts(result.products);
      flash(result.isActive ? 'Produk diaktifkan.' : 'Produk dinonaktifkan.');
    } catch {
      flash('Gagal menghubungi server.');
    }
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
          ]
        : user?.role === 'owner'
          ? [
              { id: 'owner', label: 'Dashboard', icon: TrendingUp },
              { id: 'owner-reports', label: 'Laporan', icon: Download },
                { id: 'accounts', label: 'Kelola Admin', icon: UsersRound },
            ]
          : [
              { id: 'shop', label: 'Belanja', icon: Store },
              { id: 'tracking', label: 'Pesanan', icon: ClipboardList },
              { id: 'history', label: 'Riwayat Pesanan', icon: Clock3 },
            ];
  const isActiveNav = (id: Page) =>
    routePage === id ||
    (id === 'shop' && ['cart', 'checkout', 'product-detail'].includes(routePage)) ||
    (routePage === 'order-detail' && id === orderDetailReturnPage);
  const showingAuth = page === 'login' || page === 'register';

  return (
    <div className={`app-shell ${page === 'register' ? 'register-shell' : ''}`} data-theme={theme}>
      {!showingAuth && (
        <header className="topbar">
          <button
            className="brand"
            onClick={() => goToPage(homePage)}
            aria-label="Umi Barokah Shop, ke beranda"
          >
            <span className="brand-mark">
              <ShoppingBasket size={23} strokeWidth={2.2} />
            </span>
            <span className="brand-copy">
              <strong>Umi Barokah</strong>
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
              <aside className="register-brand-panel" aria-label="Umi Barokah">
                <div className="register-brand-lockup">
                  <span className="register-brand-icon">
                    <ShoppingBasket size={34} strokeWidth={2.2} />
                  </span>
                  <span>
                    Umi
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
              <p className="eyebrow">UMI BAROKAH SHOP</p>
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
                <button
                  type="button"
                  className="detail-action-row"
                  onClick={addSelectedToCart}
                  disabled={
                    !currentSelectedProduct.isActive ||
                    selectedRemainingStock < 1 ||
                    selectedQuantity > selectedRemainingStock
                  }
                >
                  <span className="detail-cart-button">
                    <ShoppingCart size={17} /> Keranjang
                  </span>
                  <span
                    className="detail-buy-button"
                    onClick={(event) => {
                      event.stopPropagation();
                      addSelectedToCart();
                      setCheckoutOpen(true);
                    }}
                  >
                    Beli Sekarang
                  </span>
                </button>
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
                <h1>Umi Barokah Shop</h1>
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
                    document.getElementById('catalog')?.scrollIntoView({ behavior: 'smooth' })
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
                <div className="product-grid">
                  {paginatedProducts.map((product, index) => (
                    <article
                      className="product-card"
                      key={product.id}
                      style={{ animationDelay: `${index * 55}ms` }}
                      onClick={(event) => {
                        if ((event.target as HTMLElement).closest('button')) return;
                        openQuantityPicker(product);
                      }}
                      onKeyDown={(event) => {
                        if (event.target === event.currentTarget &&
                          (event.key === 'Enter' || event.key === ' ')) openQuantityPicker(product);
                      }}
                      role="button"
                      tabIndex={0}
                    >
                      <div className="product-image-wrap">
                        <button
                          className="product-image-trigger"
                          onClick={() => goToPage('product-detail', product.id)}
                          aria-label={`Lihat detail ${product.name}`}
                        >
                          <img src={product.image} alt={product.name} />
                        </button>
                        <button
                          className="favorite-button"
                          aria-label={`Simpan ${product.name}`}
                          onClick={() =>
                            flash('Fitur favorit akan tersedia setelah akun pelanggan aktif.')
                          }
                        >
                          <Heart size={17} />
                        </button>
                        <span
                          className={`stock-tag ${product.stock > 0 && product.stock < 5 ? 'low' : ''} ${
                            !product.isActive || product.stock === 0 ? 'unavailable' : ''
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
                        <button
                          className="product-detail-button"
                          type="button"
                          onClick={() => goToPage('product-detail', product.id)}
                        >
                          Lihat deskripsi lengkap
                        </button>
                        <div className="product-footer">
                          <div>
                            <strong>{money(product.price)}</strong>
                            <small>Stok {product.stock}</small>
                          </div>
                          {cart[product.id] ? (
                            <div className="card-stepper-control">
                              <button
                                type="button"
                                onClick={() => updateQuantity(product.id, -1)}
                                aria-label={`Kurangi ${product.name}`}
                              >
                                <Minus size={13} />
                              </button>
                              <span>{cart[product.id]}</span>
                              <button
                                type="button"
                                onClick={() => updateQuantity(product.id, 1)}
                                disabled={!product.isActive || cart[product.id] >= product.stock}
                                aria-label={`Tambah ${product.name}`}
                              >
                                <Plus size={13} />
                              </button>
                            </div>
                          ) : (
                            <button
                              type="button"
                              className="add-button"
                              onClick={() => goToPage('product-detail', product.id)}
                              disabled={!product.isActive || product.stock === 0}
                              aria-label={`Pilih jumlah ${product.name}`}
                              title={
                                !product.isActive
                                  ? 'Produk sedang tidak aktif'
                                  : product.stock === 0
                                    ? 'Stok habis'
                                    : 'Tambah ke keranjang'
                              }
                            >
                              <Plus size={19} />
                            </button>
                          )}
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
                  <div className="cart-lines">
                    {cartItems.map((item) => (
                      <div className="cart-line" key={item.id}>
                        <img src={item.image} alt="" />
                        <div className="cart-line-info">
                          <strong>{item.name}</strong>
                          <small>
                            {money(item.price)} / {item.unit}
                          </small>
                          <b>{money(item.price * item.quantity)}</b>
                        </div>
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
                        <button
                          type="button"
                          className="cart-remove-button"
                          onClick={() => {
                            setCart((current) => {
                              const next = { ...current };
                              delete next[item.id];
                              return next;
                            });
                            flash(`${item.name} dihapus dari keranjang.`);
                          }}
                          aria-label={`Hapus ${item.name} dari keranjang`}
                        >
                          <X size={16} />
                        </button>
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
                    onChange={() => setService('Diantar manual')}
                  />
                  <Truck size={18} />
                  <span>
                    <strong>Diantar manual</strong>
                    <small>Pengantaran dikoordinasikan langsung dengan admin</small>
                  </span>
                  <Check size={16} />
                </label>
              </fieldset>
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
                <h1>Lacak pesanan</h1>
                <p className="page-subtitle">
                  Pantau pesanan baru sampai selesai. Pesanan yang selesai akan tersimpan di
                  riwayat.
                </p>
              </div>
              <span className="heading-icon">
                <Package size={21} />
              </span>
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
            {activeOrders.length === 0 ? (
              <div className="empty-state large">
                <ClipboardList size={30} />
                <h3>Tidak ada pesanan yang sedang berjalan</h3>
                <p>Pesanan baru akan muncul di sini setelah checkout.</p>
                {historyOrders.length > 0 && (
                  <button className="text-action" onClick={() => goToPage('history')}>
                    Lihat riwayat pesanan <ArrowRight size={15} />
                  </button>
                )}
                <button className="text-action" onClick={() => goToPage('shop')}>
                  Lihat katalog <ArrowRight size={15} />
                </button>
              </div>
            ) : trackedOrders.length === 0 ? (
              <div className="empty-state large">
                <CircleHelp size={28} />
                <h3>Pesanan tidak ditemukan</h3>
                <p>Periksa kembali nomor pesanan atau nomor telepon.</p>
              </div>
            ) : (
              <div className="order-list">
                {trackedOrders.map((order) => (
                  <OrderCard
                    key={order.id}
                    order={order}
                    admin={false}
                    qrisImage={qrisImage}
                    merchantName={merchantName}
                    adminPhone={adminPhone}
                    onAdvance={advanceOrder}
                    onReceive={markOrderReceived}
                    onCustomerMarkPaid={confirmPaymentByCustomer}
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
                <p className="eyebrow">PESANAN SELESAI</p>
                <h1>Riwayat pesanan</h1>
                <p className="page-subtitle">Pesanan selesai dan dibatalkan tersimpan di sini.</p>
              </div>
              <span className="heading-icon">
                <Clock3 size={21} />
              </span>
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
            {historyOrders.length === 0 ? (
              <div className="empty-state large">
                <ClipboardList size={30} />
                <h3>Belum ada riwayat pesanan</h3>
                <p>Pesanan selesai atau dibatalkan akan muncul di sini.</p>
                <button className="text-action" onClick={() => goToPage('tracking')}>
                  Lacak pesanan berjalan <ArrowRight size={15} />
                </button>
              </div>
            ) : filteredHistoryOrders.length === 0 ? (
              <div className="empty-state large">
                <CircleHelp size={28} />
                <h3>Pesanan tidak ditemukan</h3>
                <p>Periksa kembali nomor pesanan.</p>
              </div>
            ) : (
              <div className="order-list">
                {filteredHistoryOrders.map((order) => (
                  <OrderCard
                    key={order.id}
                    order={order}
                    admin={false}
                    readOnly
                    qrisImage={qrisImage}
                    merchantName={merchantName}
                    adminPhone={adminPhone}
                    onAdvance={advanceOrder}
                    onViewDetails={(selectedOrder) => {
                      goToPage('order-detail', selectedOrder.id, { returnTo: 'history' });
                    }}
                  />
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
              <div className="order-list">
                <OrderCard
                  order={selectedCustomerOrder}
                  admin={false}
                  qrisImage={qrisImage}
                  merchantName={merchantName}
                  adminPhone={adminPhone}
                  onAdvance={advanceOrder}
                  onReceive={markOrderReceived}
                  onCustomerMarkPaid={confirmPaymentByCustomer}
                  onCancel={cancelOrder}
                />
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
                        <strong>Lokasi toko Umi Barokah</strong>
                        <span>Petunjuk arah tersedia kapan saja selama pesanan ini.</span>
                      </div>
                      <a className="primary-button" href={mapUrl} target="_blank" rel="noreferrer">
                        Buka Google Maps <ArrowUpRight size={14} />
                      </a>
                    </div>
                  )}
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
                      minLength={10}
                      maxLength={15}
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

        {user?.role === 'owner' && page === 'accounts' && (
          <section className="page-section admin-page">
            <div className="page-heading">
              <div>
                <p className="eyebrow">ADMINISTRASI</p>
                <h1>Pengelolaan akun</h1>
                <p className="page-subtitle">
                  Kelola akun admin; pelanggan tidak dapat dikelola atau direset passwordnya dari halaman ini.
                </p>
              </div>
              <span className="heading-icon orange">
                <UsersRound size={21} />
              </span>
            </div>
            <div className="admin-block">
              <div className="block-heading">
                <div>
                  <p className="eyebrow">AKUN INTERNAL</p>
                  <h2>Tambah Akun Admin</h2>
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
                    <input name="phone" type="tel" required minLength={10} maxLength={15} />
                  </label>
                </div>
                <div className="form-row">
                  <label className="form-label">
                    Peran
                    <select name="role" defaultValue="admin" disabled>
                      <option value="admin">Admin</option>
                    </select>
                  </label>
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
                </div>
                <small className="page-subtitle">
                  Password minimal 12 karakter, berisi huruf dan angka.
                </small>
                {accountsError && (
                  <p className="auth-error" role="alert">
                    {accountsError}
                  </p>
                )}
                <button className="primary-button" type="submit" disabled={accountsBusy}>
                  {accountsBusy ? 'Menyimpan…' : 'Buat akun'}
                </button>
              </form>
            </div>
            <div className="admin-block">
              <div className="block-heading">
                <div>
                  <p className="eyebrow">PENGGUNA TERDAFTAR</p>
                  <h2>
                    Daftar akun <span>{managedUsers.filter((account) => account.role === 'admin').length}</span>
                  </h2>
                </div>
              </div>
              {accountsBusy && <p className="page-subtitle">Memuat daftar akun…</p>}
              {accountsError && (
                <p className="auth-error" role="alert">
                  {accountsError}
                </p>
              )}
              <div className="table-wrap">
                <table className="data-table">
                  <thead>
                    <tr>
                      <th>PENGGUNA</th>
                      <th>PERAN</th>
                      <th>STATUS</th>
                      <th>AKSI</th>
                    </tr>
                  </thead>
                  <tbody>
                    {managedUsers.filter((account) => account.role === 'admin').map((account) => (
                      <tr key={account.id}>
                        <td>
                          <div>
                            <strong>{account.displayName}</strong>
                            <small>
                              @{account.loginId} · {account.email}
                            </small>
                          </div>
                        </td>
                        <td data-label="Peran">
                          {account.role === 'customer' ? 'Pelanggan' : account.role}
                        </td>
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
                              className="quiet-button"
                              disabled={account.id === user.id}
                              onClick={() => void toggleManagedAccount(account)}
                            >
                              {account.isActive ? 'Nonaktifkan' : 'Aktifkan'}
                            </button>
                            <button
                              className="quiet-button"
                              disabled={account.id === user.id}
                              onClick={() => {
                                setResetAccountTarget(account);
                                setResetAccountPassword('');
                                setResetAccountError('');
                              }}
                            >
                              Reset password
                            </button>
                          </div>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
              {!accountsBusy && managedUsers.filter((account) => account.role === 'admin').length === 0 && (
                <div className="table-empty">Belum ada akun.</div>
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

        {/* --- Ruang Kerja Admin (Dashboard, Produk/Kategori/Stok, Pesanan) --- */}
        {user?.role === 'admin' && ['admin', 'admin-products', 'admin-orders'].includes(page) && (
          <section className="page-section admin-page">
            <div className="page-heading">
              <div>
                <p className="eyebrow">RUANG KERJA TOKO</p>
                <h1>
                  {page === 'admin'
                    ? `Halo, Admin ${user?.displayName?.replace(/[_-].*$/, '') || 'Admin'}!`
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
              <div className="admin-stats">
                <button type="button" onClick={() => setPage('admin-products')}>
                  <span>PRODUK AKTIF</span>
                  <strong>{products.filter((product) => product.isActive).length}</strong>
                  <small>
                    <Package size={13} /> Tersedia di katalog
                  </small>
                </button>
                <button type="button" onClick={() => setPage('admin-orders')}>
                  <span>PESANAN BARU</span>
                  <strong>
                    {orders.filter((order) => order.status.startsWith('Menunggu')).length}
                  </strong>
                  <small>
                    <Clock3 size={13} /> Perlu ditinjau
                  </small>
                </button>
                <button type="button" onClick={() => setLowStockOpen(true)}>
                  <span>STOK MENIPIS</span>
                  <strong>{products.filter((product) => product.stock < 5).length}</strong>
                  <small>
                    <ArrowDownRight size={13} /> Di bawah 5 unit
                  </small>
                </button>
                <button type="button" onClick={() => setPage('admin-orders')}>
                  <span>PESANAN SIAP DIANTAR</span>
                  <strong>{orders.filter((order) => order.status === 'Siap diambil').length}</strong>
                  <small><Truck size={13} /> Siap diproses</small>
                </button>
                <button type="button" onClick={() => setPage('admin-orders')}>
                  <span>PESANAN SELESAI</span>
                  <strong>{orders.filter((order) => order.status === 'Selesai').length}</strong>
                  <small><Check size={13} /> Pesanan selesai</small>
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
                  <button className="quiet-button" onClick={() => goToPage('admin-orders')}>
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
                        <OrderCard
                          key={order.id}
                          order={order}
                          admin
                          qrisImage={qrisImage}
                          merchantName={merchantName}
                          adminPhone={adminPhone}
                          onAdvance={advanceOrder}
                          onRejectPayment={setRejectionOrder}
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
                  <div className="table-wrap">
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
                                  className="quiet-button"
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
                                  className="quiet-button"
                                  onClick={() => toggleProductAvailability(product.id)}
                                >
                                  {product.isActive ? 'Nonaktifkan' : 'Aktifkan'}
                                </button>
                                <button
                                  className="quiet-button"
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
                              </div>
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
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
                            setQrisImage('');
                            void saveStoreSettings({ qrisImage: '' });
                            flash('Kembali menggunakan QRIS Digital Standar Sistem.');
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
                        placeholder="Contoh: UMI BAROKAH SHOP"
                      />
                    </label>
                    <label className="form-label" style={{ marginBottom: 0 }}>
                      Nomor WhatsApp Admin (Konfirmasi Transfer)
                      <input
                        type="tel"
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
                              {history.stockBefore} → <strong>{history.stockAfter}</strong>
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
                    <option value="Menunggu pembayaran">Menunggu pembayaran</option>
                    <option value="Menunggu konfirmasi">Menunggu konfirmasi</option>
                    <option value="Diproses">Diproses</option>
                    <option value="Siap diambil">Siap diambil</option>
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
                      <OrderCard
                        key={order.id}
                        order={order}
                        admin
                        qrisImage={qrisImage}
                        merchantName={merchantName}
                        adminPhone={adminPhone}
                        onAdvance={advanceOrder}
                        onReceive={markOrderReceived}
                        onRejectPayment={setRejectionOrder}
                        onAdminCancel={(targetOrder) => {
                          setAdminCancelOrderTarget(targetOrder);
                          setAdminCancelReason('');
                        }}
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
                  Pantau transaksi dan kondisi operasional Umi Barokah Shop.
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
              <div className="metric-card">
                <span className="metric-label">PRODUK STOK MENIPIS</span>
                <strong>{products.filter((product) => product.stock < 6).length}</strong>
                <small><ArrowDownRight size={13} /> Perlu segera direstok</small>
                <span className="metric-accent peach" />
              </div>
            </div>
            <div className="owner-grid">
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
                  {(
                    [
                      'Menunggu pembayaran',
                      'Menunggu konfirmasi',
                      'Diproses',
                      'Siap diambil',
                      'Selesai',
                    ] as OrderStatus[]
                  ).map((status, index) => {
                    const count = orders.filter((order) => order.status === status).length;
                    return (
                      <div className="status-line" key={status}>
                        <span className={`status-marker marker-${index}`} />
                        <span>{status}</span>
                        <strong>{count}</strong>
                      </div>
                    );
                  })}
                </div>
                <div className="low-stock-summary">
                  <p className="eyebrow">PRODUK STOK MENIPIS</p>
                  {products.filter((product) => product.stock < 6).slice(0, 5).map((product) => (
                    <div className="status-line" key={product.id}>
                      <span>{product.name}</span>
                      <strong>{product.stock} {product.unit}</strong>
                    </div>
                  ))}
                  {products.filter((product) => product.stock < 6).length === 0 && (
                    <small>Tidak ada produk stok menipis.</small>
                  )}
                </div>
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
                <div className="order-list compact">
                  {orders.slice(0, 4).map((order) => (
                    <OrderCard
                      key={order.id}
                      order={order}
                      admin={false}
                      readOnly
                      qrisImage={qrisImage}
                      merchantName={merchantName}
                      adminPhone={adminPhone}
                      onAdvance={advanceOrder}
                    />
                  ))}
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
                <Download size={15} /> Ekspor CSV / Excel
              </button>
              <button className="quiet-button" onClick={() => window.print()}>
                <Printer size={15} /> Cetak / Simpan PDF
              </button>
            </div>
            <div className="sales-report-print-area">
              <div className="print-report-heading">
                <h1>Laporan Penjualan · Umi Barokah Shop</h1>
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
                <div>
                  <span>QRIS / Tunai</span>
                  <strong>
                    {reportQrisOrders.length} / {reportCashOrders.length}
                  </strong>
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
          <span>© 2026 Umi Barokah Shop</span>
          <span>Belanja dekat, hati hangat.</span>
          <a href={mapUrl} target="_blank" rel="noreferrer">
            <MapPin size={14} /> Lokasi toko <ArrowUpRight size={13} />
          </a>
        </footer>
      )}

      {lowStockOpen && (
        <div
          className="overlay modal-overlay"
          onMouseDown={(event) => {
            if (event.target === event.currentTarget) setLowStockOpen(false);
          }}
        >
          <section className="modal address-modal" role="dialog" aria-modal="true">
            <div className="modal-heading">
              <div>
                <p className="eyebrow">PERINGATAN INVENTARIS</p>
                <h2>Produk stok menipis</h2>
              </div>
              <button className="icon-button" onClick={() => setLowStockOpen(false)} aria-label="Tutup">
                <X size={20} />
              </button>
            </div>
            <div className="table-wrap">
              <table className="data-table">
                <thead><tr><th>Produk</th><th>Sisa stok</th></tr></thead>
                <tbody>
                  {products.filter((product) => product.stock < 6).map((product) => (
                    <tr key={product.id}><td>{product.name}</td><td>{product.stock} {product.unit}</td></tr>
                  ))}
                </tbody>
              </table>
            </div>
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
                <input name="name" required placeholder="Contoh: Tepung terigu" />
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
                  rows={4}
                  maxLength={500}
                  placeholder="Jelaskan kualitas, manfaat, atau detail produk (maksimal 500 karakter)"
                />
              </label>
              <button className="checkout-button" type="submit">
                <Plus size={17} /> Simpan produk
              </button>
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
              <button className="checkout-button" type="submit">
                Simpan perubahan produk
              </button>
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

      {resetAccountTarget && (
        <div
          className="overlay modal-overlay"
          onMouseDown={(event) => {
            if (event.target === event.currentTarget && !resetAccountBusy) {
              setResetAccountTarget(null);
            }
          }}
        >
          <section className="modal address-modal" role="dialog" aria-modal="true">
            <div className="modal-heading">
              <div>
                <p className="eyebrow">KELOLA AKUN</p>
                <h2>Reset password</h2>
                <p className="page-subtitle">
                  Atur password baru untuk {resetAccountTarget.displayName}.
                </p>
              </div>
              <button
                className="icon-button"
                onClick={() => setResetAccountTarget(null)}
                aria-label="Tutup"
                disabled={resetAccountBusy}
              >
                <X size={20} />
              </button>
            </div>
            <form className="auth-form" onSubmit={submitAccountPasswordReset}>
              <label className="form-label">
                Password baru
                <input
                  type="password"
                  autoFocus
                  autoComplete="new-password"
                  required
                  minLength={12}
                  maxLength={128}
                  value={resetAccountPassword}
                  onChange={(event) => setResetAccountPassword(event.target.value)}
                />
              </label>
              <small className="page-subtitle">
                Minimal 12 karakter dan harus mengandung huruf serta angka. Sesi akun akan diakhiri.
              </small>
              {resetAccountError && (
                <p className="auth-error" role="alert">
                  {resetAccountError}
                </p>
              )}
              <button className="checkout-button" type="submit" disabled={resetAccountBusy}>
                {resetAccountBusy ? 'Memproses…' : 'Simpan password baru'}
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
              Alasan penolakan
              <select
                required
                value={rejectionReason}
                onChange={(event) => setRejectionReason(event.target.value)}
              >
                <option value="">Pilih alasan</option>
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
              disabled={
                !rejectionReason ||
                (rejectionReason === 'Alasan lain' && !customRejectionReason.trim())
              }
              onClick={rejectPaymentProof}
            >
              Tolak dan beri tahu pelanggan <X size={15} />
            </button>
          </section>
        </div>
      )}

      {notice && (
        <div className="toast">
          <span>
            <Check size={15} />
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
    ((order.service === 'Ambil di toko' && order.status === 'Siap diambil') ||
      (order.service === 'Diantar manual' && order.status === 'Diproses'));
  const nextAction: Partial<Record<OrderStatus, string>> = {
    'Menunggu pembayaran': 'Konfirmasi pembayaran',
    'Menunggu konfirmasi': 'Konfirmasi pesanan',
    Diproses: order.service === 'Ambil di toko' ? 'Tandai siap diambil' : undefined,
  };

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
          {order.status}
        </span>
      </div>

      {/* Modern Stepper Timeline */}
      <div className="order-status-stepper">
        <div className={`stepper-step ${order.status !== 'Dibatalkan' ? 'completed' : ''}`}>
          <span className="stepper-dot">1</span>
          <span>Dibuat</span>
        </div>
        <div
          className={`stepper-line ${
            order.status !== 'Menunggu pembayaran' && order.status !== 'Menunggu konfirmasi'
              ? 'completed'
              : ''
          }`}
        />
        <div
          className={`stepper-step ${
            order.status === 'Diproses' ||
            order.status === 'Siap diambil' ||
            order.status === 'Selesai'
              ? 'completed'
              : order.status.startsWith('Menunggu')
                ? 'current'
                : ''
          }`}
        >
          <span className="stepper-dot">2</span>
          <span>{order.payment === 'QRIS' ? 'Bayar QRIS' : 'Konfirmasi'}</span>
        </div>
        <div
          className={`stepper-line ${
            order.status === 'Siap diambil' || order.status === 'Selesai' ? 'completed' : ''
          }`}
        />
        <div
          className={`stepper-step ${
            order.status === 'Siap diambil' || order.status === 'Selesai'
              ? 'completed'
              : order.status === 'Diproses'
                ? 'current'
                : ''
          }`}
        >
          <span className="stepper-dot">3</span>
          <span>{order.service === 'Ambil di toko' ? 'Siap Diambil' : 'Diproses'}</span>
        </div>
        <div className={`stepper-line ${order.status === 'Selesai' ? 'completed' : ''}`} />
        <div className={`stepper-step ${order.status === 'Selesai' ? 'completed' : ''}`}>
          <span className="stepper-dot">4</span>
          <span>Selesai</span>
        </div>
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
                <strong>{item.toStatus}</strong>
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

      {admin && !['Selesai', 'Dibatalkan'].includes(order.status) && (
        <div className="admin-order-actions">
          {!(order.status === 'Siap diambil' && order.service === 'Ambil di toko') &&
            !(order.status === 'Diproses' && order.service === 'Diantar manual') && (
              <button
                className="order-action"
                onClick={() => onAdvance(order)}
                disabled={
                  order.payment === 'QRIS' &&
                  ['Menunggu pembayaran', 'Menunggu konfirmasi'].includes(order.status) &&
                  !order.paymentProof &&
                  !(order.service === 'Diantar manual' && !order.deliveryConfirmed)
                }
              >
                {order.service === 'Diantar manual' &&
                !order.deliveryConfirmed &&
                order.status === 'Menunggu konfirmasi'
                  ? 'Konfirmasi pesanan'
                  : order.payment === 'QRIS' &&
                      ['Menunggu pembayaran', 'Menunggu konfirmasi'].includes(order.status) &&
                      !order.paymentProof
                    ? 'Menunggu bukti pembayaran'
                    : order.payment === 'QRIS' && order.status.startsWith('Menunggu')
                      ? 'Verifikasi pembayaran QRIS'
                      : (nextAction[order.status] ?? 'Proses Pesanan')}{' '}
                <ChevronRight size={14} />
              </button>
            )}
          {((order.service === 'Ambil di toko' && order.status === 'Siap diambil') ||
            (order.service === 'Diantar manual' && order.status === 'Diproses')) &&
            onReceive && (
              <button
                type="button"
                className="order-action receive-action"
                onClick={() => onReceive(order, '')}
              >
                <Check size={14} /> Tandai selesai{order.payment === 'Tunai' ? ' (Lunas)' : ''}
              </button>
            )}
          {order.payment === 'QRIS' &&
            order.paymentProof &&
            order.status === 'Menunggu konfirmasi' && (
              <button
                type="button"
                className="order-action reject-payment-action"
                onClick={() => onRejectPayment?.(order)}
              >
                <X size={14} /> Tolak bukti
              </button>
            )}
          {onAdminCancel && (
            <button
              type="button"
              className="order-action cancel-order-action"
              onClick={() => onAdminCancel(order)}
            >
              <X size={14} /> Batalkan
            </button>
          )}
        </div>
      )}

      {order.status === 'Selesai' && (
        <section className="order-receipt" aria-label="Struk pesanan">
          <div className="receipt-heading">
            <div>
              <strong>Struk Pesanan</strong>
              <small>{merchantName}</small>
            </div>
            <button type="button" className="receipt-print-button" onClick={() => window.print()}>
              <Printer size={14} /> Cetak struk
            </button>
          </div>
          <div className="receipt-meta">
            <span>No. Pesanan</span>
            <strong>{order.id}</strong>
            <span>Tanggal</span>
            <strong>
              {new Date(order.createdAt).toLocaleString('id-ID', {
                dateStyle: 'medium',
                timeStyle: 'short',
              })}
            </strong>
            <span>Pelanggan</span>
            <strong>{order.customer}</strong>
          </div>
          <div className="receipt-items">
            {order.items.map((item) => (
              <div className="receipt-item" key={item.productId}>
                <span>
                  {item.name} ×{item.quantity}
                </span>
                <strong>{money(item.price * item.quantity)}</strong>
              </div>
            ))}
          </div>
          <div className="receipt-total">
            <span>Total · {order.payment}</span>
            <strong>{money(order.total)}</strong>
          </div>
        </section>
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
      {!admin && onViewDetails && (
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

/**
 * ============================================================================
 * src/components/QrisCard.tsx — Komponen Kartu Pembayaran QRIS Interaktif
 * ============================================================================
 * Menampilkan QRIS dinamis atau gambar stiker toko, nominal & tombol salin,
 * hitung mundur batas bayar 24 jam, unggah bukti transfer (maks. 2 MB),
 * tombol unduh QR, tautan konfirmasi WhatsApp, dan panduan cara bayar.
 */

import { type ChangeEvent, useEffect, useState } from 'react';
import {
  Check,
  Clock3,
  Copy,
  Download,
  ExternalLink,
  HelpCircle,
  ImagePlus,
  MessageCircle,
  QrCode,
  ShieldCheck,
  Smartphone,
  Wallet,
} from 'lucide-react';
import { compressImageFile } from '../utils/image';
import {
  buildWhatsAppConfirmationUrl,
  downloadQrisImage,
  formatRupiah,
  generateQrisDataUrl,
  generateQrisPayload,
} from '../utils/qris';

// ============================================================================
// 1. Tipe Props Komponen
// ============================================================================

interface QrisCardProps {
  orderId?: string;
  total?: number;
  customerName?: string;
  customImage?: string;
  merchantName?: string;
  adminPhone?: string;
  compact?: boolean;
  hideGuide?: boolean;
  hideChannelsFooter?: boolean;
  onPaymentConfirmed?: (proofUrl: string) => void;
  /** URL gambar bukti yang sudah terkirim (dari API). */
  existingProof?: string;
  paymentDeadlineAt?: number;
}

export function QrisCard({
  orderId,
  total,
  customerName = 'Pelanggan',
  customImage = '',
  merchantName = 'UMMI BAROKAH SHOP',
  adminPhone = '081234567890',
  compact = false,
  hideGuide = false,
  hideChannelsFooter = false,
  onPaymentConfirmed,
  existingProof,
  paymentDeadlineAt,
}: QrisCardProps) {
  const [generatedQr, setGeneratedQr] = useState<string>('');
  const [copied, setCopied] = useState(false);
  const [uploadingProof, setUploadingProof] = useState(false);
  const [proofError, setProofError] = useState('');
  const [pendingProof, setPendingProof] = useState('');
  const [remainingSeconds, setRemainingSeconds] = useState(() =>
    paymentDeadlineAt === undefined
      ? 0
      : Math.max(0, Math.ceil((paymentDeadlineAt - Date.now()) / 1000)),
  );
  const nmid = 'ID1020268899210';

  useEffect(() => {
    const deadlineAt = paymentDeadlineAt;
    if (deadlineAt === undefined || existingProof) return;
    const updateCountdown = () =>
      setRemainingSeconds(Math.max(0, Math.ceil((deadlineAt - Date.now()) / 1000)));
    updateCountdown();
    const timerId = window.setInterval(updateCountdown, 1000);
    return () => window.clearInterval(timerId);
  }, [paymentDeadlineAt, existingProof]);

  const paymentExpired =
    paymentDeadlineAt !== undefined && !existingProof && remainingSeconds === 0;
  const countdownHours = Math.floor(remainingSeconds / 3600);
  const countdownMinutes = Math.floor((remainingSeconds % 3600) / 60);
  const countdownRemainder = remainingSeconds % 60;
  const paymentCountdown = [countdownHours, countdownMinutes, countdownRemainder]
    .map((value) => String(value).padStart(2, '0'))
    .join(':');

  // Generate dynamic QR code if custom image not provided
  useEffect(() => {
    let isCancelled = false;
    async function loadQr() {
      try {
        const payload = generateQrisPayload({
          merchantName,
          nmid,
          amount: total,
          orderId,
        });
        const url = await generateQrisDataUrl(payload);
        if (!isCancelled) {
          setGeneratedQr(url);
        }
      } catch (err) {
        console.error('Failed to generate QRIS code:', err);
      }
    }
    loadQr();
    return () => {
      isCancelled = true;
    };
  }, [total, orderId, merchantName]);

  const activeQrImage = customImage || generatedQr;
  const formattedMoney = total ? formatRupiah(total) : null;

  // ==========================================================================
  // 2. Aksi Salin Nominal, Unduh QR, & Unggah Bukti Pembayaran
  // ==========================================================================

  function copyNominal() {
    if (!total) return;
    navigator.clipboard.writeText(String(Math.round(total)));
    setCopied(true);
    setTimeout(() => setCopied(false), 2200);
  }

  async function handleDownload() {
    if (!activeQrImage) return;
    await downloadQrisImage({
      qrDataUrl: activeQrImage,
      merchantName,
      nmid,
      amount: total,
      orderId,
    });
  }

  async function handleProofFile(event: ChangeEvent<HTMLInputElement>) {
    if (paymentExpired) {
      setProofError('Batas waktu pembayaran telah habis. Pesanan sudah dibatalkan.');
      return;
    }
    const file = event.target.files?.[0];
    if (!file) return;
    setProofError('');
    setUploadingProof(true);
    try {
      const dataUrl = await compressImageFile(file, {
        maxDimension: 1200,
        quality: 0.85,
        label: 'bukti transfer',
      });
      setPendingProof(dataUrl);
    } catch (error) {
      setProofError(error instanceof Error ? error.message : 'Gagal memproses gambar bukti bayar.');
    } finally {
      setUploadingProof(false);
      event.target.value = '';
    }
  }

  function confirmPayment() {
    if (paymentExpired) {
      setProofError('Batas waktu pembayaran telah habis. Pesanan sudah dibatalkan.');
      return;
    }
    if (!pendingProof || uploadingProof) return;
    onPaymentConfirmed?.(pendingProof);
    setPendingProof('');
  }

  const waUrl =
    total && orderId
      ? buildWhatsAppConfirmationUrl({
          phone: adminPhone,
          orderId,
          customerName,
          total,
        })
      : `https://wa.me/62${adminPhone.replace(/\D/g, '').replace(/^0/, '')}?text=${encodeURIComponent(
          'Halo Admin Ummi Barokah Shop, saya ingin konfirmasi pembayaran pesanan.',
        )}`;

  return (
    <div className={`modern-qris-container ${compact ? 'compact' : ''}`}>
      {/* Official Standar QRIS Display Board */}
      <div className="qris-card-board">
        {/* Official Indonesian QRIS Red Header */}
        <div className="qris-card-header">
          <div className="qris-brand-row">
            <div className="qris-logo-group">
              <span className="qris-badge-text">QRIS</span>
              <div className="qris-meta-text">
                <span className="qris-title">PEMBAYARAN DIGITAL</span>
                <span className="qris-subtitle">STANDAR PEMBAYARAN NASIONAL</span>
              </div>
            </div>
            <div className="qris-gpn-tag">
              <span className="gpn-symbol">▲</span>
              <span>GPN</span>
            </div>
          </div>
        </div>

        {/* Merchant Identification */}
        <div className="qris-merchant-box">
          <h3 className="merchant-title">{merchantName}</h3>
          <p className="merchant-nmid">
            <span>NMID:</span> <strong>{nmid}</strong> <span>· A01</span>
          </p>
        </div>

        {/* QR Code Container */}
        <div className="qris-code-frame">
          {activeQrImage ? (
            <div className="qris-code-wrapper">
              <img
                src={activeQrImage}
                alt={`Kode QRIS ${merchantName}`}
                className="qris-image-matrix"
              />
              <div className="qris-center-badge" title="QRIS Standar ASPI">
                <span>QRIS</span>
              </div>
            </div>
          ) : (
            <div className="qris-loading-skeleton">
              <QrCode size={48} className="qris-pulse-icon" />
              <span>Memuat kode QRIS...</span>
            </div>
          )}
        </div>

        {/* Dynamic Nominal Block if specified */}
        {formattedMoney && (
          <div className="qris-amount-block">
            <div className="amount-label">
              <span>TOTAL HARUS DIBAYAR</span>
              {orderId && <span className="order-pill">#{orderId}</span>}
            </div>
            <div className="amount-value-row">
              <strong className="amount-digits">{formattedMoney}</strong>
              <button
                type="button"
                className={`copy-amount-btn ${copied ? 'copied' : ''}`}
                onClick={copyNominal}
                title="Salin nominal untuk ditempel di aplikasi bank"
              >
                {copied ? <Check size={14} /> : <Copy size={14} />}
                <span>{copied ? 'Tersalin!' : 'Salin'}</span>
              </button>
            </div>
            <small className="amount-tip">
              *Pastikan nominal transfer sesuai angka di atas agar pesanan otomatis terverifikasi.
            </small>
          </div>
        )}

        {/* Supported Channels Logo Strip */}
        {!hideChannelsFooter && (
          <div className="qris-channels-footer">
            <p className="channels-title">Menerima Pembayaran dari Semua Aplikasi:</p>
            <div className="channels-badge-grid">
              <span className="channel-pill bca">BCA</span>
              <span className="channel-pill mandiri">Mandiri</span>
              <span className="channel-pill bri">BRImo</span>
              <span className="channel-pill bni">BNI</span>
              <span className="channel-pill gopay">GoPay</span>
              <span className="channel-pill ovo">OVO</span>
              <span className="channel-pill dana">DANA</span>
              <span className="channel-pill shopeepay">ShopeePay</span>
              <span className="channel-pill linkaja">LinkAja</span>
            </div>
            <div className="qris-legal-text">
              <ShieldCheck size={13} />
              <span>Terhubung ke seluruh penyedia jasa pembayaran berizin Bank Indonesia</span>
            </div>
          </div>
        )}
      </div>

      {/* Action Buttons Toolbar */}
      <div className="qris-action-toolbar">
        <button
          type="button"
          className="qris-action-btn download-btn"
          onClick={handleDownload}
          disabled={!activeQrImage}
        >
          <Download size={16} />
          <span>Unduh Kode QR</span>
        </button>

        <a href={waUrl} target="_blank" rel="noreferrer" className="qris-action-btn whatsapp-btn">
          <MessageCircle size={16} />
          <span>Konfirmasi ke WhatsApp</span>
          <ExternalLink size={12} />
        </a>
      </div>

      {/* Payment Proof Upload Section (if callback provided) */}
      {onPaymentConfirmed && (
        <div className="qris-proof-section">
          <div className="proof-header">
            <div>
              <strong>Unggah Bukti Pembayaran QRIS</strong>
              <p>
                Pilih gambar bukti transfer, lalu klik “Saya sudah transfer” untuk mengirimkannya
                kepada admin.
              </p>
            </div>
          </div>

          {paymentDeadlineAt !== undefined && !existingProof && (
            <div className={`qris-payment-deadline ${paymentExpired ? 'expired' : ''}`}>
              <Clock3 size={16} />
              <span>
                {paymentExpired
                  ? 'Batas pembayaran habis. Pesanan dibatalkan dan stok dikembalikan.'
                  : `Selesaikan pembayaran dalam ${paymentCountdown}`}
              </span>
            </div>
          )}

          {existingProof ? (
            <div className="proof-preview-card">
              <img src={existingProof} alt="Bukti pembayaran" />
              <div className="proof-preview-info">
                <span className="proof-status-pill">
                  <Check size={13} /> Bukti Terkirim ke Admin
                </span>
                <small>Admin sedang meninjau pembayaran Anda.</small>
              </div>
            </div>
          ) : (
            <div className="proof-upload-box">
              {pendingProof && (
                <div className="proof-preview-card">
                  <img src={pendingProof} alt="Pratinjau bukti pembayaran" />
                  <div className="proof-preview-info">
                    <span className="proof-status-pill">
                      <Check size={13} /> Bukti siap dikirim
                    </span>
                    <small>Tekan “Saya sudah transfer” untuk mengirim bukti ke admin.</small>
                  </div>
                </div>
              )}
              <label className="proof-upload-label">
                <input
                  type="file"
                  accept="image/*"
                  className="visually-hidden"
                  onChange={handleProofFile}
                  disabled={uploadingProof || paymentExpired}
                />
                <ImagePlus size={18} />
                <span>
                  {paymentExpired
                    ? 'Waktu Pembayaran Habis'
                    : uploadingProof
                      ? 'Memproses gambar...'
                      : pendingProof
                        ? 'Ganti Foto Bukti'
                        : 'Pilih Foto / Screenshot Bukti'}
                </span>
              </label>
              <button
                type="button"
                className="manual-confirm-btn"
                onClick={confirmPayment}
                disabled={!pendingProof || uploadingProof || paymentExpired}
              >
                <Check size={14} /> Saya sudah transfer
              </button>
              {!pendingProof && (
                <small className="proof-upload-hint">
                  Unggah gambar bukti pembayaran sebelum mengonfirmasi transfer.
                </small>
              )}
            </div>
          )}

          {proofError && <p className="proof-error-msg">{proofError}</p>}
        </div>
      )}

      {/* Expandable Step-by-Step Payment Instructions */}
      {!hideGuide && (
        <QrisGuideAccordion
          merchantName={merchantName}
          formattedMoney={formattedMoney}
          defaultOpen={false}
        />
      )}
    </div>
  );
}

export function QrisGuideAccordion({
  merchantName,
  formattedMoney,
  defaultOpen = false,
}: {
  merchantName: string;
  formattedMoney: string | null;
  defaultOpen?: boolean;
}) {
  const [showFullGuide, setShowFullGuide] = useState(defaultOpen);
  const [activeTab, setActiveTab] = useState<'ewallet' | 'mbanking'>('ewallet');

  return (
    <div className="qris-guide-accordion">
      <button
        type="button"
        className="guide-toggle-btn"
        onClick={() => setShowFullGuide(!showFullGuide)}
      >
        <HelpCircle size={15} />
        <span>Cara Mudah Bayar Menggunakan QRIS</span>
        <span className="guide-chevron">{showFullGuide ? '▲' : '▼'}</span>
      </button>

      {showFullGuide && (
        <div className="guide-content-panel">
          <div className="guide-tabs">
            <button
              type="button"
              className={`guide-tab ${activeTab === 'ewallet' ? 'active' : ''}`}
              onClick={() => setActiveTab('ewallet')}
            >
              <Wallet size={14} />
              <span>GoPay / OVO / DANA / ShopeePay</span>
            </button>
            <button
              type="button"
              className={`guide-tab ${activeTab === 'mbanking' ? 'active' : ''}`}
              onClick={() => setActiveTab('mbanking')}
            >
              <Smartphone size={14} />
              <span>BCA / Mandiri / BRI / BNI</span>
            </button>
          </div>

          <div className="guide-steps-list">
            {activeTab === 'ewallet' ? (
              <ol>
                <li>Buka aplikasi GoPay, OVO, DANA, atau ShopeePay di smartphone Anda.</li>
                <li>
                  Pilih menu <strong>Bayar</strong> atau <strong>Scan QR</strong> di halaman utama.
                </li>
                <li>
                  Arahkan kamera ke kode QRIS di atas, atau ketuk ikon <strong>Galeri</strong> jika
                  Anda sudah mengunduh kodenya.
                </li>
                <li>
                  Periksa nama toko tertulis <strong>{merchantName}</strong>.
                </li>
                <li>
                  Pastikan nominal pembayaran{' '}
                  <strong>{formattedMoney || 'sesuai pesanan'}</strong>.
                </li>
                <li>Konfirmasi pembayaran dan masukkan PIN transaksi Anda. Selesai!</li>
              </ol>
            ) : (
              <ol>
                <li>
                  Buka aplikasi Mobile Banking (BCA Mobile, Livin&apos; Mandiri, BRImo, atau Wondr
                  BNI).
                </li>
                <li>
                  Ketuk tombol <strong>QRIS</strong> atau menu <strong>Pindai QR</strong> di layar
                  beranda.
                </li>
                <li>Scan langsung kode QRIS di atas atau upload dari galeri ponsel Anda.</li>
                <li>
                  Pastikan nama merchant adalah <strong>{merchantName}</strong>.
                </li>
                <li>
                  Masukkan nominal pembayaran{' '}
                  <strong>{formattedMoney || 'sesuai pesanan'}</strong>.
                </li>
                <li>
                  Masukkan PIN Mobile Banking Anda. Simpan bukti transfer untuk dikonfirmasi.
                </li>
              </ol>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
export default QrisCard;

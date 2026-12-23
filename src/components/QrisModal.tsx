/**
 * ============================================================================
 * src/components/QrisModal.tsx — Modal Pratinjau QRIS Toko
 * ============================================================================
 * Menampilkan kartu QRIS (QrisCard) di dalam jendela dialog penuh agar Admin
 * atau pelanggan dapat melihat dan mengunduh kode QRIS dengan jelas.
 */

import { X } from 'lucide-react';
import { QrisCard } from './QrisCard';

interface QrisModalProps {
  isOpen: boolean;
  onClose: () => void;
  customImage?: string;
  merchantName?: string;
  adminPhone?: string;
  total?: number;
  orderId?: string;
}

export function QrisModal({
  isOpen,
  onClose,
  customImage,
  merchantName = 'UMMI BAROKAH SHOP',
  adminPhone = '081234567890',
  total,
  orderId,
}: QrisModalProps) {
  if (!isOpen) return null;

  return (
    <div
      className="overlay modal-overlay qris-modal-overlay"
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="modal qris-modal-box" role="dialog" aria-modal="true">
        {/* Header Modal */}
        <div className="modal-heading">
          <div>
            <p className="eyebrow">PEMBAYARAN NON-TUNAI RESMI</p>
            <h2>QRIS Toko Ummi Barokah</h2>
          </div>
          <button
            type="button"
            className="icon-button"
            onClick={onClose}
            aria-label="Tutup jendela QRIS"
          >
            <X size={20} />
          </button>
        </div>

        <p className="qris-modal-desc">
          Pindai kode QRIS di bawah ini menggunakan aplikasi m-Banking atau E-Wallet apa saja.
          Pembayaran terverifikasi aman dan praktis tanpa perlu uang tunai.
        </p>

        {/* Kartu QRIS Utama */}
        <QrisCard
          customImage={customImage}
          merchantName={merchantName}
          adminPhone={adminPhone}
          total={total}
          orderId={orderId}
        />
      </div>
    </div>
  );
}

export default QrisModal;

/**
 * ============================================================================
 * src/utils/qris.ts — Utilitas QRIS Standar ASPI/BI, Format Rupiah, & WA
 * ============================================================================
 * Berisi fungsi pembuat payload EMVCo QRIS beserta checksum CRC-16, konversi
 * ke gambar QR, generator kartu PNG siap unduh, formatter mata uang Rupiah,
 * serta pembentuk tautan konfirmasi manual ke WhatsApp Admin.
 */

import QRCode from 'qrcode';

// ============================================================================
// 1. Formatter Mata Uang Rupiah (IDR)
// ============================================================================

export function formatRupiah(amount: number): string {
  return new Intl.NumberFormat('id-ID', {
    style: 'currency',
    currency: 'IDR',
    maximumFractionDigits: 0,
  }).format(amount);
}

// ============================================================================
// 2. Perhitungan Checksum CRC-16 & Pembentukan Payload EMVCo QRIS
// ============================================================================

export function calculateCrc16(payload: string): string {
  let crc = 0xffff;
  for (let i = 0; i < payload.length; i++) {
    crc ^= payload.charCodeAt(i) << 8;
    for (let j = 0; j < 8; j++) {
      if ((crc & 0x8000) !== 0) {
        crc = ((crc << 1) ^ 0x1021) & 0xffff;
      } else {
        crc = (crc << 1) & 0xffff;
      }
    }
  }
  return crc.toString(16).toUpperCase().padStart(4, '0');
}

/**
 * Builds standard EMVCo QRIS payload string compliant with Bank Indonesia / ASPI specifications
 */
export function generateQrisPayload(options: {
  merchantName?: string;
  nmid?: string;
  amount?: number;
  orderId?: string;
  city?: string;
}): string {
  const {
    merchantName = 'UMMI BAROKAH SHOP',
    nmid = 'ID1020268899210',
    amount,
    orderId,
    city = 'INDONESIA',
  } = options;

  const pad = (tag: string, value: string) => tag + String(value.length).padStart(2, '0') + value;

  let payload = '000201'; // Payload Format Indicator
  payload += amount ? '010212' : '010211'; // 12 = Dynamic (with amount), 11 = Static

  // Merchant Account Information (Tag 26 - ASPI / National QRIS)
  const mai = pad('00', 'ID.CO.QRIS.WWW') + pad('01', nmid) + pad('02', '00000001');
  payload += pad('26', mai);

  payload += pad('52', '5411'); // Merchant Category Code (Grocery Stores / Supermarkets)
  payload += pad('53', '360'); // Transaction Currency: 360 = IDR

  if (amount && amount > 0) {
    payload += pad('54', String(Math.round(amount)));
  }

  payload += pad('58', 'ID'); // Country Code
  payload += pad('59', merchantName.slice(0, 25)); // Merchant Name
  payload += pad('60', city.slice(0, 15)); // Merchant City

  if (orderId) {
    const additionalData = pad('01', orderId.slice(0, 25));
    payload += pad('62', additionalData);
  }

  payload += '6304';
  const checksum = calculateCrc16(payload);
  return payload + checksum;
}

// ============================================================================
// 3. Generator Gambar QR & Kartu QRIS Siap Unduh (Canvas PNG)
// ============================================================================

export async function generateQrisDataUrl(payload: string): Promise<string> {
  return QRCode.toDataURL(payload, {
    width: 480,
    margin: 1,
    color: {
      dark: '#0e1c14',
      light: '#ffffff',
    },
    errorCorrectionLevel: 'M',
  });
}

/**
 * Creates a downloadable composite QRIS card canvas image (ready to scan from phone gallery or print)
 */
export async function downloadQrisImage(options: {
  qrDataUrl: string;
  merchantName: string;
  nmid: string;
  amount?: number;
  orderId?: string;
}): Promise<void> {
  const { qrDataUrl, merchantName, nmid, amount, orderId } = options;

  const canvas = document.createElement('canvas');
  const width = 640;
  const height = amount ? 860 : 760;
  canvas.width = width;
  canvas.height = height;

  const ctx = canvas.getContext('2d');
  if (!ctx) return;

  // Background
  ctx.fillStyle = '#ffffff';
  ctx.fillRect(0, 0, width, height);

  // Red Header Banner
  ctx.fillStyle = '#cc1824';
  ctx.fillRect(0, 0, width, 100);

  // White "QRIS" Logo text in header
  ctx.fillStyle = '#ffffff';
  ctx.font = 'bold 36px "Plus Jakarta Sans", "Manrope", sans-serif';
  ctx.fillText('QRIS', 36, 62);

  ctx.font = '600 12px "Plus Jakarta Sans", sans-serif';
  ctx.fillText('PEMBAYARAN DIGITAL INDONESIA', 150, 48);
  ctx.font = '400 10px "Plus Jakarta Sans", sans-serif';
  ctx.fillText('STANDAR NASIONAL ASPI / BANK INDONESIA', 150, 66);

  // GPN Mark on right
  ctx.fillStyle = '#ffffff';
  ctx.font = 'bold 15px "Plus Jakarta Sans", sans-serif';
  ctx.fillText('GPN', width - 85, 58);

  // Merchant Details
  ctx.fillStyle = '#163124';
  ctx.font = 'bold 22px "Plus Jakarta Sans", sans-serif';
  ctx.textAlign = 'center';
  ctx.fillText(merchantName, width / 2, 142);

  ctx.fillStyle = '#5c6c62';
  ctx.font = '600 13px "Plus Jakarta Sans", monospace';
  ctx.fillText(`NMID: ${nmid}`, width / 2, 168);

  // Load and draw QR code
  const img = new Image();
  img.crossOrigin = 'anonymous';

  await new Promise<void>((resolve, reject) => {
    img.onload = () => resolve();
    img.onerror = reject;
    img.src = qrDataUrl;
  });

  const qrSize = 360;
  const qrX = (width - qrSize) / 2;
  const qrY = 195;

  // QR container border
  ctx.strokeStyle = '#e2e9e3';
  ctx.lineWidth = 2;
  ctx.strokeRect(qrX - 10, qrY - 10, qrSize + 20, qrSize + 20);

  ctx.drawImage(img, qrX, qrY, qrSize, qrSize);

  let currentY = qrY + qrSize + 30;

  // Optional Amount
  if (amount && amount > 0) {
    ctx.fillStyle = '#f3f7f4';
    ctx.fillRect(40, currentY, width - 80, 70);

    ctx.strokeStyle = '#cce3d2';
    ctx.lineWidth = 1;
    ctx.strokeRect(40, currentY, width - 80, 70);

    ctx.fillStyle = '#59695d';
    ctx.font = '600 12px "Plus Jakarta Sans", sans-serif';
    ctx.fillText('TOTAL YANG HARUS DIBAYAR:', width / 2, currentY + 26);

    const formattedAmount = formatRupiah(amount);

    ctx.fillStyle = '#0f4429';
    ctx.font = 'bold 24px "Plus Jakarta Sans", sans-serif';
    ctx.fillText(formattedAmount, width / 2, currentY + 54);

    currentY += 88;
  }

  // Footer Supported Channels
  ctx.fillStyle = '#7a887e';
  ctx.font = '600 11px "Plus Jakarta Sans", sans-serif';
  ctx.fillText(
    'BCA · MANDIRI · BRI · BNI · GOPAY · OVO · DANA · SHOPEEPAY · LINKAJA',
    width / 2,
    currentY + 12,
  );

  ctx.font = '400 10px "Plus Jakarta Sans", sans-serif';
  ctx.fillText(
    orderId
      ? `Pesanan: #${orderId} · Satu QRIS untuk semua aplikasi pembayaran digital`
      : 'Satu QRIS untuk semua aplikasi pembayaran digital',
    width / 2,
    currentY + 32,
  );

  // Trigger download
  const filename = orderId ? `QRIS-Umi-Barokah-${orderId}.png` : 'QRIS-Umi-Barokah.png';
  const downloadLink = document.createElement('a');
  downloadLink.download = filename;
  downloadLink.href = canvas.toDataURL('image/png', 0.95);
  downloadLink.click();
}

// ============================================================================
// 4. Pembentuk Tautan Chat Konfirmasi Manual WhatsApp
// ============================================================================

export function buildWhatsAppConfirmationUrl(options: {
  phone: string;
  orderId: string;
  customerName: string;
  total: number;
}): string {
  const { phone, orderId, customerName, total } = options;
  let cleanPhone = phone.replace(/\D/g, '');
  if (cleanPhone.startsWith('0')) {
    cleanPhone = '62' + cleanPhone.slice(1);
  } else if (!cleanPhone.startsWith('62')) {
    cleanPhone = '62' + cleanPhone;
  }

  const formattedTotal = formatRupiah(total);

  const message = `Halo Admin Ummi Barokah Shop,\n\nSaya sudah melakukan pembayaran QRIS untuk pesanan:\n- No. Pesanan: ${orderId}\n- Nama: ${customerName}\n- Total: ${formattedTotal}\n\nMohon dicek dan segera diproses ya. Terima kasih! 🙏`;

  return `https://wa.me/${cleanPhone}?text=${encodeURIComponent(message)}`;
}

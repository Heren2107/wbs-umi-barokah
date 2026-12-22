/**
 * ============================================================================
 * src/utils/image.ts — Utilitas Validasi & Kompresi Gambar di Browser
 * ============================================================================
 * Digunakan bersama oleh unggah QRIS toko, foto produk, bukti transfer QRIS,
 * dan foto bukti penerimaan pesanan agar batas 2 MB & kompresi JPEG seragam.
 */

export const MAX_IMAGE_BYTES = 2 * 1024 * 1024;

export interface CompressImageOptions {
  maxDimension?: number;
  quality?: number;
  label?: string;
}

/**
 * Memvalidasi file gambar (format & maksimal 2 MB), mengubah ukuran secara
 * proporsional lewat Canvas, dan mengembalikan data URL JPEG siap simpan.
 */
export async function compressImageFile(
  file: File,
  { maxDimension = 1200, quality = 0.85, label = 'gambar' }: CompressImageOptions = {},
): Promise<string> {
  if (!file.type.startsWith('image/')) {
    throw new Error(`Pilih file ${label} dengan format gambar (JPG/PNG).`);
  }
  if (file.size > MAX_IMAGE_BYTES) {
    throw new Error(`Ukuran ${label} maksimal 2 MB.`);
  }

  let bitmap: ImageBitmap | undefined;
  try {
    bitmap = await createImageBitmap(file);
    const scale = Math.min(1, maxDimension / Math.max(bitmap.width, bitmap.height));
    const canvas = document.createElement('canvas');
    canvas.width = Math.max(1, Math.round(bitmap.width * scale));
    canvas.height = Math.max(1, Math.round(bitmap.height * scale));
    const context = canvas.getContext('2d');
    if (!context) throw new Error('Canvas tidak tersedia pada browser ini.');
    context.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
    return canvas.toDataURL('image/jpeg', quality);
  } catch (error) {
    if (error instanceof Error && error.message.startsWith('Ukuran')) throw error;
    throw new Error(`File ${label} tidak dapat diproses. Coba gunakan JPG atau PNG.`);
  } finally {
    bitmap?.close();
  }
}

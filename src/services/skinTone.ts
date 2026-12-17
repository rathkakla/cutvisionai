/**
 * Undertone kulit: warna dasar di bawah permukaan kulit, bukan warna permukaan.
 * Dipakai untuk menilai apakah sebuah warna rambut menyatu dengan kulit.
 */
export type SkinUndertone = 'warm' | 'cool' | 'neutral';

export interface SkinToneResult {
  undertone: SkinUndertone;
  /** 0-1; makin rendah, makin dekat ke batas antar-undertone. */
  confidence: number;
}

/**
 * Versi native belum bisa membaca piksel foto: tidak ada kanvas di React
 * Native, dan `expo-image-manipulator` hanya mengubah ukuran, bukan membaca
 * nilai warna. Fitur ini karena itu hanya berjalan di web; layar tetap bisa
 * dipakai tanpa label kecocokan warna.
 */
export async function detectSkinUndertone(_photoUri: string): Promise<SkinToneResult | null> {
  return null;
}

export function getUndertoneLabel(undertone: SkinUndertone): string {
  if (undertone === 'warm') {
    return 'hangat';
  }
  if (undertone === 'cool') {
    return 'dingin';
  }
  return 'netral';
}

/** Tidak ada cache di native; disediakan supaya pemanggil tidak perlu bercabang. */
export function clearSkinToneCache(): void {}

export interface InpaintInputs {
  /** Foto tanpa prefix data URI. */
  image: string;
  /** Mask putih di area rambut, hitam di area lain. */
  mask: string;
  width: number;
  height: number;
}

/**
 * Versi native. Pembuatan mask memakai MediaPipe dan kanvas browser, yang belum
 * tersedia di React Native, jadi simulasi AI gratis hanya berjalan di web.
 */
export async function createInpaintInputs(_photoBase64: string): Promise<InpaintInputs> {
  throw new Error('Simulasi AI gratis butuh versi web. Buka CutVision di browser untuk mencobanya.');
}

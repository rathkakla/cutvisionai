import type { HairDetectionResult, HairPhotoInput } from './types';

/**
 * Stub platform native.
 *
 * ImageSegmenter butuh runtime WASM + WebGL yang tidak tersedia di React Native,
 * jadi versi native tidak menebak apa pun. Pemanggil menampilkan pesan bahwa
 * deteksi hanya jalan di web, dan pengguna memilih tipe rambut secara manual.
 */
export async function detectHairType(_photo: HairPhotoInput): Promise<HairDetectionResult> {
  throw new Error('Deteksi rambut otomatis hanya tersedia di versi web.');
}

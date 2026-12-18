import { Platform } from 'react-native';

import { generateCloudflareTryOn, isCloudflareConfigured } from './cloudflareService';
import { generateGeminiTryOn } from './geminiImageService';
import { generateHordeTryOn, type HordeProgress } from './hordeService';
import { generateMockTryOn, generatePollinationsTryOn } from './pollinationsService';
import type { TryOnAspectRatio } from './tryOnPrompt';
import { TryOnError, type TryOnErrorCode } from './tryOnTypes';

export type { TryOnErrorCode };
export type { HordeProgress };
export { TryOnError };
export { pickTryOnAspectRatio, type TryOnAspectRatio } from './tryOnPrompt';

export type TryOnMode = 'mock' | 'cloudflare' | 'pollinations' | 'gemini' | 'horde';

export interface GenerateTryOnOptions {
  /** Membatalkan request saat pengguna menghapus sesi. */
  signal?: AbortSignal;
  aspectRatio?: TryOnAspectRatio;
  /** Nama warna bahasa Inggris; `null`/kosong berarti warna rambut asli. */
  hairColor?: string | null;
  /** Hanya dipakai mode `horde`: posisi antrean dan perkiraan tunggu. */
  onProgress?: (progress: HordeProgress) => void;
}

/**
 * Menentukan backend try-on.
 *
 * `cloudflare`   = Cloudflare Workers AI, gratis 10.000 neuron/hari, render detik.
 * `horde`        = AI Horde inpainting di GPU relawan, gratis tetapi mengantre.
 * `mock`         = endpoint tiruan lokal (`npm run mock:ai`), gratis.
 * `pollinations` = Pollinations image edit (butuh saldo pollen).
 * `gemini`       = Gemini image generation (butuh billing aktif).
 *
 * Kalau `EXPO_PUBLIC_TRYON_MODE` tidak diisi, urutan otomatisnya yang paling
 * murah dulu: Cloudflare, lalu Pollinations, Gemini, dan terakhir AI Horde.
 * AI Horde sengaja ditaruh paling akhir karena jaringannya tinggal satu worker
 * inpainting, jadi antreannya bisa tidak selesai.
 *
 * `horde` butuh MediaPipe dan kanvas browser untuk membuat mask rambut, jadi di
 * native mode itu dilewati. Tanpa ini, aplikasi mobile akan menampilkan pesan
 * "butuh versi web" padahal mode lain tersedia.
 */
export function getTryOnMode(): TryOnMode {
  const explicit = process.env.EXPO_PUBLIC_TRYON_MODE?.trim().toLowerCase();
  const hordeAvailable = isHordeAvailable();

  if (explicit === 'mock' || explicit === 'pollinations' || explicit === 'gemini') {
    return explicit;
  }
  if (explicit === 'cloudflare' || (explicit === 'horde' && hordeAvailable)) {
    return explicit;
  }

  if (isCloudflareConfigured()) {
    return 'cloudflare';
  }
  if (process.env.EXPO_PUBLIC_POLLINATIONS_API_KEY?.trim()) {
    return 'pollinations';
  }
  if (process.env.EXPO_PUBLIC_GEMINI_API_KEY?.trim()) {
    return 'gemini';
  }

  return hordeAvailable ? 'horde' : 'mock';
}

/** Mask inpainting dibuat dengan MediaPipe + kanvas, yang hanya ada di web. */
function isHordeAvailable(): boolean {
  return Platform.OS === 'web';
}

/** Dipakai UI untuk memberi label jujur saat hasilnya cuma contoh render. */
export function isTryOnMock(): boolean {
  return getTryOnMode() === 'mock';
}

/** Mode gratis yang antre di GPU relawan, bukan render berbayar. */
export function isTryOnHorde(): boolean {
  return getTryOnMode() === 'horde';
}

/** Mode gratis dengan kuota harian; render selesai dalam hitungan detik. */
export function isTryOnCloudflare(): boolean {
  return getTryOnMode() === 'cloudflare';
}

/**
 * Titik masuk tunggal Virtual Try-On. Backend dipilih lewat `EXPO_PUBLIC_TRYON_MODE`
 * sehingga mengganti penyedia tidak perlu mengubah layar hasil.
 */
export async function generateVirtualTryOn(
  base64FotoWajah: string,
  namaGaya: string,
  promptVisual: string,
  options: GenerateTryOnOptions = {},
): Promise<string> {
  switch (getTryOnMode()) {
    case 'cloudflare':
      return generateCloudflareTryOn(base64FotoWajah, namaGaya, promptVisual, options);
    case 'horde':
      return generateHordeTryOn(base64FotoWajah, namaGaya, promptVisual, {
        signal: options.signal,
        hairColor: options.hairColor,
        onProgress: options.onProgress,
      });
    case 'pollinations':
      return generatePollinationsTryOn(base64FotoWajah, namaGaya, promptVisual, options);
    case 'gemini':
      return generateGeminiTryOn(base64FotoWajah, namaGaya, promptVisual, options);
    default:
      return generateMockTryOn(base64FotoWajah, namaGaya, promptVisual, options);
  }
}

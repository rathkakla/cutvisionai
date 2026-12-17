import type { ImageSegmenter } from '@mediapipe/tasks-vision';

import {
  assertWebGlSupport,
  loadVisionModule,
  resolveVisionFileset,
  silenceMediaPipeLogs,
  withTimeout,
} from '../mediapipe/vision-runtime.web';
import { categoryIndex } from './labels';

/**
 * Segmenter rambut mode VIDEO, dipakai filter live.
 *
 * Hasilnya dipakai langsung sebagai alpha untuk mewarnai rambut asli, bukan
 * lagi untuk menempatkan mesh 3D. Karena itu yang diambil mask keyakinan
 * (confidence), bukan mask kategori: tepinya jadi lembut dan tidak memotong
 * sebagai garis keras di sekitar helai.
 *
 * Instance terpisah dari `hair.web.ts` karena `runningMode` terikat saat model
 * dibuat dan tidak bisa diganti di tengah jalan.
 */
const MODEL_URL = '/models/selfie_multiclass_256x256.tflite';
const INIT_TIMEOUT_MS = 60_000;

let segmenterPromise: Promise<ImageSegmenter> | null = null;

async function createSegmenter(): Promise<ImageSegmenter> {
  assertWebGlSupport();
  silenceMediaPipeLogs();

  const [vision, fileset] = await Promise.all([loadVisionModule(), resolveVisionFileset()]);

  let lastError: unknown = null;

  for (const delegate of ['GPU', 'CPU'] as const) {
    try {
      return await withTimeout(
        vision.ImageSegmenter.createFromOptions(fileset, {
          baseOptions: { modelAssetPath: MODEL_URL, delegate },
          runningMode: 'VIDEO',
          outputCategoryMask: false,
          outputConfidenceMasks: true,
        }),
        INIT_TIMEOUT_MS,
        'Waktu habis saat menyiapkan pembaca rambut.',
      );
    } catch (error) {
      lastError = error;
    }
  }

  throw new Error(
    lastError instanceof Error
      ? `Pembaca rambut gagal dimuat: ${lastError.message}`
      : 'Pembaca rambut gagal dimuat.',
  );
}

export function getHairVideoSegmenter(): Promise<ImageSegmenter> {
  if (!segmenterPromise) {
    segmenterPromise = createSegmenter().catch((error) => {
      segmenterPromise = null;
      throw error;
    });
  }
  return segmenterPromise;
}

/** Keyakinan rambut per piksel, 0-255, baris demi baris dari kiri atas. */
export interface HairMask {
  alpha: Uint8Array;
  width: number;
  height: number;
}

export interface HairFrame {
  mask: HairMask;
  /** Porsi frame yang terbaca sebagai rambut, dipakai untuk menolak mask ngawur. */
  coverage: number;
}

/**
 * Mask yang menutupi hampir seluruh frame berarti model salah baca, misalnya
 * kamera gelap atau wajah terlalu dekat. Mewarnai seluruh layar lebih buruk
 * daripada tidak mewarnai sama sekali.
 */
const MAX_COVERAGE = 0.6;
/** Di bawah ini rambut terlalu kecil untuk diwarnai, misalnya karena wajah jauh. */
const MIN_COVERAGE = 0.004;
/** Ambang keras untuk menghitung porsi rambut. */
const COVERAGE_THRESHOLD = 0.5;

/**
 * Satu panggilan segmentasi mengembalikan mask dan porsinya sekaligus. Dua
 * panggilan terpisah dengan timestamp yang sama ditolak MediaPipe, jadi
 * keduanya harus dibaca dari hasil yang sama.
 */
export function detectHairFrame(
  segmenter: ImageSegmenter,
  video: HTMLVideoElement,
  timestampMs: number,
): HairFrame | null {
  const result = segmenter.segmentForVideo(video, timestampMs);

  try {
    const masks = result.confidenceMasks;
    if (!masks || masks.length === 0) {
      return null;
    }

    const hairIndex = categoryIndex(segmenter.getLabels(), 'hair', 1);
    const mask = masks[hairIndex] ?? masks[0];
    if (!mask) {
      return null;
    }

    const floats = mask.hasFloat32Array()
      ? mask.getAsFloat32Array()
      : fromBytes(mask.getAsUint8Array());

    let covered = 0;
    for (let i = 0; i < floats.length; i += 1) {
      if (floats[i] >= COVERAGE_THRESHOLD) {
        covered += 1;
      }
    }

    const coverage = covered / floats.length;
    if (coverage < MIN_COVERAGE || coverage > MAX_COVERAGE) {
      return null;
    }

    return {
      mask: resampleMask(floats, mask.width, mask.height),
      coverage,
    };
  } finally {
    result.close();
  }
}

/**
 * Sisi mask kerja. Model mengembalikan mask seukuran frame (640x480 di kamera
 * laptop), jadi mask diperkecil 2x supaya unggahan tekstur tetap ringan.
 *
 * Yang dipakai rata-rata kotak, bukan nilai minimum. Min-filter pernah dipakai
 * untuk membuang kulit di hairline pada mask kategori, tapi pada mask keyakinan
 * ia justru menggerus rambut: pita rambut hanya sekitar 25 piksel tebal di
 * frame 640, dan jendela 15x15 piksel bisa menghabisinya. Akibatnya warna hanya
 * tersisa di puncak kepala, lebih kecil dari rambut aslinya.
 */
const WORK_SIDE = 320;

/** Penyangga mask kerja; dipakai ulang supaya tiap frame tidak mengalokasi. */
let workMask: Uint8Array | null = null;

/**
 * Perkecil mask ke `WORK_SIDE` dengan rata-rata kotak.
 *
 * Rata-rata dipilih karena mempertahankan keyakinan: tepi rambut yang setengah
 * yakin tetap setengah yakin, lalu ambang lembut di shader yang menentukan
 * seberapa tebal warnanya. Tidak ada pengikisan.
 */
function resampleMask(floats: Float32Array, width: number, height: number): HairMask {
  const scale = Math.max(1, Math.ceil(Math.max(width, height) / WORK_SIDE));
  const outWidth = Math.max(1, Math.floor(width / scale));
  const outHeight = Math.max(1, Math.floor(height / scale));
  const size = outWidth * outHeight;

  if (!workMask || workMask.length !== size) {
    workMask = new Uint8Array(size);
  }

  for (let oy = 0; oy < outHeight; oy += 1) {
    const yStart = oy * scale;
    const yEnd = Math.min(height, yStart + scale);
    for (let ox = 0; ox < outWidth; ox += 1) {
      const xStart = ox * scale;
      const xEnd = Math.min(width, xStart + scale);
      let sum = 0;
      let count = 0;

      for (let y = yStart; y < yEnd; y += 1) {
        const row = y * width;
        for (let x = xStart; x < xEnd; x += 1) {
          sum += floats[row + x];
          count += 1;
        }
      }

      workMask[oy * outWidth + ox] = Math.round((sum / count) * 255);
    }
  }

  return { alpha: workMask, width: outWidth, height: outHeight };
}

function fromBytes(bytes: Uint8Array): Float32Array {
  const floats = new Float32Array(bytes.length);
  for (let i = 0; i < bytes.length; i += 1) {
    floats[i] = bytes[i] / 255;
  }
  return floats;
}

/** Kanvas kecil untuk mengukur terang rambut; dipakai ulang tiap sampel. */
let statsCanvas: HTMLCanvasElement | null = null;

/**
 * Rata-rata terang rambut di dalam mask, 0-1.
 *
 * Warna cat dihitung relatif terhadap angka ini: tanpa acuan, rambut hitam yang
 * dicat pirang tetap gelap karena pikselnya memang gelap. Dengan acuan ini
 * tekstur dan kilau tetap terbawa, tapi tingkat terangnya pindah ke warna
 * pilihan.
 */
export function sampleHairLuminance(video: HTMLVideoElement, mask: HairMask): number | null {
  if (!video.videoWidth || !video.videoHeight) {
    return null;
  }

  if (!statsCanvas) {
    statsCanvas = document.createElement('canvas');
  }

  const size = 48;
  statsCanvas.width = size;
  statsCanvas.height = size;
  const context = statsCanvas.getContext('2d', { willReadFrequently: true });
  if (!context) {
    return null;
  }

  context.drawImage(video, 0, 0, size, size);

  let pixels: Uint8ClampedArray;
  try {
    pixels = context.getImageData(0, 0, size, size).data;
  } catch {
    return null;
  }

  let total = 0;
  let weight = 0;

  for (let y = 0; y < size; y += 1) {
    const maskY = Math.min(mask.height - 1, Math.floor((y / size) * mask.height));
    const row = maskY * mask.width;

    for (let x = 0; x < size; x += 1) {
      const maskX = Math.min(mask.width - 1, Math.floor((x / size) * mask.width));
      const confidence = mask.alpha[row + maskX] / 255;
      if (confidence < 0.5) {
        continue;
      }

      const index = (y * size + x) * 4;
      const luminance =
        0.299 * pixels[index] + 0.587 * pixels[index + 1] + 0.114 * pixels[index + 2];
      total += luminance * confidence;
      weight += confidence;
    }
  }

  if (weight === 0) {
    return null;
  }

  return total / weight / 255;
}

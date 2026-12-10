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
 * Piksel mask dikikis satu lapis. Model sering menilai kulit di hairline dan
 * alis sebagai rambut dengan keyakinan sedang; tanpa pengikisan, warna bocor ke
 * dahi dan terlihat seperti topi.
 */
const ERODE_RADIUS = 2;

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
      mask: shrinkMask(floats, mask.width, mask.height),
      coverage,
    };
  } finally {
    result.close();
  }
}

/** Mask diperkecil 4x sebelum dikirim ke GPU; warna tetap halus karena tekstur bilinear. */
const DOWNSCALE = 4;

/** Penyangga mask kecil; dipakai ulang supaya tiap frame tidak mengalokasi. */
let smallMask: Uint8Array | null = null;

/**
 * Perkecil lalu kikis mask.
 *
 * MediaPipe mengembalikan mask selebar video (1280x720 di kamera laptop). Kalau
 * ukuran itu diunggah apa adanya, tiap frame memindahkan hampir 1 MB ke GPU
 * hanya untuk lapisan warna. Diperkecil 4x hasilnya 320x180, cukup untuk tepi
 * yang lembut, dan pengikisan di skala itu membuang sekitar 4 piksel di tepi
 * asli tempat kulit biasanya ikut terbaca sebagai rambut.
 */
function shrinkMask(floats: Float32Array, width: number, height: number): HairMask {
  const outWidth = Math.max(1, Math.floor(width / DOWNSCALE));
  const outHeight = Math.max(1, Math.floor(height / DOWNSCALE));
  const size = outWidth * outHeight;

  if (!smallMask || smallMask.length !== size) {
    smallMask = new Uint8Array(size);
  }

  for (let oy = 0; oy < outHeight; oy += 1) {
    const yStart = oy * DOWNSCALE;
    const yEnd = Math.min(height, yStart + DOWNSCALE);
    for (let ox = 0; ox < outWidth; ox += 1) {
      const xStart = ox * DOWNSCALE;
      const xEnd = Math.min(width, xStart + DOWNSCALE);
      let sum = 0;
      let count = 0;

      for (let y = yStart; y < yEnd; y += 1) {
        const row = y * width;
        for (let x = xStart; x < xEnd; x += 1) {
          sum += floats[row + x];
          count += 1;
        }
      }

      smallMask[oy * outWidth + ox] = Math.round((sum / count) * 255);
    }
  }

  return {
    alpha: erode(smallMask, outWidth, outHeight, ERODE_RADIUS),
    width: outWidth,
    height: outHeight,
  };
}

/** Penyangga hasil pengikisan; dipakai ulang tiap frame supaya tidak ada alokasi. */
let erodeOut: Uint8Array | null = null;
/** Penyangga tahap horizontal. */
let erodeScratch: Uint8Array | null = null;

/**
 * Pengikisan (minimum filter) terpisah horizontal lalu vertikal.
 *
 * Minimum, bukan blur: blur hanya membuat tepi kabur, sedangkan piksel kulit
 * yang ikut terbaca tetap ikut terwarnai. Minimum membuang tepi luar mask,
 * jadi hanya bagian rambut yang benar-benar yakin yang tersisa.
 */
function erode(alpha: Uint8Array, width: number, height: number, radius: number): Uint8Array {
  if (radius <= 0) {
    return alpha;
  }

  const size = width * height;
  if (!erodeOut || erodeOut.length !== size) {
    erodeOut = new Uint8Array(size);
  }
  if (!erodeScratch || erodeScratch.length !== size) {
    erodeScratch = new Uint8Array(size);
  }
  const out = erodeOut;
  const scratch = erodeScratch;

  for (let y = 0; y < height; y += 1) {
    const row = y * width;
    for (let x = 0; x < width; x += 1) {
      const from = x - radius < 0 ? 0 : x - radius;
      const to = x + radius >= width ? width - 1 : x + radius;
      let min = 255;
      for (let sx = from; sx <= to; sx += 1) {
        const value = alpha[row + sx];
        if (value < min) {
          min = value;
        }
      }
      scratch[row + x] = min;
    }
  }

  for (let x = 0; x < width; x += 1) {
    for (let y = 0; y < height; y += 1) {
      const from = y - radius < 0 ? 0 : y - radius;
      const to = y + radius >= height ? height - 1 : y + radius;
      let min = 255;
      for (let sy = from; sy <= to; sy += 1) {
        const value = scratch[sy * width + x];
        if (value < min) {
          min = value;
        }
      }
      out[y * width + x] = min;
    }
  }

  return out;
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

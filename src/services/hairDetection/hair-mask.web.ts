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
 * Menyiapkan bahan inpainting: foto dan mask area rambut, keduanya siap dikirim
 * ke AI Horde.
 *
 * Mask dibuat dari segmenter yang sama dengan analisis, tetapi instance terpisah
 * karena yang dibutuhkan di sini keyakinan per piksel (bukan kategori). Tepi
 * mask sengaja dilebihkan sedikit: model inpainting perlu ruang untuk membentuk
 * siluet rambut baru, dan sisa area di luar mask tidak pernah disentuh sehingga
 * wajah, pakaian, serta latar tetap utuh.
 */

const MODEL_URL = '/models/selfie_multiclass_256x256.tflite';
const INIT_TIMEOUT_MS = 60_000;
const SEGMENT_TIMEOUT_MS = 25_000;

/**
 * Batas sisi terpanjang. Di atas 576 px, AI Horde menolak request tanpa akun
 * karena butuh kudos di muka.
 */
const MAX_SIDE = 576;
/** Dimensi harus kelipatan 64, aturan validasi AI Horde. */
const SIZE_STEP = 64;
/** Keyakinan minimum sebuah piksel dianggap rambut. */
const HAIR_THRESHOLD = 0.35;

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
          baseOptions: {
            modelAssetPath: MODEL_URL,
            delegate,
          },
          runningMode: 'IMAGE',
          outputCategoryMask: false,
          outputConfidenceMasks: true,
        }),
        INIT_TIMEOUT_MS,
        'Waktu habis saat menyiapkan model mask rambut.',
      );
    } catch (error) {
      lastError = error;
    }
  }

  throw new Error(
    lastError instanceof Error
      ? `Model mask rambut gagal dimuat: ${lastError.message}`
      : 'Model mask rambut gagal dimuat.',
  );
}

function getSegmenter(): Promise<ImageSegmenter> {
  if (!segmenterPromise) {
    segmenterPromise = createSegmenter().catch((error) => {
      segmenterPromise = null;
      throw error;
    });
  }
  return segmenterPromise;
}

export interface InpaintInputs {
  /** Foto JPEG/WebP tanpa prefix data URI. */
  image: string;
  /** Mask putih di area rambut, hitam di area lain, ukuran sama dengan foto. */
  mask: string;
  width: number;
  height: number;
}

function loadImage(uri: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const image = new Image();
    image.decoding = 'async';
    image.onload = () => resolve(image);
    image.onerror = () => reject(new Error('Foto tidak bisa dibaca untuk membuat mask.'));
    image.src = uri;
  });
}

/** Ukuran kirim: muat di 576 px dan tiap sisi kelipatan 64. */
function fitSize(width: number, height: number): { width: number; height: number } {
  const scale = Math.min(1, MAX_SIDE / Math.max(width, height));
  const snap = (value: number) =>
    Math.min(MAX_SIDE, Math.max(SIZE_STEP, Math.round((value * scale) / SIZE_STEP) * SIZE_STEP));

  return { width: snap(width), height: snap(height) };
}

function toBase64(canvas: HTMLCanvasElement, quality: number): string {
  const url = canvas.toDataURL('image/webp', quality);
  const comma = url.indexOf(',');
  return comma >= 0 ? url.slice(comma + 1) : url;
}

/** Pelebaran (maximum filter) terpisah horizontal lalu vertikal. */
function dilate(source: Uint8Array, width: number, height: number, radius: number): Uint8Array {
  if (radius <= 0) {
    return source;
  }

  const horizontal = new Uint8Array(source.length);
  for (let y = 0; y < height; y += 1) {
    const row = y * width;
    for (let x = 0; x < width; x += 1) {
      const from = x - radius < 0 ? 0 : x - radius;
      const to = x + radius >= width ? width - 1 : x + radius;
      let max = 0;
      for (let sx = from; sx <= to; sx += 1) {
        if (source[row + sx] > max) {
          max = source[row + sx];
        }
      }
      horizontal[row + x] = max;
    }
  }

  const out = new Uint8Array(source.length);
  for (let x = 0; x < width; x += 1) {
    for (let y = 0; y < height; y += 1) {
      const from = y - radius < 0 ? 0 : y - radius;
      const to = y + radius >= height ? height - 1 : y + radius;
      let max = 0;
      for (let sy = from; sy <= to; sy += 1) {
        const value = horizontal[sy * width + x];
        if (value > max) {
          max = value;
        }
      }
      out[y * width + x] = max;
    }
  }

  return out;
}

export async function createInpaintInputs(photoBase64: string): Promise<InpaintInputs> {
  const image = await loadImage(`data:image/jpeg;base64,${photoBase64}`);
  const { width, height } = fitSize(image.naturalWidth, image.naturalHeight);

  const photoCanvas = document.createElement('canvas');
  photoCanvas.width = width;
  photoCanvas.height = height;
  const photoContext = photoCanvas.getContext('2d');
  if (!photoContext) {
    throw new Error('Kanvas foto tidak tersedia di browser ini.');
  }
  photoContext.drawImage(image, 0, 0, width, height);

  const segmenter = await getSegmenter();
  const result = await withTimeout(
    Promise.resolve(segmenter.segment(photoCanvas)),
    SEGMENT_TIMEOUT_MS,
    'Waktu habis saat membaca siluet rambut.',
  );

  try {
    const masks = result.confidenceMasks;
    if (!masks || masks.length === 0) {
      throw new Error('Model tidak mengembalikan mask rambut.');
    }

    const hairIndex = categoryIndex(segmenter.getLabels(), 'hair', 1);
    const mask = masks[hairIndex] ?? masks[0];
    if (!mask) {
      throw new Error('Model tidak mengembalikan mask rambut.');
    }

    const floats = mask.hasFloat32Array()
      ? mask.getAsFloat32Array()
      : (() => {
          const bytes = mask.getAsUint8Array();
          const converted = new Float32Array(bytes.length);
          for (let i = 0; i < bytes.length; i += 1) {
            converted[i] = bytes[i] / 255;
          }
          return converted;
        })();

    const binary = new Uint8Array(floats.length);
    let hairPixels = 0;
    for (let i = 0; i < floats.length; i += 1) {
      if (floats[i] >= HAIR_THRESHOLD) {
        binary[i] = 255;
        hairPixels += 1;
      }
    }

    if (hairPixels === 0) {
      throw new Error('Rambut tidak terbaca di foto ini, jadi area yang digambar ulang tidak bisa ditentukan.');
    }

    // Dilebihkan sekitar 2% sisi terpanjang supaya siluet baru punya ruang.
    const radius = Math.max(2, Math.round((Math.max(mask.width, mask.height) * 0.02)));
    const grown = dilate(binary, mask.width, mask.height, radius);

    const maskCanvas = document.createElement('canvas');
    maskCanvas.width = mask.width;
    maskCanvas.height = mask.height;
    const maskContext = maskCanvas.getContext('2d');
    if (!maskContext) {
      throw new Error('Kanvas mask tidak tersedia di browser ini.');
    }

    const imageData = maskContext.createImageData(mask.width, mask.height);
    for (let i = 0; i < grown.length; i += 1) {
      const offset = i * 4;
      imageData.data[offset] = 255;
      imageData.data[offset + 1] = 255;
      imageData.data[offset + 2] = 255;
      imageData.data[offset + 3] = grown[i];
    }
    maskContext.putImageData(imageData, 0, 0);

    // Diperbesar ke ukuran foto dengan penghalusan: tepi mask jadi lembut,
    // sehingga hasil tempelan tidak terlihat seperti potongan gunting.
    const outputCanvas = document.createElement('canvas');
    outputCanvas.width = width;
    outputCanvas.height = height;
    const outputContext = outputCanvas.getContext('2d');
    if (!outputContext) {
      throw new Error('Kanvas mask tidak tersedia di browser ini.');
    }
    outputContext.fillStyle = '#000';
    outputContext.fillRect(0, 0, width, height);
    outputContext.imageSmoothingEnabled = true;
    outputContext.imageSmoothingQuality = 'high';
    outputContext.drawImage(maskCanvas, 0, 0, width, height);

    return {
      image: toBase64(photoCanvas, 0.9),
      mask: toBase64(outputCanvas, 0.92),
      width,
      height,
    };
  } finally {
    result.close();
  }
}

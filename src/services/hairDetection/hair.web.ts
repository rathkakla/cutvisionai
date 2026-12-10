import type { ImageSegmenter } from '@mediapipe/tasks-vision';

import {
  assertWebGlSupport,
  loadVisionModule,
  resolveVisionFileset,
  silenceMediaPipeLogs,
  withTimeout,
} from '../mediapipe/vision-runtime.web';
import { categoryIndex } from './labels';
import { classifyHairMask } from './classify';
import type { HairDetectionResult, HairPhotoInput } from './types';

/**
 * Segmentasi rambut berjalan sepenuhnya di perangkat. Foto hanya dibaca ke dalam
 * <img> dan kanvas lokal, tidak pernah dikirim ke server mana pun.
 *
 * Model 15,6 MB diunduh sekali per sesi browser; setelah itu tersimpan di cache HTTP.
 */
const MODEL_URL = '/models/selfie_multiclass_256x256.tflite';
const INIT_TIMEOUT_MS = 60_000;
const DETECT_TIMEOUT_MS = 25_000;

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
          outputCategoryMask: true,
          outputConfidenceMasks: false,
        }),
        INIT_TIMEOUT_MS,
        'Waktu habis saat menyiapkan model deteksi rambut.',
      );
    } catch (error) {
      lastError = error;
    }
  }

  throw new Error(
    lastError instanceof Error
      ? `Model deteksi rambut gagal dimuat: ${lastError.message}`
      : 'Model deteksi rambut gagal dimuat.',
  );
}

function getSegmenter(): Promise<ImageSegmenter> {
  if (!segmenterPromise) {
    segmenterPromise = createSegmenter().catch((error) => {
      // Promise gagal tidak disimpan supaya percobaan berikutnya bisa mengulang.
      segmenterPromise = null;
      throw error;
    });
  }
  return segmenterPromise;
}

function loadImage(uri: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const image = new Image();
    image.crossOrigin = 'anonymous';
    image.decoding = 'async';
    image.onload = () => resolve(image);
    image.onerror = () => reject(new Error('Foto tidak bisa dibaca untuk deteksi rambut.'));
    image.src = uri;
  });
}

export async function detectHairType(photo: HairPhotoInput): Promise<HairDetectionResult> {
  const segmenter = await getSegmenter();
  const image = await withTimeout(
    loadImage(photo.uri),
    DETECT_TIMEOUT_MS,
    'Waktu habis saat membaca foto.',
  );

  const result = await withTimeout(
    Promise.resolve(segmenter.segment(image)),
    DETECT_TIMEOUT_MS,
    'Waktu habis saat membaca siluet rambut.',
  );

  const mask = result.categoryMask;
  if (!mask) {
    result.close();
    throw new Error('Model tidak mengembalikan mask rambut.');
  }

  const labels = segmenter.getLabels();
  const hairCategory = categoryIndex(labels, 'hair', 1);

  try {
    return classifyHairMask(mask.getAsUint8Array(), mask.width, mask.height, hairCategory);
  } finally {
    result.close();
  }
}

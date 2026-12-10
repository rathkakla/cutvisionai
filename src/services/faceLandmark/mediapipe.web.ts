import type { FaceLandmarker, NormalizedLandmark } from '@mediapipe/tasks-vision';

import {
  INIT_TIMEOUT_MS,
  assertWebGlSupport,
  loadVisionModule,
  resolveVisionFileset,
  silenceMediaPipeLogs,
  withTimeout,
} from '../mediapipe/vision-runtime.web';
import { MAX_POSE_DEGREES } from './classify';
import { FaceCaptureError, type DetectedLandmarks, type FacePhotoInput, type HeadPose } from './types';

/**
 * Runtime MediaPipe hanya tersedia di web. WASM + WebGL tidak bisa dijalankan di
 * React Native/Expo Go, jadi platform native memakai `mediapipe.ts` (fallback).
 * Loader runtime-nya ada di `services/mediapipe/vision-runtime.web.ts` karena
 * segmenter rambut juga memakainya.
 */
const MODEL_URL = '/models/face_landmarker.task';
const DETECT_TIMEOUT_MS = 20_000;

let landmarkerPromise: Promise<FaceLandmarker> | null = null;

async function createLandmarker(): Promise<FaceLandmarker> {
  assertWebGlSupport();
  silenceMediaPipeLogs();

  const [vision, fileset] = await Promise.all([loadVisionModule(), resolveVisionFileset()]);

  let lastError: unknown = null;

  // GPU lebih cepat, tapi sebagian browser/GPU driver memblokir shader MediaPipe.
  for (const delegate of ['GPU', 'CPU'] as const) {
    try {
      return await withTimeout(
        vision.FaceLandmarker.createFromOptions(fileset, {
          baseOptions: {
            modelAssetPath: MODEL_URL,
            delegate,
          },
          runningMode: 'IMAGE',
          // 2 wajah supaya foto berdua bisa ditolak, bukan salah pilih wajah.
          numFaces: 2,
          minFaceDetectionConfidence: 0.5,
          minFacePresenceConfidence: 0.5,
          outputFaceBlendshapes: false,
          // Matriks ini dipakai untuk menghitung orientasi kepala (yaw/pitch/roll).
          outputFacialTransformationMatrixes: true,
        }),
        INIT_TIMEOUT_MS,
        'Waktu habis saat menyiapkan model face-landmark.',
      );
    } catch (error) {
      lastError = error;
    }
  }

  throw new Error(
    lastError instanceof Error
      ? `Model face-landmark gagal dimuat: ${lastError.message}`
      : 'Model face-landmark gagal dimuat.',
  );
}

function getLandmarker(): Promise<FaceLandmarker> {
  if (!landmarkerPromise) {
    landmarkerPromise = createLandmarker().catch((error) => {
      // Jangan simpan promise yang gagal, supaya percobaan berikutnya bisa mengulang.
      landmarkerPromise = null;
      throw error;
    });
  }
  return landmarkerPromise;
}

function loadImage(uri: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const image = new Image();
    image.crossOrigin = 'anonymous';
    image.decoding = 'async';
    image.onload = () => resolve(image);
    image.onerror = () => reject(new Error('Foto tidak bisa dibaca untuk deteksi wajah.'));
    image.src = uri;
  });
}

/* ------------------------------- Pose & QA ------------------------------- */

function faceWidth(landmarks: NormalizedLandmark[]): number {
  const right = landmarks[234];
  const left = landmarks[454];
  if (!right || !left) {
    return 0;
  }
  return Math.abs(left.x - right.x);
}

/** Roll dihitung dari garis mata — bebas konvensi matriks, jadi selalu konsisten. */
function eyeRollDegrees(landmarks: NormalizedLandmark[], width: number, height: number): number {
  const right = landmarks[33];
  const left = landmarks[263];
  if (!right || !left) {
    return 0;
  }
  const dx = (left.x - right.x) * width;
  const dy = (left.y - right.y) * height;
  return (Math.atan2(dy, dx) * 180) / Math.PI;
}

/**
 * Matriks 4x4 MediaPipe menyimpan rotasi kepala. Ambiguitas row/column-major antar
 * binding tidak jadi masalah besar di sini: ambang yaw (15°) dan pitch (18°) berdekatan,
 * sehingga tertukar pun hasil gating tetap masuk akal. Roll tidak diambil dari sini.
 */
function poseFromMatrix(data: number[] | undefined): Pick<HeadPose, 'yaw' | 'pitch'> | null {
  if (!data || data.length < 16) {
    return null;
  }

  const at = (row: number, col: number) => data[row * 4 + col] ?? 0;
  const clamp = (value: number) => Math.max(-1, Math.min(1, value));
  const toDegrees = (radians: number) => (radians * 180) / Math.PI;

  const pitch = Math.asin(clamp(-at(2, 1)));
  const yaw = Math.atan2(at(2, 0), at(2, 2));

  return {
    yaw: Number.isFinite(yaw) ? toDegrees(yaw) : 0,
    pitch: Number.isFinite(pitch) ? toDegrees(pitch) : 0,
  };
}

const MIN_IMAGE_SIDE = 320;

/**
 * Mendeteksi 478 landmark wajah dari URI foto (blob/data URL di web).
 *
 * Kesalahan yang disebabkan foto (tidak ada wajah, dua orang, kepala menoleh, foto
 * terlalu kecil) dilempar sebagai `FaceCaptureError` supaya pemanggil meminta foto
 * ulang — bukan diam-diam diganti estimasi rasio karangan.
 */
export async function detectFaceLandmarks(photo: FacePhotoInput): Promise<DetectedLandmarks> {
  const landmarker = await getLandmarker();
  const image = await withTimeout(
    loadImage(photo.uri),
    DETECT_TIMEOUT_MS,
    'Waktu habis saat membaca foto.',
  );

  const imageWidth = image.naturalWidth || image.width || photo.width;
  const imageHeight = image.naturalHeight || image.height || photo.height;

  if (Math.min(imageWidth, imageHeight) < MIN_IMAGE_SIDE) {
    throw new FaceCaptureError(
      'Resolusi foto terlalu kecil untuk diukur.',
      'too-small',
      'Gunakan foto yang lebih besar, minimal 320 piksel di sisi terpendek.',
    );
  }

  const result = await withTimeout(
    Promise.resolve(landmarker.detect(image)),
    DETECT_TIMEOUT_MS,
    'Waktu habis saat mendeteksi wajah.',
  );

  const faces = result.faceLandmarks ?? [];

  if (faces.length === 0 || !faces[0] || faces[0].length === 0) {
    throw new FaceCaptureError(
      'Tidak ada wajah yang terdeteksi di foto.',
      'no-face',
      'Pastikan wajah terlihat jelas, tidak tertutup rambut atau masker, dan pencahayaan cukup.',
    );
  }

  if (faces.length > 1) {
    const [primary, second] = faces;
    const primaryWidth = faceWidth(primary);
    const secondWidth = faceWidth(second);

    // Wajah kedua yang jauh lebih kecil biasanya deteksi palsu di latar belakang.
    if (primaryWidth > 0 && secondWidth >= primaryWidth * 0.45) {
      throw new FaceCaptureError(
        'Ada lebih dari satu wajah di foto.',
        'multi-face',
        'Gunakan foto yang hanya berisi wajahmu sendiri agar pengukuran tidak tertukar.',
      );
    }
  }

  const landmarks = faces[0];
  const roll = eyeRollDegrees(landmarks, imageWidth, imageHeight);
  const matrixPose = poseFromMatrix(result.facialTransformationMatrixes?.[0]?.data);

  const pose: HeadPose | undefined = matrixPose ? { ...matrixPose, roll } : undefined;

  if (pose) {
    const tooTilted = Math.abs(pose.roll) > MAX_POSE_DEGREES.roll;
    const tooTurned = Math.abs(pose.yaw) > MAX_POSE_DEGREES.yaw;
    const tooRaised = Math.abs(pose.pitch) > MAX_POSE_DEGREES.pitch;

    if (tooTilted || tooTurned || tooRaised) {
      throw new FaceCaptureError(
        'Posisi kepala belum tegak, jadi rasio wajah tidak bisa diukur dengan akurat.',
        'pose',
        'Hadap lurus ke kamera, dagu sejajar lantai, dan jangan memiringkan kepala.',
      );
    }
  }

  return {
    points: landmarks.map((point) => ({ x: point.x, y: point.y })),
    imageWidth,
    imageHeight,
    pose,
    faceCount: faces.length,
  };
}

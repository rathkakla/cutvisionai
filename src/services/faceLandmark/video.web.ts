import type { FaceLandmarker, NormalizedLandmark } from '@mediapipe/tasks-vision';

import {
  INIT_TIMEOUT_MS,
  assertWebGlSupport,
  loadVisionModule,
  resolveVisionFileset,
  silenceMediaPipeLogs,
  withTimeout,
} from '../mediapipe/vision-runtime.web';

/**
 * Pelacak wajah mode VIDEO untuk kamera live.
 *
 * Berbeda dari `mediapipe.web.ts` yang menganalisis satu foto, instance ini
 * memakai `runningMode: 'VIDEO'` sehingga MediaPipe bisa memakai hasil frame
 * sebelumnya untuk melacak lebih stabil dan lebih cepat.
 */
const MODEL_URL = '/models/face_landmarker.task';

let landmarkerPromise: Promise<FaceLandmarker> | null = null;

async function createLandmarker(): Promise<FaceLandmarker> {
  assertWebGlSupport();
  silenceMediaPipeLogs();

  const [vision, fileset] = await Promise.all([loadVisionModule(), resolveVisionFileset()]);

  let lastError: unknown = null;

  for (const delegate of ['GPU', 'CPU'] as const) {
    try {
      return await withTimeout(
        vision.FaceLandmarker.createFromOptions(fileset, {
          baseOptions: { modelAssetPath: MODEL_URL, delegate },
          runningMode: 'VIDEO',
          numFaces: 1,
          minFaceDetectionConfidence: 0.5,
          minFacePresenceConfidence: 0.5,
          minTrackingConfidence: 0.5,
          outputFaceBlendshapes: false,
          outputFacialTransformationMatrixes: false,
        }),
        INIT_TIMEOUT_MS,
        'Waktu habis saat menyiapkan pelacak wajah.',
      );
    } catch (error) {
      lastError = error;
    }
  }

  throw new Error(
    lastError instanceof Error
      ? `Pelacak wajah gagal dimuat: ${lastError.message}`
      : 'Pelacak wajah gagal dimuat.',
  );
}

export function getVideoLandmarker(): Promise<FaceLandmarker> {
  if (!landmarkerPromise) {
    landmarkerPromise = createLandmarker().catch((error) => {
      landmarkerPromise = null;
      throw error;
    });
  }
  return landmarkerPromise;
}

/**
 * Posisi kepala dalam koordinat video ternormalisasi (0-1, belum dicerminkan).
 * Pemanggil yang memetakan ke piksel layar, karena hanya di sana ukuran wadah
 * dan efek cermin kamera depan diketahui.
 */
export interface HeadPose {
  centerX: number;
  /** Setinggi telinga, bukan ubun-ubun. */
  centerY: number;
  /** Lebar telinga ke telinga, ternormalisasi terhadap lebar video. */
  width: number;
  /** Kemiringan kepala dalam radian, dihitung di ruang piksel video. */
  roll: number;
  /** -0.5 (menoleh ke satu sisi) sampai 0.5, dipakai untuk rotasi ringan. */
  yaw: number;
  /** Garis rambut di tengah dahi (landmark 10). */
  hairlineY: number;
  /** Dagu (landmark 152). */
  chinY: number;
  /** Garis mata, rata-rata sudut luar kedua mata (landmark 33 dan 263). */
  eyeY: number;
}

const SIDE_LEFT = 234;
const SIDE_RIGHT = 454;
const NOSE_TIP = 1;
const HAIRLINE = 10;
const CHIN = 152;
const EYE_OUTER_LEFT = 33;
const EYE_OUTER_RIGHT = 263;

export function detectHeadPose(
  landmarker: FaceLandmarker,
  video: HTMLVideoElement,
  timestampMs: number,
): HeadPose | null {
  const result = landmarker.detectForVideo(video, timestampMs);
  const points = result.faceLandmarks?.[0];

  if (!points || points.length === 0) {
    return null;
  }

  const left = points[SIDE_LEFT];
  const right = points[SIDE_RIGHT];
  const nose = points[NOSE_TIP];
  const hairline = points[HAIRLINE];
  const chin = points[CHIN];
  const eyeLeft = points[EYE_OUTER_LEFT];
  const eyeRight = points[EYE_OUTER_RIGHT];

  if (!left || !right || !nose || !hairline || !chin || !eyeLeft || !eyeRight) {
    return null;
  }

  const width = Math.abs(right.x - left.x);
  if (!Number.isFinite(width) || width < 0.02) {
    return null;
  }

  const videoWidth = video.videoWidth || 1;
  const videoHeight = video.videoHeight || 1;
  const dx = (right.x - left.x) * videoWidth;
  const dy = (right.y - left.y) * videoHeight;
  const roll = Math.atan2(dy, dx);

  const centerX = (left.x + right.x) / 2;
  const centerY = (left.y + right.y) / 2;
  const yaw = clamp((nose.x - centerX) / width, -0.5, 0.5);

  return {
    centerX,
    centerY,
    width,
    roll,
    yaw,
    hairlineY: hairline.y,
    chinY: chin.y,
    eyeY: (eyeLeft.y + eyeRight.y) / 2,
  };
}

function clamp(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value));
}

export type { NormalizedLandmark };

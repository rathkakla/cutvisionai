/**
 * Runtime MediaPipe dimuat dari CDN sebagai ES module, bukan lewat bundler: bundle
 * resmi berisi `import(t.toString())` yang ditolak Metro. Modul yang sama dipakai
 * face-landmark dan segmenter rambut, jadi loader ini sengaja dipisah.
 *
 * Nama file memakai akhiran `.web` dan diimpor eksplisit oleh modul web saja.
 */
export const VISION_VERSION = '1.2.3';
const VISION_SCRIPT_URL = `https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@${VISION_VERSION}/vision_bundle.mjs`;
const WASM_ROOT = `https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@${VISION_VERSION}/wasm`;
export const INIT_TIMEOUT_MS = 25_000;

export type VisionModule = typeof import('@mediapipe/tasks-vision');

export type VisionFileset = Awaited<
  ReturnType<VisionModule['FilesetResolver']['forVisionTasks']>
>;

declare global {
  interface Window {
    __cutVisionVision?: VisionModule;
  }
}

let visionPromise: Promise<VisionModule> | null = null;
let filesetPromise: Promise<VisionFileset> | null = null;

/**
 * MediaPipe/LiteRT mencetak log native (XNNPACK, gl_context, dsb.) lewat console.error.
 * Di dev, LogBox menampilkannya sebagai toast merah yang menutupi UI. Filter hanya
 * baris log milik MediaPipe, pesan lain tetap lewat.
 */
const MEDIAPIPE_LOG_PATTERNS = [
  /TensorFlow Lite/i,
  /XNNPACK/i,
  /_graph\.cc/i,
  /gl_context\.cc/i,
  /Graph successfully started/i,
  /^[IWE]\d{4} \d{2}:/,
];

let logsFiltered = false;

function isMediaPipeLog(value: unknown): boolean {
  return (
    typeof value === 'string' && MEDIAPIPE_LOG_PATTERNS.some((pattern) => pattern.test(value))
  );
}

export function silenceMediaPipeLogs(): void {
  if (logsFiltered || process.env.NODE_ENV === 'production') {
    return;
  }
  logsFiltered = true;

  (['log', 'warn', 'error'] as const).forEach((level) => {
    const original = console[level].bind(console);
    console[level] = (...args: unknown[]) => {
      if (isMediaPipeLog(args[0])) {
        return;
      }
      original(...args);
    };
  });
}

export function withTimeout<T>(promise: Promise<T>, ms: number, message: string): Promise<T> {
  return new Promise<T>((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error(message)), ms);
    promise.then(
      (value) => {
        clearTimeout(timer);
        resolve(value);
      },
      (error) => {
        clearTimeout(timer);
        reject(error);
      },
    );
  });
}

export function loadVisionModule(): Promise<VisionModule> {
  if (typeof window === 'undefined' || typeof document === 'undefined') {
    return Promise.reject(new Error('MediaPipe hanya bisa berjalan di browser.'));
  }

  if (window.__cutVisionVision) {
    return Promise.resolve(window.__cutVisionVision);
  }

  if (visionPromise) {
    return visionPromise;
  }

  visionPromise = new Promise<VisionModule>((resolve, reject) => {
    let settled = false;

    const cleanup = () => {
      clearTimeout(timer);
      clearInterval(poll);
      window.removeEventListener('cutvision:vision-ready', handleReady);
    };

    const finish = (error?: Error) => {
      if (settled) {
        return;
      }
      settled = true;
      cleanup();

      if (error) {
        document
          .querySelectorAll('script[data-cutvision-mediapipe]')
          .forEach((element) => element.remove());
        visionPromise = null;
        reject(error);
        return;
      }

      const module = window.__cutVisionVision;
      if (!module) {
        visionPromise = null;
        reject(new Error('Runtime MediaPipe tidak tersedia di halaman ini.'));
        return;
      }
      resolve(module);
    };

    const handleReady = () => finish();
    const timer = setTimeout(
      () => finish(new Error('Runtime MediaPipe tidak selesai dimuat.')),
      INIT_TIMEOUT_MS,
    );
    const poll = setInterval(() => {
      if (window.__cutVisionVision) {
        finish();
      }
    }, 150);

    window.addEventListener('cutvision:vision-ready', handleReady);

    if (!document.querySelector('script[data-cutvision-mediapipe]')) {
      const script = document.createElement('script');
      script.type = 'module';
      script.dataset.cutvisionMediapipe = 'true';
      script.textContent = [
        `import * as vision from ${JSON.stringify(VISION_SCRIPT_URL)};`,
        'window.__cutVisionVision = vision;',
        "window.dispatchEvent(new Event('cutvision:vision-ready'));",
      ].join('\n');
      document.head.appendChild(script);
    }
  });

  return visionPromise;
}

/** FilesetResolver cukup dibuat sekali per halaman; model berbeda memakai fileset yang sama. */
export function resolveVisionFileset(): Promise<VisionFileset> {
  if (!filesetPromise) {
    filesetPromise = loadVisionModule()
      .then((vision) =>
        withTimeout(
          vision.FilesetResolver.forVisionTasks(WASM_ROOT),
          INIT_TIMEOUT_MS,
          'Waktu habis saat memuat runtime MediaPipe.',
        ),
      )
      .catch((error: unknown) => {
        filesetPromise = null;
        throw error;
      });
  }
  return filesetPromise;
}

export function assertWebGlSupport(): void {
  if (typeof window === 'undefined' || typeof document === 'undefined') {
    throw new Error('MediaPipe hanya bisa berjalan di browser.');
  }

  const canvas = document.createElement('canvas');
  const context =
    canvas.getContext('webgl2') ??
    canvas.getContext('webgl') ??
    canvas.getContext('experimental-webgl');

  if (!context) {
    throw new Error('WebGL tidak aktif di browser ini.');
  }
}

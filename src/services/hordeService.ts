import { createInpaintInputs } from './hairDetection/hair-mask';
import { TryOnError } from './tryOnTypes';

/**
 * Virtual Try-On gratis lewat AI Horde.
 *
 * AI Horde adalah jaringan GPU relawan: tidak ada biaya, tetapi permintaan
 * masuk antrean dan dikerjakan saat ada worker yang kebetulan memuat model
 * inpainting. Yang dikirim adalah foto plus mask area rambut, jadi hanya bagian
 * rambut yang digambar ulang; wajah, pakaian, dan latar tidak disentuh model.
 *
 * Catatan privasi: foto diproses di komputer relawan, bukan di server CutVision.
 */

const API_BASE = 'https://aihorde.net/api/v2';
/** AI Horde meminta identitas klien di setiap request. */
const CLIENT_AGENT = 'CutVision:1.0:github.com/cutvision';
/** Key anonim: tanpa akun, tetapi prioritas antrean paling rendah. */
const ANONYMOUS_KEY = '0000000000';
const POLL_INTERVAL_MS = 3000;
const TIMEOUT_MS = 20 * 60_000;
/** Percobaan ulang saat status sesaat belum tersedia setelah `done`. */
const STATUS_ATTEMPTS = 4;

/**
 * Semua model inpainting yang tersedia di AI Horde. Daftar panjang membuat
 * lebih banyak worker memenuhi syarat, jadi antrean lebih pendek. Kalau salah
 * satu tidak tersedia, worker lain tetap bisa mengambil pekerjaan ini.
 */
const DEFAULT_MODELS = [
  'Deliberate Inpainting',
  'Realistic Vision Inpainting',
  'DreamShaper Inpainting',
  'stable_diffusion_inpainting',
  'Epic Diffusion Inpainting',
  'iCoMix Inpainting',
  'Anything Diffusion Inpainting',
  'A-Zovya RPG Inpainting',
];

export interface HordeProgress {
  phase: 'queue' | 'render';
  /** Posisi di antrean; 0 berarti sedang dikerjakan. */
  queuePosition?: number;
  /** Perkiraan tunggu dari AI Horde, dalam detik. */
  waitSeconds?: number;
  elapsedMs: number;
}

export interface HordeTryOnOptions {
  signal?: AbortSignal;
  /** Nama warna bahasa Inggris; `null`/kosong berarti warna rambut asli. */
  hairColor?: string | null;
  onProgress?: (progress: HordeProgress) => void;
}

interface SubmitResponse {
  id?: string;
  message?: string;
}

interface CheckResponse {
  done?: boolean;
  faulted?: boolean;
  processing?: number;
  finished?: number;
  queue_position?: number;
  wait_time?: number;
  is_possible?: boolean;
  message?: string;
}

interface StatusResponse {
  generations?: { img?: string; censored?: boolean }[];
  faulted?: boolean;
  message?: string;
}

function getApiKey(): string {
  return process.env.EXPO_PUBLIC_HORDE_API_KEY?.trim() || ANONYMOUS_KEY;
}

function getModels(): string[] {
  const override = process.env.EXPO_PUBLIC_HORDE_MODELS?.trim();
  if (!override) {
    return DEFAULT_MODELS;
  }
  const list = override
    .split(',')
    .map((name: string) => name.trim())
    .filter(Boolean);
  return list.length > 0 ? list : DEFAULT_MODELS;
}

/**
 * Prompt khusus inpainting: hanya menjelaskan rambut. Menyebut wajah atau latar
 * di sini justru mengundang model menggambar ulang bagian tersebut.
 */
function buildInpaintPrompt(
  namaGaya: string,
  promptVisual: string,
  hairColor?: string | null,
): string {
  return [
    `Photorealistic portrait photo, hairstyle: ${namaGaya}.`,
    hairColor ? `Hair color: ${hairColor}.` : 'Keep the original hair color.',
    promptVisual.trim(),
    'Natural hairline and individual strands, soft studio lighting, sharp focus on hair.',
    'Same head position and same lighting direction as the original photo.',
    'No hat, no helmet, no wig, no extra head, no text, no watermark.',
  ].join(' ');
}

function httpError(status: number, raw: string): TryOnError {
  if (status === 403 && /KudosUpfront/i.test(raw)) {
    return new TryOnError(
      'AI Horde butuh akun untuk foto sebesar ini. Isi EXPO_PUBLIC_HORDE_API_KEY dengan key gratis dari aihorde.net supaya tetap bisa render.',
      'http',
      403,
    );
  }
  if (status === 401) {
    return new TryOnError(
      'API key AI Horde ditolak. Periksa EXPO_PUBLIC_HORDE_API_KEY, atau kosongkan untuk memakai mode anonim.',
      'http',
      401,
    );
  }
  if (status === 429) {
    return new TryOnError(
      'AI Horde sedang menolak permintaan baru karena antreannya penuh. Coba lagi beberapa menit lagi.',
      'http',
      429,
    );
  }
  if (status === 400 || status === 422) {
    return new TryOnError(
      'AI Horde menolak permintaan render. Coba gaya lain atau foto yang lebih jelas.',
      'http',
      status,
    );
  }
  if (status >= 500) {
    return new TryOnError(
      `Server AI Horde sedang bermasalah (${status}). Coba lagi beberapa saat.`,
      'http',
      status,
    );
  }
  return new TryOnError(`AI Horde menolak permintaan (${status}). Coba lagi.`, 'http', status);
}

function abortError(): TryOnError {
  return new TryOnError('Simulasi dibatalkan.', 'network');
}

function sleep(ms: number, signal?: AbortSignal): Promise<void> {
  return new Promise((resolve, reject) => {
    if (signal?.aborted) {
      reject(abortError());
      return;
    }

    const onAbort = () => {
      clearTimeout(timer);
      reject(abortError());
    };

    const timer = setTimeout(() => {
      signal?.removeEventListener('abort', onAbort);
      resolve();
    }, ms);

    signal?.addEventListener('abort', onAbort, { once: true });
  });
}

async function requestJson<T>(url: string, init: RequestInit, signal?: AbortSignal): Promise<T> {
  let response: Response;

  try {
    response = await fetch(url, { ...init, signal });
  } catch {
    if (signal?.aborted) {
      throw abortError();
    }
    throw new TryOnError(
      'Tidak bisa menghubungi AI Horde. Periksa koneksi internetmu lalu coba lagi.',
      'network',
    );
  }

  let raw = '';
  try {
    raw = await response.text();
  } catch {
    if (signal?.aborted) {
      throw abortError();
    }
    throw new TryOnError('Balasan AI Horde terputus. Coba lagi.', 'network');
  }

  if (!response.ok) {
    throw httpError(response.status, raw);
  }

  try {
    return JSON.parse(raw) as T;
  } catch {
    throw new TryOnError('Balasan AI Horde tidak bisa dibaca. Coba lagi.', 'invalid-response');
  }
}

export async function generateHordeTryOn(
  base64FotoWajah: string,
  namaGaya: string,
  promptVisual: string,
  options: HordeTryOnOptions = {},
): Promise<string> {
  const started = Date.now();

  let inputs;
  try {
    inputs = await createInpaintInputs(base64FotoWajah);
  } catch (error) {
    throw new TryOnError(
      error instanceof Error
        ? error.message
        : 'Area rambut gagal ditentukan, jadi render tidak bisa dimulai.',
      'invalid-response',
    );
  }

  if (options.signal?.aborted) {
    throw abortError();
  }

  options.onProgress?.({ phase: 'queue', elapsedMs: Date.now() - started });

  const submitted = await requestJson<SubmitResponse>(
    `${API_BASE}/generate/async`,
    {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        apikey: getApiKey(),
        'Client-Agent': CLIENT_AGENT,
      },
      body: JSON.stringify({
        prompt: buildInpaintPrompt(namaGaya, promptVisual, options.hairColor),
        params: {
          width: inputs.width,
          height: inputs.height,
          steps: 24,
          cfg_scale: 6,
          sampler_name: 'k_euler_a',
          karras: true,
          n: 1,
          // Cukup tinggi supaya siluet rambut benar-benar berubah, tetapi tidak
          // sampai menghapus tekstur kulit di tepi mask.
          denoising_strength: 0.85,
        },
        nsfw: false,
        censor_nsfw: true,
        trusted_workers: false,
        r2: true,
        shared: false,
        models: getModels(),
        source_image: inputs.image,
        source_processing: 'inpainting',
        source_mask: inputs.mask,
      }),
    },
    options.signal,
  );

  if (!submitted.id) {
    throw new TryOnError(
      submitted.message || 'AI Horde tidak memberi nomor antrean. Coba lagi.',
      'invalid-response',
    );
  }

  const id = submitted.id;

  while (true) {
    if (Date.now() - started > TIMEOUT_MS) {
      throw new TryOnError(
        'Antrean AI Horde belum sampai 20 menit, jadi render dihentikan. Coba lagi nanti atau pakai mode lain.',
        'timeout',
      );
    }

    const check = await requestJson<CheckResponse>(
      `${API_BASE}/generate/check/${id}`,
      { method: 'GET', headers: { 'Client-Agent': CLIENT_AGENT } },
      options.signal,
    );

    if (check.faulted) {
      throw new TryOnError(
        'Worker AI Horde gagal menyelesaikan render ini. Coba lagi, biasanya percobaan berikutnya dapat worker lain.',
        'http',
      );
    }

    options.onProgress?.({
      phase: check.processing ? 'render' : 'queue',
      queuePosition: check.queue_position,
      waitSeconds: check.wait_time,
      elapsedMs: Date.now() - started,
    });

    if (check.done) {
      break;
    }

    await sleep(POLL_INTERVAL_MS, options.signal);
  }

  for (let attempt = 0; attempt < STATUS_ATTEMPTS; attempt += 1) {
    const status = await requestJson<StatusResponse>(
      `${API_BASE}/generate/status/${id}`,
      { method: 'GET', headers: { 'Client-Agent': CLIENT_AGENT } },
      options.signal,
    );

    const generation = status.generations?.[0];
    if (generation?.censored) {
      throw new TryOnError(
        'Hasil render ditandai tidak pantas oleh filter AI Horde. Coba gaya lain.',
        'invalid-response',
      );
    }

    if (generation?.img) {
      return generation.img;
    }

    await sleep(1500, options.signal);
  }

  throw new TryOnError('AI Horde selesai tetapi gambarnya tidak bisa diambil. Coba lagi.', 'invalid-response');
}

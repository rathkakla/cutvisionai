import { buildTryOnPrompt, type TryOnAspectRatio } from './tryOnPrompt';
import { TryOnError } from './tryOnTypes';

/**
 * Virtual Try-On lewat Pollinations (`/v1/images/edits`).
 *
 * Foto dikirim sebagai data URI bersama prompt edit; hasilnya diminta sebagai
 * base64 supaya tidak bergantung pada URL media yang bisa kedaluwarsa.
 *
 * Biaya: setiap gambar memotong saldo "pollen". Akun baru mendapat pollen
 * gratis dari quest di enter.pollinations.ai, lalu bisa membeli lagi.
 */

const DEFAULT_BASE_URL = 'https://gen.pollinations.ai/v1';
/**
 * `microsoft/mai-image-2.7-flash` dipilih karena biayanya sekitar 0,02 pollen
 * per render. `flux.1-kontext-pro` memang lebih bagus sedikit, tapi harganya
 * sekitar 100 pollen per render: tiga kali coba sudah menghabiskan saldo.
 */
const DEFAULT_MODEL = 'microsoft/mai-image-2.7-flash';
/**
 * Kualitas `low` sudah cukup untuk pratinjau rambut dan memotong biaya output.
 * Naikkan lewat env kalau butuh hasil lebih tajam.
 */
const DEFAULT_QUALITY = 'low';
const TIMEOUT_MS = 120_000;

/** Sisi terpanjang gambar hasil. Model tetap menerima ukuran lain, ini hanya titik awal. */
const LONG_SIDE = 1024;

export interface PollinationsTryOnOptions {
  signal?: AbortSignal;
  aspectRatio?: TryOnAspectRatio;
  /** Nama warna bahasa Inggris; `null`/kosong berarti warna rambut asli. */
  hairColor?: string | null;
}

interface EditRequest {
  baseUrl: string;
  apiKey?: string;
  model: string;
  prompt: string;
  imageDataUri: string;
  size?: string;
  quality?: string;
  signal?: AbortSignal;
}

interface EditResponse {
  data?: {
    b64_json?: string;
    url?: string;
    media_type?: string;
  }[];
}

function getApiKey(): string {
  const key = process.env.EXPO_PUBLIC_POLLINATIONS_API_KEY?.trim();
  if (!key) {
    throw new TryOnError(
      'Pollinations belum diatur. Buat key gratis di enter.pollinations.ai, isi EXPO_PUBLIC_POLLINATIONS_API_KEY di .env, lalu restart Expo.',
      'missing-key',
    );
  }
  return key;
}

function getBaseUrl(): string {
  const override = process.env.EXPO_PUBLIC_POLLINATIONS_BASE_URL?.trim();
  return (override || DEFAULT_BASE_URL).replace(/\/+$/, '');
}

function getModel(): string {
  return process.env.EXPO_PUBLIC_POLLINATIONS_MODEL?.trim() || DEFAULT_MODEL;
}

function getQuality(): string {
  return process.env.EXPO_PUBLIC_POLLINATIONS_QUALITY?.trim() || DEFAULT_QUALITY;
}

function toDataUri(base64: string): string {
  const clean = base64.replace(/^data:[^;]+;base64,/, '').replace(/\s+/g, '');
  if (!clean) {
    throw new TryOnError('Data foto kosong, simulasi tidak bisa dibuat.', 'invalid-response');
  }
  return `data:image/jpeg;base64,${clean}`;
}

/** Ukuran gambar mengikuti rasio foto supaya framing tidak berubah jadi persegi. */
function sizeForAspectRatio(aspectRatio?: TryOnAspectRatio): string | undefined {
  if (!aspectRatio) {
    return undefined;
  }

  const [width, height] = aspectRatio.split(':').map(Number);
  if (!width || !height) {
    return undefined;
  }

  const scale = LONG_SIDE / Math.max(width, height);
  const round = (value: number) => Math.max(256, Math.round(value / 32) * 32);

  return `${round(width * scale)}x${round(height * scale)}`;
}

function readDetail(raw: string): string {
  if (!raw) {
    return '';
  }

  try {
    const parsed = JSON.parse(raw) as {
      error?: { message?: unknown } | string;
      message?: unknown;
      detail?: unknown;
    };

    if (typeof parsed.error === 'string') {
      return parsed.error.slice(0, 200);
    }
    if (parsed.error && typeof parsed.error.message === 'string') {
      return parsed.error.message.slice(0, 200);
    }
    if (typeof parsed.message === 'string') {
      return parsed.message.slice(0, 200);
    }
    if (typeof parsed.detail === 'string') {
      return parsed.detail.slice(0, 200);
    }
  } catch {
    return raw.slice(0, 200);
  }

  return '';
}

function httpError(status: number, raw: string): TryOnError {
  const detail = readDetail(raw);

  if (status === 401) {
    return new TryOnError(
      detail
        ? `API key Pollinations ditolak (401): ${detail}`
        : 'API key Pollinations ditolak. Periksa EXPO_PUBLIC_POLLINATIONS_API_KEY.',
      'http',
      401,
    );
  }
  if (status === 402) {
    return new TryOnError(
      'Saldo pollen Pollinations habis. Isi ulang atau klaim pollen gratis di enter.pollinations.ai, lalu coba lagi.',
      'billing',
      402,
    );
  }
  if (status === 403) {
    return new TryOnError(
      detail
        ? `Model simulasi tidak bisa dipakai (403): ${detail}`
        : 'Key ini tidak punya izin untuk model simulasi. Cek izin model di enter.pollinations.ai atau ganti EXPO_PUBLIC_POLLINATIONS_MODEL.',
      'http',
      403,
    );
  }
  if (status === 429) {
    return new TryOnError('Permintaan terlalu sering ke Pollinations. Tunggu sebentar lalu coba lagi.', 'http', 429);
  }
  if (status === 400 || status === 422) {
    return new TryOnError(
      'Pollinations menolak permintaan simulasi. Coba gaya lain atau foto yang lebih jelas.',
      'http',
      status,
    );
  }
  if (status >= 500) {
    return new TryOnError(
      `Server Pollinations sedang bermasalah (${status}). Coba lagi beberapa saat.`,
      'http',
      status,
    );
  }

  return new TryOnError(`Pollinations menolak permintaan (${status}). Coba lagi.`, 'http', status);
}

async function requestEdit(request: EditRequest): Promise<string> {
  const controller = new AbortController();
  let timedOut = false;

  const timeout = setTimeout(() => {
    timedOut = true;
    controller.abort();
  }, TIMEOUT_MS);

  const forwardAbort = () => controller.abort();

  if (request.signal?.aborted) {
    controller.abort();
  } else {
    request.signal?.addEventListener('abort', forwardAbort);
  }

  try {
    let response: Response;

    try {
      response = await fetch(`${request.baseUrl}/images/edits`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          ...(request.apiKey ? { Authorization: `Bearer ${request.apiKey}` } : {}),
        },
        body: JSON.stringify({
          prompt: request.prompt,
          image: request.imageDataUri,
          model: request.model,
          n: 1,
          response_format: 'b64_json',
          ...(request.size ? { size: request.size } : {}),
          ...(request.quality ? { quality: request.quality } : {}),
        }),
        signal: controller.signal,
      });
    } catch {
      if (request.signal?.aborted) {
        throw new TryOnError('Simulasi dibatalkan.', 'network');
      }
      if (timedOut) {
        throw new TryOnError(
          'Pollinations tidak menyelesaikan simulasi dalam 2 menit. Coba lagi dengan koneksi yang lebih stabil.',
          'timeout',
        );
      }
      throw new TryOnError(
        'Tidak bisa menghubungi Pollinations. Periksa koneksi internetmu lalu coba lagi.',
        'network',
      );
    }

    let raw = '';
    try {
      raw = await response.text();
    } catch {
      if (request.signal?.aborted || timedOut) {
        throw new TryOnError('Simulasi dibatalkan.', 'network');
      }
      throw new TryOnError('Balasan Pollinations terputus. Coba lagi.', 'network');
    }

    if (!response.ok) {
      throw httpError(response.status, raw);
    }

    let payload: EditResponse;
    try {
      payload = JSON.parse(raw) as EditResponse;
    } catch {
      throw new TryOnError('Balasan Pollinations tidak bisa dibaca. Coba lagi.', 'invalid-response');
    }

    const item = payload.data?.[0];

    if (item?.b64_json) {
      const clean = item.b64_json.replace(/\s+/g, '');
      const mime = item.media_type?.startsWith('image/') ? item.media_type : 'image/jpeg';
      return `data:${mime};base64,${clean}`;
    }

    if (typeof item?.url === 'string' && /^(https?:\/\/|data:image\/)/i.test(item.url)) {
      return item.url;
    }

    throw new TryOnError('Pollinations tidak mengembalikan gambar simulasi. Coba lagi.', 'invalid-response');
  } finally {
    clearTimeout(timeout);
    request.signal?.removeEventListener('abort', forwardAbort);
  }
}

export async function generatePollinationsTryOn(
  base64FotoWajah: string,
  namaGaya: string,
  promptVisual: string,
  options: PollinationsTryOnOptions = {},
): Promise<string> {
  return requestEdit({
    baseUrl: getBaseUrl(),
    apiKey: getApiKey(),
    model: getModel(),
    prompt: buildTryOnPrompt(namaGaya, promptVisual, options.hairColor),
    imageDataUri: toDataUri(base64FotoWajah),
    size: sizeForAspectRatio(options.aspectRatio),
    quality: getQuality(),
    signal: options.signal,
  });
}

/**
 * Mode `mock`: memakai endpoint tiruan di `scripts/mock-ai-server.js`.
 * Dipakai untuk uji UI dan error tanpa memotong saldo Pollinations.
 */
export async function generateMockTryOn(
  base64FotoWajah: string,
  namaGaya: string,
  promptVisual: string,
  options: PollinationsTryOnOptions = {},
): Promise<string> {
  const origin = (process.env.EXPO_PUBLIC_MOCK_TRYON_URL?.trim() || 'http://localhost:8787').replace(
    /\/+$/,
    '',
  );
  // `requestEdit` menambahkan `/images/edits`, jadi basis harus berakhir di `/v1`.
  const baseUrl = /\/v1$/.test(origin) ? origin : `${origin}/v1`;

  return requestEdit({
    baseUrl,
    model: 'mock',
    prompt: buildTryOnPrompt(namaGaya, promptVisual, options.hairColor),
    imageDataUri: toDataUri(base64FotoWajah),
    size: sizeForAspectRatio(options.aspectRatio),
    signal: options.signal,
  });
}

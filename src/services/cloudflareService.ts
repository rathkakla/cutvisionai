import * as ImageManipulator from 'expo-image-manipulator';
import { Platform } from 'react-native';

import { buildTryOnPrompt, type TryOnAspectRatio } from './tryOnPrompt';
import { TryOnError } from './tryOnTypes';

/**
 * Virtual Try-On lewat Cloudflare Workers AI (`flux-2-klein-4b`).
 *
 * Model ini menerima foto sebagai referensi dan mengeditnya dari prompt, jadi
 * tidak perlu mask inpainting. Input gambar wajib lebih kecil dari 512x512,
 * sedangkan hasilnya boleh sampai 1920 px.
 *
 * Biaya: dihitung dalam neuron. Akun gratis mendapat 10.000 neuron per hari
 * (reset 00:00 UTC). Satu render 768x1024 memakai sekitar 90 neuron, jadi
 * sekitar seratus render per hari masih gratis.
 */

const DEFAULT_BASE_URL = 'https://api.cloudflare.com/client/v4';
const DEFAULT_MODEL = '@cf/black-forest-labs/flux-2-klein-4b';
const TIMEOUT_MS = 120_000;

/** Batas keras dari model: semua gambar masukan harus di bawah 512x512. */
const REFERENCE_SIDE = 512;
/** Sisi terpanjang hasil. 1024 menjaga detail wajah tanpa melompat ke 4 tile. */
const OUTPUT_LONG_SIDE = 1024;
/** Model menerima 256-1920; kelipatan 32 menghindari tile setengah jadi. */
const OUTPUT_STEP = 32;
const OUTPUT_MIN = 256;
const OUTPUT_MAX = 1920;

export interface CloudflareTryOnOptions {
  signal?: AbortSignal;
  aspectRatio?: TryOnAspectRatio;
  /** Nama warna bahasa Inggris; `null`/kosong berarti warna rambut asli. */
  hairColor?: string | null;
}

interface CloudflareResponse {
  result?: { image?: unknown };
  success?: boolean;
  errors?: { code?: number; message?: string }[];
}

function getAccountId(): string {
  const id = process.env.EXPO_PUBLIC_CLOUDFLARE_ACCOUNT_ID?.trim();
  if (!id) {
    throw new TryOnError(
      'Akun Cloudflare belum diatur. Isi EXPO_PUBLIC_CLOUDFLARE_ACCOUNT_ID di .env, lalu restart Expo.',
      'missing-key',
    );
  }
  return id;
}

function getApiToken(): string {
  const token = process.env.EXPO_PUBLIC_CLOUDFLARE_API_TOKEN?.trim();
  if (!token) {
    throw new TryOnError(
      'Token Cloudflare belum diatur. Buat token Workers AI, isi EXPO_PUBLIC_CLOUDFLARE_API_TOKEN di .env, lalu restart Expo.',
      'missing-key',
    );
  }
  return token;
}

function getBaseUrl(): string {
  return (process.env.EXPO_PUBLIC_CLOUDFLARE_BASE_URL?.trim() || DEFAULT_BASE_URL).replace(
    /\/+$/,
    '',
  );
}

function getModel(): string {
  return process.env.EXPO_PUBLIC_CLOUDFLARE_TRYON_MODEL?.trim() || DEFAULT_MODEL;
}

/** Dipakai pemilih mode: tanpa akun dan token, mode ini tidak bisa dipakai. */
export function isCloudflareConfigured(): boolean {
  return Boolean(
    process.env.EXPO_PUBLIC_CLOUDFLARE_ACCOUNT_ID?.trim() &&
      process.env.EXPO_PUBLIC_CLOUDFLARE_API_TOKEN?.trim(),
  );
}

function toDataUri(base64: string): string {
  const clean = base64.replace(/^data:[^;]+;base64,/, '').replace(/\s+/g, '');
  if (!clean) {
    throw new TryOnError('Data foto kosong, simulasi tidak bisa dibuat.', 'invalid-response');
  }
  return `data:image/jpeg;base64,${clean}`;
}

/** Ukuran hasil mengikuti rasio foto supaya framing tidak berubah jadi persegi. */
function outputSize(aspectRatio?: TryOnAspectRatio): { width: number; height: number } {
  const [ratioWidth, ratioHeight] = (aspectRatio ?? '3:4').split(':').map(Number);
  const safeWidth = ratioWidth > 0 ? ratioWidth : 3;
  const safeHeight = ratioHeight > 0 ? ratioHeight : 4;
  const scale = OUTPUT_LONG_SIDE / Math.max(safeWidth, safeHeight);
  const round = (value: number) => {
    const stepped = Math.round((value * scale) / OUTPUT_STEP) * OUTPUT_STEP;
    return Math.min(OUTPUT_MAX, Math.max(OUTPUT_MIN, stepped));
  };

  return { width: round(safeWidth), height: round(safeHeight) };
}

/**
 * Menurunkan foto ke bawah 512 px sebelum dikirim. Model menolak masukan yang
 * lebih besar, dan foto 1024 px yang dipakai mode lain pasti kena.
 */
async function shrinkReference(base64: string): Promise<{ uri: string; base64?: string }> {
  try {
    const context = ImageManipulator.ImageManipulator.manipulate(toDataUri(base64), {
      maxWidth: REFERENCE_SIDE,
      maxHeight: REFERENCE_SIDE,
    });
    const rendered = await context.renderAsync();
    const result = await rendered.saveAsync({
      compress: 0.85,
      format: ImageManipulator.SaveFormat.JPEG,
      base64: true,
    });

    return { uri: result.uri, base64: result.base64 };
  } catch {
    throw new TryOnError(
      'Foto gagal diperkecil untuk Cloudflare. Coba pilih foto lain.',
      'invalid-response',
    );
  }
}

/**
 * Web mengirim `Blob`, sedangkan React Native hanya bisa mengunggah file lewat
 * `{ uri }`. Keduanya butuh bentuk yang berbeda di FormData.
 */
function appendReference(form: FormData, reference: { uri: string; base64?: string }) {
  if (Platform.OS === 'web') {
    if (!reference.base64) {
      throw new TryOnError('Foto gagal disiapkan untuk Cloudflare. Coba lagi.', 'invalid-response');
    }
    const bytes = Uint8Array.from(atob(reference.base64), (char) => char.charCodeAt(0));
    form.append('input_image_0', new Blob([bytes], { type: 'image/jpeg' }), 'foto.jpg');
    return;
  }

  form.append('input_image_0', {
    uri: reference.uri,
    name: 'foto.jpg',
    type: 'image/jpeg',
  } as unknown as Blob);
}

/** Model mengembalikan PNG, tapi jangan percaya ekstensi: baca magic bytes-nya. */
function mimeFromBase64(base64: string): string {
  if (base64.startsWith('/9j/')) {
    return 'image/jpeg';
  }
  if (base64.startsWith('UklGR')) {
    return 'image/webp';
  }
  return 'image/png';
}

function readDetail(payload: CloudflareResponse | null, raw: string): string {
  const first = payload?.errors?.find((item) => item.message)?.message;
  if (first) {
    return first.slice(0, 200);
  }
  return raw.slice(0, 200);
}

function httpError(status: number, payload: CloudflareResponse | null, raw: string): TryOnError {
  const detail = readDetail(payload, raw);

  if (status === 401 || status === 403) {
    return new TryOnError(
      'Token Cloudflare ditolak. Pastikan token punya izin Workers AI, lalu periksa EXPO_PUBLIC_CLOUDFLARE_API_TOKEN.',
      'http',
      status,
    );
  }
  if (status === 429) {
    return new TryOnError(
      'Kuota gratis Cloudflare untuk hari ini habis (10.000 neuron). Kuota reset 00:00 UTC, atau pakai mode lain.',
      'http',
      429,
    );
  }
  if (status === 400 || status === 413 || status === 422) {
    return new TryOnError(
      detail
        ? `Cloudflare menolak permintaan render: ${detail}`
        : 'Cloudflare menolak permintaan render. Coba foto yang lebih jelas atau gaya lain.',
      'http',
      status,
    );
  }
  if (status >= 500) {
    return new TryOnError(
      `Server Cloudflare sedang bermasalah (${status}). Coba lagi beberapa saat.`,
      'http',
      status,
    );
  }

  return new TryOnError(
    detail ? `Cloudflare menolak permintaan (${status}): ${detail}` : `Cloudflare menolak permintaan (${status}).`,
    'http',
    status,
  );
}

export async function generateCloudflareTryOn(
  base64FotoWajah: string,
  namaGaya: string,
  promptVisual: string,
  options: CloudflareTryOnOptions = {},
): Promise<string> {
  const accountId = getAccountId();
  const token = getApiToken();
  const reference = await shrinkReference(base64FotoWajah);
  const { width, height } = outputSize(options.aspectRatio);

  const form = new FormData();
  form.append('prompt', buildTryOnPrompt(namaGaya, promptVisual, options.hairColor));
  form.append('width', String(width));
  form.append('height', String(height));
  appendReference(form, reference);

  const controller = new AbortController();
  let timedOut = false;

  const timeout = setTimeout(() => {
    timedOut = true;
    controller.abort();
  }, TIMEOUT_MS);

  const forwardAbort = () => controller.abort();

  if (options.signal?.aborted) {
    controller.abort();
  } else {
    options.signal?.addEventListener('abort', forwardAbort);
  }

  try {
    let response: Response;

    try {
      response = await fetch(`${getBaseUrl()}/accounts/${accountId}/ai/run/${getModel()}`, {
        method: 'POST',
        headers: { Authorization: `Bearer ${token}` },
        body: form,
        signal: controller.signal,
      });
    } catch {
      if (options.signal?.aborted) {
        throw new TryOnError('Simulasi dibatalkan.', 'network');
      }
      if (timedOut) {
        throw new TryOnError(
          'Cloudflare tidak menyelesaikan render dalam 2 menit. Coba lagi dengan foto yang lebih kecil.',
          'timeout',
        );
      }
      throw new TryOnError(
        'Tidak bisa menghubungi Cloudflare. Periksa koneksi internetmu lalu coba lagi.',
        'network',
      );
    }

    let raw = '';
    try {
      raw = await response.text();
    } catch {
      if (options.signal?.aborted || timedOut) {
        throw new TryOnError('Simulasi dibatalkan.', 'network');
      }
      throw new TryOnError('Balasan Cloudflare terputus. Coba lagi.', 'network');
    }

    let payload: CloudflareResponse | null = null;
    try {
      payload = JSON.parse(raw) as CloudflareResponse;
    } catch {
      payload = null;
    }

    if (!response.ok) {
      throw httpError(response.status, payload, raw);
    }

    if (!payload) {
      throw new TryOnError('Balasan Cloudflare tidak bisa dibaca. Coba lagi.', 'invalid-response');
    }

    if (payload.errors?.length) {
      throw new TryOnError(
        `Cloudflare: ${readDetail(payload, raw)}`,
        'invalid-response',
      );
    }

    const image = payload.result?.image;
    if (typeof image !== 'string' || image.length === 0) {
      throw new TryOnError('Cloudflare tidak mengembalikan gambar simulasi. Coba lagi.', 'invalid-response');
    }

    const clean = image.replace(/^data:[^;]+;base64,/, '').replace(/\s+/g, '');
    return `data:${mimeFromBase64(clean)};base64,${clean}`;
  } finally {
    clearTimeout(timeout);
    options.signal?.removeEventListener('abort', forwardAbort);
  }
}

import type { SkinToneResult, SkinUndertone } from './skinTone';

/**
 * Menaksir undertone kulit dari foto wajah.
 *
 * Sampel diambil dari semua piksel yang bentuknya masuk akal sebagai kulit,
 * bukan dari satu titik. Titik tunggal mudah salah kalau kebetulan kena bayangan,
 * lipatan, atau highlight; rata-rata dari ratusan piksel jauh lebih stabil.
 *
 * Hasilnya perkiraan, bukan diagnosis. Yang ditampilkan ke pengguna hanya
 * "hangat / dingin / netral" plus saran warna, tidak pernah angka mentah.
 */

/** Sisi terpanjang gambar kerja. Cukup untuk menilai warna, hemat memori. */
const SAMPLE_SIDE = 256;
/** Di bawah porsi ini, foto dianggap tidak menampilkan kulit cukup banyak. */
const MIN_SKIN_RATIO = 0.02;

interface Rgb {
  r: number;
  g: number;
  b: number;
}

/**
 * Penyaring kulit sederhana berbasis kanal merah yang mendominasi.
 * Aturannya longgar dengan sengaja: kulit gelap dan terang sama-sama lolos,
 * sedangkan rambut, latar biru, dan pakaian putih tertolak.
 */
function looksLikeSkin({ r, g, b }: Rgb): boolean {
  const max = Math.max(r, g, b);
  const min = Math.min(r, g, b);

  return (
    r > 55 &&
    g > 25 &&
    b > 12 &&
    r >= g &&
    g >= b &&
    r - g > 8 &&
    max - min > 10 &&
    max - min < 130
  );
}

function loadImage(uri: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const image = new Image();
    image.crossOrigin = 'anonymous';
    image.decoding = 'async';
    image.onload = () => resolve(image);
    image.onerror = () => reject(new Error('Foto tidak bisa dibaca untuk menilai warna kulit.'));
    image.src = uri;
  });
}

/** Hue dan saturasi dari rata-rata RGB, dalam derajat dan 0-1. */
function toHueSaturation({ r, g, b }: Rgb): { hue: number; saturation: number } {
  const red = r / 255;
  const green = g / 255;
  const blue = b / 255;

  const max = Math.max(red, green, blue);
  const min = Math.min(red, green, blue);
  const delta = max - min;
  const saturation = max === 0 ? 0 : delta / max;

  if (delta === 0) {
    return { hue: 0, saturation };
  }

  let hue: number;
  if (max === red) {
    hue = ((green - blue) / delta) % 6;
  } else if (max === green) {
    hue = (blue - red) / delta + 2;
  } else {
    hue = (red - green) / delta + 4;
  }

  hue *= 60;
  if (hue < 0) {
    hue += 360;
  }

  return { hue, saturation };
}

/**
 * Kulit hangat condong ke kuning-oranye (hue sekitar 25-40 derajat), kulit
 * dingin condong ke merah-pink (di bawah 20 derajat). Satuan derajat dipakai
 * karena batas 20/27 derajat sudah stabil lintas tingkat kecerahan kulit.
 */
function classify(hue: number, saturation: number): SkinToneResult {
  if (saturation < 0.14) {
    return { undertone: 'neutral', confidence: 0.4 };
  }

  if (hue < 18) {
    return { undertone: 'cool', confidence: Math.min(1, (18 - hue) / 10 + 0.35) };
  }
  if (hue > 27) {
    return { undertone: 'warm', confidence: Math.min(1, (hue - 27) / 10 + 0.35) };
  }

  // Di rentang tengah, keyakinan turun makin dekat ke batas.
  const distance = Math.min(hue - 18, 27 - hue);
  return { undertone: 'neutral', confidence: Math.max(0.25, distance / 4.5) };
}

/** Hasil per foto disimpan supaya berpindah layar tidak menghitung ulang. */
const cache = new Map<string, SkinToneResult | null>();

export async function detectSkinUndertone(photoUri: string): Promise<SkinToneResult | null> {
  if (cache.has(photoUri)) {
    return cache.get(photoUri) ?? null;
  }

  try {
    const image = await loadImage(photoUri);
    const scale = Math.min(1, SAMPLE_SIDE / Math.max(image.naturalWidth, image.naturalHeight));
    const width = Math.max(1, Math.round(image.naturalWidth * scale));
    const height = Math.max(1, Math.round(image.naturalHeight * scale));

    const canvas = document.createElement('canvas');
    canvas.width = width;
    canvas.height = height;
    const context = canvas.getContext('2d', { willReadFrequently: true });
    if (!context) {
      return null;
    }

    context.drawImage(image, 0, 0, width, height);
    const { data } = context.getImageData(0, 0, width, height);

    let skinPixels = 0;
    let sumR = 0;
    let sumG = 0;
    let sumB = 0;

    for (let i = 0; i < data.length; i += 4) {
      const r = data[i];
      const g = data[i + 1];
      const b = data[i + 2];
      const alpha = data[i + 3];

      if (alpha < 200 || !looksLikeSkin({ r, g, b })) {
        continue;
      }

      skinPixels += 1;
      sumR += r;
      sumG += g;
      sumB += b;
    }

    const totalPixels = width * height;
    if (skinPixels < totalPixels * MIN_SKIN_RATIO) {
      cache.set(photoUri, null);
      return null;
    }

    const mean = { r: sumR / skinPixels, g: sumG / skinPixels, b: sumB / skinPixels };
    const { hue, saturation } = toHueSaturation(mean);
    const result = classify(hue, saturation);

    cache.set(photoUri, result);
    return result;
  } catch {
    cache.set(photoUri, null);
    return null;
  }
}

/** Dipanggil saat sesi dihapus: blob foto sudah dilepas, cache pun tidak berguna. */
export function clearSkinToneCache(): void {
  cache.clear();
}

export function getUndertoneLabel(undertone: SkinUndertone): string {
  if (undertone === 'warm') {
    return 'hangat';
  }
  if (undertone === 'cool') {
    return 'dingin';
  }
  return 'netral';
}

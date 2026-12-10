import type { HairTypeId } from '@/data/hairstyles';

export type HairGuessConfidence = 'low' | 'medium';

export interface HairMaskMetrics {
  /** Luas rambut dibagi luas seluruh mask (0-1). */
  hairRatio: number;
  /** Keliling rambut dibagi keliling kotak pembatasnya. Rapi dekat 1, berjumbai jauh lebih tinggi. */
  roughness: number;
  /** Lebar dibagi tinggi kotak rambut. Di bawah 1 berarti rambut memanjang ke bawah. */
  aspect: number;
}

export interface HairTypeGuess {
  type: HairTypeId;
  confidence: HairGuessConfidence;
  metrics: HairMaskMetrics;
}

/** Di bawah ini rambut terlalu sedikit di frame untuk dinilai jujur. */
const MIN_HAIR_RATIO = 0.02;

/**
 * Menebak tekstur dari siluet rambut hasil segmentasi.
 *
 * Hasil kalibrasi pada foto uji menunjukkan siluet hanya bisa dipercaya untuk satu
 * hal: seberapa berjumbai tepinya. Luas dan lebar rambut ikut membesar karena rambut
 * panjang, jadi tidak bisa dipakai membedakan volume dari panjang. Karena itu tebakan
 * dibatasi ke tiga tipe, dan "mengembang" serta "kaku" tidak pernah ditebak otomatis
 * (pengguna memilihnya sendiri). Keyakinan tidak pernah "tinggi".
 */
export function classifyHairMask(
  mask: Uint8Array,
  width: number,
  height: number,
  hairCategory: number,
): HairTypeGuess | null {
  const total = width * height;
  if (total === 0 || mask.length < total) {
    return null;
  }

  let hairCount = 0;
  let perimeter = 0;
  let minX = width;
  let maxX = -1;
  let minY = height;
  let maxY = -1;

  for (let y = 0; y < height; y += 1) {
    for (let x = 0; x < width; x += 1) {
      const index = y * width + x;

      if (mask[index] !== hairCategory) {
        continue;
      }

      hairCount += 1;
      if (x < minX) minX = x;
      if (x > maxX) maxX = x;
      if (y < minY) minY = y;
      if (y > maxY) maxY = y;

      // Tepi dihitung dari tetangga 4 arah yang bukan rambut, termasuk batas gambar.
      const left = x === 0 || mask[index - 1] !== hairCategory;
      const right = x === width - 1 || mask[index + 1] !== hairCategory;
      const up = y === 0 || mask[index - width] !== hairCategory;
      const down = y === height - 1 || mask[index + width] !== hairCategory;
      if (left || right || up || down) {
        perimeter += 1;
      }
    }
  }

  if (hairCount === 0 || maxX < minX || maxY < minY) {
    return null;
  }

  const hairRatio = hairCount / total;
  if (hairRatio < MIN_HAIR_RATIO) {
    return null;
  }

  const hairWidth = maxX - minX + 1;
  const hairHeight = maxY - minY + 1;
  // Keliling dinormalisasi ke keliling kotak pembatas: bentuk persegi panjang yang rapi
  // bernilai ~1.0, elips mulus ~0.79, tepi berjumbai jauh di atas 1.
  const roughness = perimeter / (2 * (hairWidth + hairHeight));
  const aspect = hairWidth / hairHeight;

  const metrics: HairMaskMetrics = { hairRatio, roughness, aspect };
  const guess = pickHairType(metrics);

  return { type: guess.type, confidence: guess.confidence, metrics };
}

function pickHairType(metrics: HairMaskMetrics): {
  type: HairTypeId;
  confidence: HairGuessConfidence;
} {
  const { roughness, aspect } = metrics;

  // Tepi jelas berjumbai: satu-satunya sinyal kuat dari siluet. Foto uji rambut
  // kribo berada di 1.8, sedangkan rambut lain 1.0-1.15.
  if (roughness >= 1.5) {
    return { type: 'kribo', confidence: roughness >= 1.7 ? 'medium' : 'low' };
  }

  // Tepi bergelombang sedang. Belum ada sampel uji yang cukup, jadi selalu rendah.
  if (roughness >= 1.28) {
    return { type: 'ikal', confidence: 'low' };
  }

  // Tepi rapi: paling mungkin lurus. Keyakinan sedang hanya kalau rambut pendek
  // (tidak memanjang ke bawah), karena rambut panjang keriting pun siluetnya bisa
  // terlihat rapi di resolusi ini.
  const shortHair = aspect >= 1;
  return {
    type: 'lurus',
    confidence: roughness <= 1.15 && shortHair ? 'medium' : 'low',
  };
}

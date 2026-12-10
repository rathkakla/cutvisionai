import { getHairColorHex, type HairColorId } from '@/data/hairstyles';

/**
 * Warna cat dalam HSL, siap dikirim ke shader.
 *
 * HSL, bukan RGB, karena shader memakai hue dan saturasi dari warna pilihan
 * sementara terangnya dihitung dari tekstur rambut. Dengan RGB, warna asli
 * ikut terbawa dan hasilnya jadi dua warna yang saling menimpa.
 */
export interface HairTint {
  /** 0-1 */
  hue: number;
  /** 0-1 */
  saturation: number;
  /** 0-1 */
  lightness: number;
}

/** `null` berarti "Asli": tidak ada cat, video tampil apa adanya. */
export function resolveHairTint(color: HairColorId | null): HairTint | null {
  if (!color) {
    return null;
  }

  const hex = getHairColorHex(color);
  return rgbToHsl((hex >> 16) & 0xff, (hex >> 8) & 0xff, hex & 0xff);
}

function rgbToHsl(red: number, green: number, blue: number): HairTint {
  const r = red / 255;
  const g = green / 255;
  const b = blue / 255;

  const max = Math.max(r, g, b);
  const min = Math.min(r, g, b);
  const lightness = (max + min) / 2;
  const delta = max - min;

  if (delta === 0) {
    return { hue: 0, saturation: 0, lightness };
  }

  const saturation = lightness > 0.5 ? delta / (2 - max - min) : delta / (max + min);

  let hue: number;
  if (max === r) {
    hue = (g - b) / delta + (g < b ? 6 : 0);
  } else if (max === g) {
    hue = (b - r) / delta + 2;
  } else {
    hue = (r - g) / delta + 4;
  }

  return { hue: hue / 6, saturation, lightness };
}

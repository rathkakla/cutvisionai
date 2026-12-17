import type { FaceShapeLabel } from '@/services/faceLandmark/types';
import type { SkinUndertone } from '@/services/skinTone';

export type HairTypeId = 'lurus' | 'ikal' | 'mengembang' | 'kaku' | 'kribo';

/**
 * Warna cat yang bisa dipilih untuk pratinjau. Warna asli pengguna tidak masuk
 * daftar ini: `null` berarti "ikuti warna rambut dari kamera".
 */
export type HairColorId = 'hitam' | 'cokelat' | 'pirang' | 'merah' | 'abu';

export interface HairColorOption {
  id: HairColorId;
  label: string;
  /** Warna cat untuk filter live, 0xRRGGBB. */
  hex: number;
  /** Nama bahasa Inggris, dipakai prompt image model. */
  promptLabel: string;
  /** Nama shade yang bisa disebut ke barber. */
  shade: string;
  /** Undertone kulit yang membuat warna ini menyatu, bukan menabrak. */
  undertones: SkinUndertone[];
}

export type PreferenceId = 'formal' | 'natural' | 'low-maintenance' | 'trendy';

/** Alias agar layar tidak perlu mengimpor tipe dari folder service. */
export type FaceShape = FaceShapeLabel;

export interface SelectOption<T extends string> {
  id: T;
  label: string;
  hint: string;
  /** Label versi pendek untuk kartu pilihan sempit. */
  shortLabel?: string;
}

export const HAIR_TYPE_OPTIONS: SelectOption<HairTypeId>[] = [
  { id: 'lurus', label: 'Lurus', hint: 'Jatuh lurus dan cenderung licin.' },
  { id: 'ikal', label: 'Ikal', hint: 'Gelombang longgar, mudah diberi volume.' },
  { id: 'mengembang', label: 'Mengembang', hint: 'Volume besar, cepat terlihat tebal.' },
  { id: 'kaku', label: 'Kaku / Jigrak', hint: 'Serat keras dan berdiri sendiri.' },
  { id: 'kribo', label: 'Kribo', hint: 'Keriting rapat dengan tekstur padat.' },
];

export const PREFERENCE_OPTIONS: SelectOption<PreferenceId>[] = [
  { id: 'formal', label: 'Rapi & Formal', shortLabel: 'Formal', hint: 'Aman untuk kantor dan acara resmi.' },
  {
    id: 'natural',
    label: 'Kasual & Natural',
    shortLabel: 'Natural',
    hint: 'Santai, tidak terlihat terlalu dirapikan.',
  },
  {
    id: 'low-maintenance',
    label: 'Pendek Praktis',
    shortLabel: 'Praktis',
    hint: 'Bangun tidur langsung beres.',
  },
  {
    id: 'trendy',
    label: 'Trendy / Kekinian',
    shortLabel: 'Trendy',
    hint: 'Fresh dan mengikuti tren barbershop.',
  },
];

/**
 * Warna pewarna rambut, bukan warna cat. Semuanya lebih gelap dan lebih pudar
 * daripada versi sebelumnya: pirang terang di atas rambut gelap selalu terlihat
 * seperti topi, sedangkan pirang madu masih masuk akal sebagai hasil pewarnaan.
 */
export const HAIR_COLOR_OPTIONS: HairColorOption[] = [
  {
    id: 'hitam',
    label: 'Hitam',
    hex: 0x151110,
    promptLabel: 'natural black',
    shade: 'Natural Black',
    undertones: ['cool', 'neutral'],
  },
  {
    id: 'cokelat',
    label: 'Cokelat',
    hex: 0x553a26,
    promptLabel: 'warm chestnut brown',
    shade: 'Chestnut Brown',
    undertones: ['warm', 'neutral'],
  },
  {
    id: 'pirang',
    label: 'Pirang',
    hex: 0x9c7b46,
    promptLabel: 'honey blonde',
    shade: 'Honey Blonde',
    undertones: ['warm'],
  },
  {
    id: 'merah',
    label: 'Merah',
    hex: 0x633026,
    promptLabel: 'copper auburn',
    shade: 'Copper Auburn',
    undertones: ['warm'],
  },
  {
    id: 'abu',
    label: 'Abu',
    hex: 0x6e6f73,
    promptLabel: 'ash brown',
    shade: 'Ash Brown',
    undertones: ['cool'],
  },
];

export function getHairTypeLabel(id: HairTypeId): string {
  return HAIR_TYPE_OPTIONS.find((option) => option.id === id)?.label ?? 'Tidak diketahui';
}

export function getPreferenceLabel(id: PreferenceId): string {
  return PREFERENCE_OPTIONS.find((option) => option.id === id)?.label ?? 'Tidak diketahui';
}

function findHairColor(id: HairColorId): HairColorOption | undefined {
  return HAIR_COLOR_OPTIONS.find((option) => option.id === id);
}

export function getHairColorLabel(id: HairColorId): string {
  return findHairColor(id)?.label ?? 'Tidak diketahui';
}

export function getHairColorHex(id: HairColorId): number {
  return findHairColor(id)?.hex ?? 0x2c1f18;
}

/** Nama warna untuk prompt image model, bukan untuk ditampilkan ke pengguna. */
export function getHairColorPromptLabel(id: HairColorId): string {
  return findHairColor(id)?.promptLabel ?? 'natural black';
}

/** Nama shade netral, untuk dibaca barber atau dipakai saat membeli cat. */
export function getHairColorShade(id: HairColorId): string {
  return findHairColor(id)?.shade ?? 'Natural Black';
}

/**
 * Apakah warna ini cocok dengan undertone kulit pengguna.
 *
 * `null` berarti belum diketahui (mis. versi native tidak bisa membaca piksel),
 * jadi UI tidak menampilkan label apa pun daripada menebak.
 */
export function isColorFlattering(
  id: HairColorId,
  undertone: SkinUndertone | null,
): boolean | null {
  if (!undertone) {
    return null;
  }
  return findHairColor(id)?.undertones.includes(undertone) ?? null;
}

/** Warna yang menyatu dengan undertone, dipakai untuk menandai pilihan. */
export function getFlatteringColorIds(undertone: SkinUndertone | null): HairColorId[] {
  if (!undertone) {
    return [];
  }
  return HAIR_COLOR_OPTIONS.filter((option) => option.undertones.includes(undertone)).map(
    (option) => option.id,
  );
}

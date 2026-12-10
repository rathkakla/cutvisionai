import type { HairTypeGuess } from './classify';

export interface HairPhotoInput {
  uri: string;
  width: number;
  height: number;
}

/** `null` berarti tidak ada rambut yang cukup terlihat untuk dinilai. */
export type HairDetectionResult = HairTypeGuess | null;

import Svg, { Circle, Ellipse, Path, Rect } from 'react-native-svg';

import type { HairTypeId } from '@/data/hairstyles';

/**
 * Ikon tekstur rambut dan bentuk wajah digambar sendiri, bukan diambil dari set ikon
 * generik: yang harus dikenali pengguna adalah bentuk rambutnya, bukan metafora
 * "scissors" atau "sparkle". Rambut digambar sebagai siluet terisi supaya tetap
 * terbaca di ukuran 24-28px, dengan garis wajah tipis sebagai konteks.
 */

const STROKE = 1.6;
const HAIR_FILL = 0.5;

/** Garis rahang saja, dipakai bersama supaya siluet rambut tidak tertutup bentuk wajah. */
const FACE = 'M10 18.4c0 4.5 2.7 7.8 6 7.8s6-3.3 6-7.8';

interface IconProps {
  size?: number;
  color?: string;
}

interface HairIconProps extends IconProps {
  type: HairTypeId;
}

export function HairTypeIcon({ type, size = 28, color = '#F59E0B' }: HairIconProps) {
  const outline = {
    stroke: color,
    strokeWidth: STROKE,
    strokeLinecap: 'round' as const,
    strokeLinejoin: 'round' as const,
    fill: 'none',
  };
  const mass = {
    ...outline,
    fill: color,
    fillOpacity: HAIR_FILL,
    strokeWidth: 1.5,
  };

  return (
    <Svg width={size} height={size} viewBox="5.6 5.6 20.8 20.8">
      <Path d={FACE} {...outline} strokeOpacity={0.55} />

      {type === 'lurus' ? (
        <>
          {/* Atap rata dengan sisi memanjang: rambut jatuh lurus di samping wajah. */}
          <Path d="M9.6 17.4c0-5.9 2.9-10.6 6.4-10.6s6.4 4.7 6.4 10.6z" {...mass} />
          <Path d="M9.6 16.6v3.6M22.4 16.6v3.6" {...outline} strokeOpacity={0.65} />
          <Path d="M13 9.6v6.6M16 8.8v7.4M19 9.6v6.6" {...outline} strokeOpacity={0.45} />
        </>
      ) : null}

      {type === 'ikal' ? (
        <>
          <Path d="M9.6 17.4c0-5.9 2.9-10.4 6.4-10.4s6.4 4.5 6.4 10.4z" {...mass} />
          {/* Tiga gulungan di garis tepi menandakan gelombang. */}
          <Circle cx={11.4} cy={18} r={1.5} {...outline} strokeOpacity={0.7} />
          <Circle cx={16} cy={18} r={1.5} {...outline} strokeOpacity={0.7} />
          <Circle cx={20.6} cy={18} r={1.5} {...outline} strokeOpacity={0.7} />
        </>
      ) : null}

      {type === 'mengembang' ? (
        <>
          {/* Volume melebar melewati garis wajah. */}
          <Path d="M6.6 17.8c0-7.5 4.2-12 9.4-12s9.4 4.5 9.4 12z" {...mass} />
          <Path d="M6.6 17.8c-.9 1.9-.4 3.6 1 4.4M25.4 17.8c.9 1.9.4 3.6-1 4.4" {...outline} strokeOpacity={0.55} />
        </>
      ) : null}

      {type === 'kaku' ? (
        <>
          {/* Siluet berduri: serat keras yang berdiri sendiri. */}
          <Path d="M9.4 17.4 10.5 10.8 13 13.4 16 7.8 19 13.4 21.5 10.8 22.6 17.4z" {...mass} />
        </>
      ) : null}

      {type === 'kribo' ? (
        <>
          <Path d="M9.8 17.4c0-5.3 2.8-9.8 6.2-9.8s6.2 4.5 6.2 9.8z" {...mass} />
          {[
            [11.2, 13.6],
            [13.6, 10.8],
            [16, 9.4],
            [18.4, 10.8],
            [20.8, 13.6],
            [11, 17.8],
            [21, 17.8],
            [14, 15.6],
            [18, 15.6],
            [16, 14],
          ].map(([cx, cy]) => (
            <Circle
              key={`coil-${cx}-${cy}`}
              cx={cx}
              cy={cy}
              r={1.7}
              {...outline}
              strokeOpacity={0.65}
            />
          ))}
        </>
      ) : null}
    </Svg>
  );
}

/** `Lonjong` dipakai kartu panduan di dashboard; `Persegi Panjang` dipakai hasil ukur. */
export type FaceShapeIconLabel =
  | 'Oval'
  | 'Bulat'
  | 'Kotak'
  | 'Persegi Panjang'
  | 'Hati'
  | 'Diamond'
  | 'Lonjong';

interface FaceShapeIconProps extends IconProps {
  shape: FaceShapeIconLabel;
}

export function FaceShapeIcon({ shape, size = 28, color = '#F59E0B' }: FaceShapeIconProps) {
  const common = {
    stroke: color,
    strokeWidth: 1.7,
    strokeLinecap: 'round' as const,
    strokeLinejoin: 'round' as const,
    fill: 'none',
  };

  return (
    <Svg width={size} height={size} viewBox="4.4 4.6 23.2 23.2">
      {shape === 'Oval' ? <Ellipse cx={16} cy={16} rx={7.4} ry={10} {...common} /> : null}
      {shape === 'Bulat' ? <Circle cx={16} cy={16} r={9} {...common} /> : null}
      {shape === 'Kotak' ? <Rect x={7.4} y={7.4} width={17.2} height={17.2} rx={3.4} {...common} /> : null}
      {shape === 'Persegi Panjang' || shape === 'Lonjong' ? (
        <Rect x={9.4} y={4.6} width={13.2} height={22.8} rx={4.2} {...common} />
      ) : null}
      {shape === 'Hati' ? (
        <Path
          d="M9 12.4c0-4 3.1-7 7-7s7 3 7 7v4.2c0 4.4-3.4 8-7 9.8-3.6-1.8-7-5.4-7-9.8z"
          {...common}
        />
      ) : null}
      {shape === 'Diamond' ? (
        <Path
          d="M16 5c2.4 0 4 1.9 5.4 4.6l2.4 4.2-2.4 4.2C20 20.7 18.4 25 16 25s-4-4.3-5.4-7l-2.4-4.2 2.4-4.2C12 7 13.6 5 16 5z"
          {...common}
        />
      ) : null}
    </Svg>
  );
}

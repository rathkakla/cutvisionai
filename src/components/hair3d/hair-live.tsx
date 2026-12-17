import type { ReactNode } from 'react';
import { Text, View } from 'react-native';

import type { HairColorId } from '@/data/hairstyles';

/**
 * Filter live butuh WebGL dan akses frame kamera mentah, yang belum tersedia
 * lewat React Native/Expo Go. Versi native sengaja hanya memberi penjelasan,
 * bukan menampilkan pratinjau palsu.
 *
 * Overlay tetap dirender: hasil render AI dari strip gaya bisa dilihat di sini
 * walau kamera live tidak tersedia.
 */
export function HairLive({
  overlay,
}: {
  color: HairColorId | null;
  onColorChange: (color: HairColorId | null) => void;
  /** Tidak dipakai di native: tidak ada swatch warna yang bisa digambar. */
  flattering?: HairColorId[];
  overlay?: ReactNode;
}) {
  return (
    <View className="flex-1 overflow-hidden rounded-3xl border border-ink-border bg-ink-card">
      <View className="flex-1 items-center justify-center px-6">
        <Text className="text-center text-[13.5px] font-bold text-white">
          Filter rambut butuh versi web
        </Text>
        <Text className="mt-2 text-center text-[11.5px] leading-5 text-white/55">
          Buka CutVision di browser untuk mewarnai rambut langsung di kamera.
        </Text>
      </View>

      {overlay}
    </View>
  );
}

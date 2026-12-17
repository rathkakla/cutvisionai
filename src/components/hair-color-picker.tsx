import { Pressable, ScrollView, Text, View } from 'react-native';

import {
  HAIR_COLOR_OPTIONS,
  getHairColorShade,
  getFlatteringColorIds,
  type HairColorId,
} from '@/data/hairstyles';
import { getUndertoneLabel, type SkinUndertone } from '@/services/skinTone';

interface HairColorPickerProps {
  value: HairColorId | null;
  onChange: (color: HairColorId | null) => void;
  /** `null` berarti undertone belum diketahui; label kecocokan disembunyikan. */
  undertone: SkinUndertone | null;
  disabled?: boolean;
}

/**
 * Pemilih warna rambut dengan penanda kecocokan terhadap undertone kulit.
 *
 * Warna yang menyatu dengan kulit diberi titik emas, bukan diurutkan ulang:
 * urutan yang berubah-ubah membuat pengguna kehilangan patokan saat mencoba
 * beberapa warna berturut-turut.
 */
export function HairColorPicker({ value, onChange, undertone, disabled }: HairColorPickerProps) {
  const flattering = getFlatteringColorIds(undertone);
  const selectedOption = HAIR_COLOR_OPTIONS.find((option) => option.id === value) ?? null;

  return (
    <View>
      <ScrollView
        horizontal
        showsHorizontalScrollIndicator={false}
        contentContainerStyle={{ gap: 10, alignItems: 'flex-start' }}>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="Rambut asli, tanpa cat"
          accessibilityState={{ selected: value === null, disabled }}
          disabled={disabled}
          onPress={() => onChange(null)}
          className={`w-[54px] items-center gap-1.5 rounded-xl border px-1 py-2 ${
            value === null ? 'border-gold bg-gold-soft' : 'border-ink-border bg-ink-card'
          }`}>
          <View className="h-7 w-7 items-center justify-center overflow-hidden rounded-full border border-white/25 bg-ink-soft">
            <View className="absolute h-[1px] w-9 rotate-45 bg-white/45" />
          </View>
          <Text
            className={`text-[10px] font-semibold ${value === null ? 'text-gold' : 'text-white/60'}`}>
            Asli
          </Text>
        </Pressable>

        {HAIR_COLOR_OPTIONS.map((option) => {
          const active = value === option.id;
          const recommended = flattering.includes(option.id);

          return (
            <Pressable
              key={option.id}
              accessibilityRole="button"
              accessibilityLabel={
                recommended
                  ? `Warna ${option.label}, cocok dengan warna kulitmu`
                  : `Warna ${option.label}`
              }
              accessibilityState={{ selected: active, disabled }}
              disabled={disabled}
              onPress={() => onChange(option.id)}
              className={`w-[54px] items-center gap-1.5 rounded-xl border px-1 py-2 ${
                active ? 'border-gold bg-gold-soft' : 'border-ink-border bg-ink-card'
              }`}>
              <View className="h-7 w-7 items-center justify-center">
                <View
                  className="h-7 w-7 rounded-full border border-white/20"
                  style={{ backgroundColor: `#${option.hex.toString(16).padStart(6, '0')}` }}
                />
                {recommended ? (
                  <View className="absolute -right-0.5 -bottom-0.5 h-2.5 w-2.5 rounded-full border border-ink bg-gold" />
                ) : null}
              </View>
              <Text
                className={`text-[10px] font-semibold ${active ? 'text-gold' : 'text-white/60'}`}>
                {option.label}
              </Text>
            </Pressable>
          );
        })}
      </ScrollView>

      <Text className="mt-2 text-[10.5px] leading-4 text-white/55">
        {undertone
          ? `Kulit ${getUndertoneLabel(undertone)} · titik emas = paling menyatu`
          : 'Pilih warna untuk melihatnya di render AI.'}
      </Text>

      {selectedOption ? (
        <Text className="mt-0.5 text-[10.5px] text-white/45">
          Shade {getHairColorShade(selectedOption.id)}
        </Text>
      ) : null}
    </View>
  );
}

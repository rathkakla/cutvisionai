import { Check } from 'lucide-react-native';
import type { ReactNode } from 'react';
import { Pressable, Text, View } from 'react-native';

const ICON_IDLE = '#E8EAF0';
const ICON_ACTIVE = '#FBBF24';

interface OptionTileProps {
  label: string;
  selected: boolean;
  onPress: () => void;
  /** Ikon menerima warna aktif supaya bisa ikut berubah tanpa duplikasi state. */
  icon: (color: string) => ReactNode;
  sublabel?: string;
}

/** Kartu pilihan berikon untuk tekstur rambut: bentuk rambut lebih cepat dikenali daripada teks. */
export function OptionTile({ label, selected, onPress, icon, sublabel }: OptionTileProps) {
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityState={{ selected }}
      accessibilityLabel={sublabel ? `${label}. ${sublabel}` : label}
      onPress={onPress}
      className={`flex-1 items-center gap-2 rounded-xl border px-2 py-3 ${
        selected ? 'border-gold bg-gold-soft' : 'border-ink-border bg-ink-card active:bg-ink-soft'
      }`}>
      <View className="h-7 items-center justify-center">
        {icon(selected ? ICON_ACTIVE : ICON_IDLE)}
      </View>
      <Text
        numberOfLines={2}
        className={`text-center text-[11.5px] font-bold leading-4 ${
          selected ? 'text-gold-light' : 'text-white/80'
        }`}>
        {label}
      </Text>
    </Pressable>
  );
}

interface OptionRowProps {
  label: string;
  selected: boolean;
  onPress: () => void;
}

/** Baris pilihan tanpa ikon: label pendek + penanda pilih di kanan. */
export function OptionRow({ label, selected, onPress }: OptionRowProps) {
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityState={{ selected }}
      onPress={onPress}
      className={`flex-1 flex-row items-center justify-between gap-2 rounded-xl border px-3.5 py-3 ${
        selected ? 'border-gold bg-gold-soft' : 'border-ink-border bg-ink-card active:bg-ink-soft'
      }`}>
      <Text
        className={`flex-1 text-[12.5px] font-bold ${
          selected ? 'text-gold-light' : 'text-white/85'
        }`}>
        {label}
      </Text>
      <View
        className={`h-4 w-4 items-center justify-center rounded-full border ${
          selected ? 'border-gold bg-gold' : 'border-white/20'
        }`}>
        {selected ? <Check size={10} color="#0B0D13" strokeWidth={3.5} /> : null}
      </View>
    </Pressable>
  );
}

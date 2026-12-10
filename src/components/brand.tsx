import { Scissors } from 'lucide-react-native';
import { Text, View } from 'react-native';

interface BrandMarkProps {
  size?: number;
}

export function BrandMark({ size = 72 }: BrandMarkProps) {
  return (
    <View
      className="items-center justify-center rounded-2xl border border-gold/30 bg-gold-soft"
      style={{ width: size, height: size }}>
      <Scissors color="#F59E0B" size={size * 0.46} strokeWidth={2} />
    </View>
  );
}

interface WordmarkProps {
  size?: 'sm' | 'lg';
  subtitle?: string;
}

export function Wordmark({ size = 'lg', subtitle }: WordmarkProps) {
  const isLarge = size === 'lg';

  return (
    <View className="items-center">
      <View className="flex-row items-baseline gap-1">
        <Text
          className={
            isLarge
              ? 'text-3xl font-black tracking-tight text-white'
              : 'text-lg font-black tracking-tight text-white'
          }>
          CutVision
        </Text>
        <Text
          className={
            isLarge
              ? 'text-base font-bold tracking-wide text-gold'
              : 'text-[11px] font-bold tracking-wide text-gold'
          }>
          AI
        </Text>
      </View>
      {subtitle ? (
        <Text
          className={
            isLarge
              ? 'mt-1 text-center text-sm text-white/65'
              : 'mt-0.5 text-[11px] text-white/60'
          }>
          {subtitle}
        </Text>
      ) : null}
    </View>
  );
}

import { Text, View } from 'react-native';

interface SectionHeadingProps {
  title: string;
  hint?: string;
  required?: boolean;
}

export function SectionHeading({ title, hint, required }: SectionHeadingProps) {
  return (
    <View className="gap-0.5">
      <View className="flex-row items-center gap-1">
        <Text className="text-[15px] font-bold text-white">{title}</Text>
        {required ? <Text className="text-[15px] font-bold text-gold">*</Text> : null}
      </View>
      {hint ? <Text className="text-[12px] leading-5 text-white/60">{hint}</Text> : null}
    </View>
  );
}

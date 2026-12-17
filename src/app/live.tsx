import { useRouter } from 'expo-router';
import { Pressable, ScrollView, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { HairLive } from '@/components/hair3d/hair-live';
import { ScreenHeader } from '@/components/screen-header';
import { useCutVision } from '@/context/cutvision-context';
import { getFlatteringColorIds } from '@/data/hairstyles';
import { useSkinTone } from '@/lib/use-skin-tone';

/**
 * Cermin warna rambut: warna diterapkan langsung ke kamera lewat shader, tanpa
 * request ke server.
 *
 * Layar ini sengaja tidak membuat render AI. Render gaya butuh model gambar dan
 * antrean beberapa menit, jadi menaruhnya di sini membuat "live" terasa rusak.
 * Ketuk gaya untuk membuka render di layar hasil, tempat permintaan itu memang
 * diminta dengan sadar.
 */
export default function LiveScreen() {
  const router = useRouter();
  const { photo, recommendation, hairColor, setHairColor } = useCutVision();
  const styles = recommendation?.rekomendasi ?? [];

  const skinTone = useSkinTone(photo?.uri);
  const flattering = getFlatteringColorIds(skinTone?.undertone ?? null);

  return (
    <SafeAreaView className="flex-1 bg-ink">
      <View className="flex-1 px-5 pb-5">
        <ScreenHeader title="Filter Rambut" />

        <View className="mt-3 flex-1">
          <HairLive color={hairColor} onColorChange={setHairColor} flattering={flattering} />
        </View>

        {styles.length > 0 ? (
          <View className="mt-3">
            <ScrollView
              horizontal
              showsHorizontalScrollIndicator={false}
              contentContainerStyle={{ gap: 8 }}>
              {styles.map((style, index) => (
                <Pressable
                  key={`${style.namaGaya}-${index}`}
                  accessibilityRole="button"
                  accessibilityLabel={`Buka render gaya ${index + 1}: ${style.namaGaya}`}
                  onPress={() =>
                    router.push({ pathname: '/result', params: { style: String(index) } })
                  }
                  className="w-[164px] rounded-xl border border-ink-border bg-ink-card px-3 py-2.5 active:bg-ink-soft">
                  <Text className="text-[9.5px] font-semibold text-white/45">
                    Gaya {index + 1}
                  </Text>
                  <Text numberOfLines={2} className="mt-1 text-[12px] font-bold leading-4 text-white/90">
                    {style.namaGaya}
                  </Text>
                </Pressable>
              ))}
            </ScrollView>
          </View>
        ) : null}
      </View>
    </SafeAreaView>
  );
}

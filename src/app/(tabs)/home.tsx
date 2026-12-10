import { useRouter } from 'expo-router';
import { Camera, ChevronRight, ScanFace, Scissors, ShieldCheck } from 'lucide-react-native';
import { useState } from 'react';
import { Pressable, ScrollView, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { FaceShapeIcon, type FaceShapeIconLabel } from '@/components/icons/hair-icons';

const TRENDING_HAIRSTYLES = [
  {
    id: 'french-crop',
    name: 'Textured French Crop',
    faceMatch: 'Kotak & oval',
    clipper: 'Guard #1 - #2',
  },
  {
    id: 'mid-taper',
    name: 'Modern Mid Taper Fade',
    faceMatch: 'Semua bentuk wajah',
    clipper: 'Guard #0.5 - #2',
  },
  {
    id: 'two-block',
    name: 'Two-Block Drop Fade',
    faceMatch: 'Lonjong & diamond',
    clipper: 'Guard #3',
  },
  {
    id: 'low-fade-quiff',
    name: 'Textured Quiff Fade',
    faceMatch: 'Bulat & kotak',
    clipper: 'Guard #1 - #3',
  },
];

const FACE_SHAPES: { name: FaceShapeIconLabel; tip: string }[] = [
  { name: 'Oval', tip: 'Hampir semua gaya cocok di bentuk ini.' },
  { name: 'Kotak', tip: 'Fade rapat di samping menyeimbangkan rahang.' },
  { name: 'Bulat', tip: 'Tambah volume di atas untuk memanjangkan wajah.' },
  { name: 'Diamond', tip: 'Jangan terlalu tipis di sisi pipi.' },
  { name: 'Lonjong', tip: 'Hindari volume tinggi di mahkota.' },
];

export default function DashboardScreen() {
  const router = useRouter();
  const [selectedShape, setSelectedShape] = useState<string | null>(null);
  const activeShape = FACE_SHAPES.find((shape) => shape.name === selectedShape) ?? null;

  return (
    <View className="flex-1 bg-ink">
      <SafeAreaView edges={['top']} className="flex-1">
        <View className="flex-row items-center gap-2.5 border-b border-ink-border px-5 py-3">
          <View className="h-8 w-8 items-center justify-center rounded-lg border border-gold/30 bg-gold-soft">
            <Scissors size={16} color="#F59E0B" />
          </View>
          <Text className="text-sm font-bold text-white">CutVision</Text>
          <Text className="text-[11px] text-white/55">Barber blueprint</Text>
        </View>

        <ScrollView
          className="flex-1"
          showsVerticalScrollIndicator={false}
          contentContainerStyle={{ paddingBottom: 24 }}>
          <View className="gap-6 px-5 pb-4 pt-5">
            <View>
              <Text className="text-2xl font-bold text-white">Halo</Text>
              <Text className="mt-1 text-[13px] text-white/60">
                Gaya yang pas untuk bentuk wajahmu.
              </Text>
            </View>

            {/* Satu aksi utama di layar ini */}
            <View className="rounded-2xl border border-ink-border bg-ink-card p-5">
              <Text className="text-[11px] font-semibold text-gold">Scan wajah</Text>
              <Text className="mt-1 text-xl font-bold leading-7 text-white">
                Ukur proporsi wajahmu
              </Text>
              <Text className="mt-1.5 text-[13px] leading-5 text-white/60">
                478 titik dibaca di perangkat, lalu jadi rekomendasi gaya.
              </Text>

              <Pressable
                accessibilityRole="button"
                onPress={() => router.push('/scan')}
                className="mt-4 flex-row items-center justify-center gap-2 rounded-xl bg-gold px-4 py-3.5 active:opacity-90">
                <Camera size={18} color="#0B0D13" strokeWidth={2.5} />
                <Text className="text-sm font-bold text-[#0B0D13]">Mulai scan</Text>
              </Pressable>

              <View className="mt-3 flex-row items-center gap-1.5">
                <ShieldCheck size={12} color="#7C8798" />
                <Text className="text-[11px] text-white/55">
                  Diproses di perangkat, foto tidak diunggah.
                </Text>
              </View>
            </View>

            <View>
              <View className="flex-row items-center justify-between">
                <View className="flex-row items-center gap-1.5">
                  <ScanFace size={16} color="#F59E0B" />
                  <Text className="text-[15px] font-bold text-white">Bentuk wajah</Text>
                </View>
                <Text className="text-[11px] text-white/55">Ketuk untuk tips</Text>
              </View>

              <ScrollView
                horizontal
                showsHorizontalScrollIndicator={false}
                className="mt-2.5 -mx-5 px-5">
                <View className="flex-row gap-2">
                  {FACE_SHAPES.map((shape) => {
                    const isSelected = selectedShape === shape.name;
                    return (
                      <Pressable
                        key={shape.name}
                        accessibilityRole="button"
                        accessibilityState={{ expanded: isSelected }}
                        onPress={() => setSelectedShape(isSelected ? null : shape.name)}
                        className={`flex-row items-center gap-2 rounded-xl border px-3 py-2.5 ${
                          isSelected ? 'border-gold bg-gold-soft' : 'border-ink-border bg-ink-card'
                        }`}>
                        <FaceShapeIcon
                          shape={shape.name}
                          size={20}
                          color={isSelected ? '#FBBF24' : '#E8EAF0'}
                        />
                        <Text className="text-[12.5px] font-semibold text-white">{shape.name}</Text>
                      </Pressable>
                    );
                  })}
                </View>
              </ScrollView>

              {activeShape ? (
                <View className="mt-2.5 rounded-xl bg-ink-soft px-3.5 py-3">
                  <Text className="text-[12px] leading-5 text-white/70">{activeShape.tip}</Text>
                </View>
              ) : null}
            </View>

            <View>
              <View className="flex-row items-center justify-between">
                <Text className="text-[15px] font-bold text-white">Tren potongan</Text>
                <Pressable
                  accessibilityRole="button"
                  onPress={() => router.push('/catalog')}
                  className="flex-row items-center gap-0.5 px-1 py-1">
                  <Text className="text-[12px] font-semibold text-gold">Katalog</Text>
                  <ChevronRight size={13} color="#F59E0B" />
                </Pressable>
              </View>

              <View className="mt-1">
                {TRENDING_HAIRSTYLES.map((style, index) => (
                  <View
                    key={style.id}
                    className={`flex-row items-center gap-3 py-3 ${
                      index > 0 ? 'border-t border-ink-border' : ''
                    }`}>
                    <View className="flex-1">
                      <Text className="text-[13.5px] font-semibold text-white">{style.name}</Text>
                      <Text className="mt-0.5 text-[11.5px] text-white/55">
                        {style.faceMatch}
                      </Text>
                    </View>
                    <View className="flex-row items-center gap-1 rounded-md bg-ink-soft px-2 py-1">
                      <Scissors size={10} color="#F59E0B" />
                      <Text className="text-[10.5px] font-semibold text-gold">{style.clipper}</Text>
                    </View>
                  </View>
                ))}
              </View>
            </View>
          </View>
        </ScrollView>
      </SafeAreaView>
    </View>
  );
}

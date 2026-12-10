import { useRouter } from 'expo-router';
import { Camera, Scissors } from 'lucide-react-native';
import { useState } from 'react';
import { Pressable, ScrollView, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

const CATEGORIES = ['Semua', 'Fade & Taper', 'Crop & Short', 'Medium & Layer', 'Buzz & Neat'];

const CATALOG_ITEMS = [
  {
    id: '1',
    name: 'Low Taper Fade',
    category: 'Fade & Taper',
    faces: ['Oval', 'Kotak', 'Bulat'],
    guard: 'Guard #1 - #2',
    desc: 'Fade halus di jambang dan leher.',
  },
  {
    id: '2',
    name: 'Textured French Crop',
    category: 'Crop & Short',
    faces: ['Kotak', 'Oval'],
    guard: 'Guard #1.5',
    desc: 'Poni bertekstur dengan sisi skin fade.',
  },
  {
    id: '3',
    name: 'Two-Block Undercut',
    category: 'Medium & Layer',
    faces: ['Lonjong', 'Diamond', 'Oval'],
    guard: 'Guard #3 - #4',
    desc: 'Sisi dicukur, bagian atas jatuh berlayer.',
  },
  {
    id: '4',
    name: 'Mid Drop Fade Pompadour',
    category: 'Fade & Taper',
    faces: ['Bulat', 'Kotak'],
    guard: 'Guard #0.5 - #2',
    desc: 'Fade melengkung dengan volume di atas.',
  },
  {
    id: '5',
    name: 'Military Buzz Cut',
    category: 'Buzz & Neat',
    faces: ['Oval', 'Kotak'],
    guard: 'Guard #2 (6 mm)',
    desc: 'Seragam pendek dengan garis hairline rapi.',
  },
  {
    id: '6',
    name: 'Modern Mullet Fade',
    category: 'Medium & Layer',
    faces: ['Oval', 'Diamond', 'Hati'],
    guard: 'Guard #2 taper',
    desc: 'Taper bersih, bagian belakang menjuntai.',
  },
];

export default function CatalogScreen() {
  const router = useRouter();
  const [activeCategory, setActiveCategory] = useState('Semua');

  const filteredItems =
    activeCategory === 'Semua'
      ? CATALOG_ITEMS
      : CATALOG_ITEMS.filter((item) => item.category === activeCategory);

  return (
    <View className="flex-1 bg-ink">
      <SafeAreaView edges={['top']} className="flex-1">
        <View className="flex-row items-baseline justify-between border-b border-ink-border px-5 py-3">
          <Text className="text-xl font-bold text-white">Katalog</Text>
          <Text className="text-[11px] text-white/55">{CATALOG_ITEMS.length} potongan</Text>
        </View>

        <View className="py-3">
          <ScrollView horizontal showsHorizontalScrollIndicator={false} className="px-5">
            <View className="flex-row gap-2">
              {CATEGORIES.map((cat) => {
                const isSelected = activeCategory === cat;
                return (
                  <Pressable
                    key={cat}
                    accessibilityRole="button"
                    accessibilityState={{ selected: isSelected }}
                    onPress={() => setActiveCategory(cat)}
                    className={`rounded-lg border px-3 py-1.5 ${
                      isSelected ? 'border-gold bg-gold' : 'border-ink-border bg-ink-card'
                    }`}>
                    <Text
                      className={`text-[12px] font-semibold ${
                        isSelected ? 'text-[#0B0D13]' : 'text-white/70'
                      }`}>
                      {cat}
                    </Text>
                  </Pressable>
                );
              })}
            </View>
          </ScrollView>
        </View>

        <ScrollView
          className="flex-1 px-5"
          showsVerticalScrollIndicator={false}
          contentContainerStyle={{ paddingBottom: 30 }}>
          {filteredItems.length === 0 ? (
            <Text className="mt-6 text-center text-[12.5px] text-white/55">
              Belum ada potongan di kategori ini.
            </Text>
          ) : (
            <View>
              {filteredItems.map((item) => (
                <View key={item.id} className="border-b border-ink-border pb-4 pt-1">
                  <View className="flex-row items-start justify-between gap-3">
                    <Text className="flex-1 text-[15px] font-semibold text-white">
                      {item.name}
                    </Text>
                    <View className="flex-row items-center gap-1 rounded-md bg-ink-soft px-2 py-1">
                      <Scissors size={10} color="#F59E0B" />
                      <Text className="text-[10.5px] font-semibold text-gold">{item.guard}</Text>
                    </View>
                  </View>

                  <Text className="mt-1 text-[12.5px] leading-5 text-white/60">{item.desc}</Text>

                  <View className="mt-2 flex-row flex-wrap items-center gap-1.5">
                    {item.faces.map((face) => (
                      <View key={face} className="rounded bg-white/[0.06] px-1.5 py-0.5">
                        <Text className="text-[10.5px] text-white/70">{face}</Text>
                      </View>
                    ))}
                  </View>
                </View>
              ))}
            </View>
          )}

          <View className="mt-5 rounded-xl border border-ink-border bg-ink-card p-4">
            <Text className="text-[13px] font-semibold text-white">
              Belum yakin pilih yang mana?
            </Text>
            <Text className="mt-1 text-[12px] leading-5 text-white/60">
              Scan wajah untuk rekomendasi otomatis.
            </Text>
            <Pressable
              accessibilityRole="button"
              onPress={() => router.push('/scan')}
              className="mt-3 flex-row items-center justify-center gap-1.5 self-start rounded-lg bg-gold px-3.5 py-2.5 active:opacity-90">
              <Camera size={14} color="#0B0D13" />
              <Text className="text-[12px] font-bold text-[#0B0D13]">Scan wajah</Text>
            </Pressable>
          </View>
        </ScrollView>
      </SafeAreaView>
    </View>
  );
}

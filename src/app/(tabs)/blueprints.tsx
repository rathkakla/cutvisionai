import { useRouter } from 'expo-router';
import { Camera, Scissors, X } from 'lucide-react-native';
import { useEffect, useState } from 'react';
import { Modal, Pressable, ScrollView, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

/** Data contoh: belum ada blueprint yang benar-benar tersimpan di perangkat. */
const EXAMPLE_BLUEPRINT = {
  title: 'Modern Mid Taper Fade',
  faceShape: 'Kotak (Square)',
  clipperSpecs: [
    { part: 'Bawah / tengkuk', guard: 'Guard #0.5 - #1' },
    { part: 'Samping / pelipis', guard: 'Guard #2 (6 mm)' },
    { part: 'Bagian atas', guard: 'Panjang 4 - 5 cm' },
  ],
  barberNotes:
    'Garis pelipis dibuat soft taper. Mahkota jangan dipotong terlalu pendek agar tetap bertekstur saat jatuh ke dahi. Finishing leher natural tanpa kotak kaku.',
};

export default function BlueprintsScreen() {
  const router = useRouter();
  const [showBarberModal, setShowBarberModal] = useState(false);
  const blueprint = EXAMPLE_BLUEPRINT;

  // Modal RN-web tidak menutup sendiri dengan Escape, jadi tangani di sini.
  useEffect(() => {
    if (!showBarberModal || typeof window === 'undefined') {
      return;
    }
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        setShowBarberModal(false);
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [showBarberModal]);

  return (
    <View className="flex-1 bg-ink">
      <SafeAreaView edges={['top']} className="flex-1">
        <View className="border-b border-ink-border px-5 py-3">
          <View className="flex-row items-center gap-2">
            <Text className="text-xl font-bold text-white">Blueprint</Text>
            <View className="rounded bg-ink-soft px-1.5 py-0.5">
              <Text className="text-[10px] font-semibold text-white/60">Contoh</Text>
            </View>
          </View>
          <Text className="mt-0.5 text-[11.5px] text-white/55">
            Belum ada blueprint tersimpan. Ini contoh tampilannya.
          </Text>
        </View>

        <ScrollView
          className="flex-1 px-5 pt-4"
          showsVerticalScrollIndicator={false}
          contentContainerStyle={{ paddingBottom: 30 }}>
          <View className="rounded-2xl border border-ink-border bg-ink-card p-5">
            <Text className="text-lg font-bold text-white">{blueprint.title}</Text>
            <Text className="mt-1 text-[12px] text-white/60">
              Bentuk wajah: <Text className="font-semibold text-gold">{blueprint.faceShape}</Text>
            </Text>

            <View className="mt-4 gap-2.5">
              {blueprint.clipperSpecs.map((item, idx) => (
                <View
                  key={item.part}
                  className={`flex-row items-center justify-between gap-3 ${
                    idx !== 0 ? 'border-t border-ink-border pt-2.5' : ''
                  }`}>
                  <Text className="flex-1 text-[12.5px] font-medium text-white/75">{item.part}</Text>
                  <Text className="text-[12.5px] font-bold text-gold">{item.guard}</Text>
                </View>
              ))}
            </View>

            <View className="mt-4 rounded-xl bg-ink-soft p-3.5">
              <Text className="text-[11px] text-white/55">Catatan untuk barber</Text>
              <Text className="mt-1 text-[12px] leading-5 text-white/75">
                {blueprint.barberNotes}
              </Text>
            </View>

            <Pressable
              accessibilityRole="button"
              onPress={() => setShowBarberModal(true)}
              className="mt-4 flex-row items-center justify-center gap-2 rounded-xl bg-gold py-3.5 active:opacity-90">
              <Scissors size={16} color="#0B0D13" strokeWidth={2.5} />
              <Text className="text-[13px] font-bold text-[#0B0D13]">Buka panduan barber</Text>
            </Pressable>
          </View>

          <View className="mt-5 flex-row items-center justify-between gap-3 rounded-2xl border border-ink-border bg-ink-card p-4">
            <Text className="flex-1 text-[12.5px] leading-5 text-white/60">
              Mau blueprint untuk potonganmu sendiri?
            </Text>
            <Pressable
              accessibilityRole="button"
              onPress={() => router.push('/scan')}
              className="flex-row items-center gap-1.5 rounded-lg border border-ink-border bg-ink-soft px-3 py-2">
              <Camera size={13} color="#F59E0B" />
              <Text className="text-[11.5px] font-semibold text-gold">Scan wajah</Text>
            </Pressable>
          </View>
        </ScrollView>

        <Modal
          visible={showBarberModal}
          animationType="slide"
          onRequestClose={() => setShowBarberModal(false)}>
          <View className="flex-1 bg-[#0B0D13]">
            <SafeAreaView edges={['top', 'bottom']} className="flex-1">
              <View className="flex-row items-center justify-between border-b border-white/10 px-5 pb-4 pt-2">
                <View className="flex-row items-center gap-2">
                  <Scissors size={20} color="#F59E0B" />
                  <Text className="text-base font-bold text-white">Panduan barber</Text>
                </View>
                <Pressable
                  accessibilityRole="button"
                  accessibilityLabel="Tutup panduan"
                  onPress={() => setShowBarberModal(false)}
                  className="h-9 w-9 items-center justify-center rounded-lg bg-white/10">
                  <X size={16} color="#FFFFFF" />
                </Pressable>
              </View>

              <ScrollView
                className="flex-1 px-5 pt-5"
                showsVerticalScrollIndicator={false}
                contentContainerStyle={{ paddingBottom: 24 }}>
                <Text className="text-[11px] text-white/55">Target potongan</Text>
                <Text className="mt-1 text-[28px] font-bold leading-9 text-white">
                  {blueprint.title}
                </Text>
                <Text className="mt-1 text-[12px] text-gold">{blueprint.faceShape}</Text>

                <View className="mt-5 gap-3 rounded-xl border border-ink-border bg-ink-card p-4">
                  {blueprint.clipperSpecs.map((item) => (
                    <View key={item.part} className="border-b border-white/10 pb-3">
                      <Text className="text-[11px] text-white/55">{item.part}</Text>
                      <Text className="mt-0.5 text-xl font-bold text-gold">{item.guard}</Text>
                    </View>
                  ))}
                  <View>
                    <Text className="text-[11px] text-white/55">Finishing</Text>
                    <Text className="mt-1 text-[13px] leading-6 text-white/80">
                      {blueprint.barberNotes}
                    </Text>
                  </View>
                </View>

                <Text className="mt-4 text-center text-[11px] text-white/55">
                  Tunjukkan layar ini sebelum gunting pertama.
                </Text>
              </ScrollView>
            </SafeAreaView>
          </View>
        </Modal>
      </SafeAreaView>
    </View>
  );
}

import {
  RotateCcw,
  Scissors,
  ShieldCheck,
} from 'lucide-react-native';
import { Alert, Pressable, ScrollView, Switch, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { useCutVision } from '@/context/cutvision-context';

export default function ProfileScreen() {
  const { clearSession, barberMode, setBarberMode } = useCutVision();

  const handleReset = () => {
    clearSession();
    Alert.alert('Selesai', 'Semua foto sementara dan hasil sesi telah dihapus dari memori.');
  };

  return (
    <View className="flex-1 bg-ink">
      <SafeAreaView edges={['top']} className="flex-1">
        <View className="border-b border-ink-border px-5 py-3">
          <Text className="text-xl font-bold text-white">Profil</Text>
          <Text className="mt-0.5 text-[11.5px] text-white/55">
            Pengaturan di perangkat ini.
          </Text>
        </View>

        <ScrollView
          className="flex-1 px-5 pt-4"
          showsVerticalScrollIndicator={false}
          contentContainerStyle={{ paddingBottom: 30 }}>
          {/* Mode barber: satu-satunya preferensi yang benar-benar tersimpan */}
          <View className="rounded-2xl border border-ink-border bg-ink-card p-4">
            <View className="flex-row items-center justify-between gap-3">
              <View className="flex-1 flex-row items-center gap-2.5">
                <View className="h-10 w-10 items-center justify-center rounded-lg bg-gold-soft">
                  <Scissors size={19} color="#F59E0B" />
                </View>
                <View className="flex-1">
                  <Text className="text-[14px] font-semibold text-white">Mode barber</Text>
                  <Text className="mt-0.5 text-[11.5px] leading-4 text-white/60">
                    Panduan teknis ukuran besar saat konsultasi di kursi.
                  </Text>
                </View>
              </View>
              <Switch
                value={barberMode}
                onValueChange={setBarberMode}
                trackColor={{ false: '#23293D', true: '#F59E0B' }}
                thumbColor="#FFFFFF"
              />
            </View>

            {barberMode ? (
              <Text className="mt-3 border-t border-ink-border pt-3 text-[11.5px] leading-4 text-white/60">
                Preferensi gaya jadi opsional. Hasil langsung menampilkan panduan barber.
              </Text>
            ) : null}
          </View>

          <View className="mt-5">
            <Text className="px-1 text-[12px] font-semibold text-white/55">Foto & data</Text>

            <View className="mt-2 rounded-2xl border border-ink-border bg-ink-card p-4">
              <View className="flex-row items-start gap-3">
                <ShieldCheck size={20} color="#2DD4BF" />
                <View className="flex-1">
                  <Text className="text-[13px] font-semibold text-white">
                    Foto tidak disimpan permanen
                  </Text>
                  <Text className="mt-0.5 text-[11.5px] leading-4 text-white/60">
                    Foto sesi ini hanya ada di memori perangkat.
                  </Text>
                </View>
              </View>

              <Pressable
                accessibilityRole="button"
                onPress={handleReset}
                className="mt-3 flex-row items-center justify-center gap-2 rounded-lg border border-danger/40 bg-danger-soft py-2.5 active:opacity-80">
                <RotateCcw size={14} color="#F43F5E" />
                <Text className="text-[12px] font-semibold text-danger">
                  Hapus foto & sesi
                </Text>
              </Pressable>
            </View>
          </View>
        </ScrollView>
      </SafeAreaView>
    </View>
  );
}

import { useRouter } from 'expo-router';
import {
  ArrowRight,
  Camera,
  Check,
  ChevronDown,
  ChevronUp,
  Eye,
  ScanFace,
  Scissors,
  ShieldCheck,
} from 'lucide-react-native';
import { useState } from 'react';
import { Pressable, ScrollView, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { BrandMark, Wordmark } from '@/components/brand';
import { PrimaryButton } from '@/components/primary-button';

const FEATURES = [
  { icon: ScanFace, title: 'Scan bentuk wajah' },
  { icon: Scissors, title: 'Ukuran clipper untuk barber' },
  { icon: Eye, title: 'Simulasi sebelum potong' },
];

const PRIVACY_POINTS = [
  'Pengukuran wajah dan tekstur rambut berjalan di perangkat.',
  'Gemini hanya menerima angka bentuk wajah, bukan foto.',
  'Hapus foto kapan saja lewat Profil.',
];

export default function WelcomeScreen() {
  const router = useRouter();
  const [consented, setConsented] = useState(false);
  const [showPrivacyDetails, setShowPrivacyDetails] = useState(false);

  return (
    <View className="flex-1 bg-ink">
      <SafeAreaView edges={['top', 'bottom']} className="flex-1">
        <ScrollView
          className="flex-1"
          showsVerticalScrollIndicator={false}
          contentContainerStyle={{ flexGrow: 1 }}>
          <View className="w-full max-w-md flex-1 justify-between self-center px-5 pb-6 pt-6">
            <View>
              <View className="items-center">
                <BrandMark size={64} />
                <View className="mt-4">
                  <Wordmark size="lg" />
                </View>

                <Text className="mt-5 text-center text-2xl font-bold leading-8 tracking-tight text-white">
                  Potong rambut tanpa tebak-tebakan
                </Text>
                <Text className="mt-2 px-2 text-center text-[13px] leading-5 text-white/60">
                  Rekomendasi dari bentuk wajahmu, plus ukuran clipper untuk barber.
                </Text>
              </View>

              <View className="mt-6 rounded-2xl border border-ink-border bg-ink-card px-4">
                {FEATURES.map((item, index) => {
                  const Icon = item.icon;
                  return (
                    <View
                      key={item.title}
                      className={`flex-row items-center gap-3 py-3.5 ${
                        index > 0 ? 'border-t border-ink-border' : ''
                      }`}>
                      <Icon size={17} color="#F59E0B" />
                      <Text className="text-[13px] font-semibold text-white">{item.title}</Text>
                    </View>
                  );
                })}
              </View>

              <View className="mt-4 rounded-2xl border border-ink-border bg-ink-card p-4">
                <Pressable
                  accessibilityRole="button"
                  accessibilityState={{ expanded: showPrivacyDetails }}
                  onPress={() => setShowPrivacyDetails((prev) => !prev)}
                  className="flex-row items-center justify-between">
                  <View className="flex-1 flex-row items-center gap-2.5">
                    <ShieldCheck size={18} color="#2DD4BF" />
                    <View className="flex-1">
                      <Text className="text-[13px] font-semibold text-white">Privasi</Text>
                      <Text className="mt-0.5 text-[11.5px] text-white/60">
                        Foto tidak diunggah untuk analisis.
                      </Text>
                    </View>
                  </View>
                  {showPrivacyDetails ? (
                    <ChevronUp size={16} color="#A0A5B5" />
                  ) : (
                    <ChevronDown size={16} color="#A0A5B5" />
                  )}
                </Pressable>

                {showPrivacyDetails && (
                  <View className="mt-3 gap-2 border-t border-ink-border pt-3">
                    {PRIVACY_POINTS.map((point) => (
                      <View key={point} className="flex-row gap-2">
                        <View className="mt-1.5 h-1.5 w-1.5 rounded-full bg-gold" />
                        <Text className="flex-1 text-[11.5px] leading-4 text-white/70">
                          {point}
                        </Text>
                      </View>
                    ))}
                  </View>
                )}
              </View>
            </View>

            <View className="mt-5">
              <Pressable
                accessibilityRole="checkbox"
                accessibilityState={{ checked: consented }}
                accessibilityLabel="Setuju foto wajah diproses untuk analisis dan simulasi"
                onPress={() => setConsented((current) => !current)}
                className={`flex-row items-center gap-3 rounded-xl border p-3.5 ${
                  consented ? 'border-gold/40 bg-gold-soft' : 'border-ink-border bg-ink-card'
                }`}>
                <View
                  className={`h-5 w-5 items-center justify-center rounded border ${
                    consented ? 'border-gold bg-gold' : 'border-white/30 bg-transparent'
                  }`}>
                  {consented ? <Check size={13} color="#0B0D13" strokeWidth={3.5} /> : null}
                </View>
                <Text className="flex-1 text-[12px] font-medium leading-4 text-white/80">
                  Saya setuju foto wajah diproses untuk analisis dan simulasi.
                </Text>
              </Pressable>

              <PrimaryButton
                label="Mulai scan wajah"
                icon={<Camera size={18} color={consented ? '#0B0D13' : '#64748B'} />}
                disabled={!consented}
                onPress={() => router.push('/scan')}
                style={{ marginTop: 12 }}
                caption={consented ? undefined : 'Centang persetujuan dulu.'}
              />

              <Pressable
                accessibilityRole="button"
                onPress={() => router.push('/home')}
                className="mt-3 flex-row items-center justify-center gap-2 rounded-xl border border-ink-border bg-ink-card py-3 active:bg-ink-soft">
                <Text className="text-[12px] font-semibold text-white/80">Lihat dashboard</Text>
                <ArrowRight size={14} color="#F59E0B" />
              </Pressable>
            </View>
          </View>
        </ScrollView>
      </SafeAreaView>
    </View>
  );
}

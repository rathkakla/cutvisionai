import { Maximize2, Scissors, X } from 'lucide-react-native';
import { useEffect } from 'react';
import { Modal, Pressable, ScrollView, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

export interface FaceRatios {
  lengthToWidth: number;
  foreheadToCheek: number;
  jawToCheek: number;
}

interface BarberBriefProps {
  styleName: string;
  faceShape: string;
  hairTypeLabel: string;
  guide: string;
  ratios?: FaceRatios | null;
  /** Dipakai di mode barber: teks lebih besar + tombol layar penuh. */
  emphasis?: boolean;
  onExpand?: () => void;
}

function RatioRow({ label, value }: { label: string; value: number }) {
  return (
    <View className="flex-1 items-center rounded-lg bg-white/[0.04] px-2 py-2">
      <Text className="text-[10px] font-medium text-white/60">{label}</Text>
      <Text className="mt-0.5 text-[15px] font-bold text-white">{value.toFixed(2)}×</Text>
    </View>
  );
}

function MetaChips({ faceShape, hairTypeLabel }: { faceShape: string; hairTypeLabel: string }) {
  return (
    <View className="flex-row flex-wrap gap-2">
      <View className="rounded-md bg-white/[0.06] px-2.5 py-1">
        <Text className="text-[11px] font-medium text-white/75">Bentuk: {faceShape}</Text>
      </View>
      <View className="rounded-md bg-white/[0.06] px-2.5 py-1">
        <Text className="text-[11px] font-medium text-white/75">Rambut: {hairTypeLabel}</Text>
      </View>
    </View>
  );
}

/**
 * Kartu panduan cukur yang bisa dibaca barber dari layar HP.
 *
 * Di mode barber kartu ini dinaikkan ke atas halaman dan teksnya diperbesar,
 * karena yang membaca adalah barber di kursi cukur, bukan pelanggan.
 */
export function BarberBriefCard({
  styleName,
  faceShape,
  hairTypeLabel,
  guide,
  ratios,
  emphasis = false,
  onExpand,
}: BarberBriefProps) {
  return (
    <View className={`rounded-2xl border border-ink-border bg-ink-card ${emphasis ? 'p-5' : 'p-4'}`}>
      <View className="flex-row items-center gap-2.5">
        <View className="h-9 w-9 items-center justify-center rounded-lg bg-gold-soft">
          <Scissors size={17} color="#F59E0B" />
        </View>
        <View className="flex-1">
          <Text className={`font-bold text-white ${emphasis ? 'text-[17px]' : 'text-[14px]'}`}>
            Panduan untuk barber
          </Text>
          <Text className="mt-0.5 text-[11px] text-white/55">
            {emphasis ? 'Tunjukkan layar ini di kursi cukur.' : 'Bagian teknis untuk konsultasi.'}
          </Text>
        </View>
      </View>

      {emphasis ? (
        <View className="mt-4 gap-1.5">
          <Text className="text-[11px] text-white/55">Target potongan</Text>
          <Text className="text-[22px] font-bold leading-7 text-white">{styleName}</Text>
          <MetaChips faceShape={faceShape} hairTypeLabel={hairTypeLabel} />
        </View>
      ) : null}

      <Text
        className={
          emphasis
            ? 'mt-4 text-[15px] leading-7 text-white/85'
            : 'mt-3 text-[12.5px] leading-6 text-white/75'
        }>
        {guide}
      </Text>

      {ratios ? (
        <View className="mt-3">
          <Text className="mb-1.5 text-[11px] text-white/55">Rasio wajah</Text>
          <View className="flex-row gap-2">
            <RatioRow label="Panjang / lebar" value={ratios.lengthToWidth} />
            <RatioRow label="Dahi / pipi" value={ratios.foreheadToCheek} />
            <RatioRow label="Rahang / pipi" value={ratios.jawToCheek} />
          </View>
        </View>
      ) : null}

      {emphasis && onExpand ? (
        <Pressable
          accessibilityRole="button"
          onPress={onExpand}
          className="mt-4 flex-row items-center justify-center gap-2 rounded-xl bg-gold px-4 py-3">
          <Maximize2 size={14} color="#0B0D13" />
          <Text className="text-[12.5px] font-bold text-ink">Layar penuh</Text>
        </Pressable>
      ) : null}
    </View>
  );
}

interface BarberBriefModalProps extends BarberBriefProps {
  visible: boolean;
  onClose: () => void;
}

/**
 * Versi layar penuh: kontras tinggi, teks besar, angka rasio ditampilkan.
 * Dipakai saat mode barber aktif supaya bisa disodorkan langsung ke barber.
 */
export function BarberBriefModal({
  visible,
  onClose,
  styleName,
  faceShape,
  hairTypeLabel,
  guide,
  ratios,
}: BarberBriefModalProps) {
  // Modal RN-web tidak menutup sendiri dengan Escape, jadi tangani di sini.
  useEffect(() => {
    if (!visible || typeof window === 'undefined') {
      return;
    }
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        onClose();
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [visible, onClose]);

  return (
    <Modal visible={visible} animationType="slide" onRequestClose={onClose}>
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
              onPress={onClose}
              className="h-9 w-9 items-center justify-center rounded-lg bg-white/10">
              <X size={16} color="#FFFFFF" />
            </Pressable>
          </View>

          <ScrollView
            className="flex-1 px-5 pt-5"
            showsVerticalScrollIndicator={false}
            contentContainerStyle={{ paddingBottom: 24 }}>
            <Text className="text-[11px] text-white/55">Target potongan</Text>
            <Text className="mt-1 text-[28px] font-bold leading-9 text-white">{styleName}</Text>

            <View className="mt-3">
              <MetaChips faceShape={faceShape} hairTypeLabel={hairTypeLabel} />
            </View>

            {ratios ? (
              <View className="mt-5 flex-row gap-2">
                <RatioRow label="Panjang / lebar" value={ratios.lengthToWidth} />
                <RatioRow label="Dahi / pipi" value={ratios.foreheadToCheek} />
                <RatioRow label="Rahang / pipi" value={ratios.jawToCheek} />
              </View>
            ) : null}

            <View className="mt-5 rounded-xl border border-ink-border bg-ink-card p-4">
              <Text className="text-[11px] text-white/55">Instruksi teknis</Text>
              <Text className="mt-2 text-[16px] leading-8 text-white/90">{guide}</Text>
            </View>

            <Text className="mt-4 text-center text-[11px] leading-5 text-white/55">
              Saran, bukan diagnosis. Cek hasilnya di depan cermin.
            </Text>
          </ScrollView>
        </SafeAreaView>
      </View>
    </Modal>
  );
}

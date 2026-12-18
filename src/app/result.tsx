import { useLocalSearchParams, useRouter } from 'expo-router';
import {
  ChevronDown,
  ChevronUp,
  FileText,
  ScanFace,
  Scissors,
  Trash2,
} from 'lucide-react-native';
import { useCallback, useEffect, useRef, useState } from 'react';
import { Pressable, ScrollView, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { Wordmark } from '@/components/brand';
import { BarberBriefCard, BarberBriefModal } from '@/components/barber-brief';
import { HairColorPicker } from '@/components/hair-color-picker';
import { PrimaryButton } from '@/components/primary-button';
import { SectionHeading } from '@/components/section-heading';
import { TryOnPreview } from '@/components/try-on-preview';
import { useCutVision } from '@/context/cutvision-context';
import { getHairColorPromptLabel, getHairTypeLabel } from '@/data/hairstyles';
import { formatHordeProgress } from '@/lib/horde-progress';
import { readPhotoAsBase64 } from '@/lib/image';
import { releasePickedPhotos } from '@/lib/photo-picker';
import { useSkinTone } from '@/lib/use-skin-tone';
import { clearSkinToneCache } from '@/services/skinTone';
import {
  TryOnError,
  generateVirtualTryOn,
  isTryOnCloudflare,
  isTryOnHorde,
  isTryOnMock,
  pickTryOnAspectRatio,
  type HordeProgress,
} from '@/services/tryOnService';

/** `?style=1` dari layar filter dipakai untuk membuka gaya yang dipilih. */
function parseStyleIndex(value: string | string[] | undefined): number | null {
  const raw = Array.isArray(value) ? value[0] : value;
  if (!raw) {
    return null;
  }
  const parsed = Number.parseInt(raw, 10);
  return Number.isFinite(parsed) && parsed >= 0 ? parsed : null;
}

export default function ResultScreen() {
  const router = useRouter();
  const params = useLocalSearchParams<{ style?: string; at?: string }>();
  const styleParam = Array.isArray(params.style) ? params.style[0] : params.style;
  const atParam = Array.isArray(params.at) ? params.at[0] : params.at;
  const {
    photo,
    hairType,
    hairColor,
    preference,
    barberMode,
    analysis,
    recommendation,
    tryOnImages: sharedTryOn,
    setTryOnImage,
    setHairColor,
    clearTryOnImages,
    clearSession,
  } = useCutVision();
  const [selectedIndex, setSelectedIndex] = useState(() => parseStyleIndex(styleParam) ?? 0);
  const [promptOpen, setPromptOpen] = useState(false);
  const [barberSheetOpen, setBarberSheetOpen] = useState(false);
  // Layar ini bisa sudah terbuka di belakang /live; param `style` memindahkan tab.
  // Penyesuaian dilakukan saat render (bukan di efek) supaya tidak memicu render berantai.
  const [styleSyncKey, setStyleSyncKey] = useState<string | null>(null);
  const currentStyleKey = `${styleParam ?? ''}:${atParam ?? ''}`;
  if (styleSyncKey !== currentStyleKey) {
    setStyleSyncKey(currentStyleKey);
    const next = parseStyleIndex(styleParam);
    if (next !== null) {
      setSelectedIndex(next);
      setPromptOpen(false);
    }
  }

  // Cache sesi: index gaya → gambar hasil render. Disimpan di state + ref supaya
  // pindah tab tidak memicu render ulang, dan reset bisa mengosongkannya seketika.
  const [tryOnImages, setTryOnImages] = useState<Record<number, string>>({});
  const [tryOnLoading, setTryOnLoading] = useState<Record<number, boolean>>({});
  const [tryOnErrors, setTryOnErrors] = useState<Record<number, string>>({});
  const [tryOnProgress, setTryOnProgress] = useState<Record<number, HordeProgress>>({});

  const base64CacheRef = useRef<{ uri: string; promise: Promise<string> } | null>(null);
  const tryOnCacheRef = useRef<Record<number, string>>({});
  const tryOnInFlightRef = useRef<Set<number>>(new Set());
  const abortControllersRef = useRef<Map<number, AbortController>>(new Map());
  const sessionTokenRef = useRef(0);

  // Undertone kulit menandai warna rambut yang menyatu dengan wajah. `null`
  // berarti belum diketahui (native belum bisa membaca piksel foto), dan
  // pemilih warna tetap berfungsi tanpa penanda.
  const skinTone = useSkinTone(photo?.uri);

  const requestTryOn = useCallback(
    async (index: number, force = false) => {
      if (!photo || !recommendation) {
        return;
      }

      const style = recommendation.rekomendasi[index];
      if (!style) {
        return;
      }
      if (!force && (tryOnCacheRef.current[index] || sharedTryOn[index])) {
        return;
      }
      if (tryOnInFlightRef.current.has(index)) {
        return;
      }

      const token = sessionTokenRef.current;
      const controller = new AbortController();

      tryOnInFlightRef.current.add(index);
      abortControllersRef.current.set(index, controller);
      setTryOnLoading((current) => ({ ...current, [index]: true }));
      setTryOnProgress((current) => {
        if (!(index in current)) {
          return current;
        }
        const next = { ...current };
        delete next[index];
        return next;
      });
      setTryOnErrors((current) => {
        if (!(index in current)) {
          return current;
        }
        const next = { ...current };
        delete next[index];
        return next;
      });

      try {
        if (base64CacheRef.current?.uri !== photo.uri) {
          const promise = readPhotoAsBase64(photo.uri).catch((error: unknown) => {
            base64CacheRef.current = null;
            throw error;
          });
          base64CacheRef.current = { uri: photo.uri, promise };
        }

        const base64 = await base64CacheRef.current.promise;
        const image = await generateVirtualTryOn(base64, style.namaGaya, style.promptVisual, {
          signal: controller.signal,
          aspectRatio: pickTryOnAspectRatio(photo.width, photo.height),
          hairColor: hairColor ? getHairColorPromptLabel(hairColor) : null,
          onProgress: (progress) =>
            setTryOnProgress((current) =>
              token === sessionTokenRef.current ? { ...current, [index]: progress } : current,
            ),
        });

        if (token !== sessionTokenRef.current) {
          return;
        }

        tryOnCacheRef.current[index] = image;
        setTryOnImage(index, image);
        setTryOnImages((current) => ({ ...current, [index]: image }));
      } catch (error) {
        if (token !== sessionTokenRef.current) {
          return;
        }
        const message =
          error instanceof TryOnError
            ? error.message
            : 'Foto gagal disiapkan untuk simulasi. Coba lagi.';
        setTryOnErrors((current) => ({ ...current, [index]: message }));
      } finally {
        tryOnInFlightRef.current.delete(index);
        if (abortControllersRef.current.get(index) === controller) {
          abortControllersRef.current.delete(index);
        }
        if (token === sessionTokenRef.current) {
          setTryOnLoading((current) => {
            if (!(index in current)) {
              return current;
            }
            const next = { ...current };
            delete next[index];
            return next;
          });
          setTryOnProgress((current) => {
            if (!(index in current)) {
              return current;
            }
            const next = { ...current };
            delete next[index];
            return next;
          });
        }
      }
    },
    [photo, recommendation, hairColor, sharedTryOn, setTryOnImage],
  );

  // Warna rambut mengubah hasil render, jadi simulasi lama tidak boleh tetap
  // tampil seolah dibuat dengan warna tersebut. Cache dikosongkan lebih dulu,
  // lalu efek di bawah meminta ulang gaya yang sedang aktif.
  const lastColorRef = useRef(hairColor);

  useEffect(() => {
    if (lastColorRef.current === hairColor) {
      return;
    }
    lastColorRef.current = hairColor;

    sessionTokenRef.current += 1;
    abortControllersRef.current.forEach((controller) => controller.abort());
    abortControllersRef.current.clear();
    tryOnInFlightRef.current.clear();
    tryOnCacheRef.current = {};
    clearTryOnImages();

    setTryOnImages({});
    setTryOnErrors({});
    setTryOnLoading({});
    setTryOnProgress({});
  }, [hairColor, clearTryOnImages]);

  // Simulasi dibuat hanya saat pengguna menekan tombol render. Membuka layar
  // ini tidak boleh memotong saldo render tanpa persetujuan.

  // Batalkan request yang masih jalan kalau pengguna meninggalkan layar.
  useEffect(
    () => () => {
      abortControllersRef.current.forEach((controller) => controller.abort());
      abortControllersRef.current.clear();
    },
    [],
  );

  useEffect(() => {
    if (!photo) {
      router.replace('/');
      return;
    }
    // Tipe rambut tidak wajib: deteksi otomatis bisa gagal, dan analisis tetap
    // berjalan dengan bentuk wajah saja.
    if (!preference && !barberMode) {
      router.replace('/scan');
      return;
    }
    if (!recommendation) {
      router.replace('/analyzing');
    }
  }, [photo, preference, barberMode, recommendation, router]);

  if (!photo || (!preference && !barberMode) || !recommendation) {
    return <View className="flex-1 bg-ink" />;
  }

  const styles = recommendation.rekomendasi;
  const activeIndex = Math.min(selectedIndex, styles.length - 1);
  const selected = styles[activeIndex] ?? styles[0];
  const hairLabel = hairType ? getHairTypeLabel(hairType) : 'tidak terdeteksi';
  const faceShape = analysis?.faceShape || recommendation.bentukWajah || 'Oval';
  const tryOnIsMock = isTryOnMock();
  const tryOnIsHorde = isTryOnHorde();
  const tryOnIsCloudflare = isTryOnCloudflare();
  const sourceLabel =
    analysis?.source === 'mediapipe' ? '478 landmark MediaPipe' : 'Estimasi perangkat';
  const ratios = analysis?.source === 'mediapipe' ? analysis.measurements.ratios : null;

  const handleReset = () => {
    // Hentikan render yang masih jalan, lalu hapus foto asli dan seluruh cache
    // simulasi dari memori sebelum kembali ke layar awal.
    sessionTokenRef.current += 1;
    abortControllersRef.current.forEach((controller) => controller.abort());
    abortControllersRef.current.clear();
    tryOnInFlightRef.current.clear();
    tryOnCacheRef.current = {};
    base64CacheRef.current = null;
    clearTryOnImages();
    setTryOnImages({});
    setTryOnErrors({});
    setTryOnLoading({});
    setTryOnProgress({});
    // Di web, foto galeri berupa object URL; lepaskan blob-nya supaya memori browser
    // benar-benar bersih setelah sesi dihapus.
    releasePickedPhotos();
    clearSkinToneCache();
    clearSession();
    router.replace('/');
  };

  return (
    <View className="flex-1 bg-ink">
      <SafeAreaView edges={['top', 'bottom']} className="flex-1">
        <ScrollView
          className="flex-1"
          showsVerticalScrollIndicator={false}
          contentContainerStyle={{ paddingBottom: 28 }}>
          <View className="w-full max-w-lg self-center px-6">
            <View className="flex-row items-center justify-between pt-2">
              <Wordmark size="sm" />
              {barberMode ? (
                <View className="flex-row items-center gap-1.5 rounded-md bg-gold px-2 py-1">
                  <Scissors size={11} color="#0B0D13" />
                  <Text className="text-[10px] font-bold text-ink">Mode barber</Text>
                </View>
              ) : null}
            </View>

            <View className="mt-5 items-center">
              <Text className="text-[12px] font-medium text-gold">
                Bentuk wajah {faceShape} · Rambut {hairLabel}
              </Text>
              <Text className="mt-3 text-center text-[24px] font-bold leading-8 text-white">
                Ini yang paling pas{'\n'}buat kamu
              </Text>
              <View className="mt-3 flex-row items-center gap-1.5">
                <View
                  className={`h-1.5 w-1.5 rounded-full ${
                    analysis?.source === 'mediapipe' ? 'bg-emerald-400' : 'bg-white/35'
                  }`}
                />
                <Text className="text-[10.5px] text-white/55">{sourceLabel}</Text>
              </View>
            </View>

            {barberMode ? (
              <View className="mt-6">
                <BarberBriefCard
                  emphasis
                  styleName={selected.namaGaya}
                  faceShape={faceShape}
                  hairTypeLabel={hairLabel}
                  guide={selected.panduanBarber}
                  ratios={ratios}
                  onExpand={() => setBarberSheetOpen(true)}
                />
              </View>
            ) : null}

            <View className="mt-6">
              <SectionHeading
                title="Simulasi"
                hint={
                  tryOnIsMock
                    ? 'Mode contoh, bukan fotomu.'
                    : tryOnIsCloudflare
                      ? 'Gratis, render beberapa detik.'
                      : tryOnIsHorde
                        ? 'Gratis, antre beberapa menit.'
                        : 'Tiap render memakai pollen.'
                }
              />
              <View className="mt-3">
                <HairColorPicker
                  value={hairColor}
                  onChange={setHairColor}
                  undertone={skinTone?.undertone ?? null}
                  disabled={Object.keys(tryOnLoading).length > 0}
                />
              </View>
              <View className="mt-3">
                <TryOnPreview
                  photoUri={photo.uri}
                  variantIndex={activeIndex}
                  styleName={selected.namaGaya}
                  resultUri={tryOnImages[activeIndex] ?? sharedTryOn[activeIndex] ?? null}
                  isGenerating={Boolean(tryOnLoading[activeIndex])}
                  isMock={tryOnIsMock}
                  pendingHint={
                    tryOnIsMock
                      ? 'Gambar contoh, tanpa biaya.'
                      : tryOnIsCloudflare
                        ? 'Sekitar 5 detik, gratis.'
                        : tryOnIsHorde
                          ? 'Antre beberapa menit.'
                          : '1 permintaan Pollinations.'
                  }
                  progressText={formatHordeProgress(tryOnProgress[activeIndex] ?? null)}
                  errorMessage={tryOnErrors[activeIndex] ?? null}
                  onGenerate={() => {
                    void requestTryOn(activeIndex);
                  }}
                  onRetry={() => {
                    void requestTryOn(activeIndex, true);
                  }}
                />
              </View>
              <Pressable
                accessibilityRole="button"
                onPress={() => router.push('/live')}
                className="mt-3 min-h-[48px] flex-row items-center justify-center gap-2 rounded-xl border border-ink-border bg-ink-card active:bg-ink-soft">
                <ScanFace size={16} color="#F59E0B" />
                <Text className="text-[12px] font-bold text-gold">Coba filter rambut</Text>
              </Pressable>
            </View>

            <View className="mt-6">
              <SectionHeading title="Pilih gaya" />
              <View className="mt-3 flex-row gap-2">
                {styles.map((style, index) => {
                  const isSelected = index === activeIndex;

                  return (
                    <Pressable
                      key={`${style.namaGaya}-${index}`}
                      accessibilityRole="tab"
                      accessibilityState={{ selected: isSelected }}
                      onPress={() => {
                        setSelectedIndex(index);
                        setPromptOpen(false);
                      }}
                      className={`flex-1 rounded-xl border px-2.5 py-3 ${
                        isSelected ? 'border-gold bg-gold' : 'border-ink-border bg-ink-card'
                      }`}>
                      <Text
                        className={`text-[9.5px] font-semibold ${
                          isSelected ? 'text-ink/60' : 'text-white/50'
                        }`}>
                        Gaya {index + 1}
                      </Text>
                      <Text
                        numberOfLines={2}
                        className={`mt-1 text-[12px] font-bold leading-4 ${
                          isSelected ? 'text-ink' : 'text-white/85'
                        }`}>
                        {style.namaGaya}
                      </Text>
                    </Pressable>
                  );
                })}
              </View>
            </View>

            <View className="mt-5 rounded-2xl border border-ink-border bg-ink-card p-4">
              <Text className="text-[13.5px] font-bold text-white">Kenapa cocok</Text>
              <Text className="mt-2 text-[12.5px] leading-6 text-white/75">
                {selected.alasanCocok}
              </Text>
            </View>

            {!barberMode ? (
              <View className="mt-4">
                <BarberBriefCard
                  styleName={selected.namaGaya}
                  faceShape={faceShape}
                  hairTypeLabel={hairLabel}
                  guide={selected.panduanBarber}
                />
              </View>
            ) : null}

            <View className="mt-4 rounded-2xl border border-ink-border bg-ink-card">
              <Pressable
                accessibilityRole="button"
                accessibilityState={{ expanded: promptOpen }}
                onPress={() => setPromptOpen((open) => !open)}
                className="flex-row items-center gap-3 p-4">
                <View className="h-9 w-9 items-center justify-center rounded-lg bg-gold-soft">
                  <FileText size={16} color="#F59E0B" />
                </View>
                <View className="flex-1">
                  <Text className="text-[12.5px] font-semibold text-white">Prompt simulasi</Text>
                </View>
                {promptOpen ? (
                  <ChevronUp size={16} color="#FFFFFF80" />
                ) : (
                  <ChevronDown size={16} color="#FFFFFF80" />
                )}
              </Pressable>

              {promptOpen ? (
                <View className="px-4 pb-4">
                  <View className="rounded-xl border border-ink-border bg-ink-soft p-3.5">
                    <Text selectable className="text-[11px] leading-5 text-white/70">
                      {selected.promptVisual}
                    </Text>
                  </View>
                </View>
              ) : null}
            </View>

            <View className="mt-6">
              <PrimaryButton
                variant="danger"
                label="Hapus foto & ulangi"
                icon={<Trash2 size={16} color="#E5484D" />}
                onPress={handleReset}
              />
            </View>

            <Text className="mt-4 text-center text-[10.5px] leading-4 text-white/50">
              Saran, bukan diagnosis. Hasil akhir di tangan barber.
            </Text>
          </View>
        </ScrollView>
      </SafeAreaView>

      <BarberBriefModal
        visible={barberSheetOpen}
        onClose={() => setBarberSheetOpen(false)}
        styleName={selected.namaGaya}
        faceShape={faceShape}
        hairTypeLabel={hairLabel}
        guide={selected.panduanBarber}
        ratios={ratios}
      />
    </View>
  );
}

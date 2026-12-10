import { Image } from 'expo-image';
import { X } from 'lucide-react-native';
import { useEffect, useRef, useState } from 'react';
import { ActivityIndicator, Pressable, ScrollView, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { HairLive } from '@/components/hair3d/hair-live';
import { ScreenHeader } from '@/components/screen-header';
import { useCutVision } from '@/context/cutvision-context';
import { getHairColorPromptLabel } from '@/data/hairstyles';
import { formatHordeProgress } from '@/lib/horde-progress';
import { readPhotoAsBase64 } from '@/lib/image';
import {
  TryOnError,
  generateVirtualTryOn,
  isTryOnHorde,
  pickTryOnAspectRatio,
  type HordeProgress,
} from '@/services/tryOnService';

/**
 * Filter live: warna rambut diterapkan langsung ke kamera, sedangkan gaya
 * rekomendasi ditampilkan sebagai render AI di area kamera. Render dibuat hanya
 * saat gaya diketuk, lalu disimpan di context supaya layar hasil memakainya ulang.
 */
export default function LiveScreen() {
  const {
    photo,
    recommendation,
    hairColor,
    setHairColor,
    tryOnImages: previews,
    setTryOnImage,
  } = useCutVision();
  const styles = recommendation?.rekomendasi ?? [];

  const [previewIndex, setPreviewIndex] = useState<number | null>(null);
  const [loadingIndex, setLoadingIndex] = useState<number | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [progress, setProgress] = useState<HordeProgress | null>(null);
  const tryOnIsHorde = isTryOnHorde();

  const abortRef = useRef<AbortController | null>(null);
  const base64Ref = useRef<{ uri: string; promise: Promise<string> } | null>(null);
  const lastColorRef = useRef(hairColor);

  // Warna baru membatalkan render lama (context juga mengosongkan cache-nya).
  useEffect(() => {
    if (lastColorRef.current === hairColor) {
      return;
    }
    lastColorRef.current = hairColor;
    abortRef.current?.abort();
    abortRef.current = null;
    setPreviewIndex(null);
    setLoadingIndex(null);
    setError(null);
  }, [hairColor]);

  useEffect(
    () => () => {
      abortRef.current?.abort();
    },
    [],
  );

  const activeStyle = previewIndex !== null ? styles[previewIndex] : undefined;
  const previewUri = previewIndex !== null ? previews[previewIndex] : undefined;

  const requestPreview = async (index: number) => {
    const style = styles[index];
    if (!photo || !style) {
      return;
    }

    setPreviewIndex(index);
    setError(null);
    setProgress(null);

    if (previews[index]) {
      setLoadingIndex(null);
      return;
    }

    abortRef.current?.abort();
    const controller = new AbortController();
    abortRef.current = controller;
    setLoadingIndex(index);

    try {
      if (base64Ref.current?.uri !== photo.uri) {
        const promise = readPhotoAsBase64(photo.uri).catch((readError: unknown) => {
          base64Ref.current = null;
          throw readError;
        });
        base64Ref.current = { uri: photo.uri, promise };
      }

      const base64 = await base64Ref.current.promise;
      const image = await generateVirtualTryOn(base64, style.namaGaya, style.promptVisual, {
        signal: controller.signal,
        aspectRatio: pickTryOnAspectRatio(photo.width, photo.height),
        hairColor: hairColor ? getHairColorPromptLabel(hairColor) : null,
        onProgress: (next) => {
          if (!controller.signal.aborted) {
            setProgress(next);
          }
        },
      });

      if (controller.signal.aborted) {
        return;
      }

      setTryOnImage(index, image);
      setProgress(null);
      setLoadingIndex((current) => (current === index ? null : current));
    } catch (requestError) {
      if (controller.signal.aborted) {
        return;
      }
      setProgress(null);
      setError(
        requestError instanceof TryOnError
          ? requestError.message
          : 'Foto gagal disiapkan untuk render. Coba lagi.',
      );
      setLoadingIndex((current) => (current === index ? null : current));
    }
  };

  const closePreview = () => {
    abortRef.current?.abort();
    abortRef.current = null;
    setPreviewIndex(null);
    setLoadingIndex(null);
    setError(null);
    setProgress(null);
  };

  const overlay =
    previewIndex !== null && activeStyle ? (
      <View className="absolute inset-0 overflow-hidden bg-black">
        {previewUri ? (
          <Image
            source={{ uri: previewUri }}
            style={{ position: 'absolute', top: 0, right: 0, bottom: 0, left: 0 }}
            contentFit="contain"
            transition={180}
          />
        ) : null}

        {loadingIndex === previewIndex ? (
          <View className="absolute inset-0 items-center justify-center bg-black/80 px-6">
            <ActivityIndicator size="small" color="#F59E0B" />
            <Text className="mt-3 text-center text-[12.5px] font-semibold text-white">
              {formatHordeProgress(progress) ?? 'Membuat render gaya ini'}
            </Text>
            <Text className="mt-1 text-center text-[11px] text-white/55">
              {tryOnIsHorde
                ? 'Gratis lewat GPU relawan. Antre bisa beberapa menit, jangan tutup layar ini.'
                : 'Biasanya 5-30 detik.'}
            </Text>
          </View>
        ) : null}

        {error ? (
          <View className="absolute inset-0 items-center justify-center bg-black/80 px-5">
            <View className="w-full rounded-2xl border border-white/15 bg-[#1A1414] p-4">
              <Text className="text-[12.5px] font-bold text-white">Render belum berhasil</Text>
              <Text className="mt-1.5 text-[11px] leading-5 text-white/60">{error}</Text>
              <Pressable
                accessibilityRole="button"
                onPress={() => {
                  void requestPreview(previewIndex);
                }}
                className="mt-3 min-h-[44px] items-center justify-center rounded-xl bg-gold px-3">
                <Text className="text-[11.5px] font-extrabold text-ink">Coba Lagi</Text>
              </Pressable>
            </View>
          </View>
        ) : null}

        <View className="absolute left-3 top-3 flex-row items-center gap-1.5 rounded-full border border-white/15 bg-black/55 px-2.5 py-1">
          <View
            className={`h-1.5 w-1.5 rounded-full ${previewUri ? 'bg-gold' : 'bg-white/45'}`}
          />
          <Text className="text-[10px] font-medium text-white/85">
            Render AI · Gaya {previewIndex + 1}
          </Text>
        </View>

        <Pressable
          accessibilityRole="button"
          accessibilityLabel="Tutup render"
          onPress={closePreview}
          className="absolute right-3 top-3 h-9 w-9 items-center justify-center rounded-full border border-white/20 bg-black/60 active:bg-black/80">
          <X size={16} color="#FFFFFF" />
        </Pressable>

        {previewUri && activeStyle ? (
          <View className="absolute bottom-0 left-0 right-0 border-t border-white/10 bg-black/65 p-3.5">
            <Text className="text-[10px] text-white/55">Gaya dipilih</Text>
            <Text className="mt-0.5 text-[14px] font-bold text-white">{activeStyle.namaGaya}</Text>
            <Text className="mt-1 text-[10.5px] text-white/50">
              Render dari fotomu, bukan kamera langsung.
            </Text>
          </View>
        ) : null}
      </View>
    ) : null;

  return (
    <SafeAreaView className="flex-1 bg-ink">
      <View className="flex-1 px-5 pb-5">
        <ScreenHeader title="Filter Rambut" />

        <Text className="mt-3 text-[12.5px] leading-5 text-white/60">
          Warna langsung di kamera. Ketuk gaya untuk melihat render AI di sini.
        </Text>

        <View className="mt-4 flex-1">
          <HairLive color={hairColor} onColorChange={setHairColor} overlay={overlay} />
        </View>

        {photo && styles.length > 0 ? (
          <View className="mt-4">
            <View className="flex-row items-center justify-between">
              <Text className="text-[12px] font-semibold text-white/60">Gaya rekomendasi</Text>
              <Text className="text-[10px] text-white/40">1 render per gaya</Text>
            </View>
            <ScrollView
              horizontal
              showsHorizontalScrollIndicator={false}
              className="mt-2"
              contentContainerStyle={{ gap: 8 }}>
              {styles.map((style, index) => {
                const isSelected = index === previewIndex;
                const isReady = Boolean(previews[index]);

                return (
                  <Pressable
                    key={`${style.namaGaya}-${index}`}
                    accessibilityRole="button"
                    accessibilityState={{ selected: isSelected }}
                    accessibilityLabel={`Render gaya ${index + 1}: ${style.namaGaya}`}
                    onPress={() => {
                      void requestPreview(index);
                    }}
                    className={`w-[168px] rounded-xl border px-3 py-2.5 ${
                      isSelected
                        ? 'border-gold bg-gold-soft'
                        : 'border-ink-border bg-ink-card active:bg-ink-soft'
                    }`}>
                    <View className="flex-row items-center justify-between">
                      <Text
                        className={`text-[9.5px] font-semibold ${
                          isSelected ? 'text-gold' : 'text-white/45'
                        }`}>
                        Gaya {index + 1}
                      </Text>
                      {loadingIndex === index ? (
                        <ActivityIndicator size="small" color="#F59E0B" />
                      ) : (
                        <View
                          className={`h-1.5 w-1.5 rounded-full ${
                            isReady ? 'bg-emerald-400' : 'bg-white/25'
                          }`}
                        />
                      )}
                    </View>
                    <Text
                      numberOfLines={2}
                      className={`mt-1 text-[12px] font-bold leading-4 ${
                        isSelected ? 'text-white' : 'text-white/90'
                      }`}>
                      {style.namaGaya}
                    </Text>
                  </Pressable>
                );
              })}
            </ScrollView>
          </View>
        ) : null}

        <Text className="mt-3 text-[11px] leading-4 text-white/55">
          {tryOnIsHorde
            ? 'Warna aman untuk semua gaya. Render AI gratis lewat GPU relawan AI Horde, antre bisa beberapa menit. Kamera tidak direkam.'
            : 'Warna aman untuk semua gaya. Render AI memakai pollen. Kamera tidak direkam.'}
        </Text>
      </View>
    </SafeAreaView>
  );
}
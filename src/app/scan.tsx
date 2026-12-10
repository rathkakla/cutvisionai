import { CameraView, useCameraPermissions, type CameraCapturedPicture } from 'expo-camera';
import { Image } from 'expo-image';
import { useFocusEffect, useRouter } from 'expo-router';
import {
  AlertCircle,
  Camera,
  CameraOff,
  ImagePlus,
  RefreshCw,
  ScanFace,
  ScanSearch,
  Scissors,
  ShieldCheck,
} from 'lucide-react-native';
import { useCallback, useEffect, useRef, useState } from 'react';
import {
  ActivityIndicator,
  Linking,
  Pressable,
  ScrollView,
  Text,
  View,
  type LayoutChangeEvent,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { FaceGuideOverlay } from '@/components/face-guide-overlay';
import { HairTypeIcon } from '@/components/icons/hair-icons';
import { OptionRow, OptionTile } from '@/components/option-tile';
import { PrimaryButton } from '@/components/primary-button';
import { ScreenHeader } from '@/components/screen-header';
import { SectionHeading } from '@/components/section-heading';
import { useCutVision } from '@/context/cutvision-context';
import {
  HAIR_TYPE_OPTIONS,
  PREFERENCE_OPTIONS,
  type HairTypeId,
  type PreferenceId,
} from '@/data/hairstyles';
import { compressFacePhoto } from '@/lib/image';
import { pickPhotoFromLibrary } from '@/lib/photo-picker';
import { detectHairType } from '@/services/hairDetection/hair';

interface LocalPhoto {
  uri: string;
  width: number;
  height: number;
}

/** Jeda minimum antar-ketukan tombol galeri, supaya tidak membuka dua dialog. */
const DOUBLE_TAP_MS = 700;

export default function ScanScreen() {
  const router = useRouter();
  const cameraRef = useRef<CameraView>(null);
  const permissionRequested = useRef(false);
  const lastPickAt = useRef(0);

  const [permission, requestPermission] = useCameraPermissions();
  const [isFocused, setIsFocused] = useState(true);
  const [cameraReady, setCameraReady] = useState(false);
  const [cameraError, setCameraError] = useState<string | null>(null);
  const [frameSize, setFrameSize] = useState({ width: 0, height: 0 });
  const [pickedPhoto, setPickedPhoto] = useState<LocalPhoto | null>(null);
  const [isProcessing, setIsProcessing] = useState(false);
  const [message, setMessage] = useState<string | null>(null);
  const [isDetectingHair, setIsDetectingHair] = useState(false);
  const [hairGuess, setHairGuess] = useState<{
    type: HairTypeId;
    confidence: 'low' | 'medium';
  } | null>(null);

  // Naik setiap kali pengguna memilih tipe rambut sendiri, supaya hasil deteksi
  // yang selesai belakangan tidak menimpa pilihan itu.
  const detectToken = useRef(0);

  const { hairType, preference, barberMode, setPhoto, setHairType, setPreference } = useCutVision();

  useFocusEffect(
    useCallback(() => {
      setIsFocused(true);
      return () => {
        setIsFocused(false);
        setCameraReady(false);
      };
    }, []),
  );

  useEffect(() => {
    if (!permission || permission.granted || !permission.canAskAgain) {
      return;
    }
    if (permissionRequested.current) {
      return;
    }

    permissionRequested.current = true;
    requestPermission().catch(() => {
      setMessage('Izin kamera tidak bisa diminta sekarang. Kamu masih bisa pilih dari galeri.');
    });
  }, [permission, requestPermission]);

  const handleFrameLayout = (event: LayoutChangeEvent) => {
    const { width, height } = event.nativeEvent.layout;
    setFrameSize({ width, height });
  };

  const pickFromGallery = async () => {
    // Cegah ketukan ganda membuka dua dialog file sekaligus. Batasnya berbasis waktu
    // (bukan menunggu promise), supaya kalau browser tidak pernah mengirim sinyal
    // "dialog ditutup", tombol galeri tetap bisa dipakai lagi beberapa saat kemudian.
    const now = Date.now();
    if (now - lastPickAt.current < DOUBLE_TAP_MS) {
      return;
    }
    lastPickAt.current = now;

    try {
      setMessage(null);

      const outcome = await pickPhotoFromLibrary();

      if (outcome.status === 'picked') {
        setPickedPhoto(outcome.photo);
        setHairGuess(null);
        // Kamera otomatis nonaktif selama foto galeri dipakai; tanda ini memaksa
        // "Kamera siap" dihitung ulang saat pengguna kembali ke mode kamera.
        setCameraReady(false);
        return;
      }

      if (outcome.status === 'denied') {
        setMessage('Akses galeri ditolak. Aktifkan izin galeri di pengaturan HP, ya.');
        return;
      }

      if (outcome.status === 'unsupported') {
        setMessage(
          'Foto itu tidak bisa dibaca browser ini. Pilih foto JPG/PNG, atau ubah format kamera iPhone ke "Paling Kompatibel" lalu coba lagi.',
        );
      }
    } catch {
      setMessage('Gagal membuka galeri. Coba lagi sebentar.');
    }
  };

  const takePhoto = async (): Promise<LocalPhoto> => {
    if (!cameraRef.current || !cameraReady) {
      throw new Error('Kamera belum siap. Tunggu sebentar lalu coba lagi.');
    }

    const captured: CameraCapturedPicture | undefined = await cameraRef.current.takePictureAsync({
      quality: 0.8,
    });

    if (!captured?.uri) {
      throw new Error('Foto gagal diambil. Coba posisikan wajah lalu ulangi.');
    }

    return { uri: captured.uri, width: captured.width, height: captured.height };
  };

  /**
   * Menebak tipe rambut dari siluet lewat segmentasi MediaPipe di perangkat.
   * Hasilnya saran, bukan keputusan: pengguna tetap bisa mengoreksi dengan satu ketuk.
   */
  const detectHair = async () => {
    if (isDetectingHair) {
      return;
    }

    const token = ++detectToken.current;
    setIsDetectingHair(true);
    setMessage(null);

    try {
      const source = pickedPhoto ?? (await takePhoto());
      const compressed = await compressFacePhoto(source.uri);
      const guess = await detectHairType({
        uri: compressed.uri,
        width: compressed.width || source.width,
        height: compressed.height || source.height,
      });

      if (token !== detectToken.current) {
        return;
      }

      if (!guess) {
        setHairGuess(null);
        setMessage('Rambut belum cukup terlihat di foto ini. Pilih manual di bawah.');
        return;
      }

      setHairType(guess.type);
      setHairGuess({ type: guess.type, confidence: guess.confidence });
    } catch {
      if (token !== detectToken.current) {
        return;
      }
      setHairGuess(null);
      setMessage('Deteksi otomatis gagal di perangkat ini. Pilih manual di bawah.');
    } finally {
      setIsDetectingHair(false);
    }
  };

  const chooseHairType = (id: HairTypeId) => {
    detectToken.current += 1;
    setHairGuess(null);
    setHairType(id);
  };

  const handleAnalyze = async () => {
    if (!hairType) {
      setMessage('Pilih tipe rambut asli kamu dulu.');
      return;
    }
    // Mode barber: preferensi gaya dilewati karena barber yang memutuskan di kursi.
    if (!preference && !barberMode) {
      setMessage('Pilih preferensi gaya yang paling kamu suka.');
      return;
    }

    setMessage(null);
    setIsProcessing(true);

    try {
      const source = pickedPhoto ?? (await takePhoto());
      const compressed = await compressFacePhoto(source.uri);

      setPhoto({
        uri: compressed.uri,
        width: compressed.width || source.width,
        height: compressed.height || source.height,
      });

      router.push('/analyzing');
    } catch (error) {
      setMessage(
        error instanceof Error ? error.message : 'Terjadi kendala saat memproses foto.',
      );
    } finally {
      setIsProcessing(false);
    }
  };

  const isCameraLive = Boolean(permission?.granted && isFocused && !pickedPhoto && !cameraError);

  return (
    <View className="flex-1 bg-ink">
      <SafeAreaView edges={['top', 'bottom']} className="flex-1">
        <View className="px-6 pt-2">
          <ScreenHeader title="Scan wajah" step="Langkah 1" />
        </View>

        <ScrollView
          className="flex-1"
          showsVerticalScrollIndicator={false}
          contentContainerStyle={{ paddingBottom: 32 }}>
          <View className="w-full max-w-lg self-center px-6">
            {barberMode ? (
              <View className="mt-3 flex-row items-center gap-2 rounded-xl border border-ink-border bg-ink-card px-3.5 py-2.5">
                <Scissors size={14} color="#F59E0B" />
                <Text className="flex-1 text-[11.5px] leading-4 text-white/70">
                  Mode barber: preferensi opsional, hasil berisi panduan teknis.
                </Text>
              </View>
            ) : null}

            <Text className="mt-4 text-[12.5px] leading-5 text-white/60">
              Wajah di dalam bingkai, cahaya cukup.
            </Text>

            <View className="mt-4 overflow-hidden rounded-3xl border border-ink-border bg-ink-card">
              <View style={{ aspectRatio: 3 / 4 }}>
                {pickedPhoto ? (
                  <Image
                    source={{ uri: pickedPhoto.uri }}
                    style={{ flex: 1 }}
                    contentFit="cover"
                    transition={200}
                  />
                ) : isCameraLive ? (
                  <CameraView
                    ref={cameraRef}
                    facing="front"
                    style={{ flex: 1 }}
                    onCameraReady={() => {
                      setCameraReady(true);
                      setCameraError(null);
                    }}
                    onMountError={(event) => {
                      setCameraReady(false);
                      setCameraError(event.message);
                    }}
                  />
                ) : (
                  <View className="flex-1 items-center justify-center px-8">
                    {!permission ? (
                      <>
                        <ActivityIndicator color="#F59E0B" />
                        <Text className="mt-3 text-center text-xs text-white/60">
                          Menyiapkan kamera...
                        </Text>
                      </>
                    ) : permission.granted ? (
                      <>
                        <CameraOff size={30} color="#F59E0B" />
                        <Text className="mt-3 text-center text-sm font-semibold text-white">
                          Kamera sedang tidak aktif
                        </Text>
                        <Text className="mt-1 text-center text-xs leading-5 text-white/60">
                          Coba aktifkan ulang atau pilih dari galeri.
                        </Text>
                        <Pressable
                          accessibilityRole="button"
                          onPress={() => {
                            setCameraError(null);
                            setCameraReady(false);
                          }}
                          className="mt-4 rounded-full border border-gold-line bg-gold-soft px-5 py-2.5">
                          <Text className="text-xs font-bold text-gold">
                            Coba Aktifkan Kamera
                          </Text>
                        </Pressable>
                      </>
                    ) : (
                      <>
                        <View className="h-14 w-14 items-center justify-center rounded-2xl bg-gold-soft">
                          <Camera size={26} color="#F59E0B" />
                        </View>
                        <Text className="mt-4 text-center text-sm font-bold text-white">
                          {permission.canAskAgain ? 'Izinkan akses kamera' : 'Izin kamera diblokir'}
                        </Text>
                        <Text className="mt-1 text-center text-xs leading-5 text-white/60">
                          {permission.canAskAgain
                            ? 'Kamera depan hanya dipakai untuk memindai wajah.'
                            : 'Aktifkan izin lewat pengaturan HP, atau pilih dari galeri.'}
                        </Text>
                        <Pressable
                          accessibilityRole="button"
                          onPress={() => {
                            if (permission.canAskAgain) {
                              requestPermission();
                            } else {
                              Linking.openSettings().catch(() => {});
                            }
                          }}
                          className="mt-4 rounded-full bg-gold px-5 py-2.5">
                          <Text className="text-xs font-bold text-ink">
                            {permission.canAskAgain ? 'Izinkan Kamera' : 'Buka Pengaturan'}
                          </Text>
                        </Pressable>
                      </>
                    )}
                  </View>
                )}

                {isCameraLive ? (
                  <View
                    className="absolute bottom-0 left-0 right-0 top-0"
                    pointerEvents="none"
                    onLayout={handleFrameLayout}>
                    <FaceGuideOverlay width={frameSize.width} height={frameSize.height} />
                    <View className="absolute bottom-4 left-0 right-0 items-center">
                      <View className="rounded-full border border-white/15 bg-black/45 px-3 py-1.5">
                        <Text className="text-[11px] font-medium text-white/80">
                          Posisikan wajah di dalam bingkai
                        </Text>
                      </View>
                    </View>
                  </View>
                ) : null}

                {pickedPhoto ? (
                  <>
                    <View className="absolute left-3 top-3 rounded-full border border-white/15 bg-black/50 px-3 py-1">
                      <Text className="text-[10px] font-medium text-white/80">Foto galeri</Text>
                    </View>
                    <Pressable
                      accessibilityRole="button"
                      onPress={() => {
                        setPickedPhoto(null);
                        setCameraReady(false);
                      }}
                      className="absolute right-3 top-3 flex-row items-center gap-1.5 rounded-full border border-white/15 bg-black/50 px-3 py-1.5">
                      <RefreshCw size={12} color="#FFFFFF" />
                      <Text className="text-[10px] font-semibold text-white">Pakai kamera</Text>
                    </Pressable>
                  </>
                ) : null}
              </View>
            </View>

            <View className="mt-3 flex-row items-center justify-between gap-3">
              <View className="flex-1 flex-row items-center gap-2">
                <View
                  className={`h-1.5 w-1.5 rounded-full ${
                    cameraError ? 'bg-danger' : 'bg-emerald-400'
                  }`}
                />
                <Text className="text-[11px] text-white/60">
                  {cameraError
                    ? 'Kamera bermasalah, pakai galeri.'
                    : pickedPhoto
                      ? 'Foto galeri siap dianalisis.'
                      : 'Kamera depan'}
                </Text>
              </View>
              <Pressable
                accessibilityRole="button"
                onPress={pickFromGallery}
                className="min-h-[44px] flex-row items-center gap-1.5 rounded-full border border-ink-border bg-ink-card px-3 py-2">
                <ImagePlus size={13} color="#F59E0B" />
                <Text className="text-[11px] font-semibold text-white/80">
                  Galeri
                </Text>
              </Pressable>
            </View>

            <View className="mt-7 gap-3">
              <View className="flex-row items-center justify-between gap-3">
                <SectionHeading title="Tipe rambut" required />
                <Pressable
                  accessibilityRole="button"
                  accessibilityState={{ busy: isDetectingHair, disabled: isDetectingHair }}
                  disabled={isDetectingHair}
                  onPress={detectHair}
                  className={`min-h-[44px] flex-row items-center gap-1.5 rounded-full border px-3 py-2 ${
                    isDetectingHair
                      ? 'border-ink-border bg-ink-card'
                      : 'border-gold-line bg-gold-soft active:opacity-80'
                  }`}>
                  {isDetectingHair ? (
                    <ActivityIndicator size="small" color="#F59E0B" />
                  ) : (
                    <ScanSearch size={13} color="#F59E0B" />
                  )}
                  <Text
                    className={`text-[11px] font-bold ${
                      isDetectingHair ? 'text-white/50' : 'text-gold'
                    }`}>
                    {isDetectingHair ? 'Membaca...' : 'Deteksi otomatis'}
                  </Text>
                </Pressable>
              </View>
              <View className="gap-2">
                {[HAIR_TYPE_OPTIONS.slice(0, 3), HAIR_TYPE_OPTIONS.slice(3)].map((row) => (
                  <View key={row[0].id} className="flex-row gap-2">
                    {row.map((option) => (
                      <OptionTile
                        key={option.id}
                        label={option.label}
                        selected={hairType === option.id}
                        onPress={() => chooseHairType(option.id as HairTypeId)}
                        icon={(color) => <HairTypeIcon type={option.id} color={color} />}
                      />
                    ))}
                    {row.length < 3 ? <View className="flex-1" /> : null}
                  </View>
                ))}
              </View>
              {hairGuess ? (
                <Text className="text-[11px] leading-4 text-gold">
                  Terdeteksi{' '}
                  {HAIR_TYPE_OPTIONS.find((option) => option.id === hairGuess.type)?.label ??
                    hairGuess.type}
                  {' '}
                  ({hairGuess.confidence === 'medium' ? 'keyakinan sedang' : 'keyakinan rendah'}).
                  Ketuk pilihan lain kalau tidak cocok.
                </Text>
              ) : (
                <Text className="text-[11px] leading-4 text-white/55">
                  Tidak yakin? Deteksi otomatis membaca siluet rambut.
                </Text>
              )}
            </View>

            <View className="mt-7 gap-3">
              <SectionHeading title="Preferensi gaya" required={!barberMode} />
              <View className="gap-2.5">
                {[PREFERENCE_OPTIONS.slice(0, 2), PREFERENCE_OPTIONS.slice(2)].map((row) => (
                  <View key={row[0].id} className="flex-row gap-2.5">
                    {row.map((option) => (
                      <OptionRow
                        key={option.id}
                        label={option.shortLabel ?? option.label}
                        selected={preference === option.id}
                        onPress={() => setPreference(option.id as PreferenceId)}
                      />
                    ))}
                  </View>
                ))}
              </View>
              {barberMode ? (
                <Text className="text-[11px] leading-4 text-white/55">
                  Kosongkan kalau tidak ada permintaan khusus.
                </Text>
              ) : null}
            </View>

            {message ? (
              <View className="mt-5 flex-row items-start gap-2 rounded-2xl border border-danger/40 bg-danger-soft px-3.5 py-3">
                <AlertCircle size={15} color="#E5484D" />
                <Text className="flex-1 text-[11.5px] leading-4 text-danger">{message}</Text>
              </View>
            ) : null}

            <View className="mt-6">
              <PrimaryButton
                label="Analisis"
                icon={<ScanFace size={17} color="#121212" />}
                loading={isProcessing}
                onPress={handleAnalyze}
              />
            </View>

            <View className="mt-4 flex-row items-center justify-center gap-1.5">
              <ShieldCheck size={12} color="#7C8798" />
              <Text className="text-[10.5px] text-white/55">
                Foto diproses di perangkat.
              </Text>
            </View>
          </View>
        </ScrollView>
      </SafeAreaView>
    </View>
  );
}


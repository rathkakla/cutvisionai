import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from 'react';

import type { HairColorId, HairTypeId, PreferenceId } from '@/data/hairstyles';
import { loadBarberMode, saveBarberMode } from '@/lib/settings-store';
import type { AiRecommendation } from '@/services/geminiService';
import type { FaceAnalysis } from '@/services/faceLandmark/types';

export interface FacePhoto {
  uri: string;
  width: number;
  height: number;
}

interface CutVisionState {
  photo: FacePhoto | null;
  hairType: HairTypeId | null;
  /** `null` berarti warna rambut asli pengguna, tanpa cat. */
  hairColor: HairColorId | null;
  preference: PreferenceId | null;
  analysis: FaceAnalysis | null;
  recommendation: AiRecommendation | null;
}

interface CutVisionContextValue extends CutVisionState {
  /** Mode konsultasi di kursi cukur: lewati kuis preferensi, utamakan panduan barber. */
  barberMode: boolean;
  setBarberMode: (enabled: boolean) => void;
  setPhoto: (photo: FacePhoto | null) => void;
  setHairType: (hairType: HairTypeId | null) => void;
  setHairColor: (hairColor: HairColorId | null) => void;
  setPreference: (preference: PreferenceId | null) => void;
  setAnalysis: (analysis: FaceAnalysis | null) => void;
  setRecommendation: (recommendation: AiRecommendation | null) => void;
  /** Hasil render AI per index gaya, dipakai bersama layar filter dan hasil. */
  tryOnImages: Record<number, string>;
  setTryOnImage: (index: number, uri: string) => void;
  clearTryOnImages: () => void;
  /** Menghapus seluruh data sesi dari memori, termasuk referensi foto wajah. */
  clearSession: () => void;
}

const initialState: CutVisionState = {
  photo: null,
  hairType: null,
  hairColor: null,
  preference: null,
  analysis: null,
  recommendation: null,
};

const CutVisionContext = createContext<CutVisionContextValue | null>(null);

export function CutVisionProvider({ children }: { children: ReactNode }) {
  const [state, setState] = useState<CutVisionState>(initialState);
  const [barberMode, setBarberModeState] = useState(false);
  // String base64 gambar bisa besar, jadi disimpan terpisah dari state sesi dan
  // dikosongkan setiap kali foto, warna, atau rekomendasi berubah.
  const [tryOnImages, setTryOnImages] = useState<Record<number, string>>({});

  const clearTryOnImages = useCallback(() => {
    setTryOnImages({});
  }, []);

  const setTryOnImage = useCallback((index: number, uri: string) => {
    setTryOnImages((current) => ({ ...current, [index]: uri }));
  }, []);

  // Preferensi dibaca sekali saat aplikasi dibuka. Kalau storage belum siap,
  // mode tetap default nonaktif sampai pengguna menyalakannya sendiri.
  useEffect(() => {
    let cancelled = false;

    loadBarberMode().then((enabled) => {
      if (!cancelled && enabled) {
        setBarberModeState(true);
      }
    });

    return () => {
      cancelled = true;
    };
  }, []);

  const setBarberMode = useCallback((enabled: boolean) => {
    setBarberModeState(enabled);
    void saveBarberMode(enabled);
  }, []);

  const setPhoto = useCallback(
    (photo: FacePhoto | null) => {
      clearTryOnImages();
      setState((current) => {
        // Foto baru membatalkan hasil analisis lama supaya rekomendasi tidak nyangkut
        // ke wajah yang berbeda.
        if (current.photo?.uri === photo?.uri) {
          return { ...current, photo };
        }
        return { ...current, photo, analysis: null, recommendation: null };
      });
    },
    [clearTryOnImages],
  );

  const setHairType = useCallback((hairType: HairTypeId | null) => {
    setState((current) => ({ ...current, hairType }));
  }, []);

  const setHairColor = useCallback(
    (hairColor: HairColorId | null) => {
      clearTryOnImages();
      setState((current) => ({ ...current, hairColor }));
    },
    [clearTryOnImages],
  );

  const setPreference = useCallback((preference: PreferenceId | null) => {
    setState((current) => ({ ...current, preference }));
  }, []);

  const setAnalysis = useCallback((analysis: FaceAnalysis | null) => {
    setState((current) => ({ ...current, analysis }));
  }, []);

  const setRecommendation = useCallback(
    (recommendation: AiRecommendation | null) => {
      clearTryOnImages();
      setState((current) => ({ ...current, recommendation }));
    },
    [clearTryOnImages],
  );

  const clearSession = useCallback(() => {
    // Foto hanya hidup di state React. Tidak ada salinan di AsyncStorage/server,
    // jadi mengosongkan state sudah cukup untuk "menghapus" foto dari sesi.
    clearTryOnImages();
    setState({ ...initialState });
  }, [clearTryOnImages]);

  const value = useMemo<CutVisionContextValue>(
    () => ({
      ...state,
      barberMode,
      setBarberMode,
      setPhoto,
      setHairType,
      setHairColor,
      setPreference,
      setAnalysis,
      setRecommendation,
      tryOnImages,
      setTryOnImage,
      clearTryOnImages,
      clearSession,
    }),
    [
      state,
      barberMode,
      setBarberMode,
      setPhoto,
      setHairType,
      setHairColor,
      setPreference,
      setAnalysis,
      setRecommendation,
      tryOnImages,
      setTryOnImage,
      clearTryOnImages,
      clearSession,
    ],
  );

  return <CutVisionContext.Provider value={value}>{children}</CutVisionContext.Provider>;
}

export function useCutVision(): CutVisionContextValue {
  const context = useContext(CutVisionContext);
  if (!context) {
    throw new Error('useCutVision harus dipakai di dalam <CutVisionProvider>.');
  }
  return context;
}

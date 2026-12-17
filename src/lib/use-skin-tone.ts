import { useEffect, useState } from 'react';

import { detectSkinUndertone, type SkinToneResult } from '@/services/skinTone';

/**
 * Undertone kulit dari foto sesi. `null` berarti belum diketahui, dan UI harus
 * tetap berguna tanpa label kecocokan warna.
 *
 * Hasil disimpan bersama URI-nya supaya foto lama tidak sempat tampil saat foto
 * baru masih dibaca.
 */
export function useSkinTone(photoUri: string | null | undefined): SkinToneResult | null {
  const [state, setState] = useState<{ uri: string; result: SkinToneResult | null } | null>(null);

  useEffect(() => {
    if (!photoUri) {
      return;
    }

    let alive = true;
    void detectSkinUndertone(photoUri).then((next) => {
      if (alive) {
        setState({ uri: photoUri, result: next });
      }
    });

    return () => {
      alive = false;
    };
  }, [photoUri]);

  return state && state.uri === photoUri ? state.result : null;
}

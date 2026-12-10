import type { HordeProgress } from '@/services/hordeService';

function clock(ms: number): string {
  const total = Math.max(0, Math.floor(ms / 1000));
  const minutes = Math.floor(total / 60);
  const seconds = total % 60;
  return `${minutes}:${seconds.toString().padStart(2, '0')}`;
}

/**
 * Satu baris status untuk render AI Horde. Posisi antrean ditampilkan apa
 * adanya: saat antrean panjang, pengguna perlu tahu bahwa aplikasi masih
 * bekerja, bukan menggantung.
 */
export function formatHordeProgress(progress: HordeProgress | null): string | null {
  if (!progress) {
    return null;
  }

  if (progress.phase === 'render') {
    return `Digambar ulang · ${clock(progress.elapsedMs)}`;
  }

  const position = progress.queuePosition && progress.queuePosition > 0 ? progress.queuePosition : null;
  // Perkiraan tunggu lebih berguna daripada detik berjalan saat antrean panjang.
  const eta = progress.waitSeconds && progress.waitSeconds >= 90 ? `±${Math.round(progress.waitSeconds / 60)} mnt` : null;

  if (position) {
    return `Antre #${position} · ${eta ?? clock(progress.elapsedMs)}`;
  }

  return `Menunggu worker · ${eta ?? clock(progress.elapsedMs)}`;
}

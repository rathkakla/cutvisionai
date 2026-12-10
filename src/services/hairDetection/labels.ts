/**
 * Nama kelas diambil dari metadata model, bukan indeks hardcoded: urutan kelas
 * bisa berubah kalau file model diganti, dan salah indeks berarti rambut terbaca
 * sebagai kulit.
 */
export function categoryIndex(labels: string[], target: string, fallback: number): number {
  const found = labels.findIndex(
    (label) => label.toLowerCase().replace(/[^a-z]/g, '') === target,
  );
  return found >= 0 ? found : fallback;
}

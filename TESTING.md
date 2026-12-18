# Panduan Mengetes CutVision AI

Dokumen ini menjelaskan cara mengecek aplikasi dari level kode sampai alur UI,
termasuk menguji seluruh skenario sukses dan gagal **tanpa memakai kuota Gemini
atau Pollinations**. Semua perintah ditulis untuk PowerShell (Windows), tapi juga jalan
di macOS/Linux dengan sedikit penyesuaian.

---

## 1. Cek statis (wajib sebelum menyatakan selesai)

```powershell
cd C:\Users\akhta\cutvision-app
npx tsc --noEmit
npx expo lint
npx expo-doctor
```

Yang diharapkan:

| Perintah | Hasil |
| --- | --- |
| `tsc --noEmit` | tidak ada output (0 error) |
| `expo lint` | 0 error (warning unused import di layar `(tabs)` memang sudah ada) |
| `expo-doctor` | semua check passed |

Cek juga bundle benar-benar bisa dibangun:

```powershell
npx expo export --platform web
npx expo export --platform android --output-dir dist-native
# hapus lagi setelah selesai
Remove-Item -Recurse -Force dist, dist-native
```

---

## 2. Uji alur lengkap dengan mock server (tanpa biaya API)

Mock server bawaan repo ini meniru **Gemini** (`/v1beta/models/{model}:generateContent`),
**try-on Pollinations** (`POST /v1/images/edits`), dan DeepSeek lama.

### 2a. Siapkan `.env` untuk testing

```env
EXPO_PUBLIC_GEMINI_API_KEY=test-key
EXPO_PUBLIC_GEMINI_BASE_URL=http://localhost:8787/v1beta
EXPO_PUBLIC_TRYON_MODE=mock
EXPO_PUBLIC_MOCK_TRYON_URL=http://localhost:8787
```

Catatan penting:

- `EXPO_PUBLIC_GEMINI_BASE_URL` mengarahkan rekomendasi ke mock, jadi **tidak perlu**
  key asli dan tidak memakai kuota.
- `EXPO_PUBLIC_TRYON_MODE=mock` membuat try-on memakai gambar contoh dari mock.
  UI **wajib** menampilkan label `CONTOH RENDER`.
- Semua variabel `EXPO_PUBLIC_*` dibaca **saat bundling**. Setelah mengubah `.env`,
  wajib restart `npx expo start`, bukan hanya reload browser.

### 2b. Jalankan mock server

```powershell
npm run mock:ai
```

Output yang benar:

```
Mock AI siap di http://localhost:8787
  DeepSeek : http://localhost:8787/chat/completions
  Try-on   : http://localhost:8787/v1/images/edits
  Kesehatan: http://localhost:8787/health
```

Cek cepat dari terminal lain:

```powershell
Invoke-WebRequest http://localhost:8787/health -UseBasicParsing | Select-Object -ExpandProperty Content
```

Harapan: ada field `geminiMode`, `geminiCount`, `tryOnMode`, dan `tryOnCount`.

### 2c. Jalankan aplikasi web

```powershell
npx expo start --web --port 8081
```

Buka `http://localhost:8081`.

### 2d. Checklist alur utama

Centang semuanya; kalau ada yang gagal, bagian 6 menjelaskan cara membaca gejalanya.

**Layar Welcome (`/`)**

- [ ] Tombol **Mulai Scan Wajah** disabled sebelum checkbox dicentang.
- [ ] Checkbox bisa dicentang dan tombol langsung aktif.
- [ ] Tiga poin privasi menyebut: foto diproses di perangkat, Gemini hanya menerima
      teks/rasio, dan foto hanya dikirim ke penyedia render saat simulasi dibuat.

**Layar Scan (`/scan`)**

- [ ] Tombol **Pilih dari Galeri** membuka dialog file, **tanpa** layar merah `removeChild`.
- [ ] Setelah memilih foto: muncul label `FOTO GALERI`, status "Foto siap",
      dan tombol **Pakai kamera** untuk kembali ke kamera.
- [ ] Deteksi tipe rambut berjalan **sendiri** setelah foto dipilih (label berubah ke
      "Membaca..." tanpa menekan tombol), lalu menandai satu kartu rambut.
- [ ] Memilih foto kedua kali tetap berfungsi (tidak error, tidak macet).
- [ ] Menutup dialog tanpa memilih foto tidak membuat layar macet; tombol **Pilih dari
      Galeri** masih membuka dialog lagi.
- [ ] Memilih file yang bukan gambar (mis. `.jpg` berisi teks, atau HEIC di Chrome)
      menampilkan pesan "Format foto tidak didukung…", aplikasi tidak macet.
- [ ] Foto besar (mis. 3000×3750) tetap terkirim ke analisis dan tampil sebagai versi
      kompres 800px.
- [ ] Kartu ikon tipe rambut (5): hanya satu yang aktif (border emas, ikon dan label
      berubah warna), baris kedua tetap selebar baris pertama.
- [ ] Tombol **Baca ulang** di samping judul "Tipe rambut": saat ditekan berubah jadi
      "Membaca..." dengan spinner, lalu memilih salah satu kartu rambut.
- [ ] Setelah deteksi muncul baris "Terdeteksi {tipe} · ketuk untuk koreksi".
- [ ] Mengetuk kartu rambut lain menghapus baris perkiraan (koreksi satu ketuk) dan
      kartu itu menjadi aktif.
- [ ] Foto dengan rambut sedikit di frame menampilkan "Rambut tidak terbaca." dan
      **analisis tetap bisa dijalankan tanpa memilih tipe rambut**.
- [ ] Deteksi berjalan tanpa mengunggah foto: tidak ada request jaringan ke server
      selain model `.tflite` dan runtime MediaPipe dari CDN.
- [ ] Kartu preferensi: hanya satu yang aktif (border emas + titik centang penuh).
- [ ] Menekan **Analisis** tanpa preferensi (mode normal) menampilkan pesan merah yang
      jelas, bukan crash. Di mode barber preferensi boleh kosong.

**Layar Analyzing (`/analyzing`)**

- [ ] Foto tampil utuh (`contentFit: contain`), garis pemindai bergerak.
- [ ] Kartu bentuk wajah muncul dengan sumber **"Face-landmark · MediaPipe"**.
- [ ] Titik-titik landmark emas terlihat di atas foto (bukti wajah benar-benar diukur).
- [ ] Tiga rasio (Panjang, Dahi, Rahang) tampil, mis. `1.18×`, `0.94×`, `0.83×`.
- [ ] Tahap 2 menyebut **Gemini**, lalu otomatis pindah ke `/result`.
- [ ] Kalau Gemini membalas 503 dua kali, aplikasi tetap berhasil (retry 0/800/2000 ms).

**Layar Result (`/result`)**

- [ ] Badge bentuk wajah memakai **hasil pengukuran sendiri**, bukan jawaban model.
- [ ] Kalau deteksi rambut gagal, badge menampilkan "Rambut tidak terdeteksi" dan
      halaman tetap tampil (tidak memantul balik ke `/scan`).
- [ ] Nama gaya **bukan** tiga nama hardcoded mock (`Textured French Crop`, `Short Taper
      dengan Tekstur`, `Modern Side Part Rendah`) kalau memakai API asli.
- [ ] Chip "478 landmark MediaPipe" tampil berwarna hijau.
- [ ] Pemilih warna rambut ada di bagian **Simulasi**: 5 warna + **Asli**. Warna yang
      cocok dengan undertone diberi titik emas, dan **urutan swatch tidak berubah**.
- [ ] Baris di bawah pemilih menampilkan "Kulit {hangat|dingin|netral} · titik emas =
      paling menyatu" (web). Di native baris itu berganti jadi "Pilih warna untuk
      melihatnya di render AI." karena undertone belum bisa dibaca.
- [ ] Mengganti warna mengosongkan hasil render lama, lalu **Buat render** memakai warna
      baru.
- [ ] Mode `mock`: label `CONTOH RENDER` + hint "Mode contoh, bukan fotomu." tampil.
- [ ] Tombol **Prompt simulasi** membuka/menutup teks prompt.
- [ ] **Hapus foto & ulangi** langsung kembali ke `/`; foto asli dan semua hasil
      simulasi hilang dari memori (tab tidak menampilkan gambar lama saat sesi baru).
- [ ] Tombol **Coba filter rambut** membuka `/live`.

**Layar Filter Rambut (`/live`, web saja)**

- [ ] Di web, kamera depan menyala dan label "Filter rambut" tampil di kiri atas.
- [ ] Saat model masih dimuat, muncul "Menyiapkan kamera...". Segmenter dimuat lebih dulu,
      kamera menyusul. Urutan ini disengaja: kalau `<video>` sudah memutar frame,
      inisialisasi segmenter rambut menggantung tanpa error.
- [ ] Saat kepala terlihat, teks "Arahkan kepala ke kamera" hilang dan titik di label
      berubah hijau.
- [ ] Memilih warna (Hitam, Cokelat, Pirang, Merah, Abu) langsung mengubah warna rambut
      asli di kamera. Tidak ada topi atau kubah 3D: siluet, helai, dan gerakan rambut tetap
      milik pengguna.
- [ ] Kalau foto sesi sudah ada dan undertone terbaca, swatch yang cocok diberi titik
      emas (urutan tetap). Kalau belum, tidak ada titik emas dan kamera tetap berjalan.
- [ ] Warna menutupi **seluruh** siluet rambut: puncak, pelipis, dan sisi kiri-kanan.
      Kalau warna hanya muncul di jalur tipis puncak kepala, mask sedang digerus
      (lihat catatan mask di README).
- [ ] Tepi warna mengikuti helai rambut, tanpa garis lingkaran keras di dahi.
- [ ] Rambut panjang ikut diwarnai sampai ujungnya, tidak berhenti di alis.
- [ ] "Asli" mengembalikan tampilan kamera tanpa warna.
- [ ] Warna pilihan bertahan saat layar ditinggalkan: di `/result` muncul
      "Warna: <nama>. Ubah di filter rambut." dan warna itu ikut dikirim ke prompt
      try-on. Mengubah warna membuang simulasi lama, bukan menampilkan hasil warna lama.
- [ ] Menekan **Kembali** menghentikan kamera: jumlah elemen `<video>` kembali 0 dan
      indikator kamera browser padam.
- [ ] Menolak izin kamera menampilkan "Akses kamera ditolak…" dengan tombol **Coba Lagi**
      yang meminta izin ulang.
- [ ] Di native (Expo Go), `/live` menampilkan "Filter rambut butuh versi web" tanpa crash.
- [ ] Strip **Gaya rekomendasi** menampilkan 3 gaya dari rekomendasi, bisa digeser
      horizontal, dan tidak muncul kalau belum ada rekomendasi.
- [ ] Mengetuk gaya **pindah ke `/result`** dengan gaya itu aktif. Layar ini tidak
      membuat render dan tidak menampilkan antrean apa pun.
- [ ] Tidak ada request render (AI Horde/Pollinations) selama berada di `/live`;
      hanya model segmentasi yang diunduh sekali dari CDN.

**Tab Dashboard (`/home`, `/catalog`, `/blueprints`, `/profile`)**

- [ ] Tiap tab dibuka tanpa error dan tanpa teks yang terpotong di layar 360 px.
- [ ] Header tab hanya berisi judul. Tidak ada subtitle penjelas di bawah judul.
- [ ] `/home`: kartu utama hanya berisi satu kalimat + tombol **Mulai scan** + satu baris
      "Foto tidak diunggah." Tidak ada badge label di atas judul.
- [ ] `/catalog`: setiap baris hanya nama potongan, guard, dan chip bentuk wajah. Tidak ada
      kalimat deskripsi per item.
- [ ] `/catalog`: keempat kategori berisi minimal satu potongan (tidak ada kategori kosong).
- [ ] `/blueprints`: badge **Contoh** tetap ada (menandai data contoh), tanpa baris
      penjelasan tambahan di bawah judul.
- [ ] `/blueprints`: modal barber terbuka dari tombol di kartu, bisa ditutup dengan **X**,
      tombol tutup, dan tombol Escape.
- [ ] `/profile`: switch **Mode barber** langsung mengubah perilaku scan tanpa baris
      penjelasan tambahan di bawah switch.
- [ ] Tidak ada em dash (—) di teks mana pun pada keempat tab.

**Mode Barber (`/profile` → switch "Mode Barber (Tukang Cukur)")**

- [ ] Switch awalnya mati; menyalakannya memunculkan teks "Mode Barber aktif: layar scan…".
- [ ] Reload halaman: switch tetap menyala (`localStorage` key `cutvision.barberMode` = `"true"`).
- [ ] Di `/scan` muncul kartu "Mode Barber aktif. Preferensi opsional, hasil berisi panduan
      teknis untuk barber.", judul **Preferensi Gaya** tanpa tanda wajib, catatan
      "Kosongkan kalau pelanggan tidak punya permintaan khusus.".
- [ ] Analisis dengan **hanya** tipe rambut (preferensi kosong) tetap jalan, tidak muncul
      "Pilih preferensi gaya yang paling kamu suka.".
- [ ] Di `/result` ada badge **MODE BARBER** dan kartu "Panduan Cukur untuk Barber" ukuran
      besar **di atas** Preview Virtual Try-On, lengkap dengan target potongan, chip bentuk
      wajah/rambut, serta tiga rasio (`×`).
- [ ] Tombol **Tampilkan Layar Penuh untuk Barber** membuka modal "Barber Brief" kontras
      tinggi; **Tutup** mengembalikan ke halaman hasil tanpa kehilangan state.
- [ ] Matikan switch, reload: nilai jadi `"false"`; `/scan` kembali mewajibkan preferensi
      dan analisis tanpa preferensi ditolak.
- [ ] Di `/result` mode normal: badge **HASIL ANALISIS**, urutannya Preview Virtual Try-On →
      Kenapa Cocok Untukmu → Panduan Cukur (tanpa tombol layar penuh).

**Cek payload yang benar-benar dikirim**

```powershell
Invoke-WebRequest http://localhost:8787/gemini/last -UseBasicParsing | Select-Object -ExpandProperty Content
```

Harapan:

- `lastBody.hasImage` = `false`, **foto tidak pernah dikirim** ke Gemini.
- `lastBody.hasSchema` = `true` dan `responseMimeType` = `application/json`.
- `lastBody.userPrompt` berisi `bentukWajah`, `rasio`, `keyakinanPengukuran`,
  `alternatifBentuk`, `tipeRambut`, `preferensiGaya`.
- Mode barber tanpa preferensi: `preferensiGaya` = `"Netral (diserahkan ke barber)"`
  (bukan `null`, bukan string kosong).

```powershell
Invoke-WebRequest http://localhost:8787/tryon/last -UseBasicParsing | Select-Object -ExpandProperty Content
```

Harapan (hanya kalau `EXPO_PUBLIC_TRYON_MODE=mock`; mode `pollinations` tetap butuh
key, walaupun `EXPO_PUBLIC_POLLINATIONS_BASE_URL` diarahkan ke mock):

- `tryOnCount` bertambah tepat 1 per gaya (pindah tab yang sudah di-cache tidak menambah).
- `lastInput.imageBytes` > `1000`, bukti data URI foto benar-benar terkirim.
- `lastInput.size` mengikuti rasio foto, mis. `768x1024` untuk potret.
- `lastInput.promptPreview` menyebut "Replace ONLY the hairstyle" serta
  "identical face shape".

**Uji Pollinations asli (butuh key):**

1. Buat key gratis di https://enter.pollinations.ai/keys, isi
   `EXPO_PUBLIC_POLLINATIONS_API_KEY` di `.env`, lalu restart `npx expo start`.
2. Pastikan `EXPO_PUBLIC_TRYON_MODE=pollinations` (auto-detect memilih Cloudflare
   lebih dulu kalau Account ID dan token-nya terisi).
3. Analisis satu foto, buka `/result`, lalu tekan **Buat render** pada gaya pertama.
   Render tidak lagi jalan otomatis supaya pollen tidak habis tanpa diminta.
4. Yang diharapkan: gambar mengganti rambut tetapi wajah, ekspresi, kulit, pakaian,
   pose, dan latar tetap sama; framing tidak jadi persegi.
5. Model default `microsoft/mai-image-2.7-flash` sekitar 4000× lebih murah per unit
   output daripada `black-forest-labs/flux.1-kontext-pro`. Jangan ganti ke kontext
   untuk uji rutin: biaya output-nya bisa menghabiskan saldo dalam beberapa render.
6. Kalau gagal: `401` → pesan "API key Pollinations ditolak…"; `402` → pesan saldo
   pollen habis + tautan klaim; `429`/`5xx` → pesan server sibuk + **Coba Lagi**.
7. Cek konsol browser: tidak ada error CORS; kalau ada, testing lanjutkan lewat
   proxy (`EXPO_PUBLIC_POLLINATIONS_BASE_URL`) atau mock.

**Uji Cloudflare Workers AI (gratis, cepat):**

1. Ambil Account ID dan token di
   <https://dash.cloudflare.com/?to=/:account/ai/workers-ai> → **Use REST API**.
   Token butuh izin `Workers AI - Read` dan `Workers AI - Edit`.
2. Isi `EXPO_PUBLIC_CLOUDFLARE_ACCOUNT_ID` dan `EXPO_PUBLIC_CLOUDFLARE_API_TOKEN`
   di `.env`, set `EXPO_PUBLIC_TRYON_MODE=cloudflare`, lalu restart `npx expo start`.
3. Analisis satu foto, buka `/result`, tekan **Buat render**. Yang diharapkan:
   hint **"Gratis, render beberapa detik."**, lalu gambar muncul tanpa antrean.
4. Cek respons di tab Network: body request bertipe `multipart/form-data`,
   berisi `prompt`, `width`, `height`, dan `input_image_0`, tanpa header
   `Content-Type` yang di-set manual (boundary harus dibuat browser/RN sendiri).
5. Foto yang dikirim lebih kecil dari 512×512 (sekitar 512×384 untuk potret).
   Kalau masih 1024 px, `shrinkReference` tidak jalan dan Cloudflare akan menolak.
6. Cek pemakaian neuron di dashboard Workers AI. Satu render 768×1024 sekitar
   90 neuron, jadi 10.000 neuron/hari cukup untuk sekitar seratus render.
7. Kalau gagal: `401`/`403` → pesan token ditolak; `429` → pesan kuota harian
   habis; `400`/`422` → pesan foto ditolak model.

**Uji AI Horde (gratis, mengantre):**

1. Pastikan `EXPO_PUBLIC_TRYON_MODE=horde` di `.env`, lalu restart `npx expo start`.
   Key opsional: `EXPO_PUBLIC_HORDE_API_KEY` dari <https://aihorde.net/register>
   (akun baru dapat 25 kudos dan antrean lebih cepat). Tanpa key, aplikasi memakai
   key anonim `0000000000`.
2. Analisis satu foto, buka `/result`, tekan **Buat render** pada gaya pertama.
3. Yang diharapkan: label **"Antre #N · 0:42"** muncul di pojok preview, berubah
   menjadi **"Digambar ulang · 1:05"** saat worker mulai. Antrean anonim bisa
   10–30 menit; jangan tutup layar.
4. Setelah selesai: rambut berubah gaya, sedangkan wajah, janggut, pakaian, dan
   latar **tidak** berubah. Kalau wajah ikut berubah, mask terlalu lebar: turunkan
   `denoising_strength` (0.85 → 0.7) atau radius pelebaran di
   `src/services/hairDetection/hair-mask.web.ts`.
5. Foto dibatasi 576 px sisi terpanjang dan tiap sisi kelipatan 64. Request lebih
   besar ditolak `403 KudosUpfront`; aplikasi menampilkan pesan untuk mengisi key.
6. Uji batas: hapus `EXPO_PUBLIC_HORDE_API_KEY` lalu render foto potret besar.
   Pesan yang muncul harus menyebut key gratis, bukan error mentah.
7. Jaringan AI Horde kini hanya punya satu model inpainting hidup
   (`stable_diffusion_inpainting`, `performance: 0`). Kalau render tidak pernah
   mulai, itu penyebabnya; pindah ke `EXPO_PUBLIC_TRYON_MODE=cloudflare`.

---

## 3. Uji kualitas tangkapan wajah (MediaPipe)

Jalankan di web dengan WebGL aktif. Siapkan 4 file uji:

| File | Cara membuat | Hasil yang diharapkan |
| --- | --- | --- |
| Foto frontal jelas | potret resmi, wajah menghadap kamera | lolos, sumber MediaPipe |
| Foto tanpa wajah | pemandangan/benda | kartu **"Foto belum bisa dipakai"** → "Tidak ada wajah yang terdeteksi di foto." + tombol **Ambil Foto Ulangi** (tanpa **Coba Lagi**) |
| Foto dua orang | dua wajah dengan ukuran mirip | "Ada lebih dari satu wajah di foto." |
| Foto yang diputar ±20° | rotasi file foto frontal | "Posisi kepala belum tegak…" (roll > 12°) |
| Foto resolusi < 320 px | perkecil sisi terpendek ke 200 px | "Resolusi foto terlalu kecil untuk diukur." |

Catatan: kesalahan tangkapan **tidak** memakai fallback estimasi, karena estimasi
akan menghasilkan angka karangan. Hanya kegagalan teknis (WebGL/model gagal dimuat)
yang jatuh ke fallback.

---

## 4. Skenario error API (tanpa mengubah kode)

Mock punya mode yang bisa diganti kapan saja lewat URL. Setelah selesai, kembalikan
ke `ok` supaya alur normal jalan lagi.

| Skenario | Perintah | Yang harus muncul |
| --- | --- | --- |
| Gemini 503 | `Invoke-WebRequest "http://localhost:8787/gemini/set?mode=fail" -UseBasicParsing` | Retry otomatis 3× lalu (kalau masih gagal) "Server Gemini sedang sibuk (503)…" + **Coba Lagi** |
| Gemini key ditolak | `.../gemini/set?mode=unauthorized` | "API key Gemini ditolak. Periksa kembali EXPO_PUBLIC_GEMINI_API_KEY…" |
| Gemini lambat | `.../gemini/set?mode=slow` | Progress tetap berjalan ~4 detik, tidak terlihat macet |
| Gemini balasan bukan JSON | `.../gemini/set?mode=invalid` | "JSON dari Gemini tidak bisa dibaca. Coba lagi." |
| Try-on error 500 | `.../tryon/set?mode=fail` | Overlay "Simulasi belum berhasil" + "Server Pollinations sedang bermasalah (500)…" + **Coba Lagi** |
| Try-on pollen habis | `.../tryon/set?mode=locked` | "Saldo pollen Pollinations habis. Isi ulang atau klaim pollen gratis di enter.pollinations.ai…" |
| Try-on tanpa gambar | `.../tryon/set?mode=invalid` | "Pollinations tidak mengembalikan gambar simulasi. Coba lagi." |

**Uji pemulihan (retry) Gemini:**

1. `.../gemini/set?mode=fail`, jalankan alur sampai `/analyzing`.
2. Set `.../gemini/set?mode=ok` sebelum percobaan ketiga habis (atau tunggu kartu error).
3. Klik **Coba Lagi** → rekomendasi muncul, `geminiCount` bertambah.

**Uji key belum diisi (tanpa mock):**

1. Kosongkan `EXPO_PUBLIC_GEMINI_API_KEY`, restart Expo.
2. Jalankan alur sampai `/analyzing` → kartu "API key Gemini belum diatur…".

**Uji try-on Gemini tanpa billing:**

1. Set `EXPO_PUBLIC_TRYON_MODE=gemini` + key asli, restart Expo.
2. Buka `/result`. Model image Gemini tanpa billing membalas **429** → overlay
   "Akun Gemini ini belum punya kuota untuk membuat gambar (free tier tidak termasuk)…".
   Ini perilaku yang benar: mode `gemini` butuh billing aktif.

**Uji reset saat render masih berjalan:**

1. `.../tryon/set?mode=slow` (dengan `EXPO_PUBLIC_TRYON_MODE=mock`), buka `/result`.
2. Saat status "Membuat simulasi" masih tampil, tekan **Hapus Foto & Ulangi**.
3. Harapan: langsung kembali ke `/`, dan setelah 5 detik `submitCount` **tidak**
   bertambah lagi serta tidak ada error baru di console.

---

## 5. Uji fallback MediaPipe (perangkat tanpa WebGL)

Tambah di `.env`, lalu restart Expo:

```env
EXPO_PUBLIC_FORCE_FACE_FALLBACK=1
```

Harapan: kartu bentuk wajah menampilkan sumber **"Estimasi rasio · fallback"**,
keyakinan **rendah**, angka rasio **disembunyikan** (tanpa angka), dan catatan bahwa
hasil terbaik didapat di versi web. Alur ke `/result` tetap berjalan.

Untuk menguji MediaPipe sungguhan: jalankan versi web di browser desktop dengan
WebGL aktif (Chrome/Edge/Firefox terbaru). Kartu harus menampilkan
"Face-landmark · MediaPipe". Kalau model gagal dimuat, aplikasi otomatis jatuh ke
fallback dan tetap menyelesaikan alur, itu perilaku yang benar, bukan bug.

---

## 6. Uji versi native (Expo Go)

```powershell
npx expo start
```

Scan QR dengan Expo Go, lalu ulangi checklist bagian 2d. Perbedaan yang wajar:

- MediaPipe (WASM + WebGL) tidak berjalan di native → sumber selalu
  "Estimasi rasio · fallback" dan angka rasio disembunyikan.
- Dialog galeri memakai UI sistem dan meminta izin galeri lebih dulu.
- Mock server hanya bisa dijangkau dari HP kalau memakai IP LAN, bukan `localhost`:

```env
EXPO_PUBLIC_GEMINI_BASE_URL=http://192.168.1.10:8787/v1beta
EXPO_PUBLIC_MOCK_TRYON_URL=http://192.168.1.10:8787
```

Ganti `192.168.1.10` dengan IP komputer (`ipconfig`). Pastikan Windows Firewall
mengizinkan port 8787, dan HP berada di jaringan Wi-Fi yang sama.

---

## 7. Kalau ada masalah

| Gejala | Penyebab umum | Solusi |
| --- | --- | --- |
| Layar merah `removeChild` / `NotFoundError` | versi lama pemilih galeri web | sudah diperbaiki di `src/lib/photo-picker.web.ts`; pastikan tidak ada `ImagePicker` yang diimpor langsung di `scan.tsx` |
| `Requiring unknown module "NNN"` / 500 di browser | cache Metro tidak sinkron setelah edit file | `Ctrl+C` lalu `npx expo start --clear` |
| `API key ... belum diatur` padahal `.env` sudah diisi | `EXPO_PUBLIC_*` dibaca saat bundling | stop `expo start`, jalankan ulang |
| Mock tidak terpanggil | `EXPO_PUBLIC_GEMINI_BASE_URL`/`EXPO_PUBLIC_MOCK_TRYON_URL` salah atau mock mati | cek `http://localhost:8787/health`; restart `npm run mock:ai` |
| Gemini 404 model | nama model tidak tersedia untuk akun itu | ganti `EXPO_PUBLIC_GEMINI_MODEL`, restart |
| Gemini 429 pada rekomendasi | kuota harian free tier habis | tunggu, atau ganti model di `EXPO_PUBLIC_GEMINI_MODEL` |
| 429 pada try-on tapi rekomendasi lancar | kuota/rate limit penyedia render | tunggu, ganti `EXPO_PUBLIC_POLLINATIONS_MODEL`, atau pakai `EXPO_PUBLIC_TRYON_MODE=mock` |
| `Cloudflare ... belum diatur` | Account ID atau token kosong | isi `EXPO_PUBLIC_CLOUDFLARE_ACCOUNT_ID` dan `EXPO_PUBLIC_CLOUDFLARE_API_TOKEN`, restart Expo |
| `Cloudflare menolak permintaan render` | foto lebih besar dari 512 px atau formatnya tidak terbaca | pastikan `shrinkReference` jalan; pilih foto JPG/PNG lain |
| Cloudflare 429 | kuota 10.000 neuron/hari habis | tunggu reset 00:00 UTC, atau pakai mode `mock` |
| `Pollinations belum diatur` | `EXPO_PUBLIC_POLLINATIONS_API_KEY` kosong | isi key dari enter.pollinations.ai, restart Expo |
| Bentuk wajah selalu "Oval" | foto frontal dengan proporsi netral, atau landmark tertutup rambut/jenggot | coba foto lain; jenggot tebal dan garis rambut turun ikut menggeser titik ukur |
| CORS di browser | origin lokal ditolak penyedia | pakai `EXPO_PUBLIC_MOCK_TRYON_URL` saat testing, atau proxy backend untuk produksi |
| Port 8081/8787 sudah dipakai | server lama masih hidup | `Get-NetTCPConnection -LocalPort 8081,8787 -State Listen` lalu hentikan prosesnya |

Setelah selesai menguji dengan mock, kembalikan `.env` ke key asli (atau hapus `.env`)
dan jangan pernah commit `.env`.

import type { ImageSegmenter } from '@mediapipe/tasks-vision';
import { useCallback, useEffect, useRef, useState, type ComponentRef, type ReactNode } from 'react';
import { ActivityIndicator, Pressable, ScrollView, Text, View } from 'react-native';
import * as THREE from 'three';

import { HAIR_COLOR_OPTIONS, type HairColorId } from '@/data/hairstyles';
import {
  detectHairFrame,
  getHairVideoSegmenter,
  sampleHairLuminance,
  type HairMask,
} from '@/services/hairDetection/hair-video.web';

import { resolveHairTint } from './hair-tint';

type Status = 'starting' | 'ready' | 'denied' | 'camera-error' | 'model-error';

const ERROR_COPY: Record<'denied' | 'camera-error' | 'model-error', string> = {
  denied: 'Akses kamera ditolak. Izinkan kamera di browser, lalu coba lagi.',
  'camera-error':
    'Kamera tidak bisa dibuka di perangkat ini. Tutup tab lain yang memakai kamera, lalu coba lagi.',
  'model-error': 'Pembaca rambut gagal dimuat. Periksa koneksi lalu coba lagi.',
};

/** Mask cukup diperbarui 16 kali per detik; mata tidak melihat bedanya. */
const HAIR_INTERVAL_MS = 60;
/** Jumlah frame gagal sebelum warna dilepas, supaya kedip sesaat tidak terlihat. */
const MASK_MISS_LIMIT = 8;
/** Dibiarkan di bawah 1 supaya sedikit warna asli tetap ikut. */
const TINT_STRENGTH = 0.85;
/** Bobot frame baru saat mask dihaluskan antar frame. */
const MASK_BLEND = 0.6;
/** Bobot sampel baru saat rata-rata terang rambut dihaluskan. */
const MEAN_BLEND = 0.18;

const VERTEX_SHADER = `
varying vec2 vUv;

void main() {
  vUv = uv;
  gl_Position = vec4(position.xy * 2.0, 0.0, 1.0);
}
`;

/**
 * Warna cat dihitung per piksel: hue dan saturasi dari pilihan pengguna,
 * terangnya dari tekstur rambut di video. Hasilnya dijadikan lapisan
 * transparan di atas video, jadi yang terlihat tetap rambut asli yang bergerak,
 * bukan topi 3D.
 *
 * Terang tidak dipetakan ulang ke rentang tetap. Kalau itu dilakukan, semua
 * helai jatuh ke satu nada dan rambut terlihat seperti bidang cat tanpa
 * bayangan. Yang dipakai adalah rasio terhadap rata-rata rambut: helai yang
 * lebih gelap dari rata-rata tetap lebih gelap, jadi tekstur dan kilaunya ikut.
 */
const FRAGMENT_SHADER = `
varying vec2 vUv;

uniform sampler2D uVideo;
uniform sampler2D uMask;
uniform vec3 uTint;
uniform vec2 uCover;
uniform float uMean;
uniform float uStrength;

vec3 hsl2rgb(vec3 c) {
  vec3 rgb = clamp(abs(mod(c.x * 6.0 + vec3(0.0, 4.0, 2.0), 6.0) - 3.0) - 1.0, 0.0, 1.0);
  return c.z + c.y * (rgb - 0.5) * (1.0 - abs(2.0 * c.z - 1.0));
}

void main() {
  // Video tampil dengan object-fit: cover, jadi uv dipotong di tengah. Potongan
  // vertikal ditempel ke atas, bukan ke tengah: di layar pendek kepala harus
  // tetap terlihat, bukan dada.
  vec2 uv = vec2(vUv.x, 1.0 - vUv.y);
  uv.x = 0.5 + (uv.x - 0.5) * uCover.x;
  uv.y = uv.y * uCover.y;

  float confidence = texture2D(uMask, uv).r;
  // Ambang bawah dibuat rendah dan transisinya lebar. Mask keyakinan sudah
  // membedakan rambut dari kulit, jadi yang perlu dijaga bukan kebocoran ke
  // dahi, melainkan helai tipis di tepi yang keyakinannya sedang. Ambang tinggi
  // membuat warna terlihat lebih kecil dari rambut aslinya.
  float alpha = smoothstep(0.22, 0.62, confidence) * uStrength;
  if (alpha < 0.004) {
    discard;
  }

  vec3 base = texture2D(uVideo, uv).rgb;
  float luminance = dot(base, vec3(0.299, 0.587, 0.114));

  // Terang dihitung sebagai rasio terhadap rata-rata rambut, lalu dikalikan
  // dengan terang warna pilihan. Helai yang lebih gelap dari rata-rata tetap
  // lebih gelap dan sebaliknya, jadi bayangan serta kilau asli ikut terbawa.
  // Rasio dibatasi supaya sorotan ekstrem tidak menjadi bercak putih.
  float mean = max(uMean, 0.05);
  float ratio = pow(clamp(luminance / mean, 0.4, 1.85), 0.95);
  float lightness = clamp(uTint.z * ratio, 0.015, 0.95);

  // Sorotan asli tetap dinaikkan sedikit, seperti pantulan cahaya di rambut.
  lightness += smoothstep(0.62, 0.98, luminance) * 0.18 * (1.0 - lightness);

  // Warna lebih pudar di bagian gelap, seperti rambut yang benar-benar dicelup.
  float saturation = clamp(uTint.y * (0.70 + 0.40 * lightness), 0.0, 1.0);

  gl_FragColor = vec4(hsl2rgb(vec3(uTint.x, saturation, lightness)), alpha);
}
`;

interface HairLiveProps {
  /** `null` berarti ikuti warna rambut asli dari kamera. */
  color: HairColorId | null;
  onColorChange: (color: HairColorId | null) => void;
  /** Warna yang menyatu dengan undertone kulit; ditandai titik emas. */
  flattering?: HairColorId[];
  /** Ditumpuk di atas area kamera, mis. pratinjau hasil render AI. */
  overlay?: ReactNode;
}

/**
 * Filter rambut live versi web.
 *
 * Kamera dibaca lewat `getUserMedia` karena Expo Camera di web tidak membuka
 * frame mentah. Segmenter rambut memberi mask, lalu shader mewarnai piksel di
 * dalam mask itu. Semua pemrosesan terjadi di halaman ini; tidak ada data yang
 * dikirim keluar perangkat.
 */
export function HairLive({ color, onColorChange, flattering = [], overlay }: HairLiveProps) {
  const containerRef = useRef<ComponentRef<typeof View> | null>(null);
  const colorRef = useRef<HairColorId | null>(color);
  /** Dipasang oleh efek kamera; dipanggil ulang saat warna pilihan berubah. */
  const paintRef = useRef<() => void>(() => {});
  const [status, setStatus] = useState<Status>('starting');
  const [hairVisible, setHairVisible] = useState(false);
  const [attempt, setAttempt] = useState(0);

  const retry = useCallback(() => {
    setStatus('starting');
    setHairVisible(false);
    setAttempt((current) => current + 1);
  }, []);

  useEffect(() => {
    const container = containerRef.current as unknown as HTMLElement | null;
    if (!container) {
      return;
    }

    const video = document.createElement('video');
    video.muted = true;
    video.autoplay = true;
    video.playsInline = true;
    video.style.cssText =
      'position:absolute;inset:0;width:100%;height:100%;object-fit:cover;object-position:50% 0%;transform:scaleX(-1);background:#000';
    container.appendChild(video);

    const canvas = document.createElement('canvas');
    canvas.style.cssText =
      'position:absolute;inset:0;width:100%;height:100%;pointer-events:none;transform:scaleX(-1)';
    container.appendChild(canvas);

    const renderer = new THREE.WebGLRenderer({ canvas, alpha: true, antialias: false });
    renderer.setClearColor(0x000000, 0);
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));

    const scene = new THREE.Scene();
    const camera = new THREE.Camera();

    const videoTexture = new THREE.VideoTexture(video);
    // Shader membalik sumbu Y sendiri, jadi kedua tekstur dibiarkan apa adanya
    // supaya video dan mask tetap sejajar.
    videoTexture.flipY = false;
    videoTexture.minFilter = THREE.LinearFilter;
    videoTexture.magFilter = THREE.LinearFilter;
    videoTexture.generateMipmaps = false;

    const emptyMask = new THREE.DataTexture(
      new Uint8Array([0]),
      1,
      1,
      THREE.RedFormat,
      THREE.UnsignedByteType,
    );
    emptyMask.flipY = false;
    emptyMask.unpackAlignment = 1;
    emptyMask.needsUpdate = true;

    const uniforms = {
      uVideo: { value: videoTexture },
      uMask: { value: emptyMask },
      uTint: { value: new THREE.Vector3(0, 0, 0.5) },
      uCover: { value: new THREE.Vector2(1, 1) },
      uMean: { value: 0.25 },
      uStrength: { value: 0 },
    };

    const material = new THREE.ShaderMaterial({
      uniforms,
      vertexShader: VERTEX_SHADER,
      fragmentShader: FRAGMENT_SHADER,
      transparent: true,
      depthTest: false,
      depthWrite: false,
    });

    const geometry = new THREE.PlaneGeometry(1, 1);
    const quad = new THREE.Mesh(geometry, material);
    quad.frustumCulled = false;
    scene.add(quad);

    let maskTexture: THREE.DataTexture | null = null;
    let maskData: Uint8Array | null = null;
    let smoothedMask: Uint8Array | null = null;
    let maskLive = false;
    let meanReady = false;

    const paint = () => {
      const tint = resolveHairTint(colorRef.current);
      if (!tint) {
        uniforms.uStrength.value = 0;
        return;
      }
      uniforms.uTint.value.set(tint.hue, tint.saturation, tint.lightness);
      uniforms.uStrength.value = maskLive ? TINT_STRENGTH : 0;
    };

    paintRef.current = paint;
    paint();

    /**
     * Mask dihaluskan antar frame. Model dijalankan 16 kali per detik sedangkan
     * kamera 30-60 fps; tanpa perataan, tepi mask melompat tiap pembaruan dan
     * terlihat seperti garis yang berkedip di sekitar rambut.
     */
    const uploadMask = (mask: HairMask): HairMask => {
      const size = mask.alpha.length;
      if (!smoothedMask || smoothedMask.length !== size) {
        smoothedMask = new Uint8Array(mask.alpha);
      } else {
        for (let i = 0; i < size; i += 1) {
          smoothedMask[i] = smoothedMask[i] * (1 - MASK_BLEND) + mask.alpha[i] * MASK_BLEND;
        }
      }
      const smoothed: HairMask = { alpha: smoothedMask, width: mask.width, height: mask.height };

      const sizeChanged =
        !maskTexture ||
        !maskData ||
        maskTexture.image.width !== mask.width ||
        maskTexture.image.height !== mask.height;

      if (sizeChanged) {
        maskTexture?.dispose();
        maskData = new Uint8Array(size);
        maskData.set(smoothedMask);

        maskTexture = new THREE.DataTexture(
          maskData,
          mask.width,
          mask.height,
          THREE.RedFormat,
          THREE.UnsignedByteType,
        );
        maskTexture.flipY = false;
        maskTexture.unpackAlignment = 1;
        maskTexture.minFilter = THREE.LinearFilter;
        maskTexture.magFilter = THREE.LinearFilter;
        maskTexture.generateMipmaps = false;
        maskTexture.needsUpdate = true;
        uniforms.uMask.value = maskTexture;
        return smoothed;
      }

      if (!maskData || !maskTexture) {
        return smoothed;
      }

      maskData.set(smoothedMask);
      maskTexture.needsUpdate = true;
      return smoothed;
    };

    let width = 1;
    let height = 1;
    let videoWidth = 0;
    let videoHeight = 0;

    const updateCover = () => {
      if (!videoWidth || !videoHeight || width < 1 || height < 1) {
        return;
      }

      const viewAspect = width / height;
      const videoAspect = videoWidth / videoHeight;
      uniforms.uCover.value.set(
        Math.min(1, viewAspect / videoAspect),
        Math.min(1, videoAspect / viewAspect),
      );
    };

    const resize = () => {
      const rect = container.getBoundingClientRect();
      const nextWidth = Math.max(1, Math.round(rect.width));
      const nextHeight = Math.max(1, Math.round(rect.height));
      if (nextWidth === width && nextHeight === height) {
        return;
      }
      width = nextWidth;
      height = nextHeight;
      renderer.setSize(width, height, false);
      updateCover();
    };

    const observer = new ResizeObserver(resize);
    observer.observe(container);
    resize();

    let disposed = false;
    let stream: MediaStream | null = null;
    let segmenter: ImageSegmenter | null = null;
    let raf = 0;
    let lastHairAt = 0;
    let maskMisses = 0;
    let hairSeen = false;

    const startCamera = async () => {
      try {
        const nextStream = await navigator.mediaDevices.getUserMedia({
          video: { facingMode: 'user', width: { ideal: 1280 }, height: { ideal: 720 } },
          audio: false,
        });

        if (disposed) {
          nextStream.getTracks().forEach((track) => track.stop());
          return;
        }

        stream = nextStream;
        video.srcObject = nextStream;
        await video.play().catch(() => {});
        if (!disposed) {
          setStatus('ready');
        }
      } catch (error) {
        if (disposed) {
          return;
        }
        const name = error instanceof DOMException ? error.name : '';
        setStatus(name === 'NotAllowedError' || name === 'SecurityError' ? 'denied' : 'camera-error');
      }
    };

    let startLoop = () => {};

    void (async () => {
      // Model disiapkan sebelum kamera menyala. Kalau sebuah <video> sudah
      // memutar frame, inisialisasi segmenter rambut menggantung tanpa error di
      // MediaPipe 1.2.3; tanpa video yang berjalan, pembuatannya selesai normal.
      try {
        segmenter = await getHairVideoSegmenter();
      } catch {
        if (!disposed) {
          setStatus('model-error');
        }
        return;
      }

      if (disposed) {
        return;
      }

      await startCamera();

      if (disposed) {
        return;
      }

      startLoop();
    })();

    const tick = () => {
      if (disposed) {
        return;
      }
      raf = requestAnimationFrame(tick);

      const now = performance.now();
      const frameReady = video.readyState >= 2 && video.videoWidth > 0;

      if (frameReady && (video.videoWidth !== videoWidth || video.videoHeight !== videoHeight)) {
        videoWidth = video.videoWidth;
        videoHeight = video.videoHeight;
        updateCover();
      }

      if (frameReady && segmenter && now - lastHairAt >= HAIR_INTERVAL_MS) {
        lastHairAt = now;
        try {
          const frame = detectHairFrame(segmenter, video, now);
          if (frame) {
            const mask = uploadMask(frame.mask);

            const mean = sampleHairLuminance(video, mask);
            if (mean !== null) {
              // Rata-rata terang ikut dihaluskan: kalau nilainya melompat tiap
              // frame, warna seluruh rambut berkedip terang-gelap.
              uniforms.uMean.value = meanReady
                ? uniforms.uMean.value * (1 - MEAN_BLEND) + mean * MEAN_BLEND
                : mean;
              meanReady = true;
            }

            maskMisses = 0;
            if (!maskLive) {
              maskLive = true;
              paint();
            }
            if (!hairSeen) {
              hairSeen = true;
              setHairVisible(true);
            }
          } else {
            maskMisses += 1;
            // Tahan mask terakhir sebentar: satu frame gagal bukan alasan
            // melepas warna di tengah gerakan kepala.
            if (maskMisses > MASK_MISS_LIMIT) {
              if (maskLive) {
                maskLive = false;
                paint();
              }
              if (hairSeen) {
                hairSeen = false;
                setHairVisible(false);
              }
            }
          }
        } catch {
          // Frame ditolak MediaPipe (mis. transisi kamera); pakai mask terakhir.
        }
      }

      renderer.render(scene, camera);
    };

    startLoop = () => {
      raf = requestAnimationFrame(tick);
    };

    return () => {
      disposed = true;
      cancelAnimationFrame(raf);
      paintRef.current = () => {};
      observer.disconnect();
      stream?.getTracks().forEach((track) => track.stop());
      video.srcObject = null;
      maskTexture?.dispose();
      emptyMask.dispose();
      videoTexture.dispose();
      geometry.dispose();
      material.dispose();
      renderer.dispose();
      video.remove();
      canvas.remove();
    };
  }, [attempt]);

  // Warna pilihan dipasang tanpa membongkar kamera: cukup perbarui uniform.
  useEffect(() => {
    colorRef.current = color;
    paintRef.current();
  }, [color]);

  return (
    <View className="flex-1">
      <View className="flex-1 overflow-hidden rounded-3xl border border-ink-border bg-black">
        <View ref={containerRef} collapsable={false} style={{ flex: 1 }} />

        <View
          pointerEvents="none"
          className="absolute left-3 top-3 flex-row items-center gap-1.5 rounded-full border border-gold/40 bg-black/55 px-2.5 py-1">
          <View
            className={`h-1.5 w-1.5 rounded-full ${hairVisible ? 'bg-emerald-400' : 'bg-gold'}`}
          />
          <Text className="text-[10px] font-medium text-white/80">Filter rambut</Text>
        </View>

        {status === 'starting' ? (
          <View className="absolute inset-0 items-center justify-center gap-2 bg-black/70">
            <ActivityIndicator size="small" color="#F59E0B" />
            <Text className="text-[11.5px] text-white/70">Menyiapkan kamera...</Text>
          </View>
        ) : null}

        {status !== 'starting' && status !== 'ready' ? (
          <View className="absolute inset-0 items-center justify-center bg-black/75 px-6">
            <Text className="text-center text-[12.5px] leading-5 text-white/80">
              {ERROR_COPY[status]}
            </Text>
            <Pressable
              accessibilityRole="button"
              onPress={retry}
              className="mt-4 min-h-[44px] justify-center rounded-full bg-gold px-4 active:opacity-90">
              <Text className="text-[11.5px] font-extrabold text-ink">Coba Lagi</Text>
            </Pressable>
          </View>
        ) : null}

        {status === 'ready' && !hairVisible ? (
          <View pointerEvents="none" className="absolute inset-x-0 bottom-4 items-center">
            <Text className="rounded-full border border-white/15 bg-black/55 px-3 py-1.5 text-[11px] text-white/75">
              Arahkan kepala ke kamera
            </Text>
          </View>
        ) : null}

        {overlay}
      </View>

      <View className="mt-3">
        <Text className="text-[12px] font-semibold text-white/60">Warna rambut</Text>
        <ScrollView
          horizontal
          showsHorizontalScrollIndicator={false}
          className="mt-2"
          contentContainerStyle={{ gap: 6, alignItems: 'center' }}>
          <Pressable
            accessibilityRole="button"
            accessibilityState={{ selected: color === null }}
            onPress={() => onColorChange(null)}
            className={`h-11 justify-center rounded-full border px-3 ${
              color === null ? 'border-gold bg-gold-soft' : 'border-ink-border bg-ink-card'
            }`}>
            <Text className={`text-[11px] font-bold ${color === null ? 'text-gold' : 'text-white/60'}`}>
              Asli
            </Text>
          </Pressable>
          {HAIR_COLOR_OPTIONS.map((option) => {
            const active = color === option.id;
            const recommended = flattering.includes(option.id);
            return (
              <Pressable
                key={option.id}
                accessibilityRole="button"
                accessibilityLabel={
                  recommended
                    ? `Warna ${option.label}, cocok dengan warna kulitmu`
                    : `Warna ${option.label}`
                }
                accessibilityState={{ selected: active }}
                onPress={() => onColorChange(option.id)}
                className={`h-11 w-11 items-center justify-center rounded-full ${
                  active ? 'border-2 border-gold bg-gold-soft' : 'border border-ink-border bg-ink-card'
                }`}>
                <View
                  style={{
                    backgroundColor: `#${option.hex.toString(16).padStart(6, '0')}`,
                  }}
                  className={`h-6 w-6 rounded-full ${active ? '' : 'border border-white/25'}`}
                />
                {recommended ? (
                  <View className="absolute right-0.5 top-0.5 h-2 w-2 rounded-full border border-ink bg-gold" />
                ) : null}
              </Pressable>
            );
          })}
        </ScrollView>
      </View>
    </View>
  );
}

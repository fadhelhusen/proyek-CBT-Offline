import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  ActivityIndicator,
  Platform,
  Pressable,
  ScrollView,
  StatusBar,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { CameraView, useCameraPermissions } from 'expo-camera';
import { Ionicons } from '@expo/vector-icons';
import { router } from 'expo-router';
import type { Href } from 'expo-router';

import { GradientButton } from '@/components/GradientButton';
import { useAuth } from '@/context/auth-context';
import { konfirmasiHapus } from '@/lib/dialog';
import {
  faceAiService,
  type CapturedFrameInput,
  type FaceVerificationOutcome,
} from '@/services/faceAiService';
import type { NormalizedFaceBox } from '@/domain/rules/faceVision';

const REQUIRED_SAMPLES = 3;

function waitMs(ms: number) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

async function safeTakeFrame(cam: CameraView): Promise<CapturedFrameInput> {
  const opts = {
    base64: Platform.OS === 'web',
    quality: 0.55,
    skipProcessing: false,
    shutterSound: false,
  };
  let lastErr: unknown = null;
  for (let attempt = 0; attempt < 2; attempt++) {
    try {
      const photo = await cam.takePictureAsync(opts);
      if (photo?.uri || photo?.base64) {
        return { uri: photo.uri, base64: photo.base64 };
      }
    } catch (e) {
      lastErr = e;
      await waitMs(400);
    }
  }
  throw lastErr instanceof Error
    ? lastErr
    : new Error('Kamera gagal mengambil frame. Tunggu sebentar lalu coba lagi.');
}

/**
 * Verifikasi Wajah Pengawas (AI On-Device 100% lokal, tanpa kirim foto ke server).
 */
export default function VerifikasiWajahPengawasScreen() {
  const { user } = useAuth();
  const userId = user?.id ?? '';

  const [permission, requestPermission] = useCameraPermissions();
  const cameraRef = useRef<CameraView | null>(null);

  const [hasTemplate, setHasTemplate] = useState(false);
  const [templateInfo, setTemplateInfo] = useState<{ enrolledAt?: string; sampleCount?: number }>({});
  const [verifiedInfo, setVerifiedInfo] = useState<{
    verified: boolean;
    verifiedAt?: string;
    similarity?: number;
  }>({ verified: false });

  const [mode, setMode] = useState<'IDLE' | 'ENROLL' | 'VERIFY'>('IDLE');
  const [facing, setFacing] = useState<'front' | 'back'>('front');
  const [consent, setConsent] = useState(false);
  const [cameraReady, setCameraReady] = useState(Platform.OS === 'web');
  const [busy, setBusy] = useState(false);
  const [sampleStep, setSampleStep] = useState(0);
  const [statusText, setStatusText] = useState('');
  const [errorMsg, setErrorMsg] = useState('');
  const [detectedBox, setDetectedBox] = useState<NormalizedFaceBox | null>(null);
  const [lastOutcome, setLastOutcome] = useState<FaceVerificationOutcome | null>(null);

  const modelStatus = faceAiService.getModelStatus();

  const loadState = useCallback(async () => {
    if (!userId) return;
    const [tpl, ver] = await Promise.all([
      faceAiService.getLocalTemplate(userId),
      faceAiService.getProctorVerificationStatus(userId),
    ]);
    setHasTemplate(tpl !== null);
    setTemplateInfo(tpl ? { enrolledAt: tpl.enrolledAt, sampleCount: tpl.sampleCount } : {});
    setVerifiedInfo(ver);
  }, [userId]);

  useEffect(() => {
    let active = true;
    (async () => {
      if (!userId) return;
      const [tpl, ver] = await Promise.all([
        faceAiService.getLocalTemplate(userId),
        faceAiService.getProctorVerificationStatus(userId),
      ]);
      if (!active) return;
      setHasTemplate(tpl !== null);
      setTemplateInfo(tpl ? { enrolledAt: tpl.enrolledAt, sampleCount: tpl.sampleCount } : {});
      setVerifiedInfo(ver);
    })();
    return () => {
      active = false;
    };
  }, [userId]);

  useEffect(() => {
    if (mode === 'IDLE') return;
    const timer = setTimeout(() => setCameraReady(true), 1200);
    return () => clearTimeout(timer);
  }, [mode, facing]);

  const openCameraFor = async (nextMode: 'ENROLL' | 'VERIFY') => {
    setErrorMsg('');
    setLastOutcome(null);
    setDetectedBox(null);
    if (nextMode === 'ENROLL' && !consent) {
      setErrorMsg('Centang persetujuan pemrosesan biometrik lokal terlebih dahulu.');
      return;
    }
    if (!permission?.granted) {
      const res = await requestPermission();
      if (!res.granted) {
        setErrorMsg('Izin kamera ditolak. Aktifkan izin kamera pada perangkat.');
        return;
      }
    }
    setSampleStep(0);
    setCameraReady(Platform.OS === 'web');
    setMode(nextMode);
  };

  const handleRunEnroll = async () => {
    if (!userId) return;
    setBusy(true);
    setErrorMsg('');
    setSampleStep(0);
    setDetectedBox(null);

    try {
      if (!cameraRef.current) {
        throw new Error('Kamera belum siap. Tunggu 1 detik lalu ulangi.');
      }

      const frames: CapturedFrameInput[] = [];
      for (let i = 0; i < REQUIRED_SAMPLES; i++) {
        setSampleStep(i + 1);
        setStatusText(`Mengambil sampel wajah ${i + 1}/${REQUIRED_SAMPLES}...`);
        const frame = await safeTakeFrame(cameraRef.current);
        const check = await faceAiService.inspectLiveFrame(frame);
        setDetectedBox(check.faceBox);
        if (!check.valid) {
          throw new Error(check.reason ?? `Sampel #${i + 1} gagal validasi wajah.`);
        }
        frames.push(frame);
        if (i < REQUIRED_SAMPLES - 1) await waitMs(350);
      }

      setStatusText('Menyimpan template Int8 terenkripsi di Keystore perangkat...');
      await faceAiService.enrollProctorFace({
        userId,
        consent: true,
        frames,
      });

      setMode('IDLE');
      setStatusText('Pendaftaran wajah pengawas berhasil! Lanjutkan ke Verifikasi Wajah.');
      await loadState();
    } catch (e) {
      setErrorMsg(e instanceof Error ? e.message : 'Gagal mendaftarkan wajah pengawas.');
    } finally {
      setBusy(false);
    }
  };

  const handleRunVerify = async () => {
    if (!userId) return;
    setBusy(true);
    setErrorMsg('');
    setLastOutcome(null);
    setDetectedBox(null);

    try {
      if (!cameraRef.current) {
        throw new Error('Kamera belum siap. Tunggu 1 detik lalu ulangi.');
      }

      setStatusText('Memindai wajah pengawas (frame 1/2)...');
      const frame1 = await safeTakeFrame(cameraRef.current);
      await waitMs(450);
      setStatusText('Memeriksa liveness wajah (frame 2/2)...');
      const frame2 = await safeTakeFrame(cameraRef.current);

      const outcome = await faceAiService.verifyProctorFaceOffline({
        userId,
        primaryFrame: frame1,
        livenessFrame: frame2,
      });

      setDetectedBox(outcome.faceBox);
      setLastOutcome(outcome);

      if (outcome.matched) {
        await faceAiService.markProctorVerified(userId, outcome.similarity);
        setMode('IDLE');
        setStatusText(
          `Verifikasi Berhasil! Kemiripan ${(outcome.similarity * 100).toFixed(1)}% (${outcome.latencyMs} ms).`,
        );
        await loadState();
      } else {
        setErrorMsg(outcome.reason ?? 'Wajah tidak cocok dengan template terdaftar.');
      }
    } catch (e) {
      setErrorMsg(e instanceof Error ? e.message : 'Gagal memverifikasi wajah.');
    } finally {
      setBusy(false);
    }
  };

  const handleDeleteTemplate = () => {
    konfirmasiHapus(
      'Reset Template Wajah',
      'Hapus template wajah lokal di perangkat ini? Anda perlu mendaftar ulang sebelum verifikasi.',
      async () => {
        if (!userId) return;
        await faceAiService.deleteLocalTemplate(userId);
        setLastOutcome(null);
        setStatusText('Template wajah lokal berhasil dihapus.');
        await loadState();
      },
      'Hapus',
    );
  };

  return (
    <SafeAreaView style={styles.safe}>
      <StatusBar barStyle="dark-content" />
      <ScrollView contentContainerStyle={styles.scroll} showsVerticalScrollIndicator={false}>
        <Pressable
          onPress={() => router.replace('/dashboard-guru' as Href)}
          style={styles.backRow}
          hitSlop={10}
        >
          <Ionicons name="arrow-back" size={22} color="#0F172A" />
          <Text style={styles.backText}>Dashboard Guru</Text>
        </Pressable>

        <Text style={styles.title}>Verifikasi Wajah Pengawas</Text>
        <Text style={styles.subtitle}>
          AI On-Device lokal ({modelStatus.modelName}) • Foto tidak pernah dikirim ke server
        </Text>

        {/* Status Card */}
        <View style={styles.card}>
          <View style={styles.rowBetween}>
            <Text style={styles.cardTitle}>Status Pengawas</Text>
            <View
              style={[
                styles.badge,
                { backgroundColor: verifiedInfo.verified ? '#E8FBEF' : '#FEF3C7' },
              ]}
            >
              <Text
                style={[
                  styles.badgeText,
                  { color: verifiedInfo.verified ? '#16A34A' : '#D97706' },
                ]}
              >
                {verifiedInfo.verified ? 'Terverifikasi' : 'Belum Verifikasi'}
              </Text>
            </View>
          </View>

          <Text style={styles.infoLine}>
            Template Lokal:{' '}
            <Text style={styles.bold}>
              {hasTemplate
                ? `Terdaftar (${templateInfo.sampleCount ?? 3} sampel)`
                : 'Belum terdaftar'}
            </Text>
          </Text>

          {verifiedInfo.verified && verifiedInfo.verifiedAt ? (
            <Text style={styles.infoLine}>
              Terakhir diverifikasi:{' '}
              <Text style={styles.bold}>
                {new Date(verifiedInfo.verifiedAt).toLocaleTimeString('id-ID')} (
                {((verifiedInfo.similarity ?? 0) * 100).toFixed(1)}%)
              </Text>
            </Text>
          ) : null}

          <View style={styles.noticeBox}>
            <Ionicons name="shield-checkmark-outline" size={16} color="#0F6BFF" />
            <Text style={styles.noticeText}>{modelStatus.notice}</Text>
          </View>
        </View>

        {statusText ? (
          <View style={styles.successBox}>
            <Ionicons name="checkmark-circle" size={18} color="#16A34A" />
            <Text style={styles.successText}>{statusText}</Text>
          </View>
        ) : null}

        {errorMsg ? (
          <View style={styles.errorBox}>
            <Ionicons name="alert-circle" size={18} color="#DC2626" />
            <Text style={styles.errorText}>{errorMsg}</Text>
          </View>
        ) : null}

        {/* Mode Kamera Aktif */}
        {mode !== 'IDLE' ? (
          <View style={styles.card}>
            <View style={styles.rowBetween}>
              <Text style={styles.cardTitle}>
                {mode === 'ENROLL'
                  ? `Pendaftaran Wajah (${sampleStep}/${REQUIRED_SAMPLES})`
                  : 'Verifikasi Wajah Live'}
              </Text>
              <Pressable
                onPress={() => {
                  setCameraReady(Platform.OS === 'web');
                  setFacing((f) => (f === 'front' ? 'back' : 'front'));
                }}
                style={styles.flipBtn}
              >
                <Ionicons name="camera-reverse-outline" size={18} color="#0F6BFF" />
                <Text style={styles.flipText}>Putar</Text>
              </Pressable>
            </View>

            <View style={styles.cameraBox}>
              <CameraView
                ref={cameraRef}
                style={StyleSheet.absoluteFill}
                facing={facing}
                onCameraReady={() => setCameraReady(true)}
              />
              <View style={styles.ovalGuide} pointerEvents="none" />
              {detectedBox ? (
                <View
                  pointerEvents="none"
                  style={[
                    styles.faceBoxOverlay,
                    {
                      left: `${detectedBox.x * 100}%`,
                      top: `${detectedBox.y * 100}%`,
                      width: `${detectedBox.width * 100}%`,
                      height: `${detectedBox.height * 100}%`,
                    },
                  ]}
                />
              ) : null}
            </View>

            <Text style={styles.camHint}>
              Posisikan wajah lurus di tengah bingkai oval dengan pencahayaan cukup.
            </Text>

            <View style={{ marginTop: 14, gap: 10 }}>
              {busy ? (
                <View style={styles.busyBtn}>
                  <ActivityIndicator color="#FFFFFF" />
                  <Text style={styles.busyText}>{statusText || 'Memproses AI On-Device...'}</Text>
                </View>
              ) : (
                <View style={!cameraReady ? { opacity: 0.5 } : undefined}>
                  <GradientButton
                    text={mode === 'ENROLL' ? 'Ambil 3 Sampel Wajah' : 'Mulai Verifikasi Wajah'}
                    onPress={mode === 'ENROLL' ? handleRunEnroll : handleRunVerify}
                  />
                </View>
              )}

              <Pressable
                onPress={() => {
                  setMode('IDLE');
                  setErrorMsg('');
                }}
                style={styles.cancelBtn}
                disabled={busy}
              >
                <Text style={styles.cancelText}>Tutup Kamera</Text>
              </Pressable>
            </View>
          </View>
        ) : (
          /* Mode Idle */
          <View style={styles.card}>
            {!hasTemplate ? (
              <>
                <Text style={styles.cardTitle}>1. Daftar Wajah Pengawas</Text>
                <Text style={styles.desc}>
                  Wajah pengawas didaftarkan sekali secara lokal (3 sampel) untuk mengaktifkan penerbitan Token Sesi Kunci (6 angka).
                </Text>

                <Pressable
                  onPress={() => setConsent((c) => !c)}
                  style={styles.consentRow}
                >
                  <Ionicons
                    name={consent ? 'checkbox' : 'square-outline'}
                    size={22}
                    color={consent ? '#0F6BFF' : '#94A3B8'}
                  />
                  <Text style={styles.consentText}>
                    Saya menyetujui penyimpanan template vektor wajah terenkripsi secara lokal di perangkat ini.
                  </Text>
                </Pressable>

                <GradientButton
                  text="Buka Kamera & Daftar Wajah"
                  onPress={() => openCameraFor('ENROLL')}
                />
              </>
            ) : (
              <>
                <Text style={styles.cardTitle}>Verifikasi Identitas Pengawas</Text>
                <Text style={styles.desc}>
                  Lakukan verifikasi wajah on-device untuk mengaktifkan izin menerbitkan Token Sesi Kunci (6 angka) selama 8 jam.
                </Text>

                <View style={{ marginTop: 14, gap: 10 }}>
                  <GradientButton
                    text="Verifikasi Wajah Sekarang"
                    onPress={() => openCameraFor('VERIFY')}
                  />

                  {verifiedInfo.verified ? (
                    <Pressable
                      onPress={() => router.push('/pengawasan' as Href)}
                      style={styles.goProctorBtn}
                    >
                      <Ionicons name="key-outline" size={18} color="#16A34A" />
                      <Text style={styles.goProctorText}>Lanjut ke Pengawasan & Token Kunci ›</Text>
                    </Pressable>
                  ) : null}

                  <Pressable onPress={handleDeleteTemplate} style={styles.resetBtn}>
                    <Ionicons name="trash-outline" size={16} color="#DC2626" />
                    <Text style={styles.resetText}>Hapus & Daftar Ulang Template Wajah</Text>
                  </Pressable>
                </View>
              </>
            )}
          </View>
        )}

        {/* Metrik hasil terakhir */}
        {lastOutcome ? (
          <View style={styles.card}>
            <Text style={styles.cardTitle}>Detail Hasil Inferensi AI Lokal</Text>
            <Text style={styles.metricLine}>
              Skor Kemiripan: {(lastOutcome.similarity * 100).toFixed(1)}% (Threshold:{' '}
              {(lastOutcome.threshold * 100).toFixed(0)}%)
            </Text>
            <Text style={styles.metricLine}>
              Cahaya: {(lastOutcome.brightnessScore * 100).toFixed(0)}% • Ketajaman:{' '}
              {(lastOutcome.sharpnessScore * 100).toFixed(0)}% • Simetri:{' '}
              {(lastOutcome.symmetryScore * 100).toFixed(0)}%
            </Text>
            <Text style={styles.metricLine}>
              Latensi: {lastOutcome.latencyMs} ms
              {lastOutcome.livenessDelta !== undefined
                ? ` • Delta Liveness: ${lastOutcome.livenessDelta}`
                : ''}
            </Text>
          </View>
        ) : null}
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1, backgroundColor: '#F8FBFF' },
  scroll: { padding: 22, paddingBottom: 48 },
  backRow: { flexDirection: 'row', alignItems: 'center', marginBottom: 14 },
  backText: { fontSize: 15, fontWeight: '600', color: '#0F172A', marginLeft: 8 },
  title: { fontSize: 26, fontWeight: '800', color: '#0F172A' },
  subtitle: { fontSize: 13, color: '#64748B', marginTop: 4, marginBottom: 18 },
  card: {
    backgroundColor: '#FFFFFF',
    borderRadius: 22,
    padding: 18,
    marginBottom: 16,
    shadowColor: '#0D1F47',
    shadowOffset: { width: 0, height: 8 },
    shadowOpacity: 0.06,
    shadowRadius: 14,
    elevation: 3,
  },
  rowBetween: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  cardTitle: { fontSize: 16, fontWeight: '700', color: '#0F172A' },
  badge: { paddingHorizontal: 10, paddingVertical: 5, borderRadius: 999 },
  badgeText: { fontSize: 11, fontWeight: '700' },
  infoLine: { fontSize: 13, color: '#475569', marginTop: 8 },
  bold: { fontWeight: '700', color: '#0F172A' },
  noticeBox: {
    flexDirection: 'row',
    gap: 8,
    backgroundColor: '#EFF6FF',
    borderRadius: 12,
    padding: 10,
    marginTop: 12,
  },
  noticeText: { flex: 1, fontSize: 11, color: '#1E40AF', lineHeight: 16 },
  successBox: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    backgroundColor: '#E8FBEF',
    padding: 12,
    borderRadius: 14,
    marginBottom: 14,
  },
  successText: { flex: 1, fontSize: 12, color: '#15803D', fontWeight: '700' },
  errorBox: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    backgroundColor: '#FEE2E2',
    padding: 12,
    borderRadius: 14,
    marginBottom: 14,
  },
  errorText: { flex: 1, fontSize: 12, color: '#DC2626', fontWeight: '600' },
  desc: { fontSize: 13, color: '#64748B', lineHeight: 19, marginTop: 6 },
  consentRow: { flexDirection: 'row', alignItems: 'flex-start', gap: 10, marginVertical: 16 },
  consentText: { flex: 1, fontSize: 12, color: '#334155', lineHeight: 18 },
  cameraBox: {
    width: '100%',
    height: 320,
    borderRadius: 20,
    overflow: 'hidden',
    backgroundColor: '#0F172A',
    marginTop: 12,
    alignItems: 'center',
    justifyContent: 'center',
  },
  ovalGuide: {
    width: 175,
    height: 225,
    borderRadius: 95,
    borderWidth: 2.5,
    borderColor: '#38BDF8',
    borderStyle: 'dashed',
  },
  faceBoxOverlay: {
    position: 'absolute',
    borderWidth: 2,
    borderColor: '#22C55E',
    borderRadius: 12,
  },
  camHint: { fontSize: 12, color: '#64748B', textAlign: 'center', marginTop: 10 },
  flipBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    backgroundColor: '#EAF2FF',
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: 10,
  },
  flipText: { fontSize: 12, fontWeight: '700', color: '#0F6BFF' },
  busyBtn: {
    height: 50,
    borderRadius: 14,
    backgroundColor: '#2575FC',
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 10,
  },
  busyText: { color: '#FFFFFF', fontSize: 13, fontWeight: '700' },
  cancelBtn: {
    height: 44,
    borderRadius: 12,
    backgroundColor: '#F1F5F9',
    alignItems: 'center',
    justifyContent: 'center',
  },
  cancelText: { fontSize: 13, fontWeight: '600', color: '#475569' },
  goProctorBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    height: 46,
    borderRadius: 14,
    backgroundColor: '#E8FBEF',
    borderWidth: 1,
    borderColor: '#BBF7D0',
  },
  goProctorText: { fontSize: 13, fontWeight: '700', color: '#16A34A' },
  resetBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    height: 44,
    borderRadius: 14,
    backgroundColor: '#FEF2F2',
  },
  resetText: { fontSize: 13, fontWeight: '600', color: '#DC2626' },
  metricLine: { fontSize: 12, color: '#475569', marginTop: 6 },
});

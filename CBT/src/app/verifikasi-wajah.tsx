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
import { router, useLocalSearchParams } from 'expo-router';
import type { Href } from 'expo-router';

import { GradientButton } from '@/components/GradientButton';
import { useAuth } from '@/context/auth-context';
import { konfirmasiHapus } from '@/lib/dialog';
import {
  EXAM_PROCTOR_TEMPLATE_ID,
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
    : new Error('Kamera belum berhasil mengambil gambar. Tunggu sebentar lalu coba lagi ya.');
}

/**
 * Verifikasi Wajah Pengawas (AI On-Device 100% lokal, tanpa kirim foto ke server).
 */
export default function VerifikasiWajahPengawasScreen() {
  const { user } = useAuth();
  const params = useLocalSearchParams<{ examId?: string; examTitle?: string }>();
  const examId = params.examId ?? '';
  const examTitle = params.examTitle ?? '';
  const isExamFlow = Boolean(examId);
  const templateOwnerId = isExamFlow ? EXAM_PROCTOR_TEMPLATE_ID : (user?.id ?? '');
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
    if (!templateOwnerId) return;
    const [tpl, ver] = await Promise.all([
      faceAiService.getLocalTemplate(templateOwnerId),
      isExamFlow
        ? faceAiService.getExamProctorFaceStatus(examId)
        : faceAiService.getProctorVerificationStatus(userId),
    ]);
    setHasTemplate(tpl !== null);
    setTemplateInfo(tpl ? { enrolledAt: tpl.enrolledAt, sampleCount: tpl.sampleCount } : {});
    setVerifiedInfo(ver);
  }, [templateOwnerId, isExamFlow, examId, userId]);

  useEffect(() => {
    let active = true;
    (async () => {
      if (!templateOwnerId) return;
      const [tpl, ver] = await Promise.all([
        faceAiService.getLocalTemplate(templateOwnerId),
        isExamFlow
          ? faceAiService.getExamProctorFaceStatus(examId)
          : faceAiService.getProctorVerificationStatus(userId),
      ]);
      if (!active) return;
      setHasTemplate(tpl !== null);
      setTemplateInfo(tpl ? { enrolledAt: tpl.enrolledAt, sampleCount: tpl.sampleCount } : {});
      setVerifiedInfo(ver);
    })();
    return () => {
      active = false;
    };
  }, [templateOwnerId, isExamFlow, examId, userId]);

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
      setErrorMsg('Centang persetujuan terlebih dahulu ya.');
      return;
    }
    if (!permission?.granted) {
      const res = await requestPermission();
      if (!res.granted) {
        setErrorMsg('Izinkan akses kamera di pengaturan HP agar verifikasi wajah bisa berjalan.');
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
        setStatusText(`Mengambil foto wajah (${i + 1}/${REQUIRED_SAMPLES})...`);
        const frame = await safeTakeFrame(cameraRef.current);
        const check = await faceAiService.inspectLiveFrame(frame);
        setDetectedBox(check.faceBox);
        if (!check.valid) {
          throw new Error(check.reason ?? 'Wajah belum terlihat jelas. Coba arahkan wajah lurus ke kamera.');
        }
        frames.push(frame);
        if (i < REQUIRED_SAMPLES - 1) await waitMs(350);
      }

      setStatusText('Menyimpan data wajah dengan aman di HP...');
      await faceAiService.enrollProctorFace({
        userId: templateOwnerId,
        consent: true,
        frames,
      });

      setMode('IDLE');
      setStatusText('Wajah berhasil didaftarkan! Sekarang kamu bisa melakukan verifikasi wajah.');
      await loadState();
    } catch (e) {
      setErrorMsg(e instanceof Error ? e.message : 'Gagal mendaftarkan wajah pengawas.');
    } finally {
      setBusy(false);
    }
  };

  const handleRunVerify = async () => {
    if (!templateOwnerId) return;
    setBusy(true);
    setErrorMsg('');
    setLastOutcome(null);
    setDetectedBox(null);

    try {
      if (!cameraRef.current) {
        throw new Error('Kamera belum siap. Tunggu 1 detik lalu ulangi.');
      }

      setStatusText('Memeriksa wajah pengawas...');
      const frame1 = await safeTakeFrame(cameraRef.current);
      await waitMs(450);
      setStatusText('Memastikan keaslian wajah...');
      const frame2 = await safeTakeFrame(cameraRef.current);

      const outcome = isExamFlow
        ? await faceAiService.verifyLiveProctorFaceForExam({
            primaryFrame: frame1,
            livenessFrame: frame2,
          })
        : await faceAiService.verifyProctorFaceOffline({
            userId,
            primaryFrame: frame1,
            livenessFrame: frame2,
          });

      setDetectedBox(outcome.faceBox);
      setLastOutcome(outcome);

      if (outcome.matched) {
        if (isExamFlow) {
          await faceAiService.markExamProctorFaceVerified(examId, outcome.similarity);
        } else {
          await faceAiService.markProctorVerified(userId, outcome.similarity);
        }
        setMode('IDLE');
        setStatusText(
          isExamFlow
            ? `Wajah pengawas terverifikasi (${(outcome.similarity * 100).toFixed(0)}%)! Sekarang silakan lanjut mematikan koneksi (Mode Pesawat).`
            : `Wajah cocok! Identitas pengawas berhasil diverifikasi (${(outcome.similarity * 100).toFixed(0)}%).`,
        );
        await loadState();
      } else {
        setErrorMsg(outcome.reason ?? 'Wajah belum cocok. Coba hadapkan wajah lurus di tempat yang terang.');
      }
    } catch (e) {
      setErrorMsg(e instanceof Error ? e.message : 'Gagal memverifikasi wajah.');
    } finally {
      setBusy(false);
    }
  };

  const handleDeleteTemplate = () => {
    konfirmasiHapus(
      'Hapus Data Wajah',
      'Hapus data wajah yang tersimpan di HP ini? Kamu perlu mendaftarkan wajah ulang sebelum verifikasi lagi.',
      async () => {
        if (!templateOwnerId) return;
        await faceAiService.deleteLocalTemplate(templateOwnerId);
        if (isExamFlow) {
          await faceAiService.clearExamProctorFaceVerified(examId);
        }
        setLastOutcome(null);
        setStatusText('Data wajah berhasil dihapus.');
        await loadState();
      },
      'Hapus',
    );
  };

  const handleGoBack = () => {
    if (isExamFlow) {
      router.navigate({ pathname: '/detail-ujian', params: { id: examId } } as unknown as Href);
    } else if (user?.role === 'admin') {
      router.navigate('/dashboard-admin' as Href);
    } else {
      router.navigate('/dashboard-guru' as Href);
    }
  };

  return (
    <SafeAreaView style={styles.safe}>
      <StatusBar barStyle="dark-content" />
      <ScrollView contentContainerStyle={styles.scroll} showsVerticalScrollIndicator={false}>
        <Pressable onPress={handleGoBack} style={styles.backRow} hitSlop={10}>
          <Ionicons name="arrow-back" size={22} color="#0F172A" />
          <Text style={styles.backText}>{isExamFlow ? 'Detail Ujian' : 'Dashboard Guru'}</Text>
        </Pressable>

        {isExamFlow ? (
          <View style={styles.stepper}>
            {['1. Unduh', '2. Wajah', '3. Offline', '4. Kode', '5. Ujian'].map((s, idx) => (
              <View
                key={s}
                style={[
                  styles.stepPill,
                  idx === 1 && styles.stepPillActive,
                  idx < 1 && styles.stepPillDone,
                ]}
              >
                <Text
                  style={[styles.stepText, (idx === 1 || idx < 1) && styles.stepTextActive]}
                >
                  {s}
                </Text>
              </View>
            ))}
          </View>
        ) : null}

        <Text style={styles.title}>Verifikasi Wajah Pengawas</Text>
        <Text style={styles.subtitle}>
          {isExamFlow
            ? `Sebelum mematikan koneksi internet${examTitle ? ` untuk ${examTitle}` : ''}, arahkan kamera ke wajah pengawas ruang ujian terlebih dahulu.`
            : 'Pastikan identitas pengawas langsung di HP kamu — privasi terjaga karena foto tidak pernah dikirim ke mana pun'}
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
                {verifiedInfo.verified ? 'Sudah Terverifikasi' : 'Belum Verifikasi'}
              </Text>
            </View>
          </View>

          <Text style={styles.infoLine}>
            Data Wajah di HP:{' '}
            <Text style={styles.bold}>
              {hasTemplate
                ? `Sudah terdaftar (${templateInfo.sampleCount ?? 3} foto)`
                : 'Belum terdaftar'}
            </Text>
          </Text>

          {verifiedInfo.verified && verifiedInfo.verifiedAt ? (
            <Text style={styles.infoLine}>
              Terverifikasi pukul:{' '}
              <Text style={styles.bold}>
                {new Date(verifiedInfo.verifiedAt).toLocaleTimeString('id-ID')}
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
                  : 'Cek Wajah Pengawas'}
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
                  <Text style={styles.busyText}>{statusText || 'Sedang memeriksa wajah...'}</Text>
                </View>
              ) : (
                <View style={!cameraReady ? { opacity: 0.5 } : undefined}>
                  <GradientButton
                    text={mode === 'ENROLL' ? 'Ambil Foto Wajah' : 'Cek Wajah Sekarang'}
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
            {isExamFlow ? (
              <>
                <Text style={styles.cardTitle}>
                  {verifiedInfo.verified
                    ? 'Wajah Pengawas Sudah Terverifikasi'
                    : 'Pindai Wajah Pengawas Ruang'}
                </Text>
                <Text style={styles.desc}>
                  {verifiedInfo.verified
                    ? 'Verifikasi wajah pengawas selesai. Lanjutkan ke langkah berikutnya untuk mematikan koneksi internet (Mode Pesawat).'
                    : 'Tunjukkan HP ini kepada pengawas ruang agar kamera dapat memverifikasi wajah pengawas sebelum kamu mematikan koneksi.'}
                </Text>

                <View style={{ marginTop: 14, gap: 10 }}>
                  {verifiedInfo.verified ? (
                    <GradientButton
                      text="Lanjut Matikan Koneksi (Mode Pesawat)"
                      onPress={() =>
                        router.push({
                          pathname: '/exam-readiness',
                          params: { id: examId },
                        } as unknown as Href)
                      }
                    />
                  ) : null}

                  {verifiedInfo.verified ? (
                    <Pressable
                      onPress={() => openCameraFor('VERIFY')}
                      style={styles.secondaryExamBtn}
                    >
                      <Ionicons name="scan-outline" size={16} color="#0F6BFF" />
                      <Text style={styles.secondaryExamBtnText}>Verifikasi Ulang Wajah Pengawas</Text>
                    </Pressable>
                  ) : (
                    <GradientButton
                      text="Buka Kamera & Verifikasi Pengawas"
                      onPress={() => openCameraFor('VERIFY')}
                    />
                  )}
                </View>
              </>
            ) : !hasTemplate ? (
              <>
                <Text style={styles.cardTitle}>1. Daftarkan Wajah Pengawas</Text>
                <Text style={styles.desc}>
                  Cukup daftar sekali di HP ini agar kamu bisa melihat kode pembuka ujian (6 angka) untuk membantu siswa.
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
                    Saya setuju data pengenalan wajah disimpan aman hanya di HP ini.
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
                  Cek wajahmu sebentar untuk membuka fitur pengawasan & kode pembuka ujian selama 8 jam ke depan.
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
                      <Text style={styles.goProctorText}>Lanjut ke Pengawasan Ujian ›</Text>
                    </Pressable>
                  ) : null}

                  <Pressable onPress={handleDeleteTemplate} style={styles.resetBtn}>
                    <Ionicons name="trash-outline" size={16} color="#DC2626" />
                    <Text style={styles.resetText}>Hapus & Daftar Ulang Wajah</Text>
                  </Pressable>
                </View>
              </>
            )}
          </View>
        )}

        {/* Ringkasan hasil terakhir */}
        {lastOutcome ? (
          <View style={styles.card}>
            <Text style={styles.cardTitle}>Hasil Pemeriksaan Terakhir</Text>
            <Text style={styles.metricLine}>
              Status: {lastOutcome.matched ? 'Wajah cocok dan terverifikasi' : 'Wajah belum cocok'}
            </Text>
            <Text style={styles.metricLine}>
              Tingkat kecocokan: {(lastOutcome.similarity * 100).toFixed(0)}%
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
  stepper: { flexDirection: 'row', gap: 5, marginBottom: 14 },
  stepPill: {
    flex: 1,
    paddingVertical: 6,
    borderRadius: 999,
    backgroundColor: '#E2EEFF',
    alignItems: 'center',
  },
  stepPillActive: { backgroundColor: '#2575FC' },
  stepPillDone: { backgroundColor: '#16A34A' },
  stepText: { fontSize: 10, fontWeight: '700', color: '#64748B' },
  stepTextActive: { color: '#FFFFFF' },
  secondaryExamBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    height: 44,
    borderRadius: 14,
    backgroundColor: '#EFF6FF',
    borderWidth: 1,
    borderColor: '#BFDBFE',
  },
  secondaryExamBtnText: { fontSize: 13, fontWeight: '700', color: '#0F6BFF' },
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

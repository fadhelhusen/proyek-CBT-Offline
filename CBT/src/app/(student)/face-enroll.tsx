import { useRef, useState } from 'react';
import { Platform, Pressable, ScrollView, StyleSheet, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { CameraView, useCameraPermissions } from 'expo-camera';
import { Ionicons } from '@expo/vector-icons';
import { router } from 'expo-router';
import { Card } from '@/components/Card';
import { GradientButton } from '@/components/GradientButton';
import { ScreenBackground } from '@/components/layout/ScreenBackground';
import { ThemedText } from '@/components/themed-text';
import { StatusBadge } from '@/components/ui/StatusBadge';
import { Radius } from '@/constants/theme';
import { useTheme } from '@/hooks/use-theme';
import { faceAiService, type CapturedFrameInput } from '@/services/faceAiService';
import { useAuth } from '@/stores/AuthContext';
import { useToast } from '@/stores/ToastContext';

const REQUIRED_SAMPLES = 3;
const SAMPLE_PROMPTS = [
  'Sampel 1/3 — Hadapkan wajah lurus ke kamera',
  'Sampel 2/3 — Pertahankan posisi, ekspresi natural',
  'Sampel 3/3 — Konfirmasi akhir template wajah',
];

function waitMs(ms: number) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

export default function FaceEnrollScreen() {
  const theme = useTheme();
  const { showToast } = useToast();
  const { session, refreshSession } = useAuth();
  const [permission, requestPermission] = useCameraPermissions();
  const cameraRef = useRef<CameraView | null>(null);

  const [guardianConsent, setGuardianConsent] = useState(false);
  const [cameraActive, setCameraActive] = useState(false);
  const [cameraReady, setCameraReady] = useState(Platform.OS === 'web');
  const [enrolling, setEnrolling] = useState(false);
  const [captureStep, setCaptureStep] = useState(0); // 0..3
  const [statusHint, setStatusHint] = useState('');
  const [error, setError] = useState('');
  const [resultMeta, setResultMeta] = useState<{
    brightness: number;
    sharpness: number;
    skinRatio: number;
    symmetry: number;
    sampleCount: number;
  } | null>(null);

  const modelStatus = faceAiService.getModelStatus();

  async function handleOpenCamera() {
    setError('');
    if (!guardianConsent) {
      setError('Consent biometrik wajib disetujui.');
      return;
    }
    if (!permission?.granted) {
      const res = await requestPermission();
      if (!res.granted) {
        setError('Izin kamera ditolak. Aktifkan izin kamera pada perangkat.');
        return;
      }
    }
    setCaptureStep(0);
    setStatusHint(SAMPLE_PROMPTS[0]);
    setCameraActive(true);
  }

  async function handleCaptureAndEnroll() {
    const uid = session?.user_id;
    const sid = session?.activeMembership?.school_id;
    if (!uid || !sid) return;

    setError('');
    setEnrolling(true);
    setCaptureStep(0);

    try {
      if (!cameraRef.current) {
        throw new Error('Kamera depan belum siap. Tunggu 1 detik lalu ulangi.');
      }

      const frames: CapturedFrameInput[] = [];

      for (let i = 0; i < REQUIRED_SAMPLES; i++) {
        setStatusHint(SAMPLE_PROMPTS[i]);
        const photo = await cameraRef.current.takePictureAsync({
          base64: true,
          quality: 0.45,
          skipProcessing: true,
        });

        if (!photo?.base64 && !photo?.uri) {
          throw new Error(`Gagal membaca frame kamera pada sampel #${i + 1}.`);
        }

        const frame: CapturedFrameInput = { uri: photo.uri, base64: photo.base64 };
        // Real-time pixel quality & face presence validation per sample
        const check = await faceAiService.inspectLiveFrame(frame);
        if (!check.valid) {
          throw new Error(
            `Sampel #${i + 1}: ${check.reason ?? 'Wajah tidak terdeteksi jelas.'}`,
          );
        }

        frames.push(frame);
        setCaptureStep(i + 1);
        if (i < REQUIRED_SAMPLES - 1) {
          await waitMs(320);
        }
      }

      setStatusHint('Menghitung centroid 192-D & menyimpan ke Keystore lokal...');
      const res = await faceAiService.enrollStudentFace({
        userId: uid,
        schoolId: sid,
        guardianConsent,
        frames,
      });

      setCameraActive(false);
      setResultMeta({
        brightness: res.brightnessScore,
        sharpness: res.sharpnessScore,
        skinRatio: res.skinRatio,
        symmetry: res.symmetryScore,
        sampleCount: res.template.sampleCount,
      });
      showToast({
        tone: 'success',
        message: 'Enrolment 3 sampel wajah berhasil disimpan terenkripsi lokal.',
      });
      await refreshSession();
    } catch (e) {
      const msg = e instanceof Error ? e.message : 'Enrolment gagal.';
      setError(msg);
      showToast({ tone: 'error', message: msg });
      setCaptureStep(0);
    } finally {
      setEnrolling(false);
      setStatusHint('');
    }
  }

  return (
    <SafeAreaView style={[styles.safe, { backgroundColor: theme.background }]}>
      <ScreenBackground />
      <ScrollView contentContainerStyle={styles.scroll} showsVerticalScrollIndicator={false}>
        <Pressable onPress={() => router.back()} style={styles.backRow} hitSlop={10}>
          <Ionicons name="arrow-back" size={22} color={theme.text} />
          <ThemedText type="smallBold" style={styles.ml8}>
            Profil
          </ThemedText>
        </Pressable>

        <ThemedText type="hero">Enrolment Wajah</ThemedText>
        <ThemedText type="small" themeColor="textMuted" style={styles.mt4}>
          Engine: {modelStatus.modelName} v{modelStatus.modelVersion} • Threshold{' '}
          {Math.round(modelStatus.threshold * 100)}%
        </ThemedText>

        <Card style={styles.card}>
          <StatusBadge label="On-Device Pixel Vision v3" tone="info" icon="shield-checkmark" />
          <ThemedText type="caption" themeColor="textSecondary" style={styles.mt8}>
            • Dekode piksel 2D + deteksi wajah (YCbCr & simetri bilateral) langsung di perangkat.{'\n'}
            • Mengambil 3 sampel beruntun untuk membangun centroid deskriptor 192-D HOG.{'\n'}
            • Template disimpan terenkripsi di SecureStore/Keystore (foto mentah tidak di-upload).
          </ThemedText>
        </Card>

        {resultMeta ? (
          <Card style={styles.card}>
            <StatusBadge label="Enrolled (3 Sampel)" tone="success" icon="checkmark-circle" />
            <ThemedText type="subtitle" style={styles.mt10}>
              Template Wajah Terverifikasi & Tersimpan
            </ThemedText>
            <View style={[styles.metricsBox, { backgroundColor: theme.backgroundElement }]}>
              <ThemedText type="caption" themeColor="textSecondary">
                Sampel: {resultMeta.sampleCount} frame • Brightness:{' '}
                {(resultMeta.brightness * 100).toFixed(0)}% • Sharpness:{' '}
                {(resultMeta.sharpness * 100).toFixed(0)}%
              </ThemedText>
              <ThemedText type="caption" themeColor="textSecondary" style={styles.mt4}>
                Face Coverage: {(resultMeta.skinRatio * 100).toFixed(0)}% • Symmetry:{' '}
                {(resultMeta.symmetry * 100).toFixed(0)}% • Storage: Encrypted Keystore
              </ThemedText>
            </View>
            <GradientButton text="Selesai" onPress={() => router.back()} style={styles.mt14} />
          </Card>
        ) : cameraActive ? (
          <Card style={styles.card}>
            <View style={styles.rowBetween}>
              <ThemedText type="subtitle">Pindai 3 Sampel Wajah</ThemedText>
              <StatusBadge
                label={`${captureStep}/${REQUIRED_SAMPLES}`}
                tone={captureStep === REQUIRED_SAMPLES ? 'success' : 'info'}
              />
            </View>

            <View style={[styles.cameraFrame, { backgroundColor: theme.backgroundElement }]}>
              <CameraView
                ref={cameraRef}
                style={StyleSheet.absoluteFill}
                facing="front"
                onCameraReady={() => setCameraReady(true)}
              />
              <View
                style={[
                  styles.ovalGuide,
                  {
                    borderColor:
                      captureStep > 0 ? theme.success : error ? theme.danger : theme.primary,
                  },
                ]}
              />
            </View>

            {/* 3-Sample Progress Dots */}
            <View style={styles.dotsRow}>
              {[1, 2, 3].map((step) => {
                const done = captureStep >= step;
                return (
                  <View
                    key={step}
                    style={[
                      styles.samplePill,
                      {
                        backgroundColor: done ? theme.successTint : theme.backgroundElement,
                        borderColor: done ? theme.success : theme.surfaceBorder,
                      },
                    ]}
                  >
                    <Ionicons
                      name={done ? 'checkmark-circle' : 'ellipse-outline'}
                      size={14}
                      color={done ? theme.success : theme.textSoft}
                    />
                    <ThemedText
                      type="caption"
                      themeColor={done ? 'success' : 'textMuted'}
                      style={{ fontWeight: '600', marginLeft: 4 }}
                    >
                      Sampel {step}
                    </ThemedText>
                  </View>
                );
              })}
            </View>

            <ThemedText type="caption" themeColor="textMuted" style={styles.mb10}>
              {statusHint ||
                (cameraReady
                  ? 'Posisikan wajah di tengah bingkai oval dengan pencahayaan merata, lalu tekan Mulai Scan.'
                  : 'Menginisialisasi kamera depan...')}
            </ThemedText>

            {!!error && (
              <View style={[styles.errorBox, { backgroundColor: theme.dangerTint }]}>
                <ThemedText type="small" themeColor="danger">
                  {error}
                </ThemedText>
              </View>
            )}

            <View style={styles.btnRow}>
              <View style={styles.flex1}>
                <GradientButton
                  text="Batal"
                  variant="outline"
                  onPress={() => setCameraActive(false)}
                  disabled={enrolling}
                />
              </View>
              <View style={styles.flex2}>
                <GradientButton
                  text={enrolling ? `Memindai (${captureStep}/${REQUIRED_SAMPLES})...` : 'Mulai Scan 3 Sampel'}
                  icon="scan-outline"
                  loading={enrolling}
                  disabled={!cameraReady && Platform.OS !== 'web'}
                  onPress={handleCaptureAndEnroll}
                />
              </View>
            </View>
          </Card>
        ) : (
          <Card style={styles.card}>
            <ThemedText type="subtitle">Consent Biometrik Lokal</ThemedText>
            <Pressable
              onPress={() => {
                setGuardianConsent((v) => !v);
                setError('');
              }}
              style={styles.checkboxRow}
              accessibilityRole="checkbox"
              accessibilityState={{ checked: guardianConsent }}
            >
              <Ionicons
                name={guardianConsent ? 'checkbox' : 'square-outline'}
                size={24}
                color={guardianConsent ? theme.primary : theme.textSoft}
              />
              <ThemedText type="small" style={styles.checkboxLabel}>
                Setuju pemrosesan biometrik wajah lokal (on-device) untuk verifikasi peserta ujian
                EduCBT.
              </ThemedText>
            </Pressable>

            {!!error && (
              <ThemedText type="small" themeColor="danger" style={styles.mb10}>
                {error}
              </ThemedText>
            )}

            <GradientButton
              text="Buka Kamera Depan"
              icon="camera-outline"
              onPress={handleOpenCamera}
            />
          </Card>
        )}
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1 },
  scroll: { padding: 20, paddingBottom: 40 },
  backRow: { flexDirection: 'row', alignItems: 'center', marginBottom: 14 },
  rowBetween: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: 10,
  },
  ml8: { marginLeft: 8 },
  mt4: { marginTop: 4 },
  mt8: { marginTop: 8 },
  mt10: { marginTop: 10 },
  mt14: { marginTop: 14 },
  mb10: { marginBottom: 10 },
  card: { marginTop: 14 },
  metricsBox: { padding: 12, borderRadius: Radius.md, marginTop: 10 },
  checkboxRow: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    marginTop: 12,
    marginBottom: 16,
  },
  checkboxLabel: { flex: 1, marginLeft: 10 },
  cameraFrame: {
    height: 300,
    borderRadius: Radius.lg,
    overflow: 'hidden',
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 10,
  },
  ovalGuide: {
    width: 170,
    height: 220,
    borderRadius: 90,
    borderWidth: 2.5,
    borderStyle: 'dashed',
  },
  dotsRow: { flexDirection: 'row', gap: 8, marginBottom: 10 },
  samplePill: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: 6,
    borderRadius: Radius.pill,
    borderWidth: 1,
  },
  errorBox: { padding: 10, borderRadius: Radius.sm, marginBottom: 12 },
  btnRow: { flexDirection: 'row', gap: 10 },
  flex1: { flex: 1 },
  flex2: { flex: 2 },
});

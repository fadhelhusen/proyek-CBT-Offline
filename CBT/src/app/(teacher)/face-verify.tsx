import { useCallback, useEffect, useRef, useState } from 'react';
import { Platform, Pressable, StyleSheet, View } from 'react-native';
import { CameraView, useCameraPermissions } from 'expo-camera';
import { Ionicons } from '@expo/vector-icons';
import { Card } from '@/components/Card';
import { ConfirmDialog } from '@/components/feedback/ConfirmDialog';
import { GradientButton } from '@/components/GradientButton';
import { RoleSidebarLayout } from '@/components/layout/RoleSidebarLayout';
import { ThemedText } from '@/components/themed-text';
import { StatusBadge } from '@/components/ui/StatusBadge';
import { getTeacherSidebarSections } from '@/constants/roleNavigation';
import { Radius } from '@/constants/theme';
import type { NormalizedFaceBox } from '@/domain/rules/faceVision';
import { useTheme } from '@/hooks/use-theme';
import {
  faceAiService,
  type CapturedFrameInput,
  type FaceVerificationOutcome,
} from '@/services/faceAiService';
import { useAuth } from '@/stores/AuthContext';
import { useToast } from '@/stores/ToastContext';

const REQUIRED_SAMPLES = 3;

function waitMs(ms: number) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

async function safeTakeFrame(
  cam: CameraView,
): Promise<CapturedFrameInput> {
  const opts = {
    // Only request base64 directly on Web; on Android/iOS use native URI -> 160px ImageManipulator
    // so we NEVER push multi-MB base64 across the RN bridge and ALWAYS get upright orientation!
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
 * Dedicated On-Device Face AI screen exclusively for Teacher / Proctor identity verification.
 * Runs 100% locally on decoded 2D RGBA pixels (auto face-box localization + 192-D HOG + liveness).
 */
export default function TeacherFaceVerifyScreen() {
  const theme = useTheme();
  const { showToast } = useToast();
  const { session } = useAuth();
  const school = session?.activeMembership?.school;
  const schoolId = school?.id ?? '';
  const userId = session?.user_id ?? '';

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
  const [confirmDelete, setConfirmDelete] = useState(false);

  const modelStatus = faceAiService.getModelStatus();

  const loadState = useCallback(async () => {
    if (!userId || !schoolId) return;
    const [tpl, ver] = await Promise.all([
      faceAiService.getLocalTemplate(userId, schoolId),
      faceAiService.getProctorVerificationStatus(userId, schoolId),
    ]);
    setHasTemplate(tpl !== null);
    setTemplateInfo(
      tpl ? { enrolledAt: tpl.enrolledAt, sampleCount: tpl.sampleCount } : {},
    );
    setVerifiedInfo(ver);
  }, [userId, schoolId]);

  useEffect(() => {
    loadState();
  }, [loadState]);

  // Failsafe so the scan button never stays permanently disabled if onCameraReady fired early
  useEffect(() => {
    if (mode === 'IDLE') return;
    setCameraReady(Platform.OS === 'web');
    const timer = setTimeout(() => setCameraReady(true), 1200);
    return () => clearTimeout(timer);
  }, [mode, facing]);

  async function openCameraFor(nextMode: 'ENROLL' | 'VERIFY') {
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
    setMode(nextMode);
  }

  async function handleRunEnroll() {
    if (!userId || !schoolId) return;
    setBusy(true);
    setErrorMsg('');
    setSampleStep(0);
    setDetectedBox(null);

    try {
      if (!cameraRef.current) {
        throw new Error('Kamera depan belum siap. Tunggu 1 detik lalu ulangi.');
      }

      const frames: CapturedFrameInput[] = [];
      for (let i = 0; i < REQUIRED_SAMPLES; i++) {
        setStatusText(`Memindai sampel wajah ${i + 1}/${REQUIRED_SAMPLES}...`);
        const frame = await safeTakeFrame(cameraRef.current);

        const check = await faceAiService.inspectLiveFrame(frame);
        setDetectedBox(check.faceBox);
        if (!check.valid) {
          throw new Error(
            `Sampel #${i + 1}: ${check.reason ?? 'Wajah tidak terdeteksi.'} (Cahaya ${Math.round(check.brightnessScore * 100)}%, Area Wajah ${Math.round(check.skinRatio * 100)}%)`,
          );
        }

        frames.push(frame);
        setSampleStep(i + 1);
        if (i < REQUIRED_SAMPLES - 1) {
          setStatusText(`Sampel ${i + 1} OK ✓ — menyiapkan sampel berikutnya...`);
          await waitMs(550);
        }
      }

      setStatusText('Menyimpan template terkuantisasi Int8 ke Keystore lokal...');
      await faceAiService.enrollProctorFace({
        userId,
        schoolId,
        guardianConsent: true,
        frames,
      });

      setMode('IDLE');
      setDetectedBox(null);
      showToast({
        tone: 'success',
        message: 'Enrolment wajah Pengawas (3 sampel) tersimpan aman di perangkat.',
      });
      await loadState();
    } catch (e) {
      const msg = e instanceof Error ? e.message : 'Enrolment pengawas gagal.';
      setErrorMsg(msg);
      showToast({ tone: 'error', message: msg });
      setSampleStep(0);
    } finally {
      setBusy(false);
      setStatusText('');
    }
  }

  async function handleRunVerify() {
    if (!userId || !schoolId) return;
    setBusy(true);
    setErrorMsg('');
    setDetectedBox(null);

    try {
      if (!cameraRef.current) {
        throw new Error('Kamera depan belum siap. Tunggu 1 detik lalu ulangi.');
      }

      setStatusText('Mengambil frame #1 & melokalisasi wajah...');
      const frame1 = await safeTakeFrame(cameraRef.current);

      setStatusText('Memeriksa liveness frame #2...');
      await waitMs(450);

      let frame2: CapturedFrameInput | undefined;
      try {
        frame2 = await safeTakeFrame(cameraRef.current);
      } catch {
        // Optional secondary liveness frame
      }

      setStatusText('Mencocokkan deskriptor 192-D (multi-alignment) on-device...');
      const outcome = await faceAiService.verifyProctorFaceOffline({
        userId,
        schoolId,
        primaryFrame: frame1,
        livenessFrame: frame2,
      });
      setLastOutcome(outcome);
      setDetectedBox(outcome.faceBox);

      if (outcome.matched) {
        await faceAiService.markProctorVerified(userId, schoolId, outcome.similarity);
        setMode('IDLE');
        showToast({
          tone: 'success',
          message: `Pengawas terverifikasi AI (${(outcome.similarity * 100).toFixed(1)}% • ${outcome.latencyMs}ms).`,
        });
        await loadState();
        return;
      }

      setErrorMsg(outcome.reason ?? 'Wajah pengawas tidak cocok.');
    } catch (e) {
      const msg = e instanceof Error ? e.message : 'Verifikasi wajah pengawas gagal.';
      setErrorMsg(msg);
      showToast({ tone: 'error', message: msg });
    } finally {
      setBusy(false);
      setStatusText('');
    }
  }

  async function handleConfirmDeleteTemplate() {
    if (!userId || !schoolId) return;
    await faceAiService.deleteLocalTemplate(userId, schoolId);
    setConfirmDelete(false);
    setLastOutcome(null);
    setDetectedBox(null);
    showToast({ tone: 'info', message: 'Template wajah Pengawas dihapus dari perangkat.' });
    await loadState();
  }

  return (
    <RoleSidebarLayout
      roleLabel="Guru / Pengawas"
      roleTone="info"
      roleIcon="school"
      organizationTitle={school?.name ?? 'Sekolah'}
      organizationSub={`Tenant: ${school?.code ?? '-'}`}
      pageTitle="AI Verifikasi Wajah Pengawas"
      pageSubtitle="On-Device Pixel Vision v4 • Khusus Pengawas (Siswa tanpa scan wajah)"
      activeKey="face-verify"
      sections={getTeacherSidebarSections()}
      onRefresh={loadState}
    >
      {/* Status Overview */}
      <Card style={styles.card}>
        <View style={styles.rowBetween}>
          <ThemedText type="subtitle">Status Biometrik Pengawas</ThemedText>
          <StatusBadge
            label={
              verifiedInfo.verified
                ? 'Sesi Pengawas Aktif ✓'
                : hasTemplate
                  ? 'Siap Verifikasi'
                  : 'Belum Terdaftar'
            }
            tone={verifiedInfo.verified ? 'success' : hasTemplate ? 'info' : 'warning'}
            icon={verifiedInfo.verified ? 'shield-checkmark' : 'scan-outline'}
          />
        </View>
        <ThemedText type="caption" themeColor="textSecondary" style={styles.mt6}>
          Engine: {modelStatus.modelName} • Threshold {Math.round(modelStatus.threshold * 100)}% •
          100% On-Device (Int8 Keystore, tanpa upload foto).
        </ThemedText>
        {hasTemplate && templateInfo.enrolledAt && (
          <ThemedText type="caption" themeColor="textMuted" style={styles.mt4}>
            Enrolled: {new Date(templateInfo.enrolledAt).toLocaleString('id-ID')} (
            {templateInfo.sampleCount ?? 3} sampel)
          </ThemedText>
        )}
        {verifiedInfo.verified && verifiedInfo.verifiedAt && (
          <View style={[styles.okBox, { backgroundColor: theme.successTint }]}>
            <ThemedText type="caption" themeColor="success" style={{ fontWeight: '600' }}>
              Terverifikasi pada {new Date(verifiedInfo.verifiedAt).toLocaleString('id-ID')} • Match{' '}
              {((verifiedInfo.similarity ?? 0) * 100).toFixed(1)}% (berlaku 8 jam).
            </ThemedText>
          </View>
        )}
      </Card>

      {mode === 'IDLE' ? (
        <>
          {hasTemplate && (
            <Card style={styles.card}>
              <ThemedText type="subtitle">Verifikasi Kehadiran Pengawas</ThemedText>
              <ThemedText type="caption" themeColor="textMuted" style={styles.mt4}>
                Lakukan scan wajah on-device untuk mengonfirmasi identitas pengawas ruangan sebelum
                membagikan Token Soal kepada peserta.
              </ThemedText>
              <GradientButton
                text="Scan & Verifikasi Wajah Pengawas"
                icon="scan-outline"
                onPress={() => openCameraFor('VERIFY')}
                style={styles.mt12}
              />
            </Card>
          )}

          <Card style={styles.card}>
            <ThemedText type="subtitle">
              {hasTemplate ? 'Kelola Template Wajah Pengawas' : 'Daftar Wajah Pengawas (3 Sampel)'}
            </ThemedText>
            <Pressable
              onPress={() => {
                setConsent((v) => !v);
                setErrorMsg('');
              }}
              style={styles.checkRow}
              accessibilityRole="checkbox"
              accessibilityState={{ checked: consent }}
            >
              <Ionicons
                name={consent ? 'checkbox' : 'square-outline'}
                size={22}
                color={consent ? theme.primary : theme.textSoft}
              />
              <ThemedText type="caption" themeColor="textSecondary" style={styles.checkLabel}>
                Saya menyetujui penyimpanan template wajah Pengawas terenkripsi secara lokal di
                perangkat ini untuk verifikasi on-device.
              </ThemedText>
            </Pressable>

            {!!errorMsg && (
              <ThemedText type="small" themeColor="danger" style={styles.mb10}>
                {errorMsg}
              </ThemedText>
            )}

            <GradientButton
              text={hasTemplate ? 'Daftar Ulang Wajah Pengawas' : 'Mulai Enrolment Pengawas'}
              icon="camera-outline"
              variant={hasTemplate ? 'outline' : 'primary'}
              onPress={() => openCameraFor('ENROLL')}
            />

            {hasTemplate && (
              <GradientButton
                text="Hapus Template Wajah Lokal"
                icon="trash-outline"
                variant="danger"
                onPress={() => setConfirmDelete(true)}
                style={styles.mt10}
              />
            )}
          </Card>
        </>
      ) : (
        <Card style={styles.card}>
          <View style={styles.rowBetween}>
            <ThemedText type="subtitle">
              {mode === 'ENROLL'
                ? `Enrolment Pengawas (${sampleStep}/${REQUIRED_SAMPLES})`
                : 'Verifikasi Wajah Pengawas'}
            </ThemedText>
            <Pressable
              onPress={() => setFacing((f) => (f === 'front' ? 'back' : 'front'))}
              disabled={busy}
              style={[styles.flipBtn, { backgroundColor: theme.backgroundElement }]}
              accessibilityRole="button"
              accessibilityLabel="Ganti kamera depan atau belakang"
            >
              <Ionicons name="camera-reverse-outline" size={16} color={theme.text} />
              <ThemedText type="caption" style={{ fontWeight: '600', marginLeft: 4 }}>
                {facing === 'front' ? 'Depan' : 'Belakang'}
              </ThemedText>
            </Pressable>
          </View>

          <View style={[styles.cameraBox, { backgroundColor: theme.backgroundElement }]}>
            <CameraView
              ref={cameraRef}
              style={StyleSheet.absoluteFill}
              facing={facing}
              onCameraReady={() => setCameraReady(true)}
            />

            {/* Visual guide oval */}
            <View
              pointerEvents="none"
              style={[
                styles.oval,
                {
                  borderColor: busy
                    ? theme.warning
                    : detectedBox
                      ? theme.success
                      : errorMsg
                        ? theme.danger
                        : theme.primary,
                },
              ]}
            />

            {/* Real-time detected Face Bounding Box overlay from Pixel Vision v4 */}
            {detectedBox && (
              <View
                pointerEvents="none"
                style={[
                  styles.faceDetectBox,
                  {
                    left: `${Math.round(detectedBox.x * 100)}%`,
                    top: `${Math.round(detectedBox.y * 100)}%`,
                    width: `${Math.round(detectedBox.width * 100)}%`,
                    height: `${Math.round(detectedBox.height * 100)}%`,
                    borderColor: theme.success,
                  },
                ]}
              >
                <View style={[styles.faceTag, { backgroundColor: theme.success }]}>
                  <ThemedText type="caption" style={styles.faceTagText}>
                    FACE LOCKED
                  </ThemedText>
                </View>
              </View>
            )}
          </View>

          {/* 3-Sample Progress Pills in ENROLL mode */}
          {mode === 'ENROLL' && (
            <View style={styles.dotsRow}>
              {[1, 2, 3].map((step) => {
                const done = sampleStep >= step;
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
          )}

          {!!statusText && (
            <ThemedText type="caption" themeColor="primary" style={styles.mb8}>
              {statusText}
            </ThemedText>
          )}

          {lastOutcome && (
            <View style={[styles.telemetryBox, { backgroundColor: theme.backgroundElement }]}>
              <ThemedText type="caption" themeColor="textSecondary">
                Face: {lastOutcome.faceDetected ? 'Detected ✓' : 'Not Detected ✗'} • Match:{' '}
                {(lastOutcome.similarity * 100).toFixed(1)}% /{' '}
                {(lastOutcome.threshold * 100).toFixed(0)}% • {lastOutcome.latencyMs}ms
              </ThemedText>
              <ThemedText type="caption" themeColor="textMuted" style={styles.mt4}>
                Cahaya: {(lastOutcome.brightnessScore * 100).toFixed(0)}% • Tajam:{' '}
                {(lastOutcome.sharpnessScore * 100).toFixed(0)}% • Area Wajah:{' '}
                {(lastOutcome.skinRatio * 100).toFixed(0)}% • Simetri:{' '}
                {(lastOutcome.symmetryScore * 100).toFixed(0)}%
              </ThemedText>
            </View>
          )}

          {!!errorMsg && (
            <View style={[styles.errBox, { backgroundColor: theme.dangerTint }]}>
              <ThemedText type="small" themeColor="danger">
                {errorMsg}
              </ThemedText>
            </View>
          )}

          <View style={styles.btnRow}>
            <View style={styles.flex1}>
              <GradientButton
                text="Batal"
                variant="outline"
                disabled={busy}
                onPress={() => {
                  setMode('IDLE');
                  setErrorMsg('');
                  setDetectedBox(null);
                }}
              />
            </View>
            <View style={styles.flex2}>
              <GradientButton
                text={
                  mode === 'ENROLL'
                    ? busy
                      ? `Memindai (${sampleStep}/${REQUIRED_SAMPLES})...`
                      : 'Scan 3 Sampel'
                    : busy
                      ? 'Memverifikasi...'
                      : 'Verifikasi Sekarang'
                }
                icon="scan-outline"
                loading={busy}
                disabled={!cameraReady && Platform.OS !== 'web'}
                onPress={mode === 'ENROLL' ? handleRunEnroll : handleRunVerify}
              />
            </View>
          </View>
        </Card>
      )}

      <ConfirmDialog
        visible={confirmDelete}
        title="Hapus Template Wajah?"
        message="Template biometrik lokal Pengawas dan status sesi verifikasi akan dihapus dari perangkat ini. Anda dapat mendaftar ulang kapan saja."
        confirmLabel="Ya, Hapus"
        danger
        onConfirm={handleConfirmDeleteTemplate}
        onCancel={() => setConfirmDelete(false)}
      />
    </RoleSidebarLayout>
  );
}

const styles = StyleSheet.create({
  card: { marginBottom: 14, padding: 16 },
  rowBetween: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    gap: 8,
    marginBottom: 8,
  },
  flipBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: Radius.pill,
  },
  mt4: { marginTop: 4 },
  mt6: { marginTop: 6 },
  mt10: { marginTop: 10 },
  mt12: { marginTop: 12 },
  mb8: { marginBottom: 8 },
  mb10: { marginBottom: 10 },
  okBox: { marginTop: 10, padding: 10, borderRadius: Radius.sm },
  checkRow: { flexDirection: 'row', alignItems: 'flex-start', marginVertical: 12 },
  checkLabel: { flex: 1, marginLeft: 10 },
  cameraBox: {
    height: 320,
    borderRadius: Radius.lg,
    overflow: 'hidden',
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 10,
    position: 'relative',
  },
  oval: {
    width: 176,
    height: 226,
    borderRadius: 92,
    borderWidth: 2.5,
    borderStyle: 'dashed',
  },
  faceDetectBox: {
    position: 'absolute',
    borderWidth: 2,
    borderRadius: Radius.md,
  },
  faceTag: {
    alignSelf: 'flex-start',
    paddingHorizontal: 6,
    paddingVertical: 2,
    borderBottomRightRadius: 6,
  },
  faceTagText: {
    color: '#FFFFFF',
    fontSize: 9,
    fontWeight: '700',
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
  telemetryBox: { padding: 10, borderRadius: Radius.sm, marginBottom: 10 },
  errBox: { padding: 10, borderRadius: Radius.sm, marginBottom: 10 },
  btnRow: { flexDirection: 'row', gap: 10 },
  flex1: { flex: 1 },
  flex2: { flex: 2 },
});

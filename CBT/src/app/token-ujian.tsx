import React, { useEffect, useState } from 'react';
import {
  ActivityIndicator,
  Pressable,
  ScrollView,
  StatusBar,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';
import { router, useLocalSearchParams } from 'expo-router';
import type { Href } from 'expo-router';

import AppText from '@/components/atoms/AppText';
import AppCard from '@/components/atoms/AppCard';
import TokenCodeInput from '@/components/Molecules/TokenCodeInput';
import { GradientButton } from '@/components/GradientButton';
import { QrTokenScannerModal } from '@/components/QrTokenModal';
import { examLocalRepository } from '@/data/local/examLocalRepository';
import { validateExamAccessTokenFormat } from '@/domain/validators';
import { proctorService } from '@/services/proctorService';
import { randomUuid } from '@/utils/sha256';
import type { LocalExamRecord } from '@/types/cbt-exam';

export default function TokenUjianScreen() {
  const { id } = useLocalSearchParams<{ id?: string }>();

  const [exam, setExam] = useState<LocalExamRecord | null>(null);
  const [token, setToken] = useState('');
  const [tokenError, setTokenError] = useState('');
  const [isVerifying, setIsVerifying] = useState(false);
  const [scannerOpen, setScannerOpen] = useState(false);

  useEffect(() => {
    if (id) {
      examLocalRepository.getLocalExam(id).then(setExam);
    }
  }, [id]);

  const handleTokenChange = (value: string) => {
    setToken(value);
    setTokenError('');
  };

  const verifyAndStart = async (candidateToken: string) => {
    if (isVerifying || !id || !exam) return;

    const formatErr = validateExamAccessTokenFormat(candidateToken);
    if (formatErr) {
      setTokenError(formatErr);
      return;
    }

    setTokenError('');
    setIsVerifying(true);

    try {
      const tokenRes = await proctorService.verifyExamAccessTokenOffline({
        examId: exam.exam_id,
        rawToken: candidateToken,
      });

      if (!tokenRes.valid) {
        setTokenError(tokenRes.reason ?? 'Token soal tidak valid.');
        return;
      }

      const now = new Date().toISOString();
      await examLocalRepository.createOrResumeAttempt({
        attempt_id: randomUuid(),
        exam_id: exam.exam_id,
        school_id: exam.school_id,
        package_id: exam.package_id,
        package_version: exam.package_version,
        idempotency_key: randomUuid(),
        status: 'IN_PROGRESS',
        started_at: now,
        remaining_seconds: exam.duration_seconds,
        last_checkpoint_at: now,
        current_question_index: 0,
        completed_at: null,
        sync_status: 'PENDING',
        receipt_id: null,
        receipt_code: null,
        receipt_accepted_at: null,
        last_sync_error: null,
      });

      router.replace({
        pathname: '/exam-room',
        params: { id: exam.exam_id },
      } as unknown as Href);
    } catch (e) {
      setTokenError(e instanceof Error ? e.message : 'Verifikasi token gagal.');
    } finally {
      setIsVerifying(false);
    }
  };

  const handleQrScanned = (scannedCode: string) => {
    setScannerOpen(false);
    setToken(scannedCode);
    setTokenError('');
    verifyAndStart(scannedCode);
  };

  const handleGoBack = () => {
    if (isVerifying) return;
    if (id) {
      router.navigate({ pathname: '/exam-readiness', params: { id } } as unknown as Href);
    } else {
      router.navigate('/ujian-list' as Href);
    }
  };

  return (
    <SafeAreaView style={styles.safeArea}>
      <StatusBar barStyle="dark-content" />
      <ScrollView
        contentContainerStyle={styles.container}
        keyboardShouldPersistTaps="handled"
        showsVerticalScrollIndicator={false}
      >
        <Pressable onPress={handleGoBack} style={styles.backRow} hitSlop={10}>
          <Ionicons name="arrow-back" size={22} color="#0F172A" />
          <Text style={styles.backText}>Cek Kesiapan</Text>
        </Pressable>

        {/* Stepper 5 tahap */}
        <View style={styles.stepper}>
          {['1. Unduh', '2. Wajah', '3. Offline', '4. Kode', '5. Ujian'].map((s, idx) => (
            <View
              key={s}
              style={[
                styles.stepPill,
                idx === 3 && styles.stepPillActive,
                idx < 3 && styles.stepPillDone,
              ]}
            >
              <Text
                style={[styles.stepText, (idx === 3 || idx < 3) && styles.stepTextActive]}
              >
                {s}
              </Text>
            </View>
          ))}
        </View>

        <View style={styles.heading}>
          <AppText variant="title">Kode Masuk Ujian</AppText>
          <AppText variant="subtitle">
            Masukkan 6 kode huruf/angka atau scan QR dari gurumu
          </AppText>
        </View>

        <AppCard padding={24} radius={28} style={styles.card}>
          <View style={styles.iconCircle}>
            <Ionicons name="key-outline" size={38} color="#2477FF" />
          </View>

          <Text style={styles.subjectTitle}>{exam?.title ?? 'Ujian'}</Text>
          <Text style={styles.subjectMeta}>
            {exam?.subject_name ?? '-'}
            {exam?.access_token_hint ? ` • Awalan kode: ${exam.access_token_hint}` : ''}
          </Text>

          <Text style={styles.description}>
            Ketik 6 huruf kapital & angka dari guru (contoh: KL7H55) untuk mulai mengerjakan.
          </Text>

          <View style={{ width: '100%', marginTop: 18 }}>
            <TokenCodeInput
              value={token}
              onChangeText={handleTokenChange}
              length={6}
              mode="alphanumeric"
              masked={false}
              disabled={isVerifying}
              error={tokenError}
            />
          </View>

          {tokenError ? <Text style={styles.errorText}>{tokenError}</Text> : null}

          <View style={{ width: '100%', marginTop: 22 }}>
            {isVerifying ? (
              <View style={styles.loadingBtn}>
                <ActivityIndicator color="#FFFFFF" />
                <Text style={styles.loadingText}>Memeriksa Kode...</Text>
              </View>
            ) : (
              <GradientButton
                text="Mulai Ujian Sekarang"
                onPress={() => verifyAndStart(token)}
              />
            )}
          </View>

          {/* Pemisah ATAU */}
          <View style={styles.dividerRow}>
            <View style={styles.dividerLine} />
            <Text style={styles.dividerText}>ATAU</Text>
            <View style={styles.dividerLine} />
          </View>

          {/* Tombol Scan QR Code Token Soal */}
          <Pressable
            onPress={() => setScannerOpen(true)}
            disabled={isVerifying}
            style={({ pressed }) => [styles.qrBtn, pressed && { opacity: 0.85 }]}
          >
            <Ionicons name="qr-code-outline" size={20} color="#0F6BFF" />
            <Text style={styles.qrBtnText}>Scan QR Code dari Guru</Text>
          </Pressable>
        </AppCard>
      </ScrollView>

      <QrTokenScannerModal
        visible={scannerOpen}
        onClose={() => setScannerOpen(false)}
        onScannedToken={handleQrScanned}
      />
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safeArea: { flex: 1, backgroundColor: '#F3F7FF' },
  container: { paddingHorizontal: 22, paddingTop: 14, paddingBottom: 40 },
  backRow: { flexDirection: 'row', alignItems: 'center', marginBottom: 14 },
  backText: { fontSize: 15, fontWeight: '600', color: '#0F172A', marginLeft: 8 },
  stepper: { flexDirection: 'row', gap: 6, marginBottom: 18 },
  stepPill: {
    flex: 1,
    paddingVertical: 7,
    borderRadius: 12,
    backgroundColor: '#E2EEFF',
    alignItems: 'center',
  },
  stepPillDone: { backgroundColor: '#16A34A' },
  stepPillActive: { backgroundColor: '#2575FC' },
  stepText: { fontSize: 11, fontWeight: '700', color: '#475569' },
  stepTextActive: { color: '#FFFFFF' },
  heading: { marginBottom: 18 },
  card: { alignItems: 'center', backgroundColor: '#FFFFFF' },
  iconCircle: {
    width: 72,
    height: 72,
    borderRadius: 36,
    backgroundColor: '#EAF2FF',
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 14,
  },
  subjectTitle: { fontSize: 20, fontWeight: '800', color: '#0F172A', textAlign: 'center' },
  subjectMeta: { fontSize: 13, color: '#2575FC', fontWeight: '600', marginTop: 4 },
  description: {
    fontSize: 13,
    color: '#64748B',
    textAlign: 'center',
    lineHeight: 19,
    marginTop: 10,
  },
  errorText: {
    fontSize: 12,
    color: '#DC2626',
    textAlign: 'center',
    marginTop: 12,
    fontWeight: '600',
  },
  loadingBtn: {
    height: 50,
    borderRadius: 14,
    backgroundColor: '#2575FC',
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 10,
  },
  loadingText: { color: '#FFFFFF', fontWeight: '700', fontSize: 15 },
  dividerRow: {
    width: '100%',
    flexDirection: 'row',
    alignItems: 'center',
    marginVertical: 18,
  },
  dividerLine: { flex: 1, height: 1, backgroundColor: '#E2E8F0' },
  dividerText: { fontSize: 11, color: '#94A3B8', marginHorizontal: 12, fontWeight: '600' },
  qrBtn: {
    width: '100%',
    height: 50,
    borderRadius: 14,
    borderWidth: 1.5,
    borderColor: '#BFDBFE',
    backgroundColor: '#F8FBFF',
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 10,
  },
  qrBtnText: { fontSize: 14, fontWeight: '700', color: '#0F6BFF' },
});

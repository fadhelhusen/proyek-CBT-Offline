import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ActivityIndicator,
  AppState,
  type AppStateStatus,
  BackHandler,
  Modal,
  Platform,
  Pressable,
  ScrollView,
  StatusBar,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { BlurView } from 'expo-blur';
import * as Haptics from 'expo-haptics';
import { Ionicons } from '@expo/vector-icons';
import { router, useLocalSearchParams } from 'expo-router';
import type { Href } from 'expo-router';

import { GradientButton } from '@/components/GradientButton';
import TokenCodeInput from '@/components/Molecules/TokenCodeInput';
import { examLocalRepository } from '@/data/local/examLocalRepository';
import { MAX_UNLOCK_ATTEMPTS } from '@/domain/rules/proctorToken';
import { proctorService } from '@/services/proctorService';
import { randomUuid } from '@/utils/sha256';
import type {
  AnswerOption,
  LocalAnswerRecord,
  LocalAttemptRecord,
  LocalExamRecord,
  LocalQuestionRecord,
} from '@/types/cbt-exam';

const OPTIONS: readonly AnswerOption[] = ['A', 'B', 'C', 'D'];
const FONT_SCALES = [16, 18, 20] as const;

function formatClock(date: Date): string {
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${pad(date.getHours())}:${pad(date.getMinutes())}:${pad(date.getSeconds())}`;
}

function formatTimer(totalSec: number): string {
  const safe = Math.max(0, Math.floor(totalSec));
  const h = Math.floor(safe / 3600);
  const m = Math.floor((safe % 3600) / 60);
  const s = safe % 60;
  const pad = (n: number) => String(n).padStart(2, '0');
  return h > 0 ? `${pad(h)}:${pad(m)}:${pad(s)}` : `${pad(m)}:${pad(s)}`;
}

export default function OfflineExamRoomScreen() {
  const { id } = useLocalSearchParams<{ id?: string }>();

  const [loading, setLoading] = useState(true);
  const [exam, setExam] = useState<LocalExamRecord | null>(null);
  const [questions, setQuestions] = useState<LocalQuestionRecord[]>([]);
  const [attempt, setAttempt] = useState<LocalAttemptRecord | null>(null);
  const [answersMap, setAnswersMap] = useState<Record<string, LocalAnswerRecord>>({});

  const [currentIdx, setCurrentIdx] = useState(0);
  const [remainingSec, setRemainingSec] = useState(0);
  const [saveState, setSaveState] = useState<'SAVED' | 'SAVING'>('SAVED');
  const [lastSavedAt, setLastSavedAt] = useState(() => formatClock(new Date()));
  const [fontScaleIdx, setFontScaleIdx] = useState(0);
  const [showGrid, setShowGrid] = useState(false);
  const [showFinishDialog, setShowFinishDialog] = useState(false);
  const [finishing, setFinishing] = useState(false);

  // State Proctoring Lock (Token Sesi Kunci 6 angka)
  const [isSuspended, setIsSuspended] = useState(false);
  const [lockReason, setLockReason] = useState('');
  const [unlockInput, setUnlockInput] = useState('');
  const [unlockError, setUnlockError] = useState('');
  const [failedUnlocks, setFailedUnlocks] = useState(0);

  const attemptRef = useRef<LocalAttemptRecord | null>(null);
  const remainingRef = useRef(0);
  const idxRef = useRef(0);
  const suspendedRef = useRef(false);

  useEffect(() => {
    attemptRef.current = attempt;
    remainingRef.current = remainingSec;
    idxRef.current = currentIdx;
    suspendedRef.current = isSuspended;
  }, [attempt, remainingSec, currentIdx, isSuspended]);

  const lockSession = useCallback(async (eventType: string, reason: string) => {
    const att = attemptRef.current;
    if (!att || suspendedRef.current || att.status !== 'IN_PROGRESS') return;

    suspendedRef.current = true;
    setIsSuspended(true);
    setLockReason(reason);

    await examLocalRepository.addViolationLog({
      id: randomUuid(),
      attempt_id: att.attempt_id,
      event_type: eventType,
      occurred_at: new Date().toISOString(),
      metadata_json: JSON.stringify({
        reason,
        remaining_seconds: remainingRef.current,
        question_index: idxRef.current,
      }),
      sync_status: 'PENDING',
    });

    const updated = await examLocalRepository.transitionAttemptStatus({
      attemptId: att.attempt_id,
      nextStatus: 'SUSPENDED',
      examUiStatus: 'TERKUNCI',
    });
    setAttempt(updated);
  }, []);

  const finishExam = useCallback(async () => {
    const att = attemptRef.current;
    if (!att || finishing) return;
    setFinishing(true);
    try {
      await examLocalRepository.updateAttemptCheckpoint({
        attemptId: att.attempt_id,
        remainingSeconds: remainingRef.current,
        currentQuestionIndex: idxRef.current,
        checkpointAt: new Date().toISOString(),
      });
      await examLocalRepository.transitionAttemptStatus({
        attemptId: att.attempt_id,
        nextStatus: 'COMPLETED_LOCAL',
        examUiStatus: 'SELESAI',
        completedAt: new Date().toISOString(),
        syncStatus: 'PENDING',
      });
      await proctorService.disableScreenProtection();
      router.replace({
        pathname: '/exam-completed',
        params: { id: att.exam_id },
      } as unknown as Href);
    } finally {
      setFinishing(false);
      setShowFinishDialog(false);
    }
  }, [finishing]);

  // Muat paket & attempt dari SQLite
  useEffect(() => {
    let active = true;
    (async () => {
      if (!id) {
        setLoading(false);
        return;
      }
      const [loc, qs, att] = await Promise.all([
        examLocalRepository.getLocalExam(id),
        examLocalRepository.getExamQuestions(id),
        examLocalRepository.getAttemptByExamId(id),
      ]);
      if (!active) return;

      if (!loc || !att || qs.length === 0) {
        setExam(loc);
        setQuestions(qs);
        setAttempt(att);
        setLoading(false);
        return;
      }

      const existingAnswers = await examLocalRepository.getAnswersByAttempt(att.attempt_id);
      const map: Record<string, LocalAnswerRecord> = {};
      for (const a of existingAnswers) map[a.question_id] = a;

      setExam(loc);
      setQuestions(qs);
      setAttempt(att);
      setAnswersMap(map);
      setCurrentIdx(Math.min(qs.length - 1, Math.max(0, att.current_question_index)));
      setRemainingSec(att.remaining_seconds);
      if (att.status === 'SUSPENDED') {
        setIsSuspended(true);
        setLockReason('Sesi ujian terkunci sebelumnya. Minta Token Sesi Kunci (6 angka) dari Pengawas/Admin.');
      }
      setLoading(false);
    })();

    proctorService.enableScreenProtection();
    return () => {
      active = false;
      proctorService.disableScreenProtection();
    };
  }, [id]);

  // Blokir tombol Back Android selama ujian
  useEffect(() => {
    const sub = BackHandler.addEventListener('hardwareBackPress', () => true);
    return () => sub.remove();
  }, []);

  // Countdown timer + checkpoint tiap 5 detik ke SQLite
  useEffect(() => {
    if (loading || !attempt || isSuspended || attempt.status !== 'IN_PROGRESS') return;

    let ticks = 0;
    const interval = setInterval(() => {
      setRemainingSec((prev) => {
        const next = Math.max(0, prev - 1);
        remainingRef.current = next;
        ticks++;
        if (ticks % 5 === 0 && attemptRef.current) {
          examLocalRepository
            .updateAttemptCheckpoint({
              attemptId: attemptRef.current.attempt_id,
              remainingSeconds: next,
              currentQuestionIndex: idxRef.current,
              checkpointAt: new Date().toISOString(),
            })
            .catch(() => {});
        }
        if (next === 0) {
          finishExam();
        }
        return next;
      });
    }, 1000);

    return () => clearInterval(interval);
  }, [loading, attempt, isSuspended, finishExam]);

  // Proctoring Guard: deteksi keluar app (AppState) & internet menyala kembali (NetInfo)
  useEffect(() => {
    if (loading || !attempt) return;

    const appSub = AppState.addEventListener('change', (nextState: AppStateStatus) => {
      if (nextState === 'background' || nextState === 'inactive') {
        lockSession('APP_BACKGROUNDED', 'Aplikasi berpindah ke latar belakang saat ujian berlangsung.');
      }
    });

    const netUnsub = proctorService.subscribeNetwork((report) => {
      if (Platform.OS !== 'web' && !report.isOfflineReady) {
        lockSession(
          'NETWORK_RECONNECTED',
          'Koneksi internet terdeteksi aktif kembali selama ujian berlangsung.',
        );
      }
    });

    return () => {
      appSub.remove();
      netUnsub();
    };
  }, [loading, attempt, lockSession]);

  const currentQuestion = questions[currentIdx] ?? null;
  const currentAnswer = currentQuestion ? answersMap[currentQuestion.question_id] : undefined;

  const answeredCount = useMemo(
    () => Object.values(answersMap).filter((a) => a.selected_option !== null).length,
    [answersMap],
  );
  const doubtfulCount = useMemo(
    () => Object.values(answersMap).filter((a) => a.is_doubtful === 1).length,
    [answersMap],
  );
  const progressPct = questions.length > 0 ? Math.round((answeredCount / questions.length) * 100) : 0;

  const persistAnswer = async (selected: AnswerOption | null, isDoubtful: boolean) => {
    if (!attempt || !currentQuestion || isSuspended) return;
    setSaveState('SAVING');
    if (Platform.OS !== 'web') {
      Haptics.selectionAsync().catch(() => {});
    }
    const saved = await examLocalRepository.saveAnswer({
      attemptId: attempt.attempt_id,
      questionId: currentQuestion.question_id,
      selectedOption: selected,
      isDoubtful,
    });
    setAnswersMap((prev) => ({ ...prev, [currentQuestion.question_id]: saved }));
    setLastSavedAt(formatClock(new Date()));
    setSaveState('SAVED');
  };

  const handleSelectOption = (opt: AnswerOption) => {
    persistAnswer(opt, currentAnswer?.is_doubtful === 1);
  };

  const handleToggleDoubtful = () => {
    persistAnswer(currentAnswer?.selected_option ?? null, currentAnswer?.is_doubtful !== 1);
  };

  const handleClearAnswer = () => {
    persistAnswer(null, false);
  };

  const goToNextUnanswered = () => {
    if (questions.length === 0) return;
    for (let step = 1; step <= questions.length; step++) {
      const idx = (currentIdx + step) % questions.length;
      const q = questions[idx];
      if (!answersMap[q.question_id]?.selected_option) {
        setCurrentIdx(idx);
        return;
      }
    }
  };

  const handleUnlockSession = async () => {
    if (!attempt || !exam) return;
    setUnlockError('');

    const res = await proctorService.verifyUnlockTokenOffline({
      examId: exam.exam_id,
      attemptId: attempt.attempt_id,
      rawToken: unlockInput,
      failedAttempts: failedUnlocks,
    });

    if (!res.valid) {
      setFailedUnlocks((c) => c + 1);
      setUnlockError(res.reason ?? 'Token sesi kunci (6 angka) tidak valid.');
      return;
    }

    const resumed = await examLocalRepository.transitionAttemptStatus({
      attemptId: attempt.attempt_id,
      nextStatus: 'IN_PROGRESS',
      examUiStatus: 'SEDANG_DIKERJAKAN',
    });
    setAttempt(resumed);
    suspendedRef.current = false;
    setIsSuspended(false);
    setUnlockInput('');
    setUnlockError('');
    setFailedUnlocks(0);
  };

  if (loading) {
    return (
      <SafeAreaView style={styles.safe}>
        <View style={styles.centerBox}>
          <ActivityIndicator size="large" color="#2575FC" />
          <Text style={styles.muted}>Memuat ruang ujian offline...</Text>
        </View>
      </SafeAreaView>
    );
  }

  if (!exam || !attempt || questions.length === 0) {
    return (
      <SafeAreaView style={styles.safe}>
        <View style={styles.centerBox}>
          <Ionicons name="alert-circle-outline" size={44} color="#DC2626" />
          <Text style={styles.emptyTitle}>Sesi ujian tidak ditemukan</Text>
          <Text style={styles.muted}>Kembali ke daftar ujian untuk mengunduh paket soal.</Text>
          <View style={{ width: 220, marginTop: 18 }}>
            <GradientButton text="Kembali ke Home" onPress={() => router.replace('/home-dashboard' as Href)} />
          </View>
        </View>
      </SafeAreaView>
    );
  }

  const fontSize = FONT_SCALES[fontScaleIdx];
  const isUrgent = remainingSec <= 300;

  return (
    <SafeAreaView style={styles.safe}>
      <StatusBar barStyle="dark-content" />

      {/* Header Ruang Ujian (Terang) */}
      <View style={styles.topBar}>
        <View style={{ flex: 1 }}>
          <Text style={styles.examTitle} numberOfLines={1}>
            {exam.title}
          </Text>
          <Text style={styles.saveMeta}>
            {saveState === 'SAVING' ? 'Menyimpan...' : `Tersimpan lokal • ${lastSavedAt}`}
          </Text>
        </View>

        <View style={[styles.timerPill, isUrgent && styles.timerPillUrgent]}>
          <Ionicons
            name="time-outline"
            size={16}
            color={isUrgent ? '#DC2626' : '#0F6BFF'}
          />
          <Text style={[styles.timerText, isUrgent && { color: '#DC2626' }]}>
            {formatTimer(remainingSec)}
          </Text>
        </View>
      </View>

      {/* Bar Progress & Kontrol Cepat */}
      <View style={styles.subBar}>
        <View style={styles.progressWrap}>
          <View style={styles.rowBetween}>
            <Text style={styles.progressLabel}>
              Soal {currentIdx + 1} / {questions.length} • Terjawab {answeredCount}
            </Text>
            <Text style={styles.progressPct}>{progressPct}%</Text>
          </View>
          <View style={styles.track}>
            <View style={[styles.fill, { width: `${progressPct}%` }]} />
          </View>
        </View>

        <View style={styles.toolsRow}>
          <Pressable
            style={styles.toolBtn}
            onPress={() => setFontScaleIdx((i) => Math.max(0, i - 1))}
          >
            <Text style={styles.toolBtnText}>A-</Text>
          </Pressable>
          <Pressable
            style={styles.toolBtn}
            onPress={() => setFontScaleIdx((i) => Math.min(FONT_SCALES.length - 1, i + 1))}
          >
            <Text style={styles.toolBtnText}>A+</Text>
          </Pressable>
          <Pressable style={styles.toolBtn} onPress={goToNextUnanswered}>
            <Text style={styles.toolBtnText}>Kosong ›</Text>
          </Pressable>
          <Pressable style={styles.gridBtn} onPress={() => setShowGrid(true)}>
            <Ionicons name="grid-outline" size={16} color="#0F6BFF" />
            <Text style={styles.gridBtnText}>Nomor</Text>
          </Pressable>
        </View>
      </View>

      {/* Area Soal (Disamarkan dengan skeleton jika sesi terkunci agar tidak bisa diintip) */}
      <ScrollView contentContainerStyle={styles.scroll} showsVerticalScrollIndicator={false}>
        {isSuspended ? (
          <View style={styles.questionCard}>
            <View style={styles.skeletonLineLg} />
            <View style={styles.skeletonLineMd} />
            <View style={styles.skeletonOption} />
            <View style={styles.skeletonOption} />
            <View style={styles.skeletonOption} />
            <View style={styles.skeletonOption} />
          </View>
        ) : currentQuestion ? (
          <View style={styles.questionCard}>
            <View style={styles.qHeadRow}>
              <View style={styles.qNumBadge}>
                <Text style={styles.qNumText}>No. {currentQuestion.question_number}</Text>
              </View>
              {currentAnswer?.is_doubtful === 1 ? (
                <View style={styles.doubtBadge}>
                  <Text style={styles.doubtBadgeText}>Ragu-Ragu</Text>
                </View>
              ) : null}
            </View>

            <Text style={[styles.questionText, { fontSize, lineHeight: fontSize * 1.55 }]}>
              {currentQuestion.question_text}
            </Text>

            <View style={styles.optionsList}>
              {OPTIONS.map((opt) => {
                const label =
                  opt === 'A'
                    ? currentQuestion.option_a
                    : opt === 'B'
                      ? currentQuestion.option_b
                      : opt === 'C'
                        ? currentQuestion.option_c
                        : currentQuestion.option_d;
                const selected = currentAnswer?.selected_option === opt;

                return (
                  <Pressable
                    key={opt}
                    onPress={() => handleSelectOption(opt)}
                    style={[styles.optionCard, selected && styles.optionCardSelected]}
                  >
                    <View style={[styles.optCircle, selected && styles.optCircleSelected]}>
                      <Text style={[styles.optLetter, selected && { color: '#FFFFFF' }]}>{opt}</Text>
                    </View>
                    <Text
                      style={[
                        styles.optText,
                        { fontSize: fontSize - 1 },
                        selected && { color: '#0F172A', fontWeight: '700' },
                      ]}
                    >
                      {label}
                    </Text>
                  </Pressable>
                );
              })}
            </View>

            {/* Aksi Ragu-Ragu & Reset */}
            <View style={styles.qActionRow}>
              <Pressable
                onPress={handleToggleDoubtful}
                style={[
                  styles.doubtBtn,
                  currentAnswer?.is_doubtful === 1 && styles.doubtBtnActive,
                ]}
              >
                <Ionicons
                  name={currentAnswer?.is_doubtful === 1 ? 'flag' : 'flag-outline'}
                  size={16}
                  color={currentAnswer?.is_doubtful === 1 ? '#B45309' : '#64748B'}
                />
                <Text
                  style={[
                    styles.doubtBtnText,
                    currentAnswer?.is_doubtful === 1 && { color: '#B45309' },
                  ]}
                >
                  Ragu-Ragu
                </Text>
              </Pressable>

              {currentAnswer?.selected_option ? (
                <Pressable onPress={handleClearAnswer} style={styles.resetBtn}>
                  <Ionicons name="close-circle-outline" size={16} color="#64748B" />
                  <Text style={styles.resetBtnText}>Hapus Jawaban</Text>
                </Pressable>
              ) : null}
            </View>
          </View>
        ) : null}
      </ScrollView>

      {/* Footer Navigasi Soal */}
      <View style={styles.footer}>
        <Pressable
          onPress={() => setCurrentIdx((i) => Math.max(0, i - 1))}
          disabled={currentIdx === 0}
          style={[styles.navBtn, currentIdx === 0 && { opacity: 0.4 }]}
        >
          <Ionicons name="chevron-back" size={18} color="#0F6BFF" />
          <Text style={styles.navBtnText}>Sebelumnya</Text>
        </Pressable>

        {currentIdx < questions.length - 1 ? (
          <Pressable
            onPress={() => setCurrentIdx((i) => Math.min(questions.length - 1, i + 1))}
            style={styles.navBtnPrimary}
          >
            <Text style={styles.navBtnPrimaryText}>Berikutnya</Text>
            <Ionicons name="chevron-forward" size={18} color="#FFFFFF" />
          </Pressable>
        ) : (
          <Pressable
            onPress={() => setShowFinishDialog(true)}
            style={[styles.navBtnPrimary, { backgroundColor: '#16A34A' }]}
          >
            <Ionicons name="checkmark-done" size={18} color="#FFFFFF" />
            <Text style={styles.navBtnPrimaryText}>Selesai</Text>
          </Pressable>
        )}
      </View>

      {/* Modal Grid Navigator Nomor Soal */}
      <Modal visible={showGrid} transparent animationType="slide" onRequestClose={() => setShowGrid(false)}>
        <View style={styles.modalBackdrop}>
          <View style={styles.gridSheet}>
            <View style={styles.rowBetween}>
              <Text style={styles.sheetTitle}>Navigasi Soal</Text>
              <Pressable onPress={() => setShowGrid(false)} hitSlop={10}>
                <Ionicons name="close" size={22} color="#64748B" />
              </Pressable>
            </View>
            <Text style={styles.sheetSub}>
              Terjawab: {answeredCount} • Ragu-Ragu: {doubtfulCount} • Kosong:{' '}
              {questions.length - answeredCount}
            </Text>

            <ScrollView contentContainerStyle={styles.gridWrap}>
              {questions.map((q, idx) => {
                const ans = answersMap[q.question_id];
                const isCurr = idx === currentIdx;
                const isDoubt = ans?.is_doubtful === 1;
                const isAns = Boolean(ans?.selected_option);

                return (
                  <Pressable
                    key={q.question_id}
                    onPress={() => {
                      setCurrentIdx(idx);
                      setShowGrid(false);
                    }}
                    style={[
                      styles.gridCell,
                      isAns && styles.gridCellAnswered,
                      isDoubt && styles.gridCellDoubt,
                      isCurr && styles.gridCellCurrent,
                    ]}
                  >
                    <Text
                      style={[
                        styles.gridCellText,
                        (isAns || isDoubt) && { color: '#FFFFFF' },
                      ]}
                    >
                      {q.question_number}
                    </Text>
                  </Pressable>
                );
              })}
            </ScrollView>

            <View style={{ marginTop: 14 }}>
              <GradientButton
                text="Kumpulkan Ujian"
                onPress={() => {
                  setShowGrid(false);
                  setShowFinishDialog(true);
                }}
              />
            </View>
          </View>
        </View>
      </Modal>

      {/* Modal Konfirmasi Kumpulkan */}
      <Modal
        visible={showFinishDialog}
        transparent
        animationType="fade"
        onRequestClose={() => setShowFinishDialog(false)}
      >
        <View style={styles.modalBackdrop}>
          <View style={styles.confirmCard}>
            <View style={styles.confirmIcon}>
              <Ionicons name="checkmark-done-circle-outline" size={32} color="#16A34A" />
            </View>
            <Text style={styles.confirmTitle}>Selesaikan Ujian?</Text>
            <Text style={styles.confirmDesc}>
              Terjawab {answeredCount} dari {questions.length} soal
              {doubtfulCount > 0 ? ` (${doubtfulCount} ditandai Ragu-Ragu)` : ''}. Jawaban akan dikunci di perangkat untuk dikirim saat online.
            </Text>
            <View style={styles.confirmBtns}>
              <Pressable style={styles.cancelBtn} onPress={() => setShowFinishDialog(false)}>
                <Text style={styles.cancelBtnText}>Cek Lagi</Text>
              </Pressable>
              <Pressable
                style={styles.finishBtn}
                onPress={finishExam}
                disabled={finishing}
              >
                <Text style={styles.finishBtnText}>{finishing ? 'Menyimpan...' : 'Ya, Selesai'}</Text>
              </Pressable>
            </View>
          </View>
        </View>
      </Modal>

      {/* Overlay Proctoring Lock (Blur + Token Sesi Kunci 6 Angka) */}
      {isSuspended ? (
        <View style={StyleSheet.absoluteFill}>
          <BlurView
            intensity={95}
            tint="light"
            experimentalBlurMethod="dimezisBlurView"
            style={StyleSheet.absoluteFill}
          />
          <View style={styles.lockOverlay}>
            <View style={styles.lockCard}>
              <View style={styles.lockIcon}>
                <Ionicons name="lock-closed" size={30} color="#DC2626" />
              </View>
              <Text style={styles.lockTitle}>Sesi Ujian Terkunci</Text>
              <Text style={styles.lockDesc}>{lockReason}</Text>

              <Text style={styles.lockLabel}>
                Masukkan Token Sesi Kunci (6 angka) dari Pengawas / Admin:
              </Text>

              <View style={{ width: '100%', marginTop: 12 }}>
                <TokenCodeInput
                  value={unlockInput}
                  onChangeText={(v) => {
                    setUnlockInput(v);
                    setUnlockError('');
                  }}
                  length={6}
                  mode="numeric"
                  masked={false}
                  error={unlockError}
                />
              </View>

              {unlockError ? <Text style={styles.lockErr}>{unlockError}</Text> : null}

              <Text style={styles.attemptMeta}>
                Percobaan tersisa: {Math.max(0, MAX_UNLOCK_ATTEMPTS - failedUnlocks)} / {MAX_UNLOCK_ATTEMPTS}
              </Text>

              <View style={{ width: '100%', marginTop: 16 }}>
                <GradientButton
                  text="Buka Kunci Sesi"
                  onPress={handleUnlockSession}
                />
              </View>
            </View>
          </View>
        </View>
      ) : null}
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1, backgroundColor: '#F3F7FF' },
  centerBox: { flex: 1, justifyContent: 'center', alignItems: 'center', padding: 24, gap: 10 },
  emptyTitle: { fontSize: 18, fontWeight: '800', color: '#0F172A' },
  muted: { fontSize: 13, color: '#64748B', textAlign: 'center' },
  topBar: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 18,
    paddingVertical: 12,
    backgroundColor: '#FFFFFF',
    borderBottomWidth: 1,
    borderColor: '#E2EEFF',
    gap: 10,
  },
  examTitle: { fontSize: 16, fontWeight: '800', color: '#0F172A' },
  saveMeta: { fontSize: 11, color: '#16A34A', fontWeight: '600', marginTop: 2 },
  timerPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    backgroundColor: '#EAF2FF',
    paddingHorizontal: 12,
    paddingVertical: 7,
    borderRadius: 999,
  },
  timerPillUrgent: { backgroundColor: '#FEE2E2' },
  timerText: { fontSize: 14, fontWeight: '800', color: '#0F6BFF' },
  subBar: {
    backgroundColor: '#FFFFFF',
    paddingHorizontal: 18,
    paddingBottom: 12,
    paddingTop: 6,
    borderBottomWidth: 1,
    borderColor: '#E2EEFF',
  },
  progressWrap: { marginBottom: 10 },
  rowBetween: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  progressLabel: { fontSize: 12, fontWeight: '600', color: '#475569' },
  progressPct: { fontSize: 12, fontWeight: '800', color: '#0F6BFF' },
  track: { height: 6, borderRadius: 999, backgroundColor: '#E2EEFF', overflow: 'hidden', marginTop: 6 },
  fill: { height: '100%', backgroundColor: '#2575FC', borderRadius: 999 },
  toolsRow: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  toolBtn: {
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: 10,
    backgroundColor: '#F1F5F9',
  },
  toolBtnText: { fontSize: 12, fontWeight: '700', color: '#334155' },
  gridBtn: {
    marginLeft: 'auto',
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: 10,
    backgroundColor: '#EAF2FF',
  },
  gridBtnText: { fontSize: 12, fontWeight: '700', color: '#0F6BFF' },
  scroll: { padding: 18, paddingBottom: 32 },
  questionCard: {
    backgroundColor: '#FFFFFF',
    borderRadius: 24,
    padding: 20,
    shadowColor: '#0D1F47',
    shadowOffset: { width: 0, height: 8 },
    shadowOpacity: 0.06,
    shadowRadius: 14,
    elevation: 3,
  },
  qHeadRow: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: 14 },
  qNumBadge: { backgroundColor: '#EAF2FF', paddingHorizontal: 12, paddingVertical: 5, borderRadius: 999 },
  qNumText: { fontSize: 12, fontWeight: '800', color: '#0F6BFF' },
  doubtBadge: { backgroundColor: '#FEF3C7', paddingHorizontal: 10, paddingVertical: 4, borderRadius: 999 },
  doubtBadgeText: { fontSize: 11, fontWeight: '700', color: '#B45309' },
  questionText: { color: '#0F172A', fontWeight: '600', marginBottom: 18 },
  optionsList: { gap: 10 },
  optionCard: {
    flexDirection: 'row',
    alignItems: 'center',
    padding: 14,
    borderRadius: 16,
    borderWidth: 1.5,
    borderColor: '#E2E8F0',
    backgroundColor: '#F8FAFC',
  },
  optionCardSelected: {
    borderColor: '#2575FC',
    backgroundColor: '#EFF6FF',
  },
  optCircle: {
    width: 34,
    height: 34,
    borderRadius: 17,
    backgroundColor: '#FFFFFF',
    borderWidth: 1.5,
    borderColor: '#CBD5E1',
    alignItems: 'center',
    justifyContent: 'center',
    marginRight: 12,
  },
  optCircleSelected: { backgroundColor: '#2575FC', borderColor: '#2575FC' },
  optLetter: { fontSize: 14, fontWeight: '800', color: '#334155' },
  optText: { flex: 1, color: '#334155', lineHeight: 22 },
  qActionRow: { flexDirection: 'row', gap: 10, marginTop: 18 },
  doubtBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingHorizontal: 14,
    paddingVertical: 9,
    borderRadius: 12,
    backgroundColor: '#F1F5F9',
  },
  doubtBtnActive: { backgroundColor: '#FEF3C7' },
  doubtBtnText: { fontSize: 12, fontWeight: '700', color: '#64748B' },
  resetBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    paddingHorizontal: 12,
    paddingVertical: 9,
    borderRadius: 12,
    backgroundColor: '#F8FAFC',
    borderWidth: 1,
    borderColor: '#E2E8F0',
  },
  resetBtnText: { fontSize: 12, fontWeight: '600', color: '#64748B' },
  footer: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    paddingHorizontal: 18,
    paddingVertical: 14,
    backgroundColor: '#FFFFFF',
    borderTopWidth: 1,
    borderColor: '#E2EEFF',
    gap: 12,
  },
  navBtn: {
    flex: 1,
    height: 48,
    borderRadius: 14,
    borderWidth: 1.5,
    borderColor: '#BFDBFE',
    backgroundColor: '#F8FBFF',
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
  },
  navBtnText: { fontSize: 14, fontWeight: '700', color: '#0F6BFF' },
  navBtnPrimary: {
    flex: 1,
    height: 48,
    borderRadius: 14,
    backgroundColor: '#2575FC',
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
  },
  navBtnPrimaryText: { fontSize: 14, fontWeight: '700', color: '#FFFFFF' },
  modalBackdrop: {
    flex: 1,
    backgroundColor: 'rgba(15,23,42,0.45)',
    justifyContent: 'center',
    alignItems: 'center',
    padding: 20,
  },
  gridSheet: {
    width: '100%',
    maxWidth: 400,
    maxHeight: '80%',
    backgroundColor: '#FFFFFF',
    borderRadius: 26,
    padding: 20,
  },
  sheetTitle: { fontSize: 18, fontWeight: '800', color: '#0F172A' },
  sheetSub: { fontSize: 12, color: '#64748B', marginTop: 4, marginBottom: 14 },
  gridWrap: { flexDirection: 'row', flexWrap: 'wrap', gap: 10 },
  gridCell: {
    width: 46,
    height: 46,
    borderRadius: 14,
    backgroundColor: '#F1F5F9',
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 2,
    borderColor: 'transparent',
  },
  gridCellAnswered: { backgroundColor: '#2575FC' },
  gridCellDoubt: { backgroundColor: '#F59E0B' },
  gridCellCurrent: { borderColor: '#0F172A' },
  gridCellText: { fontSize: 14, fontWeight: '800', color: '#334155' },
  confirmCard: {
    width: '100%',
    maxWidth: 360,
    backgroundColor: '#FFFFFF',
    borderRadius: 26,
    padding: 24,
    alignItems: 'center',
  },
  confirmIcon: {
    width: 58,
    height: 58,
    borderRadius: 29,
    backgroundColor: '#E8FBEF',
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 12,
  },
  confirmTitle: { fontSize: 19, fontWeight: '800', color: '#0F172A' },
  confirmDesc: { fontSize: 13, color: '#64748B', textAlign: 'center', lineHeight: 20, marginTop: 8 },
  confirmBtns: { flexDirection: 'row', gap: 10, width: '100%', marginTop: 20 },
  cancelBtn: {
    flex: 1,
    height: 46,
    borderRadius: 14,
    backgroundColor: '#F1F5F9',
    alignItems: 'center',
    justifyContent: 'center',
  },
  cancelBtnText: { fontSize: 14, fontWeight: '600', color: '#475569' },
  finishBtn: {
    flex: 1,
    height: 46,
    borderRadius: 14,
    backgroundColor: '#16A34A',
    alignItems: 'center',
    justifyContent: 'center',
  },
  finishBtnText: { fontSize: 14, fontWeight: '700', color: '#FFFFFF' },
  skeletonLineLg: { height: 22, borderRadius: 8, backgroundColor: '#E2E8F0', width: '90%', marginBottom: 10 },
  skeletonLineMd: { height: 18, borderRadius: 8, backgroundColor: '#E2E8F0', width: '65%', marginBottom: 24 },
  skeletonOption: { height: 52, borderRadius: 14, backgroundColor: '#F1F5F9', marginBottom: 10 },
  lockOverlay: {
    flex: 1,
    backgroundColor: 'rgba(15,23,42,0.35)',
    justifyContent: 'center',
    alignItems: 'center',
    padding: 22,
  },
  lockCard: {
    width: '100%',
    maxWidth: 370,
    backgroundColor: '#FFFFFF',
    borderRadius: 28,
    padding: 24,
    alignItems: 'center',
    shadowColor: '#0D1F47',
    shadowOffset: { width: 0, height: 14 },
    shadowOpacity: 0.2,
    shadowRadius: 24,
    elevation: 12,
  },
  lockIcon: {
    width: 64,
    height: 64,
    borderRadius: 32,
    backgroundColor: '#FEE2E2',
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 14,
  },
  lockTitle: { fontSize: 20, fontWeight: '800', color: '#0F172A' },
  lockDesc: { fontSize: 13, color: '#64748B', textAlign: 'center', lineHeight: 19, marginTop: 6 },
  lockLabel: { fontSize: 12, fontWeight: '700', color: '#0F172A', marginTop: 16, textAlign: 'center' },
  lockErr: { fontSize: 12, color: '#DC2626', fontWeight: '600', textAlign: 'center', marginTop: 10 },
  attemptMeta: { fontSize: 11, color: '#94A3B8', marginTop: 10 },
});

import { type ComponentRef, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  AppState,
  type AppStateStatus,
  BackHandler,
  Modal,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { BlurTargetView, BlurView } from 'expo-blur';
import * as Crypto from 'expo-crypto';
import * as Haptics from 'expo-haptics';
import { Ionicons } from '@expo/vector-icons';
import { router, useLocalSearchParams } from 'expo-router';
import { Card } from '@/components/Card';
import { ConfirmDialog } from '@/components/feedback/ConfirmDialog';
import { StateView } from '@/components/feedback/StateView';
import { GradientButton } from '@/components/GradientButton';
import { InputField } from '@/components/InputField';
import { ThemedText } from '@/components/themed-text';
import { StatusBadge } from '@/components/ui/StatusBadge';
import { Radius, TouchTarget } from '@/constants/theme';
import { examLocalRepository } from '@/data/local/examLocalRepository';
import { MAX_UNLOCK_ATTEMPTS } from '@/domain/rules/proctorToken';
import { useColorScheme } from '@/hooks/use-color-scheme';
import { useTheme } from '@/hooks/use-theme';
import { proctorService } from '@/services/proctorService';
import { useToast } from '@/stores/ToastContext';
import type {
  AnswerOption,
  LocalAnswerRecord,
  LocalAttemptRecord,
  LocalExamRecord,
  LocalQuestionRecord,
} from '@/types/educbt';

const OPTIONS: readonly AnswerOption[] = ['A', 'B', 'C', 'D'];
const FONT_SCALES = [16, 18, 20] as const;

function formatClockTime(date: Date): string {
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
  const theme = useTheme();
  const scheme = useColorScheme();
  const { showToast } = useToast();
  const { id } = useLocalSearchParams<{ id: string }>();

  const [loading, setLoading] = useState(true);
  const [exam, setExam] = useState<LocalExamRecord | null>(null);
  const [questions, setQuestions] = useState<LocalQuestionRecord[]>([]);
  const [attempt, setAttempt] = useState<LocalAttemptRecord | null>(null);
  const [answersMap, setAnswersMap] = useState<Record<string, LocalAnswerRecord>>({});

  const [currentIdx, setCurrentIdx] = useState(0);
  const [remainingSec, setRemainingSec] = useState(0);
  const [saveState, setSaveState] = useState<'SAVED' | 'SAVING'>('SAVED');
  const [lastSavedAt, setLastSavedAt] = useState<string>(() => formatClockTime(new Date()));
  const [fontScaleIdx, setFontScaleIdx] = useState<number>(0);
  const [showGrid, setShowGrid] = useState(false);
  const [showFinishDialog, setShowFinishDialog] = useState(false);
  const [finishing, setFinishing] = useState(false);

  // Proctoring lock overlay state
  const [isSuspended, setIsSuspended] = useState(false);
  const [lockReason, setLockReason] = useState('');
  const [unlockInput, setUnlockInput] = useState('');
  const [unlockError, setUnlockError] = useState('');
  const [failedUnlocks, setFailedUnlocks] = useState(0);

  const attemptRef = useRef<LocalAttemptRecord | null>(null);
  const remainingRef = useRef(0);
  const idxRef = useRef(0);
  const suspendedRef = useRef(false);
  const examBlurTargetRef = useRef<ComponentRef<typeof View> | null>(null);

  attemptRef.current = attempt;
  remainingRef.current = remainingSec;
  idxRef.current = currentIdx;
  suspendedRef.current = isSuspended;

  const lockSession = useCallback(async (eventType: string, reason: string) => {
    const att = attemptRef.current;
    if (!att || suspendedRef.current || att.status !== 'IN_PROGRESS') return;

    suspendedRef.current = true;
    setIsSuspended(true);
    setLockReason(reason);

    await examLocalRepository.addViolationLog({
      id: Crypto.randomUUID(),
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

  const finishAttempt = useCallback(async (autoByTimeout = false) => {
    const att = attemptRef.current;
    if (!att) return;
    setFinishing(true);
    try {
      await examLocalRepository.updateAttemptCheckpoint({
        attemptId: att.attempt_id,
        remainingSeconds: autoByTimeout ? 0 : remainingRef.current,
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
        pathname: '/(student)/exam/[id]/completed',
        params: { id: att.exam_id, attemptId: att.attempt_id },
      });
    } finally {
      setFinishing(false);
      setShowFinishDialog(false);
    }
  }, []);

  // Load exam, questions, attempt & recover remaining time after crash/restart (FR-OFF-006 & FR-OFF-012)
  useEffect(() => {
    let mounted = true;
    (async () => {
      if (!id) return;
      await proctorService.enableScreenProtection();

      const [locExam, locQuestions, locAttempt] = await Promise.all([
        examLocalRepository.getLocalExam(id),
        examLocalRepository.getExamQuestions(id),
        examLocalRepository.getAttemptByExamId(id),
      ]);

      if (!mounted) return;
      setExam(locExam);
      setQuestions(locQuestions);

      if (locAttempt) {
        // Recover elapsed wall-clock time since last checkpoint so restarting app NEVER resets timer!
        let recoveredRemaining = locAttempt.remaining_seconds;
        if (locAttempt.status === 'IN_PROGRESS' && locAttempt.last_checkpoint_at) {
          const elapsed = Math.max(
            0,
            Math.floor((Date.now() - Date.parse(locAttempt.last_checkpoint_at)) / 1000),
          );
          if (elapsed > 15) {
            // Log unexpected interruption/restart for proctor review (FR-OFF-012)
            await examLocalRepository.addViolationLog({
              id: Crypto.randomUUID(),
              attempt_id: locAttempt.attempt_id,
              event_type: 'APP_INTERRUPTION_RECOVERED',
              occurred_at: new Date().toISOString(),
              metadata_json: JSON.stringify({ elapsed_seconds: elapsed }),
              sync_status: 'PENDING',
            });
          }
          recoveredRemaining = Math.max(0, locAttempt.remaining_seconds - elapsed);
        }

        setAttempt(locAttempt);
        setRemainingSec(recoveredRemaining);
        setCurrentIdx(
          Math.min(Math.max(0, locAttempt.current_question_index), Math.max(0, locQuestions.length - 1)),
        );
        if (locAttempt.status === 'SUSPENDED') {
          setIsSuspended(true);
          setLockReason('Sesi ujian terkunci akibat pelanggaran atau gangguan sebelumnya.');
        }

        const savedAnswers = await examLocalRepository.getAnswersByAttempt(locAttempt.attempt_id);
        const map: Record<string, LocalAnswerRecord> = {};
        for (const a of savedAnswers) map[a.question_id] = a;
        setAnswersMap(map);
      }
      setLoading(false);
    })();

    return () => {
      mounted = false;
      proctorService.disableScreenProtection();
    };
  }, [id]);

  // Persistent 1-second timer + periodic SQLite checkpoint every 5 seconds
  useEffect(() => {
    if (!attempt || attempt.status !== 'IN_PROGRESS' || isSuspended) return;

    let ticks = 0;
    const timer = setInterval(() => {
      setRemainingSec((prev) => {
        const next = Math.max(0, prev - 1);
        ticks++;
        if (ticks % 5 === 0 && attemptRef.current) {
          examLocalRepository.updateAttemptCheckpoint({
            attemptId: attemptRef.current.attempt_id,
            remainingSeconds: next,
            currentQuestionIndex: idxRef.current,
            checkpointAt: new Date().toISOString(),
          });
        }
        if (next === 0) {
          clearInterval(timer);
          finishAttempt(true);
        }
        return next;
      });
    }, 1000);

    return () => clearInterval(timer);
  }, [attempt, isSuspended, finishAttempt]);

  // Proctoring listeners: NetInfo reconnect + AppState background + Android hardware back guard
  useEffect(() => {
    const unsubNet = proctorService.subscribeNetwork((report) => {
      if (!report.isOfflineReady) {
        lockSession(
          'NETWORK_RECONNECTED',
          'Koneksi jaringan terdeteksi aktif kembali saat ujian berlangsung. Sesi dikunci otomatis.',
        );
      }
    });

    const appSub = AppState.addEventListener('change', (nextState: AppStateStatus) => {
      if (nextState === 'background' || nextState === 'inactive') {
        lockSession(
          'APP_BACKGROUNDED',
          'Aplikasi terdeteksi keluar dari layar utama (background). Sesi dikunci untuk pemeriksaan pengawas.',
        );
      }
    });

    const backSub = BackHandler.addEventListener('hardwareBackPress', () => {
      // Prevent accidental exit during exam with clear user feedback
      showToast({
        tone: 'warning',
        message: 'Ujian sedang berlangsung. Gunakan tombol Selesai untuk mengakhiri ujian.',
      });
      return true;
    });

    return () => {
      unsubNet();
      appSub.remove();
      backSub.remove();
    };
  }, [lockSession, showToast]);

  const currentQuestion = questions[currentIdx];
  const currentAnswer = currentQuestion ? answersMap[currentQuestion.question_id] : undefined;

  const stats = useMemo(() => {
    let answered = 0;
    let doubtful = 0;
    for (const q of questions) {
      const a = answersMap[q.question_id];
      if (a?.selected_option) answered++;
      if (a?.is_doubtful === 1) doubtful++;
    }
    return {
      total: questions.length,
      answered,
      unanswered: Math.max(0, questions.length - answered),
      doubtful,
    };
  }, [questions, answersMap]);

  const persistAnswer = useCallback(
    async (
      questionId: string,
      selectedOption: AnswerOption | null,
      isDoubtful: boolean,
    ) => {
      const att = attemptRef.current;
      if (!att) return;
      setSaveState('SAVING');
      const saved = await examLocalRepository.saveAnswer({
        attemptId: att.attempt_id,
        questionId,
        selectedOption,
        isDoubtful,
      });
      setAnswersMap((prev) => ({ ...prev, [questionId]: saved }));
      setLastSavedAt(formatClockTime(new Date()));
      setSaveState('SAVED');
    },
    [],
  );

  const handleSelectOption = useCallback(
    async (option: AnswerOption) => {
      if (!attempt || !currentQuestion || isSuspended) return;
      const prevOption = currentAnswer?.selected_option ?? null;
      const prevDoubtful = currentAnswer?.is_doubtful === 1;
      if (prevOption === option) return;

      // FR-OFF-007 & Rule #6: Persist to SQLite FIRST before confirming "Tersimpan"
      await persistAnswer(currentQuestion.question_id, option, prevDoubtful);
      if (Platform.OS !== 'web') {
        Haptics.selectionAsync().catch(() => {});
      }

      if (prevOption !== null) {
        const qId = currentQuestion.question_id;
        const qNum = currentQuestion.question_number;
        showToast({
          tone: 'info',
          message: `Soal #${qNum} diubah: ${prevOption} → ${option}`,
          actionLabel: 'Undo',
          onAction: async () => {
            await persistAnswer(qId, prevOption, prevDoubtful);
          },
        });
      }
    },
    [attempt, currentQuestion, currentAnswer, isSuspended, persistAnswer, showToast],
  );

  const handleClearOption = useCallback(async () => {
    if (!attempt || !currentQuestion || isSuspended || !currentAnswer?.selected_option) return;
    const prevOption = currentAnswer.selected_option;
    const prevDoubtful = currentAnswer.is_doubtful === 1;
    const qId = currentQuestion.question_id;
    const qNum = currentQuestion.question_number;

    await persistAnswer(qId, null, prevDoubtful);
    showToast({
      tone: 'warning',
      message: `Pilihan soal #${qNum} dikosongkan.`,
      actionLabel: 'Undo',
      onAction: async () => {
        await persistAnswer(qId, prevOption, prevDoubtful);
      },
    });
  }, [attempt, currentQuestion, currentAnswer, isSuspended, persistAnswer, showToast]);

  const handleToggleDoubtful = useCallback(async () => {
    if (!attempt || !currentQuestion || isSuspended) return;
    const nextDoubt = currentAnswer?.is_doubtful !== 1;
    await persistAnswer(
      currentQuestion.question_id,
      currentAnswer?.selected_option ?? null,
      nextDoubt,
    );
  }, [attempt, currentQuestion, currentAnswer, isSuspended, persistAnswer]);

  const navigateToQuestion = useCallback(
    async (nextIdx: number) => {
      if (questions.length === 0) return;
      const bounded = Math.min(Math.max(0, nextIdx), questions.length - 1);
      setCurrentIdx(bounded);
      setShowGrid(false);
      if (attemptRef.current) {
        await examLocalRepository.updateAttemptCheckpoint({
          attemptId: attemptRef.current.attempt_id,
          remainingSeconds: remainingRef.current,
          currentQuestionIndex: bounded,
          checkpointAt: new Date().toISOString(),
        });
      }
    },
    [questions.length],
  );

  const handleJumpNextUnanswered = useCallback(() => {
    if (questions.length === 0) return;
    for (let offset = 1; offset <= questions.length; offset++) {
      const idx = (currentIdx + offset) % questions.length;
      const q = questions[idx];
      if (!answersMap[q.question_id]?.selected_option) {
        navigateToQuestion(idx);
        showToast({
          tone: 'info',
          message: `Lompat ke soal kosong #${q.question_number}.`,
        });
        return;
      }
    }
    showToast({ tone: 'success', message: 'Semua soal sudah terjawab.' });
  }, [questions, currentIdx, answersMap, navigateToQuestion, showToast]);

  // Shneiderman Universal Usability: Keyboard shortcuts on Web (ArrowLeft/Right, A-D/1-4, R)
  useEffect(() => {
    if (Platform.OS !== 'web' || typeof window === 'undefined') return;
    const onKeyDown = (ev: KeyboardEvent) => {
      if (isSuspended || showGrid || showFinishDialog) return;
      const target = ev.target as HTMLElement | null;
      if (target && (target.tagName === 'INPUT' || target.tagName === 'TEXTAREA')) return;

      const key = ev.key.toLowerCase();
      if (key === 'arrowleft' && idxRef.current > 0) {
        ev.preventDefault();
        navigateToQuestion(idxRef.current - 1);
      } else if (key === 'arrowright' && idxRef.current < questions.length - 1) {
        ev.preventDefault();
        navigateToQuestion(idxRef.current + 1);
      } else if (key === 'a' || key === '1') {
        handleSelectOption('A');
      } else if (key === 'b' || key === '2') {
        handleSelectOption('B');
      } else if (key === 'c' || key === '3') {
        handleSelectOption('C');
      } else if (key === 'd' || key === '4') {
        handleSelectOption('D');
      } else if (key === 'r') {
        handleToggleDoubtful();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [
    isSuspended,
    showGrid,
    showFinishDialog,
    questions.length,
    navigateToQuestion,
    handleSelectOption,
    handleToggleDoubtful,
  ]);

  async function handleProctorUnlock() {
    if (!attempt || !exam) return;
    setUnlockError('');

    const result = await proctorService.verifyUnlockTokenOffline({
      examId: exam.exam_id,
      attemptId: attempt.attempt_id,
      rawToken: unlockInput,
      failedAttempts: failedUnlocks,
    });

    if (!result.valid) {
      setFailedUnlocks((c) => c + 1);
      setUnlockError(result.reason ?? 'Token unlock Operator Sekolah tidak valid.');
      return;
    }

    const updated = await examLocalRepository.transitionAttemptStatus({
      attemptId: attempt.attempt_id,
      nextStatus: 'IN_PROGRESS',
      examUiStatus: 'SEDANG_DIKERJAKAN',
    });
    setAttempt(updated);
    setIsSuspended(false);
    setUnlockInput('');
    setLockReason('');
    showToast({
      tone: 'success',
      message: 'Sesi ujian berhasil dibuka kembali oleh Operator Sekolah.',
    });
  }

  if (loading) {
    return (
      <SafeAreaView style={[styles.safe, { backgroundColor: theme.background }]}>
        <View style={styles.p20}>
          <StateView mode="loading" title="Membuka ruang ujian offline..." />
        </View>
      </SafeAreaView>
    );
  }

  if (!exam || !attempt || !currentQuestion) {
    return (
      <SafeAreaView style={[styles.safe, { backgroundColor: theme.background }]}>
        <View style={styles.p20}>
          <StateView
            mode="error"
            title="Sesi ujian tidak tersedia"
            description="Paket ujian atau attempt aktif tidak ditemukan di perangkat."
            actionLabel="Kembali ke Daftar Ujian"
            onAction={() => router.replace('/(student)/(tabs)/exams')}
          />
        </View>
      </SafeAreaView>
    );
  }

  const isLowTime = remainingSec <= 300;
  const questionFontSize = FONT_SCALES[fontScaleIdx];
  const answeredPercent = stats.total > 0 ? Math.round((stats.answered / stats.total) * 100) : 0;

  return (
    <SafeAreaView style={[styles.safe, { backgroundColor: theme.background }]}>
      {/* Sticky Exam Header */}
      <View
        style={[
          styles.topBar,
          { backgroundColor: theme.surface, borderBottomColor: theme.surfaceBorder },
        ]}
      >
        <View style={styles.topLeft}>
          <ThemedText type="smallBold" numberOfLines={1}>
            {exam.title}
          </ThemedText>
          <View style={styles.saveRow} accessibilityLiveRegion="polite">
            <Ionicons
              name={saveState === 'SAVED' ? 'checkmark-done-circle' : 'sync'}
              size={14}
              color={saveState === 'SAVED' ? theme.success : theme.primary}
            />
            <ThemedText
              type="caption"
              themeColor={saveState === 'SAVED' ? 'success' : 'primary'}
              style={styles.ml4}
            >
              {saveState === 'SAVED' ? `Tersimpan ${lastSavedAt}` : 'Menyimpan lokal...'}
            </ThemedText>
          </View>
        </View>

        <View
          style={[
            styles.timerPill,
            { backgroundColor: isLowTime ? theme.dangerTint : theme.primarySoft },
          ]}
          accessibilityLabel={`Sisa waktu ${formatTimer(remainingSec)}`}
        >
          <Ionicons
            name="time-outline"
            size={16}
            color={isLowTime ? theme.danger : theme.primary}
          />
          <ThemedText
            type="smallBold"
            themeColor={isLowTime ? 'danger' : 'primary'}
            style={styles.ml4}
          >
            {formatTimer(remainingSec)}
          </ThemedText>
        </View>

        <Pressable
          onPress={() => setShowGrid(true)}
          style={[styles.gridBtn, { backgroundColor: theme.backgroundElement }]}
          accessibilityRole="button"
          accessibilityLabel="Buka daftar nomor soal"
        >
          <Ionicons name="grid-outline" size={20} color={theme.text} />
        </Pressable>
      </View>

      {/* Progress Strip + Accessibility Font Controls + Unanswered Shortcut */}
      <View style={[styles.subStrip, { backgroundColor: theme.backgroundElement }]}>
        <View style={styles.subStripLeft}>
          <ThemedText type="smallBold">
            Soal {currentQuestion.question_number}/{stats.total}
          </ThemedText>
          <ThemedText type="caption" themeColor="textMuted">
            • {stats.answered} dijawab ({answeredPercent}%) • {stats.doubtful} ragu
          </ThemedText>
        </View>

        <View style={styles.subStripTools}>
          {stats.unanswered > 0 && (
            <Pressable
              onPress={handleJumpNextUnanswered}
              style={[styles.toolChip, { backgroundColor: theme.primarySoft }]}
              accessibilityRole="button"
              accessibilityLabel="Lompat ke soal kosong berikutnya"
            >
              <Ionicons name="play-skip-forward-outline" size={13} color={theme.primary} />
              <ThemedText type="caption" themeColor="primary" style={styles.toolChipText}>
                Kosong ({stats.unanswered})
              </ThemedText>
            </Pressable>
          )}
          <Pressable
            onPress={() => setFontScaleIdx((i) => Math.max(0, i - 1))}
            disabled={fontScaleIdx === 0}
            style={[
              styles.fontBtn,
              {
                backgroundColor: theme.surface,
                opacity: fontScaleIdx === 0 ? 0.45 : 1,
              },
            ]}
            accessibilityRole="button"
            accessibilityLabel="Perkecil ukuran teks soal"
          >
            <ThemedText type="caption" style={styles.fontBtnText}>
              A-
            </ThemedText>
          </Pressable>
          <Pressable
            onPress={() => setFontScaleIdx((i) => Math.min(FONT_SCALES.length - 1, i + 1))}
            disabled={fontScaleIdx === FONT_SCALES.length - 1}
            style={[
              styles.fontBtn,
              {
                backgroundColor: theme.surface,
                opacity: fontScaleIdx === FONT_SCALES.length - 1 ? 0.45 : 1,
              },
            ]}
            accessibilityRole="button"
            accessibilityLabel="Perbesar ukuran teks soal"
          >
            <ThemedText type="caption" style={styles.fontBtnText}>
              A+
            </ThemedText>
          </Pressable>
        </View>
      </View>

      {/* Visual Answered Progress Bar */}
      <View
        style={[styles.progressTrack, { backgroundColor: theme.inputBorder }]}
        accessibilityRole="progressbar"
        accessibilityValue={{ min: 0, max: stats.total, now: stats.answered }}
      >
        <View
          style={[
            styles.progressFill,
            {
              width: `${answeredPercent}%`,
              backgroundColor: answeredPercent === 100 ? theme.success : theme.primary,
            },
          ]}
        />
      </View>

      {/* Question & Options — automatically masked & blurred whenever session is locked */}
      <View style={styles.examBodyWrap}>
        <BlurTargetView ref={examBlurTargetRef} style={styles.flex1}>
          <ScrollView
            contentContainerStyle={styles.content}
            showsVerticalScrollIndicator={false}
            scrollEnabled={!isSuspended}
          >
          {isSuspended ? (
            <View style={styles.maskedWrap} pointerEvents="none" importantForAccessibility="no-hide-descendants">
              <Card style={styles.questionCard}>
                <View style={[styles.maskedBarWide, { backgroundColor: theme.inputBorder }]} />
                <View style={[styles.maskedBarMed, { backgroundColor: theme.inputBorder }]} />
                <View style={[styles.maskedBarShort, { backgroundColor: theme.inputBorder }]} />
              </Card>
              <View style={styles.optionList}>
                {OPTIONS.map((opt) => (
                  <View
                    key={opt}
                    style={[
                      styles.optionCard,
                      {
                        backgroundColor: theme.surface,
                        borderColor: theme.surfaceBorder,
                        opacity: 0.4,
                      },
                    ]}
                  >
                    <View style={[styles.optionBadge, { backgroundColor: theme.backgroundElement }]} />
                    <View style={[styles.maskedBarMed, { backgroundColor: theme.inputBorder, flex: 1, marginBottom: 0 }]} />
                  </View>
                ))}
              </View>
            </View>
          ) : (
            <>
              <Card style={styles.questionCard}>
                <ThemedText
                  type="question"
                  style={{ fontSize: questionFontSize, lineHeight: questionFontSize + 9 }}
                >
                  {currentQuestion.question_text}
                </ThemedText>
              </Card>

              <View style={styles.optionList}>
                {OPTIONS.map((opt) => {
                  const optionText =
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
                      accessibilityRole="radio"
                      accessibilityLabel={`Pilihan ${opt}: ${optionText}`}
                      accessibilityState={{ selected }}
                      style={[
                        styles.optionCard,
                        {
                          backgroundColor: selected ? theme.primarySoft : theme.surface,
                          borderColor: selected ? theme.primary : theme.surfaceBorder,
                        },
                      ]}
                    >
                      <View
                        style={[
                          styles.optionBadge,
                          {
                            backgroundColor: selected ? theme.primary : theme.backgroundElement,
                          },
                        ]}
                      >
                        <ThemedText
                          type="smallBold"
                          style={{ color: selected ? theme.textOnPrimary : theme.text }}
                        >
                          {opt}
                        </ThemedText>
                      </View>
                      <ThemedText
                        type="question"
                        style={[
                          styles.optionText,
                          { fontSize: questionFontSize, lineHeight: questionFontSize + 7 },
                        ]}
                      >
                        {optionText}
                      </ThemedText>
                      {selected && (
                        <Ionicons
                          name="checkmark-circle"
                          size={20}
                          color={theme.primary}
                          style={styles.ml8}
                        />
                      )}
                    </Pressable>
                  );
                })}
              </View>

              {/* Doubtful toggle & Reset Answer (Shneiderman Easy Reversal + User Control) */}
              <View style={styles.questionActionsRow}>
                <Pressable
                  onPress={handleToggleDoubtful}
                  accessibilityRole="checkbox"
                  accessibilityState={{ checked: currentAnswer?.is_doubtful === 1 }}
                  style={[
                    styles.doubtBtn,
                    styles.flex1,
                    {
                      backgroundColor:
                        currentAnswer?.is_doubtful === 1 ? theme.warningTint : theme.surface,
                      borderColor:
                        currentAnswer?.is_doubtful === 1 ? theme.warning : theme.surfaceBorder,
                    },
                  ]}
                >
                  <Ionicons
                    name={currentAnswer?.is_doubtful === 1 ? 'flag' : 'flag-outline'}
                    size={18}
                    color={currentAnswer?.is_doubtful === 1 ? theme.warning : theme.textSecondary}
                  />
                  <ThemedText
                    type="smallBold"
                    themeColor={currentAnswer?.is_doubtful === 1 ? 'warning' : 'textSecondary'}
                    style={styles.ml8}
                  >
                    {currentAnswer?.is_doubtful === 1 ? 'Ragu-Ragu' : 'Tandai Ragu'}
                  </ThemedText>
                </Pressable>

                {!!currentAnswer?.selected_option && (
                  <Pressable
                    onPress={handleClearOption}
                    accessibilityRole="button"
                    accessibilityLabel="Reset pilihan jawaban soal ini"
                    style={[
                      styles.doubtBtn,
                      styles.clearBtn,
                      {
                        backgroundColor: theme.surface,
                        borderColor: theme.surfaceBorder,
                      },
                    ]}
                  >
                    <Ionicons name="refresh-outline" size={17} color={theme.textSecondary} />
                    <ThemedText type="smallBold" themeColor="textSecondary" style={styles.ml4}>
                      Reset
                    </ThemedText>
                  </Pressable>
                )}
              </View>

              {Platform.OS === 'web' && (
                <ThemedText type="caption" themeColor="textSoft" style={styles.shortcutHint}>
                  Shortcut keyboard: A–D / 1–4 pilih opsi • ← / → pindah soal • R tandai ragu
                </ThemedText>
              )}
            </>
          )}
          </ScrollView>
        </BlurTargetView>

        {isSuspended && (
          <BlurView
            blurTarget={examBlurTargetRef}
            intensity={95}
            tint={scheme === 'dark' ? 'dark' : 'light'}
            blurMethod="dimezisBlurView"
            style={StyleSheet.absoluteFill}
            pointerEvents="none"
          />
        )}
      </View>

      {/* Navigation Footer: Prev Left, Next Right (FR-ROOM-003) */}
      <View
        style={[
          styles.footer,
          { backgroundColor: theme.surface, borderTopColor: theme.surfaceBorder },
        ]}
      >
        <View style={styles.flex1}>
          <GradientButton
            text="Sebelumnya"
            variant="outline"
            icon="arrow-back"
            disabled={currentIdx === 0}
            onPress={() => navigateToQuestion(currentIdx - 1)}
          />
        </View>
        <View style={styles.flex1}>
          {currentIdx < questions.length - 1 ? (
            <GradientButton
              text="Berikutnya"
              icon="arrow-forward"
              onPress={() => navigateToQuestion(currentIdx + 1)}
            />
          ) : (
            <GradientButton
              text="Selesai Ujian"
              icon="checkmark-done-outline"
              onPress={() => setShowFinishDialog(true)}
            />
          )}
        </View>
      </View>

      {/* Question Navigator Grid Modal (FR-ROOM-004: Color + Icon/Label, NOT color alone) */}
      <Modal visible={showGrid} transparent animationType="slide" onRequestClose={() => setShowGrid(false)}>
        <View style={[styles.modalBackdrop, { backgroundColor: theme.overlay }]}>
          <Card style={styles.gridSheet}>
            <View style={styles.rowBetween}>
              <ThemedText type="subtitle">Navigator Soal</ThemedText>
              <Pressable onPress={() => setShowGrid(false)} hitSlop={10}>
                <Ionicons name="close" size={24} color={theme.text} />
              </Pressable>
            </View>

            <View style={styles.legendRow}>
              <StatusBadge label="Dijawab (✓)" tone="success" icon="checkmark-circle" />
              <StatusBadge label="Ragu (?)" tone="warning" icon="flag" />
              <StatusBadge label="Kosong (○)" tone="neutral" icon="ellipse-outline" />
            </View>

            <ScrollView contentContainerStyle={styles.gridCells}>
              {questions.map((q, idx) => {
                const a = answersMap[q.question_id];
                const isDoubt = a?.is_doubtful === 1;
                const isAns = Boolean(a?.selected_option);
                const isCurrent = idx === currentIdx;

                const bg = isDoubt
                  ? theme.warningTint
                  : isAns
                    ? theme.successTint
                    : theme.backgroundElement;
                const fg = isDoubt ? theme.warning : isAns ? theme.success : theme.textSecondary;

                return (
                  <Pressable
                    key={q.question_id}
                    onPress={() => navigateToQuestion(idx)}
                    style={[
                      styles.gridCell,
                      {
                        backgroundColor: bg,
                        borderColor: isCurrent ? theme.primary : 'transparent',
                      },
                    ]}
                  >
                    <ThemedText type="smallBold" style={{ color: fg }}>
                      {q.question_number}
                    </ThemedText>
                    <ThemedText type="caption" style={{ color: fg, fontSize: 10 }}>
                      {isDoubt ? '?' : isAns ? `✓${a?.selected_option}` : '○'}
                    </ThemedText>
                  </Pressable>
                );
              })}
            </ScrollView>

            {stats.unanswered > 0 && (
              <GradientButton
                text={`Lompat ke Soal Kosong (${stats.unanswered})`}
                variant="outline"
                icon="play-skip-forward-outline"
                onPress={handleJumpNextUnanswered}
                style={styles.mt12}
              />
            )}

            <GradientButton
              text="Akhiri & Kumpulkan Lokal"
              icon="checkmark-done-outline"
              onPress={() => {
                setShowGrid(false);
                setShowFinishDialog(true);
              }}
              style={styles.mt12}
            />
          </Card>
        </View>
      </Modal>

      {/* Proctoring Lock Overlay Modal with Frosted Backdrop over Blurred Exam Body (FR-OFF-009..011) */}
      <Modal visible={isSuspended} transparent animationType="fade">
        <View style={styles.lockModalContainer}>
          {Platform.OS !== 'android' && (
            <BlurView
              intensity={90}
              tint={scheme === 'dark' ? 'dark' : 'light'}
              style={StyleSheet.absoluteFill}
            />
          )}
          <View
            style={[
              StyleSheet.absoluteFill,
              {
                backgroundColor:
                  scheme === 'dark' ? 'rgba(2, 6, 23, 0.78)' : 'rgba(15, 23, 42, 0.56)',
              },
            ]}
          />
          <Card style={styles.lockCard}>
            <View style={styles.lockHeaderRow}>
              <StatusBadge label="Sesi Ujian Terkunci" tone="danger" icon="lock-closed" />
              <ThemedText type="caption" themeColor="textMuted">
                Percobaan {failedUnlocks}/{MAX_UNLOCK_ATTEMPTS}
              </ThemedText>
            </View>
            <ThemedText type="title" style={styles.mt12}>
              Hubungi Operator Sekolah
            </ThemedText>
            <ThemedText type="small" themeColor="textSecondary" style={styles.mt6}>
              {lockReason || 'Sesi dikunci oleh sistem proctoring.'}
            </ThemedText>
            <View style={[styles.lockSafeNotice, { backgroundColor: theme.successTint }]}>
              <Ionicons name="shield-checkmark" size={16} color={theme.success} />
              <ThemedText type="caption" themeColor="success" style={styles.ml8}>
                Soal diblur & disamarkan. Jawaban tersimpan aman di SQLite. Token unlock hanya dipegang Operator Sekolah.
              </ThemedText>
            </View>

            <View style={styles.mt14}>
              <InputField
                label="Token Unlock Sesi (Operator Sekolah)"
                placeholder="Contoh: OPS-UNLOCK-2026"
                autoCapitalize="characters"
                value={unlockInput}
                onChangeText={(v) => {
                  setUnlockInput(v);
                  setUnlockError('');
                }}
                error={unlockError}
              />
            </View>

            <GradientButton
              text="Unlock & Lanjutkan Sesi"
              icon="lock-open-outline"
              onPress={handleProctorUnlock}
            />
          </Card>
        </View>
      </Modal>

      {/* Finish Confirmation Dialog (FR-OFF-014) */}
      <ConfirmDialog
        visible={showFinishDialog}
        title="Selesaikan Ujian?"
        message={`Terjawab: ${stats.answered} soal\nBelum dijawab: ${stats.unanswered} soal\nDitandai ragu-ragu: ${stats.doubtful} soal\n\nSetelah diselesaikan, jawaban dikunci dan siap disinkronkan saat koneksi internet tersedia.`}
        confirmLabel="Ya, Selesaikan"
        loading={finishing}
        onConfirm={() => finishAttempt(false)}
        onCancel={() => setShowFinishDialog(false)}
      />
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1 },
  p20: { padding: 20 },
  topBar: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 16,
    paddingVertical: 10,
    borderBottomWidth: 1,
    gap: 10,
  },
  topLeft: { flex: 1 },
  saveRow: { flexDirection: 'row', alignItems: 'center', marginTop: 2 },
  timerPill: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 12,
    paddingVertical: 8,
    borderRadius: Radius.pill,
  },
  gridBtn: {
    width: 42,
    height: 42,
    borderRadius: 12,
    alignItems: 'center',
    justifyContent: 'center',
  },
  subStrip: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    paddingHorizontal: 14,
    paddingVertical: 8,
    gap: 8,
    flexWrap: 'wrap',
  },
  subStripLeft: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    flexShrink: 1,
  },
  subStripTools: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  toolChip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    paddingHorizontal: 9,
    paddingVertical: 5,
    borderRadius: Radius.pill,
  },
  toolChipText: { fontWeight: '700' },
  fontBtn: {
    minWidth: 30,
    height: 26,
    borderRadius: Radius.sm,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 6,
  },
  fontBtnText: { fontWeight: '700' },
  progressTrack: { height: 4, width: '100%' },
  progressFill: { height: '100%' },
  examBodyWrap: { flex: 1, position: 'relative' },
  maskedWrap: { opacity: 0.45 },
  maskedBarWide: { height: 18, borderRadius: 8, width: '94%', marginBottom: 12 },
  maskedBarMed: { height: 16, borderRadius: 8, width: '74%', marginBottom: 12 },
  maskedBarShort: { height: 16, borderRadius: 8, width: '48%' },
  content: { padding: 18, paddingBottom: 32 },
  questionCard: { padding: 20, marginBottom: 16 },
  optionList: { gap: 12 },
  optionCard: {
    flexDirection: 'row',
    alignItems: 'center',
    minHeight: TouchTarget.minHeight + 10,
    borderRadius: Radius.lg,
    borderWidth: 1.5,
    padding: 14,
  },
  optionBadge: {
    width: 34,
    height: 34,
    borderRadius: 10,
    alignItems: 'center',
    justifyContent: 'center',
    marginRight: 12,
  },
  optionText: { flex: 1 },
  questionActionsRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    marginTop: 18,
  },
  doubtBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    minHeight: TouchTarget.minHeight,
    borderRadius: Radius.md,
    borderWidth: 1.5,
    paddingHorizontal: 14,
  },
  clearBtn: {
    paddingHorizontal: 16,
  },
  shortcutHint: {
    textAlign: 'center',
    marginTop: 12,
  },
  footer: {
    flexDirection: 'row',
    gap: 12,
    padding: 16,
    borderTopWidth: 1,
  },
  flex1: { flex: 1 },
  ml4: { marginLeft: 4 },
  ml8: { marginLeft: 8 },
  mt6: { marginTop: 6 },
  mt8: { marginTop: 8 },
  mt12: { marginTop: 12 },
  mt14: { marginTop: 14 },
  modalBackdrop: {
    flex: 1,
    justifyContent: 'center',
    padding: 20,
  },
  gridSheet: { maxHeight: '80%', padding: 20 },
  rowBetween: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  legendRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginVertical: 14 },
  gridCells: { flexDirection: 'row', flexWrap: 'wrap', gap: 10, paddingVertical: 6 },
  gridCell: {
    width: 56,
    height: 56,
    borderRadius: 14,
    borderWidth: 2,
    alignItems: 'center',
    justifyContent: 'center',
  },
  lockModalContainer: {
    flex: 1,
    justifyContent: 'center',
    padding: 20,
  },
  lockHeaderRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  lockSafeNotice: {
    flexDirection: 'row',
    alignItems: 'center',
    padding: 10,
    borderRadius: Radius.sm,
    marginTop: 10,
  },
  lockCard: { padding: 22, zIndex: 2 },
});

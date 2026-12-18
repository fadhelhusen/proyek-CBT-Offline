import React, { useCallback, useMemo, useRef, useState } from 'react';
import {
  ActivityIndicator,
  Image,
  KeyboardAvoidingView,
  Modal,
  Platform,
  Pressable,
  RefreshControl,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';
import { useFocusEffect, useLocalSearchParams } from 'expo-router';
import type { Href } from 'expo-router';

import { useAuth } from '@/context/auth-context';
import { examEngineService } from '@/services/examEngineService';
import { validateQuestionInput } from '@/domain/validators';
import {
  buildQuestionCsvTemplate,
  exportQuestionsToCsv,
  parseImportedQuestions,
} from '@/domain/rules/questionCsv';
import { pickCsvTextFile, saveOrShareCsvFile } from '@/utils/questionTemplateShare';
import { pickCompressedQuestionImage } from '@/utils/questionImagePicker';
import { konfirmasiHapus, tampilkanGalat } from '@/lib/dialog';
import { safeGoBack } from '@/lib/back-navigation';
import { formatFriendlyError } from '@/utils/friendlyError';
import { GradientButton } from '@/components/GradientButton';
import { KelasPicker } from '@/components/KelasPicker';
import { normalizeKelas, type ValidKelas } from '@/constants/kelas';
import { guruOwnsMapel, parseGuruMapelList } from '@/constants/mapel';
import { COLORS } from '@/components/DashboardParts';
import { randomUuid } from '@/utils/sha256';
import type { AnswerOption, BankSoalItem, ExamCatalogItem } from '@/types/cbt-exam';

const OPTIONS: readonly AnswerOption[] = ['A', 'B', 'C', 'D'];

interface FormQuestionCard {
  /** ID unik kartu di UI (sama dengan id database jika sudah tersimpan) */
  localKey: string;
  /** ID database jika sudah pernah tersimpan, undefined jika soal baru */
  persistedId?: string;
  examId: string | null;
  mapel: string;
  kelas: ValidKelas;
  questionText: string;
  questionImage?: string | null;
  optA: string;
  optAImage?: string | null;
  optB: string;
  optBImage?: string | null;
  optC: string;
  optCImage?: string | null;
  optD: string;
  optDImage?: string | null;
  correct: AnswerOption;
  dirty: boolean;
  error?: string;
}

function createBlankCard(params: {
  examId: string | null;
  mapel: string;
  kelas: ValidKelas;
}): FormQuestionCard {
  return {
    localKey: `draft-${randomUuid()}`,
    persistedId: undefined,
    examId: params.examId,
    mapel: params.mapel,
    kelas: params.kelas,
    questionText: '',
    questionImage: null,
    optA: '',
    optAImage: null,
    optB: '',
    optBImage: null,
    optC: '',
    optCImage: null,
    optD: '',
    optDImage: null,
    correct: 'A',
    dirty: true,
  };
}

function bankItemToCard(q: BankSoalItem): FormQuestionCard {
  return {
    localKey: q.id,
    persistedId: q.id,
    examId: q.exam_id,
    mapel: q.mapel,
    kelas: normalizeKelas(q.kelas, '7'),
    questionText: q.question_text,
    questionImage: q.question_image ?? null,
    optA: q.option_a,
    optAImage: q.option_a_image ?? null,
    optB: q.option_b,
    optBImage: q.option_b_image ?? null,
    optC: q.option_c,
    optCImage: q.option_c_image ?? null,
    optD: q.option_d,
    optDImage: q.option_d_image ?? null,
    correct: q.correct_option,
    dirty: false,
  };
}

export default function BankSoalPortalScreen() {
  const { user } = useAuth();
  const params = useLocalSearchParams<{ examId?: string }>();
  const isAdmin = user?.role === 'admin';
  const isGuru = user?.role === 'guru';
  const guruMapelList = useMemo(() => parseGuruMapelList(user?.mapel), [user?.mapel]);
  const guruMapel = guruMapelList.join(', ');
  const guruPrimaryMapel = guruMapelList[0] ?? '';
  const guruMissingMapel = isGuru && guruMapelList.length === 0;

  const scrollRef = useRef<React.ComponentRef<typeof ScrollView> | null>(null);

  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [exams, setExams] = useState<ExamCatalogItem[]>([]);
  const [allSavedItems, setAllSavedItems] = useState<BankSoalItem[]>([]);
  const [selectedExamId, setSelectedExamId] = useState<string>(params.examId ?? 'ALL');

  // Pengaturan formulir (Mapel & Kelas berlaku untuk seluruh soal baru di formulir)
  const [formMapel, setFormMapel] = useState<string>(isGuru ? guruPrimaryMapel : 'Matematika');
  const [formKelas, setFormKelas] = useState<ValidKelas>('7');

  // Daftar kartu soal berkelanjutan dalam satu tampilan (gaya Google Formulir)
  const [cards, setCards] = useState<FormQuestionCard[]>([]);
  const [focusedKey, setFocusedKey] = useState<string | null>(null);
  const [search, setSearch] = useState('');
  const [savingAll, setSavingAll] = useState(false);
  const [bannerMsg, setBannerMsg] = useState('');
  const [lastDeleted, setLastDeleted] = useState<BankSoalItem | null>(null);

  // Import Soal Modal state
  const [importOpen, setImportOpen] = useState(false);
  const [importRaw, setImportRaw] = useState('');
  const [importFileName, setImportFileName] = useState('');
  const [importing, setImporting] = useState(false);

  const buildCardsForScope = useCallback(
    (
      examScopeId: string,
      savedList: BankSoalItem[],
      examList: ExamCatalogItem[],
      fallbackMapel: string,
      fallbackKelas: ValidKelas,
    ): { nextCards: FormQuestionCard[]; resolvedMapel: string; resolvedKelas: ValidKelas } => {
      const targetExam =
        examScopeId !== 'ALL' ? examList.find((ex) => ex.id === examScopeId) ?? null : null;
      const resolvedMapel = isGuru
        ? targetExam?.mapel && guruOwnsMapel(guruMapel, targetExam.mapel)
          ? targetExam.mapel
          : guruPrimaryMapel
        : targetExam?.mapel || fallbackMapel || 'Matematika';
      const resolvedKelas = targetExam ? normalizeKelas(targetExam.kelas, '7') : fallbackKelas;

      const scoped = savedList.filter((item) =>
        examScopeId === 'ALL' ? true : item.exam_id === examScopeId,
      );

      if (scoped.length > 0) {
        return {
          nextCards: scoped.map(bankItemToCard),
          resolvedMapel,
          resolvedKelas,
        };
      }

      if (guruMissingMapel) {
        return { nextCards: [], resolvedMapel, resolvedKelas };
      }

      // Langsung sediakan kartu Soal No. 1 siap isi seperti Google Formulir
      const firstCard = createBlankCard({
        examId: targetExam?.id ?? null,
        mapel: resolvedMapel,
        kelas: resolvedKelas,
      });
      return {
        nextCards: [firstCard],
        resolvedMapel,
        resolvedKelas,
      };
    },
    [isGuru, guruMapel, guruPrimaryMapel, guruMissingMapel],
  );

  const loadData = useCallback(
    async (overrideExamId?: string) => {
      if (!user) return;
      setLoading(true);
      try {
        const mapelScope = isGuru ? guruMapel || '__NO_MAPEL__' : undefined;
        const [soalList, examList] = await Promise.all([
          guruMissingMapel
            ? Promise.resolve([] as BankSoalItem[])
            : examEngineService.listBankSoal({
                guruId: isGuru ? user.id : undefined,
                mapel: mapelScope,
              }),
          guruMissingMapel
            ? Promise.resolve([] as ExamCatalogItem[])
            : examEngineService.listExamCatalog({
                guruId: isGuru ? user.id : undefined,
                mapel: mapelScope,
              }),
        ]);

        setAllSavedItems(soalList);
        setExams(examList);

        let scopeId = overrideExamId ?? selectedExamId;
        if (
          !overrideExamId &&
          params.examId &&
          examList.some((ex) => ex.id === params.examId)
        ) {
          scopeId = params.examId;
          setSelectedExamId(params.examId);
        } else if (scopeId === 'ALL' && examList.length === 1) {
          scopeId = examList[0].id;
          setSelectedExamId(examList[0].id);
        }

        const built = buildCardsForScope(scopeId, soalList, examList, formMapel, formKelas);
        setFormMapel(built.resolvedMapel);
        setFormKelas(built.resolvedKelas);
        setCards(built.nextCards);
        setFocusedKey(built.nextCards[0]?.localKey ?? null);
      } catch (e) {
        tampilkanGalat('Gagal memuat portal soal', formatFriendlyError(e));
      } finally {
        setLoading(false);
      }
    },
    [
      user,
      isGuru,
      guruMapel,
      guruMissingMapel,
      params.examId,
      selectedExamId,
      buildCardsForScope,
      formMapel,
      formKelas,
    ],
  );

  useFocusEffect(
    useCallback(() => {
      loadData();
      // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [user, params.examId]),
  );

  const onRefresh = async () => {
    setRefreshing(true);
    await loadData();
    setRefreshing(false);
  };

  const activeExam = useMemo(
    () => (selectedExamId !== 'ALL' ? exams.find((ex) => ex.id === selectedExamId) ?? null : null),
    [exams, selectedExamId],
  );

  const handleSelectExamScope = (nextScopeId: string) => {
    setSelectedExamId(nextScopeId);
    setSearch('');
    const built = buildCardsForScope(nextScopeId, allSavedItems, exams, formMapel, formKelas);
    setFormMapel(built.resolvedMapel);
    setFormKelas(built.resolvedKelas);
    setCards(built.nextCards);
    setFocusedKey(built.nextCards[0]?.localKey ?? null);
  };

  const visibleCards = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return cards;
    return cards.filter(
      (c) =>
        c.questionText.toLowerCase().includes(q) ||
        c.optA.toLowerCase().includes(q) ||
        c.optB.toLowerCase().includes(q) ||
        c.optC.toLowerCase().includes(q) ||
        c.optD.toLowerCase().includes(q),
    );
  }, [cards, search]);

  const dirtyCount = useMemo(() => cards.filter((c) => c.dirty).length, [cards]);

  const parsedImport = useMemo(() => {
    if (!importRaw.trim()) return { items: [], errors: [] };
    return parseImportedQuestions(importRaw);
  }, [importRaw]);

  const currentSubjectLabel = activeExam?.mapel || formMapel || (isGuru ? guruPrimaryMapel : 'Umum');
  const currentKelasLabel: ValidKelas = activeExam
    ? normalizeKelas(activeExam.kelas, '7')
    : formKelas;

  const updateCard = (
    localKey: string,
    patch: Partial<
      Pick<
        FormQuestionCard,
        | 'questionText'
        | 'questionImage'
        | 'optA'
        | 'optAImage'
        | 'optB'
        | 'optBImage'
        | 'optC'
        | 'optCImage'
        | 'optD'
        | 'optDImage'
        | 'correct'
        | 'error'
      >
    >,
  ) => {
    setCards((prev) =>
      prev.map((c) =>
        c.localKey === localKey ? { ...c, ...patch, dirty: true, error: undefined } : c,
      ),
    );
  };

  const handlePickImage = async (
    localKey: string,
    target: 'question' | AnswerOption,
  ) => {
    try {
      const dataUri = await pickCompressedQuestionImage(
        target === 'question' ? 'question' : 'option',
      );
      if (!dataUri) return;
      setFocusedKey(localKey);
      if (target === 'question') updateCard(localKey, { questionImage: dataUri });
      else if (target === 'A') updateCard(localKey, { optAImage: dataUri });
      else if (target === 'B') updateCard(localKey, { optBImage: dataUri });
      else if (target === 'C') updateCard(localKey, { optCImage: dataUri });
      else updateCard(localKey, { optDImage: dataUri });
    } catch (e) {
      tampilkanGalat('Gagal memilih gambar', formatFriendlyError(e));
    }
  };

  const handleAddNextCard = () => {
    if (guruMissingMapel) {
      tampilkanGalat(
        'Mata pelajaran belum diatur',
        'Hubungi Admin sekolah untuk menentukan mata pelajaran pada akunmu terlebih dahulu.',
      );
      return;
    }
    const nextCard = createBlankCard({
      examId: activeExam?.id ?? null,
      mapel: currentSubjectLabel,
      kelas: currentKelasLabel,
    });
    setCards((prev) => [...prev, nextCard]);
    setFocusedKey(nextCard.localKey);
    setSearch('');
    setTimeout(() => {
      scrollRef.current?.scrollToEnd({ animated: true });
    }, 100);
  };

  const handleDuplicateCard = (card: FormQuestionCard, idx: number) => {
    const clone: FormQuestionCard = {
      ...card,
      localKey: `draft-${randomUuid()}`,
      persistedId: undefined,
      questionText: card.questionText ? `${card.questionText}` : '',
      dirty: true,
      error: undefined,
    };
    setCards((prev) => {
      const next = prev.slice();
      next.splice(idx + 1, 0, clone);
      return next;
    });
    setFocusedKey(clone.localKey);
  };

  const handleRemoveCard = (card: FormQuestionCard) => {
    // Jika kartu baru yang belum disimpan ke database, langsung hapus dari daftar
    if (!card.persistedId) {
      setCards((prev) => prev.filter((c) => c.localKey !== card.localKey));
      return;
    }

    const targetId = card.persistedId;
    konfirmasiHapus('Hapus Soal', 'Yakin ingin menghapus soal ini dari daftar?', async () => {
      try {
        const removed = await examEngineService.deleteBankSoal(targetId);
        setLastDeleted(removed);
        setCards((prev) => prev.filter((c) => c.localKey !== card.localKey));
        setAllSavedItems((prev) => prev.filter((item) => item.id !== targetId));
      } catch (e) {
        tampilkanGalat('Gagal menghapus soal', formatFriendlyError(e));
      }
    });
  };

  const handleUndo = async () => {
    if (!lastDeleted) return;
    try {
      await examEngineService.restoreBankSoal(lastDeleted);
      setLastDeleted(null);
      setBannerMsg('Soal berhasil dikembalikan.');
      await loadData(selectedExamId);
    } catch (e) {
      tampilkanGalat('Gagal mengembalikan soal', formatFriendlyError(e));
    }
  };

  const handleSaveAll = async () => {
    if (guruMissingMapel || savingAll) return;

    const resolvedMapel = isGuru
      ? guruOwnsMapel(guruMapel, currentSubjectLabel)
        ? currentSubjectLabel
        : guruPrimaryMapel
      : currentSubjectLabel.trim();

    if (!resolvedMapel) {
      tampilkanGalat('Mata pelajaran kosong', 'Isi nama mata pelajaran di bagian atas formulir dulu ya.');
      return;
    }

    const isCardBlankNew = (c: FormQuestionCard) =>
      !c.persistedId &&
      !c.questionText.trim() &&
      !c.questionImage &&
      !c.optA.trim() &&
      !c.optAImage &&
      !c.optB.trim() &&
      !c.optBImage &&
      !c.optC.trim() &&
      !c.optCImage &&
      !c.optD.trim() &&
      !c.optDImage;

    // Abaikan kartu kosong yang benar-benar belum diisi sama sekali jika ada kartu lain yang terisi
    const nonEmptyCards = cards.filter((c) => !isCardBlankNew(c));

    if (nonEmptyCards.length === 0) {
      tampilkanGalat('Belum ada soal diisi', 'Tulis pertanyaan atau tambahkan gambar beserta 4 pilihan jawaban.');
      return;
    }

    let firstErrorIdx = -1;
    const validated = cards.map((c, idx) => {
      if (isCardBlankNew(c)) return { ...c, error: undefined };

      const err = validateQuestionInput({
        questionText: c.questionText,
        questionImage: c.questionImage,
        optionA: c.optA,
        optionAImage: c.optAImage,
        optionB: c.optB,
        optionBImage: c.optBImage,
        optionC: c.optC,
        optionCImage: c.optCImage,
        optionD: c.optD,
        optionDImage: c.optDImage,
        correctOption: c.correct,
      });
      if (err && firstErrorIdx === -1) firstErrorIdx = idx;
      return { ...c, error: err ?? undefined };
    });

    if (firstErrorIdx !== -1) {
      setCards(validated);
      setFocusedKey(validated[firstErrorIdx].localKey);
      tampilkanGalat(
        `Periksa Soal No. ${firstErrorIdx + 1}`,
        validated[firstErrorIdx].error ?? 'Lengkapi pertanyaan dan keempat pilihan jawaban.',
      );
      return;
    }

    setSavingAll(true);
    setBannerMsg('');
    try {
      let savedCount = 0;
      for (let i = 0; i < nonEmptyCards.length; i++) {
        const c = nonEmptyCards[i];
        // Simpan kartu yang baru atau ada perubahan
        if (!c.dirty && c.persistedId) continue;

        const targetExamId = activeExam?.id ?? c.examId;
        const cardMapel = isGuru
          ? guruOwnsMapel(guruMapel, c.mapel)
            ? c.mapel
            : resolvedMapel
          : activeExam?.mapel || resolvedMapel;

        await examEngineService.saveBankSoal({
          id: c.persistedId,
          exam_id: targetExamId,
          mapel: cardMapel,
          kelas: currentKelasLabel,
          guru_id: user?.id ?? 'guru',
          question_number: i + 1,
          question_text: c.questionText,
          question_image: c.questionImage ?? null,
          option_a: c.optA,
          option_a_image: c.optAImage ?? null,
          option_b: c.optB,
          option_b_image: c.optBImage ?? null,
          option_c: c.optC,
          option_c_image: c.optCImage ?? null,
          option_d: c.optD,
          option_d_image: c.optDImage ?? null,
          correct_option: c.correct,
        });
        savedCount++;
      }

      setBannerMsg(
        savedCount > 0
          ? `${savedCount} soal berhasil disimpan! Soal & pilihan jawaban otomatis diacak di ruang ujian siswa.`
          : 'Semua soal sudah tersimpan.',
      );
      await loadData(selectedExamId);
    } catch (e) {
      tampilkanGalat('Gagal menyimpan soal', formatFriendlyError(e));
    } finally {
      setSavingAll(false);
    }
  };

  const handleDownloadTemplate = async () => {
    try {
      const csv = buildQuestionCsvTemplate(currentSubjectLabel);
      const outcome = await saveOrShareCsvFile({
        csvContent: csv,
        baseName: `template-soal-${currentSubjectLabel}`,
        shareTitle: `Template Soal ${currentSubjectLabel}`,
      });
      setBannerMsg(outcome.message);
    } catch (e) {
      tampilkanGalat('Gagal mengunduh template', formatFriendlyError(e));
    }
  };

  const handleExportCurrent = async () => {
    const exportable = cards.filter((c) => c.questionText.trim().length > 0);
    if (exportable.length === 0) {
      tampilkanGalat('Belum Ada Soal', 'Tambahkan minimal 1 soal dulu sebelum mengekspor.');
      return;
    }
    try {
      const csv = exportQuestionsToCsv(
        exportable.map((c, idx) => ({
          question_number: idx + 1,
          question_text: c.questionText,
          option_a: c.optA,
          option_b: c.optB,
          option_c: c.optC,
          option_d: c.optD,
          correct_option: c.correct,
        })),
      );
      const outcome = await saveOrShareCsvFile({
        csvContent: csv,
        baseName: `bank-soal-${currentSubjectLabel}`,
        shareTitle: `Export Soal ${currentSubjectLabel}`,
      });
      setBannerMsg(outcome.message);
    } catch (e) {
      tampilkanGalat('Gagal mengekspor soal', formatFriendlyError(e));
    }
  };

  const handlePickImportFile = async () => {
    try {
      const picked = await pickCsvTextFile();
      if (!picked) return;
      setImportFileName(picked.fileName);
      setImportRaw(picked.content);
    } catch (e) {
      tampilkanGalat(
        'Gagal membaca file',
        formatFriendlyError(e, 'Pastikan file berformat CSV atau teks.'),
      );
    }
  };

  const handleCommitImport = async () => {
    if (parsedImport.items.length === 0) {
      tampilkanGalat('Belum ada soal valid', 'Periksa kembali isi data atau gunakan template resmi.');
      return;
    }
    const targetExam = activeExam ?? exams[0] ?? null;
    const lockedMapel = isGuru
      ? targetExam?.mapel && guruOwnsMapel(guruMapel, targetExam.mapel)
        ? targetExam.mapel
        : guruPrimaryMapel
      : targetExam?.mapel || currentSubjectLabel || 'Umum';
    const targetKelas = normalizeKelas(targetExam?.kelas, currentKelasLabel);

    setImporting(true);
    try {
      const saved = await examEngineService.saveBankSoalBulk(
        parsedImport.items.map((item) => ({
          exam_id: targetExam?.id ?? null,
          mapel: lockedMapel,
          kelas: targetKelas,
          guru_id: user?.id ?? 'guru',
          question_text: item.question_text,
          option_a: item.option_a,
          option_b: item.option_b,
          option_c: item.option_c,
          option_d: item.option_d,
          correct_option: item.correct_option,
        })),
        cards.filter((c) => Boolean(c.persistedId)).length + 1,
      );
      setImportOpen(false);
      setImportRaw('');
      setImportFileName('');
      setBannerMsg(`${saved.length} soal beserta kunci jawabannya berhasil diimport!`);
      await loadData(targetExam?.id ?? selectedExamId);
    } catch (e) {
      tampilkanGalat('Gagal mengimport soal', formatFriendlyError(e));
    } finally {
      setImporting(false);
    }
  };

  return (
    <SafeAreaView style={styles.safe} edges={['top']}>
      <KeyboardAvoidingView
        style={{ flex: 1 }}
        behavior={Platform.OS === 'ios' ? 'padding' : undefined}
      >
        <ScrollView
          ref={scrollRef}
          contentContainerStyle={styles.scroll}
          showsVerticalScrollIndicator={false}
          keyboardShouldPersistTaps="handled"
          refreshControl={
            <RefreshControl refreshing={refreshing} onRefresh={onRefresh} colors={[COLORS.primary]} />
          }
        >
          {/* Top Bar */}
          <View style={styles.topRow}>
            <Pressable
              onPress={() =>
                safeGoBack(
                  (isAdmin ? '/dashboard-admin' : '/dashboard-guru') as Href,
                  '/bank-soal',
                )
              }
              style={styles.backBtn}
              hitSlop={10}
            >
              <Ionicons name="arrow-back" size={20} color={COLORS.text} />
              <Text style={styles.backText}>Kembali</Text>
            </Pressable>

            <View style={{ flexDirection: 'row', gap: 6 }}>
              {!guruMissingMapel ? (
                <>
                  <Pressable onPress={() => setImportOpen(true)} style={styles.topToolBtn}>
                    <Ionicons name="cloud-upload-outline" size={14} color={COLORS.primary} />
                    <Text style={styles.topToolText}>Import</Text>
                  </Pressable>
                  <Pressable onPress={handleDownloadTemplate} style={styles.topToolBtn}>
                    <Ionicons name="download-outline" size={14} color={COLORS.green} />
                    <Text style={[styles.topToolText, { color: COLORS.green }]}>Template</Text>
                  </Pressable>
                  {cards.some((c) => c.questionText.trim().length > 0) ? (
                    <Pressable onPress={handleExportCurrent} style={styles.topToolIconBtn}>
                      <Ionicons name="share-outline" size={15} color={COLORS.primary} />
                    </Pressable>
                  ) : null}
                </>
              ) : null}
            </View>
          </View>

          {/* Header Formulir Gaya Google Forms */}
          <View style={styles.formHeaderCard}>
            <View style={styles.formHeaderAccent} />
            <View style={styles.formHeaderBody}>
              <View style={styles.scopeRow}>
                <View style={[styles.scopeBadge, isAdmin ? styles.scopeAdmin : styles.scopeGuru]}>
                  <Ionicons
                    name={isAdmin ? 'shield-checkmark' : 'lock-closed'}
                    size={12}
                    color={isAdmin ? '#1D4ED8' : '#047857'}
                  />
                  <Text
                    style={[
                      styles.scopeBadgeText,
                      { color: isAdmin ? '#1D4ED8' : '#047857' },
                    ]}
                  >
                    {isAdmin
                      ? 'Admin • Semua Mapel'
                      : `Guru • ${guruMapel || 'Mapel Belum Diatur'}`}
                  </Text>
                </View>
                <View style={styles.shufflePill}>
                  <Ionicons name="shuffle" size={12} color="#6D28D9" />
                  <Text style={styles.shufflePillText}>Soal & Opsi Acak</Text>
                </View>
              </View>

              <Text style={styles.formTitle}>Portal Input Soal</Text>
              <Text style={styles.formDesc}>
                Tulis beberapa soal sekaligus dalam satu formulir. Ketuk lingkaran A/B/C/D untuk menentukan kunci jawaban, lalu ketuk tombol di bawah untuk menambah nomor selanjutnya.
              </Text>

              {/* Pilih Target Ujian */}
              {exams.length > 0 ? (
                <View style={{ marginTop: 12 }}>
                  <Text style={styles.miniLabel}>Target Ujian</Text>
                  <ScrollView
                    horizontal
                    showsHorizontalScrollIndicator={false}
                    contentContainerStyle={styles.examChipsRow}
                  >
                    <Pressable
                      onPress={() => handleSelectExamScope('ALL')}
                      style={[styles.filterChip, selectedExamId === 'ALL' && styles.filterChipOn]}
                    >
                      <Text
                        style={[
                          styles.filterChipText,
                          selectedExamId === 'ALL' && styles.filterChipTextOn,
                        ]}
                      >
                        Semua ({allSavedItems.length})
                      </Text>
                    </Pressable>
                    {exams.map((ex) => {
                      const active = selectedExamId === ex.id;
                      const count = allSavedItems.filter((q) => q.exam_id === ex.id).length;
                      return (
                        <Pressable
                          key={ex.id}
                          onPress={() => handleSelectExamScope(ex.id)}
                          style={[styles.filterChip, active && styles.filterChipOn]}
                        >
                          <Text
                            style={[styles.filterChipText, active && styles.filterChipTextOn]}
                            numberOfLines={1}
                          >
                            {ex.judul} • Kls {ex.kelas} ({count})
                          </Text>
                        </Pressable>
                      );
                    })}
                  </ScrollView>
                </View>
              ) : null}

              {/* Mapel & Kelas Formulir (diatur sekali di atas untuk seluruh soal) */}
              {!guruMissingMapel ? (
                <View style={styles.formMetaSection}>
                  {activeExam ? (
                    <View style={styles.examLockedInfo}>
                      <Ionicons name="document-text-outline" size={14} color={COLORS.primary} />
                      <Text style={styles.examLockedText}>
                        {activeExam.mapel} • Kelas {normalizeKelas(activeExam.kelas, '7')}
                      </Text>
                    </View>
                  ) : (
                    <>
                      <View style={{ marginBottom: 10 }}>
                        <Text style={styles.miniLabel}>Mata Pelajaran</Text>
                        {isGuru ? (
                          guruMapelList.length > 1 ? (
                            <View style={{ flexDirection: 'row', gap: 8 }}>
                              {guruMapelList.map((m) => {
                                const active = formMapel.toLowerCase() === m.toLowerCase();
                                return (
                                  <Pressable
                                    key={m}
                                    onPress={() => setFormMapel(m)}
                                    style={[
                                      styles.mapelChoice,
                                      active && styles.mapelChoiceActive,
                                    ]}
                                  >
                                    <Text
                                      style={[
                                        styles.mapelChoiceText,
                                        active && styles.mapelChoiceTextActive,
                                      ]}
                                      numberOfLines={1}
                                    >
                                      {m}
                                    </Text>
                                  </Pressable>
                                );
                              })}
                            </View>
                          ) : (
                            <View style={styles.lockedField}>
                              <Ionicons name="lock-closed" size={13} color={COLORS.primary} />
                              <Text style={styles.lockedFieldText}>{guruPrimaryMapel}</Text>
                            </View>
                          )
                        ) : (
                          <TextInput
                            value={formMapel}
                            onChangeText={setFormMapel}
                            placeholder="Contoh: Matematika"
                            placeholderTextColor="#94A3B8"
                            style={styles.metaInput}
                          />
                        )}
                      </View>
                      <KelasPicker
                        label="Kelas"
                        compact
                        value={formKelas}
                        onChange={(v) => setFormKelas(v)}
                      />
                    </>
                  )}
                </View>
              ) : null}
            </View>
          </View>

          {guruMissingMapel ? (
            <View style={styles.warnCard}>
              <Ionicons name="alert-circle" size={20} color="#B45309" />
              <Text style={styles.warnText}>
                Akun gurumu belum memiliki mata pelajaran yang ditentukan. Minta Admin sekolah mengatur mata pelajaran di menu Kelola Akun agar kamu bisa membuat soal.
              </Text>
            </View>
          ) : null}

          {/* Pencarian cepat bila soal sudah banyak */}
          {cards.length >= 4 ? (
            <View style={styles.searchBox}>
              <Ionicons name="search-outline" size={16} color={COLORS.muted} />
              <TextInput
                value={search}
                onChangeText={setSearch}
                placeholder="Cari nomor atau teks pertanyaan..."
                placeholderTextColor="#94A3B8"
                style={styles.searchInput}
              />
              {!!search && (
                <Pressable onPress={() => setSearch('')} hitSlop={8}>
                  <Ionicons name="close-circle" size={16} color="#94A3B8" />
                </Pressable>
              )}
            </View>
          ) : null}

          {bannerMsg ? (
            <View style={styles.bannerBox}>
              <Ionicons name="checkmark-circle" size={16} color={COLORS.green} />
              <Text style={styles.bannerText}>{bannerMsg}</Text>
              <Pressable onPress={() => setBannerMsg('')} hitSlop={8}>
                <Ionicons name="close" size={16} color={COLORS.green} />
              </Pressable>
            </View>
          ) : null}

          {lastDeleted ? (
            <View style={styles.undoBar}>
              <Text style={styles.undoText}>1 soal dihapus.</Text>
              <Pressable onPress={handleUndo}>
                <Text style={styles.undoBtn}>Batalkan</Text>
              </Pressable>
            </View>
          ) : null}

          {/* Daftar Kartu Soal Berkelanjutan (Langsung Isi Nomor 1, 2, 3, ...) */}
          {loading ? (
            <ActivityIndicator size="large" color={COLORS.primary} style={{ marginTop: 32 }} />
          ) : !guruMissingMapel ? (
            <>
              {visibleCards.map((card) => {
                const realIdx = cards.findIndex((c) => c.localKey === card.localKey);
                const nomor = realIdx + 1;
                const isFocused = focusedKey === card.localKey;

                return (
                  <Pressable
                    key={card.localKey}
                    onPress={() => setFocusedKey(card.localKey)}
                    style={[
                      styles.qFormCard,
                      isFocused && styles.qFormCardActive,
                      card.error ? styles.qFormCardErr : null,
                    ]}
                  >
                    <View
                      style={[
                        styles.qAccentBar,
                        isFocused && { backgroundColor: COLORS.primary },
                        card.error ? { backgroundColor: COLORS.red } : null,
                      ]}
                    />
                    <View style={styles.qFormBody}>
                      {/* Header Kartu Nomor Soal */}
                      <View style={styles.qCardTop}>
                        <View style={styles.numPill}>
                          <Text style={styles.numPillText}>Soal No. {nomor}</Text>
                        </View>
                        <View
                          style={[
                            styles.statePill,
                            card.dirty ? styles.statePillDraft : styles.statePillSaved,
                          ]}
                        >
                          <Text
                            style={[
                              styles.statePillText,
                              { color: card.dirty ? '#B45309' : '#15803D' },
                            ]}
                          >
                            {card.dirty ? 'Belum disimpan' : 'Tersimpan'}
                          </Text>
                        </View>

                        <View style={styles.cardTopIcons}>
                          <Pressable
                            onPress={() => handleDuplicateCard(card, realIdx)}
                            hitSlop={8}
                            style={styles.iconMiniBtn}
                            accessibilityLabel={`Duplikat soal nomor ${nomor}`}
                          >
                            <Ionicons name="copy-outline" size={16} color="#475569" />
                          </Pressable>
                          <Pressable
                            onPress={() => handleRemoveCard(card)}
                            hitSlop={8}
                            style={styles.iconMiniBtn}
                            accessibilityLabel={`Hapus soal nomor ${nomor}`}
                          >
                            <Ionicons name="trash-outline" size={16} color={COLORS.red} />
                          </Pressable>
                        </View>
                      </View>

                      {/* Input Pertanyaan + Tombol Tambah Gambar Soal */}
                      <View style={styles.questionInputWrap}>
                        <TextInput
                          value={card.questionText}
                          onFocus={() => setFocusedKey(card.localKey)}
                          onChangeText={(v) => updateCard(card.localKey, { questionText: v })}
                          placeholder={`Tulis pertanyaan nomor ${nomor} (atau tambahkan gambar)...`}
                          placeholderTextColor="#94A3B8"
                          multiline
                          style={styles.questionInput}
                        />
                        <Pressable
                          onPress={() => handlePickImage(card.localKey, 'question')}
                          style={styles.addImgPill}
                          hitSlop={6}
                        >
                          <Ionicons name="image-outline" size={14} color={COLORS.primary} />
                          <Text style={styles.addImgPillText}>
                            {card.questionImage ? 'Ganti Gambar Soal' : 'Tambah Gambar Soal'}
                          </Text>
                        </Pressable>
                      </View>

                      {card.questionImage ? (
                        <View style={styles.imgPreviewWrap}>
                          <Image
                            source={{ uri: card.questionImage }}
                            style={styles.questionImgPreview}
                            resizeMode="contain"
                          />
                          <Pressable
                            onPress={() => updateCard(card.localKey, { questionImage: null })}
                            style={styles.removeImgBtn}
                            hitSlop={6}
                          >
                            <Ionicons name="close" size={14} color="#FFFFFF" />
                          </Pressable>
                        </View>
                      ) : null}

                      {/* 4 Pilihan Jawaban dengan Radio Kunci Jawaban + Dukungan Gambar Opsi */}
                      <View style={{ gap: 7 }}>
                        {OPTIONS.map((opt) => {
                          const isKey = card.correct === opt;
                          const val =
                            opt === 'A'
                              ? card.optA
                              : opt === 'B'
                                ? card.optB
                                : opt === 'C'
                                  ? card.optC
                                  : card.optD;
                          const imgUri =
                            opt === 'A'
                              ? card.optAImage
                              : opt === 'B'
                                ? card.optBImage
                                : opt === 'C'
                                  ? card.optCImage
                                  : card.optDImage;
                          const handleOptChange = (text: string) => {
                            if (opt === 'A') updateCard(card.localKey, { optA: text });
                            else if (opt === 'B') updateCard(card.localKey, { optB: text });
                            else if (opt === 'C') updateCard(card.localKey, { optC: text });
                            else updateCard(card.localKey, { optD: text });
                          };
                          const handleClearOptImg = () => {
                            if (opt === 'A') updateCard(card.localKey, { optAImage: null });
                            else if (opt === 'B') updateCard(card.localKey, { optBImage: null });
                            else if (opt === 'C') updateCard(card.localKey, { optCImage: null });
                            else updateCard(card.localKey, { optDImage: null });
                          };

                          return (
                            <View
                              key={opt}
                              style={[
                                styles.optionBox,
                                isKey && styles.optionRowKey,
                              ]}
                            >
                              <View style={styles.optionRowInner}>
                                <Pressable
                                  onPress={() => {
                                    setFocusedKey(card.localKey);
                                    updateCard(card.localKey, { correct: opt });
                                  }}
                                  style={[styles.radioBtn, isKey && styles.radioBtnActive]}
                                  hitSlop={6}
                                  accessibilityLabel={`Jadikan opsi ${opt} kunci jawaban soal ${nomor}`}
                                >
                                  {isKey ? (
                                    <Ionicons name="checkmark" size={14} color="#FFFFFF" />
                                  ) : (
                                    <Text style={styles.radioLetter}>{opt}</Text>
                                  )}
                                </Pressable>
                                <TextInput
                                  value={val}
                                  onFocus={() => setFocusedKey(card.localKey)}
                                  onChangeText={handleOptChange}
                                  placeholder={`Pilihan ${opt} (teks atau gambar)`}
                                  placeholderTextColor="#94A3B8"
                                  style={styles.optionInput}
                                />
                                {isKey ? (
                                  <View style={styles.kunciPill}>
                                    <Text style={styles.kunciPillText}>Kunci</Text>
                                  </View>
                                ) : null}
                                <Pressable
                                  onPress={() => handlePickImage(card.localKey, opt)}
                                  style={styles.optImgBtn}
                                  hitSlop={6}
                                  accessibilityLabel={`Tambah gambar pilihan ${opt}`}
                                >
                                  <Ionicons
                                    name={imgUri ? 'image' : 'image-outline'}
                                    size={16}
                                    color={imgUri ? COLORS.primary : '#64748B'}
                                  />
                                </Pressable>
                              </View>

                              {imgUri ? (
                                <View style={styles.optImgPreviewWrap}>
                                  <Image
                                    source={{ uri: imgUri }}
                                    style={styles.optImgPreview}
                                    resizeMode="contain"
                                  />
                                  <Pressable
                                    onPress={handleClearOptImg}
                                    style={styles.removeImgBtn}
                                    hitSlop={6}
                                  >
                                    <Ionicons name="close" size={13} color="#FFFFFF" />
                                  </Pressable>
                                </View>
                              ) : null}
                            </View>
                          );
                        })}
                      </View>

                      {card.error ? (
                        <Text style={styles.cardErrText}>{card.error}</Text>
                      ) : null}
                    </View>
                  </Pressable>
                );
              })}

              {/* Tombol Tambah ke Nomor Selanjutnya tepat di bawah soal terakhir */}
              <Pressable onPress={handleAddNextCard} style={styles.addNextCardBtn}>
                <View style={styles.addNextIcon}>
                  <Ionicons name="add" size={20} color="#FFFFFF" />
                </View>
                <View style={{ flex: 1 }}>
                  <Text style={styles.addNextTitle}>
                    Tambah Soal Nomor {cards.length + 1}
                  </Text>
                  <Text style={styles.addNextSub}>
                    Ketuk untuk langsung lanjut menulis soal berikutnya di bawah ini
                  </Text>
                </View>
                <Ionicons name="arrow-down-circle-outline" size={22} color={COLORS.primary} />
              </Pressable>
            </>
          ) : null}
        </ScrollView>

        {/* Sticky Footer Simpan Semua Soal */}
        {!guruMissingMapel && !loading ? (
          <View style={styles.stickyFooter}>
            <View style={{ flex: 1 }}>
              <Text style={styles.footerCount}>Total {cards.length} soal</Text>
              <Text style={styles.footerSub}>
                {dirtyCount > 0
                  ? `${dirtyCount} soal belum disimpan`
                  : 'Semua soal sudah tersimpan'}
              </Text>
            </View>
            <Pressable
              onPress={handleSaveAll}
              disabled={savingAll}
              style={[
                styles.saveAllBtn,
                savingAll && { opacity: 0.6 },
              ]}
            >
              <Ionicons name="checkmark-done" size={17} color="#FFFFFF" />
              <Text style={styles.saveAllBtnText}>
                {savingAll
                  ? 'Menyimpan...'
                  : dirtyCount > 0
                    ? `Simpan (${dirtyCount})`
                    : 'Simpan Semua'}
              </Text>
            </Pressable>
          </View>
        ) : null}
      </KeyboardAvoidingView>

      {/* Modal Import Soal + Template */}
      <Modal
        visible={importOpen}
        transparent
        animationType="slide"
        onRequestClose={() => setImportOpen(false)}
      >
        <KeyboardAvoidingView
          style={styles.modalBackdrop}
          behavior={Platform.OS === 'ios' ? 'padding' : undefined}
        >
          <View style={styles.modalCard}>
            <ScrollView showsVerticalScrollIndicator={false} keyboardShouldPersistTaps="handled">
              <View style={styles.modalHeader}>
                <View style={{ flex: 1 }}>
                  <Text style={styles.modalTitle}>Import Soal Massal</Text>
                  <Text style={styles.modalSub}>
                    Target:{' '}
                    {activeExam
                      ? `${activeExam.judul} (${activeExam.mapel})`
                      : `${currentSubjectLabel} • Kelas ${currentKelasLabel}`}
                  </Text>
                </View>
                <Pressable onPress={() => setImportOpen(false)} hitSlop={10}>
                  <Ionicons name="close" size={22} color="#64748B" />
                </Pressable>
              </View>

              <View style={styles.guideBox}>
                <Text style={styles.guideTitle}>Format Kolom (Excel / Google Sheets / CSV):</Text>
                <Text style={styles.guideText}>
                  No, Pertanyaan, Opsi A, Opsi B, Opsi C, Opsi D, Kunci Jawaban (A/B/C/D)
                </Text>
              </View>

              <View style={styles.importBtnsRow}>
                <Pressable onPress={handlePickImportFile} style={styles.pickFileBtn}>
                  <Ionicons name="document-attach-outline" size={17} color="#FFFFFF" />
                  <Text style={styles.pickFileBtnText}>Pilih File CSV</Text>
                </Pressable>
                <Pressable onPress={handleDownloadTemplate} style={styles.templateSmallBtn}>
                  <Ionicons name="download-outline" size={16} color={COLORS.primary} />
                  <Text style={styles.templateSmallBtnText}>Unduh Template</Text>
                </Pressable>
              </View>

              {importFileName ? (
                <Text style={styles.filePickedText}>File dipilih: {importFileName}</Text>
              ) : null}

              <Text style={styles.miniLabel}>
                Atau tempel langsung baris tabel dari Excel / Google Sheets / CSV:
              </Text>
              <TextInput
                value={importRaw}
                onChangeText={setImportRaw}
                placeholder={
                  '1,Ibu kota Indonesia adalah...,Bandung,Jakarta,Surabaya,Medan,B\n2,Hasil 5 x 6 adalah...,25,30,35,40,B'
                }
                placeholderTextColor="#94A3B8"
                multiline
                textAlignVertical="top"
                style={styles.importTextArea}
              />

              {importRaw.trim().length > 0 ? (
                <View style={styles.previewBox}>
                  <View style={styles.previewHeadRow}>
                    <Text style={styles.previewCountOk}>
                      Siap diimport: {parsedImport.items.length} soal
                    </Text>
                    {parsedImport.errors.length > 0 ? (
                      <Text style={styles.previewCountErr}>
                        {parsedImport.errors.length} baris perlu diperbaiki
                      </Text>
                    ) : null}
                  </View>

                  {parsedImport.errors.slice(0, 4).map((e, i) => (
                    <Text key={`${e.line}-${i}`} style={styles.previewErrLine}>
                      • Baris {e.line}: {e.message}
                    </Text>
                  ))}

                  {parsedImport.items.slice(0, 4).map((item, idx) => (
                    <View key={idx} style={styles.previewItem}>
                      <Text style={styles.previewItemQ} numberOfLines={2}>
                        {idx + 1}. {item.question_text}
                      </Text>
                      <View style={styles.kunciPill}>
                        <Text style={styles.kunciPillText}>Kunci {item.correct_option}</Text>
                      </View>
                    </View>
                  ))}
                  {parsedImport.items.length > 4 ? (
                    <Text style={styles.previewMore}>
                      + {parsedImport.items.length - 4} soal lainnya siap disimpan
                    </Text>
                  ) : null}
                </View>
              ) : null}

              <View
                style={{
                  marginTop: 14,
                  gap: 8,
                  opacity: importing || parsedImport.items.length === 0 ? 0.55 : 1,
                }}
              >
                <GradientButton
                  text={
                    importing
                      ? 'Mengimport Soal...'
                      : parsedImport.items.length > 0
                        ? `Import ${parsedImport.items.length} Soal Sekarang`
                        : 'Import Soal'
                  }
                  onPress={() => {
                    if (importing || parsedImport.items.length === 0) return;
                    handleCommitImport();
                  }}
                />
              </View>
            </ScrollView>
          </View>
        </KeyboardAvoidingView>
      </Modal>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1, backgroundColor: '#F3F6FB' },
  scroll: { padding: 16, paddingBottom: 32 },
  topRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: 10,
  },
  backBtn: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  backText: { fontSize: 14, fontWeight: '700', color: COLORS.text },
  topToolBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    backgroundColor: '#FFFFFF',
    borderWidth: 1,
    borderColor: '#E2E8F0',
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: 10,
  },
  topToolText: { fontSize: 11, fontWeight: '700', color: COLORS.primary },
  topToolIconBtn: {
    width: 30,
    height: 30,
    borderRadius: 10,
    backgroundColor: '#FFFFFF',
    borderWidth: 1,
    borderColor: '#E2E8F0',
    alignItems: 'center',
    justifyContent: 'center',
  },

  /* Header Google Forms */
  formHeaderCard: {
    backgroundColor: '#FFFFFF',
    borderRadius: 18,
    overflow: 'hidden',
    borderWidth: 1,
    borderColor: '#E2E8F0',
    marginBottom: 12,
  },
  formHeaderAccent: { height: 7, backgroundColor: COLORS.primary },
  formHeaderBody: { padding: 15 },
  scopeRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
    marginBottom: 8,
    flexWrap: 'wrap',
  },
  scopeBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    paddingHorizontal: 9,
    paddingVertical: 4,
    borderRadius: 999,
  },
  scopeAdmin: { backgroundColor: '#DBEAFE' },
  scopeGuru: { backgroundColor: '#D1FAE5' },
  scopeBadgeText: { fontSize: 11, fontWeight: '700' },
  shufflePill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    backgroundColor: '#F3E8FF',
    paddingHorizontal: 9,
    paddingVertical: 4,
    borderRadius: 999,
  },
  shufflePillText: { fontSize: 10, fontWeight: '800', color: '#6D28D9' },
  formTitle: { fontSize: 20, fontWeight: '800', color: COLORS.text },
  formDesc: { fontSize: 12, color: COLORS.muted, marginTop: 4, lineHeight: 17 },
  miniLabel: { fontSize: 11, fontWeight: '700', color: '#475569', marginBottom: 4 },
  examChipsRow: { gap: 7, paddingTop: 2 },
  filterChip: {
    paddingHorizontal: 11,
    paddingVertical: 6,
    borderRadius: 999,
    backgroundColor: '#F1F5F9',
    borderWidth: 1,
    borderColor: '#E2E8F0',
    maxWidth: 220,
  },
  filterChipOn: { backgroundColor: COLORS.primary, borderColor: COLORS.primary },
  filterChipText: { fontSize: 11, fontWeight: '600', color: '#475569' },
  filterChipTextOn: { color: '#FFFFFF', fontWeight: '700' },
  formMetaSection: {
    marginTop: 12,
    paddingTop: 12,
    borderTopWidth: 1,
    borderTopColor: '#F1F5F9',
  },
  examLockedInfo: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    backgroundColor: '#EFF6FF',
    borderRadius: 10,
    paddingHorizontal: 10,
    paddingVertical: 8,
  },
  examLockedText: { fontSize: 12, fontWeight: '700', color: '#1D4ED8' },
  mapelChoice: {
    flex: 1,
    paddingVertical: 8,
    paddingHorizontal: 10,
    borderRadius: 10,
    backgroundColor: '#F1F5F9',
    borderWidth: 1,
    borderColor: '#E2E8F0',
    alignItems: 'center',
  },
  mapelChoiceActive: { backgroundColor: '#EFF6FF', borderColor: COLORS.primary },
  mapelChoiceText: { fontSize: 12, fontWeight: '600', color: '#475569' },
  mapelChoiceTextActive: { color: COLORS.primary, fontWeight: '700' },
  lockedField: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    backgroundColor: '#EFF6FF',
    borderWidth: 1,
    borderColor: '#BFDBFE',
    borderRadius: 10,
    paddingHorizontal: 10,
    height: 38,
  },
  lockedFieldText: { fontSize: 13, fontWeight: '700', color: COLORS.primary },
  metaInput: {
    backgroundColor: '#F8FAFC',
    borderWidth: 1,
    borderColor: '#E2E8F0',
    borderRadius: 10,
    paddingHorizontal: 10,
    height: 38,
    fontSize: 13,
    color: COLORS.text,
  },

  warnCard: {
    flexDirection: 'row',
    gap: 10,
    backgroundColor: '#FEF3C7',
    borderWidth: 1,
    borderColor: '#FDE68A',
    borderRadius: 14,
    padding: 12,
    marginBottom: 12,
  },
  warnText: { flex: 1, fontSize: 12, color: '#92400E', lineHeight: 17, fontWeight: '600' },

  searchBox: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    backgroundColor: '#FFFFFF',
    borderRadius: 12,
    paddingHorizontal: 12,
    height: 38,
    borderWidth: 1,
    borderColor: '#E2E8F0',
    marginBottom: 10,
  },
  searchInput: { flex: 1, fontSize: 13, color: COLORS.text, paddingVertical: 0 },

  bannerBox: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    backgroundColor: '#E8FBEF',
    borderRadius: 12,
    paddingHorizontal: 12,
    paddingVertical: 9,
    marginBottom: 10,
  },
  bannerText: { flex: 1, fontSize: 12, fontWeight: '700', color: '#15803D' },

  undoBar: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    backgroundColor: '#0F172A',
    borderRadius: 12,
    paddingHorizontal: 14,
    paddingVertical: 10,
    marginBottom: 10,
  },
  undoText: { color: '#FFFFFF', fontSize: 12, fontWeight: '600' },
  undoBtn: { color: '#60A5FA', fontSize: 12, fontWeight: '800' },

  /* Kartu Soal Berkelanjutan (Gaya Google Forms) */
  qFormCard: {
    flexDirection: 'row',
    backgroundColor: '#FFFFFF',
    borderRadius: 16,
    overflow: 'hidden',
    borderWidth: 1,
    borderColor: '#E2E8F0',
    marginBottom: 12,
  },
  qFormCardActive: {
    borderColor: '#93C5FD',
    shadowColor: '#1E40AF',
    shadowOpacity: 0.08,
    shadowRadius: 10,
    shadowOffset: { width: 0, height: 3 },
    elevation: 2,
  },
  qFormCardErr: { borderColor: '#FCA5A5' },
  qAccentBar: { width: 4, backgroundColor: '#CBD5E1' },
  qFormBody: { flex: 1, padding: 13 },
  qCardTop: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 7,
    marginBottom: 9,
  },
  numPill: {
    backgroundColor: '#EFF6FF',
    paddingHorizontal: 9,
    paddingVertical: 4,
    borderRadius: 8,
  },
  numPillText: { fontSize: 12, fontWeight: '800', color: COLORS.primary },
  statePill: { paddingHorizontal: 7, paddingVertical: 3, borderRadius: 7 },
  statePillDraft: { backgroundColor: '#FEF3C7' },
  statePillSaved: { backgroundColor: '#DCFCE7' },
  statePillText: { fontSize: 10, fontWeight: '700' },
  cardTopIcons: { flexDirection: 'row', alignItems: 'center', gap: 6, marginLeft: 'auto' },
  iconMiniBtn: {
    width: 30,
    height: 30,
    borderRadius: 8,
    backgroundColor: '#F8FAFC',
    alignItems: 'center',
    justifyContent: 'center',
  },
  questionInputWrap: { marginBottom: 8 },
  questionInput: {
    backgroundColor: '#F8FAFC',
    borderBottomWidth: 1.5,
    borderBottomColor: '#CBD5E1',
    borderTopLeftRadius: 10,
    borderTopRightRadius: 10,
    paddingHorizontal: 11,
    paddingVertical: 9,
    minHeight: 54,
    fontSize: 13,
    fontWeight: '600',
    color: COLORS.text,
    textAlignVertical: 'top',
  },
  addImgPill: {
    flexDirection: 'row',
    alignItems: 'center',
    alignSelf: 'flex-start',
    gap: 5,
    marginTop: 7,
    backgroundColor: '#EFF6FF',
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: 8,
  },
  addImgPillText: { fontSize: 11, fontWeight: '700', color: COLORS.primary },
  imgPreviewWrap: {
    position: 'relative',
    backgroundColor: '#F8FAFC',
    borderWidth: 1,
    borderColor: '#E2E8F0',
    borderRadius: 12,
    padding: 6,
    marginBottom: 10,
  },
  questionImgPreview: { width: '100%', height: 150, borderRadius: 8 },
  removeImgBtn: {
    position: 'absolute',
    top: 8,
    right: 8,
    width: 24,
    height: 24,
    borderRadius: 12,
    backgroundColor: 'rgba(15, 23, 42, 0.72)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  optionBox: {
    backgroundColor: '#F8FAFC',
    borderWidth: 1,
    borderColor: '#E2E8F0',
    borderRadius: 11,
    paddingHorizontal: 9,
    paddingVertical: 6,
  },
  optionRowInner: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  optImgBtn: {
    width: 30,
    height: 30,
    borderRadius: 8,
    backgroundColor: '#FFFFFF',
    borderWidth: 1,
    borderColor: '#E2E8F0',
    alignItems: 'center',
    justifyContent: 'center',
  },
  optImgPreviewWrap: {
    position: 'relative',
    marginTop: 7,
    marginLeft: 34,
    backgroundColor: '#FFFFFF',
    borderRadius: 10,
    borderWidth: 1,
    borderColor: '#E2E8F0',
    padding: 4,
  },
  optImgPreview: { width: '100%', height: 92, borderRadius: 7 },
  optionRowKey: { backgroundColor: '#F0FDF4', borderColor: '#86EFAC' },
  radioBtn: {
    width: 26,
    height: 26,
    borderRadius: 13,
    borderWidth: 1.5,
    borderColor: '#94A3B8',
    backgroundColor: '#FFFFFF',
    alignItems: 'center',
    justifyContent: 'center',
  },
  radioBtnActive: { backgroundColor: COLORS.green, borderColor: COLORS.green },
  radioLetter: { fontSize: 11, fontWeight: '800', color: '#475569' },
  optionInput: { flex: 1, fontSize: 13, color: COLORS.text, paddingVertical: 3 },
  kunciPill: {
    backgroundColor: '#DCFCE7',
    paddingHorizontal: 7,
    paddingVertical: 3,
    borderRadius: 6,
  },
  kunciPillText: { fontSize: 10, fontWeight: '800', color: '#15803D' },
  cardErrText: { fontSize: 11, fontWeight: '700', color: COLORS.red, marginTop: 8 },

  /* Tombol Tambah ke Nomor Selanjutnya di Bawah */
  addNextCardBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    backgroundColor: '#EFF6FF',
    borderWidth: 1.5,
    borderStyle: 'dashed',
    borderColor: '#60A5FA',
    borderRadius: 16,
    padding: 14,
    marginTop: 2,
    marginBottom: 10,
  },
  addNextIcon: {
    width: 34,
    height: 34,
    borderRadius: 17,
    backgroundColor: COLORS.primary,
    alignItems: 'center',
    justifyContent: 'center',
  },
  addNextTitle: { fontSize: 14, fontWeight: '800', color: '#1D4ED8' },
  addNextSub: { fontSize: 11, color: '#3B82F6', marginTop: 2 },

  /* Sticky Footer Simpan Semua */
  stickyFooter: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    backgroundColor: '#FFFFFF',
    borderTopWidth: 1,
    borderTopColor: '#E2E8F0',
    paddingHorizontal: 16,
    paddingVertical: 12,
  },
  footerCount: { fontSize: 13, fontWeight: '800', color: COLORS.text },
  footerSub: { fontSize: 11, color: COLORS.muted, marginTop: 1 },
  saveAllBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    backgroundColor: COLORS.primary,
    paddingHorizontal: 18,
    paddingVertical: 11,
    borderRadius: 12,
  },
  saveAllBtnText: { fontSize: 13, fontWeight: '800', color: '#FFFFFF' },

  /* Import Modal */
  modalBackdrop: {
    flex: 1,
    backgroundColor: 'rgba(15, 23, 42, 0.5)',
    justifyContent: 'flex-end',
  },
  modalCard: {
    backgroundColor: '#FFFFFF',
    borderTopLeftRadius: 24,
    borderTopRightRadius: 24,
    padding: 20,
    maxHeight: '90%',
  },
  modalHeader: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    justifyContent: 'space-between',
    marginBottom: 12,
  },
  modalTitle: { fontSize: 18, fontWeight: '800', color: COLORS.text },
  modalSub: { fontSize: 12, color: COLORS.muted, marginTop: 2 },
  guideBox: {
    backgroundColor: '#EFF6FF',
    borderRadius: 12,
    padding: 11,
    marginBottom: 12,
  },
  guideTitle: { fontSize: 11, fontWeight: '800', color: '#1D4ED8' },
  guideText: { fontSize: 11, color: '#1E3A8A', marginTop: 3, lineHeight: 16 },
  importBtnsRow: { flexDirection: 'row', gap: 8, marginBottom: 10 },
  pickFileBtn: {
    flex: 1.2,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    backgroundColor: COLORS.primary,
    paddingVertical: 11,
    borderRadius: 12,
  },
  pickFileBtnText: { color: '#FFFFFF', fontSize: 12, fontWeight: '700' },
  templateSmallBtn: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 5,
    backgroundColor: '#EFF6FF',
    paddingVertical: 11,
    borderRadius: 12,
  },
  templateSmallBtnText: { color: COLORS.primary, fontSize: 12, fontWeight: '700' },
  filePickedText: { fontSize: 11, fontWeight: '700', color: COLORS.green, marginBottom: 8 },
  importTextArea: {
    backgroundColor: '#F8FAFC',
    borderWidth: 1,
    borderColor: '#CBD5E1',
    borderRadius: 12,
    padding: 12,
    minHeight: 120,
    maxHeight: 180,
    fontSize: 12,
    color: COLORS.text,
  },
  previewBox: {
    backgroundColor: '#F8FAFC',
    borderRadius: 12,
    padding: 12,
    marginTop: 10,
    borderWidth: 1,
    borderColor: '#E2E8F0',
    gap: 6,
  },
  previewHeadRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 2,
  },
  previewCountOk: { fontSize: 12, fontWeight: '800', color: '#15803D' },
  previewCountErr: { fontSize: 11, fontWeight: '700', color: COLORS.red },
  previewErrLine: { fontSize: 11, color: COLORS.red, lineHeight: 16 },
  previewItem: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
    backgroundColor: '#FFFFFF',
    paddingHorizontal: 10,
    paddingVertical: 7,
    borderRadius: 9,
    borderWidth: 1,
    borderColor: '#E2E8F0',
  },
  previewItemQ: { flex: 1, fontSize: 11, fontWeight: '600', color: COLORS.text },
  previewMore: { fontSize: 11, color: COLORS.muted, fontWeight: '600', textAlign: 'center' },
});

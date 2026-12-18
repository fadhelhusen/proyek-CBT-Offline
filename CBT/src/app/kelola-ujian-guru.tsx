import React, { useCallback, useMemo, useState } from 'react';
import {
  ActivityIndicator,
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
import { router, useFocusEffect } from 'expo-router';
import type { Href } from 'expo-router';

import { useAuth } from '@/context/auth-context';
import { examEngineService } from '@/services/examEngineService';
import { QrTokenDisplayModal } from '@/components/QrTokenModal';
import { ResetStudentExamModal } from '@/components/ResetStudentExamModal';
import { InputField } from '@/components/InputField';
import { GradientButton } from '@/components/GradientButton';
import { KelasPicker } from '@/components/KelasPicker';
import { isValidKelas, normalizeKelas } from '@/constants/kelas';
import { parseGuruMapelList } from '@/constants/mapel';
import { COLORS } from '@/components/DashboardParts';
import { normalizeExamAccessToken } from '@/domain/validators';
import { konfirmasiHapus, tampilkanGalat } from '@/lib/dialog';
import { formatFriendlyError } from '@/utils/friendlyError';
import type { ExamCatalogItem } from '@/types/cbt-exam';

type ExamStatus = 'terjadwal' | 'berlangsung' | 'selesai';

const STATUS_OPTS: Array<{ key: ExamStatus; label: string; color: string; bg: string }> = [
  { key: 'terjadwal', label: 'Terjadwal', color: '#B45309', bg: '#FEF3C7' },
  { key: 'berlangsung', label: 'Berlangsung', color: '#15803D', bg: '#DCFCE7' },
  { key: 'selesai', label: 'Selesai', color: '#475569', bg: '#F1F5F9' },
];

export default function KelolaUjianGuruScreen() {
  const { user } = useAuth();
  const isGuruTab = user?.role === 'guru';
  const guruMapelList = useMemo(() => parseGuruMapelList(user?.mapel), [user?.mapel]);
  const guruMapel = guruMapelList.join(', ');
  const guruMissingMapel = isGuruTab && guruMapelList.length === 0;

  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [exams, setExams] = useState<ExamCatalogItem[]>([]);
  const [cari, setCari] = useState('');
  const [pageErr, setPageErr] = useState('');
  const [suksesMsg, setSuksesMsg] = useState('');
  const [qrExam, setQrExam] = useState<ExamCatalogItem | null>(null);
  const [rotating, setRotating] = useState(false);
  const [resetExamId, setResetExamId] = useState<string | null>(null);

  // Modal atur token kustom (6 kode kapital)
  const [editTokenExam, setEditTokenExam] = useState<ExamCatalogItem | null>(null);
  const [customToken, setCustomToken] = useState('');
  const [customDuration, setCustomDuration] = useState('60');
  const [tokenError, setTokenError] = useState('');
  const [savingToken, setSavingToken] = useState(false);

  // Modal buat/ubah ujian khusus mata pelajaran Guru
  const [examModalOpen, setExamModalOpen] = useState(false);
  const [editingExam, setEditingExam] = useState<ExamCatalogItem | null>(null);
  const [judulInput, setJudulInput] = useState('');
  const [mapelInput, setMapelInput] = useState('');
  const [kelasInput, setKelasInput] = useState('');
  const [durasiInput, setDurasiInput] = useState('60');
  const [statusInput, setStatusInput] = useState<ExamStatus>('terjadwal');
  const [examFormErr, setExamFormErr] = useState('');
  const [savingExam, setSavingExam] = useState(false);

  const loadData = useCallback(async () => {
    setLoading(true);
    setPageErr('');
    try {
      if (guruMissingMapel) {
        setExams([]);
        return;
      }
      const list = await examEngineService.listExamCatalog({
        guruId: isGuruTab ? user?.id : undefined,
        mapel: isGuruTab ? guruMapel : undefined,
      });
      setExams(list);
    } catch (e) {
      setPageErr(formatFriendlyError(e, 'Gagal memuat daftar ujian.'));
    } finally {
      setLoading(false);
    }
  }, [user, isGuruTab, guruMapel, guruMissingMapel]);

  useFocusEffect(
    useCallback(() => {
      loadData();
    }, [loadData]),
  );

  const onRefresh = async () => {
    setRefreshing(true);
    await loadData();
    setRefreshing(false);
  };

  const filteredExams = useMemo(() => {
    const q = cari.trim().toLowerCase();
    if (!q) return exams;
    return exams.filter(
      (ex) =>
        ex.judul.toLowerCase().includes(q) ||
        ex.mapel.toLowerCase().includes(q) ||
        ex.kelas.toLowerCase().includes(q),
    );
  }, [exams, cari]);

  const handleRotate = async (ex: ExamCatalogItem) => {
    setRotating(true);
    setPageErr('');
    try {
      const res = await examEngineService.setExamAccessToken({ examId: ex.id });
      const updated: ExamCatalogItem = {
        ...ex,
        accessTokenPlain: res.plainToken,
        accessTokenHash: res.tokenHash,
        accessTokenHint: res.tokenHint,
      };
      setQrExam(updated);
      await loadData();
    } catch (e) {
      setPageErr(formatFriendlyError(e, 'Gagal mengacak kode masuk ujian.'));
    } finally {
      setRotating(false);
    }
  };

  const openCustomModal = (ex: ExamCatalogItem) => {
    setEditTokenExam(ex);
    setCustomToken(ex.accessTokenPlain ?? '');
    setCustomDuration(String(ex.durasiMenit));
    setTokenError('');
  };

  const handleSaveCustom = async () => {
    if (!editTokenExam) return;
    setSavingToken(true);
    setTokenError('');
    try {
      const res = await examEngineService.setExamAccessToken({
        examId: editTokenExam.id,
        customToken: customToken.trim() || undefined,
        durasiMenit: Math.max(5, Number(customDuration) || 60),
      });
      const updated: ExamCatalogItem = {
        ...editTokenExam,
        accessTokenPlain: res.plainToken,
        accessTokenHash: res.tokenHash,
        accessTokenHint: res.tokenHint,
      };
      setEditTokenExam(null);
      setQrExam(updated);
      await loadData();
    } catch (e) {
      setTokenError(formatFriendlyError(e, 'Gagal menyimpan kode masuk ujian.'));
    } finally {
      setSavingToken(false);
    }
  };

  const openAddGuruExam = () => {
    if (guruMissingMapel) {
      tampilkanGalat(
        'Mata pelajaran belum diatur',
        'Hubungi Admin sekolah untuk menentukan mata pelajaran pada akunmu terlebih dahulu.',
      );
      return;
    }
    setEditingExam(null);
    setJudulInput('');
    setMapelInput(guruMapelList[0] ?? '');
    setKelasInput('7');
    setDurasiInput('60');
    setStatusInput('terjadwal');
    setExamFormErr('');
    setExamModalOpen(true);
  };

  const openEditGuruExam = (ex: ExamCatalogItem) => {
    setEditingExam(ex);
    setJudulInput(ex.judul);
    setMapelInput(ex.mapel || guruMapelList[0] || '');
    setKelasInput(normalizeKelas(ex.kelas, '7'));
    setDurasiInput(String(ex.durasiMenit));
    setStatusInput(ex.status);
    setExamFormErr('');
    setExamModalOpen(true);
  };

  const handleSaveGuruExam = async () => {
    if (!judulInput.trim()) {
      setExamFormErr('Judul ujian wajib diisi.');
      return;
    }
    if (!isValidKelas(kelasInput)) {
      setExamFormErr('Pilih kelas 7, 8, atau 9.');
      return;
    }
    setSavingExam(true);
    setExamFormErr('');
    try {
      await examEngineService.saveGuruExam({
        id: editingExam?.id,
        judul: judulInput,
        mapel: mapelInput || guruMapelList[0],
        kelas: kelasInput,
        status: statusInput,
        durasiMenit: Math.max(5, Number(durasiInput) || 60),
      });
      setExamModalOpen(false);
      setSuksesMsg(
        editingExam
          ? `Ujian "${judulInput.trim()}" berhasil diperbarui.`
          : `Ujian "${judulInput.trim()}" berhasil dibuat untuk mapel ${mapelInput || guruMapelList[0]}.`,
      );
      await loadData();
    } catch (e) {
      setExamFormErr(formatFriendlyError(e, 'Gagal menyimpan ujian.'));
    } finally {
      setSavingExam(false);
    }
  };

  const handleDeleteGuruExam = (ex: ExamCatalogItem) => {
    konfirmasiHapus('Hapus Ujian', `Hapus ujian "${ex.judul}" secara permanen?`, async () => {
      try {
        await examEngineService.deleteGuruExam(ex.id);
        setSuksesMsg(`Ujian "${ex.judul}" dihapus.`);
        await loadData();
      } catch (e) {
        tampilkanGalat('Gagal menghapus ujian', formatFriendlyError(e));
      }
    });
  };

  return (
    <SafeAreaView style={styles.safe}>
      <ScrollView
        contentContainerStyle={[styles.scroll, isGuruTab && { paddingBottom: 112 }]}
        showsVerticalScrollIndicator={false}
        refreshControl={
          <RefreshControl refreshing={refreshing} onRefresh={onRefresh} colors={[COLORS.primary]} />
        }
      >
        {!isGuruTab ? (
          <Pressable
            onPress={() => router.navigate('/dashboard-admin' as Href)}
            style={styles.backRow}
            hitSlop={10}
          >
            <Ionicons name="arrow-back" size={22} color={COLORS.text} />
            <Text style={styles.backText}>Kembali</Text>
          </Pressable>
        ) : null}

        <View style={styles.headerRow}>
          <View style={{ flex: 1 }}>
            <Text style={styles.title}>
              {isGuruTab ? 'Kelola Ujian & QR' : 'Kode & QR Masuk Ujian'}
            </Text>
            <Text style={styles.subtitle}>
              {isGuruTab
                ? 'Atur ujian, buka portal soal, dan bagikan kode masuk khusus mata pelajaranmu'
                : 'Bagikan 6 kode huruf/angka (misal KL7H55) atau QR Code agar siswa bisa mulai ujian'}
            </Text>
          </View>
          {isGuruTab && !guruMissingMapel ? (
            <Pressable onPress={openAddGuruExam} style={styles.addBtn}>
              <Ionicons name="add" size={16} color="#FFFFFF" />
              <Text style={styles.addBtnText}>Buat</Text>
            </Pressable>
          ) : null}
        </View>

        {/* Lencana pengunci 1 mata pelajaran untuk Guru */}
        {isGuruTab ? (
          <View style={[styles.scopeBanner, guruMissingMapel && styles.scopeBannerWarn]}>
            <Ionicons
              name={guruMissingMapel ? 'alert-circle' : 'lock-closed'}
              size={15}
              color={guruMissingMapel ? '#B45309' : '#047857'}
            />
            <Text
              style={[
                styles.scopeBannerText,
                { color: guruMissingMapel ? '#92400E' : '#047857' },
              ]}
            >
              {guruMissingMapel
                ? 'Mata pelajaran belum diatur oleh Admin. Hubungi Admin agar kamu bisa mengelola ujian.'
                : `Khusus Mata Pelajaran Anda: ${guruMapel}`}
            </Text>
          </View>
        ) : null}

        <View style={styles.searchBox}>
          <Ionicons name="search-outline" size={16} color={COLORS.muted} />
          <TextInput
            value={cari}
            onChangeText={setCari}
            placeholder="Cari judul ujian, mapel, atau kelas..."
            placeholderTextColor="#94A3B8"
            style={styles.searchInput}
          />
          {!!cari && (
            <Pressable onPress={() => setCari('')} hitSlop={8}>
              <Ionicons name="close-circle" size={16} color="#94A3B8" />
            </Pressable>
          )}
        </View>

        {suksesMsg ? (
          <View style={styles.okBox}>
            <Ionicons name="checkmark-circle" size={16} color={COLORS.green} />
            <Text style={styles.okText}>{suksesMsg}</Text>
            <Pressable onPress={() => setSuksesMsg('')} hitSlop={8}>
              <Ionicons name="close" size={15} color={COLORS.green} />
            </Pressable>
          </View>
        ) : null}

        {pageErr ? (
          <View style={styles.errBox}>
            <Ionicons name="alert-circle" size={16} color="#DC2626" />
            <Text style={styles.errText}>{pageErr}</Text>
          </View>
        ) : null}

        {loading ? (
          <ActivityIndicator size="large" color={COLORS.primary} style={{ marginTop: 32 }} />
        ) : filteredExams.length === 0 ? (
          <View style={styles.emptyCard}>
            <Ionicons name="document-text-outline" size={32} color="#94A3B8" />
            <Text style={styles.emptyText}>
              {cari
                ? 'Tidak ada ujian yang cocok dengan pencarianmu.'
                : isGuruTab && !guruMissingMapel
                  ? `Belum ada ujian untuk ${guruMapel}. Ketuk "+ Buat" di kanan atas untuk membuat jadwal ujian baru.`
                  : 'Belum ada ujian yang tersedia.'}
            </Text>
          </View>
        ) : (
          filteredExams.map((ex) => {
            const stInfo = STATUS_OPTS.find((s) => s.key === ex.status) ?? STATUS_OPTS[0];
            return (
              <View key={ex.id} style={styles.card}>
                <View style={styles.rowBetween}>
                  <View style={{ flex: 1 }}>
                    <View style={styles.titleBadgeRow}>
                      <Text style={styles.examTitle} numberOfLines={1}>
                        {ex.judul}
                      </Text>
                      <View style={[styles.statusPill, { backgroundColor: stInfo.bg }]}>
                        <Text style={[styles.statusPillText, { color: stInfo.color }]}>
                          {stInfo.label}
                        </Text>
                      </View>
                    </View>
                    <Text style={styles.examMeta}>
                      {ex.mapel} • Kelas {ex.kelas} • {ex.durasiMenit} menit
                    </Text>
                  </View>
                  <View style={styles.tokenBadge}>
                    <Text style={styles.tokenBadgeText}>{ex.accessTokenPlain ?? 'KL7H55'}</Text>
                  </View>
                </View>

                <View style={styles.btnRow}>
                  <Pressable style={styles.primarySmall} onPress={() => setQrExam(ex)}>
                    <Ionicons name="qr-code-outline" size={15} color="#FFFFFF" />
                    <Text style={styles.primarySmallText}>QR & Kode</Text>
                  </Pressable>
                  <Pressable
                    style={styles.portalSmall}
                    onPress={() =>
                      router.push({
                        pathname: '/bank-soal',
                        params: { examId: ex.id },
                      } as unknown as Href)
                    }
                  >
                    <Ionicons name="clipboard-outline" size={15} color="#6D28D9" />
                    <Text style={styles.portalSmallText}>Portal Soal</Text>
                  </Pressable>
                  <Pressable style={styles.outlineSmall} onPress={() => openCustomModal(ex)}>
                    <Ionicons name="key-outline" size={15} color={COLORS.primary} />
                  </Pressable>
                  <Pressable
                    style={styles.resetIconSmall}
                    onPress={() => setResetExamId(ex.id)}
                    accessibilityLabel={`Reset siswa ujian ${ex.judul}`}
                  >
                    <Ionicons name="refresh-outline" size={15} color={COLORS.red} />
                  </Pressable>
                  {isGuruTab ? (
                    <Pressable style={styles.outlineSmall} onPress={() => openEditGuruExam(ex)}>
                      <Ionicons name="create-outline" size={15} color="#475569" />
                    </Pressable>
                  ) : null}
                </View>
              </View>
            );
          })
        )}
      </ScrollView>

      {qrExam ? (
        <QrTokenDisplayModal
          visible={Boolean(qrExam)}
          examId={qrExam.id}
          examTitle={qrExam.judul}
          subjectName={`${qrExam.mapel} • Kelas ${qrExam.kelas}`}
          token={qrExam.accessTokenPlain ?? 'KL7H55'}
          onClose={() => setQrExam(null)}
          onRotate={() => handleRotate(qrExam)}
          rotating={rotating}
        />
      ) : null}

      {/* Modal Ubah Kode Masuk & Durasi */}
      <Modal
        visible={Boolean(editTokenExam)}
        transparent
        animationType="fade"
        onRequestClose={() => setEditTokenExam(null)}
      >
        <View style={styles.modalBackdrop}>
          <View style={styles.modalCard}>
            <Text style={styles.modalTitle}>Atur Kode Masuk Ujian</Text>
            <Text style={styles.modalSub}>{editTokenExam?.judul}</Text>

            <View style={{ marginTop: 14 }}>
              <InputField
                label="Kode Masuk 6 Karakter (kosongkan untuk acak otomatis)"
                placeholder="Contoh: KL7H55"
                value={customToken}
                onChangeText={(v) => {
                  setCustomToken(normalizeExamAccessToken(v));
                  setTokenError('');
                }}
                error={tokenError}
              />
              <InputField
                label="Durasi Ujian (menit)"
                placeholder="60"
                keyboardType="numeric"
                value={customDuration}
                onChangeText={setCustomDuration}
              />
            </View>

            <View style={{ gap: 10, marginTop: 8 }}>
              <GradientButton
                text={savingToken ? 'Menyimpan...' : 'Simpan & Tampilkan QR'}
                onPress={handleSaveCustom}
              />
              <Pressable onPress={() => setEditTokenExam(null)} style={styles.cancelBtn}>
                <Text style={styles.cancelText}>Batal</Text>
              </Pressable>
            </View>
          </View>
        </View>
      </Modal>

      {/* Modal Buat / Ubah Ujian khusus Guru (Mapel terkunci) */}
      <Modal
        visible={examModalOpen}
        transparent
        animationType="slide"
        onRequestClose={() => setExamModalOpen(false)}
      >
        <KeyboardAvoidingView
          style={styles.modalBackdrop}
          behavior={Platform.OS === 'ios' ? 'padding' : undefined}
        >
          <View style={styles.modalCard}>
            <ScrollView showsVerticalScrollIndicator={false} keyboardShouldPersistTaps="handled">
              <View style={styles.rowBetween}>
                <Text style={styles.modalTitle}>
                  {editingExam ? 'Ubah Ujian Saya' : 'Buat Ujian Baru'}
                </Text>
                <Pressable onPress={() => setExamModalOpen(false)} hitSlop={10}>
                  <Ionicons name="close" size={22} color="#64748B" />
                </Pressable>
              </View>

              {guruMapelList.length > 1 ? (
                <View style={{ marginTop: 10, marginBottom: 10 }}>
                  <Text style={styles.fieldLabel}>Mata Pelajaran (khusus mapel Anda)</Text>
                  <View style={styles.statusRow}>
                    {guruMapelList.map((m) => {
                      const active = mapelInput.toLowerCase() === m.toLowerCase();
                      return (
                        <Pressable
                          key={m}
                          onPress={() => setMapelInput(m)}
                          style={[styles.statusChoice, active && styles.statusChoiceOn]}
                        >
                          <Text
                            style={[styles.statusChoiceText, active && styles.statusChoiceTextOn]}
                            numberOfLines={1}
                          >
                            {m}
                          </Text>
                        </Pressable>
                      );
                    })}
                  </View>
                </View>
              ) : (
                <View style={styles.lockedMapelBox}>
                  <Ionicons name="lock-closed" size={14} color="#047857" />
                  <Text style={styles.lockedMapelText}>
                    Mata Pelajaran: {guruMapel} (terkunci ke mapel Anda)
                  </Text>
                </View>
              )}

              <InputField
                label="Judul Ujian"
                placeholder={`Contoh: UTS ${guruMapel}`}
                value={judulInput}
                onChangeText={(v) => {
                  setJudulInput(v);
                  setExamFormErr('');
                }}
              />

              <KelasPicker
                label="Kelas"
                value={kelasInput}
                onChange={(v) => {
                  setKelasInput(v);
                  setExamFormErr('');
                }}
              />

              <InputField
                label="Durasi (menit)"
                placeholder="60"
                keyboardType="numeric"
                value={durasiInput}
                onChangeText={setDurasiInput}
              />

              <Text style={styles.fieldLabel}>Status Ujian</Text>
              <View style={styles.statusRow}>
                {STATUS_OPTS.map((s) => {
                  const active = statusInput === s.key;
                  return (
                    <Pressable
                      key={s.key}
                      onPress={() => setStatusInput(s.key)}
                      style={[styles.statusChoice, active && styles.statusChoiceOn]}
                    >
                      <Text style={[styles.statusChoiceText, active && styles.statusChoiceTextOn]}>
                        {s.label}
                      </Text>
                    </Pressable>
                  );
                })}
              </View>

              {examFormErr ? <Text style={styles.formErr}>{examFormErr}</Text> : null}

              <View style={{ gap: 10, marginTop: 14 }}>
                <GradientButton
                  text={savingExam ? 'Menyimpan...' : editingExam ? 'Simpan Perubahan' : 'Buat Ujian'}
                  onPress={handleSaveGuruExam}
                />
                {editingExam ? (
                  <Pressable
                    onPress={() => {
                      const target = editingExam;
                      setExamModalOpen(false);
                      handleDeleteGuruExam(target);
                    }}
                    style={styles.deleteBtn}
                  >
                    <Ionicons name="trash-outline" size={16} color={COLORS.red} />
                    <Text style={styles.deleteBtnText}>Hapus Ujian Ini</Text>
                  </Pressable>
                ) : null}
                <Pressable onPress={() => setExamModalOpen(false)} style={styles.cancelBtn}>
                  <Text style={styles.cancelText}>Batal</Text>
                </Pressable>
              </View>
            </ScrollView>
          </View>
        </KeyboardAvoidingView>
      </Modal>
      <ResetStudentExamModal
        visible={Boolean(resetExamId)}
        initialExamId={resetExamId}
        onClose={() => setResetExamId(null)}
        onResetDone={() => setSuksesMsg('Sesi ujian siswa berhasil direset.')}
      />
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1, backgroundColor: COLORS.bg },
  scroll: { padding: 20, paddingBottom: 48 },
  backRow: { flexDirection: 'row', alignItems: 'center', marginBottom: 14 },
  backText: { fontSize: 15, fontWeight: '600', color: COLORS.text, marginLeft: 8 },
  headerRow: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    justifyContent: 'space-between',
    gap: 12,
  },
  title: { fontSize: 24, fontWeight: '800', color: COLORS.text },
  subtitle: { fontSize: 12, color: COLORS.muted, marginTop: 4, marginBottom: 12, lineHeight: 17 },
  addBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    backgroundColor: COLORS.primary,
    paddingHorizontal: 13,
    paddingVertical: 9,
    borderRadius: 12,
    marginTop: 2,
  },
  addBtnText: { fontSize: 13, fontWeight: '700', color: '#FFFFFF' },
  scopeBanner: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    backgroundColor: '#D1FAE5',
    borderRadius: 12,
    paddingHorizontal: 12,
    paddingVertical: 9,
    marginBottom: 12,
  },
  scopeBannerWarn: {
    backgroundColor: '#FEF3C7',
  },
  scopeBannerText: { flex: 1, fontSize: 12, fontWeight: '700', lineHeight: 17 },
  searchBox: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    backgroundColor: '#FFFFFF',
    borderRadius: 14,
    borderWidth: 1,
    borderColor: '#E2E8F0',
    paddingHorizontal: 12,
    height: 42,
    marginBottom: 14,
  },
  searchInput: { flex: 1, fontSize: 13, color: COLORS.text },
  okBox: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    backgroundColor: '#E8FBEF',
    borderRadius: 12,
    paddingHorizontal: 12,
    paddingVertical: 9,
    marginBottom: 12,
  },
  okText: { flex: 1, fontSize: 12, fontWeight: '700', color: '#15803D' },
  errBox: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    backgroundColor: '#FEE2E2',
    borderRadius: 14,
    padding: 12,
    marginBottom: 14,
  },
  errText: { flex: 1, fontSize: 12, fontWeight: '600', color: '#DC2626' },
  emptyCard: {
    backgroundColor: '#FFFFFF',
    borderRadius: 18,
    padding: 24,
    alignItems: 'center',
    borderWidth: 1,
    borderColor: '#E2E8F0',
  },
  emptyText: { fontSize: 13, color: COLORS.muted, textAlign: 'center', marginTop: 8, lineHeight: 19 },
  card: {
    backgroundColor: '#FFFFFF',
    borderRadius: 18,
    padding: 15,
    marginBottom: 11,
    borderWidth: 1,
    borderColor: '#E2E8F0',
  },
  rowBetween: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 10 },
  titleBadgeRow: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  examTitle: { fontSize: 15, fontWeight: '700', color: COLORS.text, flexShrink: 1 },
  statusPill: { paddingHorizontal: 7, paddingVertical: 2, borderRadius: 6 },
  statusPillText: { fontSize: 10, fontWeight: '800' },
  examMeta: { fontSize: 12, color: COLORS.muted, marginTop: 3 },
  tokenBadge: {
    backgroundColor: '#EAF2FF',
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: 10,
    borderWidth: 1,
    borderColor: '#BFDBFE',
  },
  tokenBadgeText: { fontSize: 13, fontWeight: '800', color: COLORS.primary, letterSpacing: 1.5 },
  btnRow: { flexDirection: 'row', gap: 8, marginTop: 12 },
  primarySmall: {
    flex: 1,
    height: 38,
    borderRadius: 11,
    backgroundColor: COLORS.primary,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 5,
  },
  primarySmallText: { fontSize: 12, fontWeight: '700', color: '#FFFFFF' },
  portalSmall: {
    flex: 1,
    height: 38,
    borderRadius: 11,
    backgroundColor: '#F3E8FF',
    borderWidth: 1,
    borderColor: '#DDD6FE',
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 5,
  },
  portalSmallText: { fontSize: 12, fontWeight: '700', color: '#6D28D9' },
  outlineSmall: {
    width: 38,
    height: 38,
    borderRadius: 11,
    backgroundColor: '#F8FAFC',
    borderWidth: 1,
    borderColor: '#E2E8F0',
    alignItems: 'center',
    justifyContent: 'center',
  },
  resetIconSmall: {
    width: 38,
    height: 38,
    borderRadius: 11,
    backgroundColor: '#FEF2F2',
    borderWidth: 1,
    borderColor: '#FECACA',
    alignItems: 'center',
    justifyContent: 'center',
  },
  modalBackdrop: {
    flex: 1,
    backgroundColor: 'rgba(15,23,42,0.5)',
    justifyContent: 'center',
    padding: 20,
  },
  modalCard: { backgroundColor: '#FFFFFF', borderRadius: 22, padding: 20, maxHeight: '88%' },
  modalTitle: { fontSize: 18, fontWeight: '800', color: COLORS.text },
  modalSub: { fontSize: 13, color: COLORS.muted, marginTop: 4 },
  lockedMapelBox: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    backgroundColor: '#D1FAE5',
    borderRadius: 10,
    paddingHorizontal: 10,
    paddingVertical: 8,
    marginTop: 10,
    marginBottom: 10,
  },
  lockedMapelText: { flex: 1, fontSize: 12, fontWeight: '700', color: '#047857' },
  fieldLabel: { fontSize: 12, fontWeight: '700', color: '#334155', marginBottom: 6 },
  statusRow: { flexDirection: 'row', gap: 8 },
  statusChoice: {
    flex: 1,
    paddingVertical: 9,
    borderRadius: 10,
    backgroundColor: '#F1F5F9',
    alignItems: 'center',
    borderWidth: 1,
    borderColor: '#E2E8F0',
  },
  statusChoiceOn: { backgroundColor: '#EFF6FF', borderColor: COLORS.primary },
  statusChoiceText: { fontSize: 12, fontWeight: '600', color: '#475569' },
  statusChoiceTextOn: { color: COLORS.primary, fontWeight: '700' },
  formErr: { color: COLORS.red, fontSize: 12, fontWeight: '600', marginTop: 10 },
  deleteBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    height: 42,
    borderRadius: 12,
    backgroundColor: '#FEE2E2',
  },
  deleteBtnText: { fontSize: 13, fontWeight: '700', color: COLORS.red },
  cancelBtn: {
    height: 42,
    borderRadius: 12,
    backgroundColor: '#F1F5F9',
    alignItems: 'center',
    justifyContent: 'center',
  },
  cancelText: { fontSize: 13, fontWeight: '600', color: '#475569' },
});

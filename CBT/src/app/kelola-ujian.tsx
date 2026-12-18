// Kelola ujian (CRUD) — khusus admin (tampilan list minimalis & kompak).
import React, { useCallback, useMemo, useState } from 'react';
import {
  ActivityIndicator,
  FlatList,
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
import { konfirmasiHapus as konfirmasiHapusDialog, tampilkanGalat } from '@/lib/dialog';
import {
  adminHapusUjian,
  adminListAkun,
  adminListUjian,
  adminTambahUjian,
  adminUbahUjian,
} from '@/services/api';
import type { Akun, UjianAdmin, UjianStatus } from '@/data/types';
import { InputField } from '@/components/InputField';
import { GradientButton } from '@/components/GradientButton';
import { KelasPicker } from '@/components/KelasPicker';
import { isValidKelas } from '@/constants/kelas';
import { COLORS } from '@/components/DashboardParts';
import { QrTokenDisplayModal } from '@/components/QrTokenModal';
import { ResetStudentExamModal } from '@/components/ResetStudentExamModal';
import { examEngineService } from '@/services/examEngineService';

type Form = { judul: string; mapel: string; kelas: string; guruId: string; status: UjianStatus };
type Errors = Partial<Record<keyof Form, string>>;

const KOSONG: Form = { judul: '', mapel: '', kelas: '', guruId: '', status: 'terjadwal' };
const STATUS: { key: UjianStatus; label: string; color: string; bg: string }[] = [
  { key: 'terjadwal', label: 'Terjadwal', color: COLORS.amber, bg: '#FEF3C7' },
  { key: 'berlangsung', label: 'Berlangsung', color: COLORS.green, bg: '#E8FBEF' },
  { key: 'selesai', label: 'Selesai', color: COLORS.muted, bg: '#F1F5F9' },
];
const statusInfo = (s: UjianStatus) => STATUS.find((x) => x.key === s) ?? STATUS[0];

export default function KelolaUjian() {
  const { user, initializing } = useAuth();
  const isAdmin = user?.role === 'admin';
  const [daftar, setDaftar] = useState<UjianAdmin[]>([]);
  const [guru, setGuru] = useState<Akun[]>([]);
  const [memuat, setMemuat] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [galat, setGalat] = useState('');
  const [sukses, setSukses] = useState('');
  const [filter, setFilter] = useState<'semua' | UjianStatus>('semua');
  const [cari, setCari] = useState('');

  // Action sheet per ujian
  const [selectedUjian, setSelectedUjian] = useState<UjianAdmin | null>(null);

  const [modal, setModal] = useState(false);
  const [editing, setEditing] = useState<UjianAdmin | null>(null);
  const [form, setForm] = useState<Form>(KOSONG);
  const [errors, setErrors] = useState<Errors>({});
  const [pesan, setPesan] = useState('');
  const [menyimpan, setMenyimpan] = useState(false);

  const [qrTarget, setQrTarget] = useState<{ exam: UjianAdmin; token: string } | null>(null);
  const [rotatingQr, setRotatingQr] = useState(false);
  const [resetExamId, setResetExamId] = useState<string | null>(null);

  const bukaQrToken = async (u: UjianAdmin) => {
    setSelectedUjian(null);
    try {
      const catalog = await examEngineService.listExamCatalog();
      const matched = catalog.find((c) => c.id === u.id);
      if (matched?.accessTokenPlain) {
        setQrTarget({ exam: u, token: matched.accessTokenPlain });
        return;
      }
      const created = await examEngineService.setExamAccessToken({ examId: u.id });
      setQrTarget({ exam: u, token: created.plainToken });
    } catch (e) {
      tampilkanGalat('Gagal membuka QR', e instanceof Error ? e.message : 'Coba lagi sebentar ya.');
    }
  };

  const acakQrToken = async () => {
    if (!qrTarget) return;
    setRotatingQr(true);
    try {
      const next = await examEngineService.setExamAccessToken({ examId: qrTarget.exam.id });
      setQrTarget({ exam: qrTarget.exam, token: next.plainToken });
    } catch (e) {
      tampilkanGalat('Gagal mengganti kode', e instanceof Error ? e.message : 'Coba lagi sebentar ya.');
    } finally {
      setRotatingQr(false);
    }
  };

  const muat = useCallback(async () => {
    if (!isAdmin) return;
    setMemuat(true);
    try {
      const [u, akun] = await Promise.all([adminListUjian(), adminListAkun()]);
      setDaftar(u);
      setGuru(akun.filter((a) => a.role === 'guru'));
      setGalat('');
    } catch (e) {
      setGalat(e instanceof Error ? e.message : 'Gagal memuat ujian.');
    } finally {
      setMemuat(false);
    }
  }, [isAdmin]);

  useFocusEffect(
    useCallback(() => {
      muat();
    }, [muat]),
  );

  const onRefresh = async () => {
    setRefreshing(true);
    await muat();
    setRefreshing(false);
  };

  const counts = useMemo(
    () => ({
      semua: daftar.length,
      berlangsung: daftar.filter((u) => u.status === 'berlangsung').length,
      terjadwal: daftar.filter((u) => u.status === 'terjadwal').length,
      selesai: daftar.filter((u) => u.status === 'selesai').length,
    }),
    [daftar],
  );

  const tampil = useMemo(() => {
    const q = cari.trim().toLowerCase();
    return daftar.filter((u) => {
      if (filter !== 'semua' && u.status !== filter) return false;
      if (!q) return true;
      return (
        u.judul.toLowerCase().includes(q) ||
        u.mapel.toLowerCase().includes(q) ||
        u.kelas.toLowerCase().includes(q) ||
        u.guruNama.toLowerCase().includes(q)
      );
    });
  }, [daftar, cari, filter]);

  const bukaTambah = () => {
    setEditing(null);
    setForm(KOSONG);
    setErrors({});
    setPesan('');
    setModal(true);
  };

  const bukaUbah = (u: UjianAdmin) => {
    setSelectedUjian(null);
    setEditing(u);
    setForm({
      judul: u.judul,
      mapel: u.mapel,
      kelas: u.kelas,
      guruId: u.guruId,
      status: u.status,
    });
    setErrors({});
    setPesan('');
    setModal(true);
  };

  const ubahField = <K extends keyof Form>(k: K, v: Form[K]) => {
    setForm((f) => ({ ...f, [k]: v }));
    setErrors((e) => ({ ...e, [k]: undefined }));
    setPesan('');
  };

  const pilihGuru = (g: Akun) => {
    setForm((f) => ({ ...f, guruId: g.id, mapel: f.mapel.trim() ? f.mapel : g.mapel ?? '' }));
    setErrors((e) => ({ ...e, guruId: undefined }));
  };

  const validasi = (): Errors => {
    const e: Errors = {};
    if (!form.judul.trim()) e.judul = 'Judul wajib diisi.';
    if (!form.mapel.trim()) e.mapel = 'Mapel wajib diisi.';
    if (!isValidKelas(form.kelas)) e.kelas = 'Pilih kelas 7, 8, atau 9.';
    if (!form.guruId) e.guruId = 'Pilih guru pengampu.';
    return e;
  };

  const simpan = async () => {
    if (!isAdmin) return;
    const e = validasi();
    setErrors(e);
    if (Object.values(e).some(Boolean)) return;

    const payload = {
      judul: form.judul.trim(),
      mapel: form.mapel.trim(),
      kelas: form.kelas.trim(),
      guruId: form.guruId,
      status: form.status,
    };
    setMenyimpan(true);
    try {
      if (editing) {
        await adminUbahUjian(editing.id, payload);
        setSukses(`Ujian "${payload.judul}" diperbarui.`);
      } else {
        await adminTambahUjian(payload);
        setSukses(`Ujian "${payload.judul}" ditambahkan.`);
      }
      setModal(false);
      await muat();
    } catch (err) {
      setPesan(err instanceof Error ? err.message : 'Gagal menyimpan.');
    } finally {
      setMenyimpan(false);
    }
  };

  const konfirmasiHapus = (u: UjianAdmin) => {
    setSelectedUjian(null);
    konfirmasiHapusDialog('Hapus ujian', `Hapus ujian "${u.judul}"?`, async () => {
      if (!isAdmin) return;
      try {
        await adminHapusUjian(u.id);
        setSukses(`Ujian "${u.judul}" dihapus.`);
        await muat();
      } catch (err) {
        tampilkanGalat('Gagal menghapus', err instanceof Error ? err.message : 'Terjadi kesalahan.');
      }
    });
  };

  if (initializing) {
    return (
      <SafeAreaView style={styles.safe}>
        <View style={styles.center}>
          <ActivityIndicator color={COLORS.primary} />
        </View>
      </SafeAreaView>
    );
  }
  if (!isAdmin) {
    return (
      <SafeAreaView style={styles.safe}>
        <View style={styles.center}>
          <Text style={styles.muted}>Halaman ini khusus untuk Admin. Silakan masuk dengan akun Admin ya.</Text>
        </View>
      </SafeAreaView>
    );
  }

  return (
    <SafeAreaView style={styles.safe} edges={['top']}>
      {/* Sticky Compact Header + Search + Single-Line Filter */}
      <View style={styles.stickyHeader}>
        <View style={styles.topRow}>
          <View style={styles.titleWrap}>
            <Text style={styles.title}>Kelola Ujian</Text>
            <View style={styles.countPill}>
              <Text style={styles.countPillText}>{tampil.length}</Text>
            </View>
          </View>
          <Pressable onPress={bukaTambah} style={styles.addBtn} accessibilityRole="button">
            <Ionicons name="add" size={16} color="#FFFFFF" />
            <Text style={styles.addText}>Tambah</Text>
          </Pressable>
        </View>

        <View style={styles.searchBox}>
          <Ionicons name="search-outline" size={16} color={COLORS.muted} />
          <TextInput
            value={cari}
            onChangeText={setCari}
            placeholder="Cari judul, mapel, kelas, guru..."
            placeholderTextColor="#94A3B8"
            style={styles.searchInput}
          />
          {!!cari && (
            <Pressable onPress={() => setCari('')} hitSlop={8}>
              <Ionicons name="close-circle" size={16} color="#94A3B8" />
            </Pressable>
          )}
        </View>

        <ScrollView
          horizontal
          showsHorizontalScrollIndicator={false}
          contentContainerStyle={styles.chipsRow}
        >
          {[
            { key: 'semua' as const, label: 'Semua' },
            { key: 'berlangsung' as const, label: 'Berlangsung' },
            { key: 'terjadwal' as const, label: 'Terjadwal' },
            { key: 'selesai' as const, label: 'Selesai' },
          ].map((f) => {
            const active = filter === f.key;
            return (
              <Pressable
                key={f.key}
                onPress={() => setFilter(f.key)}
                style={[styles.chip, active && styles.chipOn]}
              >
                <Text style={[styles.chipText, active && styles.chipTextOn]}>
                  {f.label} ({counts[f.key]})
                </Text>
              </Pressable>
            );
          })}
        </ScrollView>

        {!!sukses && (
          <View style={styles.successBox}>
            <Ionicons name="checkmark-circle" size={15} color={COLORS.green} />
            <Text style={styles.successText} numberOfLines={1}>{sukses}</Text>
            <Pressable onPress={() => setSukses('')} hitSlop={8}>
              <Ionicons name="close" size={15} color={COLORS.green} />
            </Pressable>
          </View>
        )}
        {!!galat && <Text style={styles.error}>{galat}</Text>}
      </View>

      {/* Compact Scrollable List */}
      {memuat && daftar.length === 0 ? (
        <View style={styles.center}>
          <ActivityIndicator size="large" color={COLORS.primary} />
        </View>
      ) : (
        <FlatList
          data={tampil}
          keyExtractor={(item) => item.id}
          contentContainerStyle={styles.listContent}
          showsVerticalScrollIndicator={false}
          keyboardShouldPersistTaps="handled"
          refreshControl={
            <RefreshControl refreshing={refreshing} onRefresh={onRefresh} colors={[COLORS.primary]} />
          }
          ListEmptyComponent={
            <View style={styles.emptyBox}>
              <Ionicons name="document-text-outline" size={28} color="#94A3B8" />
              <Text style={styles.emptyText}>
                {cari ? 'Tidak ada ujian yang cocok dengan pencarian.' : 'Belum ada ujian terdaftar.'}
              </Text>
            </View>
          }
          renderItem={({ item: u, index }) => {
            const st = statusInfo(u.status);
            const isFirst = index === 0;
            const isLast = index === tampil.length - 1;

            return (
              <Pressable
                onPress={() => setSelectedUjian(u)}
                style={[
                  styles.itemRow,
                  isFirst && styles.itemFirst,
                  isLast && styles.itemLast,
                  !isLast && styles.itemBorder,
                ]}
              >
                {/* Thin vertical status bar */}
                <View style={[styles.statusBar, { backgroundColor: st.color }]} />

                {/* Compact 2-line Info */}
                <View style={styles.itemBody}>
                  <View style={styles.itemTitleRow}>
                    <Text style={styles.name} numberOfLines={1}>
                      {u.judul}
                    </Text>
                    <View style={[styles.statusTag, { backgroundColor: st.bg }]}>
                      <Text style={[styles.statusTagText, { color: st.color }]}>{st.label}</Text>
                    </View>
                  </View>
                  <Text style={styles.sub} numberOfLines={1}>
                    {u.mapel} • {u.kelas} • {u.guruNama}
                  </Text>
                </View>

                {/* Quick Actions: 1-tap QR + Overflow Menu */}
                <View style={styles.itemActions}>
                  <Pressable
                    onPress={() => bukaQrToken(u)}
                    hitSlop={6}
                    style={styles.iconBtnQr}
                    accessibilityLabel={`Tampilkan QR ${u.judul}`}
                  >
                    <Ionicons name="qr-code-outline" size={16} color={COLORS.green} />
                  </Pressable>
                  <Pressable
                    onPress={() => setSelectedUjian(u)}
                    hitSlop={6}
                    style={styles.iconBtn}
                    accessibilityLabel={`Opsi ujian ${u.judul}`}
                  >
                    <Ionicons name="ellipsis-vertical" size={16} color={COLORS.muted} />
                  </Pressable>
                </View>
              </Pressable>
            );
          }}
        />
      )}

      {/* Action Sheet untuk Ujian Terpilih */}
      <Modal
        visible={Boolean(selectedUjian)}
        transparent
        animationType="fade"
        onRequestClose={() => setSelectedUjian(null)}
      >
        <Pressable style={styles.overlay} onPress={() => setSelectedUjian(null)}>
          <Pressable style={styles.actionSheet} onPress={() => {}}>
            {selectedUjian ? (
              <>
                <View style={styles.sheetHeader}>
                  <View style={{ flex: 1 }}>
                    <Text style={styles.sheetTitle}>{selectedUjian.judul}</Text>
                    <Text style={styles.muted}>
                      {selectedUjian.mapel} • Kelas {selectedUjian.kelas} • {selectedUjian.guruNama}
                    </Text>
                  </View>
                  <View
                    style={[
                      styles.statusTag,
                      { backgroundColor: statusInfo(selectedUjian.status).bg },
                    ]}
                  >
                    <Text
                      style={[
                        styles.statusTagText,
                        { color: statusInfo(selectedUjian.status).color },
                      ]}
                    >
                      {statusInfo(selectedUjian.status).label}
                    </Text>
                  </View>
                </View>

                <Pressable
                  style={styles.sheetAction}
                  onPress={() => {
                    const targetId = selectedUjian.id;
                    setSelectedUjian(null);
                    router.push({
                      pathname: '/bank-soal',
                      params: { examId: targetId },
                    } as unknown as Href);
                  }}
                >
                  <View style={[styles.sheetIcon, { backgroundColor: '#F3E8FF' }]}>
                    <Ionicons name="clipboard-outline" size={18} color="#7C3AED" />
                  </View>
                  <View style={{ flex: 1 }}>
                    <Text style={styles.sheetActionTitle}>Portal Input Soal</Text>
                    <Text style={styles.sheetActionSub}>
                      Tulis soal, atur kunci jawaban, import atau unduh template
                    </Text>
                  </View>
                </Pressable>

                <Pressable style={styles.sheetAction} onPress={() => bukaQrToken(selectedUjian)}>
                  <View style={[styles.sheetIcon, { backgroundColor: '#E8FBEF' }]}>
                    <Ionicons name="qr-code-outline" size={18} color={COLORS.green} />
                  </View>
                  <View style={{ flex: 1 }}>
                    <Text style={styles.sheetActionTitle}>Tampilkan Kode & QR Masuk</Text>
                    <Text style={styles.sheetActionSub}>Bagikan 6 kode atau QR agar siswa bisa mulai</Text>
                  </View>
                </Pressable>

                <Pressable
                  style={styles.sheetAction}
                  onPress={() => {
                    const targetId = selectedUjian.id;
                    setSelectedUjian(null);
                    setResetExamId(targetId);
                  }}
                >
                  <View style={[styles.sheetIcon, { backgroundColor: '#FEF2F2' }]}>
                    <Ionicons name="refresh-outline" size={18} color={COLORS.red} />
                  </View>
                  <View style={{ flex: 1 }}>
                    <Text style={styles.sheetActionTitle}>Reset Ujian Siswa</Text>
                    <Text style={styles.sheetActionSub}>
                      Reset siswa yang sedang mengerjakan atau sudah selesai di ujian ini
                    </Text>
                  </View>
                </Pressable>

                <Pressable style={styles.sheetAction} onPress={() => bukaUbah(selectedUjian)}>
                  <View style={[styles.sheetIcon, { backgroundColor: '#EAF2FF' }]}>
                    <Ionicons name="create-outline" size={18} color={COLORS.primary} />
                  </View>
                  <View style={{ flex: 1 }}>
                    <Text style={styles.sheetActionTitle}>Ubah Ujian</Text>
                    <Text style={styles.sheetActionSub}>Edit judul, guru pengampu, kelas, atau status</Text>
                  </View>
                </Pressable>

                <Pressable
                  style={styles.sheetAction}
                  onPress={() => konfirmasiHapus(selectedUjian)}
                >
                  <View style={[styles.sheetIcon, { backgroundColor: '#FEE2E2' }]}>
                    <Ionicons name="trash-outline" size={18} color={COLORS.red} />
                  </View>
                  <View style={{ flex: 1 }}>
                    <Text style={[styles.sheetActionTitle, { color: COLORS.red }]}>Hapus Ujian</Text>
                    <Text style={styles.sheetActionSub}>Hapus jadwal ujian ini secara permanen</Text>
                  </View>
                </Pressable>
              </>
            ) : null}
          </Pressable>
        </Pressable>
      </Modal>

      {/* Form Tambah / Ubah Ujian */}
      <Modal visible={modal} animationType="slide" transparent onRequestClose={() => setModal(false)}>
        <View style={styles.overlay}>
          <KeyboardAvoidingView
            behavior={Platform.OS === 'ios' ? 'padding' : undefined}
            style={styles.sheetWrap}
          >
            <View style={styles.sheet}>
              <Text style={styles.sheetTitle}>{editing ? 'Ubah Ujian' : 'Tambah Ujian'}</Text>
              <ScrollView keyboardShouldPersistTaps="handled" showsVerticalScrollIndicator={false}>
                <InputField
                  label="Judul ujian"
                  placeholder="Contoh: UTS Matematika"
                  value={form.judul}
                  onChangeText={(v) => ubahField('judul', v)}
                  error={errors.judul}
                />

                <Text style={styles.label}>Guru pengampu</Text>
                <View style={styles.formChips}>
                  {guru.length === 0 && <Text style={styles.muted}>Belum ada akun guru.</Text>}
                  {guru.map((g) => (
                    <Pressable
                      key={g.id}
                      onPress={() => pilihGuru(g)}
                      style={[styles.chip, form.guruId === g.id && styles.chipOn]}
                    >
                      <Text style={[styles.chipText, form.guruId === g.id && styles.chipTextOn]}>
                        {g.nama}
                      </Text>
                    </Pressable>
                  ))}
                </View>
                {!!errors.guruId && <Text style={[styles.error, { marginTop: -4 }]}>{errors.guruId}</Text>}

                <InputField
                  label="Mata pelajaran"
                  placeholder="Contoh: Matematika"
                  value={form.mapel}
                  onChangeText={(v) => ubahField('mapel', v)}
                  error={errors.mapel}
                />
                <KelasPicker
                  label="Kelas"
                  value={form.kelas}
                  onChange={(v) => ubahField('kelas', v)}
                  error={errors.kelas}
                />

                <Text style={styles.label}>Status</Text>
                <View style={styles.formChips}>
                  {STATUS.map((s) => (
                    <Pressable
                      key={s.key}
                      onPress={() => ubahField('status', s.key)}
                      style={[styles.chip, form.status === s.key && styles.chipOn]}
                    >
                      <Text style={[styles.chipText, form.status === s.key && styles.chipTextOn]}>
                        {s.label}
                      </Text>
                    </Pressable>
                  ))}
                </View>

                {!!pesan && <Text style={styles.error}>{pesan}</Text>}

                <View style={{ marginTop: 8 }}>
                  <GradientButton
                    text={menyimpan ? 'Menyimpan…' : 'Simpan'}
                    onPress={menyimpan ? () => {} : simpan}
                  />
                </View>
                <Pressable onPress={() => setModal(false)} style={styles.cancel} disabled={menyimpan}>
                  <Text style={styles.actText}>Batal</Text>
                </Pressable>
              </ScrollView>
            </View>
          </KeyboardAvoidingView>
        </View>
      </Modal>

      {qrTarget ? (
        <QrTokenDisplayModal
          visible={Boolean(qrTarget)}
          examId={qrTarget.exam.id}
          examTitle={qrTarget.exam.judul}
          subjectName={`${qrTarget.exam.mapel} • Kelas ${qrTarget.exam.kelas}`}
          token={qrTarget.token}
          onClose={() => setQrTarget(null)}
          onRotate={acakQrToken}
          rotating={rotatingQr}
        />
      ) : null}
      <ResetStudentExamModal
        visible={Boolean(resetExamId)}
        initialExamId={resetExamId}
        onClose={() => setResetExamId(null)}
        onResetDone={() => setSukses('Sesi ujian siswa berhasil direset.')}
      />
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1, backgroundColor: COLORS.bg },
  center: { flex: 1, alignItems: 'center', justifyContent: 'center', padding: 24 },
  stickyHeader: {
    paddingHorizontal: 18,
    paddingTop: 12,
    paddingBottom: 8,
    backgroundColor: COLORS.bg,
  },
  topRow: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  titleWrap: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  title: { fontFamily: 'Inter_700Bold', fontSize: 22, color: COLORS.text },
  countPill: {
    backgroundColor: '#EAF2FF',
    paddingHorizontal: 8,
    paddingVertical: 2,
    borderRadius: 999,
  },
  countPillText: { fontFamily: 'Inter_700Bold', fontSize: 12, color: COLORS.primary },
  addBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    backgroundColor: COLORS.primary,
    paddingHorizontal: 13,
    paddingVertical: 7,
    borderRadius: 999,
  },
  addText: { fontFamily: 'Inter_600SemiBold', fontSize: 12, color: '#FFFFFF' },
  searchBox: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    backgroundColor: '#FFFFFF',
    borderRadius: 12,
    borderWidth: 1,
    borderColor: '#E2E8F0',
    paddingHorizontal: 11,
    height: 40,
    marginTop: 10,
  },
  searchInput: { flex: 1, fontFamily: 'Inter_400Regular', fontSize: 13, color: COLORS.text, paddingVertical: 0 },
  chipsRow: { flexDirection: 'row', gap: 6, paddingTop: 10, paddingBottom: 2 },
  formChips: { flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginVertical: 10 },
  chip: {
    paddingHorizontal: 11,
    paddingVertical: 6,
    borderRadius: 999,
    backgroundColor: '#FFFFFF',
    borderWidth: 1,
    borderColor: '#E2E8F0',
  },
  chipOn: { backgroundColor: COLORS.soft, borderColor: COLORS.primary },
  chipText: { fontFamily: 'Inter_500Medium', fontSize: 12, color: COLORS.muted },
  chipTextOn: { color: COLORS.primary, fontFamily: 'Inter_600SemiBold' },
  successBox: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    backgroundColor: '#E8FBEF',
    borderRadius: 10,
    paddingHorizontal: 10,
    paddingVertical: 7,
    marginTop: 8,
  },
  successText: { flex: 1, fontFamily: 'Inter_600SemiBold', fontSize: 12, color: COLORS.green },
  listContent: { paddingHorizontal: 18, paddingTop: 4, paddingBottom: 112 },
  itemRow: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#FFFFFF',
    paddingHorizontal: 12,
    paddingVertical: 10,
    gap: 10,
  },
  itemFirst: { borderTopLeftRadius: 16, borderTopRightRadius: 16 },
  itemLast: { borderBottomLeftRadius: 16, borderBottomRightRadius: 16 },
  itemBorder: { borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: '#E2E8F0' },
  statusBar: {
    width: 4,
    height: 32,
    borderRadius: 2,
  },
  itemBody: { flex: 1, minWidth: 0 },
  itemTitleRow: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  name: { fontFamily: 'Inter_600SemiBold', fontSize: 14, color: COLORS.text, flexShrink: 1 },
  statusTag: { paddingHorizontal: 6, paddingVertical: 1.5, borderRadius: 6 },
  statusTagText: { fontFamily: 'Inter_600SemiBold', fontSize: 10 },
  sub: { fontFamily: 'Inter_400Regular', fontSize: 11.5, color: COLORS.muted, marginTop: 2 },
  itemActions: { flexDirection: 'row', alignItems: 'center', gap: 4 },
  iconBtnQr: {
    width: 32,
    height: 32,
    borderRadius: 10,
    backgroundColor: '#E8FBEF',
    alignItems: 'center',
    justifyContent: 'center',
  },
  iconBtn: {
    width: 30,
    height: 32,
    borderRadius: 10,
    alignItems: 'center',
    justifyContent: 'center',
  },
  emptyBox: { alignItems: 'center', paddingVertical: 36, gap: 8 },
  emptyText: { fontFamily: 'Inter_400Regular', fontSize: 13, color: COLORS.muted },
  muted: { fontFamily: 'Inter_400Regular', fontSize: 12, color: COLORS.muted, marginTop: 2 },
  actText: { fontFamily: 'Inter_600SemiBold', fontSize: 12, color: COLORS.primary },
  error: { fontFamily: 'Inter_500Medium', fontSize: 12, color: COLORS.red, marginTop: 6 },
  overlay: { flex: 1, backgroundColor: 'rgba(15,23,42,0.45)', justifyContent: 'flex-end' },
  actionSheet: {
    backgroundColor: '#FFFFFF',
    borderTopLeftRadius: 24,
    borderTopRightRadius: 24,
    padding: 20,
    paddingBottom: 28,
    gap: 6,
  },
  sheetHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 10,
    paddingBottom: 12,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: '#E2E8F0',
    marginBottom: 4,
  },
  sheetAction: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    paddingVertical: 10,
  },
  sheetIcon: {
    width: 38,
    height: 38,
    borderRadius: 12,
    alignItems: 'center',
    justifyContent: 'center',
  },
  sheetActionTitle: { fontFamily: 'Inter_600SemiBold', fontSize: 14, color: COLORS.text },
  sheetActionSub: { fontFamily: 'Inter_400Regular', fontSize: 11.5, color: COLORS.muted, marginTop: 1 },
  sheetWrap: { width: '100%' },
  sheet: { backgroundColor: COLORS.bg, borderTopLeftRadius: 28, borderTopRightRadius: 28, padding: 24, maxHeight: '90%' },
  sheetTitle: { fontFamily: 'Inter_700Bold', fontSize: 17, color: COLORS.text },
  label: { fontFamily: 'Inter_500Medium', fontSize: 13, color: COLORS.text, marginTop: 10 },
  cancel: { alignSelf: 'center', paddingVertical: 14 },
});

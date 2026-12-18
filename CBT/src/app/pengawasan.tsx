import React, { useCallback, useMemo, useState } from 'react';
import {
  ActivityIndicator,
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
import { VALID_KELAS } from '@/constants/kelas';
import {
  deriveDailyStudentUnlockToken,
  getLocalDateKey,
} from '@/domain/rules/proctorToken';
import { examEngineService } from '@/services/examEngineService';
import { faceAiService } from '@/services/faceAiService';
import { GradientButton } from '@/components/GradientButton';
import { ResetStudentExamModal } from '@/components/ResetStudentExamModal';
import { COLORS } from '@/components/DashboardParts';
import { copyOrShareText } from '@/utils/clipboard';
import { formatFriendlyError } from '@/utils/friendlyError';
import type { ViolationAuditRecord } from '@/types/cbt-exam';

interface StudentItem {
  id: string;
  username: string;
  nama: string;
  kelas: string;
}

function friendlyEventLabel(eventType: string): string {
  switch (eventType) {
    case 'APP_BACKGROUNDED':
      return 'Keluar dari layar ujian';
    case 'NETWORK_RECONNECTED':
      return 'Internet menyala saat ujian';
    case 'SESSION_UNLOCKED':
      return 'Ujian dibuka kembali';
    default:
      return 'Aktivitas perlu perhatian';
  }
}

function formatCodeSpaced(code: string): string {
  return code.length === 6 ? `${code.slice(0, 3)} ${code.slice(3)}` : code;
}

function formatTodayIndo(): string {
  try {
    return new Date().toLocaleDateString('id-ID', {
      weekday: 'long',
      day: 'numeric',
      month: 'long',
      year: 'numeric',
    });
  } catch {
    return getLocalDateKey();
  }
}

export default function PengawasanScreen() {
  const { user } = useAuth();
  const isAdmin = user?.role === 'admin';

  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [faceVerified, setFaceVerified] = useState(isAdmin);
  const [students, setStudents] = useState<StudentItem[]>([]);
  const [violations, setViolations] = useState<ViolationAuditRecord[]>([]);
  const [search, setSearch] = useState('');
  const [kelasFilter, setKelasFilter] = useState<'ALL' | '7' | '8' | '9'>('ALL');
  const [notice, setNotice] = useState('');
  const [errMsg, setErrMsg] = useState('');
  const [resetModalOpen, setResetModalOpen] = useState(false);

  const todayKey = getLocalDateKey();
  const todayLabel = formatTodayIndo();

  const loadData = useCallback(async () => {
    if (!user) return;
    setErrMsg('');
    try {
      const [studentList, violList, faceStat] = await Promise.all([
        examEngineService.listStudentsForUnlockKeys(),
        examEngineService.listViolationAudit(),
        isAdmin
          ? Promise.resolve({ verified: true })
          : faceAiService.getProctorVerificationStatus(user.id),
      ]);
      setStudents(studentList);
      setViolations(violList);
      setFaceVerified(faceStat.verified);
    } catch (e) {
      setErrMsg(formatFriendlyError(e, 'Gagal memuat data pengawasan.'));
    } finally {
      setLoading(false);
    }
  }, [user, isAdmin]);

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

  const filteredStudents = useMemo(() => {
    const q = search.trim().toLowerCase();
    return students.filter((s) => {
      if (kelasFilter !== 'ALL' && s.kelas.trim() !== kelasFilter) return false;
      if (!q) return true;
      return (
        s.nama.toLowerCase().includes(q) ||
        s.username.toLowerCase().includes(q) ||
        s.kelas.toLowerCase().includes(q)
      );
    });
  }, [students, search, kelasFilter]);

  const manualName = search.trim();
  const manualCode = manualName ? deriveDailyStudentUnlockToken(manualName, todayKey) : '';

  const handleCopy = async (nama: string, code: string) => {
    try {
      const mode = await copyOrShareText(code, `Kode Pembuka ${nama}`);
      setNotice(
        mode === 'copied'
          ? `Kode ${code} untuk ${nama} disalin.`
          : `Kode ${code} untuk ${nama} siap dibagikan.`,
      );
    } catch {
      setErrMsg('Belum bisa menyalin kode.');
    }
  };

  const handleExportViolations = async () => {
    try {
      const header = 'Waktu,Siswa,Ujian,Kejadian,Keterangan';
      const rows = violations.map(
        (v) =>
          `"${v.occurred_at}","${v.student_name}","${v.exam_title}","${friendlyEventLabel(v.event_type)}","${v.reason}"`,
      );
      await copyOrShareText([header, ...rows].join('\n'), 'Catatan Pengawasan Ujian');
    } catch {
      setErrMsg('Gagal membagikan catatan pengawasan.');
    }
  };

  return (
    <SafeAreaView style={styles.safe}>
      <ScrollView
        contentContainerStyle={[styles.scroll, !isAdmin && { paddingBottom: 112 }]}
        showsVerticalScrollIndicator={false}
        keyboardShouldPersistTaps="handled"
        refreshControl={
          <RefreshControl refreshing={refreshing} onRefresh={onRefresh} colors={[COLORS.primary]} />
        }
      >
        {isAdmin ? (
          <Pressable
            onPress={() => router.navigate('/dashboard-admin' as Href)}
            style={styles.backRow}
            hitSlop={10}
          >
            <Ionicons name="arrow-back" size={22} color={COLORS.text} />
            <Text style={styles.backText}>Kembali</Text>
          </Pressable>
        ) : null}

        <Text style={styles.title}>Pengawasan Ujian</Text>
        <Text style={styles.subtitle}>
          Lihat kode pembuka harian 6 angka per nama peserta (reset otomatis setiap 24 jam) & pantau aktivitas ujian
        </Text>

        {/* Kartu Kode Pembuka Harian Peserta */}
        <View style={styles.card}>
          <View style={styles.rowBetween}>
            <Text style={styles.cardTitle}>Kode Pembuka Harian (6 Angka)</Text>
            <View style={[styles.badge, { backgroundColor: faceVerified ? '#E8FBEF' : '#FEE2E2' }]}>
              <Text style={[styles.badgeText, { color: faceVerified ? '#16A34A' : '#DC2626' }]}>
                {faceVerified ? 'Siap Digunakan' : 'Perlu Cek Wajah'}
              </Text>
            </View>
          </View>

          {!faceVerified ? (
            <View style={styles.gateBox}>
              <Text style={styles.gateText}>
                Untuk menjaga keamanan, lakukan verifikasi wajah terlebih dahulu sebelum melihat kode pembuka harian peserta.
              </Text>
              <View style={{ marginTop: 12 }}>
                <GradientButton
                  text="Verifikasi Wajah Sekarang"
                  onPress={() => router.push('/verifikasi-wajah' as Href)}
                />
              </View>
            </View>
          ) : (
            <>
              <View style={styles.datePill}>
                <Ionicons name="time-outline" size={14} color={COLORS.primary} />
                <Text style={styles.datePillText}>
                  {todayLabel} • Reset tiap 24 jam (ganti besok 00:00)
                </Text>
              </View>

              <View style={styles.searchBox}>
                <Ionicons name="search-outline" size={16} color={COLORS.muted} />
                <TextInput
                  value={search}
                  onChangeText={setSearch}
                  placeholder="Cari atau ketik nama peserta ujian..."
                  placeholderTextColor="#94A3B8"
                  style={styles.searchInput}
                />
                {!!search && (
                  <Pressable onPress={() => setSearch('')} hitSlop={8}>
                    <Ionicons name="close-circle" size={16} color="#94A3B8" />
                  </Pressable>
                )}
              </View>

              {manualName.length >= 2 && filteredStudents.length === 0 ? (
                <View style={styles.instantBox}>
                  <View style={{ flex: 1 }}>
                    <Text style={styles.instantLabel}>KODE HARI INI • {manualName.toUpperCase()}</Text>
                    <Text style={styles.instantCode}>{formatCodeSpaced(manualCode)}</Text>
                  </View>
                  <Pressable
                    onPress={() => handleCopy(manualName.toUpperCase(), manualCode)}
                    style={styles.copyPill}
                  >
                    <Ionicons name="copy-outline" size={14} color="#16A34A" />
                    <Text style={styles.copyPillText}>Salin</Text>
                  </Pressable>
                </View>
              ) : null}

              <View style={styles.filterRow}>
                {(['ALL', ...VALID_KELAS] as const).map((k) => {
                  const active = kelasFilter === k;
                  return (
                    <Pressable
                      key={k}
                      onPress={() => setKelasFilter(k)}
                      style={[styles.chip, active && styles.chipActive]}
                    >
                      <Text style={[styles.chipText, active && { color: '#FFFFFF' }]}>
                        {k === 'ALL' ? `Semua (${students.length})` : `Kelas ${k}`}
                      </Text>
                    </Pressable>
                  );
                })}
              </View>

              {notice ? <Text style={styles.noticeText}>{notice}</Text> : null}
              {errMsg ? <Text style={styles.errText}>{errMsg}</Text> : null}

              {loading ? (
                <ActivityIndicator color={COLORS.primary} style={{ marginVertical: 16 }} />
              ) : filteredStudents.length === 0 ? (
                <Text style={styles.emptySmall}>
                  {manualName
                    ? 'Tidak ditemukan di daftar tersimpan — gunakan kode instan di atas.'
                    : 'Belum ada data peserta pada kelas ini.'}
                </Text>
              ) : (
                <View style={{ marginTop: 4 }}>
                  {filteredStudents.slice(0, 20).map((s) => {
                    const code = deriveDailyStudentUnlockToken(s.nama, todayKey);
                    return (
                      <View key={s.id} style={styles.studentRow}>
                        <View style={{ flex: 1 }}>
                          <Text style={styles.rowTitle} numberOfLines={1}>
                            {s.nama}
                          </Text>
                          <Text style={styles.rowSub} numberOfLines={1}>
                            {s.username} • Kelas {s.kelas || '-'}
                          </Text>
                        </View>
                        <Pressable
                          onPress={() => handleCopy(s.nama, code)}
                          style={styles.codeBadge}
                        >
                          <Text style={styles.codeBadgeText}>{formatCodeSpaced(code)}</Text>
                          <Ionicons name="copy-outline" size={13} color={COLORS.primary} />
                        </Pressable>
                      </View>
                    );
                  })}
                  {filteredStudents.length > 20 ? (
                    <Text style={styles.moreHint}>
                      Menampilkan 20 dari {filteredStudents.length} peserta — ketik nama di kotak cari untuk menemukan peserta lain.
                    </Text>
                  ) : null}
                </View>
              )}
            </>
          )}
        </View>

        {/* Kartu Reset Ujian Siswa (Sedang Mengerjakan / Selesai) */}
        <Pressable onPress={() => setResetModalOpen(true)} style={styles.resetCard}>
          <View style={styles.resetIconBox}>
            <Ionicons name="refresh-outline" size={20} color="#DC2626" />
          </View>
          <View style={{ flex: 1 }}>
            <Text style={styles.resetCardTitle}>Reset Ujian Siswa</Text>
            <Text style={styles.resetCardSub}>
              Reset siswa yang sedang mengerjakan atau sudah selesai agar bisa mengulang ujian
            </Text>
          </View>
          <Ionicons name="chevron-forward" size={18} color="#DC2626" />
        </Pressable>

        {/* Catatan Pengawasan */}
        <View style={styles.card}>
          <View style={styles.rowBetween}>
            <Text style={styles.cardTitle}>Catatan Pengawasan ({violations.length})</Text>
            {violations.length > 0 ? (
              <Pressable onPress={handleExportViolations} style={styles.exportBtn}>
                <Ionicons name="share-outline" size={14} color={COLORS.primary} />
                <Text style={styles.exportBtnText}>Bagikan</Text>
              </Pressable>
            ) : null}
          </View>

          {loading ? (
            <ActivityIndicator color={COLORS.primary} style={{ marginVertical: 16 }} />
          ) : violations.length === 0 ? (
            <Text style={styles.emptySmall}>Belum ada catatan kejadian. Ujian berlangsung tertib!</Text>
          ) : (
            violations.slice(0, 15).map((v) => (
              <View key={v.id} style={styles.listRow}>
                <View style={{ flex: 1 }}>
                  <Text style={styles.rowTitle}>
                    {v.student_name} • {friendlyEventLabel(v.event_type)}
                  </Text>
                  <Text style={styles.rowSub}>
                    {v.exam_title} — {v.reason}
                  </Text>
                  <Text style={styles.timeText}>
                    {new Date(v.occurred_at).toLocaleString('id-ID')}
                  </Text>
                </View>
              </View>
            ))
          )}
        </View>
      </ScrollView>

      <ResetStudentExamModal
        visible={resetModalOpen}
        onClose={() => setResetModalOpen(false)}
        onResetDone={() => {
          setNotice('Ujian siswa berhasil direset.');
          loadData();
        }}
      />
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1, backgroundColor: COLORS.bg },
  scroll: { padding: 20, paddingBottom: 48 },
  backRow: { flexDirection: 'row', alignItems: 'center', marginBottom: 14 },
  backText: { fontSize: 15, fontWeight: '600', color: COLORS.text, marginLeft: 8 },
  title: { fontSize: 24, fontWeight: '800', color: COLORS.text },
  subtitle: { fontSize: 12, color: COLORS.muted, marginTop: 4, marginBottom: 16, lineHeight: 18 },
  card: {
    backgroundColor: '#FFFFFF',
    borderRadius: 20,
    padding: 16,
    marginBottom: 14,
    borderWidth: 1,
    borderColor: '#E2E8F0',
  },
  rowBetween: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 10 },
  cardTitle: { fontSize: 15, fontWeight: '700', color: COLORS.text, flex: 1 },
  badge: { paddingHorizontal: 10, paddingVertical: 4, borderRadius: 999 },
  badgeText: { fontSize: 11, fontWeight: '700' },
  gateBox: {
    marginTop: 12,
    backgroundColor: '#FFF7ED',
    borderRadius: 14,
    padding: 14,
    borderWidth: 1,
    borderColor: '#FED7AA',
  },
  gateText: { fontSize: 12, color: '#9A3412', lineHeight: 18 },
  datePill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    backgroundColor: '#EFF6FF',
    borderRadius: 10,
    paddingHorizontal: 10,
    paddingVertical: 7,
    marginTop: 10,
  },
  datePillText: { flex: 1, fontSize: 11, fontWeight: '700', color: '#1D4ED8' },
  searchBox: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    backgroundColor: '#F8FAFC',
    borderRadius: 12,
    borderWidth: 1,
    borderColor: '#E2E8F0',
    paddingHorizontal: 11,
    height: 40,
    marginTop: 10,
  },
  searchInput: { flex: 1, fontSize: 13, color: COLORS.text },
  instantBox: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    backgroundColor: '#F0FDF4',
    borderRadius: 13,
    borderWidth: 1,
    borderColor: '#86EFAC',
    padding: 12,
    marginTop: 10,
  },
  instantLabel: { fontSize: 10, fontWeight: '800', color: '#15803D' },
  instantCode: { fontSize: 22, fontWeight: '900', color: '#15803D', letterSpacing: 2.5, marginTop: 2 },
  copyPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    backgroundColor: '#FFFFFF',
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: 9,
    borderWidth: 1,
    borderColor: '#86EFAC',
  },
  copyPillText: { fontSize: 12, fontWeight: '700', color: '#16A34A' },
  filterRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 6, marginTop: 10, marginBottom: 6 },
  chip: {
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: 999,
    backgroundColor: '#F1F5F9',
  },
  chipActive: { backgroundColor: COLORS.primary },
  chipText: { fontSize: 11, fontWeight: '700', color: '#475569' },
  studentRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    paddingVertical: 9,
    borderTopWidth: 1,
    borderTopColor: '#F1F5F9',
  },
  codeBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    backgroundColor: '#EFF6FF',
    borderWidth: 1,
    borderColor: '#BFDBFE',
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: 10,
  },
  codeBadgeText: { fontSize: 13, fontWeight: '800', color: COLORS.primary, letterSpacing: 1.5 },
  moreHint: { fontSize: 11, color: COLORS.muted, textAlign: 'center', marginTop: 8 },
  noticeText: { fontSize: 12, fontWeight: '700', color: '#16A34A', marginTop: 6 },
  errText: { fontSize: 12, fontWeight: '600', color: '#DC2626', marginTop: 6 },
  emptySmall: { fontSize: 12, color: COLORS.muted, marginTop: 10, textAlign: 'center' },
  listRow: {
    paddingVertical: 10,
    borderTopWidth: 1,
    borderTopColor: '#F1F5F9',
    marginTop: 6,
  },
  rowTitle: { fontSize: 13, fontWeight: '700', color: COLORS.text },
  rowSub: { fontSize: 11, color: COLORS.muted, marginTop: 2 },
  timeText: { fontSize: 10, color: '#94A3B8', marginTop: 3 },
  exportBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    backgroundColor: '#EFF6FF',
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: 9,
  },
  exportBtnText: { fontSize: 12, fontWeight: '700', color: COLORS.primary },
  resetCard: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    backgroundColor: '#FEF2F2',
    borderWidth: 1,
    borderColor: '#FECACA',
    borderRadius: 18,
    padding: 14,
    marginBottom: 14,
  },
  resetIconBox: {
    width: 38,
    height: 38,
    borderRadius: 12,
    backgroundColor: '#FFFFFF',
    alignItems: 'center',
    justifyContent: 'center',
  },
  resetCardTitle: { fontSize: 14, fontWeight: '800', color: '#B91C1C' },
  resetCardSub: { fontSize: 11, color: '#DC2626', marginTop: 2, lineHeight: 16 },
});
